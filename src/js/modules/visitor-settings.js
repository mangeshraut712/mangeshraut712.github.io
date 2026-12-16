const theme = document.getElementById('theme');
const feedback = document.getElementById('feedback');
const root = document.documentElement;
const contrast = matchMedia('(prefers-contrast: more), (prefers-contrast: high)');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const keys = {
  text: 'a11y-text-scale',
  motion: 'a11y-reduce-motion',
  contrast: 'a11y-high-contrast',
};

function labelTheme() {
  const label = root.classList.contains('dark') ? 'Switch to light mode' : 'Switch to dark mode';
  theme.title = label;
  theme.setAttribute('aria-label', label);
}

theme.hidden = false;
theme.addEventListener('click', () => window.__portfolioTheme.toggleManualTheme());
document.addEventListener('portfolio-theme-change', labelTheme);
labelTheme();

function syncReading() {
  const read = name => {
    try {
      return localStorage.getItem(keys[name]);
    } catch {
      return null;
    }
  };
  const stored = Number(read('text'));
  const scale = stored >= 0.85 && stored <= 1.4 ? stored : 1;
  root.style.fontSize = `${scale * 100}%`;
  const text = document.getElementById('text');
  if (text) {
    // The floating toolbar also saves sizes between the presets.
    if (![...text.options].some(option => option.value === String(scale))) {
      text.add(new Option(`${Math.round(scale * 100)}%`, String(scale)));
    }
    text.value = String(scale);
  }
  for (const [name, media, className] of [
    ['motion', motion, 'reduce-motion'],
    ['contrast', contrast, 'high-contrast'],
  ]) {
    const value = read(name);
    const choice = value === '0' || value === '1' ? value : 'system';
    root.classList.toggle(className, choice === 'system' ? media.matches : choice === '1');
    const control = document.getElementById(name);
    if (control) control.value = choice;
  }
}

function save(change, message, sync) {
  try {
    change();
    feedback.textContent = message;
  } catch {
    feedback.textContent = 'Couldn’t save this change. Check your browser’s site data settings.';
  }
  sync();
}

const reading = document.getElementById('reading-settings');
if (reading) {
  reading.hidden = false;
  reading.addEventListener('change', event => {
    const { id, value } = event.target;
    if (!Object.hasOwn(keys, id)) return;
    save(
      () => {
        if (value === 'system') localStorage.removeItem(keys[id]);
        else localStorage.setItem(keys[id], value);
      },
      'Saved in this browser. Reload other open pages to apply.',
      syncReading
    );
  });
  document.getElementById('reset').addEventListener('click', () => {
    save(
      () => {
        for (const key of Object.values(keys)) localStorage.removeItem(key);
      },
      'Reading preferences reset to defaults.',
      syncReading
    );
  });
}
syncReading();
contrast.addEventListener('change', syncReading);
motion.addEventListener('change', syncReading);

const analytics = document.getElementById('analytics-enabled');
function syncAnalytics() {
  if (!analytics) return;
  try {
    analytics.checked = localStorage.getItem('portfolio-analytics-disabled') !== '1';
    analytics.disabled = false;
  } catch {
    analytics.checked = false;
    analytics.disabled = true;
    feedback.textContent =
      'Site data is blocked. Analytics are off and this choice can’t be saved.';
  }
}

if (analytics) {
  const dialog = document.getElementById('help');
  const guide = document.getElementById('guide');
  guide.hidden = false;
  guide.addEventListener('click', () => {
    // WebKit may leave focus on a previous link after a pointer click.
    guide.focus({ preventScroll: true });
    dialog.showModal();
  });
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    const r = dialog.getBoundingClientRect();
    if (
      event.target === dialog &&
      (event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom)
    )
      dialog.close();
  });
  function revealTopic() {
    const topic = document.getElementById(location.hash.slice(1));
    if (topic instanceof HTMLDetailsElement) {
      topic.open = true;
      topic.scrollIntoView({ block: 'start' });
      topic.querySelector('summary').focus({ preventScroll: true });
    }
  }
  document.getElementById('analytics-link').addEventListener('click', () => {
    dialog.close();
    if (location.hash === '#analytics') revealTopic();
  });
  window.addEventListener('hashchange', revealTopic);
  document.getElementById('analytics-option').hidden = false;
  syncAnalytics();
  revealTopic();
  analytics.addEventListener('change', () => {
    const enabled = analytics.checked;
    save(
      () => {
        if (enabled) localStorage.removeItem('portfolio-analytics-disabled');
        else localStorage.setItem('portfolio-analytics-disabled', '1');
      },
      `Analytics ${enabled ? 'on' : 'off'} for future page loads. Reload any open tabs.`,
      syncAnalytics
    );
  });
}

function refreshSettings() {
  feedback.textContent = '';
  syncReading();
  syncAnalytics();
}
window.addEventListener('storage', event => {
  if (
    !event.key ||
    event.key === 'portfolio-analytics-disabled' ||
    Object.values(keys).includes(event.key)
  )
    refreshSettings();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) refreshSettings();
});
