/**
 * Vercel Web Analytics Module
 *
 * This module initializes and injects Vercel Web Analytics on the client side.
 * It imports the inject() function from @vercel/analytics and calls it
 * to enable analytics tracking for the application.
 *
 * Reference: https://vercel.com/docs/analytics
 */

import { isPerformanceAudit } from '../utils/perf-audit.js';

const VERCEL_ANALYTICS_SCRIPT = '/_vercel/insights/script.js';

function isLocalHost(hostname = '') {
  return (
    ['localhost', '127.0.0.1', '0.0.0.0', 'lvh.me'].includes(hostname) ||
    hostname.endsWith('.lvh.me')
  );
}

export function analyticsAllowed() {
  try {
    return (
      typeof window !== 'undefined' &&
      window.localStorage.getItem('portfolio-analytics-disabled') !== '1'
    );
  } catch {
    return false;
  }
}

function shouldEnableVercelAnalytics(hostname = '') {
  if (!hostname || isLocalHost(hostname)) {
    return false;
  }

  // Both static sites use the shared analytics module and have no Insights endpoint.
  return !hostname.endsWith('.github.io') && hostname !== 'mangeshrautarchive.vercel.app';
}

/**
 * Initialize Vercel Web Analytics
 *
 * This function loads the analytics library from CDN and initializes it.
 * It must run on the client side.
 *
 * @returns {Promise<void>}
 */
export async function initializeVercelAnalytics() {
  if (isPerformanceAudit() || !analyticsAllowed()) {
    return;
  }

  const hostname = window.location.hostname || '';

  if (!shouldEnableVercelAnalytics(hostname)) {
    return;
  }

  try {
    if (window.__vercelAnalyticsReady) {
      return;
    }

    window.va =
      window.va ||
      function () {
        (window.vaq = window.vaq || []).push(arguments);
      };

    await loadScript(VERCEL_ANALYTICS_SCRIPT);

    if (window.va) {
      window.__vercelAnalyticsReady = true;
      window.dispatchEvent(new CustomEvent('vercel-analytics-ready'));
    }
  } catch (error) {
    console.warn('⚠ Vercel Web Analytics initialization failed:', error.message);
  }
}

/**
 * Load a script dynamically
 */
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existingScript = document.querySelector(`script[src="${src}"]`);
    if (existingScript) {
      if (existingScript.dataset.loaded === 'true') {
        resolve();
        return;
      }

      existingScript.addEventListener('load', resolve, { once: true });
      existingScript.addEventListener('error', reject, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = reject;
    document.head.appendChild(script);
  });
}
