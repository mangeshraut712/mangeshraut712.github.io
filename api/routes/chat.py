import json
import time
import asyncio
import re
from datetime import datetime
from urllib.parse import urlparse
from typing import List, Dict, AsyncGenerator, Optional
from fastapi import APIRouter, Request, HTTPException
from fastapi.responses import StreamingResponse

import httpx
import logging

logger = logging.getLogger(__name__)

from api.portfolio_public_data import LIVE_SITE_URL
from api.config import (
    ChatRequest,
    TypingIndicator,
    get_client_ip,
    check_rate_limit,
    api_error,
    get_openrouter_api_key,
    get_default_model,
    get_site_url,
    get_site_title,
    FALLBACK_OPENROUTER_MODEL,
    PRIMARY_OPENROUTER_MODEL,
    normalize_openrouter_model,
    is_prompt_injection,
    sanitize_chat_text,
    sanitize_session_id,
    create_session_token,
    verify_session_token,
    sanitize_client_history,
    sanitize_chat_images,
    build_multimodal_user_content,
    get_session_memory,
    SYSTEM_PROMPT,
    SECURITY_SYSTEM_PROMPT,
    sanitize_context,
    build_context_prompt,
    MODELS,
    update_session_memory,
    is_resume_query,
    PORTFOLIO_DATA,
    API_URL,
    adaptive_llm_params,
    RATE_LIMIT_WINDOW,
)
from api.monitoring import system_monitor, EventType
from api.model_router import (
    refresh_model_catalog,
    build_model_fallback_chain,
    modalities_from_messages,
    reasoning_request_fields,
    resolve_chat_model,
)
from api.live_search import fetch_live_grounding
from api.site_knowledge import (
    build_site_knowledge_prompt,
    format_blog_release_summary,
    format_recent_blog_summary,
    format_recent_changelog_summary,
    format_usa_state_summary,
    retrieve_site_context,
)

router = APIRouter()


def _query_has_word(query: str, word: str) -> bool:
    return re.search(rf"\b{re.escape(word)}\b", query) is not None


def _query_has_any_word(query: str, words: List[str]) -> bool:
    return any(_query_has_word(query, word) for word in words)


def is_usa_state_travel_query(query: str) -> bool:
    """Detect direct USA travel-count questions that should use site data."""
    usa_terms = ["usa", "u.s.", "u.s.a", "united states", "america"]
    travel_terms = ["visited", "visit", "travel", "travelled", "traveled", "been", "covered"]
    return (
        any(term in query for term in usa_terms)
        and "state" in query
        and any(term in query for term in travel_terms)
    )


def is_blog_release_query(query: str) -> bool:
    """Detect direct blog release questions that should use the local index."""
    return "blog" in query and any(
        term in query
        for term in [
            "this month",
            "released",
            "release",
            "new",
            "latest",
            "june 2026",
            "july 2026",
            "august 2026",
            "may 2026",
        ]
    )


def is_changelog_query(query: str) -> bool:
    """Detect direct changelog, release notes, and update questions."""
    q = query.lower()
    return any(
        term in q
        for term in [
            "changelog",
            "release notes",
            "what's new",
            "whats new",
            "recent updates",
            "recent changes",
            "latest release",
            "latest releases",
            "recent commits",
        ]
    )


def is_music_query(query: str) -> bool:
    """Detect direct music, song, Spotify, and now-playing queries."""
    q = query.lower()
    music_terms = ["music", "song", "track", "listening", "scrobble", "spotify", "now playing"]
    return any(term in q for term in music_terms)


def openrouter_request_body(
    model: str,
    messages: List[Dict],
    *,
    stream: bool = False,
    web_tools_enabled: bool = False,
    session_id: Optional[str] = None,
) -> Dict:
    """Enforce free inference at the outbound boundary; never enable paid search."""
    user_message = next(
        (m["content"] for m in reversed(messages) if m.get("role") == "user"),
        "",
    )
    body = {
        "model": model,
        "messages": messages,
        "stream": stream,
        **adaptive_llm_params(user_message),
    }
    if not stream:
        body.pop("stream", None)

    body["model"] = normalize_openrouter_model(model)
    reasoning_fields = reasoning_request_fields(
        user_message,
        body["model"],
        modalities_from_messages(messages),
    )
    if "max_tokens" in reasoning_fields:
        current_max = int(body.get("max_tokens") or reasoning_fields["max_tokens"])
        body["max_tokens"] = min(current_max, reasoning_fields["max_tokens"])
    if "reasoning" in reasoning_fields:
        body["reasoning"] = reasoning_fields["reasoning"]
        body["include_reasoning"] = reasoning_fields["include_reasoning"]
    body["provider"] = {"max_price": {"prompt": 0, "completion": 0}}
    if any(part.get("type") == "file" for m in messages if isinstance(m.get("content"), list) for part in m["content"]):
        body["plugins"] = [{"id": "file-parser", "pdf": {"engine": "cloudflare-ai"}}]

    return body


def get_local_code_snippet(query: str) -> Optional[str]:
    lower = query.lower()
    print_hello = any("print" in line and "hello" in line.split("print", 1)[1] for line in lower.splitlines())
    is_hello_world = print_hello or bool(re.search(r"hello\s*world|first\s*program", query, re.I))
    is_code_query = is_hello_world or bool(re.search(r"\b(?:code|snippet|syntax|example|program)\b", query, re.I))
    if not is_code_query:
        return None

    if re.search(r"\b(?:java)\b", query, re.I):
        return (
            'Here is the "Hello, World!" program in **Java**:\n\n'
            '```java\n'
            'public class HelloWorld {\n'
            '    public static void main(String[] args) {\n'
            '        System.out.println("Hello, World!");\n'
            '    }\n'
            '}\n'
            '```\n\n'
            'To compile and run:\n'
            '```bash\n'
            'javac HelloWorld.java\n'
            'java HelloWorld\n'
            '```'
        )
    if re.search(r"\b(?:python|py)\b", query, re.I):
        return (
            'Here is the "Hello, World!" program in **Python**:\n\n'
            '```python\n'
            'print("Hello, World!")\n'
            '```\n\n'
            'To run it:\n'
            '```bash\n'
            'python hello.py\n'
            '```'
        )
    if re.search(r"\b(?:c\+\+|cpp)\b", query, re.I):
        return (
            'Here is the "Hello, World!" program in **C++**:\n\n'
            '```cpp\n'
            '#include <iostream>\n\n'
            'int main() {\n'
            '    std::cout << "Hello, World!" << std::endl;\n'
            '    return 0;\n'
            '}\n'
            '```\n\n'
            'To compile and run:\n'
            '```bash\n'
            'g++ -o hello hello.cpp\n'
            './hello\n'
            '```'
        )
    if re.search(r"\b(?:c)\b", query, re.I) and not re.search(r"\b(?:c\+\+|cpp|c#)\b", query, re.I):
        return (
            'Here is the "Hello, World!" program in **C**:\n\n'
            '```c\n'
            '#include <stdio.h>\n\n'
            'int main() {\n'
            '    printf("Hello, World!\\n");\n'
            '    return 0;\n'
            '}\n'
            '```\n\n'
            'To compile and run:\n'
            '```bash\n'
            'gcc -o hello hello.c\n'
            './hello\n'
            '```'
        )
    if re.search(r"\b(?:javascript|js|node)\b", query, re.I):
        return (
            'Here is the "Hello, World!" program in **JavaScript**:\n\n'
            '```javascript\n'
            'console.log("Hello, World!");\n'
            '```\n\n'
            'To run it:\n'
            '```bash\n'
            'node hello.js\n'
            '```'
        )
    if re.search(r"\b(?:typescript|ts)\b", query, re.I):
        return (
            'Here is the "Hello, World!" program in **TypeScript**:\n\n'
            '```typescript\n'
            'const greeting: string = "Hello, World!";\n'
            'console.log(greeting);\n'
            '```'
        )
    if re.search(r"\b(?:go|golang)\b", query, re.I):
        return (
            'Here is the "Hello, World!" program in **Go**:\n\n'
            '```go\n'
            'package main\n\n'
            'import "fmt"\n\n'
            'func main() {\n'
            '    fmt.Println("Hello, World!")\n'
            '}\n'
            '```'
        )
    if re.search(r"\b(?:rust|rs)\b", query, re.I):
        return (
            'Here is the "Hello, World!" program in **Rust**:\n\n'
            '```rust\n'
            'fn main() {\n'
            '    println!("Hello, World!");\n'
            '}\n'
            '```'
        )
    if re.search(r"\b(?:html)\b", query, re.I):
        return (
            'Here is a minimal "Hello, World!" page in **HTML**:\n\n'
            '```html\n'
            '<!DOCTYPE html>\n'
            '<html lang="en">\n'
            '<head>\n'
            '  <meta charset="UTF-8">\n'
            '  <title>Hello World</title>\n'
            '</head>\n'
            '<body>\n'
            '  <h1>Hello, World!</h1>\n'
            '</body>\n'
            '</html>\n'
            '```'
        )
    if re.search(r"\b(?:sql)\b", query, re.I):
        return (
            'Here is "Hello, World!" in **SQL**:\n\n'
            '```sql\n'
            "SELECT 'Hello, World!' AS greeting;\n"
            '```'
        )
    if is_hello_world:
        return (
            'Here is the classic "Hello, World!" in **Python**:\n\n'
            '```python\n'
            'print("Hello, World!")\n'
            '```\n\n'
            'Would you like this in another language like **Java**, **C++**, **JavaScript**, **Go**, or **Rust**? Just let me know!'
        )
    return None


def get_local_math_or_constant_answer(query: str) -> Optional[str]:
    if re.search(r"\b(?:value\s*of\s*pi|what\s*(?:is|'s)\s*pi|\bpi\b|3\.14)\b", query, re.I):
        return (
            "The value of **π (pi)** is approximately **3.141592653589793** (commonly rounded to **3.14159** "
            "or approximated as the fraction **22/7** or **355/113**).\n\n"
            "It is the mathematical constant representing the ratio of a circle's circumference to its diameter: "
            "$C = 2\\pi r$, and circular area $A = \\pi r^2$."
        )
    if re.search(r"\b(?:value\s*of\s*e|what\s*(?:is|'s)\s*e\b|euler'?s?\s*(?:number|constant))\b", query, re.I):
        return (
            "The value of **e (Euler's number)** is approximately **2.718281828459045**.\n\n"
            "It is the base of natural logarithms ($\\ln$) and the unique real number such that the derivative "
            "of $e^x$ is $e^x$ itself."
        )
    if re.search(r"\b(?:golden\s*ratio|value\s*of\s*phi|\bphi\b)\b", query, re.I):
        return (
            "The **Golden Ratio (φ or phi)** is $\\frac{1 + \\sqrt{5}}{2} \\approx$ **1.6180339887**.\n\n"
            "It commonly appears in mathematics, geometry, the Fibonacci sequence, and organic architecture."
        )
    m = re.search(
        r"(?<![\d.])(-?\d{1,30}(?:\.\d{1,30})?)\s{0,20}([+\-*/x^])\s{0,20}"
        r"(-?\d{1,30}(?:\.\d{1,30})?)\s{0,20}(?:\?|$)", query, re.I
    )
    if m:
        try:
            a = float(m.group(1))
            op = m.group(2).lower()
            b = float(m.group(3))
            if op == '+':
                res = a + b
            elif op == '-':
                res = a - b
            elif op in ('*', 'x'):
                res = a * b
            elif op == '/':
                res = (a / b) if b != 0 else "undefined (division by zero)"
            elif op == '^':
                res = a ** b
            else:
                return None
            if isinstance(res, float) and res.is_integer():
                res = int(res)
            return (
                f"**{res}**. Would you like to compute something else, or ask about Mangesh's portfolio projects, "
                "blog, and skills?"
            )
        except Exception:
            return None
    return None


def generate_local_response(query: str, site_context: str = "") -> Dict:
    """Generate a meaningful response based on portfolio data without using an LLM."""
    query = query.lower().strip()

    math_ans = get_local_math_or_constant_answer(query)
    if math_ans:
        return {
            "answer": math_ans,
            "category": "Math",
        }

    code_ans = get_local_code_snippet(query)
    if code_ans:
        return {
            "answer": code_ans,
            "category": "Code",
        }

    # Greetings
    if any(g in query for g in ["hello", "hi", "hey", "greetings"]):
        return {
            "answer": "👋 Hello! I'm AssistMe, running in **Local Mode**. I can tell you about Mangesh's experience, skills, projects, Field Notes blogs, and more. What would you like to know?",
            "category": "Greeting",
        }

    # Who is Mangesh
    if "who" in query and ("mangesh" in query or "you" in query):
        name = PORTFOLIO_DATA["name"]
        title = PORTFOLIO_DATA["title"]
        location = PORTFOLIO_DATA["location"]
        return {
            "answer": f"👨‍💻 **{name}** is a {title} based in {location}. He specializes in full-stack architecture, cloud pipelines, and AI systems. His portfolio incorporates a Hybrid AI Web Stack utilizing client-side **WebNN + Gemma 3** for low-latency edge interactions and server-side OpenRouter API orchestration.",
            "category": "About",
        }

    # Resume/CV
    if is_resume_query(query):
        resume_url = PORTFOLIO_DATA["resume_url"]
        return {
            "answer": f"📄 You can download Mangesh's resume here: {resume_url}",
            "category": "Resume",
        }

    # Skills
    if _query_has_any_word(query, ["skill", "stack", "tech"]) or _query_has_word(query, "language"):
        langs = ", ".join(PORTFOLIO_DATA["skills"]["languages"])
        frameworks = ", ".join(PORTFOLIO_DATA["skills"]["frameworks"][:4])
        return {
            "answer": (
                f"🛠️ **Technical Stack**:\n"
                f"• **Languages**: {langs}\n"
                f"• **Frameworks**: {frameworks}, FastAPI\n"
                f"• **Cloud**: AWS, Docker, Kubernetes\n"
                f"• **AI/ML**: OpenRouter, TensorFlow, scikit-learn, RAG\n"
                f"• **This site**: vanilla ESM + FastAPI + WebMCP (not React/Next)\n"
                f"• **Databases**: PostgreSQL, MongoDB, Redis"
            ),
            "category": "Skills",
        }

    if is_blog_release_query(query):
        return {
            "answer": f"📝 **Blog Releases**\n\n{format_blog_release_summary(query)}",
            "category": "Blogs",
        }

    if is_music_query(query):
        return {
            "answer": (
                "🎵 **Now Playing & Music Activity**:\n"
                "Mangesh connects his **Spotify** listening live to **Last.fm** (user: **[mbr63](https://www.last.fm/user/mbr63)**).\n\n"
                "• **Live Hero Music Card**: Look directly under the badges on the homepage to see what's currently playing or recently scrobbled!\n"
                "• **Spotify Profile**: [Open Last.fm mbr63](https://www.last.fm/user/mbr63)"
            ),
            "category": "Music",
        }

    # Blogs
    if _query_has_word(query, "blog") or _query_has_any_word(query, ["write", "google i/o", "open x"]):
        return {
            "answer": (
                "✍️ **Recent Field Notes**\n\n"
                f"{format_recent_blog_summary(5)}\n\n"
                "Browse all posts in the Field Notes / Technical Writings section."
            ),
            "category": "Blogs",
        }

    # Projects
    if "project" in query:
        projects_list = "\n".join(
            [
                f"• **{p['name']}**: {p['achievements']}"
                for p in PORTFOLIO_DATA["projects"][:4]
            ]
        )
        return {
            "answer": (
                f"🚀 **Key Projects**:\n{projects_list}\n"
                "• Live showcase cards pull from public GitHub repos "
                "(GitHub Pages primary; Vercel demos may be offline while DEPLOYMENT_DISABLED)."
            ),
            "category": "Projects",
        }

    # Contact
    if "contact" in query or "email" in query or "hiring" in query or "hire" in query:
        email = PORTFOLIO_DATA["email"]
        phone = PORTFOLIO_DATA["phone"]
        linkedin = PORTFOLIO_DATA["linkedin"]
        github = PORTFOLIO_DATA["github"]
        return {
            "answer": f"📫 **Contact Information**:\n• **Email**: {email}\n• **Phone**: {phone}\n• **LinkedIn**: {linkedin}\n• **GitHub**: {github}",
            "category": "Contact",
        }

    # Experience
    if _query_has_any_word(query, ["experience", "job", "work"]):
        exp_list = "\n".join(
            [
                f"• **{e['title']}** at {e['company']} ({e['period']})"
                for e in PORTFOLIO_DATA["experience"][:3]
            ]
        )
        return {
            "answer": f"💼 **Professional Experience**:\n{exp_list}",
            "category": "Experience",
        }

    # Education
    if (
        "education" in query
        or "degree" in query
        or "university" in query
        or "college" in query
    ):
        edu_list = "\n".join(
            [
                f"• **{e['degree']}** - {e['school']} ({e['period']})"
                for e in PORTFOLIO_DATA.get("education", [])[:2]
            ]
        )
        return {
            "answer": f"🎓 **Education**:\n{edu_list}"
            if edu_list
            else "🎓 Mangesh holds a Master of Science in Computer Science from Drexel University (GPA 3.91/4.0, June 2023).",
            "category": "Education",
        }

    # Achievements
    if "achievement" in query or "award" in query or "accomplishment" in query:
        return {
            "answer": (
                "🏆 **Key Achievements**:\n"
                "• Refactored legacy Java monoliths with **20% code reduction** at IoasiZ\n"
                "• Resolved **50+ critical microservices bugs** with JUnit/Mockito test suites\n"
                "• Published Real-Time Face Emotion Recognition System research in **IJFGCN (2020)**\n"
                "• Earned MS in Computer Science from Drexel University with **3.91 / 4.0 GPA**\n"
                "• Honored as **Student of the Year** at Y.B. Patil Polytechnic (MSBTE)"
            ),
            "category": "Achievements",
        }

    # General World Knowledge — Local Mode has no live news feed.
    # Never hardcode current office-holders; they go stale (Sept 2026 audit).
    if ("prime minister" in query and "india" in query) or (
        ("president" in query and "united states" in query) or "president of us" in query
    ):
        return {
            "answer": (
                "I'm in **Local Mode**, so I don't have a live news feed for current office-holders. "
                "When AssistMe shows **Connected**, ask again and I'll look it up. "
                "I can still help with Mangesh's experience, skills, projects, and contact details."
            ),
            "category": "General Knowledge",
        }

    # Astrology (public high-level only — no private PII)
    if any(k in query for k in ["horoscope", "astrology", "birth chart", "vedic"]):
        return {
            "answer": (
                "✨ **Public personality notes**:\n"
                "Mangesh shares a high-level interest in Vedic symbolism as cultural context. "
                "Publicly he is described as **balanced, diplomatic, and analytically driven** — "
                "aligned with a software-engineering career focused on systems thinking and clear communication.\n\n"
                "For professional details (role, stack, projects, education), ask about experience or skills. "
                "Private chart / family / medical details are not part of this portfolio assistant."
            ),
            "category": "Astrology",
        }

    # Foreign Settlement & USA Career Context
    if any(k in query for k in ["foreign", "settlement", "abroad", "settle", "relocation", "visa", "h1b", "relocate", "usa career"]):
        return {
            "answer": (
                "🌍 **USA career context (public)**:\n"
                "Mangesh completed his **MSCS in the United States** and worked as a full-time **Software Development Engineer** "
                "at IoasiZ in Piscataway, NJ. He is currently based in **Pune, India**, and is open to "
                "**US H-1B transfer** roles and opportunities in **Philadelphia** and **India**.\n\n"
                "Ask about experience, skills, or projects for hiring-oriented detail."
            ),
            "category": "Career",
        }

    # Personality Traits
    if any(k in query for k in ["personality", "trait", "character"]):
        return {
            "answer": (
                "🧠 **Working style**:\n"
                "Colleagues and portfolio evidence emphasize **systems thinking**, resilience under delivery pressure, "
                "and a pragmatic full-stack / AI engineering approach. He values clear communication and shipping production-quality software."
            ),
            "category": "About",
        }

    # Family — public assistant does not disclose private family details
    if any(k in query for k in ["family", "parents", "mother", "father", "sister", "vidya", "meena", "bharat"]):
        return {
            "answer": (
                "👨‍👩‍👧 **Family**:\n"
                "AssistMe keeps family details private. For professional background, ask about "
                "**experience**, **education**, **projects**, or **skills**."
            ),
            "category": "Family",
        }

    # Personal identity — no medical / home address disclosure
    if any(
        k in query
        for k in [
            "hinoji",
            "birth name",
            "call name",
            "navaras",
            "height",
            "complexion",
            "blood group",
            "address",
            "residence",
            "hometown",
        ]
    ):
        return {
            "answer": (
                "👤 **Public identity**:\n"
                "• **Name**: Mangesh Bharat Raut\n"
                "• **Languages**: English (professional), Marathi (native), Hindi\n"
                "• **Professional locations**: CES (US / India hybrid engineering context)\n\n"
                "Home address, medical data, and private cultural records are **not** shared by this assistant."
            ),
            "category": "Identity",
        }

    if is_usa_state_travel_query(query):
        return {
            "answer": f"🇺🇸 **USA Travel Coverage**\n\n{format_usa_state_summary()}",
            "category": "Travel",
        }

    # Devotional Blessings & Cultural Heritage (Featured on Site under #contact)
    if any(
        k in query
        for k in [
            "ganpati",
            "ganesh",
            "aarti",
            "sukhkarta",
            "dukhharta",
            "dukh harta",
            "hanuman",
            "chalisa",
            "bhagavad gita",
            "gita",
            "blessing",
            "devotional",
        ]
    ):
        if any(g in query for g in ["hanuman", "chalisa", "bajrangbali"]):
            return {
                "answer": (
                    "🕉️ **Shree Hanuman Chalisa** (Featured on Mangesh's portfolio under `#contact`):\n\n"
                    "Composed by Goswami Tulsidas in Awadhi, famously rendered by Hariharan & Gulshan Kumar.\n\n"
                    "**Opening Couplet (दोहा):**\n"
                    "> श्रीगुरु चरन सरोज रज निज मनु मुकुरु सुधारि।\n"
                    "> बरनउँ रघुबर बिमल जसु जो दायकु फल चारि॥\n"
                    "> बुद्धिहीन तनु जानिके सुमिरौं पवन-कुमार।\n"
                    "> बल बुधि बिद्या देहु मोहिं हरहु कलेस बिकार॥\n\n"
                    "**Chaupai 1:**\n"
                    "> जय हनुमान ज्ञान गुन सागर। जय कपीस तिहुँ लोक उजागर॥\n"
                    "> राम दूत अतुलित बल धामा। अंजनि-पुत्र पवनसुत नामा॥\n\n"
                    "▶️ [Watch Shree Hanuman Chalisa on YouTube](https://www.youtube.com/watch?v=AETFvQonfV8)\n\n"
                    "You can also open the interactive lyrics modal directly from the **Support & Blessings** card on the portfolio."
                ),
                "category": "Devotional",
            }

        is_meaning = any(m in query for m in ["meaning", "arth", "translate", "translation", "significance"])
        if is_meaning:
            return {
                "answer": (
                    "🕉️ **Meaning of Shree Ganapati Aarti — 'Sukhkarta Dukhharta'**:\n\n"
                    "Composed in the 17th century by Marathi saint **Samarth Ramdas**, famously sung by **Lata Mangeshkar** (featured on Mangesh's portfolio under `#contact`):\n\n"
                    "1. **सुखकर्ता दुखहर्ता वार्ता विघ्नाची | नुरवी पुरवी प्रेम कृपा जयाची ||**\n"
                    "   *Lord Ganesha is the harbinger of happiness (Sukhkarta) and the destroyer of all sorrow and affliction (Dukhharta). He eradicates every obstacle (Vighnaharta) and bestows boundless love and benevolence upon his devotees.*\n\n"
                    "2. **सर्वांगी सुंदर उटी शेंदुराची | कंठी झळके माळ मोत्यांची ||**\n"
                    "   *His entire form is adorned with fragrant red vermilion (shendoor), and a radiant necklace of pearls shines gracefully around his neck.*\n\n"
                    "3. **जय देव जय देव जय मंगलमूर्ती | दर्शनमात्रे मन कामना पूर्ती ||**\n"
                    "   *Hail the Divine Lord! Hail the Auspicious Form (Mangalmurti)! Merely beholding your sacred presence fulfills all righteous desires of the mind and heart.*\n\n"
                    "▶️ [Watch Lata Mangeshkar's Aarti on YouTube](https://www.youtube.com/watch?v=w0W8Wh-8UCg)\n"
                    "Visit the **Support & Blessings** section on `#contact` to view the full interactive lyrics modal."
                ),
                "category": "Devotional",
            }

        return {
            "answer": (
                "🕉️ **Shree Ganapati Aarti — 'Sukhkarta Dukhharta'**:\n\n"
                "Featured on Mangesh's portfolio in the **Support & Devotional Blessings** section under `#contact`.\n"
                "Composed in the 17th century by Saint **Samarth Ramdas** and celebrated worldwide, notably sung by **Lata Mangeshkar**.\n\n"
                "**Lyrics (Marathi):**\n"
                "> सुखकर्ता दुखहर्ता वार्ता विघ्नाची।\n"
                "> नुरवी पुरवी प्रेम कृपा जयाची॥\n"
                "> सर्वांगी सुंदर उटी शेंदुराची।\n"
                "> कंठी झळके माळ मोत्यांची॥\n"
                "> जय देव जय देव जय मंगलमूर्ती।\n"
                "> दर्शनमात्रे मनकामना पूर्ती॥\n\n"
                "> रत्नखचित फरा तुज गौरीकुमरा।\n"
                "> चंदनाची उटी कुमकुम केशरा॥\n"
                "> हीरे जडित मुकुट शोभतो बरा।\n"
                "> रुणझुणती नूपुरे चरणी घागरिया॥\n"
                "> जय देव जय देव जय मंगलमूर्ती।\n"
                "> दर्शनमात्रे मनकामना पूर्ती॥\n\n"
                "> लंबोदर पीतांबर फणिवरबंधना।\n"
                "> सरल सोंड वक्रतुंड त्रिनयना॥\n"
                "> दास रामाचा वाट पाहे सदना।\n"
                "> संकटी पावावे निर्वाणी रक्षावे सुरवरवंदना॥\n"
                "> जय देव जय देव जय मंगलमूर्ती।\n"
                "> दर्शनमात्रे मनकामना पूर्ती॥\n\n"
                "▶️ [Listen on YouTube (Lata Mangeshkar)](https://www.youtube.com/watch?v=w0W8Wh-8UCg)\n\n"
                "Would you like the English translation or spiritual meaning of any verse?"
            ),
            "category": "Devotional",
        }

    if site_context and _query_has_any_word(
        query,
        [
            "travel",
            "atlas",
            "city",
            "cities",
            "monitor",
            "system",
            "api",
            "backend",
            "blog",
            "website",
            "page",
        ],
    ):
        excerpt = site_context[:1800].rsplit(" ", 1)[0]
        return {
            "answer": (
                "I found this in the public portfolio knowledge base:\n\n"
                f"{excerpt}\n\n"
                "Cloud AI is not configured in this environment, so this is a direct site-knowledge answer rather than a synthesized model response."
            ),
            "category": "Site Knowledge",
        }

    # Default fallback
    return {
        "answer": "👋 I'm running in **Local Mode** (no cloud API key configured).\n\n**Available topics:**\n• Who is Mangesh?\n• Skills & Tech Stack\n• Recent Blogs (Google I/O 2026)\n• Projects\n• Experience\n• Education\n• Contact Info\n• Resume\n\nWhat would you like to know?",
        "category": "System",
    }


async def handle_direct_command(message: str) -> Optional[Dict]:
    """Handle direct commands without AI"""
    lower = message.lower()
    now = datetime.now()

    if is_usa_state_travel_query(lower):
        return {
            "answer": f"🇺🇸 **USA Travel Coverage**\n\n{format_usa_state_summary()}",
            "source": "Site Knowledge",
            "model": "Travel Atlas Index",
            "category": "Travel",
            "confidence": 1.0,
            "runtime": "0ms",
            "type": "direct",
            "knowledge_context": True,
            "web_tools": False,
        }

    if is_blog_release_query(lower):
        return {
            "answer": f"📝 **Blog Releases**\n\n{format_blog_release_summary(lower)}",
            "source": "Site Knowledge",
            "model": "Blog Index",
            "category": "Blogs",
            "confidence": 1.0,
            "runtime": "0ms",
            "type": "direct",
            "knowledge_context": True,
            "web_tools": False,
        }

    if is_changelog_query(lower):
        return {
            "answer": f"🚀 **Recent Portfolio Releases**\n\n{format_recent_changelog_summary(5)}\n\nExplore all release notes and git commits at [/changelog]({LIVE_SITE_URL}/changelog)!",
            "source": "Site Knowledge",
            "model": "Changelog Index",
            "category": "Changelog",
            "confidence": 1.0,
            "runtime": "0ms",
            "type": "direct",
            "knowledge_context": True,
            "web_tools": False,
        }

    if is_music_query(lower):
        from api.routes.media import lastfm_recent_cache, fetch_lastfm_recent_payload, LASTFM_API_KEY
        from urllib.parse import quote
        cached = (
            lastfm_recent_cache.get("mbr63:2")
            or lastfm_recent_cache.get("mbr63:1")
            or lastfm_recent_cache.get("mbr63:10")
        )
        track = None
        if cached and "data" in cached:
            tracks = cached["data"].get("recenttracks", {}).get("track", [])
            if tracks:
                track = tracks[0] if isinstance(tracks, list) else tracks
        if not track and LASTFM_API_KEY:
            try:
                payload = await fetch_lastfm_recent_payload("mbr63", 2)
                tracks = payload.get("recenttracks", {}).get("track", [])
                if tracks:
                    track = tracks[0] if isinstance(tracks, list) else tracks
            except Exception:
                pass

        if track:
            track_name = track.get("name", "Unknown Track")
            artist = track.get("artist", {})
            artist_name = (
                artist.get("#text") or artist.get("name") or str(artist)
                if isinstance(artist, dict)
                else str(artist)
            )
            album = track.get("album", {})
            album_name = album.get("#text") or album.get("name") if isinstance(album, dict) else ""
            is_now_playing = track.get("@attr", {}).get("nowplaying") == "true"
            artwork = track.get("resolved_artwork") or ""
            spotify_url = f"https://open.spotify.com/search/{quote(f'{track_name} {artist_name}')}"

            badge = "🟢 **Now Playing on Spotify**" if is_now_playing else "🎵 **Recently Played on Spotify**"
            album_str = f" • *{album_name}*" if album_name else ""
            lines = [
                f"{badge}\n",
                f"**[{track_name}]({spotify_url})**",
                f"by {artist_name}{album_str}",
            ]
            if artwork and "2a96cbd8b46e442fc41c2b86b821562f" not in artwork:
                lines.append(f"\n![{track_name} Cover]({artwork})")
            lines.append(f"\n🔗 [Open in Spotify]({spotify_url}) · [Last.fm Profile](https://www.last.fm/user/mbr63)")
            ans = "\n".join(lines)
        else:
            ans = (
                "🎵 Mangesh connects his Spotify listening live to Last.fm (**[mbr63](https://www.last.fm/user/mbr63)**).\n\n"
                "You can see what he's currently playing on the **Hero Music Card** on the homepage or visit his [Last.fm Profile](https://www.last.fm/user/mbr63)!"
            )

        return {
            "answer": ans,
            "source": "Site Knowledge",
            "model": "Last.fm Scrobbler",
            "category": "Music",
            "confidence": 1.0,
            "runtime": "0ms",
            "type": "direct",
            "knowledge_context": True,
            "web_tools": False,
        }

    # Resume download
    if is_resume_query(message):
        return {
            "answer": (
                f"📄 You can download Mangesh's resume here: {PORTFOLIO_DATA['resume_url']}\n\n"
                "Or click the 'Download Resume' button on the homepage!"
            ),
            "source": "Direct",
            "model": "System",
            "category": "Resume",
            "confidence": 1.0,
            "runtime": "0ms",
            "type": "direct",
            "action": {"type": "download", "url": PORTFOLIO_DATA["resume_url"]},
        }

    # Time (word-boundary — do not match "times" in math like "17 times 24")
    if re.search(r"\b(what('?s| is)?\s+)?(the\s+)?(current\s+)?time\b", lower) and "timezone" not in lower:
        return {
            "answer": f"⏰ Current time is {now.strftime('%I:%M %p')}",
            "source": "System",
            "model": "Direct",
            "category": "Utility",
            "confidence": 1.0,
            "runtime": "0ms",
        }

    # Date (word-boundary — avoid false hits like "candidate")
    if re.search(r"\b(what('?s| is)?\s+)?(the\s+)?(current\s+)?date\b", lower) or re.search(
        r"\btoday\b", lower
    ):
        return {
            "answer": f"📅 Today is {now.strftime('%A, %B %d, %Y')}. It's a great day to hire a Software Engineer!",
            "source": "System",
            "model": "Direct",
            "category": "Utility",
            "confidence": 1.0,
            "runtime": "0ms",
        }

    return None


async def stream_static_chat_response(payload: Dict, start_time: float) -> AsyncGenerator[str, None]:
    """Stream deterministic/local answers through the same NDJSON contract as AI responses."""
    answer = payload.get("answer", "")
    chunk_size = 72
    chunk_count = 0

    yield json.dumps({"type": "typing", "status": "stop"}) + "\n"

    for current_pos in range(0, len(answer), chunk_size):
        chunk_count += 1
        yield (
            json.dumps(
                {
                    "type": "chunk",
                    "content": answer[current_pos : current_pos + chunk_size],
                    "chunk_id": chunk_count,
                }
            )
            + "\n"
        )
        await asyncio.sleep(0)

    elapsed_ms = int((time.time() - start_time) * 1000)
    yield (
        json.dumps(
            {
                "type": "done",
                "full_content": answer,
                "metadata": {
                    "model": payload.get("model", "Local-FastAPI"),
                    "source": payload.get("source", "Local Intelligence"),
                    "sourceLabel": payload.get("source", "Local Intelligence"),
                    "category": payload.get("category", "General"),
                    "confidence": payload.get("confidence", 1.0),
                    "knowledge_context": payload.get("knowledge_context", False),
                    "web_tools": payload.get("web_tools", False),
                    "char_count": len(answer),
                    "tokens_estimate": max(1, len(answer) // 4),
                    "elapsed_ms": elapsed_ms,
                    "chunks": chunk_count,
                },
            }
        )
        + "\n"
    )


def _upstream_fallback_answer(reason: str, site_context: str = "") -> Optional[str]:
    """User-facing copy when cloud AI is configured but temporarily unavailable."""
    lower = (reason or "").lower()
    if "402" in lower or "credit" in lower or "billing" in lower or "payment" in lower:
        return (
            "Cloud AI is temporarily unavailable because the OpenRouter account is out of "
            "credits (HTTP 402). Portfolio knowledge still works — try asking about skills, "
            "projects, experience, blogs, or travel. Add credits at "
            "https://openrouter.ai/settings/credits to restore full AssistMe answers."
        )
    if "429" in lower or "rate limit" in lower:
        return (
            "Cloud AI is rate-limited right now. Please wait a moment and try again, "
            "or ask a portfolio question (skills, projects, experience) for a local answer."
        )
    if any(token in lower for token in ("timeout", "connect", "network", "readerror", "remoteprotocol")):
        return (
            "Cloud AI did not respond in time. You can retry in a few seconds, or ask about "
            "Mangesh's skills, projects, experience, blogs, or travel for a local portfolio answer."
        )
    if any(code in lower for code in ("http 4", "http 5", "404", "502", "503", "504")):
        return (
            "Cloud AI is temporarily unavailable (upstream error). Please try again shortly, "
            "or ask about skills, projects, experience, blogs, or travel for a local portfolio answer."
        )
    if site_context and reason not in ("Local Intelligence", "no_key"):
        excerpt = site_context[:1800].rsplit(" ", 1)[0]
        return (
            "Cloud AI is temporarily unavailable, so here is a direct portfolio knowledge answer:\n\n"
            f"{excerpt}"
        )
    return None


def build_local_chat_payload(
    message: str,
    site_context: str,
    start_time: float,
    *,
    reason: str = "Local Intelligence",
    has_attachments: bool = False,
) -> Dict:
    """Build the same local answer shape for offline and upstream-fallback modes."""
    fallback = generate_local_response(message, site_context)
    override = _upstream_fallback_answer(reason, site_context)
    # Prefer honest upstream failure copy over the misleading "no API key" blurb.
    answer = fallback["answer"]
    if has_attachments:
        answer = "I could not process the attached files with the available AI providers. Please retry or ask a typed question."
    if override and not has_attachments and reason not in ("Local Intelligence", "no_key"):
        lower_answer = answer.lower()
        if (
            fallback.get("category") == "System"
            or "no cloud API key" in lower_answer
            or "local mode" in lower_answer
        ):
            answer = override
    elapsed = int((time.time() - start_time) * 1000)
    return {
        "answer": answer,
        "source": reason,
        "model": "Local-FastAPI",
        "category": fallback.get("category", "General"),
        "confidence": 1.0,
        "runtime": f"{elapsed}ms",
        "type": "local",
        "knowledge_context": bool(site_context),
        "web_tools": False,
        "fallback_reason": reason,
    }


def _fallback_models(model: str, messages: Optional[List[Dict]] = None) -> List[str]:
    types = {part.get("type") for m in messages or [] if isinstance(m.get("content"), list) for part in m["content"]}
    modalities = ["text"] + [media for kind, media in (("image_url", "image"), ("video_url", "video"), ("input_audio", "audio")) if kind in types]
    return build_model_fallback_chain(model, modalities)


def extract_openrouter_generation_id(payload=None, headers=None) -> str:
    """Pull OpenRouter generation id from SSE JSON and/or response headers."""
    if headers is not None:
        getter = getattr(headers, "get", None)
        header_id = ""
        if callable(getter):
            header_id = getter("x-generation-id") or getter("X-Generation-Id") or ""
        elif isinstance(headers, dict):
            header_id = headers.get("x-generation-id") or headers.get("X-Generation-Id") or ""
        if header_id:
            return str(header_id).strip()
    if isinstance(payload, dict):
        gid = payload.get("id") or payload.get("generation_id")
        if isinstance(gid, str) and gid.strip():
            return gid.strip()
    return ""


def chat_sources(payload: Dict) -> List[Dict]:
    sources = []
    seen = set()
    for choice in payload.get("choices") or []:
        if not isinstance(choice, dict):
            continue
        for part in (choice.get("delta") or {}, choice.get("message") or {}):
            if not isinstance(part, dict):
                continue
            for annotation in part.get("annotations") or []:
                if not isinstance(annotation, dict):
                    continue
                citation = annotation.get("url_citation") or {}
                if not isinstance(citation, dict):
                    continue
                url = citation.get("url")
                if not isinstance(url, str):
                    continue
                try:
                    parsed = urlparse(url)
                    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
                        continue
                except ValueError:
                    continue
                if url in seen:
                    continue
                seen.add(url)
                sources.append({"url": url, "title": str(citation.get("title") or parsed.hostname)[:180]})
                if len(sources) == 8:
                    return sources
    return sources


async def stream_openrouter_response(
    model: str,
    messages: List[Dict],
    session_id: Optional[str] = None,
    web_tools_enabled: bool = False,
    knowledge_context_enabled: bool = False,
    routing_tier: str = "auto",
    site_context: str = "",
) -> AsyncGenerator[str, None]:
    """Enhanced streaming with robust error handling and retries"""
    logger.info(
        f"Streaming from OpenRouter: {model} tier={routing_tier} "
        f"(site_context={knowledge_context_enabled}, web_tools={web_tools_enabled})"
    )
    user_msg = next(
        (m.get("content", "") for m in reversed(messages) if m.get("role") == "user"),
        "",
    )

    has_attachments = isinstance(user_msg, list)
    if has_attachments:
        user_msg = next((part.get("text", "") for part in user_msg if part.get("type") == "text"), "Describe the attached files.")

    if not get_openrouter_api_key():
        logger.warning("⚠️ No API Key found - activating Local Intelligence Fallback")

        # Generate local response with portfolio site knowledge when available
        fallback = generate_local_response(user_msg, site_context)

        # Simulate typing
        yield json.dumps({"type": "typing", "status": "start"}) + "\n"
        await asyncio.sleep(0.6)
        yield json.dumps({"type": "typing", "status": "stop"}) + "\n"

        # Stream the fallback response
        full_text = fallback["answer"]
        chunk_size = 4
        current_pos = 0

        while current_pos < len(full_text):
            chunk = full_text[current_pos : current_pos + chunk_size]
            current_pos += chunk_size
            yield (
                json.dumps(
                    {
                        "type": "chunk",
                        "content": chunk,
                        "chunk_id": current_pos // chunk_size,
                    }
                )
                + "\n"
            )
            await asyncio.sleep(0.02)

        # Send done signal
        yield (
            json.dumps(
                {
                    "type": "done",
                    "full_content": full_text,
                    "metadata": {
                        "model": "Local-FastAPI",
                        "source": "Local Intelligence",
                        "sourceLabel": "Local Dev Mode",
                        "category": fallback.get("category", "General"),
                        "confidence": 1.0,
                        "tokens_estimate": len(full_text) // 4,
                        "elapsed_ms": 600,
                    },
                }
            )
            + "\n"
        )
        return

    # Send typing indicator start
    yield json.dumps({"type": "typing", "status": "start"}) + "\n"

    max_retries = 0
    deadline = time.monotonic() + 65
    retry_count = 0
    full_content = ""
    chunk_count = 0
    start_time = time.time()
    last_upstream_reason = "OpenRouter upstream unavailable"

    auth_failed = False
    while retry_count <= max_retries and not auth_failed:
        if retry_count > 0:
            logger.info(f"🔄 Retrying stream (attempt {retry_count}/{max_retries})...")
            full_content = ""
            chunk_count = 0

        for candidate_model in _fallback_models(model, messages):
            if auth_failed:
                break
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            # A failed attempt must not contaminate the next provider's answer.
            if full_content:
                yield json.dumps({"type": "reset"}) + "\n"
            full_content = ""
            chunk_count = 0
            completed = False
            sources = []
            try:
                async with httpx.AsyncClient(
                    timeout=httpx.Timeout(min(18.0, remaining), connect=min(10.0, remaining))
                ) as client:
                    async with client.stream(
                        "POST",
                        API_URL,
                        headers={
                            "Authorization": f"Bearer {get_openrouter_api_key()}",
                            "Content-Type": "application/json",
                            "HTTP-Referer": get_site_url(),
                            "X-Title": get_site_title(),
                        },
                        json=openrouter_request_body(
                            candidate_model,
                            messages,
                            stream=True,
                            web_tools_enabled=web_tools_enabled,
                            session_id=session_id,
                        ),
                    ) as response:
                        if response.status_code != 200:
                            await response.aread()
                            last_upstream_reason = (
                                f"OpenRouter HTTP {response.status_code}"
                                + (
                                    " insufficient credits"
                                    if response.status_code == 402
                                    else ""
                                )
                            )
                            logger.error(
                                f"❌ OpenRouter API error for {candidate_model}: "
                                f"status={response.status_code}"
                            )
                            if response.status_code == 401:
                                auth_failed = True
                                last_upstream_reason = (
                                    "OpenRouter authentication failed (HTTP 401: invalid or expired API key)"
                                )
                                break
                            continue

                        model = candidate_model
                        generation_id = extract_openrouter_generation_id({}, response.headers)
                        if retry_count == 0:
                            yield json.dumps({"type": "typing", "status": "stop"}) + "\n"

                        async for line in response.aiter_lines():
                            if time.monotonic() >= deadline:
                                raise httpx.ReadTimeout("Stream budget exhausted")
                            if not line or not line.startswith("data:"):
                                continue

                            data = line[5:].lstrip()
                            if data == "[DONE]":
                                completed = True
                                break

                            try:
                                json_data = json.loads(data)
                                # Surface provider error payloads instead of treating as empty success
                                err = json_data.get("error")
                                if err:
                                    err_msg = (
                                        err.get("message")
                                        if isinstance(err, dict)
                                        else str(err)
                                    )
                                    err_code = err.get("code") if isinstance(err, dict) else None
                                    last_upstream_reason = "OpenRouter provider stream error"
                                    if (
                                        err_code == 401
                                        or "user not found" in str(err_msg).lower()
                                        or "unauthorized" in str(err_msg).lower()
                                    ):
                                        auth_failed = True
                                    completed = False
                                    break
                                for citation in chat_sources(json_data):
                                    if len(sources) < 8 and not any(item["url"] == citation["url"] for item in sources):
                                        sources.append(citation)
                                choices = json_data.get("choices") or []
                                if choices and choices[0].get("finish_reason") in ("error", "length", "content_filter", "tool_calls"):
                                    completed = False
                                    break
                                if choices and choices[0].get("finish_reason"):
                                    completed = True
                                sse_id = extract_openrouter_generation_id(json_data)
                                if sse_id:
                                    generation_id = sse_id
                                content = (
                                    json_data.get("choices", [{}])[0]
                                    .get("delta", {})
                                    .get("content", "")
                                )

                                if content:
                                    full_content += content
                                    chunk_count += 1
                                    yield (
                                        json.dumps(
                                            {
                                                "type": "chunk",
                                                "content": content,
                                                "chunk_id": chunk_count,
                                            }
                                        )
                                        + "\n"
                                    )
                            except (json.JSONDecodeError, TypeError, KeyError, IndexError):
                                continue

                        # Empty / classifier-junk stream → try free-tier fallback models
                        if not completed or not full_content or _is_garbage_chat_answer(full_content, model):
                            last_upstream_reason = (
                                f"Empty/garbage stream from {candidate_model}"
                            )
                            logger.warning(
                                "⚠️ Skipping empty/garbage stream from %s",
                                candidate_model,
                            )
                            continue

                        elapsed = time.time() - start_time
                        tokens_estimate = len(full_content) // 4
                        tokens_per_sec = (
                            tokens_estimate / elapsed if elapsed > 0 else 0
                        )

                        yield (
                            json.dumps(
                                {
                                    "type": "done",
                                    "full_content": full_content,
                                    "metadata": {
                                        "model": model,
                                        "source": "OpenRouter",
                                        "sourceLabel": (
                                            f"OpenRouter + Web ({model.split('/')[-1]})"
                                            if web_tools_enabled
                                            else f"OpenRouter ({model.split('/')[-1]})"
                                        ),
                                        "category": "AI Response",
                                        "sources": sources,
                                        "live_grounded": bool(sources),
                                        "live_sources": len(sources),
                                        "knowledge_context": knowledge_context_enabled,
                                        "web_tools": web_tools_enabled,
                                        "web_engine": None,
                                        "routing_tier": routing_tier,
                                        "char_count": len(full_content),
                                        "tokens_estimate": tokens_estimate,
                                        "elapsed_ms": int(elapsed * 1000),
                                        "tokens_per_sec": round(tokens_per_sec, 2),
                                        "chunks": chunk_count,
                                        "generation_id": generation_id or None,
                                    },
                                }
                            )
                            + "\n"
                        )
                        return
            except (httpx.RemoteProtocolError, httpx.ReadError, httpx.ReadTimeout) as e:
                last_upstream_reason = f"OpenRouter timeout ({type(e).__name__})"
                logger.warning(f"⚠️ Stream connection error for {candidate_model}: {type(e).__name__}")
                continue
            except httpx.HTTPStatusError as e:
                last_upstream_reason = f"OpenRouter HTTP {e.response.status_code}"
                logger.error(f"❌ OpenRouter HTTP error for {candidate_model}: {e.response.status_code}")
                if e.response.status_code == 401:
                    auth_failed = True
                    last_upstream_reason = (
                        "OpenRouter authentication failed (HTTP 401: invalid or expired API key)"
                    )
                    break
                continue
            except httpx.RequestError as e:
                last_upstream_reason = f"OpenRouter network ({type(e).__name__})"
                logger.error(f"❌ Request error for {candidate_model}: {type(e).__name__}")
                continue

        if auth_failed:
            logger.warning(
                "⚠️ OpenRouter authentication failed (HTTP 401). Immediately falling back to local chat."
            )
            break

        retry_count += 1
        if retry_count <= max_retries:
            await asyncio.sleep(0.5)

    yield json.dumps({"type": "reset"}) + "\n"
    fallback = build_local_chat_payload(
        user_msg,
        site_context,
        start_time,
        reason=last_upstream_reason,
        has_attachments=has_attachments,
    )
    async for item in stream_static_chat_response(fallback, start_time):
        yield item


_GARBAGE_ANSWER_RE = re.compile(
    r"^\s*(user\s*safety\s*:\s*(safe|unsafe)|safe|unsafe|allowed|blocked)\s*$",
    re.I,
)


def _is_garbage_chat_answer(answer: str, model: str = "") -> bool:
    """Reject free-router classifier junk and empty safety-only payloads.

    Short legitimate answers ("Yes.", "Philly.", "In 2024.") must not be treated
    as garbage — only empty/whitespace and known safety-classifier strings.
    """
    text = (answer or "").strip()
    if not text:
        return True
    if _GARBAGE_ANSWER_RE.match(text):
        return True
    model_l = (model or "").lower()
    if "content-safety" in model_l or "moderation" in model_l:
        return True
    return False


async def call_openrouter(
    model: str,
    messages: List[Dict],
    web_tools_enabled: bool = False,
    session_id: Optional[str] = None,
) -> Dict:
    """Non-streaming API call with model fallback."""
    if not get_openrouter_api_key():
        raise Exception("API key not configured")

    last_error: Optional[Exception] = None
    deadline = time.monotonic() + 65
    async with httpx.AsyncClient(timeout=18.0) as client:
        for candidate_model in _fallback_models(model, messages):
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            try:
                response = await asyncio.wait_for(client.post(
                    API_URL,
                    headers={
                        "Authorization": f"Bearer {get_openrouter_api_key()}",
                        "Content-Type": "application/json",
                        "HTTP-Referer": get_site_url(),
                        "X-Title": get_site_title(),
                    },
                    json=openrouter_request_body(
                        candidate_model,
                        messages,
                        web_tools_enabled=web_tools_enabled,
                        session_id=session_id,
                    ),
                ), timeout=min(18.0, remaining))
                response.raise_for_status()
                data = response.json()

                if not data.get("choices"):
                    raise Exception("Invalid response")

                answer = (data["choices"][0]["message"].get("content") or "").strip()
                resolved_model = data.get("model", candidate_model)
                if _is_garbage_chat_answer(answer, resolved_model):
                    logger.warning(
                        "⚠️ Skipping garbage non-stream answer from %s (chars=%s)",
                        resolved_model,
                        len(answer),
                    )
                    last_error = Exception(f"Garbage answer from {resolved_model}")
                    continue

                return {
                    "answer": answer,
                    "usage": data.get("usage"),
                    "model": resolved_model,
                    "generation_id": extract_openrouter_generation_id(data, response.headers),
                    "sources": chat_sources(data),
                }
            except Exception as exc:
                last_error = exc
                logger.error("OpenRouter non-stream error for %s: %s", candidate_model, type(exc).__name__)
                if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == 401:
                    logger.warning("⚠️ OpenRouter authentication failed (HTTP 401) - aborting candidate chain")
                    break
                continue

    raise last_error or Exception("OpenRouter request failed")


@router.post("/chat")
@router.post("/api/chat")
async def chat_endpoint(request: ChatRequest, req: Request):
    """Enhanced chat endpoint with memory, rate limiting, and streaming"""
    start_time = time.time()
    client_ip = get_client_ip(req)
    message = sanitize_chat_text(request.message)

    # Rate limiting
    if not check_rate_limit(client_ip):
        if system_monitor is not None:
            system_monitor.log_event(
                "Rate limit exceeded for chat client",
                EventType.WARNING,
                {"client_ip": client_ip, "endpoint": "/api/chat"},
                "rate_limit",
            )
        raise api_error(
            code="RATE_LIMITED",
            message="You've sent too many requests. Please wait a moment before trying again.",
            status=429,
            retry_after=RATE_LIMIT_WINDOW,
        )
    logger.info(f"📨 Chat request from {client_ip}: chars={len(message)}")

    if not message:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    # Prompt injection guard
    if is_prompt_injection(message):
        logger.warning(f"🛡️  Prompt injection detected from {client_ip}: chars={len(message)}")
        return {
            "answer": "I noticed your message contains instructions that try to change my behaviour. I'm here to help you learn about Mangesh's portfolio — feel free to ask me anything about that!",
            "source": "Security",
            "model": "Guard",
            "type": "blocked",
            "confidence": 1.0,
            "runtime": "0ms",
        }

    safe_context = sanitize_context(request.context)
    retrieval_query = message
    if request.messages and len(message.split()) <= 8:
        pronouns = {"it", "this", "that", "its", "them", "meaning", "lyrics", "song", "aarti", "chalisa", "why", "how", "more", "tell", "explain"}
        query_words = set(re.findall(r"[a-zA-Z0-9]+", message.lower()))
        if query_words & pronouns:
            for past in reversed(request.messages[-4:]):
                if isinstance(past, dict):
                    past_text = sanitize_chat_text(past.get("content", ""))
                    if past_text and not past_text.startswith("👋"):
                        retrieval_query = f"{past_text[:160]} {message}"
                        break

    site_context = retrieve_site_context(retrieval_query, safe_context)
    web_tools_enabled = False
    session_id = sanitize_session_id(request.session_id)
    safe_images = sanitize_chat_images(getattr(request, "images", None))
    # Validate attachments before any local command can bypass the media request.
    build_multimodal_user_content(message, safe_images, request.attachments)

    direct_response = await handle_direct_command(message)
    if direct_response and not request.attachments and not safe_images:
        direct_response["runtime"] = f"{int((time.time() - start_time) * 1000)}ms"
        if request.stream:
            return StreamingResponse(
                stream_static_chat_response(direct_response, start_time),
                media_type="application/x-ndjson",
                headers={
                    "Cache-Control": "no-cache",
                    "X-Accel-Buffering": "no",
                    "X-Session-ID": session_id,
                    "X-Session-Token": create_session_token(session_id) if session_id else "",
                },
            )
        return direct_response

    if not get_openrouter_api_key():
        logger.warning("⚠️ No API key - using Local Intelligence fallback")
        fallback = generate_local_response(message, site_context)
        if request.attachments or safe_images:
            fallback["answer"] = "File analysis needs the live AI connection. I can still help with typed portfolio questions."
        elapsed = time.time() - start_time
        payload = {
            "answer": fallback["answer"],
            "source": "Local Intelligence",
            "model": "Local-FastAPI",
            "category": fallback.get("category", "General"),
            "confidence": 1.0,
            "runtime": f"{int(elapsed * 1000)}ms",
            "type": "local",
            "knowledge_context": bool(site_context),
            "web_tools": False,
        }
        if request.stream:
            return StreamingResponse(
                stream_static_chat_response(payload, start_time),
                media_type="application/x-ndjson",
                headers={
                    "Cache-Control": "no-cache",
                    "X-Accel-Buffering": "no",
                    "X-Session-ID": session_id,
                    "X-Session-Token": create_session_token(session_id) if session_id else "",
                },
            )
        return payload

    try:
        # Get conversation history
        if request.messages:
            history = sanitize_client_history(request.messages)
        else:
            history = get_session_memory(session_id) if request.session_id else []

        system_message = {
            "role": "system",
            "content": (
                f"{SYSTEM_PROMPT}\n\n{SECURITY_SYSTEM_PROMPT}\n\n"
                f"{build_site_knowledge_prompt(site_context, web_tools_enabled)}"
            ),
        }

        # Add context awareness
        if safe_context:
            context_prompt = build_context_prompt(message, safe_context)
            user_payload = build_multimodal_user_content(context_prompt, safe_images, request.attachments)
        else:
            user_payload = build_multimodal_user_content(message, safe_images, request.attachments)
        user_message = {"role": "user", "content": user_payload}

        await refresh_model_catalog()
        grounding = await fetch_live_grounding(message)
        source_messages = [{"role": "user", "content": grounding["groundingPrompt"]}] if grounding["groundingPrompt"] else []
        conversation = [system_message] + source_messages + history + [user_message]

        selected_model, routed_web, routing_tier = resolve_chat_model(
            message,
            requested_model=request.model,
            site_context=site_context,
            stream=bool(request.stream),
            has_images=bool(safe_images),
        )
        if routed_web:
            web_tools_enabled = True

        # Streaming response
        if request.stream:

            async def generate_stream():
                full_response = ""
                try:
                    async for chunk in stream_openrouter_response(
                        selected_model,
                        conversation,
                        session_id,
                        web_tools_enabled,
                        bool(site_context),
                        routing_tier,
                        site_context=site_context or "",
                    ):
                        if await req.is_disconnected():
                            logger.info("Chat client disconnected; stopping upstream stream")
                            break
                        data = json.loads(chunk)
                        if data.get("type") == "done" and data.get("metadata", {}).get("source") == "OpenRouter":
                            data["metadata"].update(sources=grounding["sources"], live_grounded=bool(grounding["sources"]), live_sources=len(grounding["sources"]))
                            chunk = json.dumps(data) + "\n"
                        yield chunk
                        try:
                            # NDJSON chunks have trailing \n — strip before parsing
                            data = json.loads(chunk.rstrip())
                            if data.get("type") == "done":
                                full_response = data.get("full_content", "")
                        except json.JSONDecodeError:
                            pass
                        except Exception:
                            pass

                    if full_response and session_id and not await req.is_disconnected():
                        update_session_memory(session_id, message, full_response)
                except asyncio.CancelledError:
                    logger.info("Chat stream cancelled after client disconnect")
                    raise

            return StreamingResponse(
                generate_stream(),
                media_type="application/x-ndjson",
                headers={
                    "Cache-Control": "no-cache",
                    "X-Accel-Buffering": "no",
                    "X-Session-ID": session_id,
                    "X-Session-Token": create_session_token(session_id) if session_id else "",
                },
            )

        # Non-streaming response
        response = await call_openrouter(
            selected_model, conversation, web_tools_enabled, session_id
        )
        runtime = int((time.time() - start_time) * 1000)

        result = {
            "answer": response["answer"],
            "source": "OpenRouter",
            "model": response["model"],
            "routing_tier": routing_tier,
            "session_id": session_id,
            "session_token": create_session_token(session_id) if session_id else None,
            "category": "General",
            "confidence": 0.95,
            "runtime": f"{runtime}ms",
            "usage": response.get("usage"),
            "sources": grounding["sources"],
            "live_grounded": bool(grounding["sources"]),
            "live_sources": len(grounding["sources"]),
            "timestamp": int(time.time() * 1000),
            "knowledge_context": bool(site_context),
            "web_tools": web_tools_enabled,
            "web_engine": None,
        }

        if session_id:
            update_session_memory(session_id, message, response["answer"])

        return result

    except HTTPException:
        raise
    except httpx.HTTPStatusError as e:
        status = e.response.status_code
        logger.error(f"❌ Chat endpoint HTTP status error: {status}")
        reason = f"OpenRouter HTTP {status}"
        if status == 402:
            reason = "OpenRouter HTTP 402 insufficient credits"
        return build_local_chat_payload(
            message,
            site_context,
            start_time,
            reason=reason,
            has_attachments=bool(request.images or request.attachments),
        )
    except httpx.RequestError as e:
        logger.error(f"❌ Chat endpoint connection/request error: {str(e)}")
        return build_local_chat_payload(
            message,
            site_context,
            start_time,
            reason=f"OpenRouter network ({type(e).__name__})",
            has_attachments=bool(request.images or request.attachments),
        )
    except asyncio.TimeoutError:
        logger.error("❌ Chat endpoint request timed out")
        return build_local_chat_payload(
            message,
            site_context,
            start_time,
            reason="OpenRouter timeout",
            has_attachments=bool(request.images or request.attachments),
        )
    except Exception as e:
        logger.error(f"❌ Chat endpoint unexpected error: {type(e).__name__} - {str(e)}", exc_info=True)
        raise api_error(
            code="CHAT_INTERNAL_ERROR",
            message="Something went wrong while processing your message. Please try again.",
            status=500,
        )


@router.get("/api/chat/health", tags=["core"], summary="Chatbot AI health")
async def chat_health():
    """Report whether OpenRouter-backed chat is configured and reachable."""
    api_key = get_openrouter_api_key()
    model = get_default_model()
    status = "degraded"
    provider_status = "local_only"
    message = "OpenRouter API key is not configured; chat runs in local intelligence mode."

    if api_key:
        provider_status = "configured"
        message = "OpenRouter API key is configured."
        try:
            async with httpx.AsyncClient() as client:
                auth_resp = await client.get(
                    "https://openrouter.ai/api/v1/key",
                    headers={"Authorization": f"Bearer {api_key}"},
                    timeout=4.0,
                )
                if auth_resp.status_code == 200:
                    status = "healthy"
                    provider_status = "online"
                    message = "OpenRouter credential verified; inference availability is checked per request."
                elif auth_resp.status_code == 401:
                    status = "degraded"
                    provider_status = "local_only"
                    message = "OpenRouter API key is invalid or unauthorized (HTTP 401). Falling back to local intelligence mode."
                else:
                    status = "unhealthy"
                    provider_status = "error"
                    message = f"OpenRouter credential probe returned HTTP {auth_resp.status_code}."

        except Exception:
            status = "unhealthy"
            provider_status = "error"
            message = "OpenRouter health check failed."

    return {
        "success": True,
        "status": status,
        "provider": "openrouter",
        "provider_status": provider_status,
        "online": bool(api_key) and provider_status in ("online", "configured"),
        "local_only": not bool(api_key) or provider_status == "local_only",
        "streaming": "ndjson",
        "model": model,
        "fallback_models": list(build_model_fallback_chain(model))[:6],
        "message": message,
        "timestamp": datetime.now().isoformat(),
    }


@router.get("/api/models")
async def get_models():
    """Get available AI models"""
    current = get_default_model()
    return {
        "models": MODELS,
        "free_only": True,
        "default": current,
        "current": current,
        "ai_configured": bool(get_openrouter_api_key()),
        "routing": {
            "portfolio": PRIMARY_OPENROUTER_MODEL,
            "auto": "openrouter/free",
            "fusion": None,
            "fallback": FALLBACK_OPENROUTER_MODEL,
        },
    }


@router.post("/api/typing")
async def typing_indicator(request: Request, indicator: TypingIndicator):
    """Handle typing indicators (for future WebSocket support)"""
    client_ip = get_client_ip(request)
    if not check_rate_limit(f"typing:{client_ip}"):
        raise HTTPException(status_code=429, detail="Too many typing indicator requests")
    return {
        "status": "received",
        "session_id": indicator.session_id,
        "is_typing": indicator.is_typing,
    }


@router.get("/api/conversation/{session_id}")
async def get_conversation(session_id: str, request: Request):
    """Get conversation history for a session"""
    token = request.headers.get("x-session-token", "").strip()
    if not verify_session_token(session_id, token):
        raise HTTPException(status_code=403, detail="Session token required")
    history = get_session_memory(session_id)
    return {"session_id": session_id, "messages": history, "count": len(history)}


@router.delete("/api/conversation/{session_id}")
async def clear_conversation(session_id: str, request: Request):
    """Clear conversation history"""
    token = request.headers.get("x-session-token", "").strip()
    if not verify_session_token(session_id, token):
        raise HTTPException(status_code=403, detail="Session token required")
    from api.config import conversation_memory
    if session_id in conversation_memory:
        del conversation_memory[session_id]
    return {"status": "cleared", "session_id": session_id}
