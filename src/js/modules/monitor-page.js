import { isStaticMirrorHost } from '../utils/api-host.js';
/**
 * Monitor Page Module
 * System monitoring telemetry, health cards, API diagnostics, and live dashboards
 */

import {
  renderPublicStatus,
  expirePublicStatus,
  refreshPersistentHistory,
} from './monitor-status.js';

import * as MonitorMetrics from '../utils/monitor-metrics.js';
import { initOverlayMenu } from './overlay.js';

const EDGE_API_ORIGIN = 'https://assistme-chat.mangeshraut712.workers.dev';
const REMOTE_API_FALLBACK_ORIGIN = EDGE_API_ORIGIN;
const REMOTE_API_SECONDARY_ORIGIN = EDGE_API_ORIGIN;
const MONITOR_API_PROBE_PATH = '/api/monitor/status';
const MONITOR_API_TIMEOUT_MS = 8000;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0']);
let monitorConfig = null;
let apiOrigin = '';
let apiOriginReady = null;
let monitorApiAvailable = false;
let monitorApiIssue = '';
let lastRefreshIso = null;
let currentActiveFilterTab = '';
let cachedEventsList = [];
let lastMonitorSnapshot = null;
let monitorMetricsModule = MonitorMetrics;

function normalizeOrigin(rawValue, fallback = '') {
  if (!rawValue) return fallback;

  try {
    const parsed = new URL(String(rawValue).trim(), window.location.origin);
    return parsed.origin;
  } catch {
    return fallback;
  }
}

async function loadPublicConfig() {
  if (globalThis.APP_CONFIG?.apiBaseUrl || globalThis.buildConfig?.apiBaseUrl) {
    return Object.assign({}, globalThis.buildConfig || {}, globalThis.APP_CONFIG || {});
  }

  try {
    const response = await fetch(new URL('./build-config.json', window.location.href), {
      cache: 'no-store',
      signal: AbortSignal.timeout(MONITOR_API_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

function uniqueOrigins(origins) {
  const seen = new Set();
  return origins.filter(origin => {
    const key = origin || 'same-origin';
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function getApiOriginCandidates(config) {
  const hostname = window.location.hostname || '';
  let configuredOrigin = normalizeOrigin(config?.apiBaseUrl, '');
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && configuredOrigin) {
    try {
      const u = new URL(configuredOrigin);
      if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
        configuredOrigin = window.location.origin;
      }
    } catch {
      // Ignore malformed URL
    }
  }
  const remoteConfiguredOrigin =
    configuredOrigin && configuredOrigin !== window.location.origin ? configuredOrigin : '';
  const fallbackOrigin =
    REMOTE_API_FALLBACK_ORIGIN !== window.location.origin ? REMOTE_API_FALLBACK_ORIGIN : '';
  const secondaryOrigin =
    REMOTE_API_SECONDARY_ORIGIN !== window.location.origin ? REMOTE_API_SECONDARY_ORIGIN : '';

  if (LOCAL_HOSTS.has(hostname)) {
    return uniqueOrigins(['', remoteConfiguredOrigin, fallbackOrigin, secondaryOrigin]);
  }

  if (isStaticMirrorHost(hostname)) {
    return uniqueOrigins([remoteConfiguredOrigin || fallbackOrigin || secondaryOrigin]);
  }

  return [''];
}

function buildApiUrlForOrigin(origin, path) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return origin ? `${origin}${normalizedPath}` : normalizedPath;
}

async function fetchJsonFromOrigin(origin, path) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MONITOR_API_TIMEOUT_MS);
  try {
    const response = await fetch(buildApiUrlForOrigin(origin, path), {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('Expected JSON response');
    }
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function selectApiOrigin(config) {
  const candidates = getApiOriginCandidates(config);
  let lastError = null;

  for (const candidate of candidates) {
    try {
      const data = await fetchJsonFromOrigin(candidate, MONITOR_API_PROBE_PATH);
      return { origin: candidate, probe: data, issue: '' };
    } catch (error) {
      lastError = error;
    }
  }

  return {
    origin: candidates[0] || '',
    probe: null,
    issue: lastError?.message || 'API probe failed',
  };
}

async function ensureApiOrigin(options = {}) {
  if (options.force) {
    apiOriginReady = null;
  }

  if (!apiOriginReady) {
    const discovery = selectApiOrigin(monitorConfig).then(result => {
      // A newer retry owns the origin and availability for all waiting panels.
      if (discovery !== apiOriginReady) return apiOriginReady;
      monitorApiAvailable = !result.issue;
      monitorApiIssue = result.issue;
      apiOrigin = result.origin;
      return result;
    });
    apiOriginReady = discovery;
  }

  return apiOriginReady;
}

function buildApiUrl(path) {
  return buildApiUrlForOrigin(apiOrigin, path);
}

function toAbsoluteApiLink(path) {
  if (!path) return '#';
  return buildApiUrl(path.startsWith('/api/') ? path : `/api/${path.replace(/^\/+/, '')}`);
}

async function fetchMonitorJson(path, label) {
  try {
    await ensureApiOrigin();
    if (!monitorApiAvailable) return null;
    const response = await fetch(buildApiUrl(path), {
      cache: 'no-store',
      signal: AbortSignal.timeout(MONITOR_API_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    return await response.json();
  } catch (error) {
    if (monitorApiAvailable) {
      console.warn(`${label} unavailable:`, error.message || error);
    }
    return null;
  }
}

async function fetchHealth() {
  const data = await fetchMonitorJson('/api/monitor/health', 'Health check');
  if (!monitorApiAvailable && !data) return null;
  // An unavailable monitor returns a degraded response with no individual checks.
  if (
    !Array.isArray(data?.checks) ||
    !data.checks.length ||
    !data.checks.every(
      check =>
        typeof check?.name === 'string' &&
        check.name.trim() &&
        typeof check.status === 'string' &&
        check.status.trim()
    )
  ) {
    const status = ['critical', 'unhealthy'].includes(data?.status) ? data.status : 'degraded';
    return { status, checks: [] };
  }
  return data;
}

async function fetchMetrics() {
  return fetchMonitorJson('/api/monitor/metrics', 'Metrics');
}

async function fetchExternalServices() {
  return fetchMonitorJson('/api/monitor/external-services', 'External services');
}

async function fetchIntegrationsStatus() {
  return fetchMonitorJson('/api/integrations/status', 'Integration status');
}

async function fetchPortfolioCatalog() {
  const data = await fetchMonitorJson('/api/monitor/portfolio-catalog', 'Portfolio catalog');
  if (data?.items) return data;
  // Fallback from platform-health payload if dedicated route fails
  const platform = await fetchMonitorJson(
    '/api/monitor/platform-health',
    'Platform health (catalog fallback)'
  );
  return platform?.portfolio_catalog || null;
}

function statusBadgeClass(status) {
  const s = String(status || 'unknown').toLowerCase();
  if (s === 'healthy' || s === 'ok' || s === 'live') return 'healthy';
  if (s === 'degraded' || s === 'empty') return 'degraded';
  if (s === 'unhealthy' || s === 'critical' || s === 'error') return 'unhealthy';
  return 'unknown';
}

function renderPortfolioCatalog(catalog) {
  const grid = document.getElementById('portfolio-surfaces-grid');
  const badge = document.getElementById('portfolio-catalog-badge');
  if (!grid) return;

  if (!catalog || !Array.isArray(catalog.items) || catalog.items.length === 0) {
    grid.innerHTML = `
            <div class="empty-state compact">
              <i class="fas fa-plug" aria-hidden="true"></i>
              <h3>Portfolio probes unavailable</h3>
              <p>Open this page from production API origin or refresh once the backend is reachable.</p>
            </div>`;
    if (badge) {
      badge.className = 'status-badge unknown';
      badge.innerHTML = '<span class="status-dot"></span> Offline';
    }
    return;
  }

  const summary = catalog.summary || {};
  if (badge) {
    const tone =
      (summary.unhealthy || 0) > 0
        ? 'unhealthy'
        : (summary.degraded || 0) > 0
          ? 'degraded'
          : 'healthy';
    badge.className = `status-badge ${tone}`;
    badge.innerHTML = `<span class="status-dot"></span> ${summary.healthy || 0}/${summary.total || catalog.items.length} healthy`;
  }

  const pages = catalog.pages || catalog.items.filter(i => i.group === 'pages');
  const apis = catalog.apis || catalog.items.filter(i => i.group === 'api');
  const blocks = [
    { title: 'Public pages', items: pages },
    { title: 'Primary APIs', items: apis },
  ];

  grid.innerHTML = blocks
    .map(block => {
      if (!block.items?.length) return '';
      return block.items
        .map(item => {
          const tone = statusBadgeClass(item.status);
          const href = item.url || item.path || '#';
          const latency =
            item.latency_ms != null ? `${escapeHtml(String(item.latency_ms))}ms` : '—';
          return `
              <article class="portfolio-surface-card" data-status="${escapeHtml(tone)}">
                <div class="portfolio-surface-card__top">
                  <h3 class="portfolio-surface-card__title">${escapeHtml(item.label || item.id)}</h3>
                  <span class="status-badge ${tone}"><span class="status-dot"></span>${escapeHtml(item.status || 'unknown')}</span>
                </div>
                <p class="portfolio-surface-card__path">${escapeHtml(item.path || '')}</p>
                <p class="doc-card-description">${escapeHtml(item.detail || '')}</p>
                <div class="portfolio-surface-card__meta">
                  <span class="meta-stat-label">Latency ${latency}</span>
                  <a class="surface-link" href="${escapeHtml(href)}" target="_blank" rel="noopener">Open</a>
                </div>
              </article>`;
        })
        .join('');
    })
    .join('');
}

async function refreshPortfolioCatalog() {
  setButtonLoading('#btn-refresh-portfolio-catalog', true, 'Probing...');
  showToast('Probing portfolio pages and APIs…', 'info');
  const catalog = await fetchPortfolioCatalog();
  renderPortfolioCatalog(catalog);
  if (catalog) {
    mergeMonitorSnapshot({ portfolioCatalog: catalog });
  }
  showToast(
    catalog ? 'Portfolio catalog updated' : 'Portfolio catalog unavailable',
    catalog ? 'success' : 'error'
  );
  setButtonLoading('#btn-refresh-portfolio-catalog', false);
}

async function fetchPlatformHealth() {
  const data = await fetchMonitorJson('/api/monitor/platform-health', 'Platform health');
  if (data && Array.isArray(data.checks)) return data;

  return {
    environment: 'static fallback',
    mode: 'offline_fallback',
    summary: {
      healthy: 0,
      degraded: monitorApiAvailable ? 1 : 0,
      unhealthy: monitorApiAvailable ? 0 : 1,
    },
    checks: [
      {
        id: 'health',
        label: 'Health API',
        path: '/api/health',
        status: monitorApiAvailable ? 'healthy' : 'unhealthy',
        detail: monitorApiAvailable
          ? 'Backend health endpoint is reachable.'
          : 'Backend API is not reachable from this static origin.',
      },
      {
        id: 'analytics',
        label: 'Portfolio Reach',
        path: '/api/analytics/reach',
        status: monitorApiAvailable ? 'healthy' : 'degraded',
        detail: monitorApiAvailable
          ? 'Reach metrics are available from the API.'
          : 'Reach metrics soft-fail when the API host is unreachable.',
      },
      {
        id: 'travel',
        label: 'Travel atlas',
        path: '/travel',
        status: 'healthy',
        detail: 'Static travel experience is bundled and available.',
      },
      {
        id: 'monitor',
        label: 'System monitor',
        path: '/monitor',
        status: 'healthy',
        detail: 'Monitor UI loaded and rendered its static fallback matrix.',
      },
    ],
  };
}

async function fetchStatus() {
  return fetchMonitorJson('/api/monitor/status', 'Status');
}

async function fetchHostingSurfaces() {
  return fetchMonitorJson('/api/monitor/hosting-surfaces', 'Hosting surfaces');
}

async function fetchMonitorDocs() {
  const result = await fetchMonitorJson('/api/monitor/docs', 'Monitor docs');
  return result || FALLBACK_MONITOR_DOCS;
}

async function fetchEvents() {
  try {
    await ensureApiOrigin();
    if (!monitorApiAvailable) return [];
    const response = await fetch(buildApiUrl('/api/monitor/events?limit=250'), {
      cache: 'no-store',
      signal: AbortSignal.timeout(MONITOR_API_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return [];
    const data = await response.json();
    cachedEventsList = data.events || [];
    return cachedEventsList;
  } catch (error) {
    if (monitorApiAvailable) {
      console.warn('Events unavailable:', error.message || error);
    }
    return [];
  }
}

async function resolveEvent(eventId) {
  try {
    await ensureApiOrigin();
    if (!monitorApiAvailable) throw new Error(monitorApiIssue || 'Monitor API unavailable');
    if (String(apiOrigin || '').includes('workers.dev')) {
      showToast('Event resolve is FastAPI-only — edge monitor is read-only.', 'warning');
      return false;
    }
    const response = await fetch(buildApiUrl(`/api/monitor/events/${eventId}/resolve`), {
      method: 'POST',
      headers: ownerAdminHeaders(),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    showToast('Event resolved successfully', 'success');
    refreshData({ silent: true });
    return true;
  } catch (error) {
    console.error('Failed to resolve event:', error);
    showToast('Failed to resolve event', 'error');
    return false;
  }
}

// UI rendering
function formatDuration(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function formatTimeAgo(isoString) {
  const date = new Date(isoString);
  const now = new Date();
  const diff = Math.floor((now - date) / 1000);

  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function ensureMonitorMetricsModule() {
  if (monitorMetricsModule) return monitorMetricsModule;
  monitorMetricsModule = MonitorMetrics;
  globalThis.MonitorMetrics = monitorMetricsModule;
  return monitorMetricsModule;
}

function bindMonitorDocsInteractions() {
  const container = document.getElementById('monitor-docs-grid');
  if (!container || container.dataset.copyBound === 'true') return;
  container.dataset.copyBound = 'true';
  container.addEventListener('click', event => {
    const button = event.target.closest('.doc-copy-btn');
    if (!button) return;
    const path = button.dataset.path || '';
    if (!path) return;
    navigator.clipboard
      .writeText(path)
      .then(() => showToast('Copied endpoint path!', 'success'))
      .catch(() => showToast('Unable to copy path', 'error'));
  });
}

function formatLocalTime(isoString) {
  if (!isoString) return '--';
  const date = new Date(isoString);
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

function formatConfigLabel(key) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
}

function formatNumber(value) {
  return Number.isFinite(Number(value)) ? Number(value).toLocaleString() : '0';
}

function normalizeHealthStatus(status) {
  const value = String(status || 'unknown').toLowerCase();
  if (['healthy', 'ok', 'online', 'connected', 'configured', 'operational'].includes(value)) {
    return 'healthy';
  }
  if (['degraded', 'warning', 'partial', 'pending'].includes(value)) {
    return 'degraded';
  }
  if (['unhealthy', 'critical', 'down', 'offline', 'failed', 'error'].includes(value)) {
    return 'unhealthy';
  }
  return 'unknown';
}

function summarizeStatuses(items = []) {
  return items.reduce(
    (acc, item) => {
      const status = normalizeHealthStatus(item?.status);
      acc[status] += 1;
      acc.total += 1;
      return acc;
    },
    { healthy: 0, degraded: 0, unhealthy: 0, unknown: 0, total: 0 }
  );
}

function percentOf(value, total) {
  if (!total) return 0;
  return Math.max(0, Math.min(100, (Number(value || 0) / total) * 100));
}

function getLatestTrendValue(trend = []) {
  const latest = Array.isArray(trend) ? trend.slice(-1)[0] : null;
  const value = Number(latest?.value);
  return Number.isFinite(value) ? value : null;
}

function getAverageEndpointLatency(metricsData) {
  if (metricsData?.synthetic === true) return null;
  const endpoints = metricsData?.endpoints || [];
  if (!endpoints.length) return null;
  const total = endpoints.reduce((sum, endpoint) => {
    const value = Number(endpoint.avg_response_time_ms || 0);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);
  return total / endpoints.length;
}

function getOAuthProviderItems(oauthStatus) {
  const providers = oauthStatus?.providers || {};
  return Object.entries(providers).map(([key, provider]) => ({
    key,
    name: formatConfigLabel(key),
    status: provider.connected ? 'healthy' : provider.configured ? 'degraded' : 'unhealthy',
    meta: provider.connected ? 'Connected' : provider.configured ? 'Configured' : 'Missing setup',
    purpose: provider.purpose || provider.nextStep || '',
  }));
}

function renderStatusBar(summary) {
  const total = summary.total || 1;
  const parts = [
    ['healthy', summary.healthy, 'Healthy'],
    ['degraded', summary.degraded, 'Attention'],
    ['unhealthy', summary.unhealthy, 'Down'],
    ['unknown', summary.unknown, 'Unknown'],
  ].filter(([, count]) => count > 0);

  if (!parts.length) {
    return '<div class="ops-meter-empty">No status data yet</div>';
  }

  return `
          <div class="ops-status-meter" aria-label="Status distribution">
            ${parts
              .map(
                ([status, count, label]) => `
                  <span
                    class="ops-status-meter__segment ${status}"
                    style="--bar-width: ${percentOf(count, total)}%"
                    title="${label}: ${count}"
                  ></span>
                `
              )
              .join('')}
          </div>
          <div class="ops-meter-legend">
            ${parts
              .map(
                ([status, count, label]) => `
                  <span><i class="${status}"></i>${label} ${count}</span>
                `
              )
              .join('')}
          </div>
        `;
}

function renderMicroBarList(items, valueKey, labelKey, options = {}) {
  const list = Array.isArray(items) ? items.filter(Boolean).slice(0, options.limit || 6) : [];
  if (!list.length) return '<div class="ops-empty-line">No tracked values yet.</div>';

  const maxValue = Math.max(
    ...list.map(item => Number(item[valueKey] || 0)).filter(value => Number.isFinite(value)),
    1
  );

  return `
          <div class="ops-bar-list">
            ${list
              .map(item => {
                const value = Number(item[valueKey] || 0);
                const label = item[labelKey] || item.name || item.path || 'Unknown';
                const width = percentOf(value, maxValue);
                const meta = options.meta ? options.meta(item) : formatNumber(value);
                return `
                  <div class="ops-bar-row">
                    <div class="ops-bar-row__header">
                      <span title="${escapeHtml(label)}">${escapeHtml(label)}</span>
                      <strong>${escapeHtml(meta)}</strong>
                    </div>
                    <div class="ops-mini-track">
                      <span class="ops-mini-fill ${options.tone || 'blue'}" style="--bar-width: ${width}%"></span>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `;
}

function renderSummary(statusData, metricsData, healthData, servicesData, hostingData) {
  const summaryText = document.getElementById('monitor-summary-text');
  const uptime = document.getElementById('summary-uptime');
  const lastRefresh = document.getElementById('summary-last-refresh');
  const openIssues = document.getElementById('summary-open-issues');
  const serviceCount = document.getElementById('summary-service-count');
  const apiUnavailable =
    !monitorApiAvailable &&
    !statusData &&
    !metricsData &&
    !healthData &&
    !servicesData &&
    !hostingData;

  if (apiUnavailable) {
    summaryText.textContent =
      'Monitor API is unavailable from this deployment. The dashboard is showing a degraded state until /api/monitor/status responds successfully. ' +
      `Last error: ${monitorApiIssue || 'unknown'}.`;
    uptime.textContent = '--';
    lastRefresh.textContent = formatLocalTime(lastRefreshIso);
    openIssues.textContent = 'Unknown';
    serviceCount.textContent = '--';
    return;
  }

  const unresolvedEvents = metricsData?.summary?.unresolved_events ?? 0;
  const serviceTotal =
    (servicesData?.summary?.total ?? servicesData?.services?.length ?? 0) +
    (hostingData?.summary?.total ?? hostingData?.surfaces?.length ?? 0);
  const totalServices = Number.isFinite(serviceTotal) ? serviceTotal : '--';
  const uptimeText = statusData?.uptime_human || metricsData?.uptime_human || '--';

  const degradedChecks = (healthData?.checks || []).filter(
    check => check.status !== 'healthy'
  ).length;
  const degradedSurfaces = (hostingData?.surfaces || []).filter(
    surface => surface.status !== 'healthy'
  ).length;
  const onEdge =
    String(apiOrigin || '').includes('workers.dev') ||
    String(statusData?.host || metricsData?.host || '').includes('cloudflare');
  if (!healthData?.checks?.length) {
    summaryText.textContent =
      'Backend health checks unavailable. Retry in Diagnostics.' +
      (degradedSurfaces ? ' Hosting checks needing attention: ' + degradedSurfaces + '.' : '');
  } else if (degradedChecks > 0 || degradedSurfaces > 0) {
    summaryText.textContent = `Checks needing attention · backend ${degradedChecks} · hosting ${degradedSurfaces}.`;
  } else if (onEdge) {
    summaryText.textContent =
      'Edge probes look healthy for Pages + Worker APIs. FastAPI-only security/AI ledgers remain unavailable.';
  } else {
    summaryText.textContent =
      'No failures reported by the available runtime checks. See Status for public availability.';
  }

  uptime.textContent = uptimeText;
  lastRefresh.textContent = formatLocalTime(lastRefreshIso);
  openIssues.textContent = String(unresolvedEvents);
  serviceCount.textContent = String(totalServices);
}

function renderRuntimeSnapshot(data) {
  const container = document.getElementById('runtime-snapshot-card');
  const runtime = data?.runtime || data?.runtime_config || null;

  if (!runtime) {
    container.innerHTML = `
                    <div class="empty-state compact">
                        <i class="fas fa-sliders"></i>
                        <h3>Runtime snapshot unavailable</h3>
                        <p>Monitor runtime metadata could not be loaded.</p>
                    </div>
                `;
    return;
  }

  const envPresence = runtime.env_presence || {};
  const coreKeys = [
    'github_token',
    'openrouter_api_key',
    'lastfm_api_key',
    'vercel_url',
    'next_public_api_base',
    'github_pages_url',
  ];
  const integrationKeys = [
    'supabase_url',
    'supabase_service_role_key',
    'integration_sync_admin_token',
    'integration_encryption_key',
    'google_calendar_client_id',
    'google_calendar_client_secret',
    'whoop_client_id',
    'whoop_client_secret',
    'withings_client_id',
    'withings_client_secret',
  ];

  const renderEnvGroup = (title, keys) => {
    const pills = keys
      .filter(key => Object.prototype.hasOwnProperty.call(envPresence, key))
      .map(key => {
        const value = envPresence[key];
        return `
                <span class="env-pill ${value ? 'healthy' : 'missing'}">
                    <span class="env-pill-label">${escapeHtml(formatConfigLabel(key))}</span>
                    <strong>${value ? 'Present' : 'Missing'}</strong>
                </span>
            `;
      })
      .join('');
    if (!pills) return '';
    return `
            <div class="env-group">
              <p class="env-group-title">${escapeHtml(title)}</p>
              <div class="env-pill-list">${pills}</div>
            </div>
          `;
  };

  const envGroups = [
    renderEnvGroup('Core Services', coreKeys),
    renderEnvGroup('Integrations & Vault', integrationKeys),
  ]
    .filter(Boolean)
    .join('');

  const publicOrigins = runtime.public_origins || {};
  const shortHost = value => {
    try {
      const u = new URL(String(value));
      return u.host + (u.pathname === '/' ? '' : u.pathname.replace(/\/$/, ''));
    } catch {
      return String(value || '').replace(/^https?:\/\//, '');
    }
  };
  const originRows = Object.entries(publicOrigins)
    .map(
      ([key, value]) => `
                <div class="runtime-meta-row">
                    <span>${escapeHtml(formatConfigLabel(key))}</span>
                    <a href="${escapeHtml(value)}" target="_blank" rel="noopener" title="${escapeHtml(value)}">${escapeHtml(shortHost(value))}</a>
                </div>
            `
    )
    .join('');

  const region = runtime.region && runtime.region !== 'unknown' ? ` · ${runtime.region}` : '';
  const versionLabel =
    runtime.version && runtime.version !== 'unknown' ? String(runtime.version) : 'edge';
  container.innerHTML = `
                <p class="doc-card-kicker">Runtime Snapshot</p>
                <h3 class="runtime-card-title">${escapeHtml(runtime.platform || 'local')} · ${escapeHtml(runtime.environment || 'unknown')}</h3>
                <p class="doc-card-description">${escapeHtml(versionLabel)}${escapeHtml(region)}</p>
                <div class="runtime-meta-list">${originRows}</div>
                ${envGroups}
            `;
}

function renderPlatformHealthMatrix(data) {
  const summaryEl = document.getElementById('platform-health-summary');
  const gridEl = document.getElementById('platform-health-grid');
  if (!gridEl) return;

  if (!data || !Array.isArray(data.checks)) {
    gridEl.innerHTML = `
            <div class="empty-state">
              <i class="fas fa-triangle-exclamation"></i>
              <h3>Platform health unavailable</h3>
              <p>Open <code>/api/monitor/platform-health</code> when the backend is reachable.</p>
            </div>
          `;
    if (summaryEl) summaryEl.innerHTML = '';
    return;
  }

  const summary = data.summary || {};
  if (summaryEl) {
    summaryEl.innerHTML = `
            <div class="platform-health-stats">
              <span class="legend-pill healthy"><strong>${summary.healthy || 0}</strong> healthy</span>
              <span class="legend-pill degraded"><strong>${summary.degraded || 0}</strong> degraded</span>
              <span class="legend-pill unhealthy"><strong>${summary.unhealthy || 0}</strong> unhealthy</span>
              <span class="platform-health-env">Runtime: ${escapeHtml(data.environment || 'local')}</span>
            </div>
          `;
  }

  gridEl.innerHTML = data.checks
    .map(check => {
      const path = String(check.path || '').trim();
      const isHttp = /^https?:\/\//i.test(path);
      const isApiPath = path.startsWith('/api/');
      const isPagePath = path.startsWith('/') && !path.includes(':') && path.length > 1;
      const verifyHref = isHttp
        ? path
        : isApiPath
          ? toAbsoluteApiLink(path)
          : isPagePath
            ? path
            : '';
      const status = statusBadgeClass(check.status);
      const actionMarkup = verifyHref
        ? `<a class="btn btn-secondary" href="${escapeHtml(verifyHref)}" ${
            isHttp || isApiPath ? 'target="_blank" rel="noopener noreferrer"' : ''
          }>
                    <i class="fas fa-vial" aria-hidden="true"></i>
                    <span>Open</span>
                  </a>`
        : `<span class="health-metric"><span class="health-metric-value health-metric-value--uppercase">${escapeHtml(
            status
          )}</span><span class="health-metric-label">Status</span></span>`;
      return `
              <div class="health-item ${escapeHtml(status)}">
                <div class="health-item-left">
                  <div class="health-status-icon ${escapeHtml(status)}">
                    <i class="fas fa-${status === 'healthy' ? 'check' : status === 'degraded' ? 'minus' : status === 'unhealthy' ? 'xmark' : 'circle-question'}" aria-hidden="true"></i>
                  </div>
                  <div class="health-info">
                    <h3>${escapeHtml(check.label || check.id)}</h3>
                    <p>${escapeHtml(check.detail || '')}</p>
                    <p class="integration-meta"><code>${escapeHtml(path || '—')}</code></p>
                  </div>
                </div>
                <div class="health-metrics integration-actions">
                  ${actionMarkup}
                </div>
              </div>
            `;
    })
    .join('');
}

async function refreshPlatformHealth() {
  setButtonLoading('#btn-refresh-platform-health', true, 'Refreshing...');
  const data = await fetchPlatformHealth();
  renderPlatformHealthMatrix(data);
  if (data) {
    mergeMonitorSnapshot({ platformHealth: data });
    refreshControlCenterFromSnapshot();
  }
  showToast(
    data ? 'Platform health updated' : 'Platform health failed',
    data ? 'success' : 'error'
  );
  setButtonLoading('#btn-refresh-platform-health', false);
}

const FALLBACK_MONITOR_DOCS = {
  title: 'System monitor API',
  description:
    'Reference metadata for monitor endpoints, status meanings, and documentation links.',
  docs_links: {
    openapi: '/api/docs',
    redoc: '/api/redoc',
    health_json: '/api/monitor/health',
    status_json: '/api/monitor/status',
    hosting_surfaces: '/api/monitor/hosting-surfaces',
    external_services: '/api/monitor/external-services',
  },
  status_legend: [
    {
      status: 'healthy',
      label: 'Healthy',
      description: 'Service is responding normally and within expected thresholds.',
    },
    {
      status: 'degraded',
      label: 'Degraded',
      description: 'Service is responding but has configuration, latency, or quota pressure.',
    },
    {
      status: 'unhealthy',
      label: 'Unhealthy',
      description: 'Service is unavailable or returning failed checks.',
    },
    {
      status: 'unknown',
      label: 'Unknown',
      description: 'No reliable signal is currently available for that check.',
    },
  ],
  event_types: [
    {
      type: 'critical',
      description: 'Immediate action required. User-facing failure or major outage.',
    },
    {
      type: 'error',
      description: 'A request or integration failed and should be investigated.',
    },
    {
      type: 'warning',
      description: 'Non-fatal degradation, quota pressure, or performance anomaly.',
    },
    {
      type: 'info',
      description: 'Operational informational event or monitoring update.',
    },
    {
      type: 'success',
      description: 'Successful remediation or recovery event.',
    },
  ],
  endpoint_groups: [
    {
      title: 'Overview & Health',
      description: 'Use these endpoints for top-level status and health diagnostics.',
      endpoints: [
        {
          method: 'GET',
          path: '/api/monitor/status',
          summary: 'Quick status payload for lightweight checks and summaries.',
        },
        {
          method: 'GET',
          path: '/api/monitor/health',
          summary: 'Detailed health report with component checks and overall status.',
        },
        {
          method: 'GET',
          path: '/api/monitor/metrics',
          summary: 'Aggregated request metrics, endpoint performance, and event counts.',
        },
      ],
    },
    {
      title: 'Events & Incidents',
      description: 'Inspect warnings, errors, and resolution history from the monitor.',
      endpoints: [
        {
          method: 'GET',
          path: '/api/monitor/events',
          summary: 'Fetch recent monitor events with optional filtering.',
        },
        {
          method: 'POST',
          path: '/api/monitor/events/{event_id}/resolve',
          summary: 'Mark an event as resolved from the dashboard.',
        },
      ],
    },
    {
      title: 'Platform & Surfaces',
      description: 'Reference live platform health, surface deployments, and core integrations.',
      endpoints: [
        {
          method: 'GET',
          path: '/api/monitor/external-services',
          summary:
            'Live health for external services such as OpenRouter, GitHub, Vercel, Last.fm, and analytics.',
        },
        {
          method: 'GET',
          path: '/api/monitor/platform-health',
          summary:
            'Cross-check core APIs, integration readiness, and safe integration env presence.',
        },
        {
          method: 'GET',
          path: '/api/integrations/status',
          summary:
            'Safe readiness status for Supabase, WHOOP, Withings, and Google Calendar integrations.',
        },
        {
          method: 'GET',
          path: '/api/monitor/hosting-surfaces',
          summary:
            'Status for custom-domain, Vercel deployment, GitHub Pages, and safe runtime env presence.',
        },
      ],
    },
    {
      title: 'Media & Content APIs',
      description: 'Access recent media activity, TMDB movie posters, and Google Books covers.',
      endpoints: [
        {
          method: 'GET',
          path: '/api/music/recent',
          summary: 'Fetch recent Last.fm listening history with 25s cache.',
        },
        {
          method: 'GET',
          path: '/api/posters/movie',
          summary: 'Fetch movie and TV show poster URLs from TMDB API.',
        },
        {
          method: 'GET',
          path: '/api/posters/book',
          summary: 'Fetch book covers from Google Books or Open Library.',
        },
      ],
    },
    {
      title: 'Analytics & Health Vitals',
      description: 'Authoritative reach metrics and sanitized biometric health vitals.',
      endpoints: [
        {
          method: 'GET',
          path: '/api/analytics/reach',
          summary: 'Authoritative reach and total views count from Firestore.',
        },
        {
          method: 'GET',
          path: '/api/health-vitals/summary',
          summary: 'Public sanitized health vitals summary backed by Supabase when configured.',
        },
        {
          method: 'POST',
          path: '/api/health-vitals/sync',
          summary: 'Protected health summary upsert or polling sync for WHOOP/Withings.',
        },
      ],
    },
    {
      title: 'OAuth & Provider Sync',
      description: 'Calendar availability, OAuth linking, and background provider synchronization.',
      endpoints: [
        {
          method: 'POST',
          path: '/api/integrations/sync-all',
          summary: 'Protected sync for all connected health and calendar providers.',
        },
        {
          method: 'POST',
          path: '/api/integrations/{provider}/disconnect',
          summary: 'Protected disconnect for whoop, withings, or google_calendar.',
        },
        {
          method: 'GET',
          path: '/api/calendar/availability',
          summary: 'Google Calendar free/busy availability when OAuth is connected.',
        },
        {
          method: 'GET',
          path: '/api/integrations/google-calendar/connect',
          summary: 'Start Google Calendar OAuth for free/busy availability.',
        },
        {
          method: 'GET',
          path: '/api/integrations/whoop/connect',
          summary: 'Start WHOOP OAuth for sanitized recovery, sleep, and strain summaries.',
        },
        {
          method: 'GET',
          path: '/api/integrations/withings/connect',
          summary: 'Start Withings OAuth for weight and body metric summaries.',
        },
      ],
    },
  ],
};

function normalizeDocEndpointGroups(groups) {
  if (!Array.isArray(groups) || groups.length === 0) {
    return FALLBACK_MONITOR_DOCS.endpoint_groups;
  }
  const result = [];
  for (const group of groups) {
    if (Array.isArray(group.endpoints) && group.endpoints.length > 6) {
      const endpoints = group.endpoints;
      const mediaEndpoints = endpoints.filter(
        e => e.path.includes('/music') || e.path.includes('/posters')
      );
      const analyticsEndpoints = endpoints.filter(
        e => e.path.includes('/analytics') || e.path.includes('/health-vitals')
      );
      const oauthEndpoints = endpoints.filter(
        e => e.path.includes('/integrations') || e.path.includes('/calendar')
      );

      if (mediaEndpoints.length || analyticsEndpoints.length || oauthEndpoints.length) {
        if (mediaEndpoints.length) {
          result.push({
            title: 'Media & Content APIs',
            description:
              'Access recent media activity, TMDB movie posters, and Google Books covers.',
            endpoints: mediaEndpoints,
          });
        }
        if (analyticsEndpoints.length) {
          result.push({
            title: 'Analytics & Health Vitals',
            description: 'Authoritative reach metrics and sanitized biometric health vitals.',
            endpoints: analyticsEndpoints,
          });
        }
        if (oauthEndpoints.length) {
          result.push({
            title: 'OAuth & Provider Sync',
            description:
              'Calendar availability, OAuth linking, and background provider synchronization.',
            endpoints: oauthEndpoints,
          });
        }
        const remaining = endpoints.filter(
          e =>
            !mediaEndpoints.includes(e) &&
            !analyticsEndpoints.includes(e) &&
            !oauthEndpoints.includes(e)
        );
        if (remaining.length) {
          result.push({
            title: group.title || 'Additional Services',
            description: group.description || '',
            endpoints: remaining,
          });
        }
        continue;
      }
    }
    result.push(group);
  }
  return result;
}

function renderMonitorDocs(data) {
  const container = document.getElementById('monitor-docs-grid');
  if (!container) return;

  const docsData =
    data && Array.isArray(data.endpoint_groups) && data.endpoint_groups.length > 0
      ? data
      : FALLBACK_MONITOR_DOCS;

  const statusLegend = (docsData.status_legend || FALLBACK_MONITOR_DOCS.status_legend)
    .map(
      item => `
                <div class="legend-row">
                    <span class="legend-status-badge status-${item.status}">${escapeHtml(item.label)}</span>
                    <span class="legend-status-desc">${escapeHtml(item.description)}</span>
                </div>
            `
    )
    .join('');

  const eventLegend = (docsData.event_types || FALLBACK_MONITOR_DOCS.event_types)
    .map(
      item => `
                <div class="legend-row">
                    <span class="legend-status-badge status-neutral">${escapeHtml(item.type)}</span>
                    <span class="legend-status-desc">${escapeHtml(item.description)}</span>
                </div>
            `
    )
    .join('');

  const normalizedGroups = normalizeDocEndpointGroups(docsData.endpoint_groups);

  const groups = normalizedGroups
    .map(
      group => `
                <article class="doc-card">
                    <p class="doc-card-kicker">${escapeHtml(group.title)}</p>
                    <p class="doc-card-description">${escapeHtml(group.description || '')}</p>
                    <div class="doc-endpoint-list">
                        ${(group.endpoints || [])
                          .map(
                            endpoint => `
                            <div class="doc-endpoint-row">
                                <span class="doc-method method-${endpoint.method.toLowerCase()}">${escapeHtml(endpoint.method)}</span>
                                <div class="doc-endpoint-copy">
                                    <code>${escapeHtml(endpoint.path)}</code>
                                    <p>${escapeHtml(endpoint.summary || '')}</p>
                                </div>
                                <button type="button" class="doc-copy-btn" data-path="${escapeHtml(endpoint.path)}" title="Copy path" aria-label="Copy path ${escapeHtml(endpoint.path)}">
                                    <i class="fas fa-copy" aria-hidden="true"></i>
                                </button>
                            </div>
                        `
                          )
                          .join('')}
                    </div>
                </article>
            `
    )
    .join('');

  const docsLinks = docsData.docs_links || FALLBACK_MONITOR_DOCS.docs_links;

  container.innerHTML = `
                <article class="doc-card doc-card-links">
                    <p class="doc-card-kicker">Documentation Links</p>
                    <p class="doc-card-description doc-card-description--margin-bottom-20">${escapeHtml(docsData.description || '')}</p>
                    <div class="doc-link-tile-grid">
                        <a class="doc-link-tile" href="${escapeHtml(toAbsoluteApiLink(docsLinks?.openapi || '/api/docs'))}" target="_blank" rel="noopener">
                            <div class="tile-icon"><i class="fas fa-file-code"></i></div>
                            <div class="tile-content">
                                <span class="tile-title">OpenAPI Explorer</span>
                                <span class="tile-desc">Interactive Swagger UI explorer</span>
                            </div>
                        </a>
                        <a class="doc-link-tile" href="${escapeHtml(toAbsoluteApiLink(docsLinks?.redoc || '/api/redoc'))}" target="_blank" rel="noopener">
                            <div class="tile-icon"><i class="fas fa-project-diagram"></i></div>
                            <div class="tile-content">
                                <span class="tile-title">ReDoc Reference</span>
                                <span class="tile-desc">Detailed clean API reference manual</span>
                            </div>
                        </a>
                        <a class="doc-link-tile" href="${escapeHtml(toAbsoluteApiLink(docsLinks?.health_json || '/api/monitor/health'))}" target="_blank" rel="noopener">
                            <div class="tile-icon"><i class="fas fa-heartbeat"></i></div>
                            <div class="tile-content">
                                <span class="tile-title">Health JSON</span>
                                <span class="tile-desc">Raw system-wide service statuses</span>
                            </div>
                        </a>
                        <a class="doc-link-tile" href="${escapeHtml(toAbsoluteApiLink(docsLinks?.status_json || '/api/monitor/status'))}" target="_blank" rel="noopener">
                            <div class="tile-icon"><i class="fas fa-info-circle"></i></div>
                            <div class="tile-content">
                                <span class="tile-title">Status JSON</span>
                                <span class="tile-desc">Detailed latency and code metrics</span>
                            </div>
                        </a>
                        <a class="doc-link-tile" href="${escapeHtml(toAbsoluteApiLink(docsLinks?.hosting_surfaces || '/api/monitor/hosting-surfaces'))}" target="_blank" rel="noopener">
                            <div class="tile-icon"><i class="fas fa-cloud-upload-alt"></i></div>
                            <div class="tile-content">
                                <span class="tile-title">Deployment JSON</span>
                                <span class="tile-desc">Raw surface metadata config</span>
                            </div>
                        </a>
                    </div>
                </article>
                <div class="docs-endpoints-grid">
                    ${groups}
                </div>
                <article class="doc-card doc-card-glossary">
                    <p class="doc-card-kicker">Status & Event Glossary</p>
                    <p class="doc-card-description">Definitions for runtime operational health states and audit log event levels.</p>
                    <div class="glossary-grid">
                        <div>
                            <p class="glossary-header-text">System Statuses</p>
                            <div class="glossary-list">${statusLegend}</div>
                        </div>
                        <div>
                            <p class="glossary-header-text">Audit Log Event Levels</p>
                            <div class="glossary-list">${eventLegend}</div>
                        </div>
                    </div>
                </article>
            `;
}

function renderStatusCard({
  status = 'unknown',
  title = '',
  message = '',
  linkHref = '',
  linkLabel = '',
  metrics = [],
} = {}) {
  const tone = statusBadgeClass(status);
  const metricsHtml = (metrics || [])
    .filter(Boolean)
    .map(
      m => `
            <div class="health-metric">
              <div class="health-metric-value ${m.uppercase ? 'health-metric-value--uppercase' : ''}">${escapeHtml(String(m.value ?? '—'))}</div>
              <div class="health-metric-label">${escapeHtml(String(m.label || ''))}</div>
            </div>`
    )
    .join('');
  const linkHtml =
    linkHref &&
    `<a class="health-inline-link" href="${escapeHtml(linkHref)}" target="_blank" rel="noopener">${escapeHtml(linkLabel || linkHref)}</a>`;
  return `
          <div class="health-item ${tone}">
            <div class="health-item-left">
              <div class="health-status-icon ${tone}">
                <i class="fas fa-${getStatusIcon(tone)}" aria-hidden="true"></i>
              </div>
              <div class="health-info">
                <h3>${escapeHtml(title)}</h3>
                <p>${escapeHtml(message || '')}</p>
                ${linkHtml || ''}
              </div>
            </div>
            <div class="health-metrics">${metricsHtml}</div>
          </div>`;
}

function renderDeploymentSurfaces(data) {
  const container = document.getElementById('deployment-surfaces');
  if (!data || !Array.isArray(data.surfaces) || data.surfaces.length === 0) {
    container.innerHTML = `
                    <div class="empty-state">
                        <i class="fas fa-globe"></i>
                        <h3>Unable to load deployment surfaces</h3>
                        <p>Refresh the monitor to run the published-site probes again.</p>
                    </div>
                `;
    return;
  }

  container.innerHTML = data.surfaces
    .map(surface =>
      renderStatusCard({
        status: surface.status,
        title: surface.name,
        message: surface.message,
        linkHref: surface.url,
        linkLabel: surface.url,
        metrics: [{ value: surface.metric_value || '—', label: surface.metric_label || 'Detail' }],
      })
    )
    .join('');
}

function renderHealthChecks(data) {
  const container = document.getElementById('health-checks');
  if (!data?.checks?.length) {
    container.innerHTML = `
                    <div class="empty-state">
                        <i class="fas fa-exclamation-circle"></i>
                        <h3>Unable to load health checks</h3>
                        <p>Please check your connection and try again</p>
                    </div>
                `;
    return;
  }

  container.innerHTML = data.checks
    .map(check => {
      const ms = Number(check.response_time_ms);
      return renderStatusCard({
        status: check.status,
        title: check.name,
        message: check.message,
        metrics: [
          {
            value: Number.isFinite(ms) && ms > 0 ? `${Math.round(ms)}ms` : '—',
            label: 'Response',
          },
          { value: check.status, label: 'Status', uppercase: true },
        ],
      });
    })
    .join('');
}

function renderOverallStatus(healthData, servicesData, hostingData, portfolioCatalog) {
  const statusBadge = document.getElementById('overall-status');
  if (!statusBadge) return;
  const apiUnavailable = !monitorApiAvailable && !healthData && !servicesData && !hostingData;
  const statuses = [
    healthData?.status,
    ...(servicesData?.services || []).map(service => service.status),
    ...(hostingData?.surfaces || []).map(surface => surface.status),
    ...(portfolioCatalog?.items || []).map(item => item.status),
  ].filter(Boolean);

  let overallStatus = statuses.length ? 'healthy' : 'unknown';
  if (apiUnavailable || statuses.some(status => status === 'unhealthy' || status === 'critical')) {
    overallStatus = 'unhealthy';
  } else if (statuses.some(status => status === 'degraded' || status === 'unknown')) {
    overallStatus = 'degraded';
  }

  statusBadge.className = `status-badge ${overallStatus}`;
  statusBadge.innerHTML = `
                <span class="status-dot"></span>
                ${
                  apiUnavailable
                    ? 'Monitor API Unavailable'
                    : overallStatus === 'unknown'
                      ? 'Awaiting runtime checks'
                      : overallStatus === 'healthy'
                        ? 'Runtime checks passed'
                        : overallStatus === 'degraded'
                          ? 'Monitoring Attention Needed'
                          : 'System Issues Detected'
                }
            `;
}

function renderMicroSparkline(points) {
  if (!points || points.length === 0) return '';
  const maxVal = Math.max(...points, 50);
  const minVal = Math.min(...points, 0);
  const range = maxVal - minVal;

  const width = 80;
  const height = 24;

  const coords = points.map((p, idx) => {
    const x = (idx / (points.length - 1 || 1)) * width;
    const y = height - ((p - minVal) / (range || 1)) * height * 0.65 - height * 0.15;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const pathData = `M ${coords.join(' L ')}`;

  return `
          <svg viewBox="0 0 ${width} ${height}" class="endpoint-sparkline-svg">
            <path d="${pathData}" fill="none" stroke="var(--accent-blue)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path>
            <circle cx="${coords[coords.length - 1].split(',')[0]}" cy="${coords[coords.length - 1].split(',')[1]}" r="2" fill="var(--accent-blue)"></circle>
          </svg>
        `;
}

function renderMetrics(data) {
  const tbody = document.getElementById('metrics-table-body');
  if (!data || data.synthetic === true || !data.endpoints || data.endpoints.length === 0) {
    tbody.innerHTML = `
                    <tr>
                        <td colspan="6" class="empty-state">
                            <i class="fas fa-chart-line"></i>
                            <h3>No metrics available</h3>
                            <p>Metrics will appear as API requests are made</p>
                        </td>
                    </tr>
                `;
    return;
  }

  tbody.innerHTML = data.endpoints
    .map(endpoint => {
      const totalRequests = Number(endpoint.total_requests ?? endpoint.count ?? 0);
      const successfulRequests = Number(
        endpoint.successful_requests ?? totalRequests - (endpoint.failed_requests ?? 0)
      );
      const avgResponseMs = Number(endpoint.avg_response_time_ms ?? endpoint.avg_response_ms ?? 0);
      const lastStatusCode = Number(endpoint.last_status_code ?? endpoint.status_code ?? 200);
      const successRate =
        totalRequests > 0 ? ((successfulRequests / totalRequests) * 100).toFixed(1) : '100.0';

      let responseClass = 'fast';
      if (avgResponseMs > 500) responseClass = 'medium';
      if (avgResponseMs > 2000) responseClass = 'slow';

      const responsePercent = Math.min((avgResponseMs / 5000) * 100, 100);

      // Maintain endpoint latency history for sparkline
      const histKey = `${endpoint.method}:${endpoint.path}`;
      if (!window.endpointHistory) window.endpointHistory = {};
      if (!window.endpointHistory[histKey]) {
        window.endpointHistory[histKey] = [];
      }

      const history = window.endpointHistory[histKey];
      history.push(avgResponseMs);
      if (history.length > 12) history.shift();

      const sparklineSvg = renderMicroSparkline(history);

      return `
                    <tr>
                        <td><span class="endpoint-path">${escapeHtml(endpoint.path)}</span></td>
                        <td>${escapeHtml(endpoint.method)}</td>
                        <td>${formatNumber(totalRequests)}</td>
                        <td>${successRate}%</td>
                        <td>
                            <div class="response-time response-time-row">
                                <div class="response-time-bar-wrapper">
                                    <span>${avgResponseMs.toFixed(0)}ms</span>
                                    <div class="response-time-bar">
                                        <div class="response-time-fill ${responseClass}" style="--bar-width: ${responsePercent}%"></div>
                                    </div>
                                </div>
                                <div class="endpoint-sparkline">
                                    ${sparklineSvg}
                                </div>
                            </div>
                        </td>
                        <td>
                            <span class="status-code ${lastStatusCode < 400 ? 'success' : 'error'}">
                                ${lastStatusCode}
                            </span>
                        </td>
                    </tr>
                `;
    })
    .join('');
}

function getStatusIcon(status) {
  if (status === 'healthy') return 'check';
  if (status === 'degraded') return 'exclamation';
  if (status === 'unknown') return 'question';
  return 'times';
}

function renderExternalServices(data) {
  const container = document.getElementById('external-apis');
  if (!data || !Array.isArray(data.services) || data.services.length === 0) {
    container.innerHTML = `
                    <div class="empty-state">
                        <i class="fas fa-plug-circle-xmark"></i>
                        <h3>Unable to load service statuses</h3>
                        <p>Try refreshing the monitor to run the live checks again.</p>
                    </div>
                `;
    return;
  }

  container.innerHTML = data.services
    .map(service =>
      renderStatusCard({
        status: service.status,
        title: service.name,
        message: service.message,
        metrics: [
          {
            value: service.metric_value ?? '—',
            label: service.metric_label || 'Metric',
            uppercase: true,
          },
        ],
      })
    )
    .join('');
}

function integrationStatusClass(provider) {
  if (provider.connected) return 'healthy';
  if (provider.configured) return 'degraded';
  return 'unknown';
}

function integrationStatusLabel(provider) {
  if (provider.connected) return 'Connected';
  if (provider.needsReauth || provider.status === 'needs_reauth') return 'Needs reconnect';
  if (provider.configured) return 'Ready to connect';
  return 'Not configured';
}

function buildIntegrationConnectHref(connectUrl) {
  if (!connectUrl) return null;
  if (/^https?:\/\//i.test(connectUrl)) return connectUrl;
  const base = apiOrigin || globalThis.location.origin;
  return `${base.replace(/\/$/, '')}${connectUrl.startsWith('/') ? connectUrl : `/${connectUrl}`}`;
}

const INTEGRATION_PROVIDER_SLUGS = {
  googleCalendar: 'google-calendar',
  whoop: 'whoop',
  withings: 'withings',
};

function getOwnerAdminToken() {
  return sessionStorage.getItem('ownerAdminToken') || '';
}

function saveOwnerAdminToken(value) {
  const trimmed = String(value || '').trim();
  if (trimmed) {
    sessionStorage.setItem('ownerAdminToken', trimmed);
  } else {
    sessionStorage.removeItem('ownerAdminToken');
  }
}

function ownerAdminHeaders() {
  const token = getOwnerAdminToken();
  return token ? { 'x-integration-admin-token': token, 'x-monitor-admin-token': token } : {};
}

async function startIntegrationConnect(providerKey) {
  const slug = INTEGRATION_PROVIDER_SLUGS[providerKey];
  if (!slug) return;
  if (!getOwnerAdminToken()) {
    showToast('Enter and save the owner admin token first.', 'warning');
    return;
  }
  try {
    const response = await fetch(buildApiUrl(`/api/integrations/admin/connect-url/${slug}`), {
      headers: ownerAdminHeaders(),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const target = buildIntegrationConnectHref(payload.url);
    if (!target) throw new Error('Missing connect URL');
    globalThis.open(target, '_blank', 'noopener,noreferrer');
  } catch (error) {
    console.error('Secure connect failed:', error);
    showToast('Unable to start secure OAuth connect.', 'error');
  }
}

function renderIntegrationsPanel(data) {
  const container = document.getElementById('oauth-integrations');
  if (!container) return;

  if (!data || !data.providers) {
    container.innerHTML = `
            <div class="empty-state">
              <i class="fas fa-link-slash"></i>
              <h3>Unable to load OAuth integration status</h3>
              <p>Try refreshing or open <code>/api/integrations/status</code> directly.</p>
            </div>
          `;
    return;
  }

  const cards = [
    ['googleCalendar', 'Google Calendar', 'calendar', '/api/calendar/availability'],
    ['whoop', 'WHOOP', 'heart-pulse', '/api/health-vitals/summary'],
    ['withings', 'Withings', 'weight-scale', '/api/health-vitals/summary'],
    ['supabase', 'Supabase Vault', 'database', '/api/integrations/status'],
  ];

  container.innerHTML = cards
    .map(([key, label, icon, verifyPath]) => {
      const provider = data.providers[key] || {};
      const statusClass = integrationStatusClass(provider);
      const statusLabel = integrationStatusLabel(provider);
      const showConnect =
        provider.requiresOwnerAuth &&
        provider.configured &&
        (!provider.connected || provider.needsReauth || provider.status === 'needs_reauth');
      const onEdge = String(apiOrigin || '').includes('workers.dev');
      const verifyHref =
        key === 'googleCalendar' && onEdge ? null : buildIntegrationConnectHref(verifyPath);
      const actionMarkup = showConnect
        ? `<button type="button" class="btn btn-secondary" onclick="startIntegrationConnect('${key}')">
                   <i class="fas fa-arrow-up-right-from-square"></i>
                   <span>Connect</span>
                 </button>`
        : `<span class="integration-hint">${escapeHtml(
            provider.nextStep ||
              (onEdge
                ? 'Configure provider secrets on the Cloudflare Worker, then refresh.'
                : 'Set provider env vars, redeploy, then refresh.')
          )}</span>`;
      const verifyMarkup = verifyHref
        ? `<a class="btn btn-secondary" href="${escapeHtml(verifyHref)}" target="_blank" rel="noopener noreferrer">
                    <i class="fas fa-vial"></i>
                    <span>Verify API</span>
                  </a>`
        : `<span class="integration-hint">Calendar needs owner reauthorization before live booking can resume.</span>`;

      return `
              <div class="health-item ${statusClass}">
                <div class="health-item-left">
                  <div class="health-status-icon ${statusClass}">
                    <i class="fas fa-${icon}"></i>
                  </div>
                  <div class="health-info">
                    <h3>${escapeHtml(label)}</h3>
                    <p>${escapeHtml(provider.purpose || '')}</p>
                    <p class="integration-meta">
                      <span>${escapeHtml(statusLabel)}</span>
                      ${showConnect ? '<span>Signed owner connect required</span>' : ''}
                    </p>
                  </div>
                </div>
                <div class="health-metrics integration-actions">
                  ${actionMarkup}
                  ${verifyMarkup}
                </div>
              </div>
            `;
    })
    .join('');
}

async function refreshIntegrationsPanel() {
  setButtonLoading('#btn-refresh-integrations', true, 'Refreshing...');
  const data = await fetchIntegrationsStatus();
  renderIntegrationsPanel(data);
  if (data) {
    mergeMonitorSnapshot({ oauthStatus: data });
    refreshControlCenterFromSnapshot();
  }
  showToast(data ? 'OAuth status updated' : 'OAuth status failed', data ? 'success' : 'error');
  setButtonLoading('#btn-refresh-integrations', false);
}

function scrollToIntegrationsIfRequested() {
  if (globalThis.location.hash !== '#integrations') return;
  const section = document.getElementById('integrations-section');
  if (section) {
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function renderEvents(events) {
  const container = document.getElementById('event-list');
  if (!events || events.length === 0) {
    container.innerHTML = `
                    <div class="empty-state">
                        <i class="fas fa-check-circle"></i>
                        <h3>No events to display</h3>
                        <p>All systems running smoothly</p>
                    </div>
                `;
    return;
  }

  container.innerHTML = events
    .map(
      event => `
                <div class="event-item ${escapeHtml(event.type)} ${event.resolved ? 'resolved' : ''}">
                    <div class="event-icon ${escapeHtml(event.type)}">
                        <i class="fas fa-${
                          event.type === 'critical'
                            ? 'exclamation-circle'
                            : event.type === 'error'
                              ? 'times-circle'
                              : event.type === 'warning'
                                ? 'exclamation-triangle'
                                : event.type === 'success'
                                  ? 'check-circle'
                                  : 'info-circle'
                        }"></i>
                    </div>
                    <div class="event-content">
                        <div class="event-header">
                            <span class="event-title">${escapeHtml(event.message)}</span>
                            <span class="event-time">${formatTimeAgo(event.timestamp)}</span>
                        </div>
                        <div class="event-source">${escapeHtml(event.source)}</div>
                        ${
                          event.details &&
                          typeof event.details === 'object' &&
                          Object.keys(event.details).length > 0
                            ? `
                            <div class="event-details">
                                ${escapeHtml(JSON.stringify(event.details, null, 2))}
                            </div>
                        `
                            : ''
                        }
                    </div>
                    ${
                      !event.resolved
                        ? `
                        <div class="event-actions">
                            <button class="event-btn event-btn-resolve" data-event-id="${escapeHtml(event.id)}" onclick="resolveEvent(this.dataset.eventId)">
                                Resolve
                            </button>
                        </div>
                    `
                        : '<span class="event-resolved-badge"><i class="fas fa-check" aria-hidden="true"></i> Resolved</span>'
                    }
                </div>
            `
    )
    .join('');
}

function renderOverview(data) {
  const backendStatus = document.getElementById('backend-status');
  const successRateEl = document.getElementById('success-rate');
  const errorCountEl = document.getElementById('error-count');
  const avgResponseEl = document.getElementById('avg-response');

  if (!data || data.synthetic === true || !data.endpoints || data.endpoints.length === 0) {
    if (backendStatus) {
      backendStatus.textContent = monitorApiAvailable ? 'NO DATA' : 'OFFLINE';
      backendStatus.style.color = 'var(--text-secondary)';
    }
    if (successRateEl) successRateEl.textContent = '--%';
    if (avgResponseEl) avgResponseEl.textContent = '--ms';
    if (errorCountEl) errorCountEl.textContent = '--';
    renderDonutChart(0, 0, 0);
    renderTrafficBarChart([]);
    return;
  }

  const totalRequests = data.total_requests || 0;
  const errorCount = data.error_count || 0;
  const errorRate = data.error_rate || 0;

  if (backendStatus) {
    if (errorRate === 0) {
      backendStatus.textContent = 'ONLINE';
      backendStatus.style.color = 'var(--accent-green)';
    } else if (errorRate < 5) {
      backendStatus.textContent = 'DEGRADED';
      backendStatus.style.color = 'var(--accent-yellow)';
    } else {
      backendStatus.textContent = 'ISSUES';
      backendStatus.style.color = 'var(--accent-red)';
    }
  }

  if (successRateEl) successRateEl.textContent = (100 - errorRate).toFixed(1) + '%';
  if (errorCountEl) errorCountEl.textContent = errorCount.toLocaleString();

  const avgResponse =
    data.endpoints && data.endpoints.length > 0
      ? data.endpoints.reduce((sum, endpoint) => {
          const responseMs = Number(endpoint.avg_response_time_ms ?? endpoint.avg_response_ms ?? 0);
          return sum + responseMs;
        }, 0) / data.endpoints.length
      : 0;
  if (avgResponseEl) avgResponseEl.textContent = avgResponse.toFixed(0) + 'ms';

  const successCount = Math.max(0, totalRequests - errorCount);
  const metricsHelpers = monitorMetricsModule || globalThis.MonitorMetrics;
  const { clientErrCount, serverErrCount } = metricsHelpers
    ? metricsHelpers.buildDonutSegments(data)
    : { clientErrCount: 0, serverErrCount: errorCount };

  renderDonutChart(successCount, clientErrCount, serverErrCount);
  renderTrafficBarChart(data.endpoints || []);
}

function renderDonutChart(success, clientErr, serverErr) {
  const container = document.getElementById('status-distribution-chart');
  if (!container) return;

  const total = success + clientErr + serverErr || 1;
  const pctSuccess = (success / total) * 100;
  const pctClient = (clientErr / total) * 100;
  const pctServer = (serverErr / total) * 100;

  const r = 35;
  const circ = 2 * Math.PI * r; // ~219.9

  const successDash = (pctSuccess / 100) * circ;
  const clientDash = (pctClient / 100) * circ;
  const serverDash = (pctServer / 100) * circ;

  container.innerHTML = `
          <div class="donut-chart">
            <div class="donut-chart__visual">
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(120,120,120,0.08)" stroke-width="12"></circle>

                <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--accent-green)" stroke-width="12"
                        stroke-dasharray="${successDash} ${circ - successDash}" stroke-dashoffset="0"></circle>

                ${
                  clientDash > 0
                    ? `
                <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--accent-yellow)" stroke-width="12"
                        stroke-dasharray="${clientDash} ${circ - clientDash}" stroke-dashoffset="-${successDash}"></circle>
                `
                    : ''
                }

                ${
                  serverDash > 0
                    ? `
                <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--accent-red)" stroke-width="12"
                        stroke-dasharray="${serverDash} ${circ - serverDash}" stroke-dashoffset="-${successDash + clientDash}"></circle>
                `
                    : ''
                }
              </svg>
              <div class="donut-chart__center">
                <span>${Math.round(pctSuccess)}%</span>
                <small>OK</small>
              </div>
            </div>
            <div class="donut-chart__legend">
              <div>
                <span><i class="legend-dot healthy"></i>Success (2xx)</span>
                <strong>${formatNumber(success)} (${pctSuccess.toFixed(0)}%)</strong>
              </div>
              <div>
                <span><i class="legend-dot degraded"></i>Client Err (4xx)</span>
                <strong>${formatNumber(clientErr)} (${pctClient.toFixed(0)}%)</strong>
              </div>
              <div>
                <span><i class="legend-dot unhealthy"></i>Server Err (5xx)</span>
                <strong>${formatNumber(serverErr)} (${pctServer.toFixed(0)}%)</strong>
              </div>
            </div>
          </div>
        `;
}

function renderTrafficBarChart(endpoints) {
  const container = document.getElementById('hourly-traffic-chart');
  if (!container) return;

  const rows = Array.isArray(endpoints)
    ? endpoints
        .map(endpoint => ({
          label: endpoint.path || endpoint.name || 'Unknown route',
          total: Number(endpoint.total_requests || 0),
          failed: Number(endpoint.failed_requests || 0),
          latency: Number(endpoint.avg_response_time_ms || endpoint.avg_response_ms || 0),
        }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 8)
    : [];

  if (!rows.length) {
    container.innerHTML = '<div class="ops-empty-line">No endpoint volume recorded yet.</div>';
    return;
  }

  const maxCount = Math.max(...rows.map(row => row.total), 1);

  container.innerHTML = `
          <div class="endpoint-volume-chart">
            ${rows
              .map(row => {
                const heightPct = Math.max(8, percentOf(row.total, maxCount));
                return `
                  <div class="endpoint-volume-bar" title="${escapeHtml(row.label)} · ${formatNumber(row.total)} requests">
                    <strong>${formatNumber(row.total)}</strong>
                    <span class="endpoint-volume-bar__track">
                      <i style="--bar-height: ${heightPct}%"></i>
                    </span>
                    <small>${escapeHtml(row.label.replace('/api/', '').slice(0, 16))}</small>
                  </div>
                `;
              })
              .join('')}
          </div>
        `;
}

function renderAvailabilityMatrix(healthData, servicesData, hostingData, oauthStatus) {
  const container = document.getElementById('uptime-history-grid');
  if (!container) return;

  if (!monitorApiAvailable && !healthData && !servicesData && !hostingData) {
    container.innerHTML =
      '<div class="ops-empty-line">Monitor API unavailable · service availability unknown</div>';
    return;
  }

  const blocks = [
    ...(healthData?.checks || []).map(item => ({
      label: item.name || 'Health check',
      status: item.status,
    })),
    ...(servicesData?.services || []).map(item => ({
      label: item.name || 'Provider API',
      status: item.status,
    })),
    ...(hostingData?.surfaces || []).map(item => ({
      label: item.name || 'Deployment surface',
      status: item.status,
    })),
    ...getOAuthProviderItems(oauthStatus).map(item => ({
      label: item.name,
      status: item.status,
    })),
  ];

  if (!blocks.length) {
    container.innerHTML = '<div class="ops-empty-line">Waiting for health checks.</div>';
    return;
  }

  const summary = summarizeStatuses(blocks);
  const healthyPercent = percentOf(summary.healthy, summary.total);

  container.innerHTML = `
          <div class="availability-matrix">
            <div class="availability-blocks">
              ${blocks
                .map(block => {
                  const status = normalizeHealthStatus(block.status);
                  return `<span class="${status}" title="${escapeHtml(block.label)} · ${status}"></span>`;
                })
                .join('')}
            </div>
            <div class="availability-summary">
              <span>${summary.total} monitored surfaces</span>
              <strong>${healthyPercent.toFixed(0)}% healthy now</strong>
            </div>
          </div>
        `;
}

function renderBackendSystemDashboard({
  health,
  metrics,
  integrations,
  oauthStatus,
  platformHealth,
  status,
  hosting,
  realTime,
  secData,
  aiData,
}) {
  const container = document.getElementById('backend-system-dashboard');
  if (!container) return;

  if (!monitorApiAvailable && !status && !metrics) {
    renderAvailabilityMatrix(null, null, null, null);
    container.innerHTML = `
            <div class="empty-state compact">
              <i class="fas fa-triangle-exclamation"></i>
              <h3>Monitor API unavailable</h3>
              <p>${escapeHtml(monitorApiIssue || 'The backend monitor routes are not responding.')}</p>
            </div>
          `;
    return;
  }

  const endpoints = metrics?.synthetic === true ? [] : metrics?.endpoints || [];
  const providerItems = integrations?.services || [];
  const hostingItems = hosting?.surfaces || [];
  const oauthItems = getOAuthProviderItems(oauthStatus);
  const runtime = status?.runtime || hosting?.runtime || {};
  const envPresence = runtime.env_presence || {};
  const envKeys = Object.keys(envPresence);
  const configuredEnvCount = envKeys.filter(key => envPresence[key]).length;
  const endpointSummary = summarizeStatuses(
    endpoints.map(endpoint => ({
      status:
        Number(endpoint.error_rate || 0) > 5
          ? 'unhealthy'
          : Number(endpoint.error_rate || 0) > 0
            ? 'degraded'
            : 'healthy',
    }))
  );
  const providerSummary = summarizeStatuses(providerItems);
  const deploymentSummary = summarizeStatuses(hostingItems);
  const oauthSummary = summarizeStatuses(oauthItems);
  const avgLatency = getAverageEndpointLatency(metrics);
  const latestCpu = getLatestTrendValue(realTime?.cpu_trend);
  const latestMemory = getLatestTrendValue(realTime?.memory_trend);
  const securityEvents = secData?.security_events?.length || 0;
  const suspiciousClients =
    (secData?.suspicious_clients?.length || 0) + (secData?.suspicious_ips?.length || 0);
  const modelCount = aiData?.model_usage ? Object.keys(aiData.model_usage).length : 0;
  const aiRequests = Number(aiData?.openrouter_requests || 0);
  const tokenUsage = aiData?.token_usage || {};
  const tokenTotal = Number(tokenUsage.input || 0) + Number(tokenUsage.output || 0);
  const platformItems = platformHealth?.checks || platformHealth?.services || [];

  renderAvailabilityMatrix(health, integrations, hosting, oauthStatus);

  container.innerHTML = `
          <article class="ops-card ops-card--hero">
            <div class="ops-card__header">
              <div>
                <p class="ops-card__kicker">Backend API</p>
                <h3>${formatNumber(endpoints.length)} monitored routes</h3>
              </div>
              <span class="ops-pill ${metrics?.error_rate > 5 ? 'unhealthy' : metrics?.error_rate > 0 ? 'degraded' : 'healthy'}">
                ${metrics?.synthetic === true ? 'Request ledger unavailable' : `${(100 - Number(metrics?.error_rate || 0)).toFixed(1)}% success`}
              </span>
            </div>
            ${renderStatusBar(endpointSummary)}
            ${renderMicroBarList(
              [...endpoints].sort(
                (a, b) => Number(b.avg_response_time_ms || 0) - Number(a.avg_response_time_ms || 0)
              ),
              'avg_response_time_ms',
              'path',
              {
                limit: 5,
                tone: 'blue',
                meta: item => `${Number(item.avg_response_time_ms || 0).toFixed(0)}ms`,
              }
            )}
          </article>

          <article class="ops-card">
            <div class="ops-card__header">
              <div>
                <p class="ops-card__kicker">Provider APIs</p>
                <h3>${formatNumber(providerSummary.total)} live dependencies</h3>
              </div>
              <span class="ops-pill ${providerSummary.unhealthy ? 'unhealthy' : providerSummary.degraded ? 'degraded' : 'healthy'}">
                ${providerSummary.healthy}/${providerSummary.total || 0} healthy
              </span>
            </div>
            ${renderStatusBar(providerSummary)}
            <div class="ops-chip-grid">
              ${providerItems
                .slice(0, 8)
                .map(
                  item =>
                    `<span class="ops-chip ${normalizeHealthStatus(item.status)}">${escapeHtml(item.name || 'Provider')}</span>`
                )
                .join('')}
            </div>
          </article>

          <article class="ops-card">
            <div class="ops-card__header">
              <div>
                <p class="ops-card__kicker">Private Integrations</p>
                <h3>OAuth readiness</h3>
              </div>
              <span class="ops-pill ${oauthSummary.unhealthy ? 'unhealthy' : oauthSummary.degraded ? 'degraded' : 'healthy'}">
                ${oauthSummary.healthy}/${oauthSummary.total || 0} connected
              </span>
            </div>
            <div class="ops-list">
              ${oauthItems
                .map(
                  item => `
                    <div class="ops-list-row">
                      <span><i class="${normalizeHealthStatus(item.status)}"></i>${escapeHtml(item.name)}</span>
                      <strong>${escapeHtml(item.meta)}</strong>
                    </div>
                  `
                )
                .join('')}
            </div>
          </article>

          <article class="ops-card">
            <div class="ops-card__header">
              <div>
                <p class="ops-card__kicker">Deployment Surfaces</p>
                <h3>Hosting and edge services</h3>
              </div>
              <span class="ops-pill ${deploymentSummary.unhealthy ? 'unhealthy' : deploymentSummary.degraded ? 'degraded' : 'healthy'}">
                ${deploymentSummary.healthy}/${deploymentSummary.total || 0} online
              </span>
            </div>
            ${renderStatusBar(deploymentSummary)}
            <div class="ops-list compact">
              ${hostingItems
                .map(
                  item => `
                    <div class="ops-list-row">
                      <span><i class="${normalizeHealthStatus(item.status)}"></i>${escapeHtml(item.name || 'Surface')}</span>
                      <strong>${escapeHtml(item.metric_value || item.metric_label || item.status || '--')}</strong>
                    </div>
                  `
                )
                .join('')}
            </div>
          </article>

          <article class="ops-card">
            <div class="ops-card__header">
              <div>
                <p class="ops-card__kicker">Runtime Config</p>
                <h3>${escapeHtml(runtime.environment || status?.environment || 'local')}</h3>
              </div>
              <span class="ops-pill ${configuredEnvCount === envKeys.length ? 'healthy' : 'degraded'}">
                ${configuredEnvCount}/${envKeys.length || 0} env
              </span>
            </div>
            <div class="ops-stat-grid">
              <div><span>Platform</span><strong>${escapeHtml(runtime.platform || 'local')}</strong></div>
              <div><span>Region</span><strong>${escapeHtml(runtime.region || 'unknown')}</strong></div>
              <div><span>Version</span><strong>${escapeHtml(runtime.version || status?.version || 'unknown')}</strong></div>
              <div><span>Origins</span><strong>${formatNumber(Object.keys(runtime.public_origins || {}).length)}</strong></div>
            </div>
          </article>

          <article class="ops-card">
            <div class="ops-card__header">
              <div>
                <p class="ops-card__kicker">Resource Load</p>
                <h3>Container telemetry</h3>
              </div>
              <span class="ops-pill ${latestMemory && latestMemory > 85 ? 'degraded' : 'healthy'}">
                ${realTime ? 'Live' : 'Waiting'}
              </span>
            </div>
            <div class="ops-stat-grid">
              <div><span>CPU</span><strong>${latestCpu == null ? '--' : `${latestCpu.toFixed(1)}%`}</strong></div>
              <div><span>Memory</span><strong>${latestMemory == null ? '--' : `${latestMemory.toFixed(1)}%`}</strong></div>
              <div><span>RPS</span><strong>${Number(realTime?.requests_per_second || 0).toFixed(2)}</strong></div>
              <div><span>Avg API</span><strong>${avgLatency == null ? '--' : `${avgLatency.toFixed(0)}ms`}</strong></div>
            </div>
          </article>

          <article class="ops-card">
            <div class="ops-card__header">
              <div>
                <p class="ops-card__kicker">Security Gate</p>
                <h3>Access controls</h3>
              </div>
              <span class="ops-pill ${securityEvents || suspiciousClients ? 'degraded' : 'healthy'}">
                ${securityEvents || suspiciousClients ? 'Review' : 'Clear'}
              </span>
            </div>
            <div class="ops-stat-grid">
              <div><span>Events</span><strong>${formatNumber(securityEvents)}</strong></div>
              <div><span>Suspicious</span><strong>${formatNumber(suspiciousClients)}</strong></div>
              <div><span>Rate limits</span><strong>${formatNumber(Object.keys(secData?.rate_limits || {}).length)}</strong></div>
              <div><span>Platform checks</span><strong>${formatNumber(platformItems.length)}</strong></div>
            </div>
          </article>

          <article class="ops-card">
            <div class="ops-card__header">
              <div>
                <p class="ops-card__kicker">AI + Usage</p>
                <h3>OpenRouter telemetry</h3>
              </div>
              <span class="ops-pill ${modelCount ? 'healthy' : 'unknown'}">${modelCount || 0} models</span>
            </div>
            <div class="ops-stat-grid">
              <div><span>Requests</span><strong>${formatNumber(aiRequests)}</strong></div>
              <div><span>Tokens</span><strong>${formatNumber(tokenTotal)}</strong></div>
              <div><span>Errors</span><strong>${formatNumber(aiData?.openrouter_errors || 0)}</strong></div>
              <div><span>Queue</span><strong>${formatNumber(aiData?.queue_depth || 0)}</strong></div>
            </div>
          </article>
        `;
}

function mergeMonitorSnapshot(patch) {
  if (!patch || typeof patch !== 'object') return;
  lastMonitorSnapshot = {
    ...lastMonitorSnapshot,
    ...patch,
  };
}

function refreshControlCenterFromSnapshot() {
  const snapshot = lastMonitorSnapshot;
  if (!snapshot) return;

  renderOverallStatus(
    snapshot.health,
    snapshot.integrations,
    snapshot.hosting,
    snapshot.portfolioCatalog
  );
  renderSummary(
    snapshot.status,
    snapshot.metrics,
    snapshot.health,
    snapshot.integrations,
    snapshot.hosting
  );
  renderBackendSystemDashboard(snapshot);
}

function setButtonLoading(btnSelector, isLoading, loadingText = '', { keepFocus = false } = {}) {
  const btn = document.querySelector(btnSelector);
  if (!btn) return;

  if (keepFocus) btn.setAttribute('aria-disabled', String(isLoading));
  else btn.disabled = isLoading;
  const icon = btn.querySelector('i');
  const textSpan = btn.querySelector('span') || btn;

  if (isLoading) {
    btn.dataset.originalIcon = icon ? icon.className : '';
    btn.dataset.originalText = textSpan.textContent;

    if (icon) icon.className = 'fas fa-spinner btn-loader';
    if (textSpan !== btn && loadingText) textSpan.textContent = loadingText;
  } else {
    if (icon) icon.className = btn.dataset.originalIcon || '';
    if (textSpan !== btn) textSpan.textContent = btn.dataset.originalText || '';
  }
}

async function checkExternalApis() {
  setButtonLoading('#btn-refresh-providers', true, 'Refreshing...');
  showToast('Checking provider APIs...', 'info');
  const integrations = await fetchExternalServices();
  renderExternalServices(integrations);
  if (integrations) {
    mergeMonitorSnapshot({ integrations });
    refreshControlCenterFromSnapshot();
  }
  showToast('Provider APIs updated', integrations ? 'success' : 'error');
  setButtonLoading('#btn-refresh-providers', false);
}

async function refreshHostingSurfaces() {
  setButtonLoading('#btn-refresh-surfaces', true, 'Refreshing...');
  showToast('Checking deployment surfaces...', 'info');
  const [hosting, status] = await Promise.all([fetchHostingSurfaces(), fetchStatus()]);
  // Hosting payload has no runtime — keep runtime card from status.
  if (status) renderRuntimeSnapshot(status);
  renderDeploymentSurfaces(hosting);
  if (hosting || status) {
    mergeMonitorSnapshot({ hosting, status });
    refreshControlCenterFromSnapshot();
  }
  showToast('Deployment surfaces updated', hosting ? 'success' : 'error');
  setButtonLoading('#btn-refresh-surfaces', false);
}

async function fetchRealTimeMetrics() {
  return fetchMonitorJson('/api/monitor/real-time', 'Real-time metrics');
}

// Health can be refreshed independently while the other panels are loading.
let healthRequestId = 0;
let pendingManualHealth = null;
let retryHealthDiscovery = false;
let refreshInFlight = null;
let diagnosticsLoaded = false;
function refreshData(options = {}) {
  if (refreshInFlight) return refreshInFlight;
  const button = document.querySelector('.status-refresh');
  if (button) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  }
  refreshInFlight = performRefreshData(options).finally(() => {
    refreshInFlight = null;
    if (button) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  });
  return refreshInFlight;
}

async function performRefreshData(options = {}) {
  const silent = options.silent === true;
  if (!silent) {
    showToast('Refreshing data...', 'info');
    setButtonLoading('.control-center-actions button:first-child', true, 'Refreshing...');
  }
  const healthAtStart = healthRequestId;
  const historyRequest = refreshPersistentHistory();
  const { probe } = await ensureApiOrigin({ force: true });
  renderPublicStatus(probe);
  await historyRequest;
  if (document.getElementById('tab-status')?.getAttribute('aria-selected') === 'true') {
    if (!silent) {
      showToast(
        probe ? 'Status refreshed' : 'Monitoring data unavailable',
        probe ? 'success' : 'error'
      );
      setButtonLoading('.control-center-actions button:first-child', false);
    }
    return;
  }
  diagnosticsLoaded = true;
  const edgeBanner = document.getElementById('edge-api-banner');
  if (edgeBanner) {
    const currentHost = window.location.hostname || '';
    const isStaticSite = isStaticMirrorHost(currentHost);
    let isWorkersDev = false;
    try {
      if (apiOrigin) {
        const parsedOrigin = new URL(apiOrigin, window.location.origin);
        isWorkersDev =
          parsedOrigin.hostname === 'workers.dev' || parsedOrigin.hostname.endsWith('.workers.dev');
      }
    } catch {
      isWorkersDev = false;
    }
    const onEdge = isWorkersDev || isStaticSite;
    edgeBanner.hidden = !onEdge;
  }

  // A manual check started during discovery or history loading takes precedence.
  const requestId = healthAtStart === healthRequestId ? ++healthRequestId : null;
  const healthPromise =
    requestId === null
      ? Promise.resolve(null)
      : fetchHealth().then(h => {
          if (requestId === healthRequestId) {
            retryHealthDiscovery = !h?.checks.length;
            if (h) renderHealthChecks(h);
          }
          return h;
        });
  const metricsPromise = fetchMetrics().then(m => {
    if (m) {
      renderMetrics(m);
      renderOverview(m);
    }
    return m;
  });

  const [
    fetchedHealth,
    metrics,
    integrations,
    oauthStatus,
    platformHealth,
    status,
    docs,
    hosting,
    realTime,
    secData,
    aiData,
    portfolioCatalog,
  ] = await Promise.all([
    healthPromise,
    metricsPromise,
    fetchExternalServices(),
    fetchIntegrationsStatus(),
    fetchPlatformHealth(),
    Promise.resolve(probe),
    fetchMonitorDocs(),
    fetchHostingSurfaces(),
    fetchRealTimeMetrics(),
    fetchSecurity(),
    fetchAIMetrics(),
    fetchPortfolioCatalog(),
    fetchEvents(),
  ]);

  // A manual check may have finished while Promise.all awaited other panels.
  const health = requestId === healthRequestId ? fetchedHealth : lastMonitorSnapshot?.health;
  lastRefreshIso = new Date().toISOString();
  lastMonitorSnapshot = {
    health,
    metrics,
    integrations,
    oauthStatus,
    platformHealth,
    status,
    hosting,
    realTime,
    secData,
    aiData,
    portfolioCatalog,
  };

  if (pendingManualHealth !== healthRequestId) renderHealthChecks(health);
  renderMetrics(metrics);
  renderOverview(metrics);
  renderExternalServices(integrations);
  renderIntegrationsPanel(oauthStatus);
  renderPlatformHealthMatrix(platformHealth);
  renderPortfolioCatalog(portfolioCatalog);
  scrollToIntegrationsIfRequested();
  renderRuntimeSnapshot(status || hosting);
  renderDeploymentSurfaces(hosting);
  renderOverallStatus(health, integrations, hosting, portfolioCatalog);
  renderSummary(status, metrics, health, integrations, hosting);
  renderBackendSystemDashboard({
    health,
    metrics,
    integrations,
    oauthStatus,
    platformHealth,
    status,
    hosting,
    realTime,
    secData,
    aiData,
  });
  renderMonitorDocs(docs);
  renderAIMetrics(aiData);
  renderEngineeringBenchmarks(metrics, realTime);
  initTerminalConsole();
  applyClientSideLogFiltering();

  const refreshNote = document.getElementById('monitor-refresh-note');
  if (refreshNote) {
    refreshNote.textContent = monitorApiAvailable
      ? `Updated ${formatLocalTime(lastRefreshIso)} · auto-refresh every 30s`
      : 'Monitor API unavailable · retrying every 30s';
  }

  if (realTime) {
    drawLatencyChart(realTime.response_time_trend);
    renderResourceMeters(realTime);
  }

  if (secData) {
    renderSecurityAudit(secData);
  }

  if (!silent) {
    showToast(
      monitorApiAvailable ? 'Data refreshed' : 'Monitor API unavailable',
      monitorApiAvailable ? 'success' : 'error'
    );
    setButtonLoading('.control-center-actions button:first-child', false);
  }
}

async function runHealthChecks() {
  const selector = '#btn-run-health-checks';
  if (document.querySelector(selector)?.getAttribute('aria-disabled') === 'true') return;
  setButtonLoading(selector, true, 'Checking...', { keepFocus: true });
  showToast('Running health checks...', 'info');
  const requestId = ++healthRequestId;
  pendingManualHealth = requestId;
  mergeMonitorSnapshot({ health: null });
  document.getElementById('health-checks').textContent = 'Checking health…';
  try {
    // A successful probe can outlive the endpoint it selected.
    if (!monitorApiAvailable || retryHealthDiscovery) await ensureApiOrigin({ force: true });
    if (requestId !== healthRequestId) return;
    const health = await fetchHealth();
    if (requestId !== healthRequestId) return;
    retryHealthDiscovery = !health?.checks.length;
    renderHealthChecks(health);
    mergeMonitorSnapshot({ health });
    refreshControlCenterFromSnapshot();
    if (health?.checks.length) {
      showToast('Health checks complete', 'success');
    } else {
      showToast('Health checks failed', 'error');
    }
  } finally {
    pendingManualHealth = null;
    setButtonLoading(selector, false, '', { keepFocus: true });
  }
}

function selectLogTab(button) {
  const tabs = document.querySelectorAll('.log-tab-btn');
  tabs.forEach(t => t.classList.remove('active'));

  button.classList.add('active');
  currentActiveFilterTab = button.getAttribute('data-filter') || '';

  // Sync with hidden select dropdown to keep compatibility
  document.getElementById('event-filter').value = currentActiveFilterTab;

  applyClientSideLogFiltering();
}

function handleLogFilterChange() {
  applyClientSideLogFiltering();
}

function applyClientSideLogFiltering() {
  const query = document.getElementById('log-search-input').value.toLowerCase().trim();
  let filtered = cachedEventsList;

  if (currentActiveFilterTab) {
    filtered = filtered.filter(e => e.type === currentActiveFilterTab);
  }

  if (query) {
    filtered = filtered.filter(e => {
      const messageMatch = (e.message || '').toLowerCase().includes(query);
      const sourceMatch = (e.source || '').toLowerCase().includes(query);
      const ipMatch = (e.details?.ip || e.details?.client_ip || '').toLowerCase().includes(query);
      return messageMatch || sourceMatch || ipMatch;
    });
  }

  renderEvents(filtered);
}

async function filterEvents() {
  const filter = document.getElementById('event-filter').value;
  const tabs = document.querySelectorAll('.log-tab-btn');
  tabs.forEach(t => {
    if ((t.getAttribute('data-filter') || '') === filter) {
      t.classList.add('active');
    } else {
      t.classList.remove('active');
    }
  });
  currentActiveFilterTab = filter;
  applyClientSideLogFiltering();
}

async function clearResolved() {
  setButtonLoading('#btn-clear-resolved', true, 'Clearing...');
  const unresolved = cachedEventsList.filter(e => !e.resolved);
  const clearedCount = cachedEventsList.length - unresolved.length;
  cachedEventsList = unresolved;
  applyClientSideLogFiltering();
  showToast(
    clearedCount > 0
      ? `Cleared ${clearedCount} resolved event${clearedCount === 1 ? '' : 's'}`
      : 'No resolved events to clear',
    'success'
  );
  setButtonLoading('#btn-clear-resolved', false);
}

function exportMetrics() {
  fetchMetrics().then(data => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `metrics-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Metrics exported', 'success');
  });
}

// ========================================
// CLIENT-SIDE LATENCY PROBES
// ========================================
const PROBE_TARGETS = [
  {
    name: 'Edge API Health',
    url: 'https://assistme-chat.mangeshraut712.workers.dev/api/health',
    type: 'api',
  },
  {
    name: 'Edge Monitor Status',
    url: 'https://assistme-chat.mangeshraut712.workers.dev/api/monitor/status',
    type: 'api',
  },
  {
    name: 'AssistMe Chat Health',
    url: 'https://assistme-chat.mangeshraut712.workers.dev/api/chat/health',
    type: 'api',
  },
  {
    name: 'GitHub Pages Homepage',
    url: 'https://mangeshraut712.github.io/mangeshrautarchive/',
    type: 'page',
  },
  {
    name: 'Engineering /systems',
    url: 'https://mangeshraut712.github.io/mangeshrautarchive/systems.html',
    type: 'page',
  },
  {
    name: 'Travel atlas',
    url: 'https://mangeshraut712.github.io/mangeshrautarchive/travel.html',
    type: 'page',
  },
  {
    name: 'Uses',
    url: 'https://mangeshraut712.github.io/mangeshrautarchive/uses.html',
    type: 'page',
  },
  {
    name: 'System monitor page',
    url: 'https://mangeshraut712.github.io/mangeshrautarchive/monitor.html',
    type: 'page',
  },
  {
    name: 'Edge Worker root',
    url: 'https://assistme-chat.mangeshraut712.workers.dev/',
    type: 'api',
  },
  {
    name: 'GitHub Pages mirror',
    url: 'https://mangeshraut712.github.io/mangeshrautarchive/',
    type: 'page',
  },
  {
    name: 'GitHub Pages build-config',
    url: 'https://mangeshraut712.github.io/mangeshrautarchive/build-config.json',
    type: 'api',
  },
  {
    name: 'GitHub API (repo)',
    url: 'https://api.github.com/repos/mangeshraut712/mangeshraut712.github.io',
    type: 'api',
  },
  { name: 'OpenRouter models', url: 'https://openrouter.ai/api/v1/models', type: 'api' },
];

async function probeLatency(target) {
  const start = performance.now();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const isPageProbe = target.type === 'page';
    const res = await fetch(target.url, {
      method: isPageProbe ? 'HEAD' : 'GET',
      mode: isPageProbe ? 'no-cors' : 'cors',
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);
    const latency = Math.round(performance.now() - start);
    if (res.type === 'opaque') {
      return {
        ...target,
        latency,
        status: 'healthy',
        message: 'Reachable',
      };
    }

    return {
      ...target,
      latency,
      status: res.ok ? 'healthy' : 'degraded',
      httpStatus: res.status,
    };
  } catch (e) {
    const latency = Math.round(performance.now() - start);
    if (e.name === 'AbortError') {
      return { ...target, latency, status: 'unhealthy', message: 'Timeout (>8s)' };
    }
    if (target.type === 'api' && latency < 7000) {
      return {
        ...target,
        latency,
        status: 'degraded',
        message: 'CORS blocked (server reachable)',
      };
    }
    return { ...target, latency, status: 'unhealthy', message: e.message || 'Unreachable' };
  }
}

async function runClientProbes() {
  setButtonLoading('#btn-run-probes', true, 'Probing...');
  const container = document.getElementById('client-probes');
  container.innerHTML = `<div class="empty-state"><i class="fas fa-spinner fa-spin"></i><h3>Probing ${PROBE_TARGETS.length} surfaces...</h3></div>`;
  showToast('Running latency probes...', 'info');

  const results = await Promise.all(PROBE_TARGETS.map(probeLatency));
  container.innerHTML = results
    .map(r => {
      const msg = r.message || (r.httpStatus ? `HTTP ${r.httpStatus}` : 'OK');
      const tone = statusBadgeClass(r.status);
      const latencyClass = r.latency < 300 ? 'fast' : r.latency < 1000 ? 'medium' : 'slow';
      const latencyPercent = Math.min((Number(r.latency) || 0) / 3000, 1) * 100;
      return `
            <div class="health-item ${tone}">
              <div class="health-item-left">
                <div class="health-status-icon ${tone}"><i class="fas fa-${getStatusIcon(tone)}" aria-hidden="true"></i></div>
                <div class="health-info">
                  <h3>${escapeHtml(r.name)}</h3>
                  <p>${escapeHtml(msg)}</p>
                  <a class="health-inline-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">Open target</a>
                </div>
              </div>
              <div class="health-metrics">
                <div class="health-metric">
                  <div class="health-metric-value">${escapeHtml(String(r.latency))}ms</div>
                  <div class="health-metric-label">Latency</div>
                  <div class="response-time">
                    <div class="response-time-bar">
                      <div class="response-time-fill ${latencyClass}" style="--bar-width: ${latencyPercent}%"></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>`;
    })
    .join('');
  showToast('Latency probes complete', 'success');
  setButtonLoading('#btn-run-probes', false);
  const down = results.filter(r => r.status === 'unhealthy').length;
  if (down > 0) {
    showToast(`${down} client probe(s) unhealthy`, 'error');
  }
}

// ========================================
// SECURITY AUDIT
// ========================================
async function fetchSecurity() {
  try {
    await ensureApiOrigin();
    if (!monitorApiAvailable) throw new Error(monitorApiIssue || 'Monitor API unavailable');
    const res = await fetch(buildApiUrl('/api/monitor/security'), {
      cache: 'no-store',
      signal: AbortSignal.timeout(MONITOR_API_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return null;
  }
}

function renderSecurityAudit(secData) {
  const threatsLog = document.getElementById('security-threats-log');
  const limitsContainer = document.getElementById('rate-limits-container');

  if (!secData) {
    threatsLog.innerHTML = `
            <div class="empty-state compact empty-state--compact-pad">
              <i class="fas fa-shield-halved icon-accent-yellow"></i>
              <h3>Security audit unavailable</h3>
              <p>Check backend API connectivity.</p>
            </div>`;
    limitsContainer.innerHTML = '';
    return;
  }

  // Render suspicious threats log
  const events = secData.security_events || [];
  const edgeSecurity =
    secData.mode === 'edge_unavailable' ||
    secData.synthetic ||
    String(secData.host || '').includes('cloudflare');
  if (events.length === 0) {
    threatsLog.innerHTML = edgeSecurity
      ? `
            <div class="empty-state compact empty-state--compact-pad">
              <i class="fas fa-cloud icon-accent-yellow"></i>
              <h3>Security feed unavailable on edge</h3>
              <p>${escapeHtml(secData.message || 'FastAPI security telemetry is offline on GitHub Pages.')}</p>
            </div>`
      : `
            <div class="empty-state compact empty-state--compact-pad">
              <i class="fas fa-shield-halved icon-accent-green"></i>
              <h3>No security threats detected</h3>
              <p>Environment is safe</p>
            </div>`;
  } else {
    threatsLog.innerHTML = [...events]
      .reverse()
      .map(e => {
        const timeAgo = formatTimeAgo(e.timestamp);
        return `
              <div class="security-log-row">
                <span class="security-severity ${e.severity || 'low'}">${e.severity || 'low'}</span>
                <div>
                  <div class="security-threat-title">${escapeHtml(e.event)}</div>
                  <div class="security-threat-path">${escapeHtml(e.method)} ${escapeHtml(e.path)} (from ${escapeHtml(e.ip)})</div>
                </div>
                <div class="security-time">${timeAgo}</div>
              </div>
            `;
      })
      .join('');
  }

  // Render rate limit buckets and suspicious IPs
  let limitHtml = '<div class="rate-limits-list">';
  const rateLimits = secData.rate_limits || {};
  const suspiciousIps = secData.suspicious_ips || [];

  if (Object.keys(rateLimits).length === 0 && suspiciousIps.length === 0) {
    limitsContainer.innerHTML = `
            <div class="empty-state compact empty-state--compact-pad">
              <i class="fas fa-gauge"></i>
              <h3>No active rate limit pressure</h3>
              <p>All client IP budgets are clear.</p>
            </div>`;
    return;
  }

  if (Object.keys(rateLimits).length > 0) {
    limitHtml += '<p class="rate-limit-title">Active IP Request Budgets</p>';
    for (const [ip, data] of Object.entries(rateLimits)) {
      const isCritical = data.remaining === 0;
      const percent = Math.min((data.count / data.limit) * 100, 100);
      limitHtml += `
              <div class="rate-limit-item">
                <div class="rate-limit-body">
                  <div class="rate-limit-header">
                    <span class="rate-limit-ip">${escapeHtml(ip)}</span>
                    <span class="rate-limit-usage ${isCritical ? 'critical' : ''} rate-limit-usage-label">
                      ${data.count}/${data.limit} req
                    </span>
                  </div>
                  <div class="resource-bar-track rate-limit-bar-track">
                    <div class="resource-bar-fill ${percent > 85 ? 'error' : percent > 55 ? 'warning' : 'normal'} rate-limit-bar-fill" style="--bar-width: ${percent}%"></div>
                  </div>
                  <div class="rate-limit-footer">
                    <span>Budget Consumed</span>
                    <span>Resets in ${data.reset_seconds}s</span>
                  </div>
                </div>
              </div>
            `;
    }
  }

  if (suspiciousIps.length > 0) {
    limitHtml +=
      '<p class="rate-limit-title rate-limit-title--spaced">Blocked / Suspicious Hosts</p>';
    suspiciousIps.forEach(ip => {
      limitHtml += `
              <div class="rate-limit-item rate-limit-item--flagged">
                <div class="rate-limit-flagged-row">
                  <i class="fas fa-ban icon-accent-red"></i>
                  <span class="rate-limit-ip icon-accent-red">${escapeHtml(ip)}</span>
                </div>
                <span class="rate-limit-flagged-badge">Flagged</span>
              </div>
            `;
    });
  }

  limitHtml += '</div>';
  limitsContainer.innerHTML = limitHtml;
}

async function refreshSecurity() {
  setButtonLoading('#btn-refresh-security', true, 'Auditing...');
  showToast('Running security audit...', 'info');
  const data = await fetchSecurity();
  renderSecurityAudit(data);
  if (data) {
    mergeMonitorSnapshot({ secData: data });
    refreshControlCenterFromSnapshot();
  }
  showToast(data ? 'Security audit complete' : 'Security audit failed', data ? 'success' : 'error');
  setButtonLoading('#btn-refresh-security', false);
}

// ========================================
// SVG CHART & RESOURCE METERS RENDERING
// ========================================
function drawLatencyChart(trendData) {
  const gridGroup = document.getElementById('chart-grid-group');
  const areaPath = document.getElementById('chart-area-path');
  const linePath = document.getElementById('chart-line-path');
  const nodesGroup = document.getElementById('chart-nodes-group');

  if (!trendData || trendData.length === 0) {
    if (linePath) linePath.setAttribute('d', '');
    if (areaPath) areaPath.setAttribute('d', '');
    if (gridGroup) gridGroup.innerHTML = '';
    if (nodesGroup) nodesGroup.innerHTML = '';
    return;
  }

  const width = 800;
  const height = 180;
  const paddingLeft = 50;
  const paddingRight = 30;
  const paddingTop = 20;
  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop;

  const values = trendData.map(d => Number(d.value || 0));
  const maxVal = Math.max(...values, 200);
  const minVal = 0;

  let gridHtml = '';
  const yTicks = 4;
  for (let i = 0; i <= yTicks; i++) {
    const val = Math.round(minVal + (maxVal - minVal) * (i / yTicks));
    const y = height - (i / yTicks) * chartHeight;
    gridHtml += `
            <line class="chart-grid-line" x1="${paddingLeft}" y1="${y}" x2="${width - paddingRight}" y2="${y}"></line>
            <text class="chart-axis-text" x="${paddingLeft - 10}" y="${y + 4}" text-anchor="end">${val}ms</text>
          `;
  }

  const points = trendData.map((d, index) => {
    const x = paddingLeft + (index / (trendData.length - 1)) * chartWidth;
    const pct = (d.value - minVal) / (maxVal - minVal);
    const y = height - pct * chartHeight;
    return { x, y, data: d };
  });

  let lineD = '';
  let areaD = `M ${points[0].x} ${height} `;

  points.forEach((p, index) => {
    if (index === 0) {
      lineD += `M ${p.x} ${p.y} `;
    } else {
      lineD += `L ${p.x} ${p.y} `;
    }
    areaD += `L ${p.x} ${p.y} `;
  });

  areaD += `L ${points[points.length - 1].x} ${height} Z`;

  if (linePath) linePath.setAttribute('d', lineD);
  if (areaPath) areaPath.setAttribute('d', areaD);

  let nodesHtml = '';
  points.forEach(p => {
    nodesHtml += `
            <circle class="chart-data-node" cx="${p.x}" cy="${p.y}" r="4.5" 
              onmouseenter="showChartTooltip(event, ${p.x}, ${p.y}, '${escapeHtml(p.data.path || '')}', ${p.data.value}, '${escapeHtml(p.data.timestamp || '')}')"
              onmouseleave="hideChartTooltip()">
            </circle>
          `;
  });

  if (points.length >= 2) {
    const firstTime = formatChartTime(points[0].data.timestamp);
    const lastTime = formatChartTime(points[points.length - 1].data.timestamp);
    gridHtml += `
            <text class="chart-axis-text" x="${paddingLeft}" y="${height + 25}" text-anchor="start">${firstTime}</text>
            <text class="chart-axis-text" x="${width - paddingRight}" y="${height + 25}" text-anchor="end">${lastTime}</text>
          `;
  }

  if (gridGroup) gridGroup.innerHTML = gridHtml;
  if (nodesGroup) nodesGroup.innerHTML = nodesHtml;
}

function formatChartTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function showChartTooltip(event, x, y, path, value, timestamp) {
  const tooltip = document.getElementById('chart-tooltip');
  const container = document.querySelector('.chart-container');
  if (!tooltip || !container) return;

  const rect = container.getBoundingClientRect();
  const svgWidth = 800;
  const relativeX = (x / svgWidth) * rect.width;

  const d = new Date(timestamp);
  const timeStr = d.toLocaleTimeString();

  tooltip.innerHTML = `
          <div class="chart-tooltip-time">${path} @ ${timeStr}</div>
          <div class="chart-tooltip-value">${value.toFixed(1)}ms</div>
        `;

  tooltip.style.left = `${relativeX}px`;
  tooltip.style.top = `${(y / 220) * rect.height}px`;
  tooltip.classList.add('visible');
}

function hideChartTooltip() {
  const tooltip = document.getElementById('chart-tooltip');
  if (tooltip) tooltip.classList.remove('visible');
}

function renderResourceMeters(realTimeData) {
  const cpuRaw = realTimeData?.cpu_percent ?? realTimeData?.cpu_trend?.slice(-1)[0]?.value;
  const memRaw = realTimeData?.memory_percent ?? realTimeData?.memory_trend?.slice(-1)[0]?.value;
  const edgeUnavailable =
    realTimeData?.mode === 'edge_summary' ||
    realTimeData?.synthetic ||
    String(realTimeData?.host || '').includes('cloudflare');
  const cpuVal = typeof cpuRaw === 'number' ? cpuRaw : null;
  const memVal = typeof memRaw === 'number' ? memRaw : null;
  const rpsVal = realTimeData?.requests_per_second ?? 0.0;

  const cpuValEl = document.getElementById('resource-cpu-value');
  if (cpuValEl) {
    cpuValEl.textContent =
      cpuVal == null ? (edgeUnavailable ? 'n/a (edge)' : '—') : `${cpuVal.toFixed(1)}%`;
  }
  const cpuFill = document.getElementById('resource-cpu-fill');
  if (cpuFill) {
    cpuFill.style.width = `${cpuVal == null ? 0 : cpuVal}%`;
    cpuFill.className = `resource-bar-fill ${
      cpuVal == null ? 'normal' : cpuVal < 60 ? 'normal' : cpuVal < 85 ? 'warning' : 'critical'
    }`;
  }

  const memValEl = document.getElementById('resource-memory-value');
  if (memValEl) {
    memValEl.textContent =
      memVal == null ? (edgeUnavailable ? 'n/a (edge)' : '—') : `${memVal.toFixed(1)}%`;
  }
  const memFill = document.getElementById('resource-memory-fill');
  if (memFill) {
    memFill.style.width = `${memVal == null ? 0 : memVal}%`;
    memFill.className = `resource-bar-fill ${
      memVal == null ? 'normal' : memVal < 70 ? 'normal' : memVal < 90 ? 'warning' : 'critical'
    }`;
  }

  const trafficValEl = document.getElementById('resource-traffic-value');
  if (trafficValEl) {
    trafficValEl.textContent = edgeUnavailable
      ? 'n/a (edge)'
      : `${Number(rpsVal || 0).toFixed(2)} req/sec`;
  }
  const trafficFill = document.getElementById('resource-traffic-fill');
  if (trafficFill) {
    const trafficPct = edgeUnavailable ? 0 : Math.min((rpsVal / 5) * 100, 100);
    trafficFill.style.width = `${trafficPct}%`;
    trafficFill.className = `resource-bar-fill ${
      edgeUnavailable ? 'normal' : rpsVal < 2 ? 'normal' : rpsVal < 4 ? 'warning' : 'critical'
    }`;
  }
}

// ========================================
// AI METRICS
// ========================================
async function fetchAIMetrics() {
  try {
    await ensureApiOrigin();
    if (!monitorApiAvailable) throw new Error(monitorApiIssue || 'Monitor API unavailable');
    const res = await fetch(buildApiUrl('/api/monitor/ai-metrics'), {
      cache: 'no-store',
      signal: AbortSignal.timeout(MONITOR_API_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return null;
  }
}

function renderAiLatencySparkline(samples) {
  if (!Array.isArray(samples) || samples.length === 0) {
    return `
            <div class="ai-sparkline-empty-state">
              No latency metrics recorded yet.
            </div>`;
  }

  const points = samples.slice(-20).map(Number);
  const maxVal = Math.max(...points, 1000);
  const minVal = Math.min(...points, 0);
  const range = maxVal - minVal;

  const width = 300;
  const height = 80;

  const coords = points.map((p, idx) => {
    const x = (idx / (points.length - 1 || 1)) * width;
    const y = height - ((p - minVal) / (range || 1)) * height * 0.75 - height * 0.125;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const pathData = `M ${coords.join(' L ')}`;
  const areaData = `${pathData} L ${width},${height} L 0,${height} Z`;

  return `
          <svg viewBox="0 0 ${width} ${height}" class="ai-sparkline-svg">
            <defs>
              <linearGradient id="ai-spark-gradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="var(--accent-blue)" stop-opacity="0.3"></stop>
                <stop offset="100%" stop-color="var(--accent-blue)" stop-opacity="0.0"></stop>
              </linearGradient>
            </defs>
            <path d="${areaData}" fill="url(#ai-spark-gradient)"></path>
            <path d="${pathData}" fill="none" stroke="var(--accent-blue)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></path>
            ${points
              .map((p, idx) => {
                if (idx === points.length - 1) {
                  const [x, y] = coords[idx].split(',');
                  return `
                  <circle cx="${x}" cy="${y}" r="4.5" fill="var(--accent-blue)"></circle>
                  <circle cx="${x}" cy="${y}" r="8.5" fill="var(--accent-blue)" opacity="0.3" class="ping-circle"></circle>
                `;
                }
                return '';
              })
              .join('')}
          </svg>
        `;
}

function renderAIMetrics(data) {
  const container = document.getElementById('ai-metrics');
  if (!data) {
    container.innerHTML = `
            <div class="empty-state">
              <i class="fas fa-brain"></i>
              <h3>AI metrics unavailable</h3>
              <p>The API could not be reached. Try refreshing the service checks.</p>
            </div>`;
    return;
  }

  const edgeAi =
    data.mode === 'edge_unavailable' ||
    data.mode === 'edge_summary' ||
    String(apiOrigin || '').includes('workers.dev');
  const responseTimes = Array.isArray(data.ai_response_times) ? data.ai_response_times : [];
  const modelUsage = data.model_usage || {};
  const modelCount = Object.keys(modelUsage).length;
  const tokenUsage = data.token_usage || {};
  const hasLedger =
    responseTimes.length > 0 ||
    modelCount > 0 ||
    Number(tokenUsage.input || 0) > 0 ||
    Number(tokenUsage.output || 0) > 0;

  if (edgeAi && !hasLedger) {
    const orReady = data.openrouter_configured === true;
    container.innerHTML = `
            <div class="empty-state">
              <i class="fas fa-brain"></i>
              <h3>AI token ledger is FastAPI-only</h3>
              <p>${escapeHtml(
                data.message ||
                  'Edge reports OpenRouter readiness only — detailed latency/token samples stay on FastAPI.'
              )}</p>
              <p class="integration-meta">
                OpenRouter on Worker:
                <strong>${orReady ? 'configured' : 'missing (offline chat fallback)'}</strong>
              </p>
            </div>`;
    return;
  }

  const avgLatency =
    responseTimes.length > 0
      ? Math.round(
          responseTimes.reduce((sum, value) => sum + Number(value || 0), 0) / responseTimes.length
        )
      : null;

  container.innerHTML = `
          <div class="ai-metrics-dashboard">
            <!-- Latency Chart & History -->
            <div class="doc-card ai-metric-card">
              <div class="ai-metric-card-header">
                <div>
                  <p class="doc-card-kicker ai-metric-kicker">AI Inference Latency</p>
                  <h3 class="ai-metric-val-title">${avgLatency == null ? 'No samples' : `${avgLatency}ms`} <span class="ai-metric-label-suffix">avg</span></h3>
                </div>
                <div class="health-status-icon healthy"><i class="fas fa-gauge-high"></i></div>
              </div>
              <div class="ai-metric-sparkline-container">
                 ${renderAiLatencySparkline(responseTimes)}
              </div>
              <p class="ai-metric-footer-text">${responseTimes.length} samples tracked (100 max queue)</p>
            </div>

            <!-- Token Allocation & Usage -->
            <div class="doc-card ai-metric-card">
              <div class="ai-metric-card-header">
                <div>
                  <p class="doc-card-kicker ai-metric-kicker">Token Allocations</p>
                  <h3 class="ai-metric-val-title">${formatNumber(tokenUsage.input + tokenUsage.output)} <span class="ai-metric-label-suffix">total</span></h3>
                </div>
                <div class="health-status-icon healthy"><i class="fas fa-coins"></i></div>
              </div>
              
              <div class="ai-metric-tokens-container">
                <!-- Input Tokens Progress -->
                <div>
                  <div class="ai-metric-row">
                    <span class="font-medium">Input Tokens</span>
                    <span class="font-bold">${formatNumber(tokenUsage.input)}</span>
                  </div>
                  <div class="resource-bar-track ai-token-bar-track">
                    <div class="resource-bar-fill normal ai-token-bar-fill-input" style="--bar-width: ${Math.min((tokenUsage.input / 500000) * 100, 100)}%"></div>
                  </div>
                </div>
                <!-- Output Tokens Progress -->
                <div>
                  <div class="ai-metric-row">
                    <span class="font-medium">Output Tokens</span>
                    <span class="font-bold">${formatNumber(tokenUsage.output)}</span>
                  </div>
                  <div class="resource-bar-track ai-token-bar-track">
                    <div class="resource-bar-fill normal ai-token-bar-fill-output" style="--bar-width: ${Math.min((tokenUsage.output / 500000) * 100, 100)}%"></div>
                  </div>
                </div>
              </div>
              <p class="ai-metric-footer-text ai-metric-footer-text--spaced">Budget utilization against 500K token threshold</p>
            </div>

            <!-- Model & Provider Registry -->
            <div class="doc-card ai-metric-card">
              <div class="ai-metric-card-header">
                <div>
                  <p class="doc-card-kicker ai-metric-kicker">Active model registry</p>
                  <h3 class="ai-metric-val-title">${modelCount === 0 ? 'No models active' : `${modelCount} model${modelCount === 1 ? '' : 's'}`}</h3>
                </div>
                <div class="health-status-icon healthy"><i class="fas fa-robot"></i></div>
              </div>
              
              <div class="ai-metric-registry-container">
                ${
                  modelCount === 0
                    ? `<div class="ai-registry-empty">Waiting for conversation traffic...</div>`
                    : Object.entries(modelUsage)
                        .map(
                          ([model, count]) => `
                      <div class="ai-model-row">
                        <span class="ai-model-name">${escapeHtml(model)}</span>
                        <span class="font-bold text-accent-blue">${count} requests</span>
                      </div>
                    `
                        )
                        .join('')
                }
              </div>
              <div class="ai-metric-row ai-metric-row--spaced">
                <span>Total Provider Requests</span>
                <span class="font-bold">${formatNumber(data.openrouter_requests)}</span>
              </div>
            </div>
          </div>
        `;
}

async function refreshAIMetrics() {
  setButtonLoading('#btn-refresh-ai', true, 'Refreshing...');
  showToast('Fetching AI metrics...', 'info');
  const data = await fetchAIMetrics();
  renderAIMetrics(data);
  if (data) {
    mergeMonitorSnapshot({ aiData: data });
    refreshControlCenterFromSnapshot();
  }
  showToast(data ? 'AI metrics updated' : 'AI metrics failed', data ? 'success' : 'error');
  setButtonLoading('#btn-refresh-ai', false);
}

function renderEngineeringBenchmarks(_metrics, realTime) {
  const values = (realTime?.response_time_trend || [])
    .map(sample => Number(sample.value))
    .filter(value => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  for (const percentile of [50, 95, 99]) {
    const element = document.getElementById(`bench-p${percentile}`);
    if (element) {
      const index = Math.max(0, Math.ceil((percentile / 100) * values.length) - 1);
      element.textContent = values.length ? `${Math.round(values[index])}ms` : '—';
    }
  }
  const note = document.getElementById('benchmark-sample-note');
  if (note) {
    note.textContent = values.length
      ? `Latency percentiles from ${values.length} recent recorded request samples.`
      : 'Latency percentiles unavailable until request samples are recorded.';
  }
}

let terminalStreamPaused = false;
let terminalBound = false;

function initTerminalConsole() {
  if (terminalBound) return;
  terminalBound = true;

  const toggleBtn = document.getElementById('btn-toggle-terminal-stream');
  const clearBtn = document.getElementById('btn-clear-terminal-logs');
  const body = document.getElementById('terminal-body');

  toggleBtn?.addEventListener('click', () => {
    terminalStreamPaused = !terminalStreamPaused;
    toggleBtn.innerHTML = terminalStreamPaused
      ? '<i class="fas fa-play" aria-hidden="true"></i> Resume'
      : '<i class="fas fa-pause" aria-hidden="true"></i> Pause';
    showToast(terminalStreamPaused ? 'Terminal stream paused' : 'Terminal stream resumed', 'info');
  });

  clearBtn?.addEventListener('click', () => {
    if (body) {
      body.innerHTML =
        '<div class="terminal-line"><span class="terminal-tag tag-info">[SYSTEM]</span> Console cleared. Telemetry active.</div>';
    }
    showToast('Terminal logs cleared', 'info');
  });
}

function appendTerminalLog(message, type = 'info', source = 'SYSTEM') {
  if (terminalStreamPaused) return;
  const body = document.getElementById('terminal-body');
  if (!body) return;

  const timeStr = new Date().toLocaleTimeString('en-US', { hour12: false });
  const line = document.createElement('div');
  line.className = 'terminal-line';
  const tagClass =
    type === 'error'
      ? 'tag-error'
      : type === 'warning'
        ? 'tag-warning'
        : type === 'success'
          ? 'tag-success'
          : 'tag-info';
  line.innerHTML = `<span class="terminal-time">[${timeStr}]</span> <span class="terminal-tag ${tagClass}">[${escapeHtml(source)}]</span> ${escapeHtml(message)}`;

  body.appendChild(line);
  while (body.children.length > 50) {
    body.removeChild(body.children[0]);
  }
  body.scrollTop = body.scrollHeight;
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  const iconClass =
    type === 'success'
      ? 'toast-icon--success'
      : type === 'error'
        ? 'toast-icon--error'
        : 'toast-icon--info';
  const iconName =
    type === 'success' ? 'check-circle' : type === 'error' ? 'times-circle' : 'info-circle';
  toast.innerHTML = `
                <i class="fas fa-${iconName} ${iconClass}" aria-hidden="true"></i>
                <span>${message}</span>
            `;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 5000);
}

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
  monitorConfig = await loadPublicConfig();
  await ensureMonitorMetricsModule();
  bindMonitorDocsInteractions();
  const ownerTokenInput = document.getElementById('owner-admin-token');
  const ownerTokenButton = document.getElementById('btn-save-owner-token');
  if (ownerTokenInput) {
    ownerTokenInput.value = getOwnerAdminToken();
  }
  ownerTokenButton?.addEventListener('click', () => {
    saveOwnerAdminToken(ownerTokenInput?.value || '');
    showToast(
      getOwnerAdminToken()
        ? 'Owner admin token saved for this session'
        : 'Owner admin token cleared',
      getOwnerAdminToken() ? 'success' : 'info'
    );
  });
  refreshData({ silent: true });

  setInterval(expirePublicStatus, 10000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      expirePublicStatus();
      refreshData({ silent: true });
    }
  });

  // Auto-refresh every 30 seconds
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      refreshData({ silent: true });
    }
  }, 30000);
});

function initMonitorSectionRail() {
  const rail = document.querySelector('.monitor-section-rail');
  if (!rail) return;

  const links = rail.querySelectorAll('[data-section-link]');
  if (!links.length) return;

  const sectionMap = new Map();
  for (const link of links) {
    const href = link.getAttribute('href');
    const id = href ? href.slice(1) : '';
    if (id) sectionMap.set(id, link);
  }
  const sections = [];
  for (const id of sectionMap.keys()) {
    const el = document.getElementById(id);
    if (el) sections.push(el);
  }

  const setActive = id => {
    links.forEach(link => {
      const active = link.getAttribute('href') === `#${id}`;
      link.classList.toggle('is-active', active);
      link.setAttribute('aria-current', active ? 'true' : 'false');
      if (active && rail) {
        const railRect = rail.getBoundingClientRect();
        const linkRect = link.getBoundingClientRect();
        const offset = linkRect.left - railRect.left - railRect.width / 2 + linkRect.width / 2;
        rail.scrollTo({ left: rail.scrollLeft + offset, behavior: 'smooth' });
      }
    });
  };

  let isScrollingTo = null;
  let scrollTimeout = null;

  links.forEach(link => {
    link.addEventListener('click', event => {
      const href = link.getAttribute('href');
      if (!href?.startsWith('#')) return;
      const target = document.querySelector(href);
      if (!target) return;
      event.preventDefault();
      isScrollingTo = href.slice(1);
      setActive(isScrollingTo);
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (scrollTimeout) clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        isScrollingTo = null;
      }, 1000);
    });
  });

  if (!sections.length || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver(
    entries => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .reduce(
          (best, entry) =>
            !best || entry.intersectionRatio > best.intersectionRatio ? entry : best,
          null
        );
      if (!visible) return;
      if (isScrollingTo) {
        if (visible.target.id === isScrollingTo) {
          isScrollingTo = null;
        } else {
          return;
        }
      }
      setActive(visible.target.id);
    },
    {
      rootMargin: '-80px 0px -50% 0px',
      threshold: [0, 0.1, 0.25, 0.5, 0.75, 1],
    }
  );

  sections.forEach(section => observer.observe(section));
}

function initMonitorDashboardTabs() {
  const tabContainer = document.querySelector('.monitor-segmented-tabs');
  if (!tabContainer) return;

  const tabs = Array.from(tabContainer.querySelectorAll('.monitor-tab-btn'));
  const panels = Array.from(document.querySelectorAll('.monitor-tab-panel'));

  function activateTab(targetId, updateHash = true) {
    let activeTab = tabs.find(t => t.id === targetId || t.dataset.tabTarget === targetId);
    if (!activeTab && tabs.length) activeTab = tabs[0];
    if (!activeTab) return;

    tabs.forEach(tab => {
      const isMatch = tab === activeTab;
      tab.classList.toggle('is-active', isMatch);
      tab.setAttribute('aria-selected', isMatch ? 'true' : 'false');
      tab.tabIndex = isMatch ? 0 : -1;
    });

    const targetPanelId = activeTab.dataset.tabTarget;
    panels.forEach(panel => {
      if (targetPanelId === 'panel-all') {
        panel.hidden = false;
        panel.classList.add('is-active');
      } else {
        const isMatch = panel.id === targetPanelId;
        panel.hidden = !isMatch;
        panel.classList.toggle('is-active', isMatch);
      }
    });

    if (targetPanelId !== 'panel-status' && !diagnosticsLoaded && monitorConfig) {
      if (refreshInFlight)
        refreshInFlight.then(() => {
          if (!diagnosticsLoaded) refreshData({ silent: true });
        });
      else refreshData({ silent: true });
    }

    if (updateHash && targetPanelId) {
      const slug = targetPanelId.replace('panel-', '');
      if (window.location.hash !== `#${slug}`) {
        try {
          history.replaceState(null, '', `#${slug}`);
        } catch {
          // ignore state errors in test environments
        }
      }
    }
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      activateTab(tab.id);
    });

    tab.addEventListener('keydown', event => {
      let nextIndex = null;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        nextIndex = (index + 1) % tabs.length;
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        nextIndex = (index - 1 + tabs.length) % tabs.length;
      } else if (event.key === 'Home') {
        nextIndex = 0;
      } else if (event.key === 'End') {
        nextIndex = tabs.length - 1;
      }

      if (nextIndex !== null) {
        event.preventDefault();
        tabs[nextIndex].focus();
        activateTab(tabs[nextIndex].id);
      }
    });
  });

  const handleHashRouting = () => {
    const rawHash = (window.location.hash || '').slice(1).trim();
    if (!rawHash) {
      activateTab('tab-status', false);
      return;
    }

    // Check direct tab / panel match
    const tabMatch = tabs.find(
      t =>
        t.id === `tab-${rawHash}` || t.dataset.tabTarget === `panel-${rawHash}` || t.id === rawHash
    );
    if (tabMatch) {
      activateTab(tabMatch.id, false);
      return;
    }

    // Check if target element exists inside a panel
    const targetEl = document.getElementById(rawHash);
    if (targetEl) {
      const parentPanel = targetEl.closest('.monitor-tab-panel');
      if (parentPanel) {
        const matchingTab = tabs.find(t => t.dataset.tabTarget === parentPanel.id);
        if (matchingTab) {
          activateTab(matchingTab.id, false);
          setTimeout(() => {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }
      }
    }
  };

  activateTab('tab-status', false);
  handleHashRouting();
  window.addEventListener('hashchange', handleHashRouting);
}

function initMonitorActionDelegation() {
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-monitor-action]');
    if (!target) return;

    const action = target.getAttribute('data-monitor-action');
    switch (action) {
      case 'refresh-data':
        refreshData();
        break;
      case 'refresh-portfolio-catalog':
        refreshPortfolioCatalog();
        break;
      case 'refresh-hosting-surfaces':
        refreshHostingSurfaces();
        break;
      case 'run-health-checks':
        runHealthChecks();
        break;
      case 'export-metrics':
        exportMetrics();
        break;
      case 'check-external-apis':
        checkExternalApis();
        break;
      case 'refresh-platform-health':
        refreshPlatformHealth();
        break;
      case 'refresh-integrations-panel':
        refreshIntegrationsPanel();
        break;
      case 'clear-resolved':
        clearResolved();
        break;
      case 'select-log-tab':
        selectLogTab(target);
        break;
      case 'run-client-probes':
        runClientProbes();
        break;
      case 'refresh-security':
        refreshSecurity();
        break;
      case 'refresh-ai-metrics':
        refreshAIMetrics();
        break;
      default:
        break;
    }
  });

  const searchInput = document.getElementById('log-search-input');
  if (searchInput && !searchInput.dataset.boundInput) {
    searchInput.dataset.boundInput = 'true';
    searchInput.addEventListener('input', () => handleLogFilterChange());
  }
}

initOverlayMenu();
initMonitorSectionRail();
initMonitorDashboardTabs();
initMonitorActionDelegation();

const nav = document.getElementById('global-nav');
const syncNavState = () => {
  nav?.classList.toggle('scrolled', window.scrollY > 12);
};

syncNavState();
window.addEventListener('scroll', syncNavState, { passive: true });

// Expose handlers to window for HTML onclick attributes and global interactions
Object.assign(window, {
  refreshData,
  refreshPortfolioCatalog,
  resolveEvent,
  formatDuration,
  refreshPlatformHealth,
  startIntegrationConnect,
  refreshIntegrationsPanel,
  checkExternalApis,
  refreshHostingSurfaces,
  runHealthChecks,
  selectLogTab,
  handleLogFilterChange,
  filterEvents,
  clearResolved,
  exportMetrics,
  runClientProbes,
  refreshSecurity,
  showChartTooltip,
  hideChartTooltip,
  refreshAIMetrics,
  appendTerminalLog,
  initTerminalConsole,
  initMonitorDashboardTabs,
});

export {
  refreshData,
  refreshPortfolioCatalog,
  resolveEvent,
  formatDuration,
  formatTimeAgo,
  escapeHtml,
  refreshPlatformHealth,
  startIntegrationConnect,
  refreshIntegrationsPanel,
  checkExternalApis,
  refreshHostingSurfaces,
  runHealthChecks,
  selectLogTab,
  handleLogFilterChange,
  filterEvents,
  clearResolved,
  exportMetrics,
  runClientProbes,
  refreshSecurity,
  showChartTooltip,
  hideChartTooltip,
  refreshAIMetrics,
  appendTerminalLog,
  initTerminalConsole,
  initMonitorDashboardTabs,
};
