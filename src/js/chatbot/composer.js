/** Shared controls for the homepage and the on-demand subpage widget. */
export function mountComposer(elements, actions) {
  const { form, input, inputWrapper, sendBtn, voiceBtn, plusBtn, privacyBtn, widget } = elements;
  const control = (className, label, onClick) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.addEventListener('click', onClick);
    return button;
  };

  const stop = control('composer-stop', 'Stop generating', actions.stop);
  stop.hidden = true;
  stop.innerHTML = '<span aria-hidden="true"></span>';
  inputWrapper.prepend(input);
  inputWrapper.insertBefore(plusBtn, voiceBtn);
  sendBtn.before(stop);

  const expand = control('chat-expand', 'Expand chat', () => {
    const wide = widget.classList.toggle('chat-wide');
    expand.setAttribute('aria-label', wide ? 'Collapse chat' : 'Expand chat');
    expand.title = expand.getAttribute('aria-label');
    actions.resize();
  });
  expand.innerHTML =
    '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M11 3h6v6M17 3l-6 6M3 11v6h6M3 17l6-6"/></svg>';
  privacyBtn?.before(expand);

  const queue = document.createElement('div');
  queue.className = 'chat-queue';
  queue.hidden = true;
  const summary = document.createElement('div');
  summary.setAttribute('role', 'status');
  const state = document.createElement('strong');
  const preview = document.createElement('span');
  summary.append(state, preview);
  const edit = control('queue-edit', 'Edit follow-up', actions.edit);
  edit.textContent = 'Edit';
  const remove = control('queue-remove', 'Remove follow-up', actions.remove);
  remove.textContent = '×';
  queue.append(summary, edit, remove);
  form.prepend(queue);

  return ({ busy, canQueue, pending, hasDraft, readingFiles, cancellable }) => {
    stop.hidden = !cancellable;
    const label = !busy ? 'Send message' : pending ? 'Queue full' : 'Queue follow-up';
    sendBtn.disabled = readingFiles || !hasDraft || (busy && (!canQueue || Boolean(pending)));
    sendBtn.classList.toggle('is-empty', sendBtn.disabled);
    sendBtn.setAttribute('aria-label', label);
    sendBtn.title = label;
    input.placeholder = canQueue
      ? pending
        ? 'Write another draft…'
        : 'Queue a follow-up…'
      : 'Ask AssistMe…';
    queue.hidden = !pending;
    if (pending) {
      const title = pending.auto ? 'Queued' : 'Paused';
      if (state.textContent !== title) state.textContent = title;
      const files = pending.attachments.length;
      const text = (files ? '(' + files + ' attached) ' : '') + pending.text;
      if (preview.textContent !== text) preview.textContent = text;
      preview.title = text;
      edit.disabled = readingFiles || hasDraft;
      edit.title = hasDraft ? 'Clear your draft before editing' : 'Edit follow-up';
    } else {
      preview.textContent = '';
      preview.removeAttribute('title');
    }
  };
}
