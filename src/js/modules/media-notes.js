import { escapeHtml as esc } from '../utils/escape-html.js';

const shelves = new WeakMap();

function external(url, label) {
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} <span aria-hidden="true">↗</span></a>`;
}

function renderNote(item, music, next) {
  const query = encodeURIComponent(music ? `${item.title} ${item.artist}` : item.title);
  const links = music
    ? [
        external(`https://music.apple.com/us/search?term=${query}`, 'Apple Music'),
        external(`https://www.last.fm/search/tracks?q=${query}`, 'Last.fm'),
      ]
    : [external(`https://www.imdb.com/find/?q=${query}&s=tt`, 'Find on IMDb')];
  const facts = music
    ? [
        ['Artist', item.artist],
        ['Album', item.album],
        ['Genre', item.genre],
        ['Last played', item.played],
      ]
    : [
        ['Format', item.type],
        ['Genre', item.genre],
        ['Watch on', item.platform],
      ];
  return `<div class="media-note-top">
    <div><span>${esc(music ? item.status : 'Screen notes')}</span>
    <h4 tabindex="-1">${esc(item.title)}</h4></div>
    <button type="button" data-close-note aria-label="Close notes">×</button></div>
    <dl>${facts
      .filter(([, value]) => value)
      .map(([key, value]) => `<div><dt>${key}</dt><dd>${esc(value)}</dd></div>`)
      .join('')}</dl>
    ${item.preceding ? `<p><strong>Earlier in this listening history</strong>${esc(item.preceding)}</p>` : ''}
    ${item.story ? `<p>${esc(item.story)}</p>` : ''}
    ${item.milestone ? `<p class="media-history"><strong>${music ? 'Behind the track' : 'Milestone'}</strong> ${esc(item.milestone)} ${external(item.sourceUrl, item.source)}</p>` : ''}
    <p><strong>${music ? 'Listen for' : 'Watch for'}</strong> ${esc(item.cue)}</p>
    <div class="media-note-links">${links.join('')}${next ? `<button type="button" data-next-note>${next.genre && next.genre === item.genre ? 'More ' + esc(item.genre) : 'Up next'} · ${esc(next.title)} →</button>` : ''}</div>`;
}

function createShelf(grid, music) {
  const panel = grid.parentElement;
  const note = panel.querySelector('.media-note');
  const search = panel.querySelector('input[type=search]');
  const category = panel.querySelector('select');
  const count = panel.querySelector('output');
  const expand = panel.querySelector('[data-all-media]');
  const steps = [...panel.querySelectorAll('[data-step]')];
  let cards = [];
  let active;
  let next;
  let artworkObserver;

  function updateSteps() {
    const max = grid.scrollWidth - grid.clientWidth;
    for (const step of steps) {
      step.hidden = grid.classList.contains('media-index') || max <= 1;
      step.disabled =
        step.dataset.step === '-1' ? grid.scrollLeft <= 1 : grid.scrollLeft >= max - 1;
    }
  }
  grid.addEventListener('scroll', updateSteps, { passive: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(updateSteps).observe(grid);
  for (const step of steps) {
    step.onclick = () => {
      const [first, second] = cards.filter(card => !card.node.hidden);
      if (!second) return;
      const stride = second.node.offsetLeft - first.node.offsetLeft;
      const instant =
        document.documentElement.classList.contains('reduce-motion') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches;
      grid.scrollBy({
        left: Number(step.dataset.step) * stride,
        behavior: instant ? 'instant' : 'smooth',
      });
    };
  }

  function close(restoreFocus) {
    if (!active) return;
    active.button.setAttribute('aria-expanded', 'false');
    const trigger = active.button;
    artworkObserver?.disconnect();
    artworkObserver = null;
    active = next = null;
    note.hidden = true;
    note.replaceChildren();
    if (restoreFocus) trigger.focus();
  }

  function show(card, focus = true) {
    active?.button.setAttribute('aria-expanded', 'false');
    active = card;
    card.button.setAttribute('aria-expanded', 'true');
    const index = cards.indexOf(card);
    const others = [...cards.slice(index + 1), ...cards.slice(0, index)].filter(
      c => !c.node.hidden
    );
    next = others.find(c => card.item.genre && c.item.genre === card.item.genre) || others[0];
    note.innerHTML = renderNote(card.item, music, next?.item);
    artworkObserver?.disconnect();
    const poster = card.node.querySelector('.media-poster img');
    if (poster) {
      const artwork = new Image();
      artwork.className = 'media-note-art';
      artwork.alt = '';
      artwork.onload = () => {
        artwork.hidden = false;
      };
      artwork.onerror = () => {
        artwork.hidden = true;
      };
      const syncArtwork = () => {
        artwork.src = poster.src;
      };
      syncArtwork();
      note.querySelector('.media-note-top').prepend(artwork);
      artworkObserver = new MutationObserver(syncArtwork);
      artworkObserver.observe(poster, { attributes: true, attributeFilter: ['src'] });
    }
    note.hidden = false;
    if (focus && !grid.classList.contains('media-index'))
      grid.scrollLeft = card.node.offsetLeft - cards.find(c => !c.node.hidden).node.offsetLeft;
    if (focus) {
      note.querySelector('h4').focus({ preventScroll: true });
      note.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }

  function filter() {
    const query = search.value.trim().toLowerCase();
    let matches = 0;
    for (const { node, item } of cards) {
      const haystack = [item.title, item.artist, item.genre, item.album, item.platform, item.type]
        .join(' ')
        .toLowerCase();
      node.hidden =
        !haystack.includes(query) ||
        Boolean(category.value && ![item.genre, item.type].includes(category.value));
      if (!node.hidden) matches++;
    }
    const unit = music ? 'track' : 'title';
    count.textContent =
      matches && matches === cards.length
        ? `${matches} ${unit}${matches === 1 ? '' : 's'}`
        : matches
          ? `${matches} of ${cards.length}`
          : music
            ? 'No matching tracks'
            : 'No matching titles';
    expand.disabled = !matches && !grid.classList.contains('media-index');
    updateSteps();
  }
  function reset() {
    close(false);
    filter();
    grid.scrollLeft = 0;
  }
  search.oninput = category.onchange = reset;
  expand.onclick = () => {
    const all = grid.classList.toggle('media-index');
    expand.setAttribute('aria-expanded', String(all));
    expand.textContent = all ? 'Back to shelf' : 'View all';
    updateSteps();
    if (!all) {
      filter();
      if (active)
        grid.scrollLeft = active.node.offsetLeft - cards.find(c => !c.node.hidden).node.offsetLeft;
    }
  };
  note.onclick = e => {
    if (e.target.closest('[data-close-note]')) close(true);
    if (next && e.target.closest('[data-next-note]')) show(next);
  };
  panel.addEventListener('keydown', e => {
    if (active && e.key === 'Escape' && (note.contains(e.target) || grid.contains(e.target))) {
      e.stopPropagation();
      close(true);
    }
  });
  return (items, focusBeforeRefresh) => {
    const oldCard = cards.find(c => c.node.contains(focusBeforeRefresh));
    const wasToggle = oldCard && oldCard.button === focusBeforeRefresh;
    const previous = active?.item.key;
    const focusInside = note.contains(document.activeElement);
    const focused = focusInside
      ? [...note.querySelectorAll('h4,button,a')].indexOf(document.activeElement)
      : -1;
    const selection = category.value;
    const genres = [...new Set(items.map(item => item.genre).filter(Boolean))].sort();
    category.replaceChildren(
      new Option('All categories', ''),
      ...[...(music ? [] : ['Series', 'Movie']), ...genres].map(value => new Option(value, value))
    );
    if ([...category.options].some(opt => opt.value === selection)) category.value = selection;
    category.hidden = !category.options[1];
    cards = Array.from(
      grid.querySelectorAll(music ? '.recent-track-card' : '.show-card'),
      (node, index) => {
        const item = items[index];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'media-note-toggle';
        button.textContent = music ? 'Track notes' : 'Screen notes';
        button.setAttribute(
          'aria-label',
          music ? `Notes for ${item.title} by ${item.artist}` : `Notes for ${item.title}`
        );
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-controls', note.id);
        const card = { node, item, button };
        button.onclick = () => (active === card ? close(false) : show(card));
        node.append(button);
        return card;
      }
    );
    filter();
    const replacement = cards.find(c => c.item.key === previous && !c.node.hidden);
    if (replacement) show(replacement, false);
    else close(false);
    if (oldCard) {
      const target = cards.find(c => c.item.key === oldCard.item.key && !c.node.hidden);
      const control = wasToggle ? target?.button : target?.node.querySelector('.watch-btn');
      (control || search).focus();
    } else if (focusInside)
      (replacement
        ? note.querySelectorAll('h4,button,a')[focused] || note.querySelector('h4')
        : search
      ).focus({ preventScroll: true });
  };
}

export function bindMediaNotes(grid, items, focusBeforeRefresh = document.activeElement) {
  if (!grid?.parentElement?.querySelector('.media-note')) return;
  if (!shelves.has(grid)) shelves.set(grid, createShelf(grid, grid.id === 'music-grid'));
  shelves.get(grid)(items, focusBeforeRefresh);
  grid.removeAttribute('aria-busy');
}
