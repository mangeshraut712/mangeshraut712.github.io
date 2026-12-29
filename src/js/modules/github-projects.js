import { isStaticMirrorHost } from '../utils/api-host.js';
/**
 * GitHub Projects Dynamic Loader
 * Fetches and displays latest repositories from GitHub API.
 *
 * Data flow:
 * 1) backend proxy (/api/github/repos/public) for repo catalog + server cache
 * 2) configured production proxy fallback
 * 3) direct GitHub API fallback
 */

import { escapeHtml as escapeHtmlShared } from '../utils/escape-html.js';
import { sitePath } from '../utils/site-base.js';
import { workEvidence } from '../data/work-evidence.js';
import { REPO_SCREENSHOTS } from '../data/repo-screenshots.js';

// Hoisted Intl formatters for performance
const absoluteDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

const repoCatalogMemoryCache = new Map();
const repoCatalogPendingRequests = new Map();

class GitHubProjects {
  constructor(username = 'mangeshraut712') {
    this.username = username;
    this.previewModal = null;
    this.lastModalFocus = null;
    this.initModal();
    const isLocal =
      typeof window !== 'undefined' &&
      ['localhost', '127.0.0.1', '0.0.0.0'].includes(window.location.hostname);

    const base =
      globalThis.APP_CONFIG?.apiBaseUrl ||
      (typeof globalThis.buildConfig !== 'undefined' && globalThis.buildConfig.apiBaseUrl) ||
      '';
    let apiBase = base ? String(base).replace(/\/$/, '') : '';
    // On GitHub Pages prefer configured edge worker; only use Vercel if still configured as base
    if (!apiBase && typeof window !== 'undefined' && isStaticMirrorHost(window.location.hostname)) {
      apiBase = '';
    }
    const apiBaseNormalized = apiBase;

    const candidates = [];
    if (isLocal) {
      candidates.push('/api/github/repos/public', '/api/github/repos');
    } else if (apiBaseNormalized) {
      candidates.push(
        `${apiBaseNormalized}/api/github/repos/public`,
        `${apiBaseNormalized}/api/github/repos`
      );
    }
    // Edge worker catalog (Pages when Vercel is blocked)
    const edgeBase = 'https://assistme-chat.mangeshraut712.workers.dev';
    if (!apiBaseNormalized || !apiBaseNormalized.includes('workers.dev')) {
      candidates.push(`${edgeBase}/api/github/repos/public`, `${edgeBase}/api/github/repos`);
    }
    // Do not add blocked Vercel hosts — they only produce CORS noise on Pages.
    this.proxyCandidates = candidates;
    this.directApiUrl = `https://api.github.com/users/${username}/repos`;

    this.cache = null;
    this.cacheTime = null;
    this.cacheDuration = 10 * 60 * 1000;
    this.localCacheKey = `github_repos_${username}`;
    this.repoSchemaVersion = 5;
    this.catalogStatus = { source: 'bundled', timestamp: null, partial: true };

    this.activityCacheDuration = 15 * 60 * 1000;
    this.activityStoragePrefix = `github_repo_activity_${username}_`;
    this.activitySchemaVersion = 7;
    this.repoActivityCache = new Map();

    this.featuredProjectOrder = [
      'mangeshraut712.github.io',
      'Gravity-SaaS-Agent',
      'Stanford-CS336',
      'Dotfit-Fitness',
      'erdos142',
      'forge-api-platform',
      'Hindai',
      'agent-console',
      'Vitals.AI',
      'career-agent-pro',
      'VoteDine',
      'ai-ml-portfolio',
      'AssistMe-VirtualAssistant',
      'Bug-Reporting-System',
      'Real-Time-Face-Emotion-Recognition-System',
      'Starlight-Blogging-Website',
      'ces-ltd.com',
      'document-scanner-cv',
      'AI-Powered-Sentiment-Analysis',
    ];

    this.fallbackRepos = workEvidence.repositories;

    this.showcaseExcludes = new Set(['.github']);
  }

  getProjectLinks(repo) {
    const forkUrl = 'https://github.com/mangeshraut712/fishymetrics';
    if (
      String(repo.html_url || '')
        .replace(/\/$/, '')
        .toLowerCase() === forkUrl
    ) {
      return {
        destination: 'https://github.com/Comcast/fishymetrics/pull/192',
        repository: 'https://github.com/Comcast/fishymetrics',
        label: 'View merged PR',
      };
    }
    return { destination: repo.html_url, repository: repo.html_url, label: '' };
  }

  normalizeRepoRecord(repo = {}) {
    const stars = Number(repo.stargazers_count ?? repo.stars ?? 0);
    const forks = Number(repo.forks_count ?? repo.forks ?? 0);
    const watchers = Number(repo.subscribers_count ?? repo.watchers_count ?? repo.watchers ?? 0);
    const openIssues = Number(repo.open_issues_count ?? repo.open_issues ?? 0);
    const size = Number(repo.size ?? 0);

    const rawLicense = repo.license;
    const license = typeof rawLicense === 'string' ? { spdx_id: rawLicense } : rawLicense || null;

    return {
      ...repo,
      stargazers_count: Number.isFinite(stars) ? stars : 0,
      forks_count: Number.isFinite(forks) ? forks : 0,
      watchers_count: Number.isFinite(watchers) ? watchers : 0,
      open_issues_count: Number.isFinite(openIssues) ? openIssues : 0,
      size: Number.isFinite(size) ? size : 0,
      topics: Array.isArray(repo.topics) ? repo.topics : [],
      license,
      fork: Boolean(repo.fork),
      archived: Boolean(repo.archived),
    };
  }

  extractRepoList(payload) {
    if (Array.isArray(payload)) return payload;
    if (payload && Array.isArray(payload.items)) return payload.items;
    if (payload && Array.isArray(payload.data)) return payload.data;
    if (payload && Array.isArray(payload.repos)) return payload.repos;
    return null;
  }

  async fetchRepositories(forceRefresh = false) {
    const key = `${this.username}:${this.repoSchemaVersion}`;
    let stored = null;
    try {
      stored = JSON.parse(localStorage.getItem(this.localCacheKey) || 'null');
      if (stored?.version !== this.repoSchemaVersion || !Array.isArray(stored?.repos))
        stored = null;
    } catch {
      /* Storage is optional, including in private browsing. */
    }
    const cached = repoCatalogMemoryCache.get(key) || stored;
    const use = record => {
      this.cache = record.repos;
      this.cacheTime = record.timestamp;
      this.catalogStatus = record.status;
      return record.repos;
    };
    if (!forceRefresh && cached && Date.now() - cached.timestamp < this.cacheDuration)
      return use({ ...cached, status: { ...cached.status, source: 'cached' } });
    if (repoCatalogPendingRequests.has(key)) return use(await repoCatalogPendingRequests.get(key));

    const pending = (async () => {
      let repos = null;
      for (const base of this.proxyCandidates) {
        try {
          const response = await fetch(
            `${base}?username=${encodeURIComponent(this.username)}&limit=100&no_forks=false`,
            {
              headers: { Accept: 'application/json' },
              signal: AbortSignal.timeout(8000),
            }
          );
          if (!response.ok || response.headers.get('x-github-proxy-degraded')) continue;
          const payload = await response.json();
          if (payload.success === false) continue;
          // The legacy proxy can return HTTP 200 with [] during an upstream outage.
          const candidates = this.extractRepoList(payload);
          if (candidates?.length) {
            repos = candidates;
            break;
          }
        } catch {
          /* Try the next configured source. */
        }
      }
      if (!repos)
        repos = await this.fetchJson(`${this.directApiUrl}?per_page=100&sort=updated&page=1`);
      if (!Array.isArray(repos)) {
        if (cached) return { ...cached, status: { ...cached.status, source: 'stale' } };
        return {
          repos: this.fallbackRepos.map(repo => this.normalizeRepoRecord(repo)),
          timestamp: null,
          status: { source: 'bundled', timestamp: null, partial: true },
        };
      }
      let partial = false;
      let pageSize = repos.length;
      // GitHub caps each page at 100; a bounded walk avoids silently losing older projects.
      for (let page = 2; pageSize === 100; page++) {
        if (page > 10) {
          partial = true;
          break;
        }
        const next = await this.fetchJson(
          `${this.directApiUrl}?per_page=100&sort=updated&page=${page}`
        );
        if (!Array.isArray(next)) {
          partial = true;
          break;
        }
        repos = repos.concat(next);
        pageSize = next.length;
      }
      const unique = new Map(
        repos
          .filter(repo => repo && typeof repo.name === 'string')
          .map(repo => [
            repo.id ?? String(repo.full_name || repo.name).toLowerCase(),
            this.normalizeRepoRecord(repo),
          ])
      );
      const timestamp = Date.now();
      const record = {
        version: this.repoSchemaVersion,
        timestamp,
        status: { source: 'live', timestamp, partial },
        repos: [...unique.values()].toSorted(
          (a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0)
        ),
      };
      repoCatalogMemoryCache.set(key, record);
      try {
        localStorage.setItem(this.localCacheKey, JSON.stringify(record));
      } catch {
        /* Optional cache. */
      }
      return record;
    })();
    repoCatalogPendingRequests.set(key, pending);
    try {
      return use(await pending);
    } finally {
      repoCatalogPendingRequests.delete(key);
    }
  }

  getLanguageColor(language) {
    const colors = {
      JavaScript: '#f1e05a',
      TypeScript: '#3178c6',
      Python: '#3572A5',
      Java: '#b07219',
      Swift: '#ffac45',
      HTML: '#e34c26',
      CSS: '#563d7c',
      'C++': '#f34b7d',
      C: '#555555',
      Go: '#00ADD8',
      Rust: '#dea584',
      PHP: '#4F5D95',
      Ruby: '#701516',
      'Jupyter Notebook': '#DA5B0B',
      Shell: '#89e051',
      Dart: '#00B4AB',
      Kotlin: '#A97BFF',
      default: '#6e7681',
    };
    return colors[language] || colors.default;
  }

  escapeHtml(value) {
    return escapeHtmlShared(value);
  }

  formatCompactNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '--';
    if (number < 1000) return String(number);
    if (number < 1000000) return `${(number / 1000).toFixed(1).replace('.0', '')}k`;
    return `${(number / 1000000).toFixed(1).replace('.0', '')}m`;
  }

  formatDate(dateString) {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.max(0, now - date);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
    if (diffDays < 30) {
      const weeks = Math.floor(diffDays / 7);
      return `${weeks} week${weeks === 1 ? '' : 's'} ago`;
    }
    if (diffDays < 365) {
      const months = Math.floor(diffDays / 30);
      return `${months} month${months === 1 ? '' : 's'} ago`;
    }
    const years = Math.floor(diffDays / 365);
    return `${years} year${years === 1 ? '' : 's'} ago`;
  }

  formatRelativeDateCompact(dateString) {
    if (!dateString) return 'unknown';

    const date = new Date(dateString);
    const timestamp = date.getTime();
    if (!Number.isFinite(timestamp)) return 'unknown';

    const diffMs = Math.max(0, Date.now() - timestamp);
    const minuteMs = 60 * 1000;
    const hourMs = 60 * minuteMs;
    const dayMs = 24 * hourMs;
    const weekMs = 7 * dayMs;
    const monthMs = 30 * dayMs;
    const yearMs = 365 * dayMs;

    if (diffMs < hourMs) return 'now';
    if (diffMs < dayMs) return `${Math.floor(diffMs / hourMs)}h ago`;
    if (diffMs < weekMs) return `${Math.floor(diffMs / dayMs)}d ago`;
    if (diffMs < monthMs) return `${Math.floor(diffMs / weekMs)}w ago`;
    if (diffMs < yearMs) return `${Math.floor(diffMs / monthMs)}mo ago`;
    return `${Math.floor(diffMs / yearMs)}y ago`;
  }

  formatAbsoluteDate(dateString) {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return '';
    return absoluteDateFormatter.format(date);
  }

  normalizeHomepageUrl(homepage, repoHtmlUrl = '') {
    if (!homepage) return '';
    const value = String(homepage).trim();
    if (!value) return '';

    const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    try {
      const parsed = new URL(withProtocol);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      const host = String(parsed.hostname || '').toLowerCase();
      // Vercel production is DEPLOYMENT_DISABLED (402) — do not surface dead demos.
      if (
        host === 'mangeshraut.pro' ||
        host === 'www.mangeshraut.pro' ||
        host.endsWith('.vercel.app')
      ) {
        return '';
      }
      // If the homepage points to github.com repository itself, reddit placeholder, or matches repo url
      if (
        host === 'github.com' ||
        host === 'www.github.com' ||
        host.includes('reddit.com') ||
        (repoHtmlUrl &&
          parsed.href.replace(/\/$/, '').toLowerCase() ===
            String(repoHtmlUrl).trim().replace(/\/$/, '').toLowerCase())
      ) {
        return '';
      }
      return parsed.toString();
    } catch {
      return '';
    }
  }

  getTopics(repo) {
    if (!Array.isArray(repo?.topics)) return [];
    return repo.topics.flatMap(topic => {
      const normalized = String(topic || '')
        .trim()
        .toLowerCase();
      return normalized ? [normalized] : [];
    });
  }

  getRepoAgeDays(dateString) {
    if (!dateString) return Number.POSITIVE_INFINITY;
    const ts = new Date(dateString).getTime();
    if (Number.isNaN(ts)) return Number.POSITIVE_INFINITY;
    const diff = Date.now() - ts;
    return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
  }

  formatRepoSize(sizeInKb) {
    const kb = Number(sizeInKb);
    if (!Number.isFinite(kb) || kb <= 0) return '';
    if (kb < 1024) return `${kb} KB`;
    return `${(kb / 1024).toFixed(1)} MB`;
  }

  getShowcaseScore(repo) {
    const stars = repo.stargazers_count || 0;
    const forks = repo.forks_count || 0;
    const watchers = repo.watchers_count || 0;
    const topics = this.getTopics(repo);
    const updatedAgeDays = this.getRepoAgeDays(repo.updated_at);

    const freshness = Math.max(0, 100 - Math.min(updatedAgeDays, 180) * 0.55);
    const traction = Math.min(100, stars * 18 + forks * 24 + watchers * 6);
    const completeness = Math.min(
      100,
      (repo.description ? 34 : 0) +
        (repo.language ? 20 : 0) +
        (topics.length ? Math.min(topics.length, 4) * 9 : 0) +
        (repo.homepage ? 26 : 0) +
        (repo.license?.spdx_id ? 10 : 0)
    );

    const score = Math.round(freshness * 0.42 + traction * 0.28 + completeness * 0.3);
    return { score, freshness, traction, completeness, updatedAgeDays };
  }

  buildAiInsight(repo, _showcaseScore) {
    const topics = this.getTopics(repo);
    const hasDemo = Boolean(this.normalizeHomepageUrl(repo.homepage, repo.html_url));
    const updated = this.formatDate(repo.updated_at);
    const stars = repo.stargazers_count || 0;

    const parts = [];
    if (stars > 0) parts.push(`${stars} star${stars === 1 ? '' : 's'}`);
    if (repo.language) parts.push(repo.language);
    if (topics.length > 0) parts.push(topics.slice(0, 2).join(', '));
    if (hasDemo) parts.push('Project website listed');
    if (updated) parts.push(`Updated ${updated}`);

    return parts.join(' · ') || 'Active project';
  }

  normalizeReleasePayload(release) {
    if (!release || typeof release !== 'object') return null;

    const tagName = String(release.tag_name || '').trim();
    if (!tagName) return null;

    // Release notes live on GitHub, which is intentionally excluded from project websites.
    let htmlUrl = '';
    try {
      const url = new URL(release.html_url);
      if (
        url.origin === 'https://github.com' &&
        !url.username &&
        !url.password &&
        /^\/[^/]+\/[^/]+\/releases\/tag\/.+/.test(url.pathname)
      ) {
        htmlUrl = url.href;
      }
    } catch {
      // Preserve the tag and release date when no usable link was provided.
    }

    return {
      tagName,
      name: String(release.name || tagName).trim(),
      htmlUrl,
      publishedAt: release.published_at || '',
      createdAt: release.created_at || '',
      prerelease: Boolean(release.prerelease),
      draft: Boolean(release.draft),
    };
  }

  getReleaseSignal(repo, activity = {}) {
    const releaseChecked = Boolean(activity.releaseChecked);
    const latestRelease = activity.latestRelease || null;
    const hasRelease = Boolean(latestRelease?.tagName);
    const releaseDate = latestRelease?.publishedAt || '';
    const releaseAgeDays = this.getRepoAgeDays(releaseDate);
    const activeAgeDays = this.getRepoAgeDays(repo.pushed_at || repo.updated_at);
    const commitsSinceRelease = this.toFiniteMetric(activity.commitsSinceRelease);
    const commits30d = this.toFiniteMetric(activity.commits30d);

    let key = 'open';
    let label = 'Active';
    let meta = 'Main branch active';

    if (hasRelease) {
      key = 'released';
      label = 'Released';
      meta = `Released ${this.formatRelativeDateCompact(releaseDate)}`;
    } else if (commits30d !== null && commits30d >= 10) {
      key = 'busy';
      label = 'High Activity';
      meta = `${commits30d} commits / 30d`;
    } else if (activeAgeDays <= 14) {
      key = 'active';
      label = 'Active Momentum';
      meta = `Updated ${this.formatRelativeDateCompact(repo.pushed_at || repo.updated_at)}`;
    } else if (activeAgeDays <= 45) {
      key = 'fresh';
      label = 'Fresh';
      meta = `Updated ${this.formatRelativeDateCompact(repo.pushed_at || repo.updated_at)}`;
    } else if (releaseChecked && activeAgeDays > 120) {
      key = 'attention';
      label = 'Stable Archive';
      meta = 'Maintained reference';
    }

    const filters = new Set(['all', key]);
    if (hasRelease) filters.add('released');
    if (commits30d !== null && commits30d >= 10) filters.add('busy');
    if (activeAgeDays <= 14) filters.add('active');
    if (activeAgeDays <= 45) filters.add('fresh');
    if (key === 'attention') filters.add('attention');

    return {
      key,
      label,
      meta,
      filters,
      hasRelease,
      releaseChecked,
      latestRelease,
      tagName: latestRelease?.tagName || '',
      releaseDate,
      releaseDateLabel: releaseDate ? this.formatAbsoluteDate(releaseDate) : '',
      releaseRelative: releaseDate ? this.formatRelativeDateCompact(releaseDate) : '',
      releaseAgeDays,
      commitsSinceRelease,
    };
  }

  isRepositoryShowcaseReady(repo) {
    if (!repo) return false;

    const name = String(repo.name || '')
      .trim()
      .toLowerCase();
    if (!name || this.showcaseExcludes.has(name)) return false;

    // Keep archived repos out of the public operating view; include forks + profile README
    // so the card count matches GitHub's public repository total.
    if (repo.archived) return false;
    return true;
  }

  getShowcaseRepos(repos, limit = 120) {
    if (!Array.isArray(repos) || repos.length === 0) return [];

    const eligible = repos.filter(repo => this.isRepositoryShowcaseReady(repo));
    if (eligible.length === 0) return [];

    // Deduplicate by repo name and full_name
    const seen = new Set();
    const uniqueEligible = [];
    for (const repo of eligible) {
      const key = String(
        repo.full_name || `${repo.owner?.login || ''}/${repo.name || ''}` || repo.name
      )
        .trim()
        .toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        uniqueEligible.push(repo);
      }
    }

    const featuredMap = new Map(this.featuredProjectOrder.map((name, index) => [name, index]));

    const scored = uniqueEligible
      .map(repo => ({
        ...repo,
        __showcase: this.getShowcaseScore(repo),
      }))
      .sort((a, b) => {
        const aFeatured = featuredMap.has(a.name);
        const bFeatured = featuredMap.has(b.name);

        if (aFeatured && bFeatured) return featuredMap.get(a.name) - featuredMap.get(b.name);
        if (aFeatured) return -1;
        if (bFeatured) return 1;

        if (b.__showcase.score !== a.__showcase.score) {
          return b.__showcase.score - a.__showcase.score;
        }

        return new Date(b.updated_at) - new Date(a.updated_at);
      });

    return scored.slice(0, limit);
  }

  extractRepoIdentity(repo) {
    const fullName = String(repo?.full_name || '').trim();
    if (fullName.includes('/')) {
      const [owner, name] = fullName.split('/');
      return { fullName, owner, name };
    }

    const htmlUrl = String(repo?.html_url || '').trim();
    if (htmlUrl) {
      try {
        const parsed = new URL(htmlUrl);
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parts.length >= 2) {
          return {
            fullName: `${parts[0]}/${parts[1]}`,
            owner: parts[0],
            name: parts[1],
          };
        }
      } catch {
        return null;
      }
    }

    return null;
  }

  getActivityStorageKey(fullName) {
    const slug = String(fullName || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');
    return `${this.activityStoragePrefix}${slug}`;
  }

  readRepoActivityCache(fullName) {
    if (!fullName) return null;

    const inMemory = this.repoActivityCache.get(fullName);
    if (inMemory && Date.now() - inMemory.timestamp < this.activityCacheDuration) {
      return inMemory.data;
    }

    try {
      const key = this.getActivityStorageKey(fullName);
      const cachedRaw = localStorage.getItem(key);
      if (!cachedRaw) return null;

      const parsed = JSON.parse(cachedRaw);
      if (!parsed?.data || !parsed?.timestamp) return null;
      if (parsed?.version !== this.activitySchemaVersion) return null;
      if (Date.now() - parsed.timestamp >= this.activityCacheDuration) return null;

      this.repoActivityCache.set(fullName, parsed);
      return parsed.data;
    } catch {
      return null;
    }
  }

  writeRepoActivityCache(fullName, data) {
    if (!fullName || !data) return;

    const payload = {
      timestamp: Date.now(),
      version: this.activitySchemaVersion,
      data,
    };

    this.repoActivityCache.set(fullName, payload);

    try {
      const key = this.getActivityStorageKey(fullName);
      localStorage.setItem(key, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors.
    }
  }

  parseCommitDate(commit) {
    return commit?.commit?.author?.date || commit?.commit?.committer?.date || '';
  }

  buildGitHubProxyUrl(url) {
    try {
      const parsed = new URL(url);
      if (parsed.origin !== 'https://api.github.com') return '';
      const pathWithQuery = `${parsed.pathname}${parsed.search || ''}`;
      const isLocal =
        typeof window !== 'undefined' &&
        ['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(window.location.hostname);

      if (isLocal) {
        return `/api/github/proxy?path=${encodeURIComponent(pathWithQuery)}`;
      }

      // GitHub Pages: skip Vercel proxy (CORS / 402). Use edge proxy or direct API.
      if (typeof window !== 'undefined' && isStaticMirrorHost(window.location.hostname)) {
        const base =
          globalThis.APP_CONFIG?.apiBaseUrl ||
          globalThis.buildConfig?.apiBaseUrl ||
          'https://assistme-chat.mangeshraut712.workers.dev';
        if (base && !/mangeshraut\.pro|vercel\.app/i.test(base)) {
          return `${base.replace(/\/$/, '')}/api/github/proxy?path=${encodeURIComponent(pathWithQuery)}`;
        }
        return '';
      }
      const base =
        globalThis.APP_CONFIG?.apiBaseUrl ||
        (typeof globalThis.buildConfig !== 'undefined' && globalThis.buildConfig.apiBaseUrl) ||
        '';
      const apiBaseNormalized = base ? base.replace(/\/$/, '') : '';
      return apiBaseNormalized
        ? `${apiBaseNormalized}/api/github/proxy?path=${encodeURIComponent(pathWithQuery)}`
        : `/api/github/proxy?path=${encodeURIComponent(pathWithQuery)}`;
    } catch {
      return '';
    }
  }

  async fetchJson(url, headers = {}) {
    const proxyUrl = this.buildGitHubProxyUrl(url);

    if (proxyUrl) {
      try {
        const response = await fetch(proxyUrl, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        });
        if (response.ok && !response.headers.get('x-github-proxy-degraded')) {
          return await response.json();
        }
        if (typeof window !== 'undefined' && isStaticMirrorHost(window.location.hostname)) {
          return null;
        }
      } catch {
        if (typeof window !== 'undefined' && isStaticMirrorHost(window.location.hostname)) {
          return null;
        }
        // Fall through to direct GitHub call on non-Pages hosts.
      }
    }

    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  }

  async fetchJsonWithMeta(url, headers = {}) {
    const proxyUrl = this.buildGitHubProxyUrl(url);

    const attemptFetch = async targetUrl => {
      const response = await fetch(targetUrl, { headers, signal: AbortSignal.timeout(8000) });
      const link = response.headers.get('link') || '';
      const ok = response.ok && !response.headers.get('x-github-proxy-degraded');
      const data = ok ? await response.json() : null;
      return {
        ok,
        status: response.status,
        link,
        data,
      };
    };

    if (proxyUrl) {
      try {
        const proxied = await attemptFetch(proxyUrl);
        // Never fall through to api.github.com from github.io — unauthenticated
        // direct calls 403 and poison PageSpeed Best Practices (console network errors).
        if (typeof window !== 'undefined' && isStaticMirrorHost(window.location.hostname)) {
          return proxied;
        }
        if (proxied.ok || proxied.status === 404) {
          return proxied;
        }
      } catch {
        if (typeof window !== 'undefined' && isStaticMirrorHost(window.location.hostname)) {
          return { ok: false, status: 0, link: '', data: null };
        }
        // Fall through to direct GitHub call on non-Pages hosts.
      }
    }

    try {
      return await attemptFetch(url);
    } catch {
      return {
        ok: false,
        status: 0,
        link: '',
        data: null,
      };
    }
  }

  getLastPageFromLink(linkHeader = '') {
    if (!linkHeader) return null;

    const candidates = linkHeader.split(',').flatMap(part => {
      const trimmed = part.trim();
      return trimmed ? [trimmed] : [];
    });

    const last = candidates.find(part => part.includes('rel="last"'));
    const next = candidates.find(part => part.includes('rel="next"'));
    const target = last || next;
    if (!target) return null;

    const match = target.match(/[?&]page=(\d+)/);
    if (!match) return null;

    const page = Number.parseInt(match[1], 10);
    return Number.isFinite(page) && page > 0 ? page : null;
  }

  toFiniteMetric(value) {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  getPopularityScore(repo) {
    const activity = repo.__activity || {};
    const stars = Number(repo.stargazers_count || 0);
    const forks = Number(repo.forks_count || 0);
    const watchers = Number(repo.watchers_count || 0);
    const commits30d = Number(activity.commits30d || 0);
    const contributors = Number(activity.contributors || 0);
    const showcaseQuality = Number(repo.__showcase?.score || 0);

    return (
      stars * 5 + forks * 7 + watchers * 2 + commits30d * 4 + contributors * 3 + showcaseQuality
    );
  }

  async fetchRepoActivity(repo) {
    const identity = this.extractRepoIdentity(repo);
    if (!identity) {
      return {
        commits30d: null,
        commitSample: 0,
        contributors: null,
        contributorLogins: [],
        commitsSinceRelease: null,
        latestRelease: null,
        releaseChecked: false,
        latestCommitAt: repo?.pushed_at || repo?.updated_at || '',
        unavailable: true,
      };
    }

    const cached = this.readRepoActivityCache(identity.fullName);
    if (cached) return cached;

    const headers = { Accept: 'application/vnd.github+json' };
    const baseUrl = `https://api.github.com/repos/${identity.owner}/${identity.name}`;
    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const shouldFetchRelease = repo?.has_releases !== false;

    const [commitsMeta, contributorsMeta, releaseMeta] = await Promise.all([
      this.fetchJsonWithMeta(
        `${baseUrl}/commits?per_page=1&since=${encodeURIComponent(since30d)}`,
        headers
      ),
      this.fetchJsonWithMeta(`${baseUrl}/contributors?per_page=100&anon=1`, headers),
      shouldFetchRelease
        ? this.fetchJsonWithMeta(`${baseUrl}/releases?per_page=1`, headers)
        : Promise.resolve({ ok: false, status: 204, link: '', data: null }),
    ]);

    const commitsPayload = Array.isArray(commitsMeta.data) ? commitsMeta.data : null;
    const contributorsPayload = Array.isArray(contributorsMeta.data) ? contributorsMeta.data : null;
    const latestReleasePayload = Array.isArray(releaseMeta.data)
      ? releaseMeta.data[0]
      : releaseMeta.data;
    const latestRelease = releaseMeta.ok
      ? this.normalizeReleasePayload(latestReleasePayload)
      : null;
    const releaseChecked = !shouldFetchRelease || releaseMeta.ok || releaseMeta.status === 404;

    let commits30d = null;
    let latestCommitAt = repo?.pushed_at || repo?.updated_at || '';
    if (commitsMeta.ok && commitsPayload) {
      if (commitsPayload.length === 0) {
        commits30d = 0;
      } else {
        const pageCount = this.getLastPageFromLink(commitsMeta.link);
        commits30d = pageCount || commitsPayload.length;
        latestCommitAt = this.parseCommitDate(commitsPayload[0]) || latestCommitAt;
      }
    }

    let contributorCount = null;
    let contributorLogins = [];
    if (contributorsMeta.ok && contributorsPayload) {
      if (contributorsPayload.length === 0) {
        contributorCount = 0;
      } else {
        contributorCount = contributorsPayload.length;
        contributorLogins = contributorsPayload
          .filter(entry => {
            const type = String(entry?.type || '').toLowerCase();
            const login = String(entry?.login || '').toLowerCase();
            if (type === 'bot') return false;
            if (login.endsWith('[bot]') || login.includes('bot]')) return false;
            return true;
          })
          .map(entry => String(entry?.login || entry?.name || '').trim())
          .filter(Boolean);
      }
    }

    let commitsSinceRelease = null;
    const releaseDate = latestRelease?.publishedAt || latestRelease?.createdAt || '';
    if (releaseDate) {
      const releaseCommitsMeta = await this.fetchJsonWithMeta(
        `${baseUrl}/commits?per_page=1&since=${encodeURIComponent(releaseDate)}`,
        headers
      );
      const releaseCommitsPayload = Array.isArray(releaseCommitsMeta.data)
        ? releaseCommitsMeta.data
        : null;

      if (releaseCommitsMeta.ok && releaseCommitsPayload) {
        if (releaseCommitsPayload.length === 0) {
          commitsSinceRelease = 0;
        } else {
          const pageCount = this.getLastPageFromLink(releaseCommitsMeta.link);
          commitsSinceRelease = pageCount || releaseCommitsPayload.length;
        }
      }
    }

    const unavailable = commits30d === null && contributorCount === null && !releaseChecked;

    const activity = {
      commits30d,
      commitSample: Number.isFinite(commits30d) ? commits30d : 0,
      contributors: contributorCount,
      contributorLogins,
      commitsSinceRelease,
      latestRelease,
      releaseChecked,
      latestCommitAt,
      unavailable,
    };

    this.writeRepoActivityCache(identity.fullName, activity);
    return activity;
  }

  async hydrateReposWithActivity(repos = []) {
    if (!Array.isArray(repos) || repos.length === 0) return repos;

    await Promise.all(
      repos.map(async repo => {
        if (!repo || repo.__activityLoaded) return;
        const activity = await this.fetchRepoActivity(repo);
        repo.__activity = activity;
        repo.__activityLoaded = true;
      })
    );

    return repos;
  }

  getRepoMeta(repo) {
    const language = repo.language || 'Software';
    return {
      kicker: language === 'Unknown' ? 'Open-source repository' : `${language} repository`,
    };
  }

  getRepoMedia(repo, topics) {
    const screenshot = REPO_SCREENSHOTS[String(repo.name || '').toLowerCase()];
    if (screenshot) {
      return {
        src: sitePath(screenshot.file),
        alt: screenshot.alt,
        caption: screenshot.caption || `Screenshot from the ${repo.name} README.`,
        screenshot: true,
        label: screenshot.label || 'Product preview',
        crop: screenshot.crop || null,
        tone: screenshot.tone || null,
        width: screenshot.width || 1440,
        height: screenshot.height || 900,
      };
    }

    return {
      src: this.buildProjectMedia(repo, topics),
      alt: `Concept map of ${repo.name}, based on its repository language and topics`,
      caption:
        'Conceptual map generated from the repository language and topics. Open the source for implementation details.',
      screenshot: false,
      width: 1200,
      height: 675,
    };
  }

  findRepoByName(name) {
    if (!name) return null;
    const target = String(name).toLowerCase();
    if (Array.isArray(this.cache)) {
      const found = this.cache.find(
        r => r.name?.toLowerCase() === target || r.full_name?.toLowerCase() === target
      );
      if (found) return found;
    }
    return (
      this.fallbackRepos.find(
        r => r.name?.toLowerCase() === target || r.full_name?.toLowerCase() === target
      ) || null
    );
  }

  initModal() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('repo-preview-modal')) {
      this.previewModal = document.getElementById('repo-preview-modal');
      return;
    }

    const modalHTML = `
      <div id="repo-preview-modal" hidden class="blog-modal hidden" role="dialog" aria-modal="true" aria-labelledby="repo-modal-title" aria-hidden="true">
        <div class="blog-modal-overlay" data-repo-close></div>
        <div class="blog-modal-container" tabindex="-1">
          <button class="blog-modal-close" type="button" aria-label="Close project preview" data-repo-close>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 2.5l9 9M11.5 2.5l-9 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          </button>
          <div class="blog-modal-content" id="repo-modal-body"></div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHTML);
    this.previewModal = document.getElementById('repo-preview-modal');

    this.previewModal.addEventListener('click', e => {
      if (e.target.closest('[data-repo-close]')) {
        this.closeRepoPreview();
      }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Tab' && this.previewModal?.classList.contains('active')) {
        const controls = [
          ...this.previewModal.querySelectorAll('a[href],button:not([disabled]),[tabindex="0"]'),
        ].filter(el => el.getClientRects().length);
        const first = controls[0],
          last = controls.at(-1);
        if (
          e.shiftKey &&
          (document.activeElement === first || !this.previewModal.contains(document.activeElement))
        ) {
          e.preventDefault();
          last?.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last || !this.previewModal.contains(document.activeElement))
        ) {
          e.preventDefault();
          first?.focus();
        }
      }
      if (
        e.key === 'Escape' &&
        this.previewModal &&
        !this.previewModal.classList.contains('hidden')
      ) {
        this.closeRepoPreview();
      }
    });

    document.addEventListener('click', e => {
      const previewTrigger = e.target.closest('[data-repo-preview]');
      if (previewTrigger) {
        e.preventDefault();
        const repoName = previewTrigger.dataset.repoPreview;
        if (repoName) {
          this.openRepoPreview(repoName);
          this.lastModalFocus = previewTrigger;
        }
        return;
      }

      const cloneBtn = e.target.closest('.project-preview__clone-btn');
      if (cloneBtn) {
        e.preventDefault();
        const cmd = cloneBtn.dataset.repoClone || '';
        if (cmd) {
          Promise.resolve()
            .then(() => navigator.clipboard.writeText(`git clone ${cmd}`))
            .then(() => {
              const span = cloneBtn.querySelector('span');
              if (span) {
                const orig = span.textContent;
                span.textContent = 'Copied git clone! ✓';
                setTimeout(() => {
                  span.textContent = orig;
                }, 2000);
              }
            })
            .catch(() => {
              const status = document.getElementById('repo-copy-status');
              if (status)
                status.textContent =
                  'Copy was blocked. Open the repository and use its Code menu to copy the clone URL.';
            });
        }
      }
    });

    const tryOpenFromHash = () => {
      const match = window.location.hash.match(/^#repo-read-([^&]+)/);
      if (!match) return;
      try {
        this.openRepoPreview(decodeURIComponent(match[1]));
      } catch {
        /* Invalid URL encoding. */
      }
    };

    window.addEventListener('hashchange', tryOpenFromHash);
    setTimeout(tryOpenFromHash, 100);
  }

  openRepoPreview(repoName) {
    if (!this.previewModal) return;
    const repo = this.findRepoByName(repoName);
    if (!repo) return;

    this.lastModalFocus = document.activeElement;
    const modalBody = document.getElementById('repo-modal-body');
    if (!modalBody) return;

    const meta = this.getRepoMeta(repo);
    const safeName = this.escapeHtml(repo.name);
    const links = this.getProjectLinks(repo);
    const safeProjectUrl = this.escapeHtml(links.destination);
    const safeRepoUrl = this.escapeHtml(links.repository);
    const homepage = this.normalizeHomepageUrl(repo.homepage, repo.html_url);
    const hasDemo = Boolean(homepage);
    const safeHomepage = hasDemo ? this.escapeHtml(homepage) : '';
    const safeUpdated = this.formatRelativeDateCompact(repo.updated_at);
    const safeBranch = this.escapeHtml(repo.default_branch || 'main');
    const safeLicense = this.escapeHtml(repo.license?.spdx_id || 'Not specified');
    const topics = this.getTopics(repo);
    const projectMedia = this.getRepoMedia(repo, topics);
    const topicsHtml = topics
      .slice(0, 8)
      .map(tag => `<span class="blog-topic-pill">${this.escapeHtml(tag)}</span>`)
      .join('');

    modalBody.innerHTML = `
      <article class="blog-article blog-article--editorial project-preview" data-repo-name="${safeName}">
        <header class="article-header">
          <p class="article-kicker">${this.escapeHtml(meta.kicker)}</p>
          <p class="blog-preview__eyebrow">Repository preview</p>
          <h2 class="article-title" id="repo-modal-title">${safeName}</h2>
          <p class="article-promise">${this.escapeHtml(REPO_SCREENSHOTS[String(repo.name || '').toLowerCase()]?.summary || repo.description || 'See the repository for details.')}</p>
          <div class="article-byline article-byline--editorial">
            <img class="article-byline__avatar" src="${sitePath('/assets/images/profile.webp')}" width="40" height="40" alt="Mangesh Raut" loading="lazy" decoding="async" />
            <div class="article-byline__text">
              <span class="article-byline__name">Mangesh Raut</span>
              <span class="article-byline__meta">
                <span>Updated ${safeUpdated}</span>
                <span aria-hidden="true">·</span>
                <span>Branch: ${safeBranch}</span>
                <span aria-hidden="true">·</span>
                <span>License: ${safeLicense}</span>
              </span>
            </div>
          </div>
          <div class="article-tags blog-tags--pills">${topicsHtml}</div>
        </header>

        <figure class="project-preview__media ${projectMedia.screenshot ? 'project-preview__media--screenshot' : ''}">
          <img src="${projectMedia.src}" alt="${this.escapeHtml(projectMedia.alt)}" width="${projectMedia.width}" height="${projectMedia.height}" decoding="async">
          <figcaption>${this.escapeHtml(projectMedia.caption)}</figcaption>
        </figure>

        <div class="project-preview__top-actions">
          <a class="blog-read-btn project-preview__action-primary" href="${safeProjectUrl}" target="_blank" rel="noopener noreferrer">
            <i class="fab fa-github" aria-hidden="true"></i> ${links.label || 'View on GitHub'} <i class="fas fa-arrow-right" aria-hidden="true"></i>
          </a>
          ${hasDemo ? `<a class="project-action-btn btn-demo" href="${safeHomepage}" target="_blank" rel="noopener noreferrer"><i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i> Project website</a>` : ''}
          <button type="button" class="project-preview__clone-btn" data-repo-clone="${safeRepoUrl}.git">
            <i class="fas fa-terminal" aria-hidden="true"></i> <span>git clone ${safeRepoUrl}.git</span>
          </button>
        </div>

        <div class="project-preview__telemetry-section">
          <h3 class="project-preview__section-title">Repository details</h3>
          <div class="project-kpi-grid project-kpi-grid--modal">
            <div class="project-kpi-card-modal"><span>Primary language</span><strong>${this.escapeHtml(repo.language || 'Not specified')}</strong></div>
            <div class="project-kpi-card-modal"><span>Stars</span><strong>${this.escapeHtml(repo.stargazers_count || 0)}</strong></div>
            <div class="project-kpi-card-modal"><span>Forks</span><strong>${this.escapeHtml(repo.forks_count || 0)}</strong></div>
            <div class="project-kpi-card-modal"><span>Open issues</span><strong>${this.escapeHtml(repo.open_issues_count || 0)}</strong></div>
          </div>
        </div>

        <p id="repo-copy-status" role="status"></p>
        <div class="blog-preview__footer-actions">
          <a class="blog-read-btn blog-preview__read-complete" href="${safeProjectUrl}" target="_blank" rel="noopener noreferrer" aria-label="Explore ${safeName} on GitHub">
            <i class="fab fa-github" aria-hidden="true"></i> ${links.label || 'Explore Repository'} <i class="fas fa-arrow-right" aria-hidden="true"></i>
          </a>
          ${hasDemo ? `<a class="project-action-btn btn-demo" href="${safeHomepage}" target="_blank" rel="noopener noreferrer"><i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i> Open project website</a>` : ''}
          <button type="button" class="blog-preview__close-action-btn" data-repo-close aria-label="Close repository preview">
            Close preview
          </button>
        </div>
      </article>
    `;

    this.previewModal.hidden = false;
    this.previewModal.classList.remove('hidden');
    void this.previewModal.offsetHeight;
    this.previewModal.classList.add('active');
    this.previewModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    this.previewModal.querySelector('[data-repo-close].blog-modal-close')?.focus();
    document.documentElement.classList.add('blog-modal-open');

    try {
      const nextHash = `#repo-read-${encodeURIComponent(repo.name)}`;
      if (window.location.hash !== nextHash) {
        history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}${nextHash}`
        );
      }
    } catch {
      // ignore history errors
    }

    requestAnimationFrame(() => {
      // Keep any keyboard movement made after opening; focus is set synchronously above.
      this.previewModal.querySelector('.blog-modal-container')?.scrollTo?.(0, 0);
      modalBody.scrollTop = 0;
    });
  }

  closeRepoPreview() {
    if (!this.previewModal) return;
    this.previewModal.classList.remove('active');
    this.previewModal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    document.documentElement.classList.remove('blog-modal-open');

    try {
      if (window.location.hash.startsWith('#repo-read-')) {
        history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}#projects`
        );
      }
    } catch {
      // ignore history errors
    }

    const restore = this.lastModalFocus;
    const restoreRepoName = restore?.dataset?.repoPreview;
    this.lastModalFocus = null;

    setTimeout(() => {
      if (!this.previewModal.classList.contains('active')) {
        this.previewModal.hidden = true;
        this.previewModal.classList.add('hidden');
      }
      const currentTrigger = restoreRepoName
        ? Array.from(document.querySelectorAll('[data-repo-preview]')).find(
            trigger => trigger.dataset.repoPreview === restoreRepoName
          )
        : null;
      const focusTarget = restore?.isConnected ? restore : currentTrigger;
      if (focusTarget && typeof focusTarget.focus === 'function') {
        try {
          focusTarget.focus();
        } catch {
          // ignore focus errors
        }
      }
    }, 300);
  }

  buildProjectMedia(repo, topics) {
    // Editorial topic map from public repository metadata, never a product screenshot.
    const xml = value =>
      String(value || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;');
    const name = String(repo.name || 'Repository');
    const language = String(repo.language || 'Source code');
    const labels = [
      language,
      ...topics.slice(0, 2).map(topic => String(topic).replaceAll('-', ' ')),
    ];
    while (labels.length < 3) labels.push('GitHub repository');
    const hash = [...name].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
    const palettes = [
      ['#071f3d', '#0066cc', '#63dcff'],
      ['#1b183f', '#6654d7', '#c0a8ff'],
      ['#092d32', '#008e95', '#9debd7'],
      ['#302036', '#ae4684', '#ffc79a'],
      ['#142638', '#4079a8', '#b7def9'],
    ];
    const [deep, mid, bright] = palettes[hash % palettes.length];
    const title = name.length > 25 ? `${name.slice(0, 24)}…` : name;
    const subtitle = language.length > 19 ? `${language.slice(0, 18)}…` : language;
    const chip = (x, y, label, width) =>
      `<rect x="${x}" y="${y}" width="${width}" height="66" rx="22" fill="#ffffff" fill-opacity=".11" stroke="#ffffff" stroke-opacity=".32"/><text x="${x + 24}" y="${y + 40}" font-size="22" font-weight="600" fill="#ffffff">${xml(label.length > 19 ? `${label.slice(0, 18)}…` : label)}</text>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" role="img" aria-label="Concept map for ${xml(name)}">
      <defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="${deep}"/><stop offset="1" stop-color="${mid}"/></linearGradient><radialGradient id="glow"><stop stop-color="${bright}" stop-opacity=".65"/><stop offset="1" stop-color="${bright}" stop-opacity="0"/></radialGradient><pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#ffffff" stroke-opacity=".08"/></pattern></defs>
      <rect width="1200" height="675" fill="url(#bg)"/><rect width="1200" height="675" fill="url(#grid)"/><circle cx="930" cy="95" r="360" fill="url(#glow)" opacity=".62"/>
      <rect x="62" y="58" width="252" height="46" rx="23" fill="#ffffff" fill-opacity=".14" stroke="#ffffff" stroke-opacity=".29"/><text x="84" y="88" font-family="Arial,sans-serif" font-size="19" font-weight="700" letter-spacing="2" fill="#ffffff">REPOSITORY MAP</text>
      <text x="62" y="205" font-family="Arial,sans-serif" font-size="54" font-weight="700" letter-spacing="-2" fill="#ffffff">${xml(title)}</text><text x="64" y="252" font-family="Arial,sans-serif" font-size="24" fill="#dceeff">${xml(subtitle)} · public GitHub metadata</text>
      <path d="M120 386H1082M190 386V440M600 386V440M1010 386V440" fill="none" stroke="${bright}" stroke-opacity=".67" stroke-width="3" stroke-linecap="round"/>
      <circle cx="190" cy="386" r="10" fill="${bright}"/><circle cx="600" cy="386" r="10" fill="${bright}"/><circle cx="1010" cy="386" r="10" fill="${bright}"/>
      ${chip(62, 452, labels[0], 325)}${chip(438, 452, labels[1], 325)}${chip(814, 452, labels[2], 325)}
      <text x="64" y="625" font-family="Arial,sans-serif" font-size="20" letter-spacing="1" fill="#ffffff" fill-opacity=".75">LANGUAGE AND REPOSITORY TOPICS</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  createProjectCard(repo, _index) {
    const showcase = repo.__showcase || this.getShowcaseScore(repo);
    const language =
      REPO_SCREENSHOTS[String(repo.name || '').toLowerCase()]?.language ||
      repo.language ||
      'Unknown';
    const description =
      REPO_SCREENSHOTS[String(repo.name || '').toLowerCase()]?.summary ||
      repo.description ||
      'No repository description provided yet.';
    const stars = Number(repo.stargazers_count || 0);
    const forks = Number(repo.forks_count || 0);
    const openIssues = Number(repo.open_issues_count || 0);
    const watchers = Number(repo.watchers_count || 0);

    const activity = repo.__activity || {};
    const commits30d = this.toFiniteMetric(activity.commits30d);
    const contributors = this.toFiniteMetric(activity.contributors);
    const latestCommitAt = activity.latestCommitAt || repo.pushed_at || repo.updated_at || '';
    const releaseSignal = this.getReleaseSignal(repo, activity);
    const releaseKey = ['attention', 'active', 'busy', 'fresh', 'released', 'open'].includes(
      releaseSignal.key
    )
      ? releaseSignal.key
      : 'open';

    const homepage = this.normalizeHomepageUrl(repo.homepage, repo.html_url);
    const hasDemo = Boolean(homepage);
    const repoPath = repo.full_name || `${this.username}/${repo.name}`;
    const repoLicense = repo.license?.spdx_id || '';
    const repoSize = Number.isFinite(repo.size) ? repo.size : '';
    const repoBranch = repo.default_branch || '';
    const aiInsight = this.buildAiInsight(repo, showcase);
    const topics = this.getTopics(repo);
    const projectMedia = this.getRepoMedia(repo, topics);

    const safeName = this.escapeHtml(repo.name);
    const safeRepoPath = this.escapeHtml(repoPath);
    const safeDescription = this.escapeHtml(description);
    const safeLanguage = this.escapeHtml(language);
    const links = this.getProjectLinks(repo);
    const safeProjectUrl = this.escapeHtml(links.destination);
    const safeRepoUrl = this.escapeHtml(links.repository);
    const safeHomepage = hasDemo ? this.escapeHtml(homepage) : '';
    const safeInsight = this.escapeHtml(aiInsight);
    const safeScore = this.escapeHtml(showcase.score);
    const safeLicense = this.escapeHtml(repoLicense);
    const safeBranch = this.escapeHtml(repoBranch);
    const safeRepoSize = this.escapeHtml(repoSize);
    const safeOpenIssues = this.escapeHtml(openIssues);
    const safeReleaseKey = this.escapeHtml(releaseKey);
    const safeReleaseLabel = this.escapeHtml(releaseSignal.label);
    const safeReleaseTag = this.escapeHtml(releaseSignal.tagName || '');
    const safeReleaseDate = this.escapeHtml(releaseSignal.releaseDate || '');
    const safeReleaseUrl = this.escapeHtml(releaseSignal.latestRelease?.htmlUrl || '');
    const safeReleaseCommits = this.escapeHtml(
      releaseSignal.commitsSinceRelease === null ? '' : releaseSignal.commitsSinceRelease
    );
    const topicsJson = this.escapeHtml(JSON.stringify(topics));
    const updatedAt = this.escapeHtml(repo.updated_at || '');
    const createdAt = this.escapeHtml(repo.created_at || '');
    const pushedAt = this.escapeHtml(repo.pushed_at || '');
    const lastCommitAtSafe = this.escapeHtml(latestCommitAt);

    const pushedAgeDays = this.getRepoAgeDays(repo?.pushed_at || repo?.updated_at);
    const isRecentlyActive = Number.isFinite(pushedAgeDays) && pushedAgeDays <= 7;
    const projectKind = repo.fork ? 'Fork' : projectMedia.label || 'Repository';
    const langColor = this.getLanguageColor(language);
    const kickerLanguage = language === 'Unknown' ? 'Software' : safeLanguage;
    const langDotHtml =
      language !== 'Unknown'
        ? `<span class="project-lang-dot" style="background-color: ${langColor};" aria-hidden="true"></span>`
        : '';
    const kickerHtml = `<p class="project-kicker">${langDotHtml}<span class="project-kicker-lang">${kickerLanguage}</span> <span aria-hidden="true">·</span> <span class="project-kicker-kind">${projectKind}</span>${isRecentlyActive ? '<span class="project-pulse-dot" title="Pushed in the last 7 days"></span>' : ''}</p>`;
    const topicsHtml =
      topics.length > 0
        ? topics
            .slice(0, 3)
            .map(topic => `<span class="project-tag">${this.escapeHtml(topic)}</span>`)
            .join('')
        : '';
    const demoHtml = hasDemo
      ? `<a href="${safeHomepage}" target="_blank" rel="noopener noreferrer" class="project-action-btn btn-demo" aria-label="Open ${safeName} project website">
                <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i>
                <span>Website</span>
              </a>`
      : '';

    return `
      <article class="showcase-project-card apple-3d-project group lg-interactive ${hasDemo ? 'has-live-demo' : ''}" data-lg-interactive data-repo-name="${safeName}" data-release-status="${safeReleaseKey}" aria-label="${safeName} project card">
        <figure class="project-media ${projectMedia.screenshot ? 'project-media--screenshot' : ''} ${projectMedia.crop === 'left' ? 'project-media--cover-left' : ''} ${projectMedia.tone === 'dark' ? 'project-media--dark' : ''}">
          <button type="button" class="project-media-open" data-repo-preview="${safeName}" aria-label="Explore ${safeName} project details">
            <img src="${projectMedia.src}" alt="${this.escapeHtml(projectMedia.alt)}" loading="lazy" decoding="async" width="${projectMedia.width}" height="${projectMedia.height}">
            <span class="project-media-cue" aria-hidden="true">Explore project <i class="fas fa-arrow-up-right-from-square"></i></span>
          </button>
        </figure>
        <div class="project-header">
          ${kickerHtml}
          <div class="project-title-wrap">
            <h3 class="project-title">
              <button type="button" class="project-title-btn" data-repo-preview="${safeName}" aria-label="Explore ${safeName} project details">
                <span class="project-title-text">${safeName}</span>
              </button>
            </h3>
          </div>
          <p class="project-description" title="${safeDescription || 'No description available'}">${safeDescription || 'No description available'}</p>
          ${topicsHtml ? `<div class="project-meta-row" aria-label="Repository topics"><div class="project-tech-pills">${topicsHtml}</div></div>` : ''}
          <dl class="project-signal-grid" aria-label="Repository signals">
            <div><dt><i class="fas fa-star" aria-hidden="true"></i> Stars</dt><dd>${this.formatCompactNumber(stars)}</dd></div>
            <div><dt><i class="fas fa-code-fork" aria-hidden="true"></i> Forks</dt><dd>${this.formatCompactNumber(forks)}</dd></div>
            <div><dt><i class="fas fa-code-branch" aria-hidden="true"></i> Last push</dt><dd>${this.escapeHtml(this.formatRelativeDateCompact(repo.pushed_at || repo.updated_at))}</dd></div>
          </dl>
        </div>

        <div class="project-footer ${hasDemo ? 'has-demo' : 'no-demo'}">
          ${demoHtml}
          <a
            href="${safeProjectUrl}"
            target="_blank"
            rel="noopener noreferrer"
            class="project-action-btn btn-github"
            aria-label="Open ${safeName} on GitHub"
          >
            <i class="fab fa-github" aria-hidden="true"></i>
            <span>${links.label || 'View code'}</span>
          </a>
          <details class="project-more">
            <summary aria-label="More actions for ${safeName}" title="More actions for ${safeName}"><i class="fas fa-ellipsis" aria-hidden="true"></i><span class="sr-only">More actions</span></summary>
            <div class="project-more-menu">
          <button
            type="button"
            class="project-action-btn btn-ar"
            data-project-name="${safeName}"
            data-project-full-name="${safeRepoPath}"
            data-project-url="${safeProjectUrl}"
            data-project-demo-url="${safeHomepage}"
            data-project-repo-url="${safeRepoUrl}"
            data-project-updated-at="${updatedAt}"
            data-project-created-at="${createdAt}"
            data-project-stars="${stars}"
            data-project-forks="${forks}"
            data-project-open-issues="${safeOpenIssues}"
            data-project-watchers="${watchers}"
            data-project-size-kb="${safeRepoSize}"
            data-project-license="${safeLicense}"
            data-project-default-branch="${safeBranch}"
            data-project-pushed-at="${pushedAt}"
            data-project-last-commit-at="${lastCommitAtSafe}"
            data-project-release-status="${safeReleaseKey}"
            data-project-release-status-label="${safeReleaseLabel}"
            data-project-release-tag="${safeReleaseTag}"
            data-project-release-url="${safeReleaseUrl}"
            data-project-release-published-at="${safeReleaseDate}"
            data-project-release-commits-since="${safeReleaseCommits}"
            data-project-release-checked="${releaseSignal.releaseChecked ? 'true' : 'false'}"
            data-project-commits-30d="${commits30d === null ? '' : commits30d}"
            data-project-contributors="${contributors === null ? '' : contributors}"
            data-project-score="${safeScore}"
            data-project-language="${safeLanguage}"
            data-project-topics="${topicsJson}"
            data-project-ai-insight="${safeInsight}"
            aria-label="${safeName}: Spatial View"
          >
            <i class="fas fa-cube" aria-hidden="true"></i>
            <span>Spatial view</span>
          </button>
          <button type="button" class="project-clone-btn" data-repo-clone="${safeRepoUrl}.git" title="Copy git clone ${safeRepoUrl}.git" aria-label="Copy git clone command for ${safeName}">
            <i class="fas fa-terminal" aria-hidden="true"></i>
            <span class="clone-label">Copy clone command</span>
          </button>
            </div>
          </details>
        </div>
      </article>
    `;
  }

  async renderProjects(containerId = 'github-projects-container', limit = 12) {
    const container = document.getElementById(containerId);
    if (!container) {
      console.error(`Container with id "${containerId}" not found`);
      return;
    }

    // Keep existing shell if present (avoids flash of empty + double spinner)
    if (
      !container.querySelector(
        '.project-loading-state, .projects-loading-container, .apple-3d-project, .showcase-project-card'
      )
    ) {
      container.innerHTML = `
      <div class="projects-grid-full project-loading-state" role="status" aria-live="polite">
        <div class="project-loading-inner">
          <div class="loading-spinner" aria-hidden="true"></div>
          <p class="text-secondary loading-message">Loading projects from GitHub…</p>
        </div>
      </div>
    `;
    }

    try {
      const repos = await this.fetchRepositories();
      const showcaseRepos = this.getShowcaseRepos(repos, limit);

      if (showcaseRepos.length === 0) {
        container.innerHTML = `
          <div class="projects-grid-full project-empty-state">
            <i class="fas fa-folder-open project-state-icon" aria-hidden="true"></i>
            <p class="text-secondary">No showcase-ready repositories found</p>
            <p class="text-secondary"><a href="https://github.com/mangeshraut712" target="_blank" rel="noopener noreferrer">View GitHub profile</a></p>
          </div>
        `;
        return;
      }

      await this.hydrateReposWithActivity(showcaseRepos);

      const projectsHTML = showcaseRepos
        .map((repo, index) => this.createProjectCard(repo, index))
        .join('');

      container.innerHTML = projectsHTML;

      window.dispatchEvent(new CustomEvent('projects:rendered'));
      window.dispatchEvent(new CustomEvent('liquid-glass:sync-chrome'));

      if (window.PremiumEnhancements && window.PremiumEnhancements.applyTiltToElement) {
        const newCards = container.querySelectorAll('.apple-3d-project');
        newCards.forEach(card => window.PremiumEnhancements.applyTiltToElement(card));
      }
    } catch (error) {
      console.warn('[GitHubProjects] Failed to render projects:', error);
      container.innerHTML = `
        <div class="projects-grid-full project-empty-state">
          <i class="fas fa-exclamation-triangle project-state-icon project-state-icon-danger" aria-hidden="true"></i>
          <p class="text-secondary">Could not load live GitHub projects right now.</p>
          <p class="text-secondary"><a href="https://github.com/mangeshraut712?tab=repositories" target="_blank" rel="noopener noreferrer">Browse repositories on GitHub</a></p>
        </div>
      `;
    }
  }

  async getStats() {
    const repos = await this.fetchRepositories();

    const stats = {
      totalRepos: repos.length,
      totalStars: repos.reduce((sum, repo) => sum + Number(repo.stargazers_count || 0), 0),
      totalForks: repos.reduce((sum, repo) => sum + Number(repo.forks_count || 0), 0),
      languages: {},
      mostStarred: repos.reduce((max, repo) =>
        Number(repo.stargazers_count || 0) > Number(max.stargazers_count || 0) ? repo : max
      ),
      recentlyUpdated: repos[0],
    };

    repos.forEach(repo => {
      if (!repo.language) return;
      stats.languages[repo.language] = (stats.languages[repo.language] || 0) + 1;
    });

    return stats;
  }

  // Search repositories by name, description, or topics
  async searchRepos(query) {
    if (!query || query.trim().length === 0) {
      return [];
    }

    const repos = await this.fetchRepositories();
    const queryLower = query.toLowerCase().trim();

    return repos.filter(repo => {
      const nameMatch = repo.name?.toLowerCase().includes(queryLower);
      const descMatch = repo.description?.toLowerCase().includes(queryLower);
      const topicMatch = repo.topics?.some(topic => topic?.toLowerCase().includes(queryLower));
      const langMatch = repo.language?.toLowerCase().includes(queryLower);

      return nameMatch || descMatch || topicMatch || langMatch;
    });
  }

  sortRepos(repos, sortBy = 'updated') {
    const sorted = [...repos];

    switch (sortBy) {
      case 'stars':
        sorted.sort((a, b) => (b.stargazers_count || 0) - (a.stargazers_count || 0));
        break;
      case 'forks':
        sorted.sort((a, b) => (b.forks_count || 0) - (a.forks_count || 0));
        break;
      case 'name':
        sorted.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        break;
      case 'created':
        sorted.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
        break;
      case 'updated':
      default:
        sorted.sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
        break;
    }

    return sorted;
  }

  async getSearchableProjects() {
    const repos = await this.fetchRepositories();
    return repos.map(repo => ({
      type: 'GitHub Project',
      title: repo.name,
      description: repo.description || '',
      url: this.getProjectLinks(repo).destination,
      stars: repo.stargazers_count || 0,
      forks: repo.forks_count || 0,
      language: repo.language,
      topics: repo.topics || [],
      updated: repo.updated_at,
    }));
  }
}

if (typeof window !== 'undefined') {
  window.GitHubProjects = GitHubProjects;
}

export default GitHubProjects;
