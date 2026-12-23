import { isStaticMirrorHost } from '../utils/api-host.js';
import { sitePath } from '../utils/site-base.js';
import {
  SETTINGS_KEY,
  getOrCreateSessionId,
  readChatSettings,
  clearSessionMemory,
  exportChatMemory,
  saveConversation,
  loadConversation,
} from '../chatbot/session-memory.js';

/**
 * Privacy Dashboard & Personal Intelligence Controls
 *
 * Features:
 * - Data integration toggles (GitHub, Calendar, etc.)
 * - Privacy settings and consent management
 * - Memory/history controls
 * - Local history export and deletion
 * - Preference customization
 */

function getApiUrl(path) {
  const base =
    globalThis.APP_CONFIG?.apiBaseUrl ||
    (typeof globalThis.buildConfig !== 'undefined' && globalThis.buildConfig.apiBaseUrl) ||
    '';
  let apiBase = base;
  if (typeof window !== 'undefined' && isStaticMirrorHost(window.location.hostname)) {
    // Vercel blocked — use Cloudflare edge worker (same as CHAT_API_BASE)
    if (!apiBase || /mangeshraut\.pro|vercel\.app/i.test(apiBase)) {
      apiBase = 'https://assistme-chat.mangeshraut712.workers.dev';
    }
  }
  const apiBaseNormalized = apiBase ? apiBase.replace(/\/$/, '') : '';
  return apiBaseNormalized
    ? `${apiBaseNormalized}${path.startsWith('/') ? path : `/${path}`}`
    : path;
}

class PrivacyDashboard {
  constructor() {
    this.settings = this.loadSettings();
    this.isOpen = false;
    this.createDashboard();
  }

  loadSettings() {
    const defaults = {
      github_integration: true,
      calendar_integration: true,
      memory_enabled: true,
      memory_retention: '30days',
      response_length: 'balanced',
      technical_level: 'intermediate',
      communication_style: 'professional',
    };

    try {
      return { ...defaults, ...readChatSettings() };
    } catch {
      return defaults;
    }
  }

  saveSettings() {
    try {
      const previous = this.loadSettings();
      const bot = window.appleIntelligenceChatbot;
      const changed = this.settings.memory_enabled !== previous.memory_enabled;
      const retentionChanged = this.settings.memory_retention !== previous.memory_retention;
      if ((changed || retentionChanged) && bot?.isProcessing) {
        this.showToast('Wait for the reply to finish, then save again.');
        return false;
      }
      const saved = retentionChanged && !changed ? loadConversation() : [];
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
      localStorage.removeItem('assistme_privacy_settings');
      if (changed) {
        clearSessionMemory();
        bot?.clearChat();
      } else if (retentionChanged) {
        // Move the current transcript between durable and tab-only storage.
        clearSessionMemory();
        if (saved.length) saveConversation(saved);
        if (bot?.chatAPI) {
          bot.chatAPI.conversation = loadConversation();
          bot.chatAPI.sessionId = getOrCreateSessionId();
        }
      }
      this.syncWithBackend();
      return true;
    } catch {
      this.showToast('Could not save settings. Check browser storage.');
      return false;
    }
  }

  async syncWithBackend() {
    try {
      const response = await fetch(getApiUrl('/api/personalization/preferences'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferences: {
            github_integration: this.settings.github_integration,
            calendar_integration: this.settings.calendar_integration,
            response_length: this.settings.response_length,
            technical_level: this.settings.technical_level,
            communication_style: this.settings.communication_style,
          },
        }),
      });

      // Edge stub returns 200 with mode=client_local; localStorage remains source of truth.
      if (!response.ok) {
        console.info('Preferences kept on-device (edge personalization is client-local).');
      }
    } catch {
      // Offline / edge unavailable — local settings still apply on GitHub Pages.
    }
  }

  createDashboard() {
    let dashboard = document.getElementById('privacy-dashboard');
    if (!dashboard) {
      dashboard = document.createElement('div');
      dashboard.id = 'privacy-dashboard';
      dashboard.className = 'privacy-dashboard hidden';
      dashboard.setAttribute('role', 'dialog');
      dashboard.setAttribute('aria-modal', 'true');
      dashboard.setAttribute('aria-labelledby', 'privacy-dashboard-title');
      dashboard.innerHTML = `
        <div class="privacy-header">
          <button type="button" class="privacy-back-btn" id="privacy-back-btn" aria-label="Back to chat" title="Back to chat">
            <i class="fas fa-chevron-left" aria-hidden="true"></i>
            <span>Chat</span>
          </button>
          <div class="privacy-header-title-wrap">
            <h2 id="privacy-dashboard-title" class="privacy-title">Privacy & Settings</h2>
          </div>
          <button class="close-btn privacy-close-btn" aria-label="Close" title="Close">×</button>
        </div>

        <div class="privacy-content">
          <!-- Memory Settings -->
          <div class="privacy-section">
            <div class="privacy-section-header">
              <h3 class="section-title">Chat history</h3>
              <p class="section-desc">Manage messages saved in this browser.</p>
            </div>
            <div class="privacy-card">
              <div class="setting-item">
                <div class="setting-info">
                  <strong>Conversation Memory</strong>
                  <p>Changing this starts a new chat and clears saved messages. Turn it off to forget the chat on reload.</p>
                </div>
                <label class="toggle-switch" aria-label="Toggle Conversation Memory">
                  <input type="checkbox" id="memory-enabled" ${this.settings.memory_enabled ? 'checked' : ''}>
                  <span class="toggle-slider"></span>
                </label>
              </div>

              <div class="setting-item vertical-stack">
                <div class="setting-info">
                  <label for="memory-retention">
                    <strong>Memory Retention</strong>
                  </label>
                  <p>Expired messages are removed when history loads or saves.</p>
                </div>
                <select id="memory-retention" class="setting-select">
                  <option value="session" ${this.settings.memory_retention === 'session' ? 'selected' : ''}>This tab only</option>
                  <option value="7days" ${this.settings.memory_retention === '7days' ? 'selected' : ''}>7 days</option>
                  <option value="30days" ${this.settings.memory_retention === '30days' ? 'selected' : ''}>30 days</option>
                  <option value="forever" ${this.settings.memory_retention === 'forever' ? 'selected' : ''}>Until manually cleared</option>
                </select>
              </div>
            </div>
          </div>

          <!-- Data Integrations -->
          <div class="privacy-section">
            <div class="privacy-section-header">
              <h3 class="section-title">Quick links</h3>
              <p class="section-desc">Choose which shortcuts appear here.</p>
            </div>
            <div class="privacy-card">
              <div class="setting-item">
                <div class="setting-info">
                  <div class="setting-title-row">
                    <strong>GitHub</strong>
                  </div>
                  <p>Browse Mangesh’s public projects and contributions.</p>
                  <div class="privacy-action-links">
                    <a href="https://github.com/mangeshraut712" target="_blank" rel="noopener noreferrer" class="privacy-action-link">
                      View GitHub Profile ↗
                    </a>
                  </div>
                </div>
                <label class="toggle-switch" aria-label="Toggle GitHub">
                  <input type="checkbox" id="github-integration" ${this.settings.github_integration ? 'checked' : ''}>
                  <span class="toggle-slider"></span>
                </label>
              </div>

              <div class="setting-item">
                <div class="setting-info">
                  <div class="setting-title-row">
                    <strong>Scheduling</strong>
                  </div>
                  <p>Find a time to meet Mangesh.</p>
                  <div class="privacy-action-links">
                    <button type="button" class="privacy-action-btn" id="privacy-book-cal-btn">
                      📅 Book 1:1 on Calendly ↗
                    </button>
                    <button type="button" class="privacy-action-btn secondary" id="privacy-view-cal-btn">
                      Check Schedule in Contact
                    </button>
                  </div>
                </div>
                <label class="toggle-switch" aria-label="Show scheduling links">
                  <input type="checkbox" id="calendar-integration" ${this.settings.calendar_integration ? 'checked' : ''}>
                  <span class="toggle-slider"></span>
                </label>
              </div>
            </div>
          </div>

          <!-- AI Personalization -->
          <div class="privacy-section">
            <div class="privacy-section-header">
              <h3 class="section-title">Reply preferences</h3>
              <p class="section-desc">AssistMe includes your preferred style with AI questions when there’s room.</p>
            </div>
            <div class="privacy-card">
              <div class="setting-item vertical-stack">
                <div class="setting-info">
                  <label for="response-length">
                    <strong>Response Length</strong>
                  </label>
                  <p>How much detail to include.</p>
                </div>
                <select id="response-length" class="setting-select">
                  <option value="concise" ${this.settings.response_length === 'concise' ? 'selected' : ''}>Concise</option>
                  <option value="balanced" ${this.settings.response_length === 'balanced' ? 'selected' : ''}>Balanced</option>
                  <option value="detailed" ${this.settings.response_length === 'detailed' ? 'selected' : ''}>Detailed</option>
                </select>
              </div>

              <div class="setting-item vertical-stack">
                <div class="setting-info">
                  <label for="technical-level">
                    <strong>Technical Level</strong>
                  </label>
                  <p>Choose how technical explanations should be.</p>
                </div>
                <select id="technical-level" class="setting-select">
                  <option value="beginner" ${this.settings.technical_level === 'beginner' ? 'selected' : ''}>Overview</option>
                  <option value="intermediate" ${this.settings.technical_level === 'intermediate' ? 'selected' : ''}>Intermediate</option>
                  <option value="expert" ${this.settings.technical_level === 'expert' ? 'selected' : ''}>Expert</option>
                </select>
              </div>

              <div class="setting-item vertical-stack">
                <div class="setting-info">
                  <label for="communication-style">
                    <strong>Communication Style</strong>
                  </label>
                  <p>Tone of voice when answering inquiries.</p>
                </div>
                <select id="communication-style" class="setting-select">
                  <option value="casual" ${this.settings.communication_style === 'casual' ? 'selected' : ''}>Casual</option>
                  <option value="professional" ${this.settings.communication_style === 'professional' ? 'selected' : ''}>Professional</option>
                  <option value="formal" ${this.settings.communication_style === 'formal' ? 'selected' : ''}>Formal</option>
                </select>
              </div>
            </div>
          </div>

          <!-- Data Management -->
          <div class="privacy-section">
            <div class="privacy-section-header">
              <h3 class="section-title">Your data</h3>
              <p class="section-desc">You can export or delete saved chats and settings here. Deleting local data won’t recall messages sent to an AI service.</p>
            </div>
            <div class="privacy-card">
              <div class="setting-item buttons-row">
                <div class="data-actions">
                  <button type="button" class="data-btn" id="export-data-btn">
                    <span class="icon">⬇️</span>
                    <span>Export data</span>
                  </button>
                  <button type="button" class="data-btn danger" id="delete-data-btn">
                    <span class="icon">🗑️</span>
                    <span>Delete saved data</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="privacy-footer">
          <button type="button" class="btn-secondary" id="cancel-btn">Cancel</button>
          <button type="button" class="btn-primary" id="save-btn">Save Changes</button>
        </div>
      `;
    }

    const widget = document.getElementById('chatbot-widget');
    if (widget && dashboard.parentElement !== widget) {
      widget.appendChild(dashboard);
    } else if (!dashboard.parentElement) {
      if (document.body) {
        document.body.appendChild(dashboard);
      }
    }

    this.attachEventListeners(dashboard);
    return dashboard;
  }

  ensureMounted() {
    let dashboard = document.getElementById('privacy-dashboard');
    if (!dashboard) {
      dashboard = this.createDashboard();
    }
    const widget = document.getElementById('chatbot-widget');
    if (widget && dashboard.parentElement !== widget) {
      widget.appendChild(dashboard);
    }
    return dashboard;
  }

  attachEventListeners(dashboard = document.getElementById('privacy-dashboard')) {
    if (!dashboard) return;
    if (dashboard.dataset.bound === 'true') return;
    dashboard.dataset.bound = 'true';

    // Open/Close
    dashboard.querySelector('.close-btn')?.addEventListener('click', () => this.close());
    dashboard.querySelector('#privacy-back-btn')?.addEventListener('click', () => this.close());
    dashboard.querySelector('#cancel-btn')?.addEventListener('click', () => this.close());

    // Escape key
    dashboard.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.isOpen) {
        e.stopPropagation();
        this.close();
      }
    });

    // Calendar direct action buttons
    dashboard.querySelector('#privacy-book-cal-btn')?.addEventListener('click', () => {
      this.close();
      window.open('https://calendly.com/mbr63/30min', '_blank', 'noopener,noreferrer');
    });

    dashboard.querySelector('#privacy-view-cal-btn')?.addEventListener('click', () => {
      this.close();
      window.appleIntelligenceChatbot?.closeWidget();
      const contactSection =
        document.getElementById('calendar-widget') || document.getElementById('contact');
      if (contactSection) {
        contactSection.scrollIntoView({ behavior: 'smooth' });
      } else {
        window.location.href = sitePath('/#contact');
      }
    });

    // Save button
    dashboard.querySelector('#save-btn')?.addEventListener('click', () => {
      this.updateSettingsFromUI();
      if (!this.saveSettings()) return;
      this.close();
      this.showToast('Privacy settings saved');
    });

    // Data export
    dashboard.querySelector('#export-data-btn')?.addEventListener('click', () => {
      this.exportUserData();
    });

    // Data deletion
    dashboard.querySelector('#delete-data-btn')?.addEventListener('click', () => {
      this.confirmDeleteData();
    });

    const memory = dashboard.querySelector('#memory-enabled');
    memory.addEventListener('change', () => {
      dashboard.querySelector('#memory-retention').disabled = !memory.checked;
    });
  }

  updateSettingsFromUI() {
    const dashboard = document.getElementById('privacy-dashboard');
    if (!dashboard) return;

    const githubEl = dashboard.querySelector('#github-integration');
    const calEl = dashboard.querySelector('#calendar-integration');
    const memEl = dashboard.querySelector('#memory-enabled');
    const retEl = dashboard.querySelector('#memory-retention');
    const lenEl = dashboard.querySelector('#response-length');
    const techEl = dashboard.querySelector('#technical-level');
    const styleEl = dashboard.querySelector('#communication-style');

    if (githubEl) this.settings.github_integration = githubEl.checked;
    if (calEl) this.settings.calendar_integration = calEl.checked;
    if (memEl) this.settings.memory_enabled = memEl.checked;
    if (retEl) this.settings.memory_retention = retEl.value;
    if (lenEl) this.settings.response_length = lenEl.value;
    if (techEl) this.settings.technical_level = techEl.value;
    if (styleEl) this.settings.communication_style = styleEl.value;
  }

  async exportUserData() {
    try {
      let backendData = {};
      try {
        const response = await fetch(getApiUrl('/api/personalization/export'));
        if (response.ok) {
          backendData = await response.json();
        }
      } catch {
        // Backend offline — export client data
      }

      const clientData = {
        exportedAt: new Date().toISOString(),
        ...backendData,
        settings: this.loadSettings(),
        ...exportChatMemory(),
      };

      const blob = new Blob([JSON.stringify(clientData, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.download = `assistme-privacy-data-${new Date().toISOString().split('T')[0]}.json`;
      link.click();

      URL.revokeObjectURL(url);
      this.showToast('✅ Data exported successfully!');
    } catch (error) {
      this.showToast('❌ Export failed. Please try again.');
      console.error('Export error:', error);
    }
  }

  confirmDeleteData() {
    const confirmed = confirm(
      '⚠️ WARNING: This will permanently delete your stored preferences, session history, and cached context from this device.\n\nContinue?'
    );

    if (confirmed) {
      this.deleteAllData();
    }
  }

  async deleteAllData() {
    try {
      localStorage.removeItem('assistme_privacy_settings:v1');
      localStorage.removeItem('assistme_privacy_settings');
      localStorage.removeItem('assistme_session_id');
      clearSessionMemory();

      try {
        await fetch(getApiUrl('/api/personalization/delete'), { method: 'DELETE' });
      } catch {
        // Offline
      }

      this.showToast('✅ All on-device data deleted. Refreshing page...');
      setTimeout(() => window.location.reload(), 1500);
    } catch (error) {
      this.showToast('❌ Deletion failed. Please try again.');
      console.error('Delete error:', error);
    }
  }

  open() {
    // 1. If chatbot widget is closed, open it first
    const widget = document.getElementById('chatbot-widget');
    if (widget && (widget.classList.contains('hidden') || !widget.classList.contains('visible'))) {
      if (
        window.appleIntelligenceChatbot &&
        typeof window.appleIntelligenceChatbot.openWidget === 'function'
      ) {
        window.appleIntelligenceChatbot.openWidget();
      } else {
        const toggle = document.getElementById('chatbot-toggle');
        toggle?.click();
      }
    }

    // 2. Ensure dashboard is mounted inside chatbot-widget
    const dashboard = this.ensureMounted();
    if (!dashboard) return;

    // Reload on each open so Cancel and Escape discard unsaved changes.
    this.settings = this.loadSettings();
    for (const control of dashboard.querySelectorAll('input, select')) {
      const value = this.settings[control.id.replace(/-/g, '_')];
      if (control.type === 'checkbox') control.checked = value;
      else control.value = value;
    }
    dashboard.querySelector('#memory-retention').disabled = !this.settings.memory_enabled;

    // 3. Make dashboard visible inside chatbot
    dashboard.classList.remove('hidden');
    dashboard.classList.add('visible');
    this.isOpen = true;

    // 4. Reset scroll position to top
    const content = dashboard.querySelector('.privacy-content');
    if (content) content.scrollTop = 0;

    // 5. Focus back button or close button for accessibility
    setTimeout(() => {
      (
        dashboard.querySelector('#privacy-back-btn') || dashboard.querySelector('.close-btn')
      )?.focus();
    }, 50);
  }

  close() {
    const dashboard = document.getElementById('privacy-dashboard');
    if (!dashboard) return;
    dashboard.classList.remove('visible');
    dashboard.classList.add('hidden');
    this.isOpen = false;

    // Return focus to chat input
    const input = document.getElementById('chatbot-input');
    if (input) input.focus({ preventScroll: true });
  }

  showToast(message) {
    const host =
      (this.isOpen && document.getElementById('privacy-dashboard')) ||
      document.getElementById('chatbot-widget') ||
      document.body;
    const toast = document.createElement('div');
    toast.className = 'privacy-toast';
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    host.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 250);
    }, 2800);
  }

  getSettings() {
    return { ...this.settings };
  }
}

// Export singleton instance
export const privacyDashboard = new PrivacyDashboard();
