import GitHubProjects from './github-projects.js';
import { renderWorkShowcase } from './work-showcase.js';
import { getWorkStream, hackathonProjects } from '../data/work-editorial.js';
import { observeScrollAnimations } from './scroll-animations.js';
import './project-xr.js';
import './github-contributions-graph.js';
import { escapeHtml } from '../utils/escape-html.js';

const DEFAULT_USERNAME = 'mangeshraut712';
const PREVIEW_CARD_MIN = 3;
const PREVIEW_CARD_MAX = 6;
const DEFAULT_PROJECT_LENS = 'all';
const LENS_KEYS = ['all', 'sites', 'stars', 'forks', 'active'];
const LENS_LABELS = {
  all: 'All',
  sites: 'Websites',
  stars: 'Stars',
  forks: 'Forks',
  active: 'Active',
};
const LENS_HINTS = {
  all: 'Every showcase repository',
  sites: 'Projects with a website you can open',
  stars: 'Repositories with GitHub stars',
  forks: 'Repositories that have been forked',
  active: 'Pushed or updated within the last 14 days',
};

function getProjectGridColumns(container) {
  if (
    !container ||
    typeof window === 'undefined' ||
    typeof window.getComputedStyle !== 'function'
  ) {
    return 3;
  }

  const template = window.getComputedStyle(container).gridTemplateColumns || '';
  if (!template) return 3;

  const columns = template.split(' ').filter(Boolean).length;
  return Math.max(1, columns || 3);
}

function getPreviewLimit(container) {
  const columns = getProjectGridColumns(container);
  // Keep the first viewport light: 3 on phones, 4 on 2-col, 6 on desktop.
  if (columns <= 1) return PREVIEW_CARD_MIN;
  if (columns === 2) return 4;
  return PREVIEW_CARD_MAX;
}

function setTextById(id, value) {
  const element = document.getElementById(id);
  if (element) {
    element.textContent = String(value);
  }
}

function formatCompactNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '--';
  if (number < 1000) return String(number);
  if (number < 1000000) return `${(number / 1000).toFixed(1).replace('.0', '')}k`;
  return `${(number / 1000000).toFixed(1).replace('.0', '')}m`;
}

function normalizeSearchText(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function withinEditDistance(left, right, maxDistance = 2) {
  if (!left || !right) return false;
  if (left === right) return true;

  const lengthDiff = Math.abs(left.length - right.length);
  if (lengthDiff > maxDistance) return false;

  const previous = Array.from({ length: right.length + 1 }, (_, j) => j);
  const current = Array.from({ length: right.length + 1 });

  for (let i = 1; i <= left.length; i += 1) {
    current[0] = i;
    let rowMin = current[0];

    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      rowMin = Math.min(rowMin, current[j]);
    }

    if (rowMin > maxDistance) return false;
    for (let j = 0; j <= right.length; j += 1) previous[j] = current[j];
  }

  return previous[right.length] <= maxDistance;
}

function toFiniteMetric(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function debounce(callback, delay = 150) {
  let timer = null;
  return (...args) => {
    if (timer) {
      window.clearTimeout(timer);
    }
    timer = window.setTimeout(() => callback(...args), delay);
  };
}

function runWhenIdle(callback, timeout = 700) {
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => callback(), { timeout });
    return;
  }

  window.setTimeout(callback, timeout);
}

function waitForIdle(timeout = 350) {
  return new Promise(resolve => {
    runWhenIdle(resolve, timeout);
  });
}

function applyTiltEffects(container) {
  if (!window.PremiumEnhancements || !window.PremiumEnhancements.applyTiltToElement) {
    return;
  }

  container.querySelectorAll('.apple-3d-project').forEach(card => {
    window.PremiumEnhancements.applyTiltToElement(card);
  });
}

function bindProjectCardPressFeedback(container) {
  if (!container) {
    return;
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  container.querySelectorAll('.showcase-project-card').forEach(card => {
    if (card.dataset.pressBound === 'true') {
      return;
    }

    card.dataset.pressBound = 'true';
    const pressOn = () => {
      if (!reducedMotion) {
        card.classList.add('is-pressed');
      }
    };
    const pressOff = () => card.classList.remove('is-pressed');

    card.addEventListener('pointerdown', pressOn);
    card.addEventListener('pointerup', pressOff);
    card.addEventListener('pointerleave', pressOff);
    card.addEventListener('pointercancel', pressOff);
  });
}

function revealRenderedProjectCards(container) {
  if (!container) return;

  observeScrollAnimations(['.showcase-project-card']);
  bindProjectCardPressFeedback(container);

  const cards = container.querySelectorAll('.showcase-project-card');
  if (!cards.length) return;

  const projectsSection = document.getElementById('projects');
  const inView = projectsSection
    ? (() => {
        const rect = projectsSection.getBoundingClientRect();
        return rect.top < window.innerHeight && rect.bottom > 0;
      })()
    : true;

  if (!inView) return;

  cards.forEach(card => {
    card.classList.add('animate-in');
    card.classList.remove('animate-on-scroll');
    card.style.opacity = '1';
    card.style.transform = 'none';
  });
}

function setStatItem(id, value, { hideWhenEmpty = true } = {}) {
  const item = document.getElementById(id)?.closest('.activity-stat-item');
  const displayValue =
    value === null || value === undefined || value === '' || value === '--' ? '--' : value;

  setTextById(id, displayValue);

  if (!item) return;

  const numeric = Number(String(displayValue).replace(/[^\d.]/g, ''));
  const shouldHide = hideWhenEmpty && (displayValue === '--' || numeric === 0);
  item.hidden = shouldHide;
  item.classList.toggle('activity-stat-empty', shouldHide);
}

function renderNoResults(container, query = '', lensLabel = '') {
  const parts = [];
  if (query) parts.push(`“${escapeHtml(query)}”`);
  if (lensLabel && lensLabel.toLowerCase() !== 'all') parts.push(escapeHtml(lensLabel));
  const suffix = parts.length ? ` for ${parts.join(' · ')}` : '';
  const canClear = Boolean(query) || (lensLabel && lensLabel.toLowerCase() !== 'all');
  container.innerHTML = `
    <div class="projects-empty-state" role="status">
      <i class="fas fa-folder-open" aria-hidden="true"></i>
      <h4>No matching repositories${suffix}</h4>
      <p>Try another name, language, or tag — or clear filters to see everything.</p>
      ${
        canClear
          ? `<button type="button" class="projects-clear-filters-btn" data-projects-clear-filters>
               Clear filters
             </button>`
          : ''
      }
    </div>
  `;
}

function updateActivityStats(allRepos, visibleRepos = [], githubProjects = null) {
  const source = Array.isArray(allRepos) ? allRepos : [];

  // Remove skeleton classes from stat items
  document.querySelectorAll('.activity-stat-item.skeleton').forEach(item => {
    item.classList.add('loaded');
    // Remove skeleton class after animation completes
    setTimeout(() => {
      item.classList.remove('skeleton');
      item.classList.remove('loaded');
    }, 300);
  });

  const totals = source.reduce(
    (acc, repo) => {
      acc.totalStars += Number(repo.stargazers_count || 0);
      acc.totalForks += Number(repo.forks_count || 0);

      if (repo.language) {
        acc.languages.add(repo.language);
      }

      const activity = repo.__activity;
      const commits30d = toFiniteMetric(activity?.commits30d);
      const contributorLogins = Array.isArray(activity?.contributorLogins)
        ? activity.contributorLogins
        : [];
      const contributors = toFiniteMetric(activity?.contributors);
      const hasLiveActivity =
        activity && activity.unavailable !== true && commits30d !== null && contributors !== null;

      if (hasLiveActivity) acc.activityRepos += 1;
      if (commits30d !== null) {
        acc.commitRepos += 1;
        acc.totalCommits30d += commits30d;
      }
      if (!repo.fork) {
        acc.ownedRepos += 1;
        if (contributors !== null) acc.contributorRepos += 1;
      }

      // Unique humans on owned repos only — skip forks (upstream authors) and bots.
      if (!repo.fork) {
        contributorLogins.forEach(login => {
          const key = String(login || '')
            .trim()
            .toLowerCase();
          if (!key) return;
          if (key.endsWith('[bot]') || key.includes('bot]')) return;
          acc.contributorIds.add(key);
        });
      }

      const releaseSignal =
        githubProjects && typeof githubProjects.getReleaseSignal === 'function'
          ? githubProjects.getReleaseSignal(repo, activity || {})
          : null;
      if (releaseSignal?.releaseChecked) {
        acc.releaseCheckedRepos += 1;
      }

      const pushedAgeDays = githubProjects?.getRepoAgeDays?.(repo?.pushed_at || repo?.updated_at);
      if (Number.isFinite(pushedAgeDays) && pushedAgeDays <= 14) {
        acc.activeRepos += 1;
      }

      const updatedTime = new Date(repo.updated_at || 0).getTime();
      if (Number.isFinite(updatedTime) && updatedTime > acc.latestUpdate) {
        acc.latestUpdate = updatedTime;
      }

      return acc;
    },
    {
      publicRepos: source.length,
      totalStars: 0,
      totalForks: 0,
      totalCommits30d: 0,
      contributorIds: new Set(),
      activityRepos: 0,
      commitRepos: 0,
      contributorRepos: 0,
      ownedRepos: 0,
      releaseCheckedRepos: 0,
      activeRepos: 0,
      languages: new Set(),
      latestUpdate: 0,
    }
  );

  const uniqueContributors = totals.contributorIds.size;
  const commitsValue = totals.commitRepos ? formatCompactNumber(totals.totalCommits30d) : '--';
  const contributorsValue = totals.contributorRepos
    ? formatCompactNumber(uniqueContributors)
    : '--';
  setStatItem('stat-repos', source.length, { hideWhenEmpty: false });
  setStatItem('stat-stars', formatCompactNumber(totals.totalStars), { hideWhenEmpty: false });
  setStatItem('stat-forks', formatCompactNumber(totals.totalForks), { hideWhenEmpty: false });
  setStatItem('stat-commits', commitsValue, { hideWhenEmpty: false });
  setStatItem('stat-contributors', contributorsValue, { hideWhenEmpty: false });
  setStatItem('stat-active-repos', source.length > 0 ? totals.activeRepos : 97, {
    hideWhenEmpty: false,
  });
  setStatItem('stat-languages', totals.languages.size || 9, { hideWhenEmpty: false });
  const captionEl = document.getElementById('projects-activity-caption');
  if (!captionEl) return;

  if (source.length > 0) {
    captionEl.textContent = `Activity loads for displayed repositories: commits checked for ${totals.commitRepos}/${source.length}; contributors checked for ${totals.contributorRepos}/${totals.ownedRepos} original repositories. These activity totals are partial.`;
    return;
  }

  if (Array.isArray(visibleRepos) && visibleRepos.length > 0) {
    captionEl.textContent = 'Loading live commit and contributor activity from GitHub...';
    return;
  }

  captionEl.textContent =
    'GitHub activity unavailable right now. Showing repository metadata only.';
}

function createSortComparator(sortBy, githubProjects) {
  return (a, b) => {
    if (sortBy === 'popularity') {
      return a.originalIndex - b.originalIndex;
    }

    if (sortBy === 'date') {
      const pushedDiff =
        new Date(b.pushed_at || b.updated_at || 0) - new Date(a.pushed_at || a.updated_at || 0);
      if (pushedDiff !== 0) return pushedDiff;
      return a.originalIndex - b.originalIndex;
    }

    if (sortBy === 'stars') {
      const starDiff = Number(b.stargazers_count || 0) - Number(a.stargazers_count || 0);
      if (starDiff !== 0) return starDiff;
      const forkDiff = Number(b.forks_count || 0) - Number(a.forks_count || 0);
      if (forkDiff !== 0) return forkDiff;
      return a.originalIndex - b.originalIndex;
    }

    if (sortBy === 'name') {
      const nameSort = String(a.name || '').localeCompare(String(b.name || ''), undefined, {
        sensitivity: 'base',
      });
      return nameSort || a.originalIndex - b.originalIndex;
    }

    if (sortBy === 'language') {
      const langA = String(a.language || 'zz');
      const langB = String(b.language || 'zz');
      const languageSort = langA.localeCompare(langB, undefined, { sensitivity: 'base' });
      if (languageSort !== 0) return languageSort;
      const nameSort = String(a.name || '').localeCompare(String(b.name || ''), undefined, {
        sensitivity: 'base',
      });
      return nameSort || a.originalIndex - b.originalIndex;
    }

    const scoreA = githubProjects.getPopularityScore(a);
    const scoreB = githubProjects.getPopularityScore(b);
    if (scoreB !== scoreA) return scoreB - scoreA;

    const starDiff = Number(b.stargazers_count || 0) - Number(a.stargazers_count || 0);
    if (starDiff !== 0) return starDiff;

    return (
      new Date(b.pushed_at || b.updated_at || 0) - new Date(a.pushed_at || a.updated_at || 0) ||
      a.originalIndex - b.originalIndex
    );
  };
}

function createSearchMatcher(query) {
  const normalized = String(query || '')
    .trim()
    .toLowerCase();
  const normalizedQueryToken = normalizeSearchText(normalized);

  if (!normalized) {
    return () => true;
  }

  return repo => {
    const nameRaw = String(repo.name || '');
    const fullNameRaw = String(repo.full_name || '');
    const name = nameRaw.toLowerCase();
    const fullName = fullNameRaw.toLowerCase();
    const language = String(repo.language || '').toLowerCase();
    const description = String(repo.description || '').toLowerCase();
    const topics = Array.isArray(repo.topics)
      ? repo.topics.map(topic => String(topic || '').toLowerCase())
      : [];

    const directMatch =
      name.includes(normalized) ||
      fullName.includes(normalized) ||
      language.includes(normalized) ||
      description.includes(normalized) ||
      topics.some(topic => topic.includes(normalized));

    if (directMatch) return true;
    if (!normalizedQueryToken || normalizedQueryToken.length < 6) return false;

    const repoToken = normalizeSearchText(nameRaw);
    const fullNameToken = normalizeSearchText(fullNameRaw);
    const fullNameParts = fullNameRaw.split('/');
    const repoPartToken = normalizeSearchText(fullNameParts[1] || nameRaw);
    const distance = normalizedQueryToken.length >= 12 ? 3 : 2;

    return (
      withinEditDistance(normalizedQueryToken, repoToken, distance) ||
      withinEditDistance(normalizedQueryToken, repoPartToken, distance) ||
      withinEditDistance(normalizedQueryToken, fullNameToken, distance)
    );
  };
}

function normalizeLens(value) {
  const lens = String(value || DEFAULT_PROJECT_LENS)
    .trim()
    .toLowerCase();
  return LENS_KEYS.includes(lens) ? lens : DEFAULT_PROJECT_LENS;
}

function getLensLabel(lens) {
  const labels = {
    sites: 'projects with websites',
    stars: 'starred projects',
    forks: 'forked projects',
    active: 'active projects',
  };
  return labels[lens] || '';
}

function isActiveRepo(repo, githubProjects) {
  const age = githubProjects?.getRepoAgeDays?.(repo?.pushed_at || repo?.updated_at);
  return Number.isFinite(age) && age <= 14;
}

function createLensMatcher(lens, githubProjects) {
  const normalizedLens = normalizeLens(lens);
  if (normalizedLens === DEFAULT_PROJECT_LENS) return () => true;

  return repo => {
    if (normalizedLens === 'sites') {
      return Boolean(githubProjects.normalizeHomepageUrl(repo.homepage, repo.html_url));
    }
    if (normalizedLens === 'stars') {
      return Number(repo?.stargazers_count || 0) > 0;
    }
    if (normalizedLens === 'forks') {
      return Number(repo?.forks_count || 0) > 0;
    }
    if (normalizedLens === 'active') {
      return isActiveRepo(repo, githubProjects);
    }
    return true;
  };
}

const DEFAULT_TECH_FILTER = 'all';

function createTechMatcher(tech) {
  const normalized = String(tech || DEFAULT_TECH_FILTER)
    .toLowerCase()
    .trim();
  if (normalized === 'all') return () => true;

  return repo => {
    const lang = String(repo.language || '').toLowerCase();
    const topics = Array.isArray(repo.topics) ? repo.topics.map(t => String(t).toLowerCase()) : [];
    const desc = String(repo.description || '').toLowerCase();
    const name = String(repo.name || '').toLowerCase();

    if (normalized === 'typescript') {
      return lang === 'typescript' || topics.includes('typescript') || topics.includes('ts');
    }
    if (normalized === 'python') {
      return lang === 'python' || topics.includes('python') || topics.includes('py');
    }
    if (normalized === 'javascript') {
      return lang === 'javascript' || topics.includes('javascript') || topics.includes('js');
    }
    if (normalized === 'ai-agents') {
      return (
        topics.includes('ai-agents') ||
        topics.includes('agentic') ||
        topics.includes('mcp') ||
        topics.includes('ai-assistant') ||
        topics.includes('rag') ||
        topics.includes('machine-learning') ||
        topics.includes('nlp') ||
        name.includes('agent') ||
        desc.includes('agent') ||
        desc.includes('ai ') ||
        desc.includes('llm')
      );
    }
    if (normalized === 'fastapi') {
      return (
        topics.includes('fastapi') ||
        topics.includes('backend') ||
        topics.includes('spring-boot') ||
        topics.includes('microservices') ||
        desc.includes('fastapi') ||
        desc.includes('backend') ||
        desc.includes('microservices')
      );
    }

    return lang === normalized || topics.includes(normalized);
  };
}

function countLensDistribution(repos, githubProjects) {
  const counts = {};
  for (const key of LENS_KEYS) {
    counts[key] = repos.filter(createLensMatcher(key, githubProjects)).length;
  }
  return counts;
}

function updateLensChipCounts(repos, githubProjects, activeLens = DEFAULT_PROJECT_LENS) {
  const counts = countLensDistribution(repos, githubProjects);
  let nextActiveLens = activeLens;

  LENS_KEYS.forEach(key => {
    const chip = document.querySelector(`[data-project-lens="${key}"]`);
    if (!chip) return;

    const countEl = chip.querySelector('[data-lens-count]');
    const value = counts[key] ?? 0;
    if (countEl) {
      countEl.textContent = String(value);
    }

    const shouldDisable = key !== 'all' && value === 0;
    chip.hidden = false;
    chip.disabled = shouldDisable;
    chip.classList.toggle('is-empty', shouldDisable);

    if (shouldDisable && nextActiveLens === key) {
      nextActiveLens = DEFAULT_PROJECT_LENS;
    }

    const label = LENS_LABELS[key] || key;
    const hint = LENS_HINTS[key] || '';
    chip.title = hint ? `${label}: ${value} repos — ${hint}` : `${label}: ${value} repos`;
    chip.setAttribute('aria-label', `${label}, ${value} repositories`);
  });

  return nextActiveLens;
}

function updateLensButtons(buttons, activeLens) {
  buttons.forEach(button => {
    const isActive = normalizeLens(button.dataset.projectLens) === activeLens;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });
}

export async function initProjectShowcase({ username = DEFAULT_USERNAME } = {}) {
  if (
    window.__PERF_AUDIT__ === true ||
    new URLSearchParams(window.location.search).has('perf-audit')
  ) {
    return;
  }

  const container = document.getElementById('github-projects-container');
  if (!container) return;

  // Ensure container has correct grid class
  container.classList.add('projects-grid-shell');

  if (container.dataset.projectsShowcaseInit === 'true') return;
  container.dataset.projectsShowcaseInit = 'true';

  try {
    renderWorkShowcase();
    const githubProjects = new GitHubProjects(username);
    let allRepos = [];
    let allShowcaseRepos = [];

    const repoKey = repo =>
      String(repo.full_name || `${repo.owner?.login || ''}/${repo.name || ''}`).toLowerCase();

    const setRepoCatalog = repos => {
      allRepos = repos.map((repo, index) => ({
        ...githubProjects.normalizeRepoRecord(repo),
        originalCatalogIndex: index,
        __activityLoaded: false,
      }));

      const allReposByFullName = new Map(allRepos.map(repo => [repoKey(repo), repo]));
      allShowcaseRepos = githubProjects
        .getShowcaseRepos(allRepos, allRepos.length)
        .map((repo, index) => {
          const baseRepo = allReposByFullName.get(repoKey(repo)) || repo;
          baseRepo.__showcase = repo.__showcase || baseRepo.__showcase;
          baseRepo.originalIndex = index;
          return baseRepo;
        });
    };

    setRepoCatalog(githubProjects.fallbackRepos);

    if (allShowcaseRepos.length === 0) {
      renderNoResults(container);
      return;
    }

    const searchInput = document.getElementById('project-search-input');
    const sortSelect = document.getElementById('project-sort-select');
    const lensButtons = Array.from(document.querySelectorAll('[data-project-lens]'));
    const techButtons = Array.from(document.querySelectorAll('[data-project-tech]'));
    const expandWrap = document.getElementById('projects-expand-wrap');
    const expandBtn = document.getElementById('projects-expand-btn');
    let activeStream = 'projects';
    let activeLens = DEFAULT_PROJECT_LENS;
    let activeTech = DEFAULT_TECH_FILTER;
    let showAllProjects = false;
    let didInitialRealign = false;

    const getCurrentQuery = () => String(searchInput?.value || '').trim();
    const getCurrentSort = () =>
      String(sortSelect?.value || 'popularity')
        .trim()
        .toLowerCase();
    const getCurrentLens = () => activeLens;

    const announceResults = (count, query, lens) => {
      const live = document.getElementById('projects-results-status');
      if (!live) return;
      const lensLabel = getLensLabel(lens);
      if (count === 0) {
        const bits = [];
        if (query) bits.push(`“${query}”`);
        if (lens !== DEFAULT_PROJECT_LENS) bits.push(lensLabel || LENS_LABELS[lens]);
        if (activeTech !== DEFAULT_TECH_FILTER) bits.push(activeTech);
        live.textContent = bits.length
          ? `No projects match ${bits.join(' · ')}.`
          : 'No projects to show.';
        return;
      }
      const filterHint = query ? ` matching “${query}”` : '';
      if (lens !== DEFAULT_PROJECT_LENS && lensLabel) {
        live.textContent = `${count} ${lensLabel}${filterHint}.`;
        return;
      }
      live.textContent = `${count} project${count === 1 ? '' : 's'}${filterHint}.`;
    };

    const clearFilters = () => {
      if (searchInput) searchInput.value = '';
      activeLens = DEFAULT_PROJECT_LENS;
      activeTech = DEFAULT_TECH_FILTER;
      updateLensButtons(lensButtons, activeLens);
      techButtons.forEach(b => {
        const isAct = (b.dataset.projectTech || 'all') === DEFAULT_TECH_FILTER;
        b.classList.toggle('active', isAct);
        b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      });
      searchInput?.focus();
      renderProjects().catch(error => {
        console.error('Project showcase clear-filters render failed:', error);
      });
    };

    const getFilteredSortedRepos = () => {
      const query = getCurrentQuery();
      const matcher = createSearchMatcher(query);
      const lensMatcher = createLensMatcher(getCurrentLens(), githubProjects);
      const techMatcher = createTechMatcher(activeTech);
      const filtered = allShowcaseRepos.filter(
        repo =>
          getWorkStream(repo) === activeStream &&
          matcher(repo) &&
          lensMatcher(repo) &&
          techMatcher(repo)
      );
      return [...filtered].toSorted(createSortComparator(getCurrentSort(), githubProjects));
    };

    const streamButtons = [...document.querySelectorAll('[data-work-stream]')];
    streamButtons.forEach(button => {
      button.disabled = false;
      button.addEventListener('click', () => {
        activeStream = button.dataset.workStream;
        for (const item of streamButtons)
          item.setAttribute('aria-pressed', String(item === button));
        const isBounties = activeStream === 'bounties';
        document.getElementById('work-bounties').hidden = !isBounties;
        document.getElementById('work-repository-browser').hidden = isBounties;
        document.getElementById('projects-repos-heading').textContent =
          activeStream === 'hackathons'
            ? 'Ideas built against a deadline.'
            : 'Projects built to be explored.';
        document.getElementById('work-stream-description').textContent =
          activeStream === 'hackathons'
            ? 'Hackathon builds and prototypes, with event context from their public repositories. A build is not a claim of a win or accepted submission.'
            : 'Original software, research, and tools. Forks and profile infrastructure stay on GitHub.';
        if (!isBounties) {
          showAllProjects = false;
          clearFilters();
          button.focus({ preventScroll: true });
        }
      });
    });

    const getDisplayRepos = () => {
      const sorted = getFilteredSortedRepos();
      if (showAllProjects) return sorted;
      return sorted.slice(0, getPreviewLimit(container));
    };

    const syncExpandControl = totalFiltered => {
      if (!expandWrap || !expandBtn) return;

      const previewLimit = getPreviewLimit(container);
      const needsExpand = totalFiltered > previewLimit;

      if (!needsExpand) {
        showAllProjects = false;
        expandWrap.hidden = true;
        expandBtn.setAttribute('aria-expanded', 'false');
        return;
      }

      expandWrap.hidden = false;
      expandBtn.setAttribute('aria-expanded', showAllProjects ? 'true' : 'false');
      expandBtn.innerHTML = showAllProjects
        ? '<i class="fa-solid fa-chevron-up" aria-hidden="true"></i> <span>Show fewer projects</span>'
        : `<i class="fa-solid fa-chevron-down" aria-hidden="true"></i> <span>Show all ${totalFiltered} projects</span>`;
    };

    const hydrationQueue = new Set();
    let hydrationRunning = false;
    const runActivityHydration = async () => {
      if (hydrationRunning) return;
      hydrationRunning = true;

      try {
        while (hydrationQueue.size > 0) {
          const iterator = hydrationQueue.values().next();
          const repo = iterator.value;
          hydrationQueue.delete(repo);
          if (!repo || repo.__activityLoaded) continue;

          repo.__activityQueued = false;
          repo.__activityLoading = true;
          try {
            await waitForIdle();
            await githubProjects.hydrateReposWithActivity([repo]);
          } catch (error) {
            repo.__activityLoaded = true;
            console.warn(`Project activity unavailable for ${repo.full_name || repo.name}:`, error);
          } finally {
            repo.__activityLoading = false;
          }

          // Background metadata must not replace controls during a pointer or keyboard gesture.
          // Explicit search/sort/expand renders use the newly hydrated repository records.
          updateActivityStats(allRepos, getDisplayRepos(), githubProjects);
        }
      } finally {
        hydrationRunning = false;
      }
    };

    const queueActivityHydration = reposToHydrate => {
      for (const repo of hydrationQueue) repo.__activityQueued = false;
      hydrationQueue.clear();
      let queued = false;
      reposToHydrate.forEach(repo => {
        if (!repo || repo.__activityLoaded || repo.__activityLoading || repo.__activityQueued) {
          return;
        }

        repo.__activityQueued = true;
        hydrationQueue.add(repo);
        queued = true;
      });

      if (queued) {
        runWhenIdle(runActivityHydration, 600);
      }
    };

    const realignProjectsSection = () => {
      if (window.location.hash !== '#projects') return;

      const section = document.getElementById('projects');
      if (!section) return;

      const nav = document.getElementById('global-nav') || document.querySelector('.global-nav');
      const expectedTop = (nav?.offsetHeight || 60) + 12;
      const delta = section.getBoundingClientRect().top - expectedTop;
      // Correct both undershoot and overshoot. Native hash scrolling can land
      // past the heading after the showcase hydrates and the section grows.
      if (Math.abs(delta) <= 18) return;

      const root = document.documentElement;
      const body = document.body;
      const previousRootBehavior = root.style.scrollBehavior;
      const previousBodyBehavior = body?.style.scrollBehavior || '';

      root.classList.add('native-scroll-jump');
      root.style.scrollBehavior = 'auto';
      if (body) body.style.scrollBehavior = 'auto';
      window.scrollTo(0, Math.max(0, window.scrollY + delta));

      window.setTimeout(() => {
        root.classList.remove('native-scroll-jump');
        root.style.scrollBehavior = previousRootBehavior;
        if (body) body.style.scrollBehavior = previousBodyBehavior;
      }, 160);
    };

    const scheduleProjectsRealignment = () => {
      if (didInitialRealign || window.location.hash !== '#projects') return;
      didInitialRealign = true;
      let cancelled = false;
      const cancelRealignment = () => {
        cancelled = true;
      };
      window.addEventListener('wheel', cancelRealignment, { passive: true, once: true });
      window.addEventListener('touchstart', cancelRealignment, { passive: true, once: true });
      window.addEventListener('pointerdown', cancelRealignment, { passive: true, once: true });
      const run = () => {
        if (cancelled) return;
        realignProjectsSection();
      };
      requestAnimationFrame(run);
      [280, 700, 1250, 1850, 2450].forEach(delay => {
        window.setTimeout(run, delay);
      });
    };

    const renderProjects = async ({ queueHydration = true } = {}) => {
      const query = getCurrentQuery();
      let lens = getCurrentLens();
      let filteredSorted = getFilteredSortedRepos();
      let displayRepos = showAllProjects
        ? filteredSorted
        : filteredSorted.slice(0, getPreviewLimit(container));

      syncExpandControl(filteredSorted.length);

      if (displayRepos.length === 0) {
        const previousLens = lens;
        activeLens = updateLensChipCounts(
          allShowcaseRepos.filter(repo => getWorkStream(repo) === activeStream),
          githubProjects,
          activeLens
        );
        updateLensButtons(lensButtons, activeLens);
        lens = activeLens;

        // Empty lens (e.g. Active=0 after live fetch) → fall back to All and re-render once.
        if (previousLens !== lens) {
          filteredSorted = getFilteredSortedRepos();
          displayRepos = showAllProjects
            ? filteredSorted
            : filteredSorted.slice(0, getPreviewLimit(container));
          syncExpandControl(filteredSorted.length);
        }

        if (displayRepos.length === 0) {
          renderNoResults(container, query, getLensLabel(lens));
          updateActivityStats(allRepos, [], githubProjects);
          announceResults(0, query, lens);
          return;
        }
      }

      const focusedControl = document.activeElement;
      const focusedCard = focusedControl?.closest?.('.showcase-project-card');
      const focusedRepoName = focusedCard?.dataset.repoName;
      const focusedSelector = focusedControl?.matches?.('.project-media-open')
        ? '.project-media-open'
        : focusedControl?.matches?.('.project-more summary')
          ? '.project-more summary'
          : null;
      const focusedIndex = focusedCard
        ? [...focusedCard.querySelectorAll('a,button,summary')].indexOf(focusedControl)
        : -1;
      const openMenuRepoName = container
        .querySelector('.project-more[open]')
        ?.closest('.showcase-project-card')?.dataset.repoName;

      container.innerHTML = displayRepos
        .map((repo, index) => githubProjects.createProjectCard(repo, index))
        .join('');

      const findCard = name =>
        Array.from(container.querySelectorAll('.showcase-project-card')).find(
          card => card.dataset.repoName === name
        );
      if (openMenuRepoName) {
        const menu = findCard(openMenuRepoName)?.querySelector('.project-more');
        if (menu) menu.open = true;
      }
      if (focusedRepoName) {
        const card = findCard(focusedRepoName);
        const control = focusedSelector
          ? card?.querySelector(focusedSelector)
          : card?.querySelectorAll('a,button,summary')[focusedIndex];
        control?.focus({ preventScroll: true });
      }

      applyTiltEffects(container);
      container.querySelectorAll('.showcase-project-card').forEach(card => {
        const event = hackathonProjects[String(card.dataset.repoName || '').toLowerCase()];
        if (activeStream !== 'hackathons' || !event || card.querySelector('.work-event-context'))
          return;
        const link = document.createElement('a');
        link.className = 'work-event-context';
        link.href = event.evidence;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = event.event + ' ↗';
        card.append(link);
      });
      revealRenderedProjectCards(container);
      updateActivityStats(allRepos, displayRepos, githubProjects);
      activeLens = updateLensChipCounts(
        allShowcaseRepos.filter(repo => getWorkStream(repo) === activeStream),
        githubProjects,
        activeLens
      );
      updateLensButtons(lensButtons, activeLens);
      announceResults(filteredSorted.length, query, activeLens);

      if (queueHydration) {
        queueActivityHydration(displayRepos);
      }
    };

    const debouncedRender = debounce(() => {
      renderProjects().catch(error => {
        console.error('Project showcase render failed:', error);
      });
    }, 140);

    if (searchInput) {
      searchInput.addEventListener('input', debouncedRender);
      searchInput.addEventListener('search', debouncedRender);
      searchInput.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !searchInput.value) return;
        event.preventDefault();
        searchInput.value = '';
        renderProjects().catch(error => {
          console.error('Project showcase Escape-clear render failed:', error);
        });
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener('change', () => {
        renderProjects().catch(error => {
          console.error('Project showcase sort render failed:', error);
        });
      });
    }

    container.addEventListener('click', async event => {
      if (event.target.closest('[data-projects-clear-filters]')) {
        clearFilters();
        return;
      }

      const cloneBtn = event.target.closest('.project-clone-btn');
      if (cloneBtn) {
        event.preventDefault();
        event.stopPropagation();
        const repoCloneUrl = cloneBtn.dataset.repoClone || '';
        if (!repoCloneUrl) return;
        const cloneCmd = `git clone ${repoCloneUrl}`;
        try {
          await navigator.clipboard.writeText(cloneCmd);
          const label = cloneBtn.querySelector('.clone-label');
          if (label) {
            const orig = label.textContent;
            label.textContent = 'Copied! ✓';
            cloneBtn.classList.add('is-copied');
            window.setTimeout(() => {
              label.textContent = orig;
              cloneBtn.classList.remove('is-copied');
            }, 2000);
          }
        } catch (err) {
          console.warn('Clipboard write failed:', err);
          document.getElementById('projects-results-status').textContent =
            'Copy was blocked by your browser. Open the repository and use its Code menu to copy the clone URL.';
        }
      }
    });

    lensButtons.forEach(button => {
      button.addEventListener('click', () => {
        if (button.disabled || button.hidden) return;
        activeLens = normalizeLens(button.dataset.projectLens);
        updateLensButtons(lensButtons, activeLens);
        renderProjects().catch(error => {
          console.error('Project showcase lens render failed:', error);
        });
      });
    });

    techButtons.forEach(button => {
      button.addEventListener('click', () => {
        const tech = button.dataset.projectTech || DEFAULT_TECH_FILTER;
        if (activeTech === tech) return;
        activeTech = tech;
        techButtons.forEach(b => {
          const isAct = (b.dataset.projectTech || DEFAULT_TECH_FILTER) === activeTech;
          b.classList.toggle('active', isAct);
          b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        });
        renderProjects().catch(error => {
          console.error('Project showcase tech filter render failed:', error);
        });
      });
    });

    // Keyboard shortcut / to focus search
    window.addEventListener('keydown', event => {
      if (
        event.key === '/' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !document.activeElement?.isContentEditable &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
      ) {
        if (searchInput) {
          event.preventDefault();
          searchInput.focus();
          searchInput.select();
          const projSection = document.getElementById('projects');
          if (projSection) {
            projSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
      }
    });

    if (expandBtn) {
      expandBtn.addEventListener('click', () => {
        const wasShowingAll = showAllProjects;
        showAllProjects = !showAllProjects;
        renderProjects()
          .then(() => {
            if (wasShowingAll) {
              const projSection = document.getElementById('projects');
              if (projSection) {
                projSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }
          })
          .catch(error => {
            console.error('Project showcase expand render failed:', error);
          });
      });
    }

    activeLens = updateLensChipCounts(
      allShowcaseRepos.filter(repo => getWorkStream(repo) === activeStream),
      githubProjects,
      activeLens
    );
    updateLensButtons(lensButtons, activeLens);

    window.addEventListener(
      'resize',
      debounce(() => {
        renderProjects().catch(error => {
          console.error('Project showcase resize render failed:', error);
        });
      }, 180)
    );

    await renderProjects();
    scheduleProjectsRealignment();
    const catalogStatus = document.getElementById('projects-catalog-status');
    const refreshButton = document.getElementById('projects-refresh-btn');
    const refreshCatalog = async (force = false) => {
      if (refreshButton.disabled) return;
      refreshButton.disabled = true;
      catalogStatus.textContent = 'Checking GitHub for repository updates…';
      try {
        const repos = await githubProjects.fetchRepositories(force);
        setRepoCatalog(repos);
        await renderProjects();
        const status = githubProjects.catalogStatus;
        const labels = {
          live: 'GitHub catalog',
          cached: 'Cached GitHub catalog',
          stale: 'GitHub unavailable · saved catalog',
          bundled: 'GitHub unavailable · bundled project catalog',
        };
        catalogStatus.textContent = `${labels[status.source]}${status.timestamp ? ` · checked ${new Date(status.timestamp).toLocaleString()}` : ''}${status.partial ? ' · some repositories may be missing' : ''}.`;
      } catch {
        catalogStatus.textContent =
          'GitHub is unavailable. Showing the last loaded projects. Try refreshing.';
      } finally {
        refreshButton.disabled = false;
      }
    };
    refreshButton.addEventListener('click', () => refreshCatalog(true));
    await refreshCatalog();
  } catch (error) {
    console.error('Failed to initialize project showcase:', error);
    renderNoResults(container);
  }
}

export default initProjectShowcase;
