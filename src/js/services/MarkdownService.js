import { escapeHtml } from '../utils/escape-html.js';
import {
  preprocessRichMediaMarkdown,
  POLLINATIONS_HOSTS,
  extractTrustedMediaUrl,
} from '../chatbot/rich-media.js';

/**
 * MarkdownService — Telegram-style rich chat rendering for AssistMe
 *
 * Plain responses use a lightweight HTML escape path (no vendor graph).
 * Rich GFM (tables, math/KaTeX, footnotes, spoilers, charts, etc.) lazy-loads
 * ../vendor/rich-markdown.js on first use.
 */

export const SHOW_MORE_CHAR_THRESHOLD = 8000;
export const SHOW_MORE_PREVIEW_CHARS = 4000;

export const TRUSTED_IMAGE_HOSTS = new Set([
  'mangeshraut.pro',
  'www.mangeshraut.pro',
  'mangeshraut712.github.io',
  'raw.githubusercontent.com',
  'github.com',
  'avatars.githubusercontent.com',
  'lastfm.freetls.fastly.net',
  'i.scdn.co',
  'image.pollinations.ai',
  'pollinations.ai',
  'gen.pollinations.ai',
  ...POLLINATIONS_HOSTS,
]);

const SAFE_URL_PATTERN = /^(https?:|mailto:|tel:|\/(?!\/)|#)/i;

const KATEX_TAGS = [
  'math',
  'semantics',
  'mrow',
  'mi',
  'mo',
  'mn',
  'msup',
  'msub',
  'mfrac',
  'mspace',
  'mtext',
  'annotation',
  'menclose',
  'mstyle',
  'mtable',
  'mtr',
  'mtd',
  'svg',
  'path',
  'line',
  'rect',
  'g',
];

const KATEX_ATTR = [
  'class',
  'style',
  'aria-hidden',
  'encoding',
  'xmlns',
  'width',
  'height',
  'viewBox',
  'd',
  'fill',
];

function isTrustedImageUrl(url) {
  const pollinations = extractTrustedMediaUrl(url);
  if (pollinations) return true;
  try {
    const parsed = new URL(String(url || '').trim(), 'https://mangeshraut.pro');
    if (parsed.protocol !== 'https:') return false;
    return TRUSTED_IMAGE_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function trustedImageHref(url) {
  return extractTrustedMediaUrl(url) || (isTrustedImageUrl(url) ? String(url).trim() : '');
}

const RICH_SLOT_MARKER = '§RICHSLOT';
const FENCE_LINE_RE = /\n {0,3}(?:`{3,}|~{3,})/;

// Display blocks: opener at a line start (≤3 spaces, so 4-space indented code is
// never matched), closer ends its line. The body may contain newlines and blank lines
// but never the closing delimiter, so a failed match cannot run past it.
const BLOCK_MATH_RULES = [
  /^ {0,3}\$\$((?:\\[\s\S]|\$(?!\$)|[^\\$])+?)\$\$[ \t]*(?:\n|$)/,
  /^ {0,3}\\\[((?:\\(?!\])[\s\S]|[^\\])+?)\\\][ \t]*(?:\n|$)/,
];

// Inline math. Bodies exclude backticks so a candidate can never reach into a code span.
const INLINE_MATH_RULES = [
  { re: /^\$\$((?:\\[\s\S]|\$(?!\$)|[^\\$`])+?)\$\$/, display: true },
  { re: /^\\\[((?:\\(?!\])[\s\S]|[^\\`])+?)\\\]/, display: true },
  { re: /^\\\(((?:\\(?!\))[\s\S]|[^\\`])+?)\\\)/, display: false },
  // Keep the existing single-dollar syntax while stopping before literal code.
  { re: /^\$(?!\$)([^\n$`]+?)\$(?!\$)/, display: false },
];

const BLANK_LINE_RE = /\n[ \t]*\n/;

// True when a code span opened in `prefix` (the open paragraph/text) closes in `src`.
function codeSpanContinues(tokenizer, prefix, src) {
  const blank = src.search(BLANK_LINE_RE); // spans never cross a blank line
  const text = `${prefix}\n${blank === -1 ? src : src.slice(0, blank)}`;
  const candidates = /\\|`+/g; // whole backtick runs, as Marked's inline text does
  let match;
  while ((match = candidates.exec(text)) !== null && match.index < prefix.length) {
    const rest = text.slice(match.index);
    const token = tokenizer.escape(rest) || tokenizer.codespan(rest);
    if (!token) continue;
    if (token.type === 'codespan' && match.index + token.raw.length > prefix.length) return true;
    candidates.lastIndex = match.index + token.raw.length;
  }
  return false;
}

function createMathExtensions(renderMath) {
  return [
    {
      name: 'mathBlock',
      level: 'block',
      // Only report openers at a line start. marked cuts the paragraph here; if the
      // block then fails, it re-merges the clipped paragraph with the original "\n".
      start(src) {
        const blank = src.search(BLANK_LINE_RE);
        const block = blank === -1 ? src : src.slice(0, blank);
        const candidates = /\\|`+|\n {0,3}(?:\$\$|\\\[)/g;
        let match;
        while ((match = candidates.exec(block)) !== null) {
          if (match[0].startsWith('\n')) return match.index + 1;
          const rest = block.slice(match.index);
          const token = this.lexer.tokenizer.escape(rest) || this.lexer.tokenizer.codespan(rest);
          if (token) candidates.lastIndex = match.index + token.raw.length;
        }
        return undefined;
      },
      tokenizer(src, tokens) {
        const previous = tokens.at(-1);
        if (
          (previous?.type === 'paragraph' || previous?.type === 'text') &&
          codeSpanContinues(this.lexer.tokenizer, previous.text, src)
        )
          return undefined;
        for (const rule of BLOCK_MATH_RULES) {
          const match = rule.exec(src);
          if (!match) continue;
          const body = match[1];
          const lastLine = body.slice(body.lastIndexOf('\n') + 1);
          if (body.includes('\n') && !/^ {0,3}$/.test(lastLine)) return undefined;
          // A stray "$$" line must not swallow a later fence (e.g. `echo $$`) or a slot.
          if (FENCE_LINE_RE.test(`\n${body}`) || body.includes(RICH_SLOT_MARKER)) return undefined;
          const text = body.trim();
          if (!text) return undefined;
          return { type: 'mathBlock', raw: match[0], text };
        }
        return undefined;
      },
      renderer(token) {
        // Same DOM shape the old path produced for a top-level $$…$$ line.
        return `<p>${renderMath(token.text, true)}</p>\n`;
      },
    },
    {
      name: 'mathInline',
      level: 'inline',
      start(src) {
        const index = src.search(/\$|\\[([]/);
        return index === -1 ? undefined : index;
      },
      tokenizer(src) {
        if (this.lexer.state.inRawBlock) return undefined; // raw <code>/<pre>/<kbd>
        for (const { re, display } of INLINE_MATH_RULES) {
          const match = re.exec(src);
          if (!match) continue;
          const text = match[1].trim();
          if (!text) return undefined;
          return { type: 'mathInline', raw: match[0], text, displayMode: display };
        }
        return undefined;
      },
      renderer(token) {
        return renderMath(token.text, token.displayMode);
      },
    },
  ];
}

// GFM removes escaped pipes before it tokenizes table cells. Recover the
// original TeX for actual math tokens without changing literal text or code.
function restoreTableMath(table) {
  const lines = table.raw.split('\n');
  const rows = [table.header, ...table.rows];
  rows.forEach((cells, rowIndex) => {
    const raw = lines[rowIndex === 0 ? 0 : rowIndex + 1] || '';
    let text = '';
    const boundaries = [0];
    for (let index = 0; index < raw.length;) {
      const pipePair = raw[index] === '\\' && raw[index + 1] === '|';
      let runStart = index;
      while (pipePair && runStart > 0 && raw[runStart - 1] === '\\') runStart--;
      if (pipePair && (index - runStart) % 2 === 0) {
        text += '|';
        index += 2;
      } else {
        text += raw[index++];
      }
      boundaries.push(index);
    }

    const updates = [];
    const restore = (tokens, from, limit) => {
      let cursor = from;
      for (const token of tokens) {
        if (!token.raw) continue;
        const start = text.indexOf(token.raw, cursor);
        if (start === -1) return false;
        const end = start + token.raw.length;
        if (end > limit) return false;
        if (token.type === 'mathInline') {
          const original = raw.slice(boundaries[start], boundaries[end]);
          const width = original.startsWith('$') && !original.startsWith('$$') ? 1 : 2;
          updates.push([token, original.slice(width, -width).trim()]);
        } else if (token.tokens && !restore(token.tokens, start, end)) {
          return false;
        }
        cursor = end;
      }
      return true;
    };

    let cursor = 0;
    for (const cell of cells) {
      const start = text.indexOf(cell.text, cursor);
      if (start === -1) return;
      const end = start + cell.text.length;
      if (!restore(cell.tokens, start, end)) return;
      cursor = end;
    }
    for (const [token, original] of updates) token.text = original;
  });
}

class MarkdownService {
  constructor() {
    this._configured = false;
    this._marked = null;
    this._vendorPromise = null;
    this._vendor = null;
  }

  isRichReady() {
    return this._configured;
  }

  async ensureRichReady() {
    if (this._configured) return;

    if (!this._vendorPromise) {
      this._vendorPromise = import('../vendor/rich-markdown.js')
        .then(vendor => {
          this._vendor = vendor;
          this._ensureConfigured();
          return vendor;
        })
        .catch(error => {
          this._vendorPromise = null;
          throw error;
        });
    }

    await this._vendorPromise;
  }

  _ensureConfigured() {
    if (this._configured || !this._vendor) return;

    const { Marked, markedFootnote } = this._vendor;

    const marked = new Marked({
      gfm: true,
      breaks: true,
      pedantic: false,
    });

    marked.use({
      extensions: createMathExtensions((tex, display) => this._renderMathSegment(tex, display)),
    });
    marked.use({
      extensions: [
        {
          name: 'spoiler',
          level: 'inline',
          start(src) {
            return src.indexOf('||');
          },
          tokenizer(src) {
            const match = /^\|\|([\s\S]+?)\|\|/.exec(src);
            if (!match) return undefined;
            return {
              type: 'spoiler',
              raw: match[0],
              text: match[1],
            };
          },
          renderer(token) {
            return `<span class="rich-spoiler" tabindex="0" role="button" aria-label="Reveal spoiler">${escapeHtml(token.text)}</span>`;
          },
        },
        {
          name: 'detailsBlock',
          level: 'block',
          childTokens: ['tokens'],
          start(src) {
            return src.match(/^:{3,}/)?.index;
          },
          tokenizer(src) {
            const match = /^:{3,}\s*([^\n]+)\n([\s\S]*?)\n:{3,}/.exec(src);
            if (!match) return undefined;
            return {
              type: 'detailsBlock',
              raw: match[0],
              summary: match[1].trim(),
              tokens: this.lexer.blockTokens(match[2]),
            };
          },
          renderer(token) {
            const inner = this.parser.parse(token.tokens);
            return `<details class="rich-details"><summary>${escapeHtml(token.summary)}</summary><div class="rich-details-body">${inner}</div></details>`;
          },
        },
      ],
    });

    const renderTable = marked.Renderer.prototype.table;
    marked.use({
      renderer: {
        table(token) {
          restoreTableMath(token);
          return renderTable.call(this, token);
        },
        image({ href, title, text }) {
          const safeHref = trustedImageHref(href);
          if (!safeHref) {
            return `<span class="rich-image-blocked" title="Image blocked for security">[image: ${escapeHtml(text || 'untrusted')}]</span>`;
          }
          const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
          const alt = escapeHtml(text || 'inline image');
          return `<figure class="rich-inline-media"><img src="${escapeHtml(safeHref)}" alt="${alt}" loading="lazy" decoding="async" referrerpolicy="no-referrer"${titleAttr} /></figure>`;
        },
        link({ href, title, tokens }) {
          const label = this.parser.parseInline(tokens);
          if (!href || !SAFE_URL_PATTERN.test(href)) {
            return label;
          }
          const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
          return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${label}</a>`;
        },
      },
    });
    // Footnotes must seed the token stream before any custom block tokenizer.
    // Marked runs later-registered extension tokenizers first.
    marked.use(markedFootnote());
    this._marked = marked;
    this._configured = true;
  }

  _renderMathSegment(tex, displayMode) {
    const { katex } = this._vendor;
    try {
      return katex.renderToString(tex, {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });
    } catch {
      return displayMode
        ? `<pre class="math-error">${escapeHtml(tex)}</pre>`
        : `<code>${escapeHtml(tex)}</code>`;
    }
  }

  _sanitize(html) {
    const { DOMPurify } = this._vendor;
    return DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true, svg: true, svgFilters: false },
      ALLOWED_TAGS: [
        'p',
        'br',
        'strong',
        'em',
        'u',
        's',
        'del',
        'sub',
        'sup',
        'code',
        'pre',
        'blockquote',
        'ul',
        'ol',
        'li',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'a',
        'hr',
        'table',
        'thead',
        'tbody',
        'tr',
        'th',
        'td',
        'span',
        'div',
        'figure',
        'figcaption',
        'img',
        'details',
        'summary',
        'input',
        'label',
        'section',
        'svg',
        'path',
        'line',
        'rect',
        'circle',
        'g',
        'text',
        'title',
        'marker',
        'defs',
        ...KATEX_TAGS,
      ],
      ALLOWED_ATTR: [
        'href',
        'class',
        'title',
        'target',
        'rel',
        'src',
        'alt',
        'loading',
        'decoding',
        'type',
        'checked',
        'disabled',
        'aria-label',
        'aria-hidden',
        'role',
        'xmlns',
        'viewBox',
        'viewbox',
        'markerWidth',
        'markerwidth',
        'markerHeight',
        'markerheight',
        'refX',
        'refx',
        'refY',
        'refy',
        'font-size',
        'font-weight',
        'text-anchor',
        'd',
        'fill',
        'stroke',
        'opacity',
        'x',
        'y',
        'x1',
        'y1',
        'x2',
        'y2',
        'cx',
        'cy',
        'r',
        'rx',
        'width',
        'height',
        'text-anchor',
        'font-size',
        'font-weight',
        'tabindex',
        'start',
        'open',
        'id',
        'markerWidth',
        'markerHeight',
        'refX',
        'refY',
        'orient',
        'marker-end',
        'stroke-width',
        'referrerpolicy',
        'data-footnote-ref',
        'data-footnote-backref',
        ...KATEX_ATTR,
      ],
      ALLOWED_URI_REGEXP: SAFE_URL_PATTERN,
      ALLOW_DATA_ATTR: true,
      FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'button'],
      FORBID_ATTR: ['onerror', 'onclick', 'onload'],
      FORCE_BODY: false,
      ADD_TAGS: KATEX_TAGS,
      ADD_ATTR: KATEX_ATTR,
    });
  }

  renderPlain(markdown) {
    if (!markdown || typeof markdown !== 'string') return '';

    const trimmed = markdown.trim();
    if (!trimmed) return '';

    return trimmed
      .split(/\n{2,}/)
      .map(block => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
      .join('');
  }

  _renderRich(markdown, options = {}) {
    this._ensureConfigured();

    try {
      const slots = [];
      const prepared = preprocessRichMediaMarkdown(markdown, {
        userPrompt: options.userPrompt || '',
        slots,
      });
      // Let Marked's code tokens consume literal code before recognizing math.
      let html = this._marked.parse(prepared);
      html = html
        .replace(/<table/g, '<div class="rich-table-wrap"><table')
        .replace(/<\/table>/g, '</table></div>');
      html = this._sanitize(html);
      // Trusted chart/mermaid/svg fragments are generated locally. Restore them
      // after DOMPurify — it strips SVG geometry (width/height/viewBox/x/y).
      slots.forEach((fragment, index) => {
        html = html.split(`§RICHSLOT${index}§`).join(fragment);
      });
      return html;
    } catch (err) {
      console.warn('Markdown parse error:', err);
      return this.renderPlain(markdown);
    }
  }

  /**
   * Render Markdown to a sanitised HTML string.
   * Plain text skips the rich vendor graph; rich markdown requires ensureRichReady().
   * @param {string} markdown
   * @param {{ userPrompt?: string }} [options]
   * @returns {string}
   */
  render(markdown, options = {}) {
    if (!markdown || typeof markdown !== 'string') return '';

    if (!this.containsMarkdown(markdown) && !options.userPrompt) {
      return this.renderPlain(markdown);
    }

    if (!this._configured) {
      return this.renderPlain(markdown);
    }

    return this._renderRich(markdown, options);
  }

  /**
   * Async render — loads rich vendor when markdown is detected.
   * @param {string} markdown
   * @param {{ userPrompt?: string }} [options]
   * @returns {Promise<string>}
   */
  async renderAsync(markdown, options = {}) {
    if (!markdown || typeof markdown !== 'string') return '';

    const needsRich =
      this.containsMarkdown(markdown) ||
      Boolean(options.userPrompt) ||
      /```(?:chart|svg|mermaid)/i.test(markdown) ||
      /pollinations\.ai/i.test(markdown);

    if (!needsRich) {
      return this.renderPlain(markdown);
    }

    await this.ensureRichReady();
    return this._renderRich(markdown, options);
  }

  /**
   * Render assistant chat output with optional Show more wrapper.
   * @param {string} markdown
   * @returns {{ html: string, collapsed: boolean, charCount: number }}
   */
  renderForChat(markdown) {
    const charCount = markdown?.length || 0;
    if (!markdown || charCount <= SHOW_MORE_CHAR_THRESHOLD) {
      return {
        html: this.render(markdown),
        collapsed: false,
        charCount,
      };
    }

    const previewMarkdown = `${markdown.slice(0, SHOW_MORE_PREVIEW_CHARS).trim()}\n\n…`;
    const previewHtml = this.render(previewMarkdown);
    const fullHtml = this.render(markdown);

    return {
      html: `<div class="rich-message rich-message--collapsed" data-rich-collapsed="true">
  <div class="rich-message-preview">${previewHtml}</div>
  <div class="rich-message-full" hidden>${fullHtml}</div>
  <button type="button" class="rich-show-more-btn" aria-expanded="false">Show more</button>
</div>`,
      collapsed: true,
      charCount,
    };
  }

  /**
   * Async variant of renderForChat — ensures rich vendor is loaded first.
   * @param {string} markdown
   * @param {{ userPrompt?: string }} [options]
   * @returns {Promise<{ html: string, collapsed: boolean, charCount: number }>}
   */
  async renderForChatAsync(markdown, options = {}) {
    const charCount = markdown?.length || 0;
    if (!markdown || charCount <= SHOW_MORE_CHAR_THRESHOLD) {
      return {
        html: await this.renderAsync(markdown, options),
        collapsed: false,
        charCount,
      };
    }

    const previewMarkdown = `${markdown.slice(0, SHOW_MORE_PREVIEW_CHARS).trim()}\n\n…`;
    const [previewHtml, fullHtml] = await Promise.all([
      this.renderAsync(previewMarkdown, options),
      this.renderAsync(markdown, options),
    ]);

    return {
      html: `<div class="rich-message rich-message--collapsed" data-rich-collapsed="true">
  <div class="rich-message-preview">${previewHtml}</div>
  <div class="rich-message-full" hidden>${fullHtml}</div>
  <button type="button" class="rich-show-more-btn" aria-expanded="false">Show more</button>
</div>`,
      collapsed: true,
      charCount,
    };
  }

  /**
   * Wire spoiler taps and show-more buttons inside a message content root.
   * @param {HTMLElement} root
   */
  bindRichInteractions(root) {
    if (!root) return;

    root.querySelectorAll('.rich-spoiler:not([data-rich-bound])').forEach(node => {
      node.dataset.richBound = 'true';
      const reveal = () => node.classList.add('revealed');
      node.addEventListener('click', reveal);
      node.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          reveal();
        }
      });
    });

    root.querySelectorAll('.rich-show-more-btn:not([data-rich-bound])').forEach(button => {
      button.dataset.richBound = 'true';
      button.addEventListener('click', () => {
        const host = button.closest('.rich-message');
        const preview = host?.querySelector('.rich-message-preview');
        const full = host?.querySelector('.rich-message-full');
        if (!host || !preview || !full) return;

        const expanded = host.classList.toggle('rich-message--expanded');
        host.classList.toggle('rich-message--collapsed', !expanded);
        preview.hidden = expanded;
        full.hidden = !expanded;
        button.setAttribute('aria-expanded', String(expanded));
        button.textContent = expanded ? 'Show less' : 'Show more';
      });
    });

    root.querySelectorAll('pre:not([data-rich-copy-bound])').forEach(pre => {
      pre.dataset.richCopyBound = 'true';
      const code = pre.querySelector('code');
      if (!code) return;

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'rich-code-copy-btn';
      copyBtn.setAttribute('aria-label', 'Copy code to clipboard');
      copyBtn.innerHTML = '<i class="fa-regular fa-copy" aria-hidden="true"></i><span>Copy</span>';

      copyBtn.addEventListener('click', async () => {
        const textToCopy = code.innerText || code.textContent || '';
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(textToCopy);
          } else {
            const textarea = document.createElement('textarea');
            textarea.value = textToCopy;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
          }
          copyBtn.classList.add('copied');
          copyBtn.innerHTML =
            '<i class="fa-solid fa-check" aria-hidden="true"></i><span>Copied!</span>';
          setTimeout(() => {
            copyBtn.classList.remove('copied');
            copyBtn.innerHTML =
              '<i class="fa-regular fa-copy" aria-hidden="true"></i><span>Copy</span>';
          }, 2000);
        } catch {
          copyBtn.innerHTML = '<span>Failed</span>';
        }
      });

      pre.appendChild(copyBtn);
    });
  }

  containsMarkdown(text) {
    if (!text) return false;
    return /(\*\*|__|`|\$\$?|\\\[|\\\(|#{1,6}\s|\[[ xX]\]|^\s*[-*+]\s|^\s*\d+\.\s|!?\[.*\]\(|>\s|^\|.*\||\|\|.+?\|\||\[\^[^\]]+\]|^:{3,}|```(?:chart|svg|mermaid))/m.test(
      text
    );
  }

  toPlainText(text) {
    if (!text) return '';
    return text
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/\*(.+?)\*/g, '$1')
      .replace(/`(.+?)`/g, '$1')
      .replace(/\$\$([\s\S]+?)\$\$/g, '$1')
      .replace(/\$(.+?)\$/g, '$1')
      .replace(/#{1,6}\s/g, '')
      .replace(/\[(.+?)\]\(.+?\)/g, '$1')
      .replace(/!\[.*?\]\(.+?\)/g, '')
      .replace(/^\s*[-*+]\s/gm, '')
      .replace(/^\s*\[[ xX]\]\s/gm, '')
      .replace(/^\s*\d+\.\s/gm, '')
      .replace(/>\s/g, '')
      .replace(/\|\|(.+?)\|\|/g, '$1')
      .replace(/\[\^[^\]]+\]/g, '')
      .replace(/\n{2,}/g, '\n')
      .trim();
  }
}

export const markdownService = new MarkdownService();
