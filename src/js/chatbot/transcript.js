/** Only index chat turns. Contact intake, controls, file previews and drafts are separate. */
const turns = new WeakMap();

export function recordTurn(message, text) {
  if (message && text) turns.set(message, text);
}

function entries(messages) {
  return Array.from(messages.children).filter(message => turns.has(message));
}

export function previousPrompts(messages) {
  return entries(messages)
    .filter(message => message.classList.contains('user-message'))
    .map(message => turns.get(message))
    .reverse();
}

export function downloadChat(messages) {
  const lines = entries(messages).map(message => {
    const label = message.classList.contains('user-message') ? 'You' : 'AssistMe';
    return label + '\n' + turns.get(message);
  });
  if (!lines.length) return;
  const link = document.createElement('a');
  const file = new Blob([lines.join('\n\n') + '\n'], { type: 'text/plain;charset=utf-8' });
  link.href = URL.createObjectURL(file);
  link.download = 'AssistMe-' + new Date().toISOString().slice(0, 10) + '.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

// Match rendered text, including words split across inline Markdown nodes.
// Ranges preserve link, code and copy-button behavior without rewriting the reply.
function matchRange(message, query) {
  const body = message.querySelector('.message-content');
  if (!body) return null;
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let text = '';
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (
      node.parentElement.closest(
        'button, [hidden], [aria-hidden="true"], .attachment-thumbs, .action-badge, .vector-citation-badge'
      )
    )
      continue;
    nodes.push({ node, offset: text.length });
    text += node.data;
  }
  const match = query.exec(text);
  if (!match) return null;
  const end = match.index + match[0].length;
  const startNode = nodes.findLast(part => part.offset <= match.index);
  const endNode = nodes.findLast(part => part.offset < end);
  const range = document.createRange();
  range.setStart(startNode.node, match.index - startNode.offset);
  range.setEnd(endNode.node, end - endNode.offset);
  return range;
}

export function mountChatFind({ messages, input }, scrollEngine) {
  const bar = document.createElement('div');
  bar.className = 'chat-find';
  bar.hidden = true;
  bar.setAttribute('role', 'search');
  bar.setAttribute('aria-label', 'Conversation');
  bar.innerHTML = `
    <input type="text" aria-label="Find in chat" placeholder="Find in chat" autocomplete="off" maxlength="180" spellcheck="false">
    <span role="status" aria-live="polite"></span>
    <button type="button" aria-label="Previous match"><i class="fas fa-chevron-up" aria-hidden="true"></i></button>
    <button type="button" aria-label="Next match"><i class="fas fa-chevron-down" aria-hidden="true"></i></button>
    <button type="button" aria-label="Close find"><i class="fas fa-times" aria-hidden="true"></i></button>`;
  messages.before(bar);
  const field = bar.querySelector('input');
  const count = bar.querySelector('[role=status]');
  const [previous, next, dismiss] = bar.querySelectorAll('button');
  let hits = [];
  let index = 0;
  const clear = () => {
    hits[index]?.message.classList.remove('chat-find-hit');
    CSS.highlights?.delete('assistme-match');
  };
  function show(position) {
    clear();
    index = hits.length ? (position + hits.length) % hits.length : 0;
    previous.disabled = next.disabled = hits.length < 2;
    count.textContent = hits.length
      ? index + 1 + ' / ' + hits.length
      : field.value.trim()
        ? 'No results'
        : '';
    if (!hits.length) return;
    const { message, range } = hits[index];
    message.classList.add('chat-find-hit');
    if (CSS.highlights && window.Highlight)
      CSS.highlights.set('assistme-match', new Highlight(range));
    scrollEngine.pauseFollowing('find');
    scrollEngine.markProgrammaticScroll();
    const rect = range.getBoundingClientRect();
    messages.scrollTop +=
      rect.top - messages.getBoundingClientRect().top - messages.clientHeight / 3;
    scrollEngine.captureScrollDistance();
  }
  function refresh() {
    if (bar.hidden) return;
    const current = hits[index]?.message;
    clear();
    const text = field.value.trim();
    hits = [];
    if (text) {
      const query = new RegExp(
        text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'),
        'iu'
      );
      for (const message of entries(messages)) {
        const range = matchRange(message, query);
        if (range) hits.push({ message, range });
      }
    }
    index = 0;
    show(
      Math.max(
        0,
        hits.findIndex(hit => hit.message === current)
      )
    );
  }
  function close(focus = true) {
    if (bar.hidden) return;
    clear();
    hits = [];
    field.value = '';
    count.textContent = '';
    bar.hidden = true;
    if (focus) input.focus({ preventScroll: true });
  }
  field.addEventListener('input', refresh);
  field.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      show(index + (event.shiftKey ? -1 : 1));
    }
  });
  previous.onclick = () => show(index - 1);
  next.onclick = () => show(index + 1);
  dismiss.onclick = () => close();
  return {
    isOpen: () => !bar.hidden,
    open() {
      bar.hidden = false;
      refresh();
      field.focus({ preventScroll: true });
      field.select();
    },
    refresh,
    close,
  };
}
