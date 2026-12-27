/**
 * Medium-style local reactions for blog articles.
 * Counts persist in localStorage per post id (no backend required).
 */

const STORAGE_KEY = 'mangesh-blog-reactions-v1';

const HINT = 'Reactions stay on this device — a quiet clap for useful writing.';

const REACTIONS = [
  { id: 'clap', label: 'Useful', icon: 'fa-hands-clapping' },
  { id: 'insight', label: 'Insightful', icon: 'fa-lightbulb' },
  { id: 'bookmark', label: 'Save', icon: 'fa-bookmark' },
];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// The original shared record is a read-only baseline. Each reaction now
// has its own key so unrelated changes cannot overwrite one another.
function reactionKey(postId, id) {
  return `mangesh-blog-reactions-v2:${postId}:${id}`;
}

function applyChoice(entry, id, desired) {
  const previous = Boolean(entry.mine[id]);
  entry.counts[id] = Math.max(
    0,
    Number(entry.counts[id] || 0) + Number(desired) - Number(previous)
  );
  entry.mine[id] = desired;
}

function getPostState(postId) {
  const unavailable = { writable: false, entry: { counts: {}, mine: {} } };
  try {
    const store = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!isRecord(store)) return unavailable;
    const entry = store[postId] ?? { counts: {}, mine: {} };
    if (!isRecord(entry) || !isRecord(entry.counts) || !isRecord(entry.mine)) return unavailable;
    for (const { id } of REACTIONS) {
      const choice = localStorage.getItem(reactionKey(postId, id));
      if (choice === null) continue;
      if (choice !== 'true' && choice !== 'false') return unavailable;
      applyChoice(entry, id, choice === 'true');
    }
    return { writable: true, entry };
  } catch {
    return unavailable;
  }
}

function renderBar(root, postId) {
  const { entry } = getPostState(postId);
  root.innerHTML = `
    <p class="article-reactions__label">React to this field note</p>
    <div class="article-reactions__row" role="group" aria-label="Article reactions">
      ${REACTIONS.map(r => {
        const count = Number(entry.counts[r.id] || 0);
        const active = Boolean(entry.mine[r.id]);
        return `
          <button
            type="button"
            class="article-reaction${active ? ' is-active' : ''}"
            data-reaction="${r.id}"
            aria-pressed="${active ? 'true' : 'false'}"
          >
            <i class="fas ${r.icon}" aria-hidden="true"></i>
            <span class="article-reaction__label">${r.label}</span>
            <span class="article-reaction__count" data-count-for="${r.id}">${count}</span>
          </button>`;
      }).join('')}
    </div>
    <p class="article-reactions__hint" role="status">${HINT}</p>
  `;
}

function toggleReaction(postId, reactionId, desired) {
  const { writable, entry } = getPostState(postId);
  if (!writable) return null;
  if (Boolean(entry.mine[reactionId]) === desired) return entry;
  try {
    localStorage.setItem(reactionKey(postId, reactionId), String(desired));
  } catch {
    return null;
  }
  applyChoice(entry, reactionId, desired);
  return entry;
}

export function mountArticleReactions(container, postId) {
  if (!container || !postId) return;
  let root = container.querySelector('[data-blog-reactions]');
  if (!root) {
    root = document.createElement('aside');
    root.className = 'article-reactions';
    root.setAttribute('data-blog-reactions', postId);
    root.setAttribute('aria-label', 'Article reactions');
    container.appendChild(root);
  } else {
    root.setAttribute('data-blog-reactions', postId);
  }

  renderBar(root, postId);

  root.onclick = event => {
    const btn = event.target.closest('[data-reaction]');
    if (!btn) return;
    const reactionId = btn.getAttribute('data-reaction');
    if (!reactionId) return;
    const entry = toggleReaction(postId, reactionId, btn.getAttribute('aria-pressed') !== 'true');
    const status = root.querySelector('.article-reactions__hint');
    if (!entry) {
      status.textContent = 'Could not save this reaction on this device. Try again.';
      return;
    }
    status.textContent = HINT;
    // Keep the focused button mounted when the reaction changes.
    for (const button of root.querySelectorAll('[data-reaction]')) {
      const id = button.dataset.reaction;
      const active = Boolean(entry.mine[id]);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
      button.querySelector('[data-count-for]').textContent = String(entry.counts[id] || 0);
    }
  };
}

export function initArticleReactions() {
  const article = document.querySelector('.blog-article[data-post-id], .blog-article');
  const main = document.querySelector('.blog-article-main');
  const postId =
    article?.getAttribute('data-post-id') ||
    main?.getAttribute('data-post-id') ||
    document.body.getAttribute('data-post-id');
  if (!postId) return;

  let host = document.querySelector('[data-blog-reactions-host]');
  if (!host && article) {
    host = document.createElement('div');
    host.setAttribute('data-blog-reactions-host', '');
    const related = article.querySelector('.article-related');
    if (related) article.insertBefore(host, related);
    else article.appendChild(host);
  }
  if (host) mountArticleReactions(host, postId);
}
