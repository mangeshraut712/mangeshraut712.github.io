import { isStaticMirrorHost } from '../utils/api-host.js';
import { applyWhoopMetricTone } from '../utils/whoop-metric-tone.js';

/**
 * Health Widget Module
 * Manages Whoop and Withings metrics, localStorage persistence,
 * UI updates, count-up/highlight animations, and synchronization triggers.
 */

const DEFAULT_METRICS = {
  sleep: null,
  recovery: null,
  strain: null,
  weight: null,
  muscle: null,
  fat: null,
  restingHeartRate: null,
  hrvTrend: null,
  metricDate: null,
  lastSynced: null,
  cachedAt: null,
  source: 'fallback',
  sourceStatus: 'pending',
  status: 'pending',
  refresh: null,
};

const HEALTH_FETCH_TIMEOUT_MS = 9000;
const HEALTH_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

function resolveApiBase() {
  const EDGE = 'https://assistme-chat.mangeshraut712.workers.dev';
  const base =
    globalThis.APP_CONFIG?.apiBaseUrl ||
    (typeof globalThis.buildConfig !== 'undefined' && globalThis.buildConfig.apiBaseUrl) ||
    '';
  const hostname = globalThis.location?.hostname || '';
  // Local + Pages: Cloudflare edge so vitals work without Vercel FastAPI.
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0') {
    if (base && /^https:\/\//i.test(base) && !/mangeshraut\.pro|vercel\.app/i.test(base)) {
      return base.replace(/\/$/, '');
    }
    return EDGE;
  }
  if (isStaticMirrorHost(hostname)) {
    if (base && !/mangeshraut\.pro|vercel\.app/i.test(base)) {
      return base.replace(/\/$/, '');
    }
    return EDGE;
  }
  if (base) return base.replace(/\/$/, '');
  return EDGE;
}

function parseWeightTrend(weightTrend) {
  if (typeof weightTrend !== 'string' || !weightTrend.trim()) {
    return { weight: null, muscle: null, fat: null };
  }

  const weightMatch = weightTrend.match(/([\d.]+)\s*kg/i);
  const muscleMatch = weightTrend.match(/([\d.]+)\s*%\s*muscle/i);
  const fatMatch = weightTrend.match(/([\d.]+)\s*%\s*fat/i);
  return {
    weight: weightMatch ? parseFloat(weightMatch[1]) : null,
    muscle: muscleMatch ? parseFloat(muscleMatch[1]) : null,
    fat: fatMatch ? parseFloat(fatMatch[1]) : null,
  };
}

class HealthWidget {
  constructor() {
    try {
      localStorage.removeItem('mangesh_health_metrics_v4');
    } catch {
      // Storage may be unavailable; metrics remain memory-only either way.
    }
    this.metrics = this.loadMetrics();
    this.isRefreshing = false;
    this.init();
  }

  loadMetrics() {
    // Health metrics stay in memory and are refreshed from the server. Persisting
    // biometric values in browser storage creates unnecessary privacy exposure.
    return { ...DEFAULT_METRICS };
  }

  saveMetrics() {
    // Intentionally memory-only.
  }

  init() {
    const container = document.getElementById('health-section');
    if (!container) return;

    this.els = {
      sleepCard: document.getElementById('whoop-sleep-card'),
      recoveryCard: document.getElementById('whoop-recovery-card'),
      strainCard: document.getElementById('whoop-strain-card'),
      widget: document.querySelector('.health-widget-container'),
    };

    this.updateUI();
    this.startRelativeTimeUpdater();
    this.fetchFromApi();

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        entries => {
          if (entries.some(entry => entry.isIntersecting)) {
            this.fetchFromApi({ background: true });
          }
        },
        { rootMargin: '120px 0px', threshold: 0.15 }
      );
      observer.observe(container);
    }

    this.refreshTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        this.fetchFromApi({ background: true });
      }
    }, HEALTH_REFRESH_INTERVAL_MS);
  }

  destroy() {
    if (this.refreshTimer) {
      window.clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.timeUpdater) {
      window.clearInterval(this.timeUpdater);
      this.timeUpdater = null;
    }
  }

  normalizeStrainValue(data = {}) {
    const nested = data.whoop && typeof data.whoop === 'object' ? data.whoop : {};
    const candidates = [
      data.strain,
      data.strainScore,
      data.dayStrain,
      data.cycleStrain,
      nested.strain,
      nested.strainScore,
      nested.dayStrain,
      nested.cycleStrain,
    ];
    for (const candidate of candidates) {
      const parsed = Number(candidate);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 21) return parsed;
    }
    return null;
  }

  async fetchFromApi({ background = false, retry = true } = {}) {
    const apiBase = resolveApiBase();
    const url = apiBase ? `${apiBase}/api/health-vitals/summary` : '/api/health-vitals/summary';
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), HEALTH_FETCH_TIMEOUT_MS);

    this.isRefreshing = true;
    if (!background) {
      this.updateSyncedTimeText();
    }
    try {
      const requestUrl = new URL(url, globalThis.location?.href || 'https://mangeshraut.pro/');
      requestUrl.searchParams.set('_', Date.now().toString());
      const response = await fetch(requestUrl.toString(), {
        cache: 'no-store',
        credentials: apiBase ? 'omit' : 'same-origin',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      if (!response.ok) return;
      const payload = await response.json();
      if (!payload.data) return;

      const data = payload.data;
      const isLive = payload.status === 'live';
      this.metrics.source = payload.source || 'fallback';
      this.metrics.status = payload.status || data.sourceStatus || 'unknown';
      this.metrics.sourceStatus = payload.sourceStatus || data.sourceStatus || 'unknown';
      this.metrics.refresh = payload.refresh || null;
      this.metrics.cachedAt = Date.now();
      this.metrics.metricDate = typeof data.date === 'string' ? data.date : this.metrics.metricDate;

      // Always prefer fresh numbers from the API; only clear when live payload omits them.
      if (typeof data.sleepScore === 'number') this.metrics.sleep = data.sleepScore;
      else if (isLive) this.metrics.sleep = null;

      if (typeof data.recoveryScore === 'number') this.metrics.recovery = data.recoveryScore;
      else if (isLive) this.metrics.recovery = null;

      const strainValue = this.normalizeStrainValue(data);
      if (strainValue !== null) this.metrics.strain = strainValue;
      else if (isLive) this.metrics.strain = null;

      if (typeof data.restingHeartRate === 'number') {
        this.metrics.restingHeartRate = data.restingHeartRate;
      } else if (isLive) {
        this.metrics.restingHeartRate = null;
      }

      if (typeof data.hrvTrend === 'string' && data.hrvTrend.trim()) {
        this.metrics.hrvTrend = data.hrvTrend.trim().toLowerCase();
      } else if (isLive) {
        this.metrics.hrvTrend = null;
      }

      const parsedWeight = parseWeightTrend(data.weightTrend);
      if (parsedWeight.weight !== null) this.metrics.weight = parsedWeight.weight;
      else if (isLive) this.metrics.weight = null;

      if (parsedWeight.muscle !== null) this.metrics.muscle = parsedWeight.muscle;
      else if (isLive) this.metrics.muscle = null;

      if (parsedWeight.fat !== null) this.metrics.fat = parsedWeight.fat;
      else if (isLive) this.metrics.fat = null;

      if (data.lastSyncedAt) {
        const parsed = Date.parse(data.lastSyncedAt);
        if (!Number.isNaN(parsed)) this.metrics.lastSynced = parsed;
      } else if (payload.lastSyncedAt) {
        const parsed = Date.parse(payload.lastSyncedAt);
        if (!Number.isNaN(parsed)) this.metrics.lastSynced = parsed;
      } else if (isLive || payload.refresh?.refreshed) {
        this.metrics.lastSynced = Date.now();
      }

      this.saveMetrics();
      this.updateUI();
    } catch (error) {
      if (error?.name !== 'AbortError') {
        console.info('Health summary API unavailable, using cached metrics.', error);
      }
      if (retry && error?.name === 'AbortError') {
        window.setTimeout(() => this.fetchFromApi({ background, retry: false }), 1200);
      }
    } finally {
      clearTimeout(timeoutId);
      this.isRefreshing = false;
      this.updateSyncedTimeText();
    }
  }

  formatMetric(value, suffix = '') {
    if (value === null || value === undefined || Number.isNaN(value)) {
      return `--${suffix}`;
    }
    return `${value}${suffix}`;
  }

  updateUI() {
    this.setTextContent(
      'whoop-sleep-val',
      this.metrics.sleep === null ? '--%' : `${Math.round(this.metrics.sleep)}%`
    );
    this.setTextContent(
      'whoop-recovery-val',
      this.metrics.recovery === null ? '--%' : `${Math.round(this.metrics.recovery)}%`
    );

    const sleepCard = this.els ? this.els.sleepCard : document.getElementById('whoop-sleep-card');
    const recoveryCard = this.els
      ? this.els.recoveryCard
      : document.getElementById('whoop-recovery-card');
    applyWhoopMetricTone(sleepCard, 'sleep', this.metrics.sleep);
    applyWhoopMetricTone(recoveryCard, 'recovery', this.metrics.recovery);
    this.setTextContent(
      'whoop-strain-val',
      this.metrics.strain === null ? '--' : this.metrics.strain.toFixed(1)
    );
    const strainCard = this.els
      ? this.els.strainCard
      : document.getElementById('whoop-strain-card');
    applyWhoopMetricTone(strainCard, 'strain', this.metrics.strain);

    this.setTextContent(
      'withings-weight-val',
      this.metrics.weight === null ? '--' : this.metrics.weight.toFixed(1)
    );
    this.setTextContent(
      'withings-muscle-val',
      this.metrics.muscle === null ? '--' : this.metrics.muscle.toFixed(1)
    );
    this.setTextContent(
      'withings-fat-val',
      this.metrics.fat === null ? '--' : this.metrics.fat.toFixed(1)
    );

    // Optional RHR / HRV rows when present in markup
    this.setTextContent(
      'whoop-rhr-val',
      this.metrics.restingHeartRate === null ? '--' : `${Math.round(this.metrics.restingHeartRate)}`
    );
    this.setTextContent('whoop-hrv-val', this.metrics.hrvTrend ? this.metrics.hrvTrend : '--');

    const widget = this.els ? this.els.widget : document.querySelector('.health-widget-container');
    if (widget) {
      widget.classList.remove(
        'health-status-live',
        'health-status-stale',
        'health-status-pending',
        'health-status-empty',
        'health-status-not_configured'
      );
      const statusKey = String(this.metrics.status || this.metrics.sourceStatus || 'pending')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '_');
      widget.classList.add(`health-status-${statusKey}`);
      widget.dataset.healthStatus = statusKey;
    }

    this.updateSyncedTimeText();
  }

  setTextContent(id, text) {
    if (!this.els) this.els = {};
    if (this.els[id] === undefined) {
      this.els[id] = document.getElementById(id);
    }
    const el = this.els[id];
    if (el) el.textContent = text;
  }

  updateSyncedTimeText() {
    const el = document.getElementById('health-sync-text');
    if (!el) return;

    const liveLabel = document.querySelector('.health-widget-live-label');
    const status = String(this.metrics.status || this.metrics.sourceStatus || '').toLowerCase();
    if (liveLabel) {
      if (this.isRefreshing) {
        liveLabel.textContent = 'Updating…';
      } else if (status === 'live') {
        liveLabel.textContent = 'Live Vitals';
      } else if (status === 'stale') {
        liveLabel.textContent = 'Cached Vitals';
      } else if (status === 'not_configured' || status === 'empty') {
        liveLabel.textContent = 'Setup Pending';
      } else {
        liveLabel.textContent = 'Health Vitals';
      }
    }

    if (!this.metrics.lastSynced) {
      el.textContent = this.isRefreshing ? 'Checking latest stats…' : 'Last synced: Pending';
      return;
    }

    const refresh = this.metrics.refresh || {};
    const prefix = this.isRefreshing ? 'Refreshing · ' : 'Last synced: ';
    const diffMs = Date.now() - this.metrics.lastSynced;
    const diffMin = Math.floor(diffMs / 60000);
    const diffHour = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHour / 24);
    let relativeText;

    if (diffMin < 1) {
      relativeText = 'Just now';
    } else if (diffMin === 1) {
      relativeText = '1 minute ago';
    } else if (diffMin < 60) {
      relativeText = `${diffMin} minutes ago`;
    } else if (diffHour === 1) {
      relativeText = '1 hour ago';
    } else if (diffHour < 24) {
      relativeText = `${diffHour} hours ago`;
    } else if (diffDay === 1) {
      relativeText = '1 day ago';
    } else {
      relativeText = `${diffDay} days ago`;
    }

    if (!this.isRefreshing && refresh.refreshed) {
      el.textContent = 'Last synced: Just now · WHOOP + Withings';
      return;
    }

    if (!this.isRefreshing && refresh.stale && refresh.reason === 'cooldown') {
      el.textContent = `Last synced: ${relativeText} · refresh soon`;
      return;
    }

    if (!this.isRefreshing && refresh.stale && refresh.reason === 'cron_refresh_pending') {
      el.textContent = `Last synced: ${relativeText} · refresh pending`;
      return;
    }

    if (!this.isRefreshing && status === 'stale') {
      const dayHint = this.metrics.metricDate ? ` · data ${this.metrics.metricDate}` : '';
      el.textContent = `Last synced: ${relativeText}${dayHint}`;
      return;
    }

    el.textContent = `${prefix}${relativeText}`;
  }

  startRelativeTimeUpdater() {
    if (this.timeUpdater) clearInterval(this.timeUpdater);
    this.timeUpdater = setInterval(() => this.updateSyncedTimeText(), 30000);
  }

  updateMetric(name, rawValue) {
    const cleanName = name.toLowerCase().trim();
    const value = parseFloat(rawValue);

    if (isNaN(value)) {
      throw new Error(`Invalid numeric value: ${rawValue}`);
    }

    if (!(cleanName in this.metrics)) {
      throw new Error(`Unknown health metric: ${name}`);
    }

    const syncContainer = document.querySelector('.last-sync-time');
    if (syncContainer) {
      syncContainer.classList.add('syncing');
    }

    this.metrics[cleanName] = value;
    this.metrics.lastSynced = Date.now();
    this.saveMetrics();

    setTimeout(() => {
      this.updateUI();

      let targetEl;
      if (['sleep', 'recovery', 'strain'].includes(cleanName)) {
        targetEl = document.getElementById(`whoop-${cleanName}-card`);
      } else {
        targetEl = document.getElementById(`withings-${cleanName}-row`);
      }

      if (targetEl) {
        targetEl.classList.remove('highlight');
        void targetEl.offsetWidth;
        targetEl.classList.add('highlight');
      }

      if (syncContainer) {
        setTimeout(() => {
          syncContainer.classList.remove('syncing');
        }, 1200);
      }
    }, 400);

    return {
      success: true,
      metric: cleanName,
      value: value,
      message: `Updated ${name} to ${value} successfully.`,
    };
  }
}

const initHealthWidget = () => {
  window.healthWidget = new HealthWidget();
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initHealthWidget);
} else {
  initHealthWidget();
}
