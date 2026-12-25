"""Tests for chat API validation and error handling."""

import os

import httpx
import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("VERCEL_ENV", "production")

from api.config import (
    adaptive_llm_params,
    build_context_prompt,
    build_multimodal_user_content,
    normalize_openrouter_model,
    rate_limit_store,
    sanitize_context,
)
from api.index import app
from api.routes.chat import openrouter_request_body
from api.site_knowledge import (
    format_blog_release_summary,
    format_usa_state_summary,
    get_blog_posts,
    retrieve_site_context,
    should_use_web_tools,
)


@pytest.fixture
def client():
    rate_limit_store.clear()
    return TestClient(app)


def test_chat_rejects_whitespace_only_message(client):
    response = client.post("/api/chat", json={"message": "   ", "stream": False})

    assert response.status_code == 400


def test_chat_rate_limited_returns_429(client, monkeypatch):
    monkeypatch.setattr("api.routes.chat.check_rate_limit", lambda _client_ip: False)

    response = client.post("/api/chat", json={"message": "hello", "stream": False})

    assert response.status_code == 429
    payload = response.json()
    assert payload["success"] is False
    assert payload["error"]["type"] == "http_error"


def test_site_knowledge_retrieves_travel_and_monitor_pages():
    travel = retrieve_site_context("What is on the travel atlas page?", {})
    monitor = retrieve_site_context("Explain the system monitor APIs", {})

    assert "Travel Atlas" in travel
    assert "cities" in travel.lower()
    assert "System Monitor" in monitor
    assert "api" in monitor.lower()


def test_web_tools_are_gated_to_fresh_external_questions():
    site_context = retrieve_site_context("What is on the travel atlas page?", {})

    assert should_use_web_tools("What is on the travel atlas page?", site_context) is False
    assert should_use_web_tools("latest OpenRouter Parallel web search updates", site_context) is True


def test_openrouter_body_never_enables_paid_web_tools():
    messages = [{"role": "user", "content": "latest OpenRouter updates"}]

    plain = openrouter_request_body("google/gemini-2.5-flash", messages)
    with_tools = openrouter_request_body(
        "google/gemini-2.5-flash",
        messages,
        web_tools_enabled=True,
    )

    assert "tools" not in plain
    assert "tools" not in with_tools
    assert with_tools["model"].endswith(":free")
    assert with_tools["provider"]["max_price"] == {"prompt": 0, "completion": 0}


def test_quick_queries_disable_reasoning_overhead():
    body = openrouter_request_body(
        "nvidia/nemotron-3.5-lightning:free",
        [{"role": "user", "content": "who is apple ceo?"}],
    )

    assert body["reasoning"] == {"effort": "none", "exclude": True}
    assert body["include_reasoning"] is False
    assert body["max_tokens"] == 800


def test_deep_queries_exclude_reasoning_traces_without_forcing_effort_none():
    body = openrouter_request_body(
        "nvidia/nemotron-3-ultra-550b-a55b:free",
        [{"role": "user", "content": "Compare recent AI models and research their trade-offs."}],
    )

    assert body["reasoning"] == {"exclude": True}
    assert "effort" not in body["reasoning"]
    assert body["include_reasoning"] is False


def test_multimodal_requests_are_not_classified_as_quick():
    image = openrouter_request_body(
        "google/gemma-4-26b-a4b-it:free",
        [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "Who is in this image?"},
                    {"type": "image_url", "image_url": {"url": _TINY_PNG}},
                ],
            }
        ],
    )
    audio = openrouter_request_body(
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
        [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "Transcribe this clip"},
                    {"type": "input_audio", "input_audio": {"data": "AAAA", "format": "wav"}},
                ],
            }
        ],
    )

    assert image["reasoning"] == {"exclude": True}
    assert image["max_tokens"] != 800
    assert audio["reasoning"] == {"exclude": True}
    assert audio["max_tokens"] != 800


def test_deprecated_openrouter_model_maps_to_current_supported_model():
    assert normalize_openrouter_model("x-ai/grok-4.1-fast") == "nvidia/nemotron-3-ultra-550b-a55b:free"
    assert normalize_openrouter_model("missing/provider-model") == "nvidia/nemotron-3-ultra-550b-a55b:free"


def test_chat_upstream_http_error_returns_local_fallback(client, monkeypatch):
    monkeypatch.setattr("api.routes.chat.get_openrouter_api_key", lambda: "configured")

    async def fail_model_call(*_args, **_kwargs):
        request = httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions")
        response = httpx.Response(
            404,
            request=request,
            text='{"error":{"message":"model deprecated","code":404}}',
        )
        raise httpx.HTTPStatusError("model deprecated", request=request, response=response)

    monkeypatch.setattr("api.routes.chat.call_openrouter", fail_model_call)

    response = client.post(
        "/api/chat",
        json={"message": "hello", "stream": False},
    )

    assert response.status_code == 200
    payload = response.json()
    # Upstream HTTP errors use a specific reason instead of the generic offline label.
    assert payload["source"] == "OpenRouter HTTP 404"
    assert payload["model"] == "Local-FastAPI"
    assert payload.get("fallback_reason") == "OpenRouter HTTP 404"
    assert payload.get("type") == "local"
    assert "temporarily unavailable" in payload["answer"].lower()


def test_chat_local_mode_uses_public_site_knowledge(client, monkeypatch):
    monkeypatch.setattr("api.routes.chat.get_openrouter_api_key", lambda: "")

    response = client.post(
        "/api/chat",
        json={"message": "What is on the travel atlas page?", "stream": False},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["source"] == "Local Intelligence"
    assert payload["knowledge_context"] is True
    assert "Travel Atlas" in payload["answer"]


def test_travel_summary_counts_usa_states_from_site_data():
    summary = format_usa_state_summary()

    assert "54 USA stops" in summary
    assert "18 states/districts" in summary
    assert "Pennsylvania" in summary
    assert "District of Columbia" in summary


def test_blog_release_summary_finds_june_2026_titles():
    summary = format_blog_release_summary("June 2026 blog releases")

    assert "WWDC 2026 Field Notes: Siri AI, App Schemas, and Liquid Glass Year Two" in summary
    assert "Gemini Notebook (formerly NotebookLM): Source Grounding Under Agentic Pressure" in summary
    assert "2026-06-12" in summary
    assert "2026-06-10" in summary


def test_blog_catalogue_includes_latest_articles():
    posts = get_blog_posts()

    assert len(posts) == 24
    september = [post for post in posts if post["date"].startswith("2026-09")]
    assert len(september) == 2
    assert all(post["date"] == "2026-09-29" for post in september)
    october = [post for post in posts if post["date"].startswith("2026-10")]
    assert len(october) == 2
    for month in range(1, 13):
        assert sum(post["date"].startswith(f"2026-{month:02d}") for post in posts) == 2
    summary = format_blog_release_summary("September 2026 blog releases")
    assert "Apple September Event 2026" in summary
    assert "OpenAI DevDay 2026" in summary
    oct_summary = format_blog_release_summary("October 2026 blog releases")
    assert "Gemini 4 Argon and Carbon" in oct_summary
    assert "Touchscreen MacBook Pro" in oct_summary
    dec_summary = format_blog_release_summary("December 2026 blog releases")
    assert "OpenAI Skydive Field Notes" in dec_summary
    assert "Google Gemini Agent Field Notes" in dec_summary
    assert "2026-12-16" in dec_summary
    nov_summary = format_blog_release_summary("November 2026 blog releases")
    assert "GTA VI Field Notes" in nov_summary
    assert "Nue Health Field Notes" in nov_summary


def test_chat_local_mode_answers_travel_state_and_blog_release_questions(client, monkeypatch):
    monkeypatch.setattr("api.routes.chat.get_openrouter_api_key", lambda: "")

    states = client.post(
        "/api/chat",
        json={"message": "How many states have I visited in USA?", "stream": False},
    ).json()
    blogs = client.post(
        "/api/chat",
        json={"message": "What two new blogs released in June 2026?", "stream": False},
    ).json()

    assert "18 states/districts" in states["answer"]
    assert "54 USA stops" in states["answer"]
    assert "WWDC 2026 Field Notes" in blogs["answer"]
    assert "Gemini Notebook (formerly NotebookLM)" in blogs["answer"]


def test_chat_direct_travel_answer_bypasses_model_when_key_exists(client, monkeypatch):
    monkeypatch.setattr("api.routes.chat.get_openrouter_api_key", lambda: "configured")

    async def fail_model_call(*_args, **_kwargs):
        raise AssertionError("Direct site-data answers should not call OpenRouter")

    monkeypatch.setattr("api.routes.chat.call_openrouter", fail_model_call)

    response = client.post(
        "/api/chat",
        json={"message": "How many states of USA have I visited?", "stream": False},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["source"] == "Site Knowledge"
    assert payload["model"] == "Travel Atlas Index"
    assert "18 states/districts" in payload["answer"]
    assert "54 USA stops" in payload["answer"]


def test_chat_local_stream_returns_ndjson_site_answer(client, monkeypatch):
    monkeypatch.setattr("api.routes.chat.get_openrouter_api_key", lambda: "")

    with client.stream(
        "POST",
        "/api/chat",
        json={"message": "How many states of USA have I visited?", "stream": True},
    ) as response:
        body = "".join(response.iter_text())

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/x-ndjson")
    assert '"type": "chunk"' in body
    assert "18 states/districts" in body


def test_local_mode_does_not_match_work_inside_networking(client, monkeypatch):
    monkeypatch.setattr("api.routes.chat.get_openrouter_api_key", lambda: "")

    response = client.post(
        "/api/chat",
        json={
            "message": "Explain the difference between TCP and UDP in networking.",
            "stream": False,
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["category"] != "Experience"
    assert "Professional Experience" not in payload["answer"]


def test_chat_health_reports_provider_status(client, monkeypatch):
    monkeypatch.setattr("api.routes.chat.get_openrouter_api_key", lambda: "")

    response = client.get("/api/chat/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["provider"] == "openrouter"
    assert payload["provider_status"] == "local_only"
    assert payload["streaming"] == "ndjson"


def test_local_career_answer_keeps_ioasiz_piscataway_and_current_pune_base():
    from api.routes.chat import generate_local_response

    career = generate_local_response("Is Mangesh open to H1B relocation?")
    assert career["category"] == "Career"
    assert "Piscataway, NJ" in career["answer"]
    assert "Pune, India" in career["answer"]
    assert "H-1B" in career["answer"]


def test_direct_time_command_does_not_match_math_times():
    import asyncio

    from api.routes.chat import handle_direct_command

    math = asyncio.run(
        handle_direct_command("Calculate 17 times 24. Reply with the exact integer only.")
    )
    assert math is None

    clock = asyncio.run(handle_direct_command("what time is it"))
    assert clock is not None
    assert "Current time" in clock["answer"]


_TINY_PNG = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


def test_adaptive_llm_params_accepts_multimodal_content_parts():
    multimodal = build_multimodal_user_content(
        "Describe this photo of my resume experience",
        [_TINY_PNG],
    )
    assert isinstance(multimodal, list)

    params = adaptive_llm_params(multimodal)
    assert params["temperature"] == 0.3
    assert params["max_tokens"] == 1200


def test_openrouter_body_accepts_multimodal_user_message():
    content = build_multimodal_user_content(
        "Who is in this image?",
        [_TINY_PNG],
    )
    body = openrouter_request_body(
        "google/gemma-4-26b-a4b-it:free",
        [{"role": "user", "content": content}],
    )

    assert body["temperature"] == 0.7
    assert body["messages"][0]["content"][0]["type"] == "text"
    assert body["messages"][0]["content"][1]["type"] == "image_url"


def test_build_context_prompt_handles_sanitized_visible_projects():
    raw = {
        "currentSection": "Home",
        "visibleProjects": [{"title": "AssistMe"}, {"title": "Portfolio"}],
    }
    safe = sanitize_context(raw)
    assert isinstance(safe["visibleProjects"], str)

    prompt = build_context_prompt("Describe this photo", safe)
    assert "[User is viewing: Home]" in prompt
    assert "AssistMe" in prompt
    assert "Portfolio" in prompt


def test_direct_changelog_command_returns_recent_releases():
    import asyncio
    from api.portfolio_public_data import LIVE_SITE_URL
    from api.routes.chat import handle_direct_command

    res = asyncio.run(handle_direct_command("what's new in the changelog"))
    assert res is not None
    assert res["category"] == "Changelog"
    assert "Recent Portfolio Releases" in res["answer"]
    assert f"{LIVE_SITE_URL}/changelog" in res["answer"]
    assert "mangeshraut.pro" not in res["answer"]


def test_site_knowledge_cites_the_live_pages_host():
    from api.portfolio_public_data import LIVE_SITE_URL

    travel = retrieve_site_context("What is on the travel atlas page?", {})
    assert f"Source: Travel Atlas page ({LIVE_SITE_URL}/travel)" in travel
    assert "https://mangeshraut.pro/" not in travel


def test_local_mode_does_not_hardcode_stale_office_holders():
    from api.routes.chat import generate_local_response

    us = generate_local_response("who is the president of the united states")
    assert us["category"] == "General Knowledge"
    assert "biden" not in us["answer"].lower()
    assert "local mode" in us["answer"].lower()

    india = generate_local_response("who is the prime minister of india")
    assert india["category"] == "General Knowledge"
    assert "local mode" in india["answer"].lower()


def test_extract_openrouter_generation_id():
    from api.routes.chat import extract_openrouter_generation_id

    assert extract_openrouter_generation_id({"id": "gen-abc123"}) == "gen-abc123"
    assert extract_openrouter_generation_id({}, {"x-generation-id": "gen-header"}) == "gen-header"
    assert extract_openrouter_generation_id({"id": "gen-sse"}, {"x-generation-id": "gen-header"}) == (
        "gen-header"
    )
    assert extract_openrouter_generation_id({"foo": 1}) == ""


def test_resume_query_does_not_match_generic_downloads():
    import asyncio
    from api.config import is_resume_query
    from api.routes.chat import generate_local_response, handle_direct_command

    networking = "TCP vs UDP: when would a game, a file download, and a video call pick each one?"
    assert is_resume_query(networking) is False
    assert is_resume_query("download your resume") is True

    local = generate_local_response(networking)
    assert local["category"] != "Resume"
    assert "download mangesh's resume" not in local["answer"].lower()

    direct = asyncio.run(handle_direct_command(networking))
    assert direct is None


def test_devotional_queries_grounded_in_portfolio_facts(client):
    """Ensure Ganapati Aarti and Hanuman Chalisa queries are answered with authentic portfolio context."""
    from api.routes.chat import generate_local_response

    ganesh_res = generate_local_response("tell me the ganpati aarti")
    assert ganesh_res["category"] == "Devotional"
    assert "Sukhkarta Dukhharta" in ganesh_res["answer"]
    assert "सुखकर्ता दुखहर्ता" in ganesh_res["answer"]
    assert "Lata Mangeshkar" in ganesh_res["answer"]

    meaning_res = generate_local_response("whats the meaning of sukhkarta")
    assert meaning_res["category"] == "Devotional"
    assert "Meaning of Shree Ganapati Aarti" in meaning_res["answer"]

    hanuman_res = generate_local_response("hanuman chalisa lyrics")
    assert hanuman_res["category"] == "Devotional"
    assert "Shree Hanuman Chalisa" in hanuman_res["answer"]


def test_multimodal_document_and_audio_payload_validation():
    import base64
    from api.config import build_multimodal_user_content
    from fastapi import HTTPException
    import pytest

    audio = "data:audio/wav;base64," + base64.b64encode(b"fixture").decode()
    parts = build_multimodal_user_content("Transcribe", attachments=[{"src": audio}])
    assert parts[1]["input_audio"]["format"] == "wav"
    text = "data:text/plain;base64," + base64.b64encode("Order 42".encode()).decode()
    parts = build_multimodal_user_content("Read", attachments=[{"src": text}])
    assert "Order 42" in parts[1]["text"]
    with pytest.raises(HTTPException):
        build_multimodal_user_content("Read", attachments=[{"src": "https://unsafe.example/file"}])
    with pytest.raises(HTTPException):
        build_multimodal_user_content("Read", attachments=["not-a-dict"])
    with pytest.raises(HTTPException):
        build_multimodal_user_content("Read", attachments=[None])


def test_local_math_and_code_snippets():
    from api.routes.chat import generate_local_response

    # Math queries
    pi_res = generate_local_response("what is value of pi?")
    assert pi_res["category"] == "Math"
    assert "3.14159" in pi_res["answer"]

    math_calc = generate_local_response("what is 25 * 4")
    assert math_calc["category"] == "Math"
    assert "100" in math_calc["answer"]

    # Code queries
    java_res = generate_local_response("hello world in java language")
    assert java_res["category"] == "Code"
    assert "public class HelloWorld" in java_res["answer"]
    assert "```java" in java_res["answer"]

    py_res = generate_local_response("hello world in python")
    assert py_res["category"] == "Code"
    assert 'print("Hello, World!")' in py_res["answer"]


def test_local_fallback_bounds_adversarial_input():
    from api.routes.chat import get_local_code_snippet, get_local_math_or_constant_answer

    assert get_local_code_snippet("print(" * 400) is None
    assert get_local_code_snippet("print hello in Java") is not None
    assert get_local_math_or_constant_answer("9" * 2000) is None
    assert "100" in get_local_math_or_constant_answer("what is 25 * 4?")
    assert get_local_math_or_constant_answer("9" * 100 + " + 1") is None


def test_provider_citations_are_safe_unique_links():
    from api.routes.chat import chat_sources
    payload = {"choices": [{"message": {"annotations": [
        {"url_citation": {"url": "https://example.com/story", "title": "Source"}},
        {"url_citation": {"url": "https://example.com/story", "title": "Duplicate"}},
        {"url_citation": {"url": "javascript:alert(1)"}},
    ]}}]}
    assert chat_sources(payload) == [{"url": "https://example.com/story", "title": "Source"}]


@pytest.mark.parametrize("finish_reason", [None, "length", "error"])
def test_stream_discards_incomplete_attempt_before_recovery(monkeypatch, finish_reason):
    import asyncio
    import json
    from api.routes.chat import stream_openrouter_response

    attempts = iter([
        [{"choices": [{"delta": {"content": "Abandoned partial answer"}}]},
         {"choices": [{"delta": {}, "finish_reason": finish_reason}]}],
        [{"choices": [{"delta": {"content": "Complete recovered answer."}, "finish_reason": "stop"}]}],
    ])

    class Response:
        status_code = 200
        headers = {}

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def aiter_lines(self):
            for event in next(attempts):
                yield "data: " + json.dumps(event)

    class Client(Response):
        def stream(self, *_args, **_kwargs):
            return Response()

    monkeypatch.setattr("api.routes.chat.httpx.AsyncClient", lambda **_kwargs: Client())
    monkeypatch.setattr("api.routes.chat.get_openrouter_api_key", lambda: "test-only-placeholder")
    monkeypatch.setattr("api.routes.chat._fallback_models", lambda *_args: ["first", "second"])

    async def collect():
        return [json.loads(frame) async for frame in stream_openrouter_response(
            "first", [{"role": "user", "content": "Explain idempotency."}]
        )]

    frames = asyncio.run(collect())
    assert any(frame["type"] == "reset" for frame in frames)
    assert frames[-1]["type"] == "done"
    assert frames[-1]["full_content"] == "Complete recovered answer."


@pytest.mark.parametrize("upstream_status", [401, 503])
def test_health_does_not_use_public_catalog_as_authentication(client, monkeypatch, upstream_status):
    urls = []

    class Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def get(self, url, **_kwargs):
            urls.append(url)
            return httpx.Response(upstream_status)

    monkeypatch.setattr("api.routes.chat.get_openrouter_api_key", lambda: "test-only-placeholder")
    monkeypatch.setattr("api.routes.chat.httpx.AsyncClient", Client)
    response = client.get("/api/chat/health")
    assert response.json()["online"] is False
    assert urls == ["https://openrouter.ai/api/v1/key"]


def test_stream_cancellation_is_not_converted_to_a_completed_answer(monkeypatch):
    import asyncio
    from api.routes.chat import stream_openrouter_response

    class Response:
        status_code = 200
        headers = {}

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def aiter_lines(self):
            raise asyncio.CancelledError()
            yield ""

    class Client(Response):
        def stream(self, *_args, **_kwargs):
            return Response()

    monkeypatch.setattr("api.routes.chat.httpx.AsyncClient", lambda **_kwargs: Client())
    monkeypatch.setattr("api.routes.chat.get_openrouter_api_key", lambda: "test-placeholder")
    monkeypatch.setattr("api.routes.chat._fallback_models", lambda *_args: ["test/model:free"])

    async def collect():
        return [frame async for frame in stream_openrouter_response(
            "test/model:free", [{"role": "user", "content": "Explain retries"}]
        )]

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(collect())
