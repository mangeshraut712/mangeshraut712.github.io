/**
 * Travel atlas — Apple Maps-inspired visited-place atlas.
 * The map shows red visited pins only; the sidebar carries place intelligence.
 */

import { createTravelNarrative } from '../data/travel-engine.js';
import { travelData as rawTravelData } from '../data/travel-locations.js';
import { escapeHtml } from '../utils/escape-html.js';
import {
  initCardContentAccessibility,
  rescanCardContentAccessibility,
} from './card-content-accessibility.js';

const travelData = createTravelNarrative(rawTravelData);
const VISITED_PIN_COLOR = '#ff3b30';
const MAPLIBRE_VERSION = '5.24.0';
const MAPLIBRE_CSS = `https://cdn.jsdelivr.net/npm/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`;
const MAPLIBRE_JS = `https://cdn.jsdelivr.net/npm/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js`;
const TRAVEL_MAP_AUTO_START_MS = 4500;
const mapWarningMessages = new Set();
const waypointSearchCache = new WeakMap();
const waypointCategoryCache = new WeakMap();

const state = {
  map: null,
  ready: false,
  activeIndex: null,
  activeCountry: null,
  searchTerm: '',
  featuredOnly: false,
  visibleIndexes: [],
  tourTimer: null,
  themeObserver: null,
  activeCategories: new Set(),
  advancedSearchExpanded: false,
  routeVisible: true,
  projectionType: 'mercator',
  mapInteractionsBound: false,
  mapInitPromise: null,
};

function waypointColor() {
  return VISITED_PIN_COLOR;
}

function normalize(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function safeExternalUrl(value) {
  const url = String(value || '').trim();
  if (!/^https?:\/\//i.test(url)) return '';
  return escapeHtml(url);
}

function sameText(first, second) {
  return normalize(first) === normalize(second);
}

/** Case-insensitive unique list; drops empties and near-duplicate repeats. */
function uniqueTexts(values, { max = 12 } = {}) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const key = normalize(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(String(value).trim());
    if (out.length >= max) break;
  }
  return out;
}

/** True when two prose strings are the same or one fully contains the other. */
function textOverlaps(first, second) {
  const a = normalize(first);
  const b = normalize(second);
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  return shorter.length >= 28 && longer.includes(shorter);
}

function getStopContext(waypoint) {
  const { locality } = waypoint;
  const titleIsSpecificPlace = locality.placeName && sameText(waypoint.title, locality.placeName);
  const pieces = [];

  if (locality.placeKind) {
    pieces.push(locality.placeKind);
  }

  if (titleIsSpecificPlace) {
    pieces.push(`${locality.city} area`);
  } else if (locality.placeName && !sameText(locality.placeName, waypoint.title)) {
    pieces.push(locality.placeName);
  }

  return uniqueTexts(pieces).join(' · ');
}

function hasMatchingCategories(waypoint) {
  if (state.activeCategories.size === 0) return true;

  const waypointCategories = getWaypointCategories(waypoint);
  for (const activeCategory of state.activeCategories) {
    if (waypointCategories.has(activeCategory)) {
      return true;
    }
  }

  return false;
}

function getWaypointCategories(waypoint) {
  if (waypointCategoryCache.has(waypoint)) {
    return waypointCategoryCache.get(waypoint);
  }

  const waypointCategories = new Set();

  // Add categories from bestFor
  waypoint.editorial.bestFor.forEach(category => {
    const normalized = normalize(category);
    if (
      normalized.includes('food') ||
      normalized.includes('restaurant') ||
      normalized.includes('cuisine')
    ) {
      waypointCategories.add('food');
    }
    if (
      normalized.includes('culture') ||
      normalized.includes('art') ||
      normalized.includes('museum') ||
      normalized.includes('music')
    ) {
      waypointCategories.add('culture');
    }
    if (
      normalized.includes('nature') ||
      normalized.includes('park') ||
      normalized.includes('beach') ||
      normalized.includes('mountain')
    ) {
      waypointCategories.add('nature');
    }
    if (
      normalized.includes('urban') ||
      normalized.includes('city') ||
      normalized.includes('architecture')
    ) {
      waypointCategories.add('urban');
    }
    if (
      normalized.includes('history') ||
      normalized.includes('heritage') ||
      normalized.includes('monument')
    ) {
      waypointCategories.add('history');
    }
  });

  // Add categories from thingsToDo
  waypoint.editorial.thingsToDo.forEach(item => {
    const category = normalize(item.category);
    if (category.includes('food') || category.includes('restaurant') || category.includes('cafe')) {
      waypointCategories.add('food');
    }
    if (
      category.includes('culture') ||
      category.includes('museum') ||
      category.includes('art') ||
      category.includes('theater')
    ) {
      waypointCategories.add('culture');
    }
    if (
      category.includes('nature') ||
      category.includes('park') ||
      category.includes('hike') ||
      category.includes('beach')
    ) {
      waypointCategories.add('nature');
    }
    if (
      category.includes('urban') ||
      category.includes('city') ||
      category.includes('architecture')
    ) {
      waypointCategories.add('urban');
    }
    if (
      category.includes('history') ||
      category.includes('fort') ||
      category.includes('palace') ||
      category.includes('temple')
    ) {
      waypointCategories.add('history');
    }
  });

  waypointCategoryCache.set(waypoint, waypointCategories);
  return waypointCategories;
}

function getWaypointSearchText(waypoint) {
  if (waypointSearchCache.has(waypoint)) {
    return waypointSearchCache.get(waypoint);
  }

  const text = [
    waypoint.title,
    waypoint.locality.placeName,
    waypoint.locality.originalName,
    waypoint.locality.placeKind,
    waypoint.locality.region,
    waypoint.locality.country,
    waypoint.editorial.experience,
    waypoint.editorial.culturalSignificance,
    waypoint.editorial.guideSummary,
    ...waypoint.editorial.bestFor,
    ...waypoint.editorial.neighborhoods,
    ...waypoint.editorial.mustSee,
    ...waypoint.editorial.thingsToDo.map(item => `${item.title} ${item.category} ${item.summary}`),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  waypointSearchCache.set(waypoint, text);
  return text;
}

function getFilteredWaypoints() {
  const term = normalize(state.searchTerm);

  const matches = travelData.waypoints.reduce((acc, waypoint, index) => {
    const matchesCountry =
      !state.activeCountry || waypoint.locality.country === state.activeCountry;
    const matchesFeatured = !state.featuredOnly || waypoint.editorial.featured;
    const matchesCategories = state.activeCategories.size === 0 || hasMatchingCategories(waypoint);

    if (!matchesCountry || !matchesFeatured || !matchesCategories) {
      return acc;
    }

    const haystack = getWaypointSearchText(waypoint);

    if (!term || haystack.includes(term)) {
      acc.push({ waypoint, index });
    }

    return acc;
  }, []);

  if (term) {
    return matches.toSorted((a, b) => {
      const scoreDelta = getSearchScore(b.waypoint, term) - getSearchScore(a.waypoint, term);
      return scoreDelta || a.index - b.index;
    });
  }

  /* Group by country so country headers appear once each (no India/USA/India flicker). */
  return matches.toSorted((a, b) => {
    const countryDelta = a.waypoint.locality.country.localeCompare(b.waypoint.locality.country);
    if (countryDelta) return countryDelta;
    const cityDelta = a.waypoint.locality.city.localeCompare(b.waypoint.locality.city);
    if (cityDelta) return cityDelta;
    return a.index - b.index;
  });
}

function getSearchScore(waypoint, term) {
  if (!term) return 0;

  const title = normalize(waypoint.title);
  const placeName = normalize(waypoint.locality.placeName);
  const originalName = normalize(waypoint.locality.originalName);
  const placeKind = normalize(waypoint.locality.placeKind);

  if (title === term || placeName === term || originalName === term) return 100;
  if (title.startsWith(term) || placeName.startsWith(term) || originalName.startsWith(term))
    return 80;
  if (placeName.includes(term) || originalName.includes(term)) return 65;
  if (placeKind.includes(term)) return 45;
  if (waypoint.editorial.mustSee.some(item => normalize(item).includes(term))) return 30;
  if (waypoint.editorial.thingsToDo.some(item => normalize(item.title).includes(term))) return 20;
  return 0;
}

function populateStats() {
  const { summary } = travelData;
  document.getElementById('stat-countries').textContent = summary.countries;
  document.getElementById('stat-cities').textContent = summary.cities;
  document.getElementById('stat-places').textContent = summary.waypointCount;
  document.getElementById('stat-regions').textContent = summary.regions;
}

function hasActiveFilters() {
  return (
    Boolean(state.searchTerm) ||
    Boolean(state.activeCountry) ||
    state.featuredOnly ||
    state.activeCategories.size > 0
  );
}

function updateResultsSummary(filtered) {
  const el = document.getElementById('travel-results-summary');
  if (!el) return;

  const total = travelData.waypoints.length;
  const count = filtered.length;
  const parts = [];

  if (state.activeCountry) parts.push(state.activeCountry);
  if (state.searchTerm) parts.push(`"${state.searchTerm.trim()}"`);
  if (state.featuredOnly) parts.push('featured');
  if (state.activeCategories.size > 0) parts.push([...state.activeCategories].join(', '));

  el.textContent = hasActiveFilters()
    ? `${count} of ${total} places shown · ${parts.join(' · ')}`
    : `${total} places across ${travelData.summary.countries} destinations · Select a place for details`;
}

function getActiveWaypoint() {
  return Number.isInteger(state.activeIndex) ? travelData.waypoints[state.activeIndex] : null;
}

function withTravelViewTransition(callback) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    callback();
    return;
  }

  const startTransition = document.startViewTransition;
  if (typeof startTransition === 'function') {
    startTransition.call(document, callback);
    return;
  }

  callback();
}

function stopMapMotion() {
  if (!state.ready || typeof state.map?.stop !== 'function') return;
  state.map.stop();
}

function applyFilterChange({ focusSearch = false, animate = true } = {}) {
  stopTour();
  stopMapMotion();
  const update = () => {
    syncFilterControls();
    const timeline = document.getElementById('travel-timeline');
    if (timeline) timeline.scrollTop = 0;
    renderTimeline();
    fitMapToVisiblePlaces();
  };

  if (animate) {
    withTravelViewTransition(update);
  } else {
    update();
  }

  if (focusSearch) {
    document.getElementById('place-search')?.focus();
  }
}

function syncFilterControls() {
  const search = document.getElementById('place-search');
  const clear = document.getElementById('clear-place-search');
  const featured = document.getElementById('featured-toggle');
  const route = document.getElementById('route-layer-toggle');
  const advancedToggle = document.getElementById('toggle-advanced-search');
  const advancedContent = document.getElementById('advanced-search-content');

  if (search) search.value = state.searchTerm;
  clear?.classList.toggle('visible', Boolean(state.searchTerm));
  featured?.classList.toggle('active', state.featuredOnly);
  featured?.setAttribute('aria-pressed', String(state.featuredOnly));
  route?.classList.toggle('active', state.routeVisible);
  route?.setAttribute('aria-pressed', String(state.routeVisible));
  advancedToggle?.setAttribute('aria-expanded', String(state.advancedSearchExpanded));
  advancedContent?.classList.toggle('expanded', state.advancedSearchExpanded);

  document.querySelectorAll('.country-pill').forEach(item => {
    const isActive = item.dataset.country === state.activeCountry;
    item.classList.toggle('active', isActive);
    item.setAttribute('aria-pressed', String(isActive));
  });

  document.querySelectorAll('.travel-filter-chip').forEach(chip => {
    const isActive = state.activeCategories.has(chip.dataset.category);
    chip.classList.toggle('active', isActive);
    chip.setAttribute('aria-pressed', String(isActive));
  });
}

function syncProjectionToggle() {
  const toggle = document.getElementById('travel-projection-toggle');
  const icon = toggle?.querySelector('i');
  if (!toggle || !icon) return;

  const isGlobe = state.projectionType === 'globe';
  icon.className = `fas ${isGlobe ? 'fa-globe' : 'fa-map'}`;
  toggle.setAttribute('aria-pressed', String(isGlobe));
  toggle.setAttribute('aria-label', isGlobe ? 'Switch to flat map' : 'Switch to globe map');
}

function updateTravelStatus() {
  const projection = document.getElementById('travel-status-projection');
  const route = document.getElementById('travel-status-route');
  const active = document.getElementById('travel-status-active');
  const activeWaypoint = getActiveWaypoint();

  if (projection) projection.textContent = state.projectionType === 'globe' ? 'Globe' : 'Flat';
  if (route) {
    route.textContent = state.routeVisible
      ? `${state.visibleIndexes.length} stops`
      : 'Route hidden';
  }
  if (active) {
    active.textContent = activeWaypoint
      ? `${activeWaypoint.title}, ${activeWaypoint.locality.country}`
      : 'Select a place';
  }
}

function resetFilters({ focusSearch = false } = {}) {
  state.activeIndex = null;
  clearActiveMarker();
  state.activeCountry = null;
  state.searchTerm = '';
  state.featuredOnly = false;
  state.activeCategories.clear();
  state.advancedSearchExpanded = false;
  applyFilterChange({ focusSearch, animate: false });
}

function renderCountryPills() {
  const el = document.getElementById('country-pills');
  el.innerHTML = travelData.countryChapters
    .map(country => {
      const count = travelData.waypoints.filter(w => w.locality.country === country.name).length;
      const label = country.name === 'Puerto Rico' ? 'PR' : country.name;
      return `
        <button class="country-pill" aria-label="${escapeHtml(country.name)}, ${count} places" data-country="${escapeHtml(country.name)}" title="${escapeHtml(country.mood)}" aria-pressed="false">
          <span>${escapeHtml(country.emoji)} ${escapeHtml(label)}</span>
          <strong>${count}</strong>
        </button>`;
    })
    .join('');

  el.addEventListener('click', event => {
    const pill = event.target.closest('.country-pill');
    if (!pill) return;

    state.activeCountry =
      state.activeCountry === pill.dataset.country ? null : pill.dataset.country;
    applyFilterChange();
  });
}

function renderTimeline() {
  const el = document.getElementById('travel-places');
  const filtered = getFilteredWaypoints();
  state.visibleIndexes = filtered.map(item => item.index);
  updateResultsSummary(filtered);

  if (!state.visibleIndexes.includes(state.activeIndex)) {
    state.activeIndex = null;
    clearActiveMarker();
  }

  if (!filtered.length) {
    el.innerHTML = `
      <div class="travel-empty-state">
        <i class="fas fa-location-dot" aria-hidden="true"></i>
        <strong>No places match</strong>
        <span>Try another country or search term.</span>
        <button class="travel-empty-state__reset" type="button" data-reset-travel>Reset filters</button>
      </div>`;
    updateMapPointVisibility();
    updateTravelStatus();
    return;
  }

  let currentGroupCountry = null;
  el.innerHTML = filtered
    .map(({ waypoint, index }) => {
      const countryGroupHeader =
        waypoint.locality.country !== currentGroupCountry
          ? `<div class="travel-timeline__country-header"><h2>${escapeHtml(waypoint.locality.emoji)} ${escapeHtml(waypoint.locality.country)}</h2></div>`
          : '';
      currentGroupCountry = waypoint.locality.country;
      return renderStopCard(waypoint, index, countryGroupHeader);
    })
    .join('');

  if (el.dataset.bound !== 'true') {
    el.dataset.bound = 'true';
    el.addEventListener('click', event => {
      if (event.target.closest('.card-read-toolbar, .card-translate-popover')) {
        return;
      }

      const reset = event.target.closest('[data-reset-travel]');
      if (reset) {
        resetFilters({ focusSearch: true });
        return;
      }

      // Ignore toolbar / nested control clicks (listen/translate)
      if (event.target.closest('button, a, input, select, textarea, .card-read-toolbar')) {
        return;
      }
      if (!event.target.closest('.travel-stop__main')) return;
      const stop = event.target.closest('.travel-stop');
      if (!stop) return;
      stopTour();
      toggleStop(stop);
    });

    el.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (event.target.closest('button, a, input, select, textarea, .card-read-toolbar')) {
        return;
      }
      const main = event.target.closest('.travel-stop__main');
      if (!main) return;
      const stop = main.closest('.travel-stop');
      if (!stop) return;
      event.preventDefault();
      stopTour();
      toggleStop(stop);
    });

    el.addEventListener(
      'pointerover',
      event => {
        const stop = event.target.closest('.travel-stop');
        if (!stop) return;
        const idx = Number(stop.dataset.index);
        const wp = travelData.waypoints[idx];
        if (wp && !wp.editorial.wikiLoaded) {
          fetchWikiData(wp, stop);
        }
      },
      { passive: true }
    );
  }

  updateStopA11y();
  updateMapPointVisibility();
  updateTravelStatus();
  rescanCardContentAccessibility(el);

  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    window.requestIdleCallback(
      () => {
        const firstBatch = Array.from(el.querySelectorAll('.travel-stop')).slice(0, 6);
        firstBatch.forEach(stopEl => {
          const idx = Number(stopEl.dataset.index);
          const wp = travelData.waypoints[idx];
          if (wp && !wp.editorial.wikiLoaded) {
            fetchWikiData(wp, stopEl);
          }
        });
      },
      { timeout: 2500 }
    );
  }
}

function formatCoords(coords) {
  if (!Array.isArray(coords) || coords.length < 2) return '';
  const [lng, lat] = coords;
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lng).toFixed(4)}° ${lngDir}`;
}

function renderGoogleActions(waypoint) {
  const query =
    `${waypoint.title} ${waypoint.locality.city !== waypoint.title ? waypoint.locality.city : ''} ${waypoint.locality.country}`.trim();
  const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  const gsearchUrl = `https://www.google.com/search?q=${encodeURIComponent(query + ' travel attractions sights')}`;
  const wikiUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(waypoint.title)}`;

  return `
    <div class="travel-stop__actions" role="toolbar" aria-label="Explore ${escapeHtml(waypoint.title)} on Google and Wikipedia">
      <a class="travel-action-link travel-action-link--gmaps" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" title="View ${escapeHtml(waypoint.title)} on Google Maps" onclick="event.stopPropagation();">
        <i class="fas fa-map-location-dot" aria-hidden="true"></i>
        <span>Google Maps</span>
      </a>
      <a class="travel-action-link travel-action-link--search" href="${gsearchUrl}" target="_blank" rel="noopener noreferrer" title="Explore ${escapeHtml(waypoint.title)} travel sights on Google" onclick="event.stopPropagation();">
        <i class="fab fa-google" aria-hidden="true"></i>
        <span>Google Guide</span>
      </a>
      <a class="travel-action-link travel-action-link--wiki" href="${wikiUrl}" target="_blank" rel="noopener noreferrer" title="Read Wikipedia article for ${escapeHtml(waypoint.title)}" onclick="event.stopPropagation();">
        <i class="fab fa-wikipedia-w" aria-hidden="true"></i>
        <span>Wikipedia</span>
      </a>
    </div>`;
}

function renderStopCard(waypoint, index, countryGroupHeader) {
  const activeClass = index === state.activeIndex ? ' active' : '';
  const homeBadge = waypoint.editorial.homeBase
    ? '<span class="travel-stop__home-badge"><i class="fas fa-house" aria-hidden="true"></i> Home Base</span>'
    : '';
  const stopContext = getStopContext(waypoint);
  const placeContext = stopContext
    ? `<div class="travel-stop__place-name">${escapeHtml(stopContext)}</div>`
    : '';
  const experience =
    waypoint.editorial.highlight || waypoint.editorial.tagline || waypoint.locality.city;
  const whyVisit = waypoint.editorial.whyVisit || '';
  const wikiSummary =
    waypoint.editorial.wikiSummary ||
    waypoint.editorial.atlasSummary ||
    'Select this place to load concise local context.';
  const guideTitles = (waypoint.editorial.thingsToDo || []).map(item => item.title);
  const mustSee = uniqueTexts(waypoint.editorial.mustSee || []);
  /* City guide cards already list the same landmarks — drop plain Must See list when covered. */
  const mustSeeCoveredByGuide =
    guideTitles.length > 0 &&
    mustSee.filter(item =>
      guideTitles.some(
        title =>
          sameText(title, item) ||
          normalize(title).includes(normalize(item)) ||
          normalize(item).includes(normalize(title))
      )
    ).length >= Math.min(mustSee.length, 2);
  const showMustSee = mustSee.length > 0 && !mustSeeCoveredByGuide;
  const showWhyVisit =
    Boolean(whyVisit) &&
    !textOverlaps(whyVisit, experience) &&
    !textOverlaps(whyVisit, wikiSummary) &&
    !sameText(whyVisit, experience);
  const detailsId = `travel-stop-details-${index}`;
  const summaryId = `travel-stop-summary-${index}`;
  const nameId = `travel-stop-name-${index}`;
  const ariaLabel = `Open details for ${waypoint.title} in ${waypoint.locality.city}, ${waypoint.locality.country}`;
  const coordsFormatted = formatCoords(waypoint.locality.coordinates);

  return `
    ${countryGroupHeader}
    <article class="travel-stop${activeClass}" data-index="${index}" data-city="${escapeHtml(waypoint.locality.city)}" data-country="${escapeHtml(waypoint.locality.country)}" style="--stop-color: ${waypointColor()}" aria-label="${escapeHtml(ariaLabel)}">
      <div class="travel-stop__main" role="button" tabindex="0" aria-describedby="${summaryId}" aria-controls="${detailsId}" aria-expanded="${index === state.activeIndex}">
        <div class="travel-stop__dot"></div>
        <div class="travel-stop__order">
          <span>${escapeHtml(waypoint.locality.region)}, ${escapeHtml(waypoint.locality.country)} ${homeBadge}</span>
          ${coordsFormatted ? `<span class="travel-stop__coords">${escapeHtml(coordsFormatted)}</span>` : ''}
        </div>
        <h3 class="travel-stop__name" id="${nameId}">${escapeHtml(waypoint.title)}</h3>
        ${placeContext}
        <div class="travel-stop__tagline" id="${summaryId}">${escapeHtml(experience)}</div>
      </div>
      <div class="travel-stop__details" id="${detailsId}">
        ${renderStopMedia(waypoint)}
        ${renderGoogleActions(waypoint)}
        <p class="travel-stop__story">${escapeHtml(wikiSummary)}</p>
        ${renderQuickFacts(waypoint)}
        ${renderSignalTags(waypoint)}
        ${
          showWhyVisit
            ? `<div class="travel-stop__detail-section">
          <div class="travel-stop__detail-label">Why Visit</div>
          <div class="travel-stop__detail-text">${escapeHtml(whyVisit)}</div>
        </div>`
            : ''
        }
        ${
          showMustSee
            ? `<div class="travel-stop__detail-section">
          <div class="travel-stop__detail-label">Must See</div>
          <div class="travel-stop__detail-text">${escapeHtml(mustSee.join(', '))}</div>
        </div>`
            : ''
        }
        ${renderPlaceGuide(waypoint)}
      </div>
    </article>`;
}

function renderStopMedia(waypoint) {
  let image = safeExternalUrl(waypoint.editorial.wikiImage);
  if (!image && waypoint.editorial.thingsToDo?.length) {
    const firstWithImage = waypoint.editorial.thingsToDo.find(t => t.image);
    if (firstWithImage) image = safeExternalUrl(firstWithImage.image);
  }

  if (image) {
    return `
      <figure class="travel-stop__media">
        <img class="travel-stop__image loaded" src="${image}" alt="${escapeHtml(waypoint.title)}" loading="lazy" referrerpolicy="no-referrer" />
      </figure>`;
  }

  return `
    <figure class="travel-stop__media travel-stop__media--pending" aria-label="${escapeHtml(waypoint.title)} visual brief">
      <div class="travel-stop__media-placeholder">
        <i class="fas fa-camera-retro" aria-hidden="true"></i>
        <span>${escapeHtml(waypoint.title)} &middot; ${escapeHtml(waypoint.locality.country)}</span>
      </div>
    </figure>`;
}

function renderQuickFacts(waypoint) {
  const facts = waypoint.editorial.quickFacts || [];
  if (!facts.length) return '';

  const regionLine = `${waypoint.locality.region}, ${waypoint.locality.country}`;
  const seen = new Set();
  const uniqueFacts = facts.filter(fact => {
    const label = normalize(fact.label);
    const value = normalize(fact.value);
    if (!value) return false;
    /* Region fact repeats the order line above the title */
    if (
      label === 'region' &&
      (sameText(fact.value, regionLine) || value.includes(normalize(waypoint.locality.region)))
    ) {
      return false;
    }
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });

  if (!uniqueFacts.length) return '';

  return `
    <div class="travel-stop__facts" aria-label="${escapeHtml(waypoint.title)} quick facts">
      ${uniqueFacts
        .map(
          fact => `
            <div class="travel-stop__fact">
              <span>${escapeHtml(fact.label)}</span>
              <strong>${escapeHtml(fact.value)}</strong>
            </div>`
        )
        .join('')}
    </div>`;
}

function renderSignalTags(waypoint) {
  const blocked = new Set();
  const rawBlockedItems = [
    waypoint.title,
    waypoint.locality.city,
    waypoint.locality.region,
    waypoint.locality.country,
    waypoint.locality.placeName,
    waypoint.editorial.experience,
    waypoint.locality.placeKind,
    ...(waypoint.editorial.bestFor || []),
    ...(waypoint.editorial.quickFacts || []).map(fact => fact.value),
  ];
  for (const item of rawBlockedItems) {
    const n = normalize(item);
    if (n) blocked.add(n);
  }

  const tags = uniqueTexts(waypoint.editorial.signalTags || [], { max: 6 }).filter(
    tag => !blocked.has(normalize(tag))
  );
  if (!tags.length) return '';

  return `
    <div class="travel-stop__signals" aria-label="${escapeHtml(waypoint.title)} intelligence signals">
      ${tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join('')}
    </div>`;
}

function renderPlaceGuide(waypoint) {
  const { editorial } = waypoint;
  if (!editorial.thingsToDo?.length) return '';

  const blockedChip = new Set();
  const rawChipItems = [
    waypoint.title,
    waypoint.locality.city,
    waypoint.locality.region,
    waypoint.locality.country,
    ...(editorial.signalTags || []),
  ];
  for (const item of rawChipItems) {
    const n = normalize(item);
    if (n) blockedChip.add(n);
  }

  const chips = uniqueTexts([...(editorial.bestFor || []), ...(editorial.neighborhoods || [])], {
    max: 8,
  })
    .filter(item => !blockedChip.has(normalize(item)))
    .map(item => `<span>${escapeHtml(item)}</span>`)
    .join('');

  /* Dedupe guide cards by title (case-insensitive) */
  const seenTitles = new Set();
  const thingsToDo = editorial.thingsToDo.filter(item => {
    const key = normalize(item.title);
    if (!key || seenTitles.has(key)) return false;
    seenTitles.add(key);
    return true;
  });

  if (!thingsToDo.length) return '';

  const cards = thingsToDo
    .map(item => {
      const image = safeExternalUrl(item.image);
      const sourceUrl = safeExternalUrl(item.sourceUrl);

      return `
        <article class="place-guide-card${image ? '' : ' place-guide-card--image-missing'}">
          ${image ? `<img src="${image}" alt="${escapeHtml(item.title)} in ${escapeHtml(waypoint.title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.closest('.place-guide-card')?.classList.add('place-guide-card--image-missing');this.remove();" />` : ''}
          <div class="place-guide-card__body">
            <div class="place-guide-card__meta">${escapeHtml(item.category)}</div>
            <h4>${escapeHtml(item.title)}</h4>
            <p>${escapeHtml(item.summary)}</p>
            ${sourceUrl ? `<a href="${sourceUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.source)}</a>` : ''}
          </div>
        </article>`;
    })
    .join('');

  const guideSummary = editorial.guideSummary || '';
  const showGuideSummary =
    Boolean(guideSummary) &&
    !textOverlaps(guideSummary, editorial.experience) &&
    !textOverlaps(guideSummary, editorial.whyVisit) &&
    !textOverlaps(guideSummary, editorial.wikiSummary || editorial.atlasSummary || '');

  return `
    <section class="place-guide" aria-label="${waypoint.title} destination guide">
      <div class="place-guide__header">
        <div>
          <div class="travel-stop__detail-label">City Guide</div>
          ${showGuideSummary ? `<p>${escapeHtml(guideSummary)}</p>` : ''}
        </div>
      </div>
      ${chips ? `<div class="place-guide__chips">${chips}</div>` : ''}
      <div class="place-guide__cards">${cards}</div>
    </section>`;
}

function bindFilters() {
  const search = document.getElementById('place-search');
  const clear = document.getElementById('clear-place-search');
  const featured = document.getElementById('featured-toggle');
  const tour = document.getElementById('spotlight-tour');
  const route = document.getElementById('route-layer-toggle');
  const reset = document.getElementById('reset-travel-filters');
  const advancedToggle = document.getElementById('toggle-advanced-search');
  const advancedContent = document.getElementById('advanced-search-content');
  const categoryChips = document.querySelectorAll('.travel-filter-chip');

  search?.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.searchTerm) {
      event.preventDefault();
      clear?.click();
    } else if (event.key === 'Enter' && state.visibleIndexes.length) {
      event.preventDefault();
      const first = document.querySelector('.travel-stop__main');
      first?.focus({ preventScroll: true });
      setActive(state.visibleIndexes[0]);
    }
  });
  search?.addEventListener('input', event => {
    state.searchTerm = event.target.value;
    applyFilterChange({ animate: false });
  });

  clear?.addEventListener('click', () => {
    state.searchTerm = '';
    search.value = '';
    applyFilterChange({ focusSearch: true, animate: false });
  });

  featured?.addEventListener('click', () => {
    state.featuredOnly = !state.featuredOnly;
    applyFilterChange();
  });

  tour?.addEventListener('click', () => {
    if (state.tourTimer) {
      stopTour();
      return;
    }
    startTour();
  });

  route?.addEventListener('click', () => {
    state.routeVisible = !state.routeVisible;
    syncFilterControls();
    updateRouteVisibility();
    updateTravelStatus();
  });

  reset?.addEventListener('click', () => {
    resetFilters({ focusSearch: true });
  });

  // Advanced search toggle
  advancedToggle?.addEventListener('click', () => {
    state.advancedSearchExpanded = !state.advancedSearchExpanded;
    advancedToggle.setAttribute('aria-expanded', String(state.advancedSearchExpanded));
    advancedContent?.classList.toggle('expanded', state.advancedSearchExpanded);
  });

  // Category filter chips
  categoryChips.forEach(chip => {
    chip.addEventListener('click', () => {
      const category = chip.dataset.category;
      if (state.activeCategories.has(category)) {
        state.activeCategories.delete(category);
      } else {
        state.activeCategories.add(category);
      }
      applyFilterChange();
    });
  });
}

// Wiki data cache for performance
const wikiCache = new Map();

async function fetchWikiData(waypoint, stopElement) {
  if (!waypoint) return;
  const cacheKey = `${waypoint.title}-${waypoint.locality.country}`;

  if (wikiCache.has(cacheKey)) {
    const cachedData = wikiCache.get(cacheKey);
    if (stopElement) {
      applyWikiData(cachedData, stopElement, waypoint);
    } else if (cachedData.page) {
      if (cachedData.page.thumbnail?.source) {
        waypoint.editorial.wikiImage = cachedData.page.thumbnail.source;
      }
      if (cachedData.page.extract) {
        waypoint.editorial.wikiSummary = cachedData.page.extract;
      }
      waypoint.editorial.wikiLoaded = true;
    }
    return;
  }

  // If we already have the data in the waypoint, just apply it
  if (waypoint.editorial.wikiLoaded && stopElement) {
    applyWikiData(
      {
        page: {
          thumbnail: waypoint.editorial.wikiImage ? { source: waypoint.editorial.wikiImage } : null,
          extract: waypoint.editorial.wikiSummary,
        },
      },
      stopElement,
      waypoint
    );
    return;
  }

  if (stopElement && stopElement.dataset.wikiLoaded === 'true') return;
  if (stopElement) stopElement.dataset.wikiLoaded = 'true';

  // Add loading state
  const story = stopElement?.querySelector('.travel-stop__story');
  if (story) {
    story.innerHTML = '<span class="loading-dots">Loading insights</span>';
  }

  try {
    const queries = [
      `${waypoint.title} ${waypoint.locality.country} ${waypoint.editorial.highlight || ''}`.trim(),
      `${waypoint.title} ${waypoint.locality.country} landmark`,
      `${waypoint.title} ${waypoint.locality.country}`,
    ];

    const queryPromises = queries.map(q => {
      const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=1&prop=pageimages|extracts&exintro=1&explaintext=1&pithumbsize=800`;
      return fetch(url)
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (!data) return null;
          if (data.query && data.query.pages) {
            const pageId = Object.keys(data.query.pages)[0];
            return data.query.pages[pageId];
          }
          return null;
        })
        .catch(() => null);
    });

    const results = await Promise.all(queryPromises);
    const bestPage =
      results.find(p => p && p.thumbnail && p.thumbnail.source) || results.find(p => p);

    const wikiData = { page: bestPage };
    wikiCache.set(cacheKey, wikiData);
    if (stopElement) {
      applyWikiData(wikiData, stopElement, waypoint);
    } else if (bestPage) {
      if (bestPage.thumbnail?.source) {
        waypoint.editorial.wikiImage = bestPage.thumbnail.source;
      }
      if (bestPage.extract) {
        waypoint.editorial.wikiSummary = bestPage.extract;
      }
      waypoint.editorial.wikiLoaded = true;
    }
  } catch {
    if (story) {
      story.textContent = 'Loading local insights...';
    }
  }
}

function applyWikiData(wikiData, stopElement, waypoint) {
  const { page } = wikiData;
  const imageSource =
    page?.thumbnail?.source ||
    waypoint?.editorial?.wikiImage ||
    waypoint?.editorial?.thingsToDo?.find(t => t.image)?.image;

  if (imageSource && stopElement) {
    if (waypoint?.editorial) {
      waypoint.editorial.wikiImage = imageSource;
    }
    const media = stopElement.querySelector('.travel-stop__media');
    let img = stopElement.querySelector('.travel-stop__image');

    if (!img && media) {
      img = document.createElement('img');
      img.className = 'travel-stop__image loaded';
      img.alt = waypoint?.title || 'Travel destination';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      media.replaceChildren(img);
      media.classList.remove('travel-stop__media--pending');
    }

    if (img) {
      img.src = imageSource;
      img.style.cssText += '; display: block; cursor: pointer;';
      img.classList.add('loaded');
      img.onclick = () => openPhotoGallery(stopElement, 0);
    }
  }

  if (page?.extract && stopElement) {
    let shortText = page.extract;
    const sentences = shortText.split('. ');
    if (sentences.length > 2) {
      shortText = sentences.slice(0, 2).join('. ') + '.';
    }
    if (waypoint?.editorial) {
      waypoint.editorial.wikiSummary = shortText;
    }
    const story = stopElement.querySelector('.travel-stop__story');
    if (story) {
      story.textContent = shortText;
    }
  }

  if (waypoint?.editorial) {
    waypoint.editorial.wikiLoaded = true;
  }
}

function getPhotoGallery(waypoint) {
  const photos = [];

  // Add main Wikipedia image if available
  const mainImg = document.querySelector(
    `[data-index="${travelData.waypoints.indexOf(waypoint)}"] .travel-stop__image`
  );
  if (mainImg && mainImg.src && mainImg.style.display !== 'none') {
    photos.push({
      src: mainImg.src,
      alt: `${waypoint.title} - Main view`,
      caption: `${waypoint.title}, ${waypoint.locality.country}`,
    });
  }

  // Add photos from things-to-do
  waypoint.editorial.thingsToDo.forEach(item => {
    if (item.image) {
      photos.push({
        src: item.image,
        alt: `${item.title} in ${waypoint.title}`,
        caption: `${item.title} - ${item.category}`,
      });
    }
  });

  return photos;
}

function openPhotoGallery(stopElement, startIndex = 0) {
  const index = Number(stopElement.dataset.index);
  const waypoint = travelData.waypoints[index];
  const photos = getPhotoGallery(waypoint);

  if (!photos.length) return;

  // Create modal
  const modal = document.createElement('div');
  modal.className = 'photo-gallery-modal';
  modal.innerHTML = `
    <div class="photo-gallery-overlay" id="gallery-overlay"></div>
    <div class="photo-gallery-container">
      <button class="photo-gallery-close" id="gallery-close" aria-label="Close gallery">
        <i class="fas fa-xmark" aria-hidden="true"></i>
      </button>
      <div class="photo-gallery-content">
        <img class="photo-gallery-image" id="gallery-image" alt="" />
        <div class="photo-gallery-caption" id="gallery-caption"></div>
      </div>
      <button class="photo-gallery-nav photo-gallery-prev" id="gallery-prev" aria-label="Previous photo">
        <i class="fas fa-chevron-left" aria-hidden="true"></i>
      </button>
      <button class="photo-gallery-nav photo-gallery-next" id="gallery-next" aria-label="Next photo">
        <i class="fas fa-chevron-right" aria-hidden="true"></i>
      </button>
      <div class="photo-gallery-indicators" id="gallery-indicators"></div>
    </div>
  `;

  document.body.appendChild(modal);

  let currentIndex = startIndex;
  const imageEl = modal.querySelector('#gallery-image');
  const captionEl = modal.querySelector('#gallery-caption');
  const indicatorsEl = modal.querySelector('#gallery-indicators');

  function updateGallery() {
    const photo = photos[currentIndex];
    imageEl.src = photo.src;
    imageEl.alt = photo.alt;
    captionEl.textContent = photo.caption;

    // Update indicators
    indicatorsEl.innerHTML = photos
      .map(
        (_, i) =>
          `<span class="photo-gallery-indicator ${i === currentIndex ? 'active' : ''}" data-index="${i}"></span>`
      )
      .join('');

    // Update nav buttons
    const prevBtn = modal.querySelector('#gallery-prev');
    const nextBtn = modal.querySelector('#gallery-next');
    prevBtn.disabled = currentIndex <= 0;
    nextBtn.disabled = currentIndex >= photos.length - 1;
  }

  function handleGalleryKeydown(e) {
    if (e.key === 'Escape') {
      closeGallery();
    } else if (e.key === 'ArrowRight') {
      nextPhoto();
    } else if (e.key === 'ArrowLeft') {
      prevPhoto();
    }
  }

  function closeGallery() {
    document.removeEventListener('keydown', handleGalleryKeydown);
    modal.remove();
  }

  function nextPhoto() {
    if (currentIndex < photos.length - 1) {
      currentIndex++;
      updateGallery();
    }
  }

  function prevPhoto() {
    if (currentIndex > 0) {
      currentIndex--;
      updateGallery();
    }
  }

  // Event listeners
  modal.querySelector('#gallery-close').addEventListener('click', closeGallery);
  modal.querySelector('#gallery-overlay').addEventListener('click', closeGallery);
  modal.querySelector('#gallery-next').addEventListener('click', nextPhoto);
  modal.querySelector('#gallery-prev').addEventListener('click', prevPhoto);

  // Keyboard navigation
  document.addEventListener('keydown', handleGalleryKeydown);

  // Indicator clicks
  modal.addEventListener('click', e => {
    if (e.target.classList.contains('photo-gallery-indicator')) {
      currentIndex = Number(e.target.dataset.index);
      updateGallery();
    }
  });

  updateGallery();
}

function toggleStop(stop) {
  const index = Number(stop.dataset.index);
  if (state.activeIndex !== index) {
    setActive(index);
    return;
  }
  stop.classList.remove('active');
  stop.querySelector('.travel-stop__main').setAttribute('aria-expanded', 'false');
  state.activeIndex = null;
  clearActiveMarker();
  updateTravelStatus();
  if (state.ready) {
    updateRouteSources();
    fitMapToVisiblePlaces();
  }
}

function mapInsets() {
  const panel = document.getElementById('travel-sidebar');
  const rect = panel.getBoundingClientRect();
  const collapsed = panel.classList.contains('is-collapsed');
  if (innerWidth <= 820) {
    return {
      top: Math.min(92, innerHeight * 0.2),
      bottom: collapsed ? 60 : Math.min(innerHeight - rect.top + 12, innerHeight * 0.78),
      left: 22,
      right: 92,
    };
  }
  return {
    top: 92,
    bottom: 68,
    left: collapsed ? 48 : Math.min(rect.right + 28, innerWidth * 0.6),
    right: 74,
  };
}

function setActive(index) {
  const { waypoints } = travelData;
  if (!Number.isInteger(index) || index < 0 || index >= waypoints.length) return;

  state.activeIndex = index;
  const waypoint = waypoints[index];
  updateTravelStatus();

  document.querySelectorAll('.travel-stop').forEach(el => {
    const isActive = Number(el.dataset.index) === index;
    el.classList.toggle('active', isActive);
    const main = el.querySelector('.travel-stop__main');
    main?.setAttribute('aria-expanded', String(isActive));
    if (isActive) {
      el.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        block: 'nearest',
      });
      fetchWikiData(waypoint, el);
      attachGalleryHandlers(el);
    }
  });

  if (!state.ready) return;
  updateActiveMarker(waypoint);
  updateRouteSources();

  focusMapOn(waypoint);
}

function focusMapOn(waypoint) {
  state.map.flyTo({
    center: waypoint.locality.coordinates,
    zoom: 11.2,
    pitch: 48,
    bearing: -18,
    padding: mapInsets(),
    duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900,
    retainPadding: false,
  });
}

function updateStopA11y() {
  document.querySelectorAll('.travel-stop').forEach(el => {
    const main = el.querySelector('.travel-stop__main');
    main?.setAttribute('aria-expanded', String(Number(el.dataset.index) === state.activeIndex));
  });
}

function attachGalleryHandlers(stopElement) {
  // Attach handler to main image
  const mainImg = stopElement.querySelector('.travel-stop__image');
  if (mainImg) {
    mainImg.addEventListener(
      'error',
      () => {
        mainImg.style.display = 'none';
      },
      { once: true }
    );
    mainImg.style.cursor = 'pointer';
    mainImg.onclick = () => openPhotoGallery(stopElement, 0);
  }

  // Attach handlers to place guide images
  const guideImages = stopElement.querySelectorAll('.place-guide-card img');
  guideImages.forEach((img, index) => {
    img.addEventListener(
      'error',
      () => {
        img.closest('.place-guide-card')?.classList.add('place-guide-card--image-missing');
      },
      { once: true }
    );
    img.style.cursor = 'pointer';
    img.onclick = () => openPhotoGallery(stopElement, index + 1);
  });
}

function startTour() {
  if (!state.visibleIndexes.length) return;
  const tour = document.getElementById('spotlight-tour');
  tour?.classList.add('active');
  tour?.setAttribute('aria-pressed', 'true');

  let cursor = 0;
  setActive(state.visibleIndexes[cursor]);
  state.tourTimer = window.setInterval(() => {
    if (!state.visibleIndexes.length) {
      stopTour();
      return;
    }

    cursor = (cursor + 1) % state.visibleIndexes.length;
    setActive(state.visibleIndexes[cursor]);
  }, 2600);
}

function stopTour() {
  if (!state.tourTimer) return;
  window.clearInterval(state.tourTimer);
  state.tourTimer = null;
  const tour = document.getElementById('spotlight-tour');
  tour?.classList.remove('active');
  tour?.setAttribute('aria-pressed', 'false');
}

function loadMapLibre() {
  if (window.maplibregl) return Promise.resolve();
  const existing = document.querySelector('script[data-maplibre-loader]');
  if (existing) {
    return new Promise((resolve, reject) => {
      if (window.maplibregl) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('MapLibre failed to load')), {
        once: true,
      });
    });
  }

  return new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-maplibre-css]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = MAPLIBRE_CSS;
      link.dataset.maplibreCss = '1';
      document.head.appendChild(link);
    }

    const script = document.createElement('script');
    script.src = MAPLIBRE_JS;
    script.async = true;
    script.dataset.maplibreLoader = '1';
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error('MapLibre failed to load'));
    };
    document.head.appendChild(script);
  });
}

function getMapStyle() {
  return document.documentElement.classList.contains('dark')
    ? 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
    : 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';
}

function handleMapError(event) {
  const message = event?.error?.message;
  if (!message) return;

  if (message === 'Failed to fetch') {
    return;
  }

  if (mapWarningMessages.has(message)) {
    return;
  }

  mapWarningMessages.add(message);
  console.warn(`Map resource unavailable: ${message}`);
}

async function initMap() {
  await loadMapLibre();

  state.map = new window.maplibregl.Map({
    container: 'map-container',
    style: getMapStyle(),
    center: [10, 25],
    zoom: 2,
    pitch: 0,
    // Allow unused world space behind the sheet when framing the visible map.
    minZoom: -1,
    transformConstrain(center, zoom) {
      return {
        center: new window.maplibregl.LngLat(
          Math.max(-180, Math.min(180, center.lng)),
          Math.max(-85, Math.min(85, center.lat))
        ),
        zoom,
      };
    },
    bearing: 0,
    renderWorldCopies: false,
    attributionControl: false,
    cooperativeGestures: true,
    maxPitch: 70,
  });

  /* Zoom only — no compass/pitch stack (saves mobile map height above sheet) */
  state.map.addControl(
    new window.maplibregl.NavigationControl({
      showCompass: false,
      visualizePitch: false,
    }),
    'top-right'
  );
  state.map.on('error', handleMapError);
  state.map.on('style.load', () => {
    setMapProjection();
    if (state.ready) {
      restoreMapDataLayers();
    }
  });

  state.map.on('load', () => {
    state.ready = true;
    document.getElementById('map-container')?.setAttribute('data-map-ready', 'true');
    document.getElementById('map-container')?.setAttribute('aria-busy', 'false');
    document.getElementById('travel-map-prompt')?.setAttribute('hidden', '');
    const loadBtn = document.getElementById('travel-map-load');
    if (loadBtn) {
      loadBtn.setAttribute('hidden', '');
      loadBtn.classList.add('is-hidden');
      loadBtn.style.setProperty('display', 'none', 'important');
    }
    setMapProjection();
    restoreMapDataLayers();
    if (getActiveWaypoint()) focusMapOn(getActiveWaypoint());
    else fitMapToVisiblePlaces();
    let resizeTimer;
    state.map.on('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const selected = getActiveWaypoint();
        if (selected) focusMapOn(selected);
        else fitMapToVisiblePlaces();
      }, 160);
    });
    bindThemeSync();
    updateTravelStatus();
  });
}

function scheduleMapInit() {
  const mapContainer = document.getElementById('map-container');
  const loadButton = document.getElementById('travel-map-load');
  const loadLabel = loadButton?.querySelector('[data-map-load-label]');

  const start = () => {
    if (state.mapInitPromise || state.map) return;
    mapContainer?.removeAttribute('data-map-error');
    mapContainer?.setAttribute('aria-busy', 'true');
    if (loadButton) loadButton.disabled = true;
    if (loadLabel) loadLabel.textContent = 'Loading interactive map…';
    const status = document.getElementById('travel-map-prompt-status');
    if (status) status.textContent = 'Connecting to the map. The places list is ready to explore.';

    state.mapInitPromise = initMap().catch(error => {
      const message = error?.message || 'Map initialization failed';
      mapContainer?.setAttribute('data-map-error', message);
      mapContainer?.setAttribute('aria-busy', 'false');
      if (loadButton) loadButton.disabled = false;
      if (loadLabel) loadLabel.textContent = 'Retry interactive map';
      if (status)
        status.textContent = 'The map could not load. You can retry or explore the places list.';
      state.mapInitPromise = null;
      if (!mapWarningMessages.has(message)) {
        mapWarningMessages.add(message);
        console.warn(`Travel map unavailable: ${message}`);
      }
    });
  };

  window.__travelState = state;
  window.__initTravelMap = start;

  loadButton?.addEventListener('click', start);
  document
    .getElementById('travel-projection-toggle')
    ?.addEventListener('click', start, { once: true });
  window.setTimeout(start, TRAVEL_MAP_AUTO_START_MS);
}

function addMapSources() {
  if (state.map.getSource('all-stops')) return;

  state.map.addSource('route-path', {
    type: 'geojson',
    lineMetrics: true,
    data: buildRouteFeatureCollection(),
  });

  state.map.addSource('route-progress', {
    type: 'geojson',
    lineMetrics: true,
    data: buildRouteProgressFeatureCollection(),
  });

  state.map.addSource('all-stops', {
    type: 'geojson',
    data: buildVisitedPlacesFeatureCollection(),
  });

  state.map.addSource('active-marker', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });

  state.map.addSource('hovered-marker', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });
}

function buildLineFeatureCollection(coordinates) {
  return {
    type: 'FeatureCollection',
    features:
      coordinates.length > 1
        ? [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates },
            },
          ]
        : [],
  };
}

function getVisibleRouteCoordinates() {
  return state.visibleIndexes.map(index => travelData.waypoints[index].locality.coordinates);
}

function buildRouteFeatureCollection() {
  return buildLineFeatureCollection(getVisibleRouteCoordinates());
}

function buildRouteProgressFeatureCollection() {
  const activePosition = state.visibleIndexes.indexOf(state.activeIndex);
  if (activePosition < 1) {
    return buildLineFeatureCollection([]);
  }

  const coordinates = state.visibleIndexes
    .slice(0, activePosition + 1)
    .map(index => travelData.waypoints[index].locality.coordinates);
  return buildLineFeatureCollection(coordinates);
}

function buildVisitedPlacesFeatureCollection() {
  return {
    type: 'FeatureCollection',
    features: travelData.waypoints.map((waypoint, index) => ({
      type: 'Feature',
      properties: {
        index,
        name: waypoint.title,
        country: waypoint.locality.country,
        visible: state.visibleIndexes.includes(index),
      },
      geometry: { type: 'Point', coordinates: waypoint.locality.coordinates },
    })),
  };
}

function addMapLayers() {
  if (state.map.getLayer('all-stops-circles')) return;

  state.map.addLayer({
    id: 'route-path-line',
    type: 'line',
    source: 'route-path',
    layout: {
      'line-cap': 'round',
      'line-join': 'round',
      visibility: state.routeVisible ? 'visible' : 'none',
    },
    paint: {
      'line-color': '#0071e3',
      'line-width': ['interpolate', ['linear'], ['zoom'], 2, 1.25, 6, 2.8, 11, 4.2],
      'line-opacity': 0.38,
    },
  });

  state.map.addLayer({
    id: 'route-progress-line',
    type: 'line',
    source: 'route-progress',
    layout: {
      'line-cap': 'round',
      'line-join': 'round',
      visibility: state.routeVisible ? 'visible' : 'none',
    },
    paint: {
      'line-color': VISITED_PIN_COLOR,
      'line-width': ['interpolate', ['linear'], ['zoom'], 2, 2, 6, 3.6, 11, 5.4],
      'line-opacity': 0.82,
    },
  });

  state.map.addLayer({
    id: 'all-stops-halo',
    type: 'circle',
    source: 'all-stops',
    paint: {
      'circle-color': VISITED_PIN_COLOR,
      'circle-radius': ['case', ['get', 'visible'], 13, 0],
      'circle-opacity': ['case', ['get', 'visible'], 0.12, 0],
    },
  });

  state.map.addLayer({
    id: 'all-stops-circles',
    type: 'circle',
    source: 'all-stops',
    paint: {
      'circle-color': VISITED_PIN_COLOR,
      'circle-radius': ['case', ['get', 'visible'], 6.5, 0],
      'circle-stroke-width': ['case', ['get', 'visible'], 2, 0],
      'circle-stroke-color': '#ffffff',
      'circle-opacity': ['case', ['get', 'visible'], 0.9, 0],
    },
  });

  state.map.addLayer({
    id: 'hovered-marker-halo',
    type: 'circle',
    source: 'hovered-marker',
    paint: {
      'circle-color': '#0071e3',
      'circle-radius': 18,
      'circle-opacity': 0.28,
    },
  });

  state.map.addLayer({
    id: 'hovered-marker-circle',
    type: 'circle',
    source: 'hovered-marker',
    paint: {
      'circle-color': '#0071e3',
      'circle-radius': 8.5,
      'circle-stroke-width': 2.5,
      'circle-stroke-color': '#ffffff',
    },
  });

  state.map.addLayer({
    id: 'active-marker-circle',
    type: 'circle',
    source: 'active-marker',
    paint: {
      'circle-color': VISITED_PIN_COLOR,
      'circle-radius': 11,
      'circle-stroke-width': 3,
      'circle-stroke-color': '#ffffff',
    },
  });

  state.map.addLayer({
    id: 'active-marker-label',
    type: 'symbol',
    source: 'active-marker',
    layout: {
      'text-field': ['get', 'name'],
      'text-size': 14,
      'text-offset': [0, -1.8],
      'text-anchor': 'bottom',
      'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
    },
    paint: {
      'text-color': '#ffffff',
      'text-halo-color': 'rgba(0,0,0,0.7)',
      'text-halo-width': 1.5,
    },
  });

  if (!state.mapInteractionsBound) {
    state.mapInteractionsBound = true;

    let hoverPopup = null;
    if (window.maplibregl?.Popup) {
      hoverPopup = new window.maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        className: 'travel-map-hover-popup',
        offset: [0, -12],
      });
    }

    state.map.on('click', 'all-stops-circles', event => {
      const index = Number(event.features[0].properties.index);
      if (state.visibleIndexes.includes(index)) {
        if (hoverPopup) hoverPopup.remove();
        state.map.getSource('hovered-marker')?.setData({ type: 'FeatureCollection', features: [] });
        stopTour();
        setActive(index);
      }
    });

    state.map.on('mousemove', 'all-stops-circles', event => {
      state.map.getCanvas().style.cursor = 'pointer';
      if (!event.features || event.features.length === 0) return;
      const feat = event.features[0];
      const index = Number(feat.properties.index);
      const waypoint = travelData.waypoints[index];
      if (!waypoint || !state.visibleIndexes.includes(index)) return;

      const coords = feat.geometry.coordinates.slice();
      state.map.getSource('hovered-marker')?.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: coords },
            properties: { name: waypoint.title },
          },
        ],
      });

      if (hoverPopup) {
        const title = escapeHtml(waypoint.title);
        const city = escapeHtml(waypoint.locality.city || '');
        const stateOrCountry = escapeHtml(
          waypoint.locality.state || waypoint.locality.country || ''
        );
        const locationText = [city, stateOrCountry].filter(Boolean).join(', ');

        hoverPopup
          .setLngLat(coords)
          .setHTML(
            `<div class="travel-popup-card">
              <div class="travel-popup-title">${title}</div>
              <div class="travel-popup-location"><i class="fas fa-location-dot" aria-hidden="true"></i> ${locationText}</div>
            </div>`
          )
          .addTo(state.map);
      }
    });

    state.map.on('mouseleave', 'all-stops-circles', () => {
      state.map.getCanvas().style.cursor = '';
      if (hoverPopup) {
        hoverPopup.remove();
      }
      state.map.getSource('hovered-marker')?.setData({ type: 'FeatureCollection', features: [] });
    });
  }
}

function updateMapPointVisibility() {
  if (!state.ready) return;
  state.map.getSource('all-stops')?.setData(buildVisitedPlacesFeatureCollection());
  updateRouteSources();
  updateTravelStatus();
}

function updateRouteSources() {
  if (!state.ready) return;
  state.map.getSource('route-path')?.setData(buildRouteFeatureCollection());
  state.map.getSource('route-progress')?.setData(buildRouteProgressFeatureCollection());
  updateRouteVisibility();
}

function updateRouteVisibility() {
  if (!state.ready) return;
  const visibility = state.routeVisible ? 'visible' : 'none';
  ['route-path-line', 'route-progress-line'].forEach(layerId => {
    if (state.map.getLayer(layerId)) {
      state.map.setLayoutProperty(layerId, 'visibility', visibility);
    }
  });
}

function clearActiveMarker() {
  if (!state.ready) return;
  state.map.getSource('active-marker')?.setData({ type: 'FeatureCollection', features: [] });
  updateRouteSources();
}

function updateActiveMarker(waypoint) {
  state.map.getSource('active-marker')?.setData({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: waypoint.title },
        geometry: { type: 'Point', coordinates: waypoint.locality.coordinates },
      },
    ],
  });
}

function fitMapToVisiblePlaces() {
  if (!state.ready || !state.visibleIndexes.length) return;

  const bounds = new window.maplibregl.LngLatBounds();
  state.visibleIndexes.forEach(index => {
    bounds.extend(travelData.waypoints[index].locality.coordinates);
  });

  state.map.fitBounds(bounds, {
    pitch: 0,
    bearing: 0,
    padding: mapInsets(),
    duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700,
    retainPadding: false,
    maxZoom: 8,
  });
}

function restoreMapDataLayers() {
  addMapSources();
  addMapLayers();
  updateMapPointVisibility();

  const activeWaypoint = getActiveWaypoint();
  if (activeWaypoint) {
    updateActiveMarker(activeWaypoint);
  }
}

function setMapProjection() {
  if (!state.map || typeof state.map.setProjection !== 'function') return;

  try {
    state.map.setProjection({ type: state.projectionType });
  } catch (error) {
    console.warn(`Map projection unavailable: ${error.message}`);
  }
}

function bindThemeSync() {
  if (state.themeObserver) return;
  state.themeObserver = new MutationObserver(() => {
    state.map?.setStyle(getMapStyle());
  });
  state.themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });
}

function bindProjectionToggle() {
  const toggle = document.getElementById('travel-projection-toggle');
  if (!toggle) return;

  syncProjectionToggle();

  toggle.addEventListener('click', () => {
    state.projectionType = state.projectionType === 'globe' ? 'mercator' : 'globe';
    syncProjectionToggle();
    setMapProjection();
    fitMapToVisiblePlaces();
    updateTravelStatus();
  });
}

function bindThemeToggle() {
  const toggle = document.getElementById('travel-theme-toggle');
  const theme = window.__portfolioTheme;
  if (!toggle || !theme) return;

  const syncIcon = () => {
    const icon = toggle.querySelector('i');
    if (!icon) return;
    const mode = theme.getThemeMode();
    const isDark = document.documentElement.classList.contains('dark');
    if (mode === 'auto' || mode === 'system') {
      icon.className = 'fas fa-circle-half-stroke';
    } else {
      icon.className = `fas ${isDark ? 'fa-sun' : 'fa-moon'}`;
    }
    toggle.setAttribute('aria-label', `Theme: ${theme.getThemeModeLabel(mode)}`);
  };

  syncIcon();

  let longPressTimer = null;
  let longPressHandled = false;

  const clearLongPress = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  };

  toggle.addEventListener('pointerdown', () => {
    longPressHandled = false;
    clearLongPress();
    longPressTimer = window.setTimeout(() => {
      longPressHandled = true;
      theme.cycleAutomaticTheme();
      syncIcon();
    }, 650);
  });

  ['pointerup', 'pointerleave', 'pointercancel'].forEach(eventName => {
    toggle.addEventListener(eventName, clearLongPress);
  });

  toggle.addEventListener('click', () => {
    if (longPressHandled) {
      longPressHandled = false;
      return;
    }
    theme.toggleManualTheme();
    syncIcon();
  });

  document.addEventListener('portfolio-theme-change', syncIcon);
}

function bindSidebarToggle() {
  const sidebar = document.getElementById('travel-sidebar');
  const panelToggle = document.getElementById('travel-sidebar-toggle');
  const handleToggle = document.getElementById('travel-sidebar-handle');
  const expandTab = document.getElementById('travel-sidebar-expand-tab');
  if (!sidebar) return;

  const setCollapsed = collapsed => {
    sidebar.classList.toggle('is-collapsed', collapsed);
    document.body.classList.toggle('sidebar-collapsed', collapsed);
    panelToggle?.classList.toggle('is-active', !collapsed);
    panelToggle?.setAttribute('aria-expanded', String(!collapsed));
    handleToggle?.setAttribute('aria-expanded', String(!collapsed));
    handleToggle?.setAttribute(
      'aria-label',
      collapsed ? 'Expand places panel' : 'Collapse places panel'
    );
    expandTab?.setAttribute('aria-expanded', String(!collapsed));

    requestAnimationFrame(() => {
      if (!state.ready) return;
      const selected = getActiveWaypoint();
      if (selected) focusMapOn(selected);
      else fitMapToVisiblePlaces();
    });
  };

  const toggleSidebar = () => {
    setCollapsed(!sidebar.classList.contains('is-collapsed'));
  };

  panelToggle?.addEventListener('click', toggleSidebar);
  handleToggle?.addEventListener('click', toggleSidebar);
  expandTab?.addEventListener('click', () => setCollapsed(false));

  /* Initial state synchronization */
  setCollapsed(sidebar.classList.contains('is-collapsed'));

  /* Mobile: expand sheet when user picks a place so details are usable */
  const mq = window.matchMedia('(max-width: 820px)');
  const ensureOpenOnSelect = () => {
    if (!mq.matches) return;
    if (sidebar.classList.contains('is-collapsed')) {
      setCollapsed(false);
    }
  };

  document.getElementById('travel-timeline')?.addEventListener('click', event => {
    if (event.target.closest('.travel-stop')) {
      ensureOpenOnSelect();
    }
  });
}

function init() {
  initCardContentAccessibility();
  bindThemeToggle();
  bindProjectionToggle();
  bindSidebarToggle();
  populateStats();
  renderCountryPills();
  bindFilters();
  renderTimeline();
  scheduleMapInit();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
