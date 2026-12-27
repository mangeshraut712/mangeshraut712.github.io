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

function readStore() {
  try {
    const store = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return isRecord(store) ? store : null;
  } catch {
    // Never overwrite other articles with an empty store after a failed read.
    return null;
  }
}

function writeStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

function getPostState(postId) {
  const store = readStore();
  const entry = store?.[postId] ?? { counts: {}, mine: {} };
  if (!isRecord(entry) || !isRecord(entry.counts) || !isRecord(entry.mine)) {
    return { store: null, entry: { counts: {}, mine: {} } };
  }
  return { store, entry };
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
  const { store, entry } = getPostState(postId);
  if (!store) return null;
  const wasMine = Boolean(entry.mine[reactionId]);
  if (wasMine === desired) return entry;
  const next = Math.max(0, Number(entry.counts[reactionId] || 0) + (wasMine ? -1 : 1));
  entry.counts[reactionId] = next;
  if (wasMine) delete entry.mine[reactionId];
  else entry.mine[reactionId] = true;
  store[postId] = entry;
  return writeStore(store) ? entry : null;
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
