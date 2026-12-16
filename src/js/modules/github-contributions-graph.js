/**
 * GitHub Contributions Graph — 2D / 3D / Both
 *
 * Renders a GitHub-style contribution view inside the Project Showcase:
 *  - Year selector rail (current year down to 2017)
 *  - Contributions summary (Total, Last 7 days, Best day, Average/day)
 *  - Streaks summary (Longest, Current)
 *  - 2D calendar heatmap (months + Mon/Wed/Fri + Less/More legend)
 *  - 3D isometric plate (bar height = daily contributions)
 *
 * Data: public jogruber contributions API (CORS-enabled). Falls back to a
 * unavailable state when real contribution data cannot be retrieved.
 */

const USERNAME = 'mangeshraut712';
const API_BASE = 'https://github-contributions-api.jogruber.de/v4';
const CACHE_TTL = 30 * 60 * 1000;
const CACHE_PREFIX = `gh_contrib_v2_${USERNAME}_`;
const FIRST_YEAR = 2021;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_ROWS = { 1: 'Mon', 3: 'Wed', 5: 'Fri' };

const PALETTES = {
  dark: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
  light: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'],
};

function githubToday() {
  const now = new Date();
  return new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

const state = {
  built: false,
  year: githubToday().getFullYear(),
  dataByYear: new Map(),
  view: 'both',
  root: null,
  activeData: null,
  hovered3DItem: null,
  items3D: [],
  layout3D: null,
  events3DBound: false,
};

/* ---------------------------------- utils --------------------------------- */

function parseISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function isPerfAudit() {
  try {
    return (
      window.__PERF_AUDIT__ === true ||
      new URLSearchParams(window.location.search).has('perf-audit')
    );
  } catch {
    return false;
  }
}

function isDarkTheme() {
  const root = document.documentElement;
  const theme = root.getAttribute('data-theme');
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  if (root.classList.contains('dark')) return true;
  if (root.classList.contains('light')) return false;
  return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function palette() {
  return isDarkTheme() ? PALETTES.dark : PALETTES.light;
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  r = Math.max(0, Math.min(255, Math.round(r * factor)));
  g = Math.max(0, Math.min(255, Math.round(g * factor)));
  b = Math.max(0, Math.min(255, Math.round(b * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

const fmtShort = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const _fmtFull = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

/* --------------------------------- data ----------------------------------- */

function readCache(year) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + year);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.t > CACHE_TTL) return null;
    return parsed.days.map(x => ({ date: parseISODate(x.date), count: x.count, level: x.level }));
  } catch {
    return null;
  }
}

function writeCache(year, rawDays) {
  try {
    localStorage.setItem(CACHE_PREFIX + year, JSON.stringify({ t: Date.now(), days: rawDays }));
  } catch {
    /* storage full / unavailable — ignore */
  }
}

async function fetchYear(year) {
  if (state.dataByYear.has(year)) return state.dataByYear.get(year);

  const cached = readCache(year);
  if (cached) {
    const data = {
      year,
      days: cached,
      total: cached.reduce((s, x) => s + x.count, 0),
    };
    state.dataByYear.set(year, data);
    return data;
  }

  try {
    const res = await fetch(`${API_BASE}/${USERNAME}?y=${year}`, {
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const rawDays = Array.isArray(json.contributions) ? json.contributions : [];
    if (
      !rawDays.length ||
      rawDays.some(
        x =>
          !/^\d{4}-\d{2}-\d{2}$/.test(x.date) ||
          !Number.isInteger(x.count) ||
          x.count < 0 ||
          !Number.isInteger(x.level) ||
          x.level < 0 ||
          x.level > 4
      )
    )
      throw new Error('Invalid GitHub contribution data');
    writeCache(year, rawDays);
    const days = rawDays.map(x => ({ date: parseISODate(x.date), count: x.count, level: x.level }));
    const total = days.reduce((sum, day) => sum + day.count, 0);
    const data = { year, days, total };
    state.dataByYear.set(year, data);
    return data;
  } catch {
    return null;
  }
}

/* --------------------------------- stats ---------------------------------- */

function computeStats(data) {
  const { days, year } = data;
  const todayMid = githubToday();
  const isCurrentYear = year === todayMid.getFullYear();

  const elapsedDays = isCurrentYear
    ? Math.floor(
        (Date.UTC(year, todayMid.getMonth(), todayMid.getDate()) - Date.UTC(year, 0, 1)) / 86400000
      ) + 1
    : days.length;

  let best = { count: -1, date: null };
  days.forEach(d => {
    if (d.count > best.count) best = { count: d.count, date: d.date };
  });

  // Longest streak across the year
  let longest = { len: 0, start: null, end: null };
  let run = 0;
  let runStart = null;
  days.forEach(d => {
    if (d.count > 0) {
      if (run === 0) runStart = d.date;
      run += 1;
      if (run > longest.len) longest = { len: run, start: runStart, end: d.date };
    } else {
      run = 0;
    }
  });

  // Current streak — consecutive active days ending at today (or year end for past years)
  const boundary = isCurrentYear ? todayMid : new Date(year, 11, 31);
  const upto = days.filter(d => d.date <= boundary);
  let current = { len: 0, start: null, end: null };
  const streakEnd = isCurrentYear && upto.at(-1)?.count === 0 ? upto.length - 2 : upto.length - 1;
  for (let i = streakEnd; i >= 0; i--) {
    if (upto[i].count > 0) {
      current.len += 1;
      current.start = upto[i].date;
      if (!current.end) current.end = upto[i].date;
    } else {
      break;
    }
  }

  // Last 7 days — last 7 days up to boundary
  const weekDays = upto.slice(-7);
  const thisWeek = weekDays.reduce((s, x) => s + x.count, 0);

  const rangeStart = new Date(year, 0, 1);
  const rangeEnd = isCurrentYear ? todayMid : new Date(year, 11, 31);

  return {
    total: data.total,
    thisWeek,
    weekStart: weekDays.length ? weekDays[0].date : rangeStart,
    weekEnd: weekDays.length ? weekDays[weekDays.length - 1].date : rangeEnd,
    best,
    average: elapsedDays > 0 ? data.total / elapsedDays : 0,
    longest,
    current,
    rangeStart,
    rangeEnd,
  };
}

/* -------------------------------- markup ---------------------------------- */

function buildShell() {
  const container = document.getElementById('gh-contrib');
  if (!container) return false;
  state.view = container.getAttribute('data-view') || state.view || 'both';

  container.innerHTML = `
    <div class="gh-contrib__topbar">
      <h3 class="gh-contrib__heading" id="gh-contrib-heading">Loading contributions…</h3>
      <div class="gh-contrib__controls">
        <details class="gh-contrib__settings">
          <summary class="gh-contrib__settings-btn">
            Contribution settings <i class="fas fa-chevron-down" aria-hidden="true"></i>
          </summary>
          <div class="gh-contrib__settings-menu">
            <p class="gh-contrib__legend">
              Less
              <span data-level="0"></span><span data-level="1"></span><span data-level="2"></span><span data-level="3"></span><span data-level="4"></span>
              More
            </p>
            <a class="gh-contrib__settings-link" href="https://github.com/${USERNAME}" target="_blank" rel="noopener noreferrer">
              <i class="fab fa-github" aria-hidden="true"></i> View on GitHub
            </a>
            <p class="gh-contrib__source" id="gh-contrib-source"></p>
          </div>
        </details>
        <div class="gh-contrib__view" role="group" aria-label="Contribution graph view mode">
          <button type="button" class="gh-contrib__view-btn" data-view="2d" aria-pressed="false">2D</button>
          <button type="button" class="gh-contrib__view-btn" data-view="3d" aria-pressed="false">3D</button>
          <button type="button" class="gh-contrib__view-btn is-active" data-view="both" aria-pressed="true">Both</button>
        </div>
      </div>
    </div>

    <div class="gh-contrib__body">
      <div class="gh-contrib__main">
        <div class="gh-contrib__stage" data-view-block="3d">
          <canvas class="gh-contrib__canvas" id="gh-contrib-canvas" role="img"
            aria-label="3D isometric view of GitHub contributions"></canvas>

          <div class="gh-contrib__panel gh-contrib__panel--contrib">
            <p class="gh-contrib__panel-title">Contributions</p>
            <div class="gh-contrib__stat-row">
              <div class="gh-contrib__stat">
                <span class="gh-contrib__stat-num gh-contrib__stat-num--accent" id="gh-total">—</span>
                <span class="gh-contrib__stat-label">Total</span>
                <span class="gh-contrib__stat-sub" id="gh-total-range"></span>
              </div>
              <div class="gh-contrib__stat">
                <span class="gh-contrib__stat-num" id="gh-week">—</span>
                <span class="gh-contrib__stat-label">Last 7 days</span>
                <span class="gh-contrib__stat-sub" id="gh-week-range"></span>
              </div>
              <div class="gh-contrib__stat">
                <span class="gh-contrib__stat-num gh-contrib__stat-num--accent" id="gh-best">—</span>
                <span class="gh-contrib__stat-label">Best day</span>
                <span class="gh-contrib__stat-sub" id="gh-best-date"></span>
              </div>
            </div>
            <p class="gh-contrib__avg">Average: <strong id="gh-avg">—</strong> / day</p>
          </div>

          <div class="gh-contrib__panel gh-contrib__panel--streaks">
            <p class="gh-contrib__panel-title">Streaks</p>
            <div class="gh-contrib__stat-row">
              <div class="gh-contrib__stat">
                <span class="gh-contrib__stat-num gh-contrib__stat-num--accent" id="gh-longest">—</span>
                <span class="gh-contrib__stat-label">Longest</span>
                <span class="gh-contrib__stat-sub" id="gh-longest-range"></span>
              </div>
              <div class="gh-contrib__stat">
                <span class="gh-contrib__stat-num" id="gh-current">—</span>
                <span class="gh-contrib__stat-label">Current</span>
                <span class="gh-contrib__stat-sub" id="gh-current-range"></span>
              </div>
            </div>
          </div>
        </div>

        <div class="gh-contrib__stage" data-view-block="2d">
          <div class="gh-contrib__heatmap-scroll">
            <div class="gh-contrib__heatmap" id="gh-contrib-heatmap"></div>
          </div>
          <p class="gh-contrib__legend gh-contrib__legend--floor">
            <a class="gh-contrib__learn" href="https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-github-profile/managing-contribution-settings-on-your-profile/viewing-contributions-on-your-profile" target="_blank" rel="noopener noreferrer">Learn how we count contributions</a>
            <span class="gh-contrib__legend-scale">
              Less
              <span data-level="0"></span><span data-level="1"></span><span data-level="2"></span><span data-level="3"></span><span data-level="4"></span>
              More
            </span>
          </p>
        </div>
      </div>

      <ul class="gh-contrib__years" id="gh-contrib-years" aria-label="Contribution year"></ul>
    </div>
    <button type="button" class="projects-clear-filters-btn" id="gh-contrib-retry" hidden>Retry contribution history</button>
    <div class="gh-contrib-tooltip" id="gh-contrib-tooltip" role="tooltip" aria-hidden="true"></div>
  `;

  container.querySelectorAll('.gh-contrib__view-btn').forEach(btn => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  document
    .getElementById('gh-contrib-retry')
    .addEventListener('click', () => selectYear(state.year));
  return true;
}

function renderYears() {
  const list = document.getElementById('gh-contrib-years');
  if (!list) return;
  const current = new Date().getFullYear();
  const years = [];
  for (let y = current; y >= FIRST_YEAR; y--) years.push(y);
  list.innerHTML = years
    .map(
      y =>
        `<li><button type="button" class="gh-contrib__year${
          y === state.year ? ' is-active' : ''
        }" data-year="${y}" aria-pressed="${y === state.year}">${y}</button></li>`
    )
    .join('');
  list.querySelectorAll('.gh-contrib__year').forEach(btn => {
    btn.addEventListener('click', () => selectYear(Number(btn.dataset.year)));
  });
}

/* ------------------------------ 2D heatmap -------------------------------- */

function renderHeatmap(data) {
  const host = document.getElementById('gh-contrib-heatmap');
  if (!host) return;
  const { days } = data;
  if (!days.length) return;

  const firstDow = days[0].date.getDay();
  const cells = Array.from({ length: firstDow }, () => null).concat(days);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  // Month label segments (by month of each week's first real day)
  const monthSegments = [];
  let lastMonth = -1;
  weeks.forEach((week, wi) => {
    const firstReal = week.find(Boolean);
    if (!firstReal) return;
    const m = firstReal.date.getMonth();
    if (m !== lastMonth) {
      monthSegments.push({ month: m, startWeek: wi, span: 1 });
      lastMonth = m;
    } else if (monthSegments.length) {
      monthSegments[monthSegments.length - 1].span += 1;
    }
  });

  const monthsHtml = monthSegments
    .map(
      seg =>
        `<span class="gh-hm__month" style="grid-column:${seg.startWeek + 1} / span ${seg.span}">${
          MONTHS[seg.month]
        }</span>`
    )
    .join('');

  const weekdaysHtml = Array.from({ length: 7 })
    .map((_, r) => `<span class="gh-hm__weekday">${WEEKDAY_ROWS[r] || ''}</span>`)
    .join('');

  const weeksHtml = weeks
    .map(week => {
      const dayCells = Array.from({ length: 7 })
        .map((_, r) => {
          const cell = week[r];
          if (!cell) return '<span class="gh-hm__cell gh-hm__cell--empty" data-level="0"></span>';
          const dayStr = String(cell.date.getDate()).padStart(2, '0');
          const monthStr = String(cell.date.getMonth() + 1).padStart(2, '0');
          const yearStr = cell.date.getFullYear();
          const label = `${cell.count === 0 ? 'No' : cell.count} contribution${
            cell.count === 1 ? '' : 's'
          } on ${dayStr}.${monthStr}.${yearStr}`;
          return `<span class="gh-hm__cell" data-level="${cell.level}" data-label="${label}" tabindex="-1" role="img" aria-label="${label}"></span>`;
        })
        .join('');
      return `<div class="gh-hm__week">${dayCells}</div>`;
    })
    .join('');

  host.style.setProperty('--gh-weeks', String(weeks.length));
  host.innerHTML = `
    <div class="gh-hm__months" style="grid-template-columns:repeat(${weeks.length}, var(--gh-cell, 11px))">${monthsHtml}</div>
    <div class="gh-hm__body">
      <div class="gh-hm__weekdays">${weekdaysHtml}</div>
      <div class="gh-hm__weeks">${weeksHtml}</div>
    </div>
  `;

  const navigable = [...host.querySelectorAll('.gh-hm__cell[data-label]')];
  if (navigable.length) navigable[0].tabIndex = 0;
  host.onkeydown = event => {
    const index = navigable.indexOf(document.activeElement);
    if (index < 0) return;
    const offsets = { ArrowRight: 7, ArrowLeft: -7, ArrowDown: 1, ArrowUp: -1 };
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? navigable.length - 1
          : event.key in offsets
            ? Math.max(0, Math.min(navigable.length - 1, index + offsets[event.key]))
            : null;
    if (next === null) return;
    event.preventDefault();
    navigable[index].tabIndex = -1;
    navigable[next].tabIndex = 0;
    navigable[next].focus();
  };
  let tooltip = document.getElementById('gh-contrib-tooltip');
  if (tooltip && tooltip.parentElement !== document.body) {
    document.body.appendChild(tooltip);
  }
  const showTooltip = cell => {
    if (!tooltip) return;
    const label = cell.getAttribute('data-label');
    if (!label) return;
    tooltip.textContent = label;
    const rect = cell.getBoundingClientRect();
    tooltip.style.position = 'fixed';
    tooltip.style.left = `${rect.left + rect.width / 2}px`;
    tooltip.style.top = `${rect.top - 8}px`;
    tooltip.classList.add('is-visible');
  };

  const hideTooltip = () => {
    if (tooltip) tooltip.classList.remove('is-visible');
  };

  host.querySelectorAll('.gh-hm__cell:not(.gh-hm__cell--empty)').forEach(cell => {
    cell.addEventListener('mouseenter', () => showTooltip(cell));
    cell.addEventListener('mouseleave', hideTooltip);
    cell.addEventListener('focus', () => showTooltip(cell));
    cell.addEventListener('blur', hideTooltip);
    cell.addEventListener('touchstart', () => showTooltip(cell), { passive: true });
  });

  const scroller = host.closest('.gh-contrib__heatmap-scroll');
  if (scroller) {
    const scrollToRight = () => {
      scroller.scrollLeft = scroller.scrollWidth;
    };
    requestAnimationFrame(scrollToRight);
    setTimeout(scrollToRight, 50);
    setTimeout(scrollToRight, 200);
  }
}

/* ------------------------------ 3D isometric ------------------------------ */

function bind3DEvents(canvas) {
  if (state.events3DBound) return;
  state.events3DBound = true;

  const stage = canvas.closest(".gh-contrib__stage[data-view-block='3d']");
  const tooltip = document.getElementById('gh-contrib-tooltip');

  const handlePointerMove = e => {
    if (!state.items3D || !state.items3D.length || !state.layout3D || state.view === '2d') return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const { logicalW, logicalH, TILE_W, TILE_H } = state.layout3D;
    const mx = (e.clientX - rect.left) * (logicalW / rect.width);
    const my = (e.clientY - rect.top) * (logicalH / rect.height);

    // Hit-test in reverse painter's order (front to back)
    let hit = null;
    const reversed = [...state.items3D].reverse();
    for (const item of reversed) {
      const { cx, cyBase, cyTop, h } = item;

      if (h > 0) {
        const inTop =
          Math.abs((mx - cx) / (TILE_W / 2)) + Math.abs((my - cyTop) / (TILE_H / 2)) <= 1.08;
        const inLeft =
          mx >= cx - TILE_W / 2 && mx <= cx && my >= cyTop && my <= cyBase + TILE_H / 2;
        const inRight =
          mx >= cx && mx <= cx + TILE_W / 2 && my >= cyTop && my <= cyBase + TILE_H / 2;
        if (inTop || inLeft || inRight) {
          hit = item;
          break;
        }
      } else {
        const inBase =
          Math.abs((mx - cx) / (TILE_W / 2)) + Math.abs((my - cyBase) / (TILE_H / 2)) <= 1.08;
        if (inBase) {
          hit = item;
          break;
        }
      }
    }

    if (hit !== state.hovered3DItem) {
      state.hovered3DItem = hit;
      if (state.activeData) {
        draw3DScene(state.activeData);
      }
    }

    if (hit && tooltip) {
      canvas.style.cursor = 'pointer';
      const screenX = rect.left + (hit.cx / logicalW) * rect.width;
      const screenY = rect.top + (hit.cyTop / logicalH) * rect.height;
      const countStr =
        hit.cell.count === 0
          ? 'No contributions'
          : `${hit.cell.count} contribution${hit.cell.count === 1 ? '' : 's'}`;
      tooltip.innerHTML = `<strong>${countStr}</strong> on ${_fmtFull.format(hit.cell.date)}`;
      tooltip.style.position = 'fixed';
      tooltip.style.left = `${screenX}px`;
      tooltip.style.top = `${screenY - 10}px`;
      tooltip.classList.add('is-visible');
    } else if (tooltip) {
      canvas.style.cursor = 'default';
      tooltip.classList.remove('is-visible');
    }

    // Interactive 3D Perspective Gyro Tilt
    if (stage) {
      const stageRect = stage.getBoundingClientRect();
      const normX = (e.clientX - stageRect.left) / stageRect.width - 0.5;
      const normY = (e.clientY - stageRect.top) / stageRect.height - 0.5;
      const rotX = -normY * 10;
      const rotY = normX * 14;
      canvas.style.transform = `perspective(1000px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale3d(1.02, 1.02, 1.02)`;
    }
  };

  const handlePointerLeave = () => {
    if (state.hovered3DItem) {
      state.hovered3DItem = null;
      if (state.activeData) {
        draw3DScene(state.activeData);
      }
    }
    if (tooltip) tooltip.classList.remove('is-visible');
    canvas.style.cursor = 'default';
    canvas.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';
  };

  canvas.addEventListener('mousemove', handlePointerMove, { passive: true });
  canvas.addEventListener('mouseleave', handlePointerLeave, { passive: true });
  canvas.addEventListener(
    'touchstart',
    e => {
      if (e.touches[0]) handlePointerMove(e.touches[0]);
    },
    { passive: true }
  );
  canvas.addEventListener(
    'touchmove',
    e => {
      if (e.touches[0]) handlePointerMove(e.touches[0]);
    },
    { passive: true }
  );
  canvas.addEventListener('touchend', handlePointerLeave, { passive: true });
}

function draw3DScene(data) {
  const canvas = document.getElementById('gh-contrib-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { days } = data;
  if (!days.length) return;

  const firstDow = days[0].date.getDay();
  const cells = Array.from({ length: firstDow }, () => null).concat(days);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const colors = palette();
  const dark = isDarkTheme();
  const TILE_W = 15;
  const TILE_H = 7.5;
  const MAX_H = 58;
  const maxCount = days.reduce((m, d) => Math.max(m, d.count), 0) || 1;

  const project = (col, row) => ({
    x: (col - row) * (TILE_W / 2),
    y: (col + row) * (TILE_H / 2),
  });

  const barHeight = count => (count <= 0 ? 0 : 5 + (count / maxCount) * MAX_H);

  // Compute bounds
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const items = [];
  weeks.forEach((week, col) => {
    week.forEach((cell, row) => {
      if (!cell) return;
      const base = project(col, row);
      const h = barHeight(cell.count);
      items.push({ col, row, cell, base, h });
      minX = Math.min(minX, base.x - TILE_W / 2);
      maxX = Math.max(maxX, base.x + TILE_W / 2);
      minY = Math.min(minY, base.y - TILE_H / 2 - h);
      maxY = Math.max(maxY, base.y + TILE_H / 2);
    });
  });
  if (!items.length) return;

  const pad = 24;
  const logicalW = maxX - minX + pad * 2;
  const logicalH = maxY - minY + pad * 2;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.round(logicalW * dpr);
  canvas.height = Math.round(logicalH * dpr);
  canvas.style.aspectRatio = `${logicalW} / ${logicalH}`;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, logicalW, logicalH);

  const ox = -minX + pad;
  const oy = -minY + pad;

  // Store layout geometry for hit testing
  items.forEach(item => {
    item.cx = item.base.x + ox;
    item.cyBase = item.base.y + oy;
    item.cyTop = item.cyBase - item.h;
  });

  state.items3D = items;
  state.layout3D = { ox, oy, logicalW, logicalH, pad, TILE_W, TILE_H };

  // Painter's order: back (small col+row) first
  items.sort((a, b) => a.col + a.row - (b.col + b.row) || a.col - b.col);

  const diamond = (cx, cy) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - TILE_H / 2);
    ctx.lineTo(cx + TILE_W / 2, cy);
    ctx.lineTo(cx, cy + TILE_H / 2);
    ctx.lineTo(cx - TILE_W / 2, cy);
    ctx.closePath();
  };

  items.forEach(item => {
    const { cell, cx, cyBase, h } = item;
    const isHovered =
      state.hovered3DItem &&
      state.hovered3DItem.col === item.col &&
      state.hovered3DItem.row === item.row;
    const extraLift = isHovered ? (h > 0 ? 5 : 2) : 0;
    const cyTop = cyBase - h - extraLift;
    const level = cell.level;
    const topColor = colors[level];
    const emptyBase = dark ? '#0d1117' : '#ebedf0';

    if (h <= 0) {
      // Flat floor tile for empty days
      diamond(cx, cyBase - extraLift);
      ctx.fillStyle = isHovered
        ? dark
          ? '#1f2937'
          : '#d1d5db'
        : level === 0
          ? emptyBase
          : topColor;
      ctx.fill();
      ctx.strokeStyle = isHovered
        ? '#0071e3'
        : dark
          ? 'rgba(255,255,255,0.04)'
          : 'rgba(0,0,0,0.05)';
      ctx.lineWidth = isHovered ? 1.5 : 0.5;
      ctx.stroke();
      return;
    }

    // Left face
    ctx.beginPath();
    ctx.moveTo(cx - TILE_W / 2, cyTop);
    ctx.lineTo(cx, cyTop + TILE_H / 2);
    ctx.lineTo(cx, cyBase + TILE_H / 2);
    ctx.lineTo(cx - TILE_W / 2, cyBase);
    ctx.closePath();
    ctx.fillStyle = shade(topColor, isHovered ? 0.75 : 0.62);
    ctx.fill();

    // Right face
    ctx.beginPath();
    ctx.moveTo(cx + TILE_W / 2, cyTop);
    ctx.lineTo(cx, cyTop + TILE_H / 2);
    ctx.lineTo(cx, cyBase + TILE_H / 2);
    ctx.lineTo(cx + TILE_W / 2, cyBase);
    ctx.closePath();
    ctx.fillStyle = shade(topColor, isHovered ? 0.92 : 0.8);
    ctx.fill();

    // Top face
    diamond(cx, cyTop);
    ctx.fillStyle = topColor;
    if (isHovered) {
      ctx.save();
      ctx.shadowColor = dark ? 'rgba(57, 211, 83, 0.7)' : 'rgba(33, 110, 57, 0.5)';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    } else {
      ctx.fill();
    }
  });

  bind3DEvents(canvas);
}

function render3D(data) {
  draw3DScene(data);
}

/* -------------------------------- render ---------------------------------- */

function setView(view) {
  state.view = view;
  const root = document.getElementById('gh-contrib');
  if (!root) return;
  root.setAttribute('data-view', view);
  root.querySelectorAll('.gh-contrib__view-btn').forEach(btn => {
    const active = btn.dataset.view === view;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  if (view !== '2d' && state.activeData) {
    // Canvas needs a real layout pass before sizing on first reveal
    requestAnimationFrame(() => render3D(state.activeData));
  }
}

function paintStats(data) {
  const s = computeStats(data);
  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };

  const heading = document.getElementById('gh-contrib-heading');
  if (heading) {
    heading.textContent = `${s.total.toLocaleString()} contribution${
      s.total === 1 ? '' : 's'
    } in ${data.year}`;
  }

  setText('gh-total', s.total.toLocaleString());
  setText('gh-total-range', `${fmtShort.format(s.rangeStart)} → ${fmtShort.format(s.rangeEnd)}`);
  setText('gh-week', s.thisWeek.toLocaleString());
  setText('gh-week-range', `${fmtShort.format(s.weekStart)} → ${fmtShort.format(s.weekEnd)}`);
  setText('gh-best', s.best.count > 0 ? s.best.count.toLocaleString() : '0');
  setText('gh-best-date', s.best.date ? fmtShort.format(s.best.date) : '—');
  setText('gh-avg', s.average.toFixed(2));

  const longestBtn = document.getElementById('gh-longest');
  if (longestBtn)
    longestBtn.innerHTML = `${s.longest.len} <span class="gh-contrib__unit">days</span>`;
  setText(
    'gh-longest-range',
    s.longest.start
      ? `${fmtShort.format(s.longest.start)} → ${fmtShort.format(s.longest.end)}`
      : '—'
  );

  const currentBtn = document.getElementById('gh-current');
  if (currentBtn)
    currentBtn.innerHTML = `${s.current.len} <span class="gh-contrib__unit">days</span>`;
  setText(
    'gh-current-range',
    s.current.len
      ? `${fmtShort.format(s.current.start)} → ${fmtShort.format(s.current.end)}`
      : 'No current streak'
  );

  const source = document.getElementById('gh-contrib-source');
  if (source) {
    source.textContent =
      'GitHub profile contributions via Jogruber · cached up to 30 minutes · UTC dates.';
  }
}

function renderAll(data) {
  state.activeData = data;
  paintStats(data);
  renderHeatmap(data);
  if (state.view !== '2d') requestAnimationFrame(() => render3D(data));
}

async function selectYear(year) {
  if (year === state.year && state.activeData) return;
  const restoreYearFocus = document.activeElement?.matches('.gh-contrib__year');
  state.year = year;
  renderYears();
  if (restoreYearFocus) document.querySelector(`[data-year="${year}"]`)?.focus();
  const heading = document.getElementById('gh-contrib-heading');
  if (heading) heading.textContent = `Loading ${year}…`;
  const root = document.getElementById('gh-contrib');
  if (root) {
    root.classList.add('is-loading');
    root.setAttribute('aria-busy', 'true');
  }
  document.getElementById('gh-contrib-retry').hidden = true;
  const data = await fetchYear(year);
  if (state.year !== year) return; // superseded by a newer click
  if (root) {
    root.classList.remove('is-loading');
    root.setAttribute('aria-busy', 'false');
  }
  if (!data) {
    state.activeData = null;
    document.getElementById('gh-contrib-retry').hidden = false;
    for (const id of ['gh-total', 'gh-week', 'gh-best', 'gh-avg', 'gh-longest', 'gh-current']) {
      const element = document.getElementById(id);
      if (element) element.textContent = '—';
    }
    for (const id of [
      'gh-total-range',
      'gh-week-range',
      'gh-best-date',
      'gh-longest-range',
      'gh-current-range',
    ]) {
      const element = document.getElementById(id);
      if (element) element.textContent = '';
    }

    const source = document.getElementById('gh-contrib-source');
    if (source)
      source.textContent =
        'Contribution data could not be retrieved. No estimated activity is shown.';
    const heading = document.getElementById('gh-contrib-heading');
    if (heading)
      heading.textContent = 'GitHub contributions unavailable — view the profile on GitHub';
    document.querySelectorAll('.gh-contrib__stage').forEach(stage => {
      stage.hidden = true;
    });
    return;
  }
  document.querySelectorAll('.gh-contrib__stage').forEach(stage => {
    stage.hidden = false;
  });
  setView(state.view);
  renderAll(data);
}

/* --------------------------------- init ----------------------------------- */

let resizeRaf = null;
function onResize() {
  if (resizeRaf) cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    if (state.view !== '2d' && state.activeData) render3D(state.activeData);
  });
}

async function boot() {
  if (state.built) return;
  if (!document.getElementById('gh-contrib')) return;
  if (!buildShell()) return;
  state.built = true;

  setView(state.view);
  renderYears();

  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('portfolio-theme-change', () => {
    if (state.activeData) {
      render3D(state.activeData);
      renderHeatmap(state.activeData);
    }
  });

  await selectYear(state.year);
}

function init() {
  const root = document.getElementById('gh-contrib');
  if (!root || isPerfAudit()) return;
  state.root = root;

  let starting = false;
  let io = null;
  const GRAPH_ROOT_MARGIN = 240;

  const inView = () => {
    const rect = root.getBoundingClientRect();
    return (
      rect.bottom + GRAPH_ROOT_MARGIN >= 0 && rect.top - GRAPH_ROOT_MARGIN <= window.innerHeight
    );
  };

  const start = () => {
    if (starting || state.built) return;
    starting = true;
    io?.disconnect();
    window.removeEventListener('scroll', recheck);
    window.removeEventListener('resize', recheck);
    return boot();
  };

  const recheck = () => {
    if (!starting && inView()) start();
  };

  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) start();
      },
      { rootMargin: `${GRAPH_ROOT_MARGIN}px 0px` }
    );
    io.observe(root);
    // Hash-alignment retries can move the graph out of view in the same frame
    // as a programmatic scroll. Recheck on scroll/resize until boot starts.
    window.addEventListener('scroll', recheck, { passive: true });
    window.addEventListener('resize', recheck);
    requestAnimationFrame(recheck);
  } else {
    start();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}

export { init };
