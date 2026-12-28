import { initMarqueeControls } from './marquee-controls.js';
/**
 * Contact Page & Section Interactive Module (2026 Apple Standard)
 * Handles direct message form submissions, clipboard copy for crypto/emails,
 * and media modal activations.
 */

import { initBlessingMediaModal } from './blessing-media-modal.js';
import { getSubmissionContext, submitStoredForm } from '../services/form-submission.js';
import { openCalendlyPopup } from '../utils/calendly.js';
import { openLumaCalendar } from '../utils/luma.js';

export function initContactInteractions() {
  initMarqueeControls();
  initBlessingMediaModal();
  initContactForm();
  initGuidedMessageButton();
  initInboxSetup();
  initCryptoCopyButtons();
  initEmailCopyButtons();
  initCalendlyButton();
  initLumaButtons();
  initSupportDonationInteractions();
}

function initInboxSetup() {
  const setup = document.getElementById('inbox-setup');
  if (!setup || setup.dataset.bound) return;
  setup.dataset.bound = 'true';
  const triggers = document.querySelectorAll('[aria-controls="inbox-setup"]');
  for (const button of triggers) {
    button.addEventListener('click', () => {
      setup.open = !setup.open;
      if (setup.open) setup.querySelector('summary').focus();
    });
  }
  setup.addEventListener('toggle', () => {
    for (const button of triggers) button.setAttribute('aria-expanded', String(setup.open));
  });
}

function initGuidedMessageButton() {
  const button = document.getElementById('contact-guided-message-btn');
  if (!button || button.dataset.bound === 'true') return;
  button.dataset.bound = 'true';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const { initAppleIntelligenceChatbot } = await import('./chatbot.js');
      initAppleIntelligenceChatbot()?.startContactIntake();
    } catch {
      const details = document.querySelector('.contact-manual-details');
      if (details) details.open = true;
      details?.querySelector('input[name="name"]')?.focus();
    } finally {
      button.disabled = false;
    }
  });
}

function initSupportDonationInteractions() {
  const dialog = document.getElementById('support-qr-dialog');
  if (dialog && dialog.dataset.bound !== 'true') {
    dialog.dataset.bound = 'true';
    dialog.querySelector('.support-qr-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (
        event.clientX < bounds.left ||
        event.clientX > bounds.right ||
        event.clientY < bounds.top ||
        event.clientY > bounds.bottom
      )
        dialog.close();
    });
    document.querySelectorAll('.support-qr-card a').forEach(link => {
      link.addEventListener('click', event => {
        event.preventDefault();
        const card = link.closest('.support-qr-card');
        const source = card.querySelector('.support-qr-image');
        const preview = document.createElement('div');
        preview.className = source.className;
        preview.append(source.querySelector('img').cloneNode(true));
        document.getElementById('support-qr-preview').replaceChildren(preview);
        document.getElementById('support-qr-title').textContent =
          `${card.querySelector('h4').textContent} QR code`;
        dialog.showModal();
      });
    });
  }
  const method = document.getElementById('support-qr-method');
  if (method && method.dataset.bound !== 'true') {
    method.dataset.bound = 'true';
    method.addEventListener('change', () => {
      document.querySelectorAll('[data-payment-method]').forEach(card => {
        card.hidden = card.dataset.paymentMethod !== method.value;
      });
    });
  }
  const tabs = [...document.querySelectorAll('.support-mode-pill')];
  const selectTab = tab => {
    tabs.forEach(item => {
      const active = item === tab;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-selected', String(active));
      item.tabIndex = active ? 0 : -1;
      const panel = document.getElementById(item.getAttribute('aria-controls'));
      if (panel) panel.hidden = !active;
    });
  };
  tabs.forEach((tab, index) => {
    if (tab.dataset.supportBound === 'true') return;
    tab.dataset.supportBound = 'true';
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      const destinations = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index - 1 + tabs.length) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      };
      if (!(event.key in destinations)) return;
      event.preventDefault();
      const next = tabs[destinations[event.key]];
      selectTab(next);
      next.focus();
    });
  });
}

function initCalendlyButton() {
  document.addEventListener('click', e => {
    const btn = e.target.closest(
      '.calendly-panel-button, #contact-book-meeting-btn, [data-open-calendly]'
    );
    if (!btn) return;
    e.preventDefault();
    void openCalendlyPopup();
  });
}

function initLumaButtons() {
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-open-luma]');
    if (!btn) return;
    e.preventDefault();
    const customUrl = btn.getAttribute('data-luma-url') || undefined;
    openLumaCalendar(customUrl);
  });
}

function showToast(message, type = 'info') {
  const existing = document.querySelector('.contact-feedback-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = `contact-feedback-toast toast-notification toast-${type}`;
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.textContent = message;

  document.body.appendChild(toast);

  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(-50%) translateY(0)';
  });

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-50%) translateY(10px)';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

function initContactForm() {
  const form =
    document.getElementById('contact-form') || document.querySelector('.apple-contact-form');
  if (!form || form._hasContactListener) return;
  form._hasContactListener = true;

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn?.disabled) return;
    const originalText = submitBtn ? submitBtn.innerHTML : 'Send Message';

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Sending…';
    }

    const readDraft = () => ({
      name: form.querySelector('#name, #contact-name')?.value || '',
      email: form.querySelector('#email, #contact-email')?.value || '',
      subject: form.querySelector('#subject, #contact-subject')?.value || '',
      message: form.querySelector('#message, #contact-message')?.value || '',
    });
    const submitted = readDraft();

    try {
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
      const result = await submitStoredForm('/api/contact', {
        confirmExternalNotification: true,
        ...submitted,
        website: form.elements.website?.value || '',
        ...getSubmissionContext({ source: 'github_pages_contact' }),
      });
      const current = readDraft();
      const changed = Object.keys(submitted).some(key => current[key] !== submitted[key]);
      if (!changed) form.reset();
      showToast(
        changed
          ? 'Original message saved. Your latest edits were not submitted.'
          : result.message || 'Message saved. Mangesh will get back to you soon.',
        'success'
      );
      if (typeof window.trackPortfolioEvent === 'function') {
        window.trackPortfolioEvent('lead_generated', {
          channel: 'contact_form',
          subject: submitted.subject ? submitted.subject.slice(0, 50) : 'general',
        });
      }
    } catch (error) {
      showToast(
        `${error.message || 'Message could not be saved.'} Email mraut712@gmail.com if this continues.`,
        'error'
      );
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalText;
      }
    }
  });
}

function initCryptoCopyButtons() {
  document.addEventListener('click', e => {
    const btn = e.target.closest('.crypto-badge-btn, .crypto-mini-btn, [data-copy-crypto]');
    if (!btn) return;

    const address = btn.dataset.copyCrypto || btn.getAttribute('data-address') || btn.title || '';
    if (address) {
      e.preventDefault();
      copyAddress(address);
    }
  });
}

function initEmailCopyButtons() {
  document.addEventListener('click', e => {
    const copyBtn = e.target.closest('[data-copy-email]');
    if (!copyBtn) return;

    const email = copyBtn.dataset.copyEmail;
    if (email) {
      e.preventDefault();
      copyAddress(email, 'Email address copied to clipboard!');
    }
  });
}

async function copyAddress(text, customMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(customMsg || `Copied ${text.slice(0, 10)}… to clipboard!`, 'success');
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
      showToast(customMsg || 'Copied to clipboard!', 'success');
    } catch {
      showToast('Copy failed. Please manually select the address.', 'error');
    }
    textarea.remove();
  }
}

if (typeof window !== 'undefined') {
  window.copyToClipboard = copyAddress;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initContactInteractions);
  } else {
    initContactInteractions();
  }
}
