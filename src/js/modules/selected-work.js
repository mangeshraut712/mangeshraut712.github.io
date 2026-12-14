import { getCaseStudyBySlug } from './case-studies-data.js';

function initSelectedWork(root) {
  const strip = root.querySelector('#work-strip');
  const slides = [...strip.children];
  const controls = root.querySelector('.work-controls');
  const position = controls.querySelector('.work-position');
  const dialog = root.querySelector('#work-dialog');
  let current = -1;

  function updatePosition() {
    if (!strip.clientWidth) return;
    const next = Math.max(
      0,
      Math.min(slides.length - 1, Math.round(strip.scrollLeft / strip.clientWidth))
    );
    if (current === next) return;
    current = next;
    for (const [index, slide] of slides.entries()) {
      if (index !== current && slide.contains(document.activeElement)) {
        strip.focus({ preventScroll: true });
      }
      slide.inert = index !== current;
      slide.setAttribute('aria-hidden', String(slide.inert));
    }
    position.textContent = `${current + 1} / ${slides.length}`;
    position.setAttribute(
      'aria-label',
      `${slides.at(current).getAttribute('aria-label')}, ${current + 1} of ${slides.length}`
    );
  }

  function move(step) {
    const next = (current + step + slides.length) % slides.length;
    strip.scrollTo({ left: next * strip.clientWidth, behavior: 'instant' });
    updatePosition();
  }

  strip.addEventListener('scroll', updatePosition, { passive: true });
  controls.addEventListener('click', event => {
    const button = event.target.closest('[data-step]');
    if (button) move(Number(button.dataset.step));
  });
  strip.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  });

  controls.hidden = false;
  updatePosition();
  if (!dialog?.showModal) return;

  const links = dialog.querySelector('.work-links');
  const read = document.createElement('a');
  read.className = 'work-read';
  read.textContent = 'Read case study';
  const source = document.createElement('a');
  source.className = 'work-source';
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.textContent = 'View on GitHub ↗';

  for (const slide of slides) {
    const link = slide.querySelector('.work-cover');
    const study = getCaseStudyBySlug(slide.dataset.study);
    if (!study) continue;
    const name = slide.getAttribute('aria-label');
    const cover = document.createElement('button');
    cover.type = 'button';
    cover.className = link.className;
    cover.setAttribute('aria-haspopup', 'dialog');
    cover.setAttribute('aria-label', `Quick look at ${name}`);
    cover.append(...link.childNodes);
    link.replaceWith(cover);
    cover.addEventListener('click', () => {
      const image = slide.querySelector('img');
      const preview = dialog.querySelector('img');
      preview.src = image.src;
      preview.alt = image.alt;
      dialog.querySelector('#work-title').textContent = name;
      dialog.querySelector('.work-result').textContent = study.results[0];
      dialog.querySelector('.work-stack').textContent = study.stack.join(' · ');
      read.href = link.href;
      links.replaceChildren(read);
      if (study.repoUrl) {
        source.href = study.repoUrl;
        links.append(' ', source);
      }
      cover.focus({ preventScroll: true });
      dialog.showModal();
      dialog.scrollTop = 0;
    });
  }
  // WebKit can clear focus while finishing the jump to #selected-work.
  dialog.addEventListener('focusout', event => {
    if (event.relatedTarget) return;
    requestAnimationFrame(() => {
      if (dialog.open && document.hasFocus() && document.activeElement === document.body) {
        dialog.querySelector('[autofocus]').focus({ preventScroll: true });
      }
    });
  });
  if ('closedBy' in dialog) return;
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { left, top, right, bottom } = dialog.getBoundingClientRect();
    if (
      event.clientX < left ||
      event.clientX > right ||
      event.clientY < top ||
      event.clientY > bottom
    )
      dialog.close();
  });
}

const selectedWork = document.getElementById('selected-work');
if (selectedWork) initSelectedWork(selectedWork);
