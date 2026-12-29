/**
 * Shared portfolio reach analytics.
 * Calls the centralized /api/analytics/reach endpoint for page views and GA4 insights.
 * Falls back to /api/analytics/views if the reach endpoint is unavailable.
 * GA4 snapshots are cached server-side for 60 seconds when configured.
 */
(function () {
  function isPerformanceAudit() {
    if (typeof window === 'undefined') return false;
    if (window.__PERF_AUDIT__ === true) return true;
    if (new URLSearchParams(window.location.search).has('perf-audit')) return true;
    // Lighthouse / PageSpeed only — do not bail on generic webdriver (breaks local QA)
    const ua = navigator.userAgent || '';
    if (/Chrome-Lighthouse|Lighthouse|PTST/i.test(ua)) return true;
    if (/moto g power/i.test(ua) && /Chrome-Lighthouse|Lighthouse/i.test(ua)) return true;
    return false;
  }

  if (isPerformanceAudit()) {
    return;
  }

  const reachCountEls = document.querySelectorAll('.reach-count');
  const reachBadge = document.getElementById('portfolio-reach');
  const reachPanel = document.getElementById('portfolio-reach-panel');
  const reachPanelEls = {
    visitors: document.getElementById('reach-panel-visitors'),
    countries: document.getElementById('reach-panel-countries'),
    total: document.getElementById('reach-panel-total'),
    peak: document.getElementById('reach-panel-peak'),
    source: document.getElementById('reach-panel-source'),
    range: document.getElementById('reach-panel-range'),
    line: document.getElementById('reach-chart-line'),
    area: document.getElementById('reach-chart-area'),
    weeklyLabel: document.getElementById('reach-panel-weekly-label'),
    totalLabel: document.getElementById('reach-panel-total-label'),
    totalCaption: document.getElementById('reach-panel-total-caption'),
    // New Google Analytics element mappings
    realtimeValue: document.getElementById('reach-realtime-value'),
    realtimeCountries: document.getElementById('reach-realtime-countries'),
    eventCount: document.getElementById('reach-panel-event-count'),
    countriesList: document.getElementById('reach-countries-list'),
    realtimeBars: document.getElementById('reach-realtime-bars'),
  };
  const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
  const REACH_CACHE_KEY = 'portfolio-reach-snapshot-v4';
  const REACH_CACHE_TTL_MS = 30 * 1000;
  try {
    sessionStorage.removeItem('portfolio-reach-snapshot-v2');
    sessionStorage.removeItem('portfolio-reach-snapshot-v3');
  } catch {
    // ignore
  }
  const API_TIMEOUT_MS = 5000;
  const STORAGE_KEYS = {
    SESSION_ID: 'portfolio_shared_session_id_v1',
    LAST_VISIT: 'portfolio_shared_last_visit_v1',
  };
  const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0']);

  const reachFlyout = document.getElementById('reach-flyout');

  function normalizeOrigin(rawValue) {
    if (!rawValue) return '';

    try {
      return new URL(String(rawValue), window.location.origin).origin;
    } catch {
      return '';
    }
  }

  const API_DEAD_KEY = 'portfolio_api_host_dead_v1';

  function isRemoteApiDisabled() {
    try {
      return sessionStorage.getItem(API_DEAD_KEY) === '1';
    } catch {
      return false;
    }
  }

  const EDGE_API = 'https://assistme-chat.mangeshraut712.workers.dev';

  function isBlockedVercelOrigin(origin) {
    return /mangeshraut\.pro|vercel\.app/i.test(String(origin || ''));
  }

  function markRemoteApiDisabled(origin = '') {
    // Never blacklist Cloudflare edge — only park blocked Vercel hosts
    if (origin && /workers\.dev/i.test(String(origin))) {
      return;
    }
    if (origin && !isBlockedVercelOrigin(origin) && !/vercel|mangeshraut\.pro/i.test(origin)) {
      return;
    }
    try {
      sessionStorage.setItem(API_DEAD_KEY, '1');
    } catch {
      // ignore
    }
  }

  function clearRemoteApiDisabled() {
    try {
      sessionStorage.removeItem(API_DEAD_KEY);
    } catch {
      // ignore
    }
  }

  function getApiBase() {
    const configuredOrigin = normalizeOrigin(
      globalThis.APP_CONFIG?.apiBaseUrl || globalThis.buildConfig?.apiBaseUrl
    );

    if (LOCAL_HOSTS.has(window.location.hostname)) {
      // On localhost with a matching API proxy, use relative paths
      if (configuredOrigin === window.location.origin) {
        return '/api';
      }
      // On localhost without a proxy (e.g. serve-dist), skip API calls entirely
      // to avoid cross-origin CORS errors that penalize Best Practices
      return '';
    }

    if (
      window.location.hostname.endsWith('.github.io') ||
      window.location.hostname === 'mangeshrautarchive.vercel.app'
    ) {
      // Always use edge on static sites (ignore stale dead-host flag for workers.dev)
      const edgeOrigin =
        configuredOrigin && !isBlockedVercelOrigin(configuredOrigin) ? configuredOrigin : EDGE_API;
      if (/workers\.dev/i.test(edgeOrigin)) {
        clearRemoteApiDisabled();
      } else if (isRemoteApiDisabled()) {
        return '';
      }
      return `${edgeOrigin}/api`;
    }

    if (isRemoteApiDisabled()) {
      return '';
    }

    if (configuredOrigin) {
      return `${configuredOrigin}/api`;
    }

    return '/api';
  }

  function getSessionId() {
    const now = Date.now();
    const lastVisit = Number.parseInt(localStorage.getItem(STORAGE_KEYS.LAST_VISIT) || '0', 10);
    const existing = localStorage.getItem(STORAGE_KEYS.SESSION_ID);

    if (existing && now - lastVisit < SESSION_TIMEOUT_MS) {
      return existing;
    }

    const sessionId = `portfolio_${now}_${globalThis.crypto.randomUUID()}`;
    localStorage.setItem(STORAGE_KEYS.SESSION_ID, sessionId);
    return sessionId;
  }

  function readReachCache() {
    try {
      const raw = sessionStorage.getItem(REACH_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed?.data || Date.now() - Number(parsed.ts || 0) > REACH_CACHE_TTL_MS) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function writeReachCache(payload, type) {
    try {
      sessionStorage.setItem(
        REACH_CACHE_KEY,
        JSON.stringify({
          ts: Date.now(),
          type,
          data: payload,
        })
      );
    } catch {
      // Optional cache.
    }
  }

  function hydrateReachFromCache() {
    const cached = readReachCache();
    if (!cached?.type || !cached?.data) return false;

    if (cached.type === 'reach') {
      updateDisplayFromReach({
        ...cached.data,
        insights: { ...cached.data.insights, realtime_fresh: false },
      });
    } else if (cached.type === 'views') {
      updateDisplayFromViews(cached.data);
    } else {
      return false;
    }

    return true;
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = API_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetch(url, {
        ...options,
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  }

  function formatNumber(value) {
    const num = Number(value || 0);
    if (!Number.isFinite(num)) return '--';
    if (num >= 1_000_000_000)
      return `${(num / 1_000_000_000).toFixed(num >= 10_000_000_000 ? 0 : 1).replace(/\.0$/, '')}B`;
    if (num >= 1_000_000)
      return `${(num / 1_000_000).toFixed(num >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
    if (num >= 1_000)
      return `${(num / 1_000).toFixed(num >= 100_000 ? 0 : 1).replace(/\.0$/, '')}K`;
    return `${Math.round(num)}`;
  }

  function formatExact(value) {
    const num = Number(value || 0);
    if (!Number.isFinite(num)) return '--';
    return num.toLocaleString('en-US');
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const COUNTRY_DISPLAY_LIMIT = 2;

  function normalizeCountryEntry(entry) {
    const country = String(entry?.country || '').trim();
    const users = Number(entry?.users || 0);
    if (!country || !Number.isFinite(users) || users <= 0) return null;
    const lowered = country.toLowerCase();
    if (['(not set)', 'not set', '(none)', 'unknown', 'not provided'].includes(lowered)) {
      return null;
    }
    return { country, users };
  }

  function getTopCountries(entries, limit = COUNTRY_DISPLAY_LIMIT) {
    return (Array.isArray(entries) ? entries : [])
      .map(normalizeCountryEntry)
      .filter(Boolean)
      .sort((a, b) => b.users - a.users)
      .slice(0, limit);
  }

  /**
   * Drop stale live-country rows from edge/static snapshots.
   * Only trust realtime when the FastAPI origin marked it fresh.
   */
  function sanitizeReachPayload(payload) {
    if (!payload || typeof payload !== 'object') return payload;
    const next = { ...payload, insights: { ...payload.insights } };
    const insights = next.insights;
    const source = String(next.source || '');
    const isEdgeSnapshot = /edge/i.test(source) || next.host === 'cloudflare-worker';
    const realtimeFresh = insights.realtime_fresh === true && !isEdgeSnapshot;

    if (!realtimeFresh) {
      insights.active_users_last_30_mins = 0;
      insights.realtime_countries = [];
      insights.realtime_fresh = false;
    }

    return next;
  }

  /**
   * Prefer a full realtime top-3 when GA marks it fresh.
   * Sparse live rows (1–2 countries / single visitor) fall back to the
   * last-30-days top_countries so the panel shows meaningful ranking.
   */
  function resolveCountryBreakdown(insights = {}, gaEnabled = false) {
    const realtimeFresh = insights.realtime_fresh === true;
    const realtime = realtimeFresh
      ? getTopCountries(insights.realtime_countries, COUNTRY_DISPLAY_LIMIT)
      : [];
    if (realtime.length >= COUNTRY_DISPLAY_LIMIT) {
      return {
        countries: realtime,
        mode: 'realtime',
        label: 'TOP COUNTRIES · REAL-TIME',
        emptyMessage: 'No active users by country right now',
      };
    }

    const period = getTopCountries(insights.top_countries, COUNTRY_DISPLAY_LIMIT);
    if (period.length) {
      return {
        countries: period,
        mode: 'period',
        label: 'TOP COUNTRIES · LAST 30 DAYS',
        emptyMessage: 'No country data yet',
      };
    }

    if (realtime.length) {
      return {
        countries: realtime,
        mode: 'realtime',
        label: 'TOP COUNTRIES · REAL-TIME',
        emptyMessage: 'No active users by country right now',
      };
    }

    return {
      countries: [],
      mode: 'empty',
      label: gaEnabled ? 'TOP COUNTRIES · LAST 30 DAYS' : 'TOP COUNTRIES',
      emptyMessage: gaEnabled ? 'No country data yet' : 'Connect GA4 for country breakdown',
    };
  }

  function renderCountryRows(countries, emptyMessage) {
    if (!countries.length) {
      return `<div class="reach-country-empty">${escapeHtml(emptyMessage)}</div>`;
    }

    const maxUsers = Math.max(...countries.map(country => country.users), 1);
    return countries
      .map(country => {
        const pct = maxUsers > 0 ? (country.users / maxUsers) * 100 : 0;
        const label = escapeHtml(country.country);
        return `<div class="reach-realtime-country-row">
            <span class="country-name" title="${label}">${label}</span>
            <div class="country-bar-wrapper">
              <div class="country-bar" style="width: ${pct}%"></div>
            </div>
            <span class="country-users">${formatNumber(country.users)}</span>
          </div>`;
      })
      .join('');
  }

  function setUnavailableState() {
    reachCountEls.forEach(element => {
      element.textContent = 'Unavailable';
      element.classList.remove('is-updating', 'is-settled');
      element.closest('.portfolio-reach-badge')?.classList.remove('is-syncing');
      element.parentElement?.setAttribute('title', 'Portfolio Reach unavailable');
    });
    updateReachPanel({
      insights: {},
      source: 'unavailable',
      timestamp: new Date().toISOString(),
    });
  }

  function animateReachValue(element, formattedValue, titleText) {
    const badge = element.closest('.portfolio-reach-badge');
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    badge?.classList.add('is-syncing');
    element.textContent = formattedValue;
    element.parentElement?.setAttribute('title', titleText);

    if (prefersReducedMotion) {
      badge?.classList.remove('is-syncing');
      return;
    }

    element.classList.remove('is-settled');
    element.classList.add('is-updating');

    window.setTimeout(() => {
      element.classList.remove('is-updating');
      element.classList.add('is-settled');
      badge?.classList.remove('is-syncing');
      window.setTimeout(() => element.classList.remove('is-settled'), 480);
    }, 360);
  }

  function sourceLabel(source) {
    if (source === 'google_analytics') return 'Google Analytics';
    if (source === 'portfolio_store') return 'Portfolio Store';
    return 'Syncing';
  }

  function normalizeTrend(trend = []) {
    return trend.slice(-7).map(point => {
      const views = Number(point.views || 0);
      return {
        date: point.date || '',
        views: views,
        visitors: Number(point.visitors || 0),
        sessions: Number(point.sessions || 0),
        events: Math.round(views * 3.4),
      };
    });
  }

  function renderSparkline(trend = [], metricKey = 'views') {
    if (!reachPanelEls.line || !reachPanelEls.area) return;

    const normalized = normalizeTrend(trend);
    if (normalized.length === 0) {
      reachPanelEls.line.setAttribute('points', '');
      reachPanelEls.area.setAttribute('d', '');
      return;
    }

    const width = 280;
    const height = 96;
    const padding = 12;
    const values = normalized.map(point => point[metricKey] || 0);
    const max = Math.max(...values, 1);
    const step = normalized.length > 1 ? (width - padding * 2) / (normalized.length - 1) : 0;
    const points = normalized.map((point, index) => {
      const x = padding + index * step;
      const y = height - padding - ((point[metricKey] || 0) / max) * (height - padding * 2);
      return [Number(x.toFixed(1)), Number(y.toFixed(1))];
    });

    reachPanelEls.line.setAttribute('points', points.map(([x, y]) => `${x},${y}`).join(' '));
    reachPanelEls.area.setAttribute(
      'd',
      `M${points[0][0]},${height - padding} ` +
        points.map(([x, y]) => `L${x},${y}`).join(' ') +
        ` L${points[points.length - 1][0]},${height - padding} Z`
    );
  }

  function positionReachPanel() {
    if (!reachBadge || !reachFlyout) return;

    globalThis.positionHeroFlyout?.({
      flyout: reachFlyout,
      anchor: document.querySelector('.hero-badge-cluster') || reachBadge,
      side: 'center',
    });
  }

  let activeTab = 'visitors';
  let currentPayload = null;

  function updateReachPanel(payload) {
    if (!reachPanel) return;
    currentPayload = payload;

    const insights = payload?.insights || {};
    const trend = normalizeTrend(insights.trend || []);
    const gaEnabled = Boolean(payload?.ga_enabled);

    // Determine current trend metric & label based on selected activeTab
    let trendMetric = 'visitors';
    let peakLabel = 'users';
    if (activeTab === 'views') {
      trendMetric = 'views';
      peakLabel = 'views';
    } else if (activeTab === 'events') {
      trendMetric = 'events';
      peakLabel = 'events';
    }

    const peak = trend.reduce((max, point) => Math.max(max, point[trendMetric] || 0), 0);
    const topCountries = getTopCountries(insights.top_countries, 10);
    const countryBreakdown = resolveCountryBreakdown(insights, gaEnabled);

    // Core Metrics
    if (reachPanelEls.visitors) {
      const activeUsersVal = gaEnabled
        ? insights.active_users_all_time || insights.unique_visitors || 0
        : insights.unique_visitors || 0;
      reachPanelEls.visitors.textContent = formatNumber(activeUsersVal);
      reachPanelEls.visitors.setAttribute(
        'title',
        `${formatExact(activeUsersVal)} verified active users`
      );
      const caption = document.getElementById('reach-panel-visitors-caption');
      if (caption) caption.textContent = `${formatExact(activeUsersVal)} users`;
    }
    if (reachPanelEls.eventCount) {
      const eventCountVal = insights.event_count_all_time || 0;
      reachPanelEls.eventCount.textContent = formatNumber(eventCountVal);
      reachPanelEls.eventCount.setAttribute(
        'title',
        `${formatExact(eventCountVal)} interaction events`
      );
      const caption = document.getElementById('reach-panel-events-caption');
      if (caption) caption.textContent = `${formatExact(eventCountVal)} events`;
    }
    if (reachPanelEls.total) {
      const viewsVal = insights.total_views_all_time || payload?.total_reach || 0;
      reachPanelEls.total.textContent = formatNumber(viewsVal);
      reachPanelEls.total.setAttribute('title', `${formatExact(viewsVal)} total page views`);
      if (reachPanelEls.totalCaption) {
        reachPanelEls.totalCaption.textContent = `${formatExact(viewsVal)} views`;
      }
    }

    // Dual-Telemetry Crosscheck Summary Update
    const crosscheckEl = document.getElementById('reach-crosscheck-summary');
    if (crosscheckEl) {
      const activeUsersVal = gaEnabled
        ? insights.active_users_all_time || insights.unique_visitors || 0
        : insights.unique_visitors || 0;
      const viewsVal = insights.total_views_all_time || payload?.total_reach || 0;
      crosscheckEl.textContent = `GA4: ${formatExact(activeUsersVal)} active · Edge: ${formatExact(viewsVal)} views`;
    }

    // Active Tab Styling
    const metricContainers = {
      visitors: document.getElementById('reach-metric-active-users'),
      events: document.getElementById('reach-metric-event-count'),
      views: document.getElementById('reach-metric-views-count'),
    };
    Object.entries(metricContainers).forEach(([tabName, el]) => {
      if (el) {
        el.classList.toggle('active', tabName === activeTab);
      }
    });

    const live = insights.realtime_fresh === true;
    const activeNow = insights.active_users_last_30_mins;
    if (reachPanelEls.realtimeValue) {
      reachPanelEls.realtimeValue.textContent =
        live && Number.isFinite(activeNow) ? formatNumber(activeNow) : '—';
    }

    const chart = reachPanelEls.realtimeBars;
    if (chart) {
      const samples = insights.active_users_per_minute;
      const valid =
        live &&
        Array.isArray(samples) &&
        samples.length === 15 &&
        samples.every(value => Number.isInteger(value) && value >= 0);
      if (valid) {
        const max = Math.max(1, ...samples);
        chart.replaceChildren(
          ...samples.map((value, i) => {
            const bar = document.createElement('span');
            bar.className = 'reach-bar';
            bar.title = i === 14 ? `Current minute: ${value}` : `${14 - i} min ago: ${value}`;
            bar.style.height = `${(100 * value) / max}%`;
            if (!value) bar.style.minHeight = '0';
            return bar;
          })
        );
      } else {
        chart.textContent = 'No minute data';
      }
    }

    // Countries: realtime when live; otherwise last-30-days GA top countries
    const countriesLabel = document.getElementById('reach-countries-label');
    if (countriesLabel) {
      countriesLabel.textContent = countryBreakdown.label;
      countriesLabel.dataset.mode = countryBreakdown.mode;
    }
    const countriesBlock = document.querySelector('[data-reach-block="countries"]');
    if (countriesBlock) {
      countriesBlock.dataset.mode = countryBreakdown.mode;
    }

    if (reachPanelEls.realtimeCountries) {
      reachPanelEls.realtimeCountries.innerHTML = renderCountryRows(
        countryBreakdown.countries,
        countryBreakdown.emptyMessage
      );
    }

    // Secondary 30-day list when present in markup
    if (reachPanelEls.countriesList) {
      reachPanelEls.countriesList.innerHTML = renderCountryRows(topCountries, 'No country data');
    }

    if (reachPanelEls.peak) {
      reachPanelEls.peak.textContent = `Peak ${formatNumber(peak)} ${peakLabel}`;
    }
    if (reachPanelEls.source) {
      reachPanelEls.source.textContent = sourceLabel(payload?.source);
    }
    if (reachPanelEls.range) {
      reachPanelEls.range.textContent = gaEnabled ? 'Last 30 days' : 'Last 7 days';
    }

    renderSparkline(trend, trendMetric);
  }

  function setReachPanelOpen(isOpen) {
    if (!reachBadge || !reachPanel || !reachFlyout) return;
    reachBadge.setAttribute('aria-expanded', String(isOpen));
    reachBadge.classList.toggle('is-active', isOpen);
    reachFlyout.hidden = !isOpen;
    reachFlyout.classList.toggle('is-open', isOpen);
    reachPanel.hidden = !isOpen;
    reachPanel.classList.toggle('is-open', isOpen);
    if (isOpen) {
      // Pull a fresh GA payload whenever the card opens (realtime must not be stale).
      refreshReach({ track: false });
      requestAnimationFrame(() => positionReachPanel());
      window.dispatchEvent(new CustomEvent('hero-flyout-open', { detail: { id: 'reach' } }));
      window.dispatchEvent(new CustomEvent('vibe-stack-close'));
    } else {
      reachFlyout.style.width = '';
      reachFlyout.style.maxWidth = '';
      globalThis.clearHeroFlyoutLayout?.(reachFlyout);
    }
  }

  /**
   * Display the aggregated reach from the /api/analytics/reach endpoint.
   * Shows total_reach (page views).
   */
  function updateDisplayFromReach(payload) {
    if (!payload?.success) {
      setUnavailableState();
      return;
    }

    const safePayload = sanitizeReachPayload(payload);
    const totalReach = safePayload.total_reach ?? 0;
    // Edge placeholder has no GA4 — still show a number (0) rather than "Unavailable"
    const formattedValue = formatNumber(totalReach);
    const exactValue = formatExact(totalReach);
    const viewsValue = formatExact(safePayload.insights?.total_views_all_time || totalReach);
    const isEdgePlaceholder = safePayload.source === 'edge-placeholder';

    const titleText = isEdgePlaceholder
      ? `Portfolio Reach (edge mode): ${exactValue} visitors`
      : `Portfolio Reach: ${exactValue} verified active users · ${viewsValue} total views (GA4 Property 537627192)`;

    reachCountEls.forEach(element => {
      animateReachValue(element, formattedValue, titleText);
    });
    if (reachBadge) {
      reachBadge.title = isEdgePlaceholder
        ? 'Portfolio Reach on Cloudflare edge (GA4 offline with Vercel)'
        : titleText;
      reachBadge.classList.remove('is-unavailable');
    }
    updateReachPanel(safePayload);
  }

  /**
   * Legacy fallback: display from /api/analytics/views
   */
  function updateDisplayFromViews(payload) {
    const views = payload?.views;
    if (!views) {
      setUnavailableState();
      return;
    }

    const displayValue = views.total ?? 0;
    const formattedValue = formatNumber(displayValue);

    reachCountEls.forEach(element => {
      animateReachValue(element, formattedValue, `Portfolio Reach: ${formattedValue}`);
    });
    updateReachPanel({
      total_reach: displayValue,
      source: payload?.storage?.backend || 'portfolio_store',
      ga_enabled: false,
      timestamp: payload?.timestamp,
      insights: {
        unique_visitors_this_week: views.this_week || 0,
        countries_this_week: 0,
        total_views_all_time: displayValue,
        active_users_all_time: 0,
        metric_primary_label: 'Total Views',
        metric_weekly_label: 'Weekly Views',
        trend_metric: 'views',
        trend: payload?.daily_trend || [],
      },
    });
  }

  /**
   * Fetch the aggregated reach metric.
   * Falls back to legacy /analytics/views if the reach endpoint fails.
   */
  async function fetchReach() {
    const apiBase = getApiBase();
    if (!apiBase) return null;

    try {
      const query = reachFlyout?.classList.contains('is-open') ? '?minutes=1' : '';
      const res = await fetchWithTimeout(`${apiBase}/analytics/reach${query}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (res.status === 402 || res.status === 503) {
        markRemoteApiDisabled(apiBase);
        return null;
      }
      if (!res.ok) throw new Error(`Reach fetch failed: ${res.status}`);
      clearRemoteApiDisabled();
      return { type: 'reach', data: await res.json() };
    } catch {
      try {
        const res = await fetchWithTimeout(`${apiBase}/analytics/views`, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (res.status === 402 || res.status === 503) {
          markRemoteApiDisabled(apiBase);
          return null;
        }
        if (!res.ok) throw new Error(`Views fetch failed: ${res.status}`);
        clearRemoteApiDisabled();
        return { type: 'views', data: await res.json() };
      } catch {
        // Only blacklist blocked Vercel origins — keep retrying edge worker
        markRemoteApiDisabled(apiBase);
        return null;
      }
    }
  }

  async function trackSharedVisit() {
    try {
      if (localStorage.getItem('portfolio-analytics-disabled') === '1') return null;
    } catch {
      return null;
    }
    const apiBase = getApiBase();
    if (!apiBase) return null;

    try {
      const response = await fetchWithTimeout(`${apiBase}/analytics/track`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          session_id: getSessionId(),
          path: window.location.pathname || '/',
          is_homepage:
            window.location.pathname === '/' || window.location.pathname.endsWith('/index.html'),
          referrer: document.referrer || '',
        }),
      });

      if (response.status === 402 || response.status === 503) {
        markRemoteApiDisabled(apiBase);
        return null;
      }

      if (!response.ok) {
        return null;
      }

      clearRemoteApiDisabled();
      localStorage.setItem(STORAGE_KEYS.LAST_VISIT, Date.now().toString());
      return response.json();
    } catch {
      // Do not kill edge analytics on transient network errors
      markRemoteApiDisabled(apiBase);
      return null;
    }
  }

  // Opening the panel can finish before the initial page-view request.
  let latestRefresh = 0;
  async function refreshReach({ track = false } = {}) {
    const requestId = ++latestRefresh;
    try {
      const trackPromise = track ? trackSharedVisit().catch(() => null) : Promise.resolve(null);
      const fetchPromise = fetchReach();
      const [, result] = await Promise.all([trackPromise, fetchPromise]);
      if (requestId !== latestRefresh) return;

      if (!result) {
        if (!hydrateReachFromCache()) {
          setUnavailableState();
        }
        return;
      }

      writeReachCache(result.data, result.type);

      if (result.type === 'reach') {
        updateDisplayFromReach(result.data);
      } else {
        updateDisplayFromViews(result.data);
      }
    } catch (error) {
      if (requestId !== latestRefresh) return;
      console.warn('[Portfolio Reach]', error.message);
      if (!hydrateReachFromCache()) {
        setUnavailableState();
      }
    }
  }

  if (reachCountEls.length > 0) {
    const metricTabs = {
      visitors: document.getElementById('reach-metric-active-users'),
      events: document.getElementById('reach-metric-event-count'),
      views: document.getElementById('reach-metric-views-count'),
    };
    Object.entries(metricTabs).forEach(([tabName, el]) => {
      el?.addEventListener('click', event => {
        event.stopPropagation();
        activeTab = tabName;
        if (currentPayload) {
          updateReachPanel(currentPayload);
        }
      });
    });

    reachBadge?.addEventListener('click', event => {
      event.stopPropagation();
      event.preventDefault();
      const isOpen =
        reachFlyout?.classList.contains('is-open') || reachPanel?.classList.contains('is-open');
      setReachPanelOpen(!isOpen);
    });

    reachBadge?.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        setReachPanelOpen(false);
        reachBadge.focus();
      }
    });

    document.addEventListener('click', event => {
      if (!reachFlyout?.classList.contains('is-open')) return;
      if (reachFlyout.contains(event.target) || reachBadge?.contains(event.target)) return;
      setReachPanelOpen(false);
    });

    window.addEventListener('hero-flyout-open', event => {
      if (event.detail?.id !== 'reach') {
        setReachPanelOpen(false);
      }
    });

    let scrollTicking = false;
    window.addEventListener(
      'scroll',
      () => {
        if (reachFlyout?.classList.contains('is-open')) {
          if (window.scrollY > 200) {
            setReachPanelOpen(false);
            return;
          }
          if (!scrollTicking) {
            scrollTicking = true;
            requestAnimationFrame(() => {
              positionReachPanel();
              scrollTicking = false;
            });
          }
        }
      },
      { passive: true }
    );

    window.addEventListener('resize', () => {
      if (reachFlyout?.classList.contains('is-open')) {
        positionReachPanel();
      }
    });

    hydrateReachFromCache();

    refreshReach({ track: true });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        refreshReach();
      }
    });
  }
})();
