/**
 * Changelog page — github.blog/changelog feed pattern.
 * Solid Apple light/dark backgrounds.
 */

import {
  CHANGELOG_TAGS,
  CHANGELOG_TYPES,
  changelogEntries,
  getChangelogUpdatedAt,
  getCommitUrl,
} from '../data/changelog-entries.js';
import { escapeHtml } from '../utils/escape-html.js';
import './control-center.js';

const state = {
  type: 'all',
  tag: 'all',
  query: '',
  filtersOpen: false,
  months: [],
};

const TYPE_LABELS = {
  release: 'Release',
  improvement: 'Improvement',
  fix: 'Fix',
  retired: 'Retired',
};

const FILTER_LABELS = { release: 'Releases', improvement: 'Improvements', fix: 'Fixes' };

const fullMonth = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const areaLabels = new Map(CHANGELOG_TAGS.map(tag => [tag.id, tag.label]));

function parseDate(iso) {
  const [y, m, d] = String(iso || '')
    .split('-')
    .map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDay(iso) {
  const date = parseDate(iso);
  if (!date) return iso;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function formatTimelineDate(iso) {
  const date = parseDate(iso);
  if (!date) return { month: 'Unknown', eyebrow: iso };
  const month = fullMonth.format(date);
  return { month, eyebrow: formatDay(iso) };
}

function monthSlug(label) {
  return `month-${String(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;
}

function entryAreaIds(entry) {
  const areas = [
    ...new Set((entry.tags || []).filter(tag => tag !== 'other' && areaLabels.has(tag))),
  ];
  return areas.length ? areas : ['other'];
}

function renderEntriesByMonth(entries) {
  // Entries are sorted by date, so consecutive updates can share both labels.
  const groups = new Map();
  let previousDate;
  let labels;
  for (const entry of entries) {
    if (!labels || entry.date !== previousDate) {
      previousDate = entry.date;
      labels = formatTimelineDate(entry.date);
    }
    if (!groups.has(labels.month)) groups.set(labels.month, []);
    groups.get(labels.month).push(renderEntry(entry, labels.eyebrow));
  }
  return [...groups.entries()];
}

function syncFiltersPanel() {
  const panel = document.getElementById('changelog-filter-panel');
  const toggle = document.getElementById('changelog-filters-toggle');
  if (!panel || !toggle) return;
  panel.classList.toggle('is-open', state.filtersOpen);
  toggle.setAttribute('aria-expanded', state.filtersOpen ? 'true' : 'false');
  toggle.classList.toggle('is-active', state.filtersOpen || state.tag !== 'all');
  const label = areaLabels.get(state.tag) || 'Filters';
  toggle.innerHTML = `<i class="fas fa-filter" aria-hidden="true"></i><span>${escapeHtml(label)}</span><i class="fas fa-chevron-down changelog-filter-chevron" aria-hidden="true"></i>`;
}

function renderMeta(commits) {
  const updated = document.getElementById('changelog-updated');
  const iso = getChangelogUpdatedAt(commits);
  if (updated && iso) {
    updated.textContent = `Updated ${formatDay(iso)}`;
    updated.setAttribute('datetime', iso);
  }
}

function renderTypeFilters() {
  const el = document.getElementById('changelog-type-filters');
  if (!el) return;
  el.innerHTML = CHANGELOG_TYPES.map(type => {
    const active = state.type === type.id ? ' is-active' : '';
    const label = FILTER_LABELS[type.id] || type.label;
    return `
      <button
        type="button"
        class="changelog-chip changelog-chip--type changelog-chip--${escapeHtml(type.id)}${active}"
        data-type="${escapeHtml(type.id)}"
        aria-pressed="${state.type === type.id ? 'true' : 'false'}"
      >
        <span>${escapeHtml(label)}</span>
      </button>`;
  }).join('');
}

function renderTagFilters() {
  const el = document.getElementById('changelog-tag-filters');
  if (!el) return;
  const chips = [{ id: 'all', label: 'All areas' }, ...CHANGELOG_TAGS];
  el.innerHTML = chips
    .map(tag => {
      const isSelected = state.tag === tag.id;
      const active = isSelected ? ' is-active' : '';
      return `
        <button
          type="button"
          class="changelog-menu-item changelog-chip--tag${active}"
          data-tag="${escapeHtml(tag.id)}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
        >
          <span class="changelog-menu-item-text">${escapeHtml(tag.label)}</span>
          <i class="fas fa-check changelog-menu-check" aria-hidden="true"></i>
        </button>`;
    })
    .join('');
}

function getEntryHeadlines(entry) {
  if (entry.detailTitle) {
    return {
      title: entry.title,
      detailTitle: entry.detailTitle,
    };
  }
  if (entry.title && entry.title.includes(':')) {
    const colonIdx = entry.title.indexOf(':');
    return {
      title: entry.title.slice(0, colonIdx).trim(),
      detailTitle: entry.title.slice(colonIdx + 1).trim(),
    };
  }
  return {
    title: entry.title,
    detailTitle: '',
  };
}

function renderEntry(entry, eyebrow) {
  const { title: displayTitle, detailTitle } = getEntryHeadlines(entry);
  const areas = entryAreaIds(entry);
  const area = areaLabels.get(areas[0]) || areas[0];
  const commitUrl = getCommitUrl(entry);
  const titleInner = commitUrl
    ? `<a class="changelog-entry__title-link" href="${escapeHtml(commitUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(displayTitle)}</a>`
    : escapeHtml(displayTitle);
  const typeLabel = TYPE_LABELS[entry.type] || entry.type;
  const credits = [
    [entry.model === 'GPT-6' ? 'Model family' : 'Model', entry.model],
    ['Tool', entry.ide],
  ].filter(([, value]) => value);
  const source =
    {
      session: 'Coding session',
      'commit-message': 'Commit message',
      'pull-request': 'Pull request commits',
    }[entry.attributionSource] || 'Project record';
  const attribution = [
    ['Reasoning', entry.reasoning],
    ['CLI', entry.cli],
    ['MCP', entry.mcp],
    ['Credit source', (credits.length || entry.cli || entry.mcp) && source],
    ['Token usage', entry.usage],
    ['Purpose', entry.purpose],
  ].filter(([, value]) => value);
  const fields = pairs =>
    pairs
      .map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`)
      .join('');
  return `
    <article class="changelog-entry" data-type="${escapeHtml(entry.type)}" data-area="${escapeHtml(areas[0])}" data-areas="${escapeHtml(areas.join(' '))}" data-id="${escapeHtml(entry.id)}">
      <div class="changelog-entry__meta">
        <time datetime="${escapeHtml(entry.date)}">${escapeHtml(eyebrow)}</time>
        <span class="changelog-entry__type">${escapeHtml(typeLabel)}</span>
        ${area ? `<span class="changelog-entry__area">${escapeHtml(area)}</span>` : ''}
      </div>
      <div class="changelog-entry__main">
        <h3 class="changelog-entry__title">${titleInner}</h3>
        ${credits.length ? `<dl class="change-credit">${fields(credits)}</dl>` : ''}
      </div>
      ${
        entry.summary || commitUrl
          ? `
        <details class="changelog-entry__details">
          <summary aria-label="Details: ${escapeHtml(displayTitle)}">
            <span>Details</span>
            <i class="fas fa-chevron-down" aria-hidden="true"></i>
          </summary>
          <div class="changelog-entry__details-content">
            ${detailTitle ? `<h4 class="changelog-entry__detail-title">${escapeHtml(detailTitle)}</h4>` : ''}
            ${entry.summary ? `<p class="changelog-entry__summary">${escapeHtml(entry.summary)}</p>` : ''}
            ${attribution.length ? `<dl class="changelog-entry__attribution">${fields(attribution)}</dl>` : ''}
            ${entry.verificationNote ? `<p class="changelog-entry__provenance">${escapeHtml(entry.verificationNote)}</p>` : ''}
            ${commitUrl ? `<a class="changelog-entry__commit" href="${escapeHtml(commitUrl)}" target="_blank" rel="noopener noreferrer">View commit ${escapeHtml(entry.sha.slice(0, 8))} <span aria-hidden="true">↗</span></a>` : ''}
          </div>
        </details>`
          : ''
      }
    </article>`;
}

function renderTimeline(commits) {
  const root = document.getElementById('changelog-timeline');
  if (!root) return;
  const entries = [...commits, ...changelogEntries].sort((a, b) =>
    String(b.date).localeCompare(String(a.date))
  );
  root.innerHTML = renderEntriesByMonth(entries)
    .map(([month, monthEntries], index) => {
      const id = monthSlug(month);
      return `
      <section class="changelog-month${index ? ' is-collapsed' : ''}" id="${escapeHtml(id)}" aria-label="${escapeHtml(month)}">
        <h2 class="changelog-month__heading">
          <button
            type="button"
            class="changelog-month__title"
            data-month-toggle="${escapeHtml(id)}"
            aria-expanded="${!index}"
            aria-controls="${escapeHtml(id)}-list"
          >
            <span>${escapeHtml(month)}</span><small class="change-count">${monthEntries.length}</small>
            <i class="fas fa-chevron-down" aria-hidden="true"></i>
          </button>
        </h2>
        <div class="changelog-month__list" id="${escapeHtml(id)}-list">
          ${monthEntries.join('')}
        </div>
      </section>`;
    })
    .join('');

  const byId = new Map(entries.map(entry => [entry.id, entry]));
  state.months = [...root.children].map(section => {
    const list = section.querySelector('.changelog-month__list');
    const month = section.getAttribute('aria-label');
    const rows = [...list.children].map(article => {
      const entry = byId.get(article.dataset.id);
      const areas = article.dataset.areas.split(' ');
      const searchText = [
        entry.title,
        entry.detailTitle,
        entry.summary,
        entry.sha,
        entry.model,
        entry.ide,
        entry.cli,
        entry.mcp,
        entry.reasoning,
        entry.model?.toLowerCase().replaceAll(' ', '-'),
        entry.purpose,
        entry.date,
        month,
        entry.type,
        entry.status,
        ...areas.map(area => areaLabels.get(area)),
      ]
        .join(' ')
        .toLowerCase();
      return { article, type: entry.type, areas, searchText };
    });
    return { section, list, rows };
  });
  updateResults(root, entries.length);
}

function updateResults(root, count) {
  const reset = document.getElementById('changelog-reset');
  if (reset) reset.hidden = !count || (!state.query && state.type === 'all' && state.tag === 'all');
  const label = document.getElementById('changelog-results-label');
  if (label) {
    label.textContent = count
      ? `Showing ${count} update${count === 1 ? '' : 's'}`
      : 'No matching updates';
  }
  if (!count) {
    root.innerHTML = `
      <div class="changelog-empty">
        <p>Try a different search or clear the filters.</p>
        <button type="button" class="changelog-chip is-active" data-reset-filters>Clear all</button>
      </div>`;
  }
}

let pending;
function syncLocation() {
  const url = new URL(location.href);
  for (const [key, value] of [
    ['q', state.query],
    ['type', state.type],
    ['area', state.tag],
  ]) {
    if (value && (key === 'q' || value !== 'all')) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}

function filterTimeline() {
  syncLocation();
  clearTimeout(pending);
  if (state.query || state.type !== 'all' || state.tag !== 'all') expandMonths();
  else
    state.months.forEach(({ section }, i) => {
      section.classList.toggle('is-collapsed', i !== 0);
      section.querySelector('[data-month-toggle]').setAttribute('aria-expanded', String(i === 0));
    });
  const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
  const root = document.getElementById('changelog-timeline');
  if (!root) return;

  root.querySelector('.changelog-empty')?.remove();
  root.querySelectorAll('details[open]').forEach(details => {
    details.open = false;
  });

  let count = 0;
  let nextMonth = null;
  for (let m = state.months.length - 1; m >= 0; m--) {
    const { section, list, rows } = state.months.at(m);
    const initialCount = count;
    let nextRow = null;
    // Walk backwards so a returning row can be inserted before its next visible sibling.
    for (let r = rows.length - 1; r >= 0; r--) {
      const { article, type, areas, searchText } = rows.at(r);
      if (
        (state.type === 'all' || state.type === type) &&
        (state.tag === 'all' || areas.includes(state.tag)) &&
        words.every(word => searchText.includes(word))
      ) {
        if (!article.parentNode) list.insertBefore(article, nextRow);
        nextRow = article;
        count++;
      } else if (article.parentNode) {
        article.remove();
      }
    }
    section.querySelector('.change-count').textContent = String(count - initialCount);
    if (nextRow) {
      if (!section.parentNode) root.insertBefore(section, nextMonth);
      nextMonth = section;
    } else if (section.parentNode) {
      section.remove();
    }
  }
  updateResults(root, count);
}

function selectFilter(button) {
  const previous = button.parentElement.querySelector('[aria-pressed="true"]');
  if (previous !== button) {
    previous?.setAttribute('aria-pressed', 'false');
    previous?.classList.remove('is-active');
    button.setAttribute('aria-pressed', 'true');
    button.classList.add('is-active');
  }
}

function expandMonths() {
  for (const { section } of state.months) {
    if (section.classList.contains('is-collapsed')) {
      section.classList.remove('is-collapsed');
      section.querySelector('[data-month-toggle]').setAttribute('aria-expanded', 'true');
    }
  }
}

function resetFilters() {
  const input = document.getElementById('changelog-search');
  if (input) input.value = '';
  state.query = '';
  state.type = 'all';
  state.tag = 'all';
  state.filtersOpen = false;
  expandMonths();
  renderTypeFilters();
  renderTagFilters();
  syncFiltersPanel();
  filterTimeline();
  input?.focus();
}

function bindEvents() {
  document.getElementById('changelog-search')?.addEventListener('input', event => {
    const query = event.target.value.trim();
    if (query === state.query) return;
    state.query = query;
    expandMonths();
    clearTimeout(pending);
    pending = setTimeout(filterTimeline, 150);
  });
  document.getElementById('changelog-reset')?.addEventListener('click', resetFilters);

  document.getElementById('changelog-type-filters')?.addEventListener('click', event => {
    const btn = event.target.closest('[data-type]');
    if (!btn) return;
    state.type = btn.getAttribute('data-type') || 'all';
    selectFilter(btn);
    btn.focus({ preventScroll: true });
    filterTimeline();
  });

  document.getElementById('changelog-tag-filters')?.addEventListener('click', event => {
    const btn = event.target.closest('[data-tag]');
    if (!btn) return;
    state.tag = btn.getAttribute('data-tag') || 'all';
    selectFilter(btn);
    state.filtersOpen = false;
    syncFiltersPanel();
    document.getElementById('changelog-filters-toggle')?.focus({ preventScroll: true });
    filterTimeline();
  });

  document.getElementById('changelog-filters-toggle')?.addEventListener('click', event => {
    event.stopPropagation();
    state.filtersOpen = !state.filtersOpen;
    syncFiltersPanel();
  });

  document.getElementById('changelog-filter-panel')?.addEventListener('click', event => {
    event.stopPropagation();
  });

  // Light-dismiss: close dropdown on outside click
  document.addEventListener('click', () => {
    if (state.filtersOpen) {
      state.filtersOpen = false;
      syncFiltersPanel();
    }
  });

  // Close dropdown on Escape key
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.filtersOpen) {
      state.filtersOpen = false;
      syncFiltersPanel();
      document.getElementById('changelog-filters-toggle')?.focus({ preventScroll: true });
    }
  });

  document.getElementById('changelog-timeline')?.addEventListener('click', event => {
    if (event.target.closest('[data-reset-filters]')) {
      resetFilters();
      return;
    }

    const toggle = event.target.closest('[data-month-toggle]');
    if (!toggle) return;
    const id = toggle.getAttribute('data-month-toggle');
    if (!id) return;
    const section = document.getElementById(id);
    if (section) {
      const collapsed = section.classList.toggle('is-collapsed');
      toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    }
  });
}

function restoreFilters() {
  const params = new URLSearchParams(location.search);
  state.query = params.get('q')?.trim() || '';
  state.type = CHANGELOG_TYPES.find(item => item.id === params.get('type'))?.id || 'all';
  state.tag = CHANGELOG_TAGS.find(item => item.id === params.get('area'))?.id || 'all';
  state.filtersOpen = false;
  document.getElementById('changelog-search').value = state.query;
  renderTypeFilters();
  renderTagFilters();
  syncFiltersPanel();
  filterTimeline();
}

async function fetchCommits() {
  try {
    const response = await fetch(new URL('../data/changelog-commits.json', import.meta.url), {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return [];
    const records = await response.json();
    if (!Array.isArray(records)) return [];
    return records.filter(
      entry =>
        entry &&
        /^[0-9a-f]{40}$/.test(entry.sha) &&
        entry.id === entry.sha &&
        typeof entry.title === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
        Array.isArray(entry.tags) &&
        Object.hasOwn(TYPE_LABELS, entry.type)
    );
  } catch {
    // Keep the curated archive usable when the deployment feed is unavailable.
    return [];
  }
}

export async function initChangelogPage() {
  const input = document.getElementById('changelog-search');
  const initialQuery = new URLSearchParams(location.search).get('q') || '';
  input.value = initialQuery;
  const commits = await fetchCommits();
  const typed = input.value;

  renderMeta(commits);
  renderTimeline(commits);
  restoreFilters();
  if (typed !== initialQuery) {
    input.value = typed;
    state.query = typed.trim();
    filterTimeline();
  }
  window.addEventListener('popstate', restoreFilters);
  bindEvents();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initChangelogPage, { once: true });
} else {
  initChangelogPage();
}
