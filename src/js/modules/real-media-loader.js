import { bindMediaNotes } from './media-notes.js';
import { BOOKS, SHOWS_AND_MOVIES } from '../data/media-data.js';
import { analytics } from '../services/AnalyticsService.js';
import { isPerformanceAudit } from '../utils/perf-audit.js';
import { escapeHtml, escapeAttr } from '../utils/escape-html.js';

class RealMediaLoader {
  escapeAttribute(value) {
    return escapeAttr(value);
  }

  escapeText(value) {
    return escapeHtml(value);
  }
  getMediaPlaceholder(title, type, _meta = '') {
    const palette =
      type === 'Series'
        ? ['%230071e3', '%235ac8fa']
        : type === 'Movie'
          ? ['%23ff9500', '%23ff3b30']
          : ['%232f2f33', '%236e6e73'];

    // Abstract center icon drawing based on media type for an elegant modern look
    const centerIcon =
      type === 'Book'
        ? `%3Cpath d='M140 100v100c-15-10-30-10-40 0V100c10-10 25-10 40 0z' fill='white' opacity='0.3'/%3E%3Cpath d='M60 100v100c15-10 30-10 40 0V100c-10-10-25-10-40 0z' fill='white' opacity='0.8'/%3E`
        : `%3Cpath d='M85 110l50 40-50 40V110z' fill='white' opacity='0.7'/%3E`;

    return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 300'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='${palette[0]}'/%3E%3Cstop offset='1' stop-color='${palette[1]}'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect fill='url(%23g)' width='200' height='300' rx='20'/%3E%3Crect fill='rgba(255,255,255,0.1)' x='16' y='16' width='168' height='268' rx='16'/%3E${centerIcon}%3C/svg%3E`;
  }

  getArtworkPlaceholder(_trackName = 'Now Playing', _artistName = 'Last.fm') {
    // High-reliability Base64 encoded Spotify-inspired placeholder
    return 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHZpZXdCb3g9JzAgMCAyNDAgMjQwJz48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9J2cnIHgxPScwJyB5MT0nMCcgeDI9JzEnIHkyPScxJz48c3RvcCBzdG9wLWNvbG9yPScjMWRiOTU0Jy8+PHN0b3Agb2Zmc2V0PScxJyBzdG9wLWNvbG9yPScjMTkxNDE0Jy8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHJlY3QgZmlsbD0ndXJsKCNnKScgd2lkdGg9JzI0MCcgaGVpZ2h0PScyNDAnIHJ4PScyOCcvPjxjaXJjbGUgY3g9JzEyMCcgY3k9JzEyMCcgcj0nNTAnIGZpbGw9J3JnYmEoMjU1LDI1NSwyNTUsMC4xKScvPjxwYXRoIGZpbGw9J3doaXRlJyBkPSdNMTU3IDgzYTY3IDY3IDAgMCAwLTc0IDkgNiA2IDAgMSAwIDcgMTAgNTUgNTUgMCAwIDEgNjAtNyA2IDYgMCAxIDAgNy0xMlptLTggMjhhNDMgNDMgMCAwIDAtNDYgNiA2IDYgMCAwIDAgOCA5IDMxIDMxIDAgMCAxIDMzLTQgNiA2IDAgMCAwIDUtMTBabS05IDI1YTE5IDE5IDAgMCAwLTE5IDIgNiA2IDAgMSAwIDcgOSA3IDcgMCAwIDEgOC0xIDYgNiAwIDEgMCA0LTEwWicgb3BhY2l0eT0nMC45Jy8+PC9zdmc+';
  }

  getShortTitle(title) {
    return title || '';
  }

  getUniqueItems(items = [], keySelector = item => item.title) {
    const seen = new Set();
    return items.filter(item => {
      const key = String(keySelector(item) || '')
        .trim()
        .toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  trackMediaClick(event) {
    const link = event.currentTarget;

    try {
      analytics.track('media_click', {
        title: link.dataset.mediaTitle || '',
        type: link.dataset.mediaType || '',
      });
    } catch (error) {
      console.debug('[RealMediaLoader] media analytics unavailable:', error);
    }
  }

  bindMediaTracking(container) {
    container.querySelectorAll('[data-media-track]').forEach(link => {
      link.addEventListener('click', event => this.trackMediaClick(event));
    });
  }

  renderShowsAndMovies(container) {
    const mediaItems = this.getUniqueItems(SHOWS_AND_MOVIES, item => `${item.type}:${item.title}`);

    container.innerHTML = mediaItems
      .map(item => {
        const fallbackSvg = this.getMediaPlaceholder(item.title, item.type, item.platform);
        const posterSrc = item.poster || fallbackSvg;
        const mediaTitle = this.escapeAttribute(item.title);
        const mediaType = this.escapeAttribute(item.type);

        const safePoster = this.escapeAttribute(posterSrc);
        const safeFallback = this.escapeAttribute(fallbackSvg);
        const safeLink = this.escapeAttribute(item.link || '#');
        const safeType = this.escapeText(item.type || '');
        const safePlatform = this.escapeText(item.platform || '');
        const safeTitle = this.escapeText(this.getShortTitle(item.title));
        return `
        <div class="media-card show-card">
          <div class="media-poster">
              <img
                src="${safePoster}"
                alt="${mediaTitle}"
                loading="lazy"
                decoding="async"
                fetchpriority="low"
                onload="this.classList.add('loaded'); this.parentElement.classList.add('loaded');"
                onerror="this.src='${safeFallback}'; this.classList.add('loaded'); this.parentElement.classList.add('loaded'); this.onerror=null;"
              />
            <span class="media-badge">${safeType}</span>
          </div>
          <div class="media-info">
            <h4>${safeTitle}</h4>
            <a href="${safeLink}" target="_blank" rel="noopener" class="watch-btn" data-media-track data-media-title="${mediaTitle}" data-media-type="${mediaType}">
              <i class="fas fa-play" aria-hidden="true"></i><span>${safePlatform}</span>
            </a>
          </div>
        </div>
      `;
      })
      .join('');

    container.removeAttribute('aria-busy');
    this.bindMediaTracking(container);
    bindMediaNotes(
      container,
      mediaItems.map(item => ({ ...item, key: item.title }))
    );
  }

  bindShelf(container, books) {
    const search = document.getElementById('book-search');
    const genre = document.getElementById('book-genre');
    const expand = document.getElementById('book-expand');
    const count = document.getElementById('book-count');

    const prev = document.getElementById('book-prev');
    const next = document.getElementById('book-next');
    if (!search || !genre || !expand || !count || !prev || !next) return;
    genre.options.length = 1;
    for (const type of [...new Set(books.map(book => book.type))].sort()) {
      genre.add(new Option(type, type));
    }
    const cards = container.querySelectorAll('.book-card');
    let alignedBook;
    let alignedWidth;
    const closeNotes = () => {
      const active = container.querySelector('.book-explanation[open]');
      if (active) active.open = false;
    };
    const sync = () => {
      const max = container.scrollWidth - container.clientWidth;
      prev.disabled = container.scrollLeft <= 1;
      next.disabled = container.scrollLeft >= max - 1;
    };
    const alignCard = card => {
      const first = container.querySelector('.book-card:not([hidden])');
      if (!first || card.hidden || !container.clientWidth) return;
      alignedBook = card;
      alignedWidth = container.clientWidth;
      container.scrollTo({ left: card.offsetLeft - first.offsetLeft, behavior: 'instant' });
      sync();
    };
    const turn = direction => {
      const visible = Array.from(cards).filter(card => !card.hidden);
      if (visible.length < 2) return;
      const reading = visible.findIndex(card => card.querySelector('details[open]'));
      if (reading !== -1) {
        const target = visible[reading + direction];
        if (target) {
          closeNotes();
          target.querySelector('details').open = true;
          alignCard(target);
          // When the shelf is low on screen, reveal the first lines on this
          // explicit page turn. Never replay a scroll or move the reader up.
          const notes = target.querySelector('.note-body');
          const viewport = window.visualViewport;
          const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
          const top = notes?.getBoundingClientRect().top;
          if (top >= bottom) {
            window.scrollBy({ top: top - bottom + 144, behavior: 'instant' });
          }
        }
        return;
      }
      const step = visible[1].offsetLeft - visible[0].offsetLeft;
      container.scrollBy({
        left: direction * step,
        behavior:
          document.documentElement.classList.contains('reduce-motion') ||
          matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
      });
    };
    prev.onclick = () => turn(-1);
    next.onclick = () => turn(1);
    container.onscroll = () => {
      const active = container.querySelector('.book-explanation[open]');
      // Ignore snap events from the previous layout until the new book is aligned.
      if (
        active &&
        active.parentElement === alignedBook &&
        container.clientWidth === alignedWidth &&
        container.clientWidth > 0
      ) {
        const card = active.parentElement.getBoundingClientRect();
        const shelf = container.getBoundingClientRect();
        if (card.right <= shelf.left || card.left >= shelf.right) active.open = false;
      }
      sync();
    };
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        const open = container.querySelector('.book-explanation[open]');
        if (open && container.clientWidth && container.clientWidth !== alignedWidth)
          alignCard(open.parentElement);
        else sync();
      }).observe(container);
    }
    const update = () => {
      closeNotes();
      const query = search.value.trim().toLowerCase();
      let matches = 0;
      books.forEach(({ title, author, type }, index) => {
        const visible =
          (!genre.value || genre.value === type) &&
          `${title} ${author}`.toLowerCase().includes(query);
        cards[index].hidden = !visible;
        if (visible) matches++;
      });
      count.textContent =
        matches === books.length
          ? `${matches} books`
          : matches
            ? `${matches} of ${books.length}`
            : 'No matching books';
      container.scrollLeft = 0;
      sync();
    };
    search.oninput = genre.onchange = update;
    for (const card of cards) {
      const notes = card.querySelector('.book-explanation');
      notes.addEventListener('toggle', () => {
        if (notes.open) alignCard(card);
        else {
          if (alignedBook === card) alignedBook = null;
          sync();
        }
      });
      card.querySelector('.note-open').onclick = () => {
        const summary = notes?.querySelector('summary');
        if (!summary) return;
        expand.click();
        notes.open = true;
        alignCard(card);
        summary.focus({ preventScroll: true });
        container.scrollIntoView({ block: 'start', behavior: 'instant' });
      };
    }
    expand.onclick = () => {
      closeNotes();
      const expanded = container.classList.toggle('expanded');
      expand.setAttribute('aria-expanded', String(expanded));
      expand.textContent = expanded ? 'Back to notes' : 'View all';
      prev.hidden = next.hidden = expanded;
      sync();
    };
    update();
  }

  renderBooks(container) {
    const books = this.getUniqueItems(BOOKS, book => `${book.type}:${book.title}`);
    const number = value => String(value).padStart(2, '0');
    container.innerHTML = books
      .map((book, index) => {
        const title = this.escapeText(book.title);
        const attr = this.escapeAttribute(book.title);
        const facts = book.facts
          .map(
            ([value, label]) =>
              `<div><dt>${this.escapeText(label)}</dt><dd>${this.escapeText(value)}${label === 'Average rating' ? '<small> / 5</small>' : ''}</dd></div>`
          )
          .join('');
        const lessons = book.lessons
          .map(
            ([heading, body]) =>
              `<li><strong>${this.escapeText(heading)}</strong>${this.escapeText(body)}</li>`
          )
          .join('');
        const tasks = book.tasks
          .map(task => `<label><input type="checkbox" />${this.escapeText(task)}</label>`)
          .join('');
        return `<article class="book-card" data-tone="${this.escapeAttribute(book.tone)}" aria-label="${attr}">
        <div class="note-cover">
          <img src="${this.escapeAttribute(book.cover)}" alt="${attr}" loading="lazy" decoding="async" class="book-cover-img" />
          <div>
            <div class="note-index"><b>${number(index + 1)}</b> / ${number(books.length)} <span>${this.escapeText(book.theme)}</span></div>
            <h4>${title}</h4>
            <div>${this.escapeText(book.author)}${book.year ? ' · ' + this.escapeText(book.year) : ''}</div>
            <button type="button" class="note-open" aria-label="Open notes for ${attr}">Open notes</button>
          </div>
        </div>
        <details class="book-explanation" name="book-notes">
        <summary>Reading notes</summary>
        <div class="note-body">
          <dl>${facts}</dl>
          <h5>The idea</h5>
          <div class="note-idea">${this.escapeText(book.summary)}</div>
          <h5>What it teaches</h5>
          <ol>${lessons}</ol>
          <h5>Start today</h5>
          ${tasks}
          <div class="note-end"><b>Read it if</b> ${this.escapeText(book.readIf)}</div>
          <div class="note-links">
            ${book.title === 'Atomic Habits' ? '<a href="https://x.com/sauryalogs/status/2135399904633831503/photo/1" target="_blank" rel="noopener noreferrer">Goodreads via @sauryalogs · Dec 2026</a>' : '<span>Reading notes · Mangesh Raut</span>'}
            <a href="${this.escapeAttribute(book.link)}" target="_blank" rel="noopener noreferrer" aria-label="Read ${attr}" data-media-track data-media-title="${attr}" data-media-type="${this.escapeAttribute(book.type)}">Read ↗</a>
          </div>
        </div>
        </details>
      </article>`;
      })
      .join('');
    container.removeAttribute('aria-busy');
    this.bindMediaTracking(container);
    this.bindShelf(container, books);
  }
  initMusicFallbacks() {
    // Placeholder for music fallback initialization if needed
  }

  init() {
    const showsContainer = document.getElementById('shows-content')?.querySelector('.media-grid');
    const booksContainer = document.getElementById('books-grid');

    if (showsContainer) {
      this.renderShowsAndMovies(showsContainer);
    }

    if (booksContainer) {
      this.renderBooks(booksContainer);
    }

    this.initMusicFallbacks();
  }
}

function initRealMediaLoader() {
  if (isPerformanceAudit()) {
    return;
  }

  const loader = new RealMediaLoader();
  loader.init();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initRealMediaLoader, { once: true });
} else {
  initRealMediaLoader();
}

export default RealMediaLoader;
