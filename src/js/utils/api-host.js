/**
 * Shared API host health — avoids spamming a blocked Vercel host from GitHub Pages.
 * Marks hosts dead on 402 DEPLOYMENT_DISABLED / network failure for the session.
 */

/** Cloudflare Worker (FastAPI-compatible) for both static portfolio sites */
export const EDGE_API_BASE = 'https://assistme-chat.mangeshraut712.workers.dev';

/** Static portfolio hosts use the Cloudflare Worker even before build-config.js loads. */
export function isStaticMirrorHost(hostname = '') {
  const host = String(hostname || '').toLowerCase();
  return host.endsWith('.github.io') || host === 'mangeshrautarchive.vercel.app';
}

const deadHosts = new Set();
const healthyHosts = new Set();
let probePromise = null;

export function isBlockedVercelHost(urlOrBase = '') {
  const s = String(urlOrBase || '');
  return /mangeshraut\.pro|mraut\.vercel\.app|\.vercel\.app/i.test(s);
}

/** Prefer edge + config; never require Vercel for GitHub Pages. */
export function pagesApiCandidates(extra = []) {
  const cfg = globalThis.APP_CONFIG || globalThis.buildConfig || {};
  const rawList = [
    EDGE_API_BASE,
    cfg.apiBaseUrl,
    ...(Array.isArray(cfg.apiBaseCandidates) ? cfg.apiBaseCandidates : []),
    ...extra,
  ];
  const list = [];
  for (const c of rawList) {
    if (!c) continue;
    try {
      list.push(
        new URL(String(c), typeof location !== 'undefined' ? location.href : undefined).origin
      );
    } catch {
      list.push(String(c).replace(/\/$/, ''));
    }
  }
  // Edge first, then other non-Vercel hosts. Skip blocked Vercel hosts entirely.
  const edge = [];
  const ok = [];
  for (const o of list) {
    if (!o) continue;
    if (isBlockedVercelHost(o)) continue;
    if (o.includes('workers.dev') || o === EDGE_API_BASE) edge.push(o);
    else ok.push(o);
  }
  return [...new Set([...edge, ...ok])];
}

function originOf(urlOrBase) {
  try {
    if (!urlOrBase) return '';
    if (urlOrBase.startsWith('/')) {
      return typeof window !== 'undefined' ? window.location.origin : '';
    }
    return new URL(urlOrBase).origin;
  } catch {
    return '';
  }
}

export function markApiHostDead(base) {
  const o = originOf(base);
  if (o) {
    deadHosts.add(o);
    healthyHosts.delete(o);
  }
}

export function isApiHostMarkedDead(base) {
  const o = originOf(base);
  return Boolean(o && deadHosts.has(o));
}

/**
 * Quick HEAD/GET probe of /api/health (or path). Caches result for the page session.
 */
export async function probeApiBase(base, { timeoutMs = 3500, path = '/api/health' } = {}) {
  const origin = originOf(base);
  if (!origin) return false;
  if (deadHosts.has(origin)) return false;
  if (healthyHosts.has(origin)) return true;

  try {
    const res = await fetch(`${origin}${path.startsWith('/') ? path : `/${path}`}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text().catch(() => '');
    if (
      res.status === 402 ||
      res.status === 503 ||
      /DEPLOYMENT_DISABLED|Payment required/i.test(text)
    ) {
      deadHosts.add(origin);
      return false;
    }
    // Any non-network response means the host is reachable (even 404).
    healthyHosts.add(origin);
    return true;
  } catch {
    deadHosts.add(origin);
    return false;
  }
}

/**
 * Resolve first healthy base from candidates (absolute URLs only).
 */
export async function resolveHealthyApiBase(candidates = [], options = {}) {
  const list = [...new Set((candidates || []).filter(Boolean).map(c => originOf(c) || c))];
  for (const base of list) {
    if (await probeApiBase(base, options)) {
      return base.replace(/\/$/, '');
    }
  }
  return '';
}

/**
 * One-shot probe for default Pages → Vercel path.
 */
export function probeDefaultPagesApi() {
  if (probePromise) return probePromise;
  if (typeof window === 'undefined') return Promise.resolve(false);
  const candidates = pagesApiCandidates();
  probePromise = resolveHealthyApiBase(candidates).then(base => {
    if (base && globalThis.APP_CONFIG) {
      globalThis.APP_CONFIG.apiBaseUrl = base;
      if (Array.isArray(globalThis.APP_CONFIG.apiBaseCandidates)) {
        globalThis.APP_CONFIG.apiBaseCandidates = pagesApiCandidates();
      }
    }
    if (base && globalThis.buildConfig) {
      globalThis.buildConfig.apiBaseUrl = base;
    }
    return Boolean(base);
  });
  return probePromise;
}
