import { caseStudies, getCaseStudyPageHref, normalizeExternalUrl } from './case-studies-data.js';

const sessionKey = 'portfolio.project-explorer';

function restoreSelection() {
  try {
    return JSON.parse(sessionStorage.getItem(sessionKey)) ?? {};
  } catch {
    return {};
  }
}

function initExplorer(panel) {
  const filter = panel.querySelector('select');
  const counter = panel.querySelector('[data-counter]');
  const [previous, next] = panel.querySelectorAll('.explorer-pager button');
  const stack = panel.querySelector('ul');
  const repo = panel.querySelector('[data-repo]');
  const study = panel.querySelector('[data-study]');
  const studies = [...caseStudies].sort(
    (a, b) => Number(b.slug === 'agent-console') - Number(a.slug === 'agent-console')
  );
  const technologies = new Set(studies.flatMap(item => item.stack));
  const detail = panel.querySelector('details');

  for (const name of [...technologies].sort((a, b) => a.localeCompare(b))) {
    filter.add(new Option(name, name));
  }

  const selection = restoreSelection();
  if (technologies.has(selection.tech)) filter.value = selection.tech;
  filter.disabled = false;

  function matchingStudies() {
    return filter.value ? studies.filter(item => item.stack.includes(filter.value)) : studies;
  }

  let matches = matchingStudies();
  const restored = matches.findIndex(item => item.slug === selection.slug);
  let index = Math.max(0, restored);

  function render() {
    const item = matches[index];
    panel.querySelector('h3').textContent = item.title;
    panel.querySelector('.explorer-details p').textContent = item.tagline;
    detail.hidden = !(item.problem && item.approach);
    detail.querySelector('[data-problem]').textContent = item.problem;
    detail.querySelector('[data-approach]').textContent = item.approach;
    study.href = getCaseStudyPageHref(item.slug);
    const url = normalizeExternalUrl(item.repoUrl);
    repo.hidden = !url;
    if (url) repo.href = url;
    else repo.removeAttribute('href');
    counter.textContent = `${index + 1} / ${matches.length}`;
    previous.disabled = next.disabled = matches.length < 2;
    stack.replaceChildren(
      ...item.stack.map(name => {
        const chip = document.createElement('li');
        chip.textContent = name;
        if (name === filter.value) chip.className = 'matched-technology';
        return chip;
      })
    );
  }

  function show(position) {
    index = (position + matches.length) % matches.length;
    render();
    try {
      sessionStorage.setItem(
        sessionKey,
        JSON.stringify({ tech: filter.value, slug: matches[index].slug })
      );
    } catch {
      // The explorer also works when the visitor blocks browser storage.
    }
  }

  filter.addEventListener('change', () => {
    matches = matchingStudies();
    show(0);
  });
  previous.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  render();
}

const panel = document.getElementById('project-explorer');
if (panel && caseStudies.length) initExplorer(panel);
