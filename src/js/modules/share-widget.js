/**
 * Website Share Widget
 * Provides a QR card, copy link, native share, and social share options.
 */

import { sitePath } from '../utils/site-base.js';

const PUBLISHED_SITE_URL = 'https://mangeshraut712.github.io/mangeshrautarchive/';
const SHARE_TOGGLE_ID = 'website-share-toggle';
const SHARE_TOGGLE_LABEL = 'Share website';
const SHARE_TITLE = 'Mangesh Raut Archive';
const SHARE_TEXT =
  "Explore Mangesh Raut's software engineering portfolio, projects, writing, and systems work.";
const RESUME_PDF_PATH = 'assets/files/Mangesh_Raut_Resume.pdf';

const SHARE_OPTIONS = [
  {
    label: 'X (Twitter)',
    icon: 'fa-brands fa-x-twitter',
    href: url =>
      `https://x.com/intent/tweet?text=${encodeURIComponent(SHARE_TEXT)}&url=${encodeURIComponent(url)}`,
  },
  {
    label: 'LinkedIn',
    icon: 'fa-brands fa-linkedin-in',
    href: url => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
  },
  {
    label: 'Email',
    icon: 'fa-solid fa-envelope',
    href: url =>
      `mailto:?subject=${encodeURIComponent(SHARE_TITLE)}&body=${encodeURIComponent(`${SHARE_TEXT}\n\n${url}`)}`,
  },
];

const getQrCodeUrl = url =>
  `https://quickchart.io/qr?size=320&dark=0071e3&light=ffffff&ecLevel=H&margin=4&text=${encodeURIComponent(url)}`;

const waitForFrame = () =>
  new Promise(resolve => {
    requestAnimationFrame(() => resolve());
  });

function createShareToggleButton() {
  const button = document.createElement('button');
  button.id = SHARE_TOGGLE_ID;
  button.type = 'button';
  button.tabIndex = 0;
  button.className = 'website-share-fab';
  button.setAttribute('aria-label', SHARE_TOGGLE_LABEL);
  button.setAttribute('data-label', SHARE_TOGGLE_LABEL);
  button.innerHTML = `
    <span class="website-share-fab__icon" aria-hidden="true">
      <i class="fa-solid fa-share-nodes" style="font-size: 15px;"></i>
    </span>
  `;
  return button;
}

/**
 * Share FAB is independent of the accessibility menu (left dock, below a11y).
 * A11y sits above so its expanding panel never covers the share control.
 */
function repairShareToggle() {
  const existingToggle = document.getElementById(SHARE_TOGGLE_ID);
  if (existingToggle) {
    // Detach from legacy a11y toolbar if still nested there
    if (existingToggle.closest('.a11y-toolbar')) {
      existingToggle.classList.add('website-share-fab');
      document.body.appendChild(existingToggle);
    }
    return existingToggle;
  }

  const repairedToggle = createShareToggleButton();
  document.body.appendChild(repairedToggle);
  return repairedToggle;
}

const createShareMarkup = () => `
  <dialog id="website-share-dialog" class="website-share-dialog hidden" aria-labelledby="website-share-title" aria-describedby="website-share-description" aria-hidden="true" style="display:none">
    <div class="website-share-backdrop" data-share-close></div>
    <div class="website-share-card">
      <div class="website-share-card-top">
        <div class="website-share-mirrors">
          <p class="website-share-origin">Live on GitHub Pages</p>
        </div>
        <button class="website-share-close" type="button" aria-label="Close share options" autofocus data-share-close>
          <i class="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      </div>

      <h2 id="website-share-title" class="sr-only">Share portfolio</h2>
      <p id="website-share-description" class="sr-only">Scan the QR code or choose a sharing option.</p>
      <div class="website-share-qr-section">
        <div class="website-share-qr-shell">
          <img class="website-share-qr" data-src="${getQrCodeUrl(PUBLISHED_SITE_URL)}" alt="QR code to open the published portfolio website" width="192" height="192" loading="lazy" decoding="async" onerror="this.onerror=null;this.closest('.website-share-qr-section')?.classList.add('is-hidden');">
          <span class="website-share-qr-logo" aria-hidden="true">
            <img src="${sitePath('assets/images/profile.webp')}" alt="" width="32" height="32" loading="lazy" decoding="async">
          </span>
        </div>
        <p class="qr-scan-hint"><i class="fa-solid fa-camera" aria-hidden="true"></i> Scan to visit portfolio</p>
      </div>

      <div class="website-share-actions-list">
        <div id="website-share-copy" class="share-action-row" role="button" tabindex="0">
          <span>Copy Link</span>
          <i class="fas fa-copy" aria-hidden="true"></i>
        </div>
        
        <div id="website-native-share" class="share-action-row" role="button" tabindex="0">
          <span>System Share...</span>
          <i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i>
        </div>

        <a class="share-action-row" data-social="X" href="${SHARE_OPTIONS[0].href(PUBLISHED_SITE_URL)}" target="_blank" rel="noopener noreferrer">
          <span>Share on X (Twitter)</span>
          <i class="fa-brands fa-x-twitter" aria-hidden="true"></i>
        </a>

        <a class="share-action-row" data-social="LinkedIn" href="${SHARE_OPTIONS[1].href(PUBLISHED_SITE_URL)}" target="_blank" rel="noopener noreferrer">
          <span>Share on LinkedIn</span>
          <i class="fa-brands fa-linkedin-in" aria-hidden="true"></i>
        </a>

        <a class="share-action-row" data-social="Email" href="${SHARE_OPTIONS[2].href(PUBLISHED_SITE_URL)}" target="_blank" rel="noopener noreferrer">
          <span>Send via Email</span>
          <i class="fa-solid fa-envelope" aria-hidden="true"></i>
        </a>
      </div>

      <p id="website-share-status" class="website-share-status" role="status" aria-live="polite"></p>
    </div>
  </dialog>
`;

function setDialogState(dialog, trigger, isOpen) {
  dialog.classList.toggle('active', isOpen);
  if (isOpen) {
    dialog.classList.remove('hidden');
    dialog.style.removeProperty('display');
    const qrImg = dialog.querySelector('.website-share-qr');
    if (qrImg && !qrImg.getAttribute('src') && qrImg.dataset.src) {
      qrImg.src = qrImg.dataset.src;
    }
  } else {
    dialog.classList.add('hidden');
    dialog.style.display = 'none';
  }
  dialog.setAttribute('aria-hidden', String(!isOpen));
  if (trigger) {
    trigger.setAttribute('aria-expanded', String(isOpen));
  }
  document.body.classList.toggle('share-dialog-open', isOpen);
}

export async function ensureShareToggleReady() {
  const existingToggle = document.getElementById(SHARE_TOGGLE_ID);
  if (existingToggle) {
    return existingToggle;
  }

  try {
    await import('./accessibility.js');
  } catch (error) {
    console.warn('Share toggle bootstrap skipped:', error);
  }

  for (let attempts = 0; attempts < 3; attempts += 1) {
    const toggle = document.getElementById(SHARE_TOGGLE_ID) || repairShareToggle();
    if (toggle) return toggle;
    await waitForFrame();
  }

  return repairShareToggle();
}

if (typeof window !== 'undefined') {
  window.websiteShareWidget = {
    ...window.websiteShareWidget,
    ensureShareToggleReady,
  };
}

async function shareWithSystemSheet(status) {
  const payload = {
    title: SHARE_TITLE,
    text: SHARE_TEXT,
    url: PUBLISHED_SITE_URL,
  };

  if (typeof navigator.canShare === 'function') {
    try {
      const response = await fetch(RESUME_PDF_PATH, { credentials: 'same-origin' });
      if (response.ok) {
        const blob = await response.blob();
        const file = new File([blob], 'Mangesh_Raut_Resume.pdf', {
          type: blob.type || 'application/pdf',
        });
        const withFiles = { ...payload, files: [file] };
        if (navigator.canShare(withFiles)) {
          await navigator.share(withFiles);
          status.textContent = 'Share sheet opened with resume.';
          return;
        }
      }
    } catch {
      // Fall through to URL-only share.
    }
  }

  await navigator.share(payload);
  status.textContent = 'Share sheet opened.';
}

async function copyShareUrl(status) {
  try {
    await navigator.clipboard.writeText(PUBLISHED_SITE_URL);
    status.textContent = 'Portfolio link copied.';
    return true;
  } catch {
    const tempInput = document.createElement('input');
    tempInput.value = PUBLISHED_SITE_URL;
    document.body.appendChild(tempInput);
    tempInput.select();
    const copied = document.execCommand?.('copy') || false;
    document.body.removeChild(tempInput);
    status.textContent = copied ? 'Portfolio link copied.' : 'Failed to copy link automatically.';
    return copied;
  }
}

function ensureShareWidgetStyles() {
  if (document.getElementById('share-widget-stylesheet')) return;
  if (document.querySelector('link[href*="share-widget.css"]')) return;

  const link = document.createElement('link');
  link.id = 'share-widget-stylesheet';
  link.rel = 'stylesheet';
  link.href = `${sitePath('/assets/css/share-widget.css')}?v=20261002sharepolish`;
  document.head.appendChild(link);
}

async function initShareWidget() {
  ensureShareWidgetStyles();
  if (document.getElementById('website-share-dialog')) return;

  await ensureShareToggleReady();
  document.body.insertAdjacentHTML('beforeend', createShareMarkup());

  const dialog = document.getElementById('website-share-dialog');

  // Force closed layout even if stylesheet is still loading
  setDialogState(dialog, document.getElementById(SHARE_TOGGLE_ID), false);
  const card = dialog.querySelector('.website-share-card');
  const copyButton = document.getElementById('website-share-copy');
  const nativeShareButton = document.getElementById('website-native-share');
  const status = document.getElementById('website-share-status');

  const closeDialog = () => {
    const trigger = document.getElementById(SHARE_TOGGLE_ID);
    dialog.close();
    setDialogState(dialog, trigger, false);
    if (trigger) {
      trigger.focus({ preventScroll: true });
      // WebKit may drop focus while the hidden launcher returns to layout.
      if (document.activeElement !== trigger) {
        requestAnimationFrame(() => {
          if (!dialog.open && document.activeElement === document.body) {
            trigger.focus({ preventScroll: true });
          }
        });
      }
    }
  };

  const openDialog = () => {
    const trigger = document.getElementById(SHARE_TOGGLE_ID);
    status.textContent = '';
    setDialogState(dialog, trigger, true);
    dialog.showModal();
  };

  const handleShareToggle = async event => {
    const trigger = event.target.closest(`#${SHARE_TOGGLE_ID}`);
    if (!trigger) return;

    event.preventDefault();
    await ensureShareToggleReady();

    const isOpen = dialog.classList.contains('active');
    if (isOpen) {
      closeDialog();
    } else {
      openDialog();
    }
  };

  // Delegated activation for share toggle
  document.addEventListener('click', handleShareToggle);

  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-share-close]')) {
      closeDialog();
    }
  });

  card.addEventListener('click', event => {
    // If the click is on the close button, let it bubble to the dialog listener
    if (event.target.closest('[data-share-close]')) {
      return;
    }
    event.stopPropagation();
  });

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    closeDialog();
  });

  const closeButton = dialog.querySelector('.website-share-close');
  const email = dialog.querySelector('[data-social="Email"]');
  dialog.addEventListener('keydown', event => {
    // Keep page shortcuts from activating a second overlay behind the modal.
    event.stopPropagation();
    if (event.key !== 'Tab') return;
    if (event.shiftKey && document.activeElement === closeButton) {
      event.preventDefault();
      email.focus();
    } else if (!event.shiftKey && document.activeElement === email) {
      event.preventDefault();
      closeButton.focus();
    }
  });

  // Keyboard accessibility handler for role="button" divs
  const handleKeyboardActivation = (el, action) => {
    el.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        action();
      }
    });
  };

  const triggerCopy = async () => {
    await copyShareUrl(status);
  };
  copyButton.addEventListener('click', triggerCopy);
  handleKeyboardActivation(copyButton, triggerCopy);

  if (!navigator.share) {
    nativeShareButton.hidden = true;
  } else {
    const triggerNativeShare = async () => {
      try {
        await shareWithSystemSheet(status);
      } catch (error) {
        if (error?.name !== 'AbortError') {
          status.textContent = 'Share sheet is unavailable. Copy the link instead.';
        }
      }
    };
    nativeShareButton.addEventListener('click', triggerNativeShare);
    handleKeyboardActivation(nativeShareButton, triggerNativeShare);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initShareWidget, { once: true });
} else {
  initShareWidget();
}
