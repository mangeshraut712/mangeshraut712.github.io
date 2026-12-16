const tools = document.querySelector('.study-tools');
const search = document.querySelector('#study-search');
const count = document.querySelector('#study-count');
const reset = document.querySelector('#study-reset');
const filters = tools.querySelectorAll('[data-filter]');
const studies = [...document.querySelectorAll('.study-list li')].map(row => ({
  row,
  text: `${row.textContent} ${row.dataset.keywords}`.toLowerCase(),
}));

let kind = 'all';

function update() {
  const words = search.value.toLowerCase().trim().split(/\s+/);
  let matches = 0;
  for (const { row, text } of studies) {
    row.hidden =
      (kind !== 'all' && row.dataset.kind !== kind) || !words.every(word => text.includes(word));
    if (!row.hidden) matches++;
  }
  for (const button of filters) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === kind));
  }
  count.textContent = matches ? `${matches} of ${studies.length} studies` : 'No matching studies';
  reset.hidden = !search.value && kind === 'all';
}

search.addEventListener('input', update);
for (const button of filters) {
  button.addEventListener('click', () => {
    kind = button.dataset.filter;
    update();
  });
}
reset.addEventListener('click', () => {
  kind = 'all';
  search.value = '';
  update();
  search.focus();
});
tools.hidden = false;
update();
window.addEventListener('pageshow', update);
