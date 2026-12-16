import { downloadChat, mountChatFind, previousPrompts, recordTurn } from '../chatbot/transcript.js';
import { mountComposer } from '../chatbot/composer.js';
import { answerLocalUtility } from '../chatbot/local-tools.js';
/**
 * Apple Intelligence Chatbot — 2026 Premium Edition
 * Enhanced with streaming responses, Markdown support, voice input,
 * contextual follow-up chips, agentic action detection, thinking animation,
 * auto-retry on empty responses, and condensed metadata.
 *
 * Improvements (27 Feb 2026):
 *   - Thinking + Generating + Streaming 3-stage animation
 *   - Agentic action detection with visual notification chips
 *   - Auto-retry on empty responses (1 silent retry before showing error)
 *   - Condensed metadata: model + runtime in one row, expandable details
 *   - Enhanced welcome with capability badges (AI/ML, RAG, Portfolio, Agents)
 *   - Quick-action row for immediate commands (Resume, GitHub, Navigate)
 *   - Improved follow-up chip sets with AI/ML domain-specific suggestions
 */

import { privacyDashboard } from './privacy-dashboard.js';
import { intelligentAssistant as chatAssistant } from '../core/chat.js';
import { limits } from '../core/config.js';
import { markdownService } from '../services/MarkdownService.js';
import { ChatScrollEngine } from '../chatbot/scroll-engine.js';
import {
  CLIENT_DAILY_CHAT_LIMIT,
  MAX_CHAT_INPUT_LENGTH as SHARED_MAX_CHAT_INPUT,
} from '../chatbot/constants.js';
import { getRemainingFreeMessages, consumeFreeMessage } from '../chatbot/rate-limit.js';
import {
  clearSessionMemory,
  loadConversation,
  saveConversation,
} from '../chatbot/session-memory.js';
import {
  WELCOME_ACTION_CHIPS,
  thinkingStageLabel,
  transcriptTurnGap,
  usableTranscriptTurns,
  welcomeCopy,
} from '../chatbot/experience.js';
import { realtimeVoiceService } from '../services/RealtimeVoiceService.js';
import { voiceModeService } from '../services/VoiceModeService.js';
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.js';
import { decodeImageBitmap } from '../utils/image-bitmap.js';
import { getSubmissionContext, submitStoredForm } from '../services/form-submission.js';
import appleSounds from './apple-sounds.js';

const CONTACT_QUESTIONS = [
  'What is this about: a role, a project, a collaboration, an event, or something else?',
  'What would you like Mangesh to know? Include the goal and a useful next step.',
  'Is there a timeline or context to consider? Type “skip” if there is none.',
  'What name should I use?',
  'What email address should he reply to?',
];
const CONTACT_FIELDS = ['topic', 'brief', 'timeline', 'name', 'email'];

const MAX_CHAT_INPUT_LENGTH = SHARED_MAX_CHAT_INPUT;
const CLIENT_CHAT_MESSAGE_LIMIT = limits.dailyChatMessages || CLIENT_DAILY_CHAT_LIMIT;
const TRUSTED_ICON_CLASS = /^fa-[a-z0-9-]+$/i;

function imageDisplayName(image, index = 0) {
  if (image && typeof image === 'object' && typeof image.name === 'string' && image.name.trim()) {
    return image.name.trim();
  }
  return `image-${index + 1}.png`;
}

function imageSrc(image) {
  if (typeof image === 'string') return image;
  if (image && typeof image.src === 'string') return image.src;
  return '';
}

function stripUnsafeControlCharacters(value) {
  return Array.from(value)
    .filter(char => {
      const code = char.charCodeAt(0);
      return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127);
    })
    .join('');
}

// ── Context-aware follow-up chip sets ──────────────────────
const FOLLOWUP_CHIPS = {
  skills: ['Top frameworks?', 'Cloud & DevOps?', 'AI/ML expertise?'],
  experience: ['Current role?', 'Key achievements?', 'Industry domains?'],
  projects: ['Show all projects', 'Most impactful?', 'Tech stack used?'],
  education: ['GPA & Honors?', 'Specialisations?', 'Research work?'],
  contact: ['Email address?', 'LinkedIn?', 'Download resume'],
  publications: ['Published papers?', 'Research areas?', 'Conference talks?'],
  certifications: ['AWS certified?', 'Java certifications?', 'ML certs?'],
  aiml: ['ML models used?', 'Data pipeline?', 'NLP experience?'],
  agents: ['What can you do?', 'Schedule meeting', 'Download resume'],
  changelog: ['Latest releases?', 'Recent updates?', 'Git commit history?'],
  systems: ['Architecture diagrams?', 'Lighthouse score?', 'Quality gates?'],
  travel: ['Cities visited?', 'USA state count?', 'Travel atlas?'],
  uses: ['Hardware setup?', 'Dev stack?', 'AI tools used?'],
  monitor: ['API latency?', 'Health status?', 'System telemetry?'],
  code: ['FastAPI backend?', 'Vitest suite?', 'WebMCP tools?'],
  default: ['About Mangesh', 'Top projects', 'AI/ML skills'],
};

function inferFollowupContext(assistantText) {
  const t = (assistantText || '').toLowerCase();
  if (/\b(changelog|release notes|releases|shipped|version)\b/.test(t)) return 'changelog';
  if (/\b(system|systems|architecture|quality gate|lighthouse|benchmark)\b/.test(t))
    return 'systems';
  if (/\b(travel|atlas|city|cities|visited|stops)\b/.test(t)) return 'travel';
  if (/\b(uses|hardware|macbook|setup)\b/.test(t)) return 'uses';
  if (/\b(monitor|latency|uptime|telemetry|health check)\b/.test(t)) return 'monitor';
  if (/\b(fastapi|pytest|vitest|playwright|backend code|api route)\b/.test(t)) return 'code';
  if (
    /\b(tensorflow|pytorch|scikit|ml model|neural|nlp|deep learning|ai|machine learning)\b/.test(t)
  )
    return 'aiml';
  if (/\b(skills?|stack|languages?|frameworks?|proficient|expertise)\b/.test(t)) return 'skills';
  if (/\b(experience|role|company|achievement|position|engineer)\b/.test(t)) return 'experience';
  if (/\b(projects?|repo|github|built|developed)\b/.test(t)) return 'projects';
  if (/\b(degree|university|gpa|education|drexel|pune)\b/.test(t)) return 'education';
  if (/\b(contact|email|linkedin|phone|reach)\b/.test(t)) return 'contact';
  if (/\b(paper|publication|ieee|research)\b/.test(t)) return 'publications';
  if (/\b(certif|aws cloud|oracle|tensorflow dev)\b/.test(t)) return 'certifications';
  if (/\b(navigate|resume|download|schedule|action)\b/.test(t)) return 'agents';
  return 'default';
}

function normalizeFollowupPrompt(label) {
  if (!label || typeof label !== 'string') return '';
  return label.replace(/^[^A-Za-z0-9]+/, '').trim();
}

// ── Apple Intelligence Writing Tools (WWDC26 / shadcn sheet) ──────────────────
const WRITING_TOOLS = [
  {
    id: 'proofread',
    icon: 'fa-spell-check',
    label: 'Proofread',
    hint: 'Fix spelling & grammar',
    instruction:
      'Proofread the following message. Fix spelling, grammar, and punctuation only. Reply with ONLY the corrected text, nothing else:',
  },
  {
    id: 'rewrite',
    icon: 'fa-wand-magic-sparkles',
    label: 'Rewrite',
    hint: 'Clearer, natural wording',
    instruction:
      'Rewrite the following message so it sounds natural, clear, and conversational — like Wispr Flow cleanup. Keep the meaning. Reply with ONLY the rewritten text, nothing else:',
  },
  {
    id: 'friendly',
    icon: 'fa-face-smile',
    label: 'Friendly',
    hint: 'Warm tone',
    instruction:
      'Rewrite the following message in a warm, friendly tone. Keep it short. Reply with ONLY the rewritten text, nothing else:',
  },
  {
    id: 'professional',
    icon: 'fa-briefcase',
    label: 'Professional',
    hint: 'Clear & polished',
    instruction:
      'Rewrite the following message in a clear, professional tone. Reply with ONLY the rewritten text, nothing else:',
  },
  {
    id: 'concise',
    icon: 'fa-compress',
    label: 'Concise',
    hint: 'Shorter version',
    instruction:
      'Rewrite the following message to be as concise as possible while keeping the meaning. Reply with ONLY the rewritten text, nothing else:',
  },
  {
    id: 'expand',
    icon: 'fa-expand',
    label: 'Expand',
    hint: 'Add useful detail',
    instruction:
      'Expand the following message with one or two helpful details while staying concise. Reply with ONLY the expanded text, nothing else:',
  },
];

const DICTATION_WAVEFORM_BARS = 18;

// On-screen awareness: section id → contextual prompt (Siri AI, WWDC26)
const SECTION_CONTEXT_PROMPTS = {
  home: ['Home', 'Give me a quick overview of this portfolio'],
  about: ['About Me', 'Give me a quick intro to Mangesh'],
  skills: ['Skills', "What are Mangesh's strongest skills?"],
  experience: ['Experience', "Walk me through Mangesh's work experience"],
  engineering: ['Engineering Showcase', 'What systems architecture patterns does Mangesh use?'],
  projects: ['Projects', "What are Mangesh's most impressive projects?"],
  education: ['Education', "Tell me about Mangesh's education"],
  publications: ['Publications', 'What research has Mangesh published?'],
  awards: ['Awards & Honors', 'What awards and distinctions has Mangesh received?'],
  recommendations: ['Recommendations', 'What do colleagues and managers say about Mangesh?'],
  certifications: ['Certifications', 'Which certifications does Mangesh hold?'],
  blog: ['Blog', 'What does Mangesh write about in his 24 technical articles?'],
  faq: ['FAQ', 'What are answers to common questions about hiring and availability?'],
  contact: ['Contact', 'How do I get in touch with Mangesh?'],
  'debug-runner-section': [
    'Debug Runner Game',
    'Tell me about the Debug Runner mini-game and how to play',
  ],
  game: ['Debug Runner Game', 'Tell me about the Debug Runner mini-game and how to play'],
};

// Chip metadata keyed by agenticActions action names (post-execution)
const AGENTIC_CHIP_BY_ACTION = {
  navigate: { icon: '🧭', label: 'Navigate' },
  download_resume: { icon: '📥', label: 'Download resume' },
  schedule_meeting: { icon: '📅', label: 'Schedule Meeting' },
  copy_contact: { icon: '📋', label: 'Copy Contact' },
  open_social: { icon: '🔗', label: 'Open Link' },
  toggle_theme: { icon: '🎨', label: 'Toggle Theme' },
  search: { icon: '🔍', label: 'Search' },
  play_game: { icon: '🎮', label: 'Play Game' },
  open_privacy: { icon: '🛡️', label: 'Privacy Dashboard' },
  open_blog_article: { icon: '📖', label: 'Read Article' },
  now_playing: { icon: '🎵', label: 'Now Playing' },
  travel_stats: { icon: '✈️', label: 'Travel atlas' },
  system_status: { icon: '🟢', label: 'System Status' },
  support_my_work: { icon: '💖', label: 'Support Work' },
  add_calendar_reminder: { icon: '⏰', label: 'Add Reminder' },
  get_calendar_events: { icon: '📅', label: 'Calendar Events' },
  filter_calendar_view: { icon: '🔍', label: 'Filter Calendar' },
  update_health_metric: { icon: '❤️', label: 'Health Metric' },
  filter_projects: { icon: '💼', label: 'Filter Projects' },
};

// ── Agentic action patterns (UI chip only — real execution is agentic-actions.js)
const AGENTIC_PATTERNS = [
  {
    pattern: /\b(download|get)\s+(my\s+)?(resume|cv)\b/i,
    action: 'download_resume',
    icon: '📥',
    label: 'Download resume',
  },
  {
    pattern:
      /\b(navigate|go|scroll|take\s+me|show|open)\s+(to\s+|me\s+)?(the\s+)?(home|projects?|skills?|about|contact|experience|education|blog|game|runner|dino|engineering|systems|travel|monitor|uses|changelog)\b/i,
    action: 'navigate',
    icon: '🧭',
    label: 'Navigate',
  },
  {
    pattern:
      /\b(?:play|start|launch|open)\s+(?:the\s+)?(?:dino|runner|debug\s*runner|mini\s*game|game)\b/i,
    action: 'play_game',
    icon: '🎮',
    label: 'Play Game',
  },
  {
    pattern:
      /\b(?:open|show|manage)\s+(?:the\s+)?(?:privacy|personalization|settings)\s*(?:dashboard|modal)?\b/i,
    action: 'open_privacy',
    icon: '🛡️',
    label: 'Privacy Dashboard',
  },
  {
    pattern:
      /\b(?:read|open|view)\s+(?:the\s+)?(?:article|blog\s+post|post)\s+(?:about|on|titled)?\b/i,
    action: 'open_blog_article',
    icon: '📖',
    label: 'Read Article',
  },
  {
    pattern: /\b(schedule|book|set\s*up)\s+(a\s+)?(meeting|call|chat|appointment)\b/i,
    action: 'schedule_meeting',
    icon: '📅',
    label: 'Schedule Meeting',
  },
  {
    pattern: /\b(copy|share)\s+(email|contact|phone)\b/i,
    action: 'copy_contact',
    icon: '📋',
    label: 'Copy Contact',
  },
  {
    pattern: /\b(open|visit)\s+(github|linkedin)\b/i,
    action: 'open_social',
    icon: '🔗',
    label: 'Open Link',
  },
  {
    pattern: /\b(search|find)\s+(this\s+)?(site|portfolio)\b/i,
    action: 'search',
    icon: '🔍',
    label: 'Search',
  },
  {
    pattern: /\b(toggle|switch)\s+(to\s+)?(dark|light)\s*mode\b|\b(dark|light)\s*mode\b/i,
    action: 'toggle_theme',
    icon: '🎨',
    label: 'Toggle Theme',
  },
  {
    pattern: /\b(?:now\s*playing|currently\s*playing|music\s*card|spotify\s*track)\b/i,
    action: 'now_playing',
    icon: '🎵',
    label: 'Now Playing',
  },
];

class AppleIntelligenceChatbot {
  constructor() {
    this.elements = this.initializeElements();
    this.isOpen = false;
    this.isProcessing = false;
    this.chatAPI = null;
    this.recognition = null;
    this.isListening = false;
    this.dictationBase = '';
    this.autoSendOnFinal = false; // Wispr-style: review, then Send / Polish
    this.dictationSendTimer = null;
    this.dictationHoldActive = false;
    this.dictationPointerId = null;
    this.dictationMode = 'idle'; // idle | listening | review
    this._dictationAudio = null;
    this._dictationRaf = 0;
    this._dictationSilenceTimer = null;
    this._dictationLastSpeechAt = 0;
    this.lastUserMessage = '';
    this.messageCount = 0;
    this.retryCount = 0;
    this.textareaWidth = 0;
    this.scrollEngine = null;
    this.realtimeVoice = realtimeVoiceService;
    this.realtimeAvailable = false;
    this.realtimeTranscriptEls = { user: null, assistant: null };
    this.voiceMode = voiceModeService;
    this.voiceModeAvailable = false;
    this.composerStates = {
      connection: 'local',
      agent: 'idle',
      realtime: 'off',
    };
    this._clearHold = null;
    this._clearUndo = null;

    // Local rate-limit visibility mirrors the backend throttle before requests are sent.
    this.maxSessionMessages = CLIENT_CHAT_MESSAGE_LIMIT;
    this.lastFocusedElement = null;
    this.pendingAttachments = [];
    this.contactIntake = null;

    if (!this.elements.widget || !this.elements.toggle) {
      console.error('Chatbot elements not found');
      return;
    }

    this.scrollEngine = new ChatScrollEngine(this.elements.messages, {
      widgetEl: this.elements.widget,
      announce: message => this.announceScroll(message),
    });
    this.scrollEngine.bind();
    this.chatFind = mountChatFind(this.elements, this.scrollEngine);
    this.syncComposerHeight();
    this._viewportBound = false;
    this._onVisualViewport = null;
    this._mobileScrollLocked = false;
    this.lastContextSectionId = null;
    this._viewingBound = false;
    this._viewingRaf = 0;
    this._onViewingScroll = null;
    this._onViewingHash = null;
    this._onSectionChange = null;

    // Wait for chat API to be available
    this.waitForChatAPI();
    this.initVoiceRecognition();
    this.initRealtimeVoice();
    this.initVoiceMode();
    this.updateComposer = mountComposer(this.elements, {
      stop: () => this.stopGeneration(),
      edit: () => this.takeFollowup(true),
      remove: () => this.takeFollowup(false),
      resize: () => this.autoResizeTextarea(this.elements.input),
    });
    this.bindEvents();
    this.ensureStatusIndicator();
    void this.hydrateTranscript();
    this.preloadSpeechVoices();
    void markdownService.ensureRichReady();

    this.setComposerChip('agent', 'idle');
    this.setComposerChip('realtime', 'off');
    this.updateRateLimitBadge();
    this.setComposerBusy(false);
    this.syncSendButtonState();
  }

  ensureStatusIndicator() {
    const identity =
      this.elements.widget?.querySelector('.chatbot-header-identity') ||
      this.elements.widget?.querySelector('.chatbot-header-main');
    const titleRow = this.elements.widget?.querySelector('.chatbot-title-row');
    if (!identity || !titleRow) return;
    if (identity.querySelector('.chatbot-status')) return;

    const status = document.createElement('div');
    status.className = 'chatbot-status';
    status.innerHTML =
      '<span class="chatbot-status-dot status-local" aria-hidden="true"></span>' +
      '<span class="chatbot-status-text">Local Mode</span>';
    titleRow.insertAdjacentElement('afterend', status);
  }

  isMobileViewport() {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches;
  }

  syncComposerHeight() {
    const widget = this.elements.widget;
    if (!widget) return;
    const footer =
      widget.querySelector('.chatbot-footer') ||
      widget.querySelector('.chatbot-input-area') ||
      this.elements.inputWrapper?.parentElement;
    const height = Math.max(72, Math.round(footer?.getBoundingClientRect?.().height || 92));
    widget.style.setProperty('--chatbot-composer-height', `${height}px`);
  }

  bindVisualViewportInsets() {
    if (this._viewportBound || typeof window === 'undefined' || !window.visualViewport) return;
    this._viewportBound = true;
    this._onVisualViewport = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      // Keyboard / browser chrome that shrinks the visual viewport.
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      document.documentElement.style.setProperty('--chat-keyboard-inset', `${inset}px`);
      if (this.isOpen && this.scrollEngine?.isFollowing?.()) {
        this.scrollEngine.jumpToLatest({ announce: false });
      }
    };
    window.visualViewport.addEventListener('resize', this._onVisualViewport, { passive: true });
    window.visualViewport.addEventListener('scroll', this._onVisualViewport, { passive: true });
    this._onVisualViewport();
  }

  unbindVisualViewportInsets() {
    if (!this._viewportBound) return;
    if (window.visualViewport && this._onVisualViewport) {
      window.visualViewport.removeEventListener('resize', this._onVisualViewport);
      window.visualViewport.removeEventListener('scroll', this._onVisualViewport);
    }
    document.documentElement.style.removeProperty('--chat-keyboard-inset');
    this._viewportBound = false;
    this._onVisualViewport = null;
  }

  bindViewingContextTracking() {
    if (this._viewingBound || typeof window === 'undefined') return;
    this._viewingBound = true;
    this._onViewingScroll = () => {
      if (!this.isOpen) return;
      if (this._viewingRaf) return;
      this._viewingRaf = requestAnimationFrame(() => {
        this._viewingRaf = 0;
        this.showContextAwareness({ force: true });
      });
    };
    this._onViewingHash = () => {
      if (this.isOpen) this.showContextAwareness({ force: true });
    };
    this._onSectionChange = event => {
      if (!this.isOpen) return;
      const sectionId = event?.detail?.sectionId;
      if (sectionId && SECTION_CONTEXT_PROMPTS[sectionId]) {
        const [label, prompt] = SECTION_CONTEXT_PROMPTS[sectionId];
        this.updateViewingBar({ sectionId, label, prompt });
        this.lastContextSectionId = sectionId;
        return;
      }
      this.showContextAwareness({ force: true });
    };
    window.addEventListener('scroll', this._onViewingScroll, { passive: true });
    window.addEventListener('hashchange', this._onViewingHash);
    window.addEventListener('portfolio:sectionchange', this._onSectionChange);
  }

  unbindViewingContextTracking() {
    if (!this._viewingBound) return;
    if (this._viewingRaf) {
      cancelAnimationFrame(this._viewingRaf);
      this._viewingRaf = 0;
    }
    if (this._onViewingScroll) {
      window.removeEventListener('scroll', this._onViewingScroll);
    }
    if (this._onViewingHash) {
      window.removeEventListener('hashchange', this._onViewingHash);
    }
    if (this._onSectionChange) {
      window.removeEventListener('portfolio:sectionchange', this._onSectionChange);
    }
    this._viewingBound = false;
    this._onViewingScroll = null;
    this._onViewingHash = null;
    this._onSectionChange = null;
  }

  setComposerBusy(busy) {
    this.elements.input?.setAttribute('aria-busy', String(busy));
    this.syncSendButtonState();
  }

  composerHasDraft() {
    return Boolean(
      this.normalizeInput(this.elements.input?.value) || this.pendingAttachments?.length
    );
  }

  syncSendButtonState() {
    this.updateComposer?.({
      busy: this.isProcessing,
      canQueue: this.acceptsFollowup,
      pending: this.queuedTurn,
      hasDraft: this.composerHasDraft(),
      readingFiles: this.readingFiles,
      cancellable: Boolean(this.activeAskController && !this.activeAskController.signal.aborted),
    });
  }

  setDraft(text, attachments = []) {
    this.promptCursor = null;
    this.elements.input.value = text;
    this.pendingAttachments = attachments;
    this.renderAttachPreview();
    this.autoResizeTextarea(this.elements.input);
    this.syncSendButtonState();
    this.syncComposerHeight();
  }

  takeFollowup(edit) {
    if (!this.queuedTurn || (edit && this.composerHasDraft())) return;
    const turn = this.queuedTurn;
    this.queuedTurn = null;
    if (edit) this.setDraft(turn.text, turn.attachments);
    this.syncSendButtonState();
    this.syncComposerHeight();
    this.elements.input.focus({ preventScroll: true });
  }

  pauseFollowup() {
    if (this.queuedTurn) this.queuedTurn.auto = false;
    this.acceptsFollowup = false;
    this.syncSendButtonState();
  }

  finishFollowup(completed) {
    const next = this.queuedTurn;
    if (
      !completed ||
      !this.isOpen ||
      this.contactIntake ||
      privacyDashboard.isOpen ||
      !next?.auto ||
      (this.getRemainingQueries() <= 0 &&
        (next.attachments.length || !answerLocalUtility(next.text)))
    ) {
      this.pauseFollowup();
      return;
    }
    this.queuedTurn = null;
    this.syncSendButtonState();
    this.syncComposerHeight();
    void this.handleSendMessage(next);
  }

  stopGeneration() {
    if (!this.activeAskController) return;
    try {
      this.activeAskController.abort();
      this.pauseFollowup();
      this.elements.input?.focus({ preventScroll: true });
    } catch {
      // ignore
    }
    this.hideTypingIndicator?.();
    this.setAgentComposerStatus('idle');
    if (this.elements.rateStatus) {
      this.elements.rateStatus.textContent = 'Stopped.';
    }
  }

  getTodayKey() {
    return new Date().toISOString().slice(0, 10);
  }

  getRemainingQueries() {
    return getRemainingFreeMessages(this.maxSessionMessages);
  }

  updateRateLimitBadge() {
    const status = this.elements.rateStatus;
    if (!status) return;
    const remaining = this.getRemainingQueries();
    // Keep the composer quiet unless quota is low or exhausted.
    if (remaining <= 0) {
      status.textContent = 'AI allowance reached · local tools still available';
    } else if (remaining <= 3) {
      status.textContent = `${remaining} free AI messages left today`;
    } else {
      status.textContent = '';
    }
  }

  decrementRemainingQueries() {
    const state = consumeFreeMessage(this.maxSessionMessages);
    this.updateRateLimitBadge();
    return state.remaining;
  }

  async waitForChatAPI() {
    if (!chatAssistant || typeof chatAssistant.ask !== 'function') {
      console.warn('⚠️ Chat API not available, using fallback');
      this.updateStatusIndicator('local');
      return;
    }

    this.chatAPI = chatAssistant;
    this.lastHealthCheck = Date.now();

    if (typeof this.chatAPI.isReady === 'function' && !this.chatAPI.isReady()) {
      try {
        await this.chatAPI.initialize();
      } catch (error) {
        console.warn('Chat API initialization failed, continuing in fallback mode:', error);
      }
    }

    const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    if (!online) {
      this.updateStatusIndicator('offline');
      return;
    }

    // Probe chat health so "Connected" means OpenRouter is actually configured/online.
    // Treat Vercel DEPLOYMENT_DISABLED (402) / network failures as Local Mode so
    // GitHub Pages still answers from the client portfolio knowledge base.
    let status;
    try {
      // chat.js exports buildApiUrl; resolve API base the same way as ask()
      const { buildApiUrl } = await import('../core/chat.js');
      const healthUrl = buildApiUrl('/api/chat/health');
      const res = await fetch(healthUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      });
      const bodyText = await res.text();
      if (res.status === 402 || /DEPLOYMENT_DISABLED|Payment required/i.test(bodyText)) {
        status = 'local';
        if (this.chatAPI?.markServerUnavailable) {
          this.chatAPI.markServerUnavailable();
        } else if (this.chatAPI) {
          this.chatAPI.canUseServerAI = false;
        }
      } else if (res.ok) {
        let data = {};
        try {
          data = JSON.parse(bodyText);
        } catch {
          data = {};
        }
        const provider = data?.provider_status || '';
        if (provider === 'online' || provider === 'configured') {
          status = 'online';
          if (this.chatAPI) this.chatAPI.canUseServerAI = true;
        } else if (provider === 'local_only' || data?.local_only) {
          status = 'local';
          if (this.chatAPI) this.chatAPI.canUseServerAI = true;
        } else {
          status = 'local';
          if (this.chatAPI) this.chatAPI.canUseServerAI = true;
        }
      } else {
        status = 'local';
        if (this.chatAPI) this.chatAPI.canUseServerAI = false;
      }
    } catch {
      status = 'local';
      if (this.chatAPI) this.chatAPI.canUseServerAI = false;
    }

    this.updateStatusIndicator(status);
  }

  updateStatusIndicator(status) {
    const statusEl = this.elements.widget?.querySelector('.chatbot-status-dot');
    const statusText = this.elements.widget?.querySelector('.chatbot-status-text');
    if (statusEl) {
      statusEl.className = `chatbot-status-dot status-${status}`;
    }
    if (statusText) {
      const labels = {
        online: 'Connected',
        local: 'Local Mode',
        offline: 'Offline',
      };
      // Never leave a misleading "Ready" while Vercel/API is down
      statusText.textContent = labels[status] || labels.local;
      statusText.title =
        status === 'online'
          ? 'Connected to the live AI service; each answer shows its actual model'
          : status === 'local'
            ? 'On-device tools and portfolio knowledge are available'
            : 'No network — calculations, clocks, conversions, and portfolio answers available';
    }
  }

  setComposerChip(chip, state) {
    if (!this.composerStates) {
      this.composerStates = { agent: 'idle', realtime: 'off' };
    }
    this.composerStates[chip] = state;
    const root = this.elements.composerStatus || document.getElementById('chatbot-composer-status');
    const el = root?.querySelector(`[data-chip="${chip}"]`);
    if (!el) {
      this.syncComposerStatusVisibility();
      return;
    }
    const labels = {
      agent: {
        idle: 'Working',
        thinking: 'Thinking',
        generating: 'Generating',
        streaming: 'Streaming',
        agentic: 'Agent action',
      },
      realtime: {
        off: 'Voice',
        connecting: 'Voice connecting',
        listening: 'Voice listening',
        speaking: 'Voice speaking',
        connected: 'Voice live',
      },
    };
    el.dataset.state = state;
    const label = el.querySelector('.composer-status-label');
    if (label) {
      label.textContent = labels[chip]?.[state] || state;
    }
    const idle =
      (chip === 'agent' && (state === 'idle' || !state)) ||
      (chip === 'realtime' && (state === 'off' || !state));
    el.hidden = idle;
    this.syncComposerStatusVisibility();
  }

  syncComposerStatusVisibility() {
    const root = this.elements.composerStatus || document.getElementById('chatbot-composer-status');
    if (!root) return;
    const visible = root.querySelectorAll('.composer-status-chip:not([hidden])').length > 0;
    root.hidden = !visible;
    root.classList.toggle('is-idle', !visible);
  }

  setAgentComposerStatus(stage) {
    // Thinking/generating/streaming already have a transcript indicator — don't mirror idle chrome.
    if (stage === 'thinking' || stage === 'generating' || stage === 'streaming') {
      this.setComposerChip('agent', 'idle');
      return;
    }
    const map = {
      agentic: 'agentic',
      idle: 'idle',
    };
    this.setComposerChip('agent', map[stage] || 'idle');
  }

  preloadSpeechVoices() {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener('voiceschanged', () => {}, { once: true });
  }

  initRealtimeVoice() {
    // Legacy AI Gateway duplex kept for disconnect safety; Voice Mode replaces the UI entry.
    this.realtimeVoice.onStatusChange = status => {
      this.updateVoiceButtonState(status);
    };
    this.realtimeVoice.checkAvailability().then(available => {
      this.realtimeAvailable = available;
    });
  }

  initVoiceMode() {
    this.ensureVoiceModeOverlay();

    this.voiceMode.onStatusChange = status => {
      this.updateVoiceModeOverlay(status);
      this.updateVoiceButtonState();
      // Overlay owns Voice Mode status copy — avoid duplicating in composer footer.
      this.setComposerChip('realtime', 'off');
      if (!this.isListening) {
        this.setDictationStatus('');
      }
    };

    this.voiceMode.onTranscript = ({ text, interim, final }) => {
      this.updateVoiceModeTranscript(text, interim, final);
      if (final && text?.trim()) {
        this.addMessage(text.trim(), 'user', { forceScroll: true });
        this.messageCount += 1;
      }
    };

    this.voiceMode.onAssistantText = ({ text }) => {
      if (!text?.trim()) return;
      this.addMessage(text.trim(), 'assistant', { forceScroll: true });
      const live = this.elements.voiceModeOverlay?.querySelector('[data-voice-assistant]');
      if (live) live.textContent = text.trim();
    };

    this.voiceMode.onError = error => {
      console.error('Voice Mode error:', error);
      // Spoken fallback is handled inside VoiceModeService; only surface hard failures here.
      if (error?.message && /microphone|permission|not supported|not ready/i.test(error.message)) {
        this.addErrorMessage(error.message);
      }
    };

    this.voiceMode.onAudioLevel = level => {
      const value = String(Math.max(0.12, Math.min(1, level || 0)));
      const overlay = this.elements.voiceModeOverlay;
      const orb = overlay?.querySelector('[data-voice-orb]');
      overlay?.style.setProperty('--voice-level', value);
      orb?.style.setProperty('--voice-level', value);
    };

    this.voiceMode.setAskHandler(async (text, options = {}) => {
      if (!this.chatAPI?.ask) {
        throw new Error('Chat is not ready yet.');
      }
      if (this.isProcessing) {
        throw new Error('AssistMe is already answering. Please wait a moment.');
      }
      const remaining = this.getRemainingQueries();
      if (remaining <= 0 && !answerLocalUtility(text)) {
        throw new Error(
          `Daily free message limit reached (${this.maxSessionMessages}). Try again later.`
        );
      }
      const context = {
        ...this.buildPageContextPayload(),
        ...options.context,
        mode: 'voice',
      };
      this.isProcessing = true;
      this.setComposerBusy(true);
      try {
        const response = await this.chatAPI.ask(text, {
          signal: options.signal,
          context,
          session_id: this.chatAPI.sessionId,
          stream: options.stream !== false,
        });
        if (
          response &&
          typeof response === 'object' &&
          response.source !== 'local-utility' &&
          (response.answer || response.content)
        ) {
          this.decrementRemainingQueries();
          this.updateRateLimitBadge();
        }
        return response;
      } catch (error) {
        if (
          error?.name === 'AbortError' ||
          error?.code === 'ABORT_ERR' ||
          (typeof DOMException !== 'undefined' &&
            error instanceof DOMException &&
            error.name === 'AbortError')
        ) {
          // ask() already dropped the user turn from conversation — remove orphan bubble.
          const lastUser = this.elements.messages?.querySelector(
            '.message.user-message:last-of-type, .user-message:last-of-type'
          );
          lastUser?.remove();
        }
        throw error;
      } finally {
        this.isProcessing = false;
        this.setComposerBusy(false);
      }
    });

    this.voiceMode.checkAvailability().then(available => {
      this.voiceModeAvailable = available;
      this.updateVoiceButtonState();
    });
  }

  getVoiceModeOverlayMarkup() {
    const selected = this.voiceMode?.selectedVoice || 'eve';
    return `
      <div class="voice-mode-panel">
        <p class="voice-mode-status" data-voice-status id="voice-mode-status-label">Listening…</p>
        <button type="button" class="voice-mode-orb" data-voice-orb aria-labelledby="voice-mode-status-label" aria-label="Interrupt and listen">
          <span class="voice-mode-orb-glow" aria-hidden="true"></span>
          <span class="voice-mode-orb-halo" aria-hidden="true"></span>
          <span class="voice-mode-orb-ring" aria-hidden="true"></span>
          <span class="voice-mode-orb-core" aria-hidden="true">
            <span class="voice-mode-orb-blob voice-mode-orb-blob--a"></span>
            <span class="voice-mode-orb-blob voice-mode-orb-blob--b"></span>
            <span class="voice-mode-orb-blob voice-mode-orb-blob--c"></span>
            <span class="voice-mode-orb-sheen"></span>
          </span>
        </button>
        <div class="voice-mode-captions">
          <p class="voice-mode-user" data-voice-user></p>
          <p class="voice-mode-assistant" data-voice-assistant></p>
        </div>
        <div class="voice-mode-persona-row" role="radiogroup" aria-label="Select AI Voice Persona">
          <span class="voice-persona-label"><i class="fas fa-sliders" aria-hidden="true"></i> Voice:</span>
          <button type="button" class="voice-persona-chip ${selected === 'eve' ? 'active' : ''}" data-voice-id="eve" title="Eve — Natural & Balanced">Eve</button>
          <button type="button" class="voice-persona-chip ${selected === 'rex' ? 'active' : ''}" data-voice-id="rex" title="Rex — Crisp & Direct">Rex</button>
          <button type="button" class="voice-persona-chip ${selected === 'leo' ? 'active' : ''}" data-voice-id="leo" title="Leo — Warm & Authoritative">Leo</button>
          <button type="button" class="voice-persona-chip ${selected === 'sage' ? 'active' : ''}" data-voice-id="sage" title="Sage — Calm & Reflective">Sage</button>
        </div>
        <div class="voice-mode-actions">
          <button type="button" class="voice-mode-btn voice-mode-btn--ghost" data-voice-mute aria-pressed="false">Mute</button>
          <button type="button" class="voice-mode-btn voice-mode-btn--end" data-voice-end>End</button>
        </div>
      </div>
    `;
  }

  ensureVoiceModeOverlay() {
    if (!this.elements.widget) return;
    let overlay = document.getElementById('chatbot-voice-mode');
    const needsMarkupUpgrade = overlay && !overlay.querySelector('.voice-mode-persona-row');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'chatbot-voice-mode';
      overlay.className = 'chatbot-voice-mode';
      overlay.hidden = true;
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'AssistMe Voice Mode');
      overlay.setAttribute('aria-hidden', 'true');
      overlay.innerHTML = this.getVoiceModeOverlayMarkup();
      // Mount as sibling of messages so Clear Chat cannot destroy the overlay.
      const messages = this.elements.messages;
      if (messages?.parentElement) {
        messages.parentElement.insertBefore(overlay, messages.nextSibling);
      } else {
        this.elements.widget.appendChild(overlay);
      }
    } else if (needsMarkupUpgrade) {
      overlay.innerHTML = this.getVoiceModeOverlayMarkup();
      delete overlay.dataset.bound;
    }
    this.elements.voiceModeOverlay = overlay;

    if (overlay.dataset.bound === '1') return;
    overlay.dataset.bound = '1';

    overlay.querySelectorAll('.voice-persona-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const vId = chip.dataset.voiceId;
        if (vId && this.voiceMode) {
          this.voiceMode.setVoice(vId);
          overlay
            .querySelectorAll('.voice-persona-chip')
            .forEach(b => b.classList.remove('active'));
          chip.classList.add('active');
        }
      });
    });

    overlay.querySelector('[data-voice-orb]')?.addEventListener('click', () => {
      if (this.voiceMode.status === 'speaking' || this.voiceMode.status === 'thinking') {
        void this.voiceMode.interrupt();
      }
    });
    overlay.querySelector('[data-voice-mute]')?.addEventListener('click', event => {
      const muted = this.voiceMode.toggleMute();
      event.currentTarget.setAttribute('aria-pressed', muted ? 'true' : 'false');
      event.currentTarget.textContent = muted ? 'Unmute' : 'Mute';
      const statusEl = overlay.querySelector('[data-voice-status]');
      if (muted && statusEl) {
        statusEl.textContent = 'Muted';
      } else if (this.isVoiceModeActive()) {
        void this.voiceMode.interrupt();
      }
    });
    overlay.querySelector('[data-voice-end]')?.addEventListener('click', () => {
      void this.toggleVoiceMode();
    });
  }

  updateVoiceModeOverlay(status = this.voiceMode?.status) {
    this.ensureVoiceModeOverlay();
    const overlay = this.elements.voiceModeOverlay;
    if (!overlay) return;
    const active = this.isVoiceModeActive();
    overlay.hidden = !active;
    overlay.setAttribute('aria-hidden', active ? 'false' : 'true');
    overlay.dataset.status = status || 'idle';
    this.elements.widget?.classList.toggle('is-voice-mode', active);
    if (this.elements.messages) {
      this.elements.messages.toggleAttribute('inert', active);
    }
    const label = overlay.querySelector('[data-voice-status]');
    const muteBtn = overlay.querySelector('[data-voice-mute]');
    const muted = muteBtn?.getAttribute('aria-pressed') === 'true';
    if (label) {
      if (muted) {
        label.textContent = 'Muted';
      } else {
        const copy = {
          listening: 'Listening…',
          thinking: 'Thinking…',
          speaking: 'Speaking — tap to interrupt',
          idle: 'Ready',
        };
        label.textContent = copy[status] || 'Voice Mode';
      }
    }
    if (active && status === 'listening') {
      overlay.querySelector('[data-voice-end]')?.focus?.({ preventScroll: true });
    }
  }

  updateVoiceModeTranscript(text, interim, isFinal) {
    const el = this.elements.voiceModeOverlay?.querySelector('[data-voice-user]');
    if (!el) return;
    const shown = [text, interim].filter(Boolean).join(' ').trim();
    el.textContent = shown;
    if (isFinal) el.dataset.final = 'true';
  }

  isVoiceModeActive() {
    return Boolean(this.voiceMode?.isActive?.());
  }

  async toggleVoiceMode() {
    if (this.isProcessing && !this.isVoiceModeActive()) {
      return;
    }

    this.ensureVoiceModeOverlay();

    if (this.isVoiceModeActive()) {
      await this.voiceMode.stopSession();
      this.updateVoiceModeOverlay('idle');
      this.updateVoiceButtonState();
      this.setDictationStatus('');
      this.setComposerChip('realtime', 'off');
      return;
    }

    this.stopDictation(false);
    if (this.isRealtimeVoiceActive()) {
      await this.realtimeVoice.disconnect().catch(() => {});
    }

    try {
      await this.voiceMode.startSession();
      this.updateVoiceModeOverlay(this.voiceMode.status);
      this.updateVoiceButtonState();
    } catch (error) {
      console.error('Failed to start Voice Mode:', error);
      this.addErrorMessage(
        error?.message || 'Voice Mode could not start. Check microphone permissions.'
      );
    }
  }

  updateRealtimeTranscript(role, text, isFinal = false) {
    if (!text?.trim()) {
      return;
    }

    const key = role === 'user' ? 'user' : 'assistant';
    let messageDiv = this.realtimeTranscriptEls[key];

    if (!messageDiv) {
      messageDiv = this.addMessage(text.trim(), key, { forceScroll: true });
      messageDiv.classList.add('realtime-voice-message');
      this.realtimeTranscriptEls[key] = messageDiv;
    } else {
      const contentDiv = messageDiv.querySelector('.message-content');
      if (contentDiv) {
        contentDiv.textContent = text.trim();
      }
      this.scrollEngine?.followLiveContent(messageDiv);
    }

    if (isFinal) {
      this.realtimeTranscriptEls[key] = null;
      if (role === 'user') {
        this.messageCount += 1;
      }
    }
  }

  isRealtimeVoiceActive() {
    return ['connecting', 'connected', 'listening', 'speaking'].includes(this.realtimeVoice.status);
  }

  async toggleRealtimeVoice() {
    if (this.isProcessing) {
      return;
    }

    if (this.isRealtimeVoiceActive()) {
      await this.realtimeVoice.disconnect();
      this.realtimeTranscriptEls = { user: null, assistant: null };
      this.updateVoiceButtonState();
      this.setDictationStatus('');
      return;
    }

    this.stopDictation(false);
    try {
      await this.realtimeVoice.toggleLiveSession();
    } catch (error) {
      console.error('Failed to start realtime voice:', error);
      this.addErrorMessage(
        'Live voice could not start. Falling back to dictation is still available.'
      );
    }
  }

  initVoiceRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      return;
    }

    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.lang = 'en-US';
    this.recognition.maxAlternatives = 1;

    this.recognition.onstart = () => {
      this.isListening = true;
      this.dictationMode = 'listening';
      this._dictationLastSpeechAt = Date.now();
      this.updateVoiceButtonState();
      this.showDictationDock('listening');
      this.setDictationStatus('');
      this.elements.inputWrapper?.classList.add('dictating');
      this.elements.input?.classList.add('dictating');
      void this.startDictationWaveform();
    };

    this.recognition.onresult = event => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const chunk = result[0]?.transcript || '';
        if (result.isFinal) {
          finalTranscript += chunk;
        } else {
          interimTranscript += chunk;
        }
      }

      if (finalTranscript) {
        this.dictationBase += `${finalTranscript} `;
        this._dictationLastSpeechAt = Date.now();
      }

      if (interimTranscript) {
        this._dictationLastSpeechAt = Date.now();
        this.setDictationDockLabel('Transcribing');
      }

      this.syncDictationToInput(interimTranscript);
      this.scheduleDictationSilenceStop();

      const latestResult = event.results[event.results.length - 1];
      if (latestResult?.isFinal && this.autoSendOnFinal && !this.dictationHoldActive) {
        const text = this.normalizeInput(this.elements.input?.value);
        if (text) {
          clearTimeout(this.dictationSendTimer);
          this.dictationSendTimer = setTimeout(() => {
            this.stopDictation(false);
            this.handleSendMessage();
          }, 420);
        }
      }
    };

    this.recognition.onend = () => {
      this.stopDictationWaveform();
      this.elements.inputWrapper?.classList.remove('dictating');
      this.elements.input?.classList.remove('dictating');

      // Continuous mode can end mid-session — restart unless we meant to stop
      if (this._dictationWanted && this.dictationMode === 'listening') {
        try {
          this.recognition.start();
          this.isListening = true;
          void this.startDictationWaveform();
          this.elements.inputWrapper?.classList.add('dictating');
          this.elements.input?.classList.add('dictating');
          this.updateVoiceButtonState();
          return;
        } catch {
          // fall through to idle/review
        }
      }

      this.isListening = false;
      this.updateVoiceButtonState();

      const draft = this.normalizeInput(this.elements.input?.value);
      if (draft && this.dictationMode !== 'idle') {
        this.enterDictationReview();
      } else {
        this.dictationMode = 'idle';
        this.hideDictationDock();
        this.setDictationStatus('');
      }
    };

    this.recognition.onerror = event => {
      console.error('Speech recognition error:', event.error);
      if (event.error === 'aborted') return;
      if (event.error === 'no-speech' && this.dictationMode === 'listening') {
        this.setDictationStatus("Still listening — didn't catch that yet");
        this.setDictationDockLabel('Listening…');
        return;
      }

      this.isListening = false;
      this.dictationMode = 'idle';
      this.stopDictationWaveform();
      this.updateVoiceButtonState();
      this.elements.inputWrapper?.classList.remove('dictating');
      this.elements.input?.classList.remove('dictating');
      this.hideDictationDock();

      const messages = {
        'not-allowed': 'Microphone access denied. Allow mic permission to dictate.',
        'no-speech': "Didn't catch that — tap the mic and try again.",
        network: 'Network error during dictation. Check your connection.',
      };
      this.setDictationStatus(messages[event.error] || 'Dictation interrupted. Try again.');
    };
  }

  scheduleDictationSilenceStop() {
    clearTimeout(this._dictationSilenceTimer);
    if (this.dictationHoldActive || this.autoSendOnFinal) return;
    // After ~1.8s of silence while continuous, offer review (Wispr-style pause)
    this._dictationSilenceTimer = setTimeout(() => {
      if (this.dictationMode !== 'listening') return;
      if (Date.now() - this._dictationLastSpeechAt < 1600) return;
      const draft = this.normalizeInput(this.elements.input?.value);
      if (draft) this.stopDictation(false);
    }, 1800);
  }

  syncDictationToInput(interimTranscript = '') {
    if (!this.elements.input) return;

    const composed = `${this.dictationBase}${interimTranscript}`.trimStart();
    this.elements.input.value = composed.slice(0, MAX_CHAT_INPUT_LENGTH);
    this.autoResizeTextarea(this.elements.input);
  }

  setDictationStatus(message) {
    if (this.elements.dictationStatus) {
      this.elements.dictationStatus.textContent = message || '';
    }
  }

  setDictationDockLabel(message) {
    const label = this.elements.dictationDock?.querySelector('[data-dictation-label]');
    if (label) label.textContent = message || '';
  }

  ensureDictationDock() {
    const dock = this.elements.dictationDock || document.getElementById('chatbot-dictation-dock');
    this.elements.dictationDock = dock;
    if (!dock) return null;

    const wave = dock.querySelector('[data-dictation-waveform]');
    if (wave && !wave.children.length) {
      for (let i = 0; i < DICTATION_WAVEFORM_BARS; i++) {
        const bar = document.createElement('span');
        bar.className = 'dictation-wave-bar';
        wave.appendChild(bar);
      }
    }

    dock.querySelectorAll('[data-dictation-action]').forEach(btn => {
      if (btn.dataset.bound === '1') return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        const action = btn.getAttribute('data-dictation-action');
        this.handleDictationDockAction(action);
      });
    });
    return dock;
  }

  showDictationDock(mode = 'listening') {
    if (this.isProcessing && mode === 'review') {
      this.hideDictationDock();
      return;
    }
    const dock = this.ensureDictationDock();
    if (!dock) return;
    dock.hidden = false;
    dock.dataset.mode = mode;
    dock.classList.toggle('is-listening', mode === 'listening');
    dock.classList.toggle('is-review', mode === 'review');
    this.setDictationDockLabel(mode === 'review' ? 'Review' : 'Listening');
  }

  hideDictationDock() {
    const dock = this.elements.dictationDock || document.getElementById('chatbot-dictation-dock');
    if (!dock) return;
    dock.hidden = true;
    dock.dataset.mode = 'idle';
    dock.classList.remove('is-listening', 'is-review');
  }

  enterDictationReview() {
    this.dictationMode = 'review';
    this.showDictationDock('review');
    // Dock already explains actions — avoid duplicate status line
    this.setDictationStatus('');
    this.setDictationDockLabel('Review');
    this.elements.input?.focus({ preventScroll: true });
  }

  handleDictationDockAction(action) {
    if (action === 'send') {
      this.hideDictationDock();
      this.dictationMode = 'idle';
      this.setDictationStatus('');
      void this.handleSendMessage();
      return;
    }
    if (action === 'discard') {
      this.stopDictation(true);
      this.dictationMode = 'idle';
      this.hideDictationDock();
      this.setDictationStatus('');
      return;
    }
    if (action === 'polish') {
      const rewrite = WRITING_TOOLS.find(t => t.id === 'rewrite') || WRITING_TOOLS[0];
      this.hideDictationDock();
      this.dictationMode = 'idle';
      this.setDictationStatus('');
      void this.applyWritingTool(rewrite);
    }
  }

  async startDictationWaveform() {
    this.stopDictationWaveform();
    this.ensureDictationDock();
    if (!navigator.mediaDevices?.getUserMedia) return;

    const generation = (this._dictationWaveGen = (this._dictationWaveGen || 0) + 1);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (generation !== this._dictationWaveGen || this.dictationMode === 'idle') {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      this._dictationAudio = { stream, ctx, analyser };

      const data = new Uint8Array(analyser.frequencyBinCount);
      const bars = this.elements.dictationDock?.querySelectorAll('.dictation-wave-bar') || [];

      const tick = () => {
        if (!this._dictationAudio) return;
        analyser.getByteFrequencyData(data);
        bars.forEach((bar, index) => {
          const sample = data[index % data.length] || 0;
          const height = Math.max(3, Math.round((sample / 255) * 18));
          bar.style.height = `${height}px`;
        });
        this._dictationRaf = requestAnimationFrame(tick);
      };
      this._dictationRaf = requestAnimationFrame(tick);
    } catch (error) {
      console.warn('Dictation waveform unavailable:', error);
    }
  }

  stopDictationWaveform() {
    this._dictationWaveGen = (this._dictationWaveGen || 0) + 1;
    if (this._dictationRaf) {
      cancelAnimationFrame(this._dictationRaf);
      this._dictationRaf = 0;
    }
    const audio = this._dictationAudio;
    this._dictationAudio = null;
    if (!audio) return;
    try {
      audio.stream?.getTracks?.().forEach(track => track.stop());
      audio.ctx?.close?.();
    } catch {
      // ignore
    }
    this.elements.dictationDock?.querySelectorAll('.dictation-wave-bar').forEach(bar => {
      bar.style.height = '3px';
    });
  }

  stopDictation(resetDraft = false) {
    clearTimeout(this.dictationSendTimer);
    clearTimeout(this._dictationSilenceTimer);
    this.autoSendOnFinal = false;
    this._dictationWanted = false;
    const wasListening = this.dictationMode === 'listening' || this.isListening;
    this.dictationMode = wasListening && !resetDraft ? 'review' : 'idle';

    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch {
        /* already stopped */
      }
    }

    this.isListening = false;
    this.stopDictationWaveform();
    this.updateVoiceButtonState();
    this.elements.inputWrapper?.classList.remove('dictating');
    this.elements.input?.classList.remove('dictating');

    if (resetDraft) {
      this.dictationBase = '';
      if (this.elements.input) {
        this.elements.input.value = '';
        this.autoResizeTextarea(this.elements.input);
      }
      this.hideDictationDock();
      this.setDictationStatus('');
      this.dictationMode = 'idle';
      return;
    }

    const draft = this.normalizeInput(this.elements.input?.value);
    if (draft) {
      this.enterDictationReview();
    } else {
      this.dictationMode = 'idle';
      this.hideDictationDock();
      this.setDictationStatus('');
    }
  }

  startDictation({ hold = false, autoSend = false } = {}) {
    if (!this.recognition) {
      this.addMessage(
        'Voice dictation is not supported in your browser. Try Chrome, Edge, or Safari.',
        'assistant'
      );
      return;
    }

    if (this.isProcessing) return;
    if (this.isRealtimeVoiceActive()) return;
    if (this.isVoiceModeActive()) return;

    this.dictationHoldActive = hold;
    this.autoSendOnFinal = Boolean(autoSend);
    this.dictationMode = 'listening';
    this._dictationWanted = true;
    this.dictationBase = this.elements.input?.value?.trim()
      ? `${this.elements.input.value.trim()} `
      : '';

    try {
      this.recognition.start();
      this.isListening = true;
      this.updateVoiceButtonState();
      this.showDictationDock('listening');
      window.voiceService?.dispatchEvent?.(new CustomEvent('listening-start'));
    } catch (error) {
      // Already started is fine for continuous
      if (String(error?.message || error).includes('started')) {
        this.isListening = true;
        this.updateVoiceButtonState();
        this.showDictationDock('listening');
        return;
      }
      console.error('Voice recognition error:', error);
      this.isListening = false;
      this.dictationMode = 'idle';
      this.updateVoiceButtonState();
      this.setDictationStatus('Unable to start dictation. Check microphone permissions.');
    }
  }

  updateVoiceButtonState(realtimeStatus = this.realtimeVoice?.status) {
    if (!this.elements.voiceBtn) return;

    const voiceModeActive = this.isVoiceModeActive();
    const realtimeActive = ['connecting', 'connected', 'listening', 'speaking'].includes(
      realtimeStatus
    );

    if (voiceModeActive || realtimeActive) {
      this.elements.voiceBtn.classList.add('listening', 'realtime-active');
      this.elements.voiceBtn.setAttribute('aria-pressed', 'true');
      this.elements.voiceBtn.setAttribute(
        'aria-label',
        voiceModeActive ? 'Interrupt Voice Mode' : 'Stop live voice conversation'
      );
      this.elements.voiceBtn.title = voiceModeActive ? 'Interrupt Voice Mode' : 'Stop live voice';
      this.elements.voiceBtn.innerHTML =
        '<i class="fas fa-wave-square" aria-hidden="true"></i><span class="siri-voice-ring" aria-hidden="true"></span>';
      return;
    }

    this.elements.voiceBtn.classList.remove('realtime-active');

    if (this.isListening) {
      this.elements.voiceBtn.classList.add('listening');
      this.elements.voiceBtn.setAttribute('aria-pressed', 'true');
      this.elements.voiceBtn.setAttribute('aria-label', 'Stop dictation');
      this.elements.voiceBtn.title = 'Stop dictation';
      this.elements.voiceBtn.innerHTML =
        '<i class="fas fa-stop" aria-hidden="true"></i><span class="siri-voice-ring" aria-hidden="true"></span>';
      return;
    }

    this.elements.voiceBtn.classList.remove('listening');
    this.elements.voiceBtn.setAttribute('aria-pressed', 'false');
    this.elements.voiceBtn.setAttribute('aria-label', 'Dictate message');
    this.elements.voiceBtn.title = 'Tap to dictate · Hold to talk';
    this.elements.voiceBtn.innerHTML =
      '<i class="fas fa-microphone" aria-hidden="true"></i><span class="siri-voice-ring" aria-hidden="true"></span>';
  }

  initializeElements() {
    const elements = {
      widget: document.getElementById('chatbot-widget'),
      backdrop: document.getElementById('chatbot-backdrop'),
      toggle: document.getElementById('chatbot-toggle'),
      closeBtn: document.querySelector('.chatbot-close-btn'),
      clearBtn: document.getElementById('chatbot-clear-btn'),
      privacyBtn: document.getElementById('chatbot-privacy-btn'),
      summarizeBtn: document.getElementById('chatbot-summarize-btn'),
      plusBtn: document.getElementById('chatbot-plus-btn'),
      attachInput: document.getElementById('chatbot-attach-input'),
      form: document.getElementById('chatbot-form'),
      input: document.getElementById('chatbot-input'),
      messages: document.getElementById('chatbot-messages'),
      sendBtn: document.querySelector('.chatbot-send-btn'),
      voiceBtn: document.getElementById('chatbot-voice-btn'),
      inputWrapper: document.getElementById('chatbot-input-wrapper'),
      dictationDock: document.getElementById('chatbot-dictation-dock'),
      dictationStatus: document.getElementById('chatbot-dictation-status'),
      rateStatus: document.getElementById('chatbot-rate-status'),
      composerStatus: document.getElementById('chatbot-composer-status'),
    };

    this.fieldSizingSupported = globalThis.CSS?.supports?.('field-sizing', 'content') === true;

    if (elements.input) {
      elements.input.maxLength = MAX_CHAT_INPUT_LENGTH;
    }

    // Baseline field-sizing owns supported browsers; retain the shadow fallback elsewhere.
    if (elements.input && !this.shadowDiv && !this.fieldSizingSupported) {
      this.shadowDiv = document.createElement('div');
      this.shadowDiv.style.cssText = `
        position: absolute;
        visibility: hidden;
        height: auto;
        width: ${elements.input.clientWidth}px;
        white-space: pre-wrap;
        word-wrap: break-word;
        overflow: hidden;
      `
        .trim()
        .replace(/\s+/g, ' ');

      const computed = window.getComputedStyle(elements.input);
      this.shadowDiv.style.cssText += `;
        font-family: ${computed.fontFamily};
        font-size: ${computed.fontSize};
        line-height: ${computed.lineHeight};
        padding: ${computed.padding};
        box-sizing: ${computed.boxSizing};
        border: ${computed.border};
      `
        .trim()
        .replace(/\s+/g, ' ');

      document.body.appendChild(this.shadowDiv);
    }

    return elements;
  }

  autoResizeTextarea(textarea) {
    if (this.fieldSizingSupported) {
      textarea?.style.removeProperty('height');
      return;
    }
    if (!textarea || !this.shadowDiv) return;
    if (!this.textareaWidth || this.textareaWidth !== textarea.clientWidth) {
      this.textareaWidth = textarea.clientWidth;
      this.shadowDiv.style.width = this.textareaWidth + 'px';
    }
    this.shadowDiv.textContent = textarea.value + '\u200b';
    const maxHeight = 120;
    const newHeight = Math.min(this.shadowDiv.scrollHeight, maxHeight);
    textarea.style.height = `${Math.max(newHeight, 24)}px`;
  }

  bindEvents() {
    this.elements.toggle?.addEventListener('click', () => this.toggleWidget());
    this.elements.closeBtn?.addEventListener('click', () => this.closeWidget());
    this.elements.backdrop?.addEventListener('click', () => this.closeWidget());
    if (this.elements.clearBtn) {
      this.bindNewChatButton(this.elements.clearBtn);
    }
    this.elements.privacyBtn?.addEventListener('click', () => {
      if (typeof privacyDashboard !== 'undefined' && privacyDashboard?.isOpen) {
        privacyDashboard.close();
      } else if (typeof privacyDashboard !== 'undefined') {
        privacyDashboard.open();
      }
    });
    this.elements.summarizeBtn?.addEventListener('click', () => this.summarizeConversation());
    this.elements.plusBtn?.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      this.togglePlusMenu();
    });
    this.elements.attachInput?.addEventListener('change', event => {
      const files = Array.from(event.target.files || []);
      event.target.value = '';
      void this.handleAttachFiles(files);
    });
    const composer = this.elements.form;
    composer?.addEventListener('dragover', event => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      composer.classList.add('has-file-drag');
    });
    composer?.addEventListener('dragleave', event => {
      if (!composer.contains(event.relatedTarget)) composer.classList.remove('has-file-drag');
    });
    composer?.addEventListener('drop', event => {
      composer.classList.remove('has-file-drag');
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      void this.handleAttachFiles(Array.from(event.dataTransfer.files));
    });

    this.elements.form?.addEventListener('submit', e => {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.handleSendMessage();
    });

    const onComposerDraftChange = () => {
      this.promptCursor = null;
      this.dismissClearUndo();
      this.autoResizeTextarea(this.elements.input);
      this.syncSendButtonState();
    };
    this.elements.input?.addEventListener('input', onComposerDraftChange);
    this.elements.input?.addEventListener('change', onComposerDraftChange);
    this.elements.input?.addEventListener('paste', event => {
      const files = Array.from(event.clipboardData?.files || []);
      if (!files.length) return;
      event.preventDefault();
      void this.handleAttachFiles(files);
    });

    this.elements.input?.addEventListener('keydown', e => {
      if (
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !e.isComposing &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !this.contactIntake &&
        !this.isProcessing &&
        !this.readingFiles &&
        !this.isListening &&
        !this.pendingAttachments.length
      ) {
        const input = this.elements.input;
        const cursor = this.promptCursor;
        const recalling =
          cursor &&
          input.value === cursor.prompts[cursor.index] &&
          input.selectionStart === input.value.length &&
          input.selectionEnd === input.value.length;
        if (recalling || (!input.value && e.key === 'ArrowUp')) {
          const prompts = recalling ? cursor.prompts : previousPrompts(this.elements.messages);
          if (!prompts.length) return;
          const index = Math.min(
            prompts.length - 1,
            (recalling ? cursor.index : -1) + (e.key === 'ArrowUp' ? 1 : -1)
          );
          e.preventDefault();
          this.setDraft(prompts[index] || '');
          if (index >= 0) this.promptCursor = { prompts, index };
          return;
        }
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.handleSendMessage();
      }
    });

    this.elements.voiceBtn?.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      // Hold-to-talk uses pointer events; ignore synthetic click after hold
      if (this._dictationIgnoreClick) {
        this._dictationIgnoreClick = false;
        return;
      }
      this.handleVoiceInput(event);
    });
    this.bindDictationHold();
    this.ensureDictationDock();

    document.addEventListener('click', e => {
      if (!this.isOpen || !e.isTrusted) return;
      if (Date.now() < (this._ignoreOutsideCloseUntil || 0)) return;
      // Mic/dictation rebuilds button HTML mid-click; use composedPath so detached
      // icon nodes don't look like "outside" clicks and close the widget.
      if (this.isEventInsideChatChrome(e)) {
        return;
      }
      this.closeWidget();
    });

    document.addEventListener('click', e => {
      if (!this.isOpen) return;
      if (this.isEventInsideChatChrome(e, { menusOnly: true })) {
        return;
      }
      this.closePlusMenu();
      this.closeWritingTools();
    });

    document.addEventListener('keydown', e => {
      const assistShortcut =
        (e.key === 'a' || e.key === 'A') && (e.metaKey || e.ctrlKey) && e.shiftKey;
      if (assistShortcut && !this.isOpen) {
        e.preventDefault();
        this.openWidget();
        return;
      }

      if (
        this.isOpen &&
        !privacyDashboard.isOpen &&
        !this.isVoiceModeActive() &&
        this.elements.widget.contains(e.target) &&
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'f'
      ) {
        e.preventDefault();
        this.closePlusMenu();
        this.closeWritingTools();
        this.chatFind.open();
        return;
      }
      if (e.key === 'Escape' && this.isOpen) {
        if (this.elements.widget?.querySelector('.composer-plus-popover')) {
          this.closePlusMenu();
          this.elements.plusBtn.focus({ preventScroll: true });
          return;
        }
        if (this.elements.widget?.querySelector('.writing-tools-popover')) {
          this.closeWritingTools();
          return;
        }
        if (this.isVoiceModeActive()) {
          if (this.voiceMode.status === 'speaking' || this.voiceMode.status === 'thinking') {
            void this.voiceMode.interrupt();
          } else {
            void this.toggleVoiceMode();
          }
          return;
        }
        if (this.chatFind.isOpen()) {
          this.chatFind.close();
          return;
        }
        if (this.activeAskController && !this.activeAskController.signal.aborted) {
          this.stopGeneration();
          return;
        }
        this.closeWidget();
        return;
      }

      if (e.key === 'Tab' && this.isOpen) {
        this.trapFocus(e);
      }
    });

    window.addEventListener(
      'resize',
      () => {
        this.textareaWidth = 0;
        if (this.isOpen) {
          this.syncMobileScrollLock();
        }
      },
      { passive: true }
    );
  }

  syncMobileScrollLock() {
    const wantLock = this.isOpen && this.isMobileViewport();
    if (wantLock && !this._mobileScrollLocked) {
      lockBodyScroll();
      this._mobileScrollLocked = true;
    } else if (!wantLock && this._mobileScrollLocked) {
      unlockBodyScroll();
      this._mobileScrollLocked = false;
    }
  }

  /**
   * True when the event originated inside AssistMe chrome (including nodes that
   * were replaced mid-click, e.g. mic icon innerHTML swap during dictation).
   */
  isEventInsideChatChrome(event, { menusOnly = false } = {}) {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    const nodes = path.length
      ? path.filter(node => node instanceof Element)
      : event.target instanceof Element
        ? [event.target]
        : [];

    if (menusOnly) {
      return nodes.some(node =>
        Boolean(
          node.closest?.(
            '#chatbot-plus-btn, #chatbot-voice-btn, .composer-plus-popover, .writing-tools-popover, .chatbot-attach-preview, .chatbot-dictation-dock'
          )
        )
      );
    }

    return nodes.some(node => {
      if (this.elements.widget?.contains(node)) return true;
      if (this.elements.toggle?.contains(node)) return true;
      if (this.elements.backdrop?.contains(node)) return true;
      return Boolean(
        node.closest?.(
          '#chatbot-widget, #chatbot-toggle, #chatbot-backdrop, #privacy-dashboard, .privacy-dashboard, .website-share-dialog'
        )
      );
    });
  }

  toggleWidget() {
    if (this.isOpen) {
      this.closeWidget();
    } else {
      this.openWidget();
    }
  }

  openWidget() {
    this.lastFocusedElement = document.activeElement;
    document.body.classList.add('chatbot-open');
    this.syncMobileScrollLock();
    this.bindVisualViewportInsets();
    this.bindViewingContextTracking();
    // Ignore the same-tick document click that can follow a lazy-load open.
    this._ignoreOutsideCloseUntil = Date.now() + 250;
    if (this.elements.backdrop) {
      this.elements.backdrop.classList.remove('hidden');
      this.elements.backdrop.classList.add('active');
      this.elements.backdrop.style.removeProperty('display');
      this.elements.backdrop.setAttribute('aria-hidden', 'false');
      this.elements.backdrop.removeAttribute('inert');
    }
    if (this.elements.widget) {
      this.elements.widget.classList.remove('hidden');
      this.elements.widget.classList.add('visible');
      this.elements.widget.style.removeProperty('display');
      this.elements.widget.setAttribute('aria-hidden', 'false');
      this.elements.widget.removeAttribute('inert');
    }
    this.isOpen = true;
    // Recheck when reopening after a temporary connection failure.
    if (!this.lastHealthCheck || Date.now() - this.lastHealthCheck > 30_000) {
      void this.waitForChatAPI();
    }
    this.elements.toggle?.setAttribute('aria-expanded', 'true');
    this.updateRateLimitBadge();
    this.showContextAwareness();
    this.syncComposerHeight();
    appleSounds.playNotification();
    this.scrollEngine?.restoreSession();
    (this.elements.input || this.elements.widget)?.focus({ preventScroll: true });
  }

  announceScroll(_message) {
    // Screen reader announcement only — do not pollute visible UI status text
  }

  closeWidget() {
    this.chatFind.close(false);
    this.pauseFollowup();
    // Leave the request busy until its own finally block has run.
    if (this.activeAskController) {
      try {
        this.activeAskController.abort();
      } catch {
        // ignore
      }
    }
    this.syncSendButtonState();
    this.hideTypingIndicator?.();
    this.scrollEngine?.saveSession();
    this.closeWritingTools();
    this.closePlusMenu();
    if (typeof privacyDashboard !== 'undefined' && privacyDashboard?.isOpen) {
      privacyDashboard.close();
    }
    this._dictationWanted = false;
    this.dictationHoldActive = false;
    // Typed drafts stay in this widget only. Dismiss any active dictation.
    if (this.isListening || this.dictationMode !== 'idle') this.stopDictation(true);
    else this.stopDictationWaveform();
    this.syncSendButtonState();
    this.hideDictationDock();
    this.setDictationStatus('');
    if (this.isVoiceModeActive()) {
      this.voiceMode.stopSession().catch(() => {});
      this.updateVoiceModeOverlay('idle');
    }
    if (this.isRealtimeVoiceActive()) {
      this.realtimeVoice.disconnect().catch(() => {});
      this.realtimeTranscriptEls = { user: null, assistant: null };
    }
    document.body.classList.remove('chatbot-open');
    this.isOpen = false;
    this.syncMobileScrollLock();
    this.unbindVisualViewportInsets();
    this.unbindViewingContextTracking();
    if (this.elements.backdrop) {
      this.elements.backdrop.classList.remove('active');
      this.elements.backdrop.classList.add('hidden');
      this.elements.backdrop.style.display = 'none';
      this.elements.backdrop.setAttribute('aria-hidden', 'true');
      this.elements.backdrop.setAttribute('inert', '');
    }
    if (this.elements.widget) {
      this.elements.widget.classList.remove('visible');
      this.elements.widget.classList.add('hidden');
      this.elements.widget.style.setProperty('display', 'none', 'important');
      this.elements.widget.setAttribute('aria-hidden', 'true');
      this.elements.widget.setAttribute('inert', '');
    }
    this.elements.toggle?.setAttribute('aria-expanded', 'false');
    const focusTarget =
      this.lastFocusedElement && document.contains(this.lastFocusedElement)
        ? this.lastFocusedElement
        : this.elements.toggle;
    focusTarget?.focus({ preventScroll: true });
  }

  clearChat() {
    this.commitClearChat({ withUndo: false });
  }

  /**
   * ChatGPT-style New chat: one click (or Enter/Space) starts a fresh thread.
   */
  bindNewChatButton(btn) {
    btn.setAttribute('aria-label', 'New chat');
    btn.setAttribute('title', 'Start a new chat');
    const startNewChat = event => {
      if (event?.button != null && event.button !== 0) return;
      if (this.isProcessing || this.readingFiles) return;
      this.commitClearChat({ withUndo: true });
    };
    btn.addEventListener('click', startNewChat);
    btn.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        startNewChat(e);
      }
    });
  }

  commitClearChat({ withUndo = true } = {}) {
    this.dismissClearUndo();
    this.chatFind.close(false);
    this._hydratingTranscript = false;
    // Preserve the actual buttons, listeners and per-reply retry data for Undo.
    const snapshot = {
      nodes: [...this.elements.messages.childNodes],
      draft: this.elements.input.value,
      files: this.pendingAttachments,
      queued: this.queuedTurn,
      contactIntake: this.contactIntake,
      conversation: this.chatAPI?.conversation ? [...this.chatAPI.conversation] : [],
      history: this.chatAPI?.history ? [...this.chatAPI.history] : [],
      lastUserMessage: this.lastUserMessage,
      messageCount: this.messageCount,
    };

    this.queuedTurn = null;
    this.contactIntake = null;
    this.setDraft('');
    if (this.elements.messages) {
      this.elements.messages.replaceChildren();
      this.elements.messages.setAttribute('aria-busy', 'false');
      this.scrollEngine?.ensureScrollAnchor();
    }
    this.scrollEngine?.clearSession();
    this.scrollEngine?.resumeFollowing('clear');
    if (typeof this.chatAPI?.clearHistory === 'function') {
      this.chatAPI.clearHistory();
    } else {
      if (this.chatAPI?.conversation) this.chatAPI.conversation = [];
      if (this.chatAPI?.history) this.chatAPI.history = [];
      clearSessionMemory();
    }
    this.lastUserMessage = '';
    this.messageCount = 0;
    this.addWelcomeMessage();
    this.updateRateLimitBadge();
    this.setAgentComposerStatus('idle');

    if (withUndo) {
      this.showClearUndo(snapshot);
    }
  }

  showClearUndo(snapshot) {
    this.dismissClearUndo(false);
    const bar = document.createElement('div');
    bar.className = 'chatbot-clear-undo';
    bar.setAttribute('role', 'status');
    bar.innerHTML = `
      <span class="chatbot-clear-undo-label">Cleared.</span>
      <button type="button" class="chatbot-clear-undo-btn">Undo</button>
      <span class="chatbot-clear-undo-timer" aria-hidden="true"></span>
    `;
    const undoBtn = bar.querySelector('.chatbot-clear-undo-btn');
    const timerEl = bar.querySelector('.chatbot-clear-undo-timer');
    const UNDO_MS = 5000;
    const started = Date.now();
    const tick = () => {
      const left = Math.max(0, UNDO_MS - (Date.now() - started));
      if (timerEl) timerEl.textContent = `${Math.ceil(left / 1000)}s`;
      if (left <= 0) {
        this.dismissClearUndo(false);
        return;
      }
      this._clearUndo.raf = requestAnimationFrame(tick);
    };
    undoBtn?.addEventListener('click', () => {
      this.restoreClearedChat(snapshot);
      this.dismissClearUndo(false);
    });
    (this.elements.widget || document.body).appendChild(bar);
    this._clearUndo = {
      bar,
      raf: requestAnimationFrame(tick),
      timer: setTimeout(() => this.dismissClearUndo(false), UNDO_MS),
    };
  }

  dismissClearUndo(restore = false) {
    if (!this._clearUndo) return;
    if (this._clearUndo.raf) cancelAnimationFrame(this._clearUndo.raf);
    if (this._clearUndo.timer) clearTimeout(this._clearUndo.timer);
    this._clearUndo.bar?.remove();
    this._clearUndo = null;
    if (restore) {
      // no-op placeholder — restore handled by caller
    }
  }

  restoreClearedChat(snapshot) {
    if (!snapshot || !this.elements.messages) return;
    this.chatFind.close(false);
    this.dismissWelcomeMessage();
    this.elements.messages.replaceChildren(...snapshot.nodes);
    if (!snapshot.nodes.some(node => node.matches?.('.message'))) this.addWelcomeMessage();
    this.queuedTurn = snapshot.queued;
    this.contactIntake = snapshot.contactIntake;
    this.setDraft(snapshot.draft, snapshot.files);
    if (this.chatAPI) {
      this.chatAPI.conversation = snapshot.conversation || [];
      this.chatAPI.history = snapshot.history || [];
      saveConversation(this.chatAPI.conversation || []);
    }
    this.lastUserMessage = snapshot.lastUserMessage || '';
    this.messageCount = snapshot.messageCount || 0;
    this.scrollEngine?.jumpToLatest({ announce: false });
    this.updateRateLimitBadge();
  }

  // ── Enhanced Welcome Message ──────────────────────

  dismissWelcomeMessage() {
    if (this._welcomeTimer) {
      clearTimeout(this._welcomeTimer);
      this._welcomeTimer = null;
    }
    this._hasPendingWelcome = false;
    this.elements.messages
      ?.querySelectorAll('.welcome-message, .welcome-message-simplified, .chat-transcript-resume')
      .forEach(el => el.remove());
  }

  async hydrateTranscript() {
    if (this._hydratingTranscript) return;
    this._hydratingTranscript = true;
    const history = usableTranscriptTurns(
      this.chatAPI?.conversation?.length ? this.chatAPI.conversation : loadConversation()
    );
    if (!history.length) {
      this.addWelcomeMessage();
      this._hydratingTranscript = false;
      return;
    }
    this.dismissWelcomeMessage();
    this.lastUserMessage = history.findLast(msg => msg.role === 'user')?.content || '';
    if (this.lastUserMessage) {
      const marker = document.createElement('div');
      marker.className = 'chat-transcript-resume';
      marker.setAttribute('role', 'separator');
      marker.textContent = 'Earlier conversation';
      this.appendToMessages(marker);
    }
    for (const msg of history) {
      if (msg.role === 'user') {
        this.addMessage(msg.content, 'user', { transcript: true });
        continue;
      }
      const messageDiv = this.addMessage('', 'assistant');
      const contentDiv = messageDiv.querySelector('.message-content');
      await this.finalizeStreamingContent(contentDiv, msg.content, null);
      if (!this._hydratingTranscript) return;
    }
    this.scrollEngine?.jumpToLatest({ announce: false });
    this.chatFind.refresh();
    this._hydratingTranscript = false;
  }

  shouldShowWelcomeMessage() {
    const messages = this.elements.messages;
    if (!messages) return false;
    if (messages.querySelector('.welcome-message, .welcome-message-simplified')) return false;
    if (messages.querySelector('.user-message')) return false;
    return !messages.querySelector(
      '.assistant-message:not(.welcome-message):not(.welcome-message-simplified)'
    );
  }

  addWelcomeMessage() {
    if (this._hasPendingWelcome || !this.shouldShowWelcomeMessage()) return;
    this._hasPendingWelcome = true;

    this._welcomeTimer = setTimeout(() => {
      this._welcomeTimer = null;
      this._hasPendingWelcome = false;
      if (this.shouldShowWelcomeMessage()) {
        const isReturning =
          typeof localStorage !== 'undefined' &&
          Boolean(localStorage.getItem('assistme_last_visit'));
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('assistme_last_visit', Date.now().toString());
        }

        const { title: titleText, subtitle: subtitleText } = welcomeCopy({
          returning: isReturning,
        });

        const welcomeDiv = document.createElement('div');
        welcomeDiv.className =
          'message assistant-message welcome-message welcome-message-simplified';
        welcomeDiv.innerHTML = `
                    <div class="message-content">
                        <div class="welcome-title">${titleText}</div>
                        <div class="welcome-subtitle">${subtitleText}</div>
                        <div class="welcome-chips"></div>
                    </div>
                `;
        const chips = welcomeDiv.querySelector('.welcome-chips');
        WELCOME_ACTION_CHIPS.forEach(([iconClass, label, prompt]) => {
          chips?.appendChild(this.createWelcomeActionChip(iconClass, label, prompt));
        });
        this.appendToMessages(welcomeDiv);
        this.showContextAwareness();
        this.scrollEngine?.updateJumpAffordance?.();
      }
    }, 300);
  }

  createWelcomeActionChip(iconClass, label, prompt) {
    const button = document.createElement('button');
    button.setAttribute('type', 'button');
    button.type = 'button';
    button.className = 'welcome-action-chip';
    const icon = document.createElement('i');
    icon.className = iconClass;
    button.append(icon, document.createTextNode(` ${label}`));
    button.addEventListener('click', () => this.ask(prompt));
    return button;
  }

  // ── Detect Agentic Actions ──────────────────────

  detectAgenticAction(message) {
    for (const item of AGENTIC_PATTERNS) {
      if (item.pattern.test(message)) {
        return item;
      }
    }
    return null;
  }

  showAgenticChip(action) {
    this.setAgentComposerStatus('agentic');
    const chipEl = document.createElement('div');
    chipEl.className = 'chat-marker agentic-action-chip';
    chipEl.dataset.kind = 'tool';
    chipEl.setAttribute('role', 'status');

    const icon = document.createElement('span');
    icon.className = 'agentic-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = String(action?.icon || '⚡');

    const label = document.createElement('span');
    label.className = 'chat-marker-label agentic-label';
    label.textContent = `Agent: ${String(action?.label || 'Action')}`;

    const pulse = document.createElement('span');
    pulse.className = 'agentic-pulse';
    pulse.setAttribute('aria-hidden', 'true');

    chipEl.append(icon, label, pulse);
    this.appendToMessages(chipEl, { pin: false });

    // Remove after a few seconds
    setTimeout(() => chipEl.classList.add('fade-out'), 3000);
    setTimeout(() => {
      chipEl.remove();
      if (!this.isProcessing) this.setAgentComposerStatus('idle');
    }, 3500);
  }

  // ── Message Sending ──────────────────────

  startContactIntake() {
    this.dismissClearUndo();
    this.chatFind.close(false);
    if (this.isProcessing) this.stopGeneration();
    if (!this.isOpen) this.openWidget();
    this.dismissWelcomeMessage();
    this.pendingAttachments = [];
    this.renderAttachPreview();
    this.contactIntake = { step: 0, answers: {} };
    this.addMessage(
      `Let's put together a message. I'll ask five short questions, then show you what will be sent. You can cancel at any time.\n\n${CONTACT_QUESTIONS[0]}`,
      'assistant',
      { forceScroll: true }
    );
    this.elements.input?.focus({ preventScroll: true });
  }

  async handleContactIntakeInput(text) {
    const intake = this.contactIntake;
    if (!intake) return;
    this.addMessage(text, 'user');
    this.elements.input.value = '';
    this.autoResizeTextarea(this.elements.input);
    const command = text.trim().toLowerCase();
    if (command === 'cancel') {
      this.contactIntake = null;
      this.addMessage('Message cancelled. Nothing was sent.', 'assistant');
      return;
    }
    if (intake.step === CONTACT_FIELDS.length) {
      if (command === 'edit') {
        this.startContactIntake();
        return;
      }
      if (command !== 'send') {
        this.addMessage('Type “send” to submit, “edit” to start again, or “cancel”.', 'assistant');
        return;
      }
      this.isProcessing = true;
      this.setComposerBusy(true);
      try {
        const { topic, brief, timeline, name, email } = intake.answers;
        const result = await submitStoredForm('/api/contact', {
          confirmExternalNotification: true,
          name,
          email,
          subject: topic.slice(0, 200),
          message: `${brief}${timeline ? `\n\nTimeline / context: ${timeline}` : ''}`,
          website: '',
          ...getSubmissionContext({ source: 'chatbot_contact' }),
        });
        this.contactIntake = null;
        this.addMessage(result.message || 'Your message was saved successfully.', 'assistant');
      } catch (error) {
        this.addMessage(
          `${error.message || 'The message could not be saved.'} Your draft is still here. Type “send” to retry or “cancel”.`,
          'assistant'
        );
      } finally {
        this.isProcessing = false;
        this.setComposerBusy(false);
      }
      return;
    }

    const field = CONTACT_FIELDS[intake.step];
    const answer = text.trim();
    const maxLength = field === 'brief' ? 1600 : field === 'email' ? 200 : 180;
    if (answer.length > maxLength) {
      this.addMessage(
        `Please keep this answer under ${maxLength} characters. ${CONTACT_QUESTIONS[intake.step]}`,
        'assistant'
      );
      return;
    }
    if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(answer)) {
      this.addMessage(
        'That email address does not look complete. What address should he reply to?',
        'assistant'
      );
      return;
    }
    if (field === 'brief' && answer.length < 10) {
      this.addMessage(
        'A little more detail will help. What is the goal and what next step would you like?',
        'assistant'
      );
      return;
    }
    if (field !== 'timeline' && !answer) {
      this.addMessage(CONTACT_QUESTIONS[intake.step], 'assistant');
      return;
    }
    intake.answers[field] = field === 'timeline' && command === 'skip' ? '' : answer;
    intake.step += 1;
    if (intake.step < CONTACT_FIELDS.length) {
      this.addMessage(CONTACT_QUESTIONS[intake.step], 'assistant');
      return;
    }
    const { topic, brief, timeline, name, email } = intake.answers;
    this.addMessage(
      `Review your message:\n\nSubject: ${topic}\nMessage: ${brief}${timeline ? `\nTimeline / context: ${timeline}` : ''}\nFrom: ${name} <${email}>\n\nType “send” to submit, “edit” to start again, or “cancel”.`,
      'assistant'
    );
  }

  async handleSendMessage(turn = null) {
    if (this.readingFiles && !turn) return;
    if (this.isProcessing) {
      if (!turn && this.acceptsFollowup && !this.queuedTurn && this.composerHasDraft()) {
        this.queuedTurn = {
          text: this.normalizeInput(this.elements.input.value) || 'Describe the attached files.',
          attachments: [...this.pendingAttachments],
          auto: true,
        };
        this.setDraft('');
        this.elements.input.focus({ preventScroll: true });
      }
      return;
    }
    // Sending must dismiss dictation review — do not re-enter review via stopDictation(false)
    this._dictationWanted = false;
    this.dictationHoldActive = false;
    this.autoSendOnFinal = false;
    clearTimeout(this.dictationSendTimer);
    clearTimeout(this._dictationSilenceTimer);
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch {
        /* already stopped */
      }
    }
    this.isListening = false;
    this.dictationMode = 'idle';
    this.stopDictationWaveform();
    this.hideDictationDock();
    this.setDictationStatus('');
    this.updateVoiceButtonState();
    this.elements.inputWrapper?.classList.remove('dictating');
    this.elements.input?.classList.remove('dictating');

    if (this.isVoiceModeActive()) {
      this.addErrorMessage('End Voice Mode before sending a typed message.');
      return;
    }

    const imagesForTurn = turn?.attachments ?? [...this.pendingAttachments];
    const text =
      turn?.text ||
      this.normalizeInput(this.elements.input?.value) ||
      (imagesForTurn.length ? 'Describe the attached files.' : '');
    if (!text) return;

    if (this.contactIntake) {
      if (turn) return;
      await this.handleContactIntakeInput(text);
      return;
    }

    // Check rate limit first
    const remaining = this.getRemainingQueries();
    const localUtility = !imagesForTurn.length && answerLocalUtility(text);
    if (remaining <= 0 && !localUtility) {
      this.addErrorMessage(
        `You have reached the daily estimate of ${this.maxSessionMessages} free AI messages. Please try again later.`
      );
      this.updateRateLimitBadge();
      return;
    }

    if (text.length > MAX_CHAT_INPUT_LENGTH) {
      this.addErrorMessage(`Please keep messages under ${MAX_CHAT_INPUT_LENGTH} characters.`);
      return;
    }

    this.dismissWelcomeMessage();
    this.acceptsFollowup = !this.queuedTurn;
    this.isProcessing = true;
    this.setComposerBusy(true);
    this.lastUserMessage = text;
    this.retryCount = 0;
    this.currentTurn = { text, attachments: imagesForTurn };
    if (this.elements.rateStatus) this.elements.rateStatus.textContent = '';
    this.removeFollowupChips();
    this.closeWritingTools();
    this.closePlusMenu();
    appleSounds.playClick();

    // Add user message (attachments live inside the same bubble — no second card row)
    this.dismissClearUndo();
    this.chatFind.close(false);
    this.addMessage(text, 'user', { images: imagesForTurn, transcript: true });

    // A queued turn or replay must never consume a newer unsent draft.
    if (!turn) this.setDraft('');
    this.dictationBase = '';

    // Detect and show agentic action chip (real execution happens in ChatAPI)
    this._agenticChipShown = false;
    const agenticAction = !turn?.repeat && !localUtility && this.detectAgenticAction(text);
    if (agenticAction) {
      this.showAgenticChip(agenticAction);
      this._agenticChipShown = true;
    }

    // Show enhanced typing indicator
    this.showThinkingIndicator();

    const startTime = Date.now();
    let completed = false;

    try {
      if (this.chatAPI && typeof this.chatAPI.ask === 'function') {
        completed =
          (await this.streamAIResponse(text, startTime, false, {
            attachments: imagesForTurn,
            repeat: turn?.repeat,
          })) !== false;
      } else {
        await this.simulateTyping(this.getFallbackResponse(text), startTime);
        completed = true;
      }
    } catch (error) {
      if (error?.name === 'AbortError') {
        this.hideTypingIndicator();
        this._abortedLastAsk = true;
        return;
      }
      console.error('Error getting AI response:', error);
      this.hideTypingIndicator();
      const rateLimited = error?.code === 'RATE_LIMITED';
      const retryAfter = Number(error?.retryAfter) || 0;
      this.addErrorMessage(
        rateLimited
          ? `${error.message || 'You have sent too many requests.'}${
              retryAfter > 0 ? ` Try again in about ${retryAfter}s.` : ' Please wait a moment.'
            }`
          : "I'm having trouble connecting. Please try again in a moment."
      );
    } finally {
      this.activeAskController = null;
      this.isProcessing = false;
      this.setComposerBusy(false);
      this.setAgentComposerStatus('idle');
      if (completed && !this._abortedLastAsk) {
        this.messageCount++;
      } else if (!this._abortedLastAsk && !this.composerHasDraft()) {
        this.setDraft(text, imagesForTurn);
      }
      this.currentTurn = null;
      this._abortedLastAsk = false;
      this.updateRateLimitBadge();
      this.chatFind.refresh();
      this.finishFollowup(completed);
    }
  }

  getFocusableElements() {
    if (!this.elements.widget) return [];

    return Array.from(
      this.elements.widget.querySelectorAll(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter(element => element.offsetParent !== null || element === document.activeElement);
  }

  trapFocus(event) {
    const focusable = this.getFocusableElements();
    if (focusable.length === 0) {
      event.preventDefault();
      this.elements.widget?.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
      return;
    }

    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  normalizeInput(value) {
    if (!value || typeof value !== 'string') return '';
    return stripUnsafeControlCharacters(value).trim();
  }

  // ── Apple Intelligence streaming paint ──────────────────────

  paintStreamingContent(contentDiv, fullText) {
    // Keep a stable node during streaming so a selection survives later chunks.
    if (!contentDiv.firstChild) {
      const caret = document.createElement('span');
      caret.className = 'siri-stream-caret';
      caret.setAttribute('aria-hidden', 'true');
      contentDiv.append(document.createTextNode(''), caret);
    }
    const node = contentDiv.firstChild;
    node.appendData(fullText.slice(node.length));
    this.scrollEngine?.followLiveContent(this.getStreamingMessageEl(contentDiv));
  }

  async finalizeStreamingContent(contentDiv, fullText, response) {
    if (!contentDiv) return;

    const rendered = await markdownService.renderForChatAsync(fullText, {
      userPrompt: this.lastUserMessage || '',
    });
    contentDiv.innerHTML = rendered.html;
    recordTurn(contentDiv.closest('.message'), fullText);
    contentDiv.classList.add('siri-intelligence-text');
    markdownService.bindRichInteractions(contentDiv);

    if (response && (response.type === 'action' || response.source === 'agentic-action')) {
      contentDiv.closest('.message')?.classList.add('action-message');
      const badge = document.createElement('div');
      badge.className = 'action-badge';
      badge.innerHTML = `
            <span class="action-badge-icon">⚡</span>
            <span class="action-badge-text">ACTION EXECUTED</span>
          `;
      contentDiv.prepend(badge);

      if (!this._agenticChipShown) {
        const chipMeta = AGENTIC_CHIP_BY_ACTION[response.action] || {
          icon: '⚡',
          label: String(response.action || 'Action').slice(0, 80),
        };
        this.showAgenticChip(chipMeta);
      }
      this._agenticChipShown = false;

      // Viewing bar: refresh now and after smooth scroll settles
      this.showContextAwareness({ force: true });
      setTimeout(() => this.showContextAwareness({ force: true }), 450);
    } else if (
      response?.rag_context ||
      response?.vector_search ||
      response?.source === 'upstash_vector'
    ) {
      const citationBadge = document.createElement('div');
      citationBadge.className = 'vector-citation-badge';
      citationBadge.textContent = 'Portfolio context available';
      contentDiv.prepend(citationBadge);
    }

    if (window.Prism) {
      contentDiv.querySelectorAll('pre code').forEach(block => {
        window.Prism.highlightElement(block);
      });
    } else if (window.hljs) {
      contentDiv.querySelectorAll('pre code').forEach(block => {
        window.hljs.highlightElement(block);
      });
    }

    this.scrollEngine?.followLiveContent(this.getStreamingMessageEl(contentDiv));
  }

  getStreamingMessageEl(contentDiv) {
    return contentDiv?.closest?.('.message') || null;
  }

  schedulePinToBottom(options = {}) {
    this.scrollEngine?.scheduleFollow(options);
  }

  // ── Streaming AI Response ──────────────────────

  async streamAIResponse(userMessage, startTime, isRetry = false, askOptions = {}) {
    let fullText = '';
    let metadata = {};
    let messageDiv = null;
    let contentDiv = null;
    let paintFrame = 0;
    const cancelPaint = () => {
      if (paintFrame) cancelAnimationFrame(paintFrame);
      paintFrame = 0;
    };

    const ensureStreamBubble = () => {
      if (messageDiv) return;
      this.updateThinkingStage('streaming');
      messageDiv = document.createElement('div');
      messageDiv.className = 'message assistant-message streaming';
      contentDiv = document.createElement('div');
      contentDiv.className = 'message-content siri-intelligence-text';
      messageDiv.appendChild(contentDiv);
      this.hideTypingIndicator();
      this.appendToMessages(messageDiv, { pin: false });
    };

    try {
      this.scrollEngine?.onStreamStart();
      this.updateThinkingStage('generating');

      if (this.activeAskController) {
        try {
          this.activeAskController.abort();
        } catch {
          // ignore prior abort
        }
      }
      this.activeAskController = new AbortController();
      this.syncSendButtonState();
      const signal = this.activeAskController.signal;

      const response = await this.chatAPI.ask(userMessage, {
        signal,
        repeat: Boolean(askOptions.repeat),
        ephemeral: Boolean(askOptions.ephemeral),
        context: this.buildPageContextPayload(),
        session_id: this.chatAPI.sessionId,
        attachments: askOptions.attachments || [],
        onReset: () => {
          cancelPaint();
          fullText = '';
          contentDiv?.replaceChildren();
        },
        onChunk: chunk => {
          if (signal.aborted) return;
          if (!chunk) return;
          fullText += chunk;
          ensureStreamBubble();
          this.updateThinkingStage('streaming');
          if (!paintFrame) {
            paintFrame = requestAnimationFrame(() => {
              paintFrame = 0;
              if (!signal.aborted) this.paintStreamingContent(contentDiv, fullText);
            });
          }
        },
      });
      cancelPaint();
      signal.throwIfAborted();
      // A final frame can replace every earlier chunk.
      fullText = response?.answer || response?.content || fullText;

      if (fullText && this.chatAPI?.isUpstreamFailureText?.(fullText)) {
        messageDiv?.remove();
        messageDiv = null;
        contentDiv = null;
        fullText = '';
      }

      // Auto-retry on empty response (1 silent retry)
      if (!fullText && !isRetry) {
        messageDiv?.remove();
        messageDiv = null;
        contentDiv = null;
        this.retryCount++;
        this.showThinkingIndicator();
        await new Promise(r => setTimeout(r, 500));
        signal.throwIfAborted();
        return this.streamAIResponse(userMessage, startTime, true, askOptions);
      }

      // Final fallback for completely empty responses (after retry)
      if (!fullText) {
        const offline = askOptions.attachments?.length
          ? null
          : this.chatAPI?.basicQueryProcessing?.(userMessage);
        if (offline?.answer) {
          fullText = offline.answer;
          metadata.source = offline.source || 'assistme-portfolio';
          metadata.model = 'Offline AssistMe';
          metadata.category = offline.type || 'portfolio';
          this.updateStatusIndicator(
            typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'local'
          );
        } else {
          ensureStreamBubble();
          fullText = askOptions.attachments?.length
            ? 'I could not process the attached files. Please retry or ask a typed question.'
            : 'I could not reach the live AI service. I can still help with calculations, unit conversions, city clocks, and portfolio questions on this device.';
          metadata.error = true;
        }
      }

      if (fullText) {
        ensureStreamBubble();
        await this.finalizeStreamingContent(contentDiv, fullText, response);
        messageDiv.classList.remove('streaming');
      }

      if (messageDiv && !askOptions.ephemeral)
        messageDiv.assistmeTurn = {
          prompt: userMessage,
          attachments: askOptions.attachments || [],
        };

      // Extract metadata
      const runtime = Date.now() - startTime;
      const tokenEstimate =
        response?.metadata?.tokens ||
        response?.metadata?.tokens_estimate ||
        response?.tokens ||
        response?.tokens_estimate ||
        Math.ceil(fullText.length / 4);
      metadata = {
        ...metadata,
        source: metadata.source || response?.metadata?.source || response?.source || 'AI service',
        model: metadata.model || response?.metadata?.model || response?.model || 'OpenRouter',
        category: response?.metadata?.category || 'General',
        runtime: runtime,
        tokens: tokenEstimate,
        tokensEstimated: !response?.metadata?.tokens && !response?.tokens,
        tokensPerSecond:
          response?.metadata?.tokensPerSecond ||
          response?.metadata?.tokens_per_sec ||
          response?.tokensPerSecond ||
          response?.tokens_per_sec,
        cost:
          response?.metadata?.cost ??
          response?.metadata?.usage?.cost ??
          response?.cost ??
          response?.usage?.cost,
        byok: response?.metadata?.usage?.is_byok ?? response?.usage?.is_byok,
        upstreamCost:
          response?.metadata?.usage?.cost_details?.upstream_inference_cost ??
          response?.usage?.cost_details?.upstream_inference_cost,
        routingTask:
          response?.metadata?.routing_task ||
          response?.metadata?.routingTask ||
          response?.routing_task ||
          response?.routingTask,
        provider: response?.metadata?.provider || response?.provider,
        requestedModel:
          response?.metadata?.requested_model ||
          response?.metadata?.requestedModel ||
          response?.requested_model ||
          response?.requestedModel,
        finishReason:
          response?.metadata?.finish_reason ||
          response?.metadata?.finishReason ||
          response?.finish_reason ||
          response?.finishReason,
        knowledgeContext:
          response?.metadata?.knowledge_context ?? response?.knowledge_context ?? false,
        webTools: response?.metadata?.web_tools ?? response?.web_tools ?? false,
        webEngine: response?.metadata?.web_engine || response?.web_engine || '',
        liveGrounded:
          response?.metadata?.live_grounded ??
          response?.metadata?.liveGrounded ??
          response?.live_grounded ??
          false,
        sources: response?.metadata?.sources || response?.sources || [],
        liveSources:
          response?.metadata?.live_sources ??
          response?.metadata?.liveSources ??
          response?.live_sources ??
          0,
        generationId:
          response?.metadata?.generation_id ||
          response?.metadata?.generationId ||
          response?.generation_id ||
          response?.generationId ||
          '',
        retried: this.retryCount > 0,
      };

      if (String(metadata.source).toLowerCase() === 'openrouter')
        this.updateStatusIndicator('online');
      else if (metadata.model === 'edge-local') this.updateStatusIndicator('local');

      // Add condensed metadata
      this.addCondensedMetadata(messageDiv, contentDiv, metadata);

      // Show contextual follow-up chips
      this.showFollowupChips(fullText, userMessage);

      if (!metadata.error && metadata.source !== 'local-utility') {
        this.decrementRemainingQueries();
      }

      this.schedulePinToBottom();
      return !metadata.error;
    } catch (error) {
      if (
        error?.name === 'AbortError' ||
        error?.code === 'ABORT_ERR' ||
        (typeof DOMException !== 'undefined' &&
          error instanceof DOMException &&
          error.name === 'AbortError')
      ) {
        cancelPaint();
        this.hideTypingIndicator();
        if (fullText && contentDiv) {
          contentDiv.textContent = fullText;
          messageDiv.classList.remove('streaming');
          const note = document.createElement('span');
          note.className = 'chat-stopped';
          recordTurn(messageDiv, fullText + '\n[Stopped]');
          note.textContent = 'Stopped · Partial reply';
          contentDiv.append(document.createElement('br'), note);
        } else {
          messageDiv?.remove();
          if (this.currentTurn && !this.composerHasDraft()) {
            this.setDraft(this.currentTurn.text, this.currentTurn.attachments);
          }
        }
        throw error;
      }
      if (error?.code === 'RATE_LIMITED') {
        throw error;
      }
      if (error?.code === 'STREAM_INTERRUPTED') {
        messageDiv?.remove();
        this.hideTypingIndicator();
        this.addErrorMessage(
          this.composerHasDraft()
            ? 'The response was interrupted. Retry the previous message below.'
            : 'The response was interrupted. Your draft is ready to retry.'
        );
        return false;
      }
      console.error('Streaming error:', error);
      messageDiv?.classList.remove('streaming');
      if (!fullText && this.chatAPI?.basicQueryProcessing) {
        messageDiv?.remove();
        this.hideTypingIndicator();
        const offline = this.chatAPI.basicQueryProcessing(userMessage);
        const offlineText = offline?.answer || offline?.text || '';
        if (offlineText) {
          this.updateStatusIndicator(
            typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'local'
          );
          this.addMessage(offlineText, 'assistant', { transcript: true });
          this.showFollowupChips(offlineText);
          return true;
        }
      }

      if (!fullText) {
        messageDiv?.remove();
        this.addErrorMessage(
          this.composerHasDraft()
            ? 'The response was interrupted. Retry the previous message below.'
            : 'The response was interrupted. Your draft is ready to retry.'
        );
        return false;
      }

      if (!messageDiv) {
        messageDiv = document.createElement('div');
        messageDiv.className = 'message assistant-message';
        contentDiv = document.createElement('div');
        contentDiv.className = 'message-content siri-intelligence-text';
        messageDiv.appendChild(contentDiv);
        this.appendToMessages(messageDiv, { pin: 'if-following' });
      }

      contentDiv.textContent = fullText;
      this.addCondensedMetadata(messageDiv, contentDiv, {
        source: 'Neural API',
        model: 'Interrupted',
        category: 'Error',
        runtime: Date.now() - startTime,
        tokens: Math.ceil(fullText.length / 4),
        tokensEstimated: true,
        timestamp: new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }),
      });
      this.addErrorMessage('Partial response shown. Tap Retry for a complete response.');
      return false;
    } finally {
      cancelPaint();
      this.scrollEngine?.onStreamEnd();
    }
  }

  // ── Condensed Metadata (replaces verbose chips) ──────

  formatDetailedModelName(rawModel) {
    const raw = String(rawModel || '').trim();
    if (!raw || raw === 'AI') return 'AssistMe Intelligent Router';
    const lower = raw.toLowerCase();
    if (
      lower === 'edge-local' ||
      lower === 'local-fastapi' ||
      lower === 'offline assistme' ||
      lower === 'local intelligence' ||
      lower.includes('local')
    ) {
      return 'AssistMe Local Intelligence Engine';
    }
    if (lower.includes('nemotron-3-ultra')) return 'NVIDIA Nemotron 3 Ultra (550B)';
    if (lower.includes('nemotron-3.5-lightning')) return 'NVIDIA Nemotron 3.5 Lightning';
    if (lower.includes('gemma-4-31b')) return 'Google Gemma 4 (31B IT)';
    if (lower.includes('gemma-4-26b-a4b')) return 'Google Gemma 4 (26B A4B IT)';
    if (lower.includes('deepseek-r1')) return 'DeepSeek R1 (Reasoning)';
    if (lower.includes('deepseek-v3') || lower.includes('deepseek-chat')) return 'DeepSeek V3';
    if (lower.includes('qwen-2.5-coder')) return 'Qwen 2.5 Coder (32B)';
    if (lower.includes('llama-3.3')) return 'Meta Llama 3.3 (70B)';
    if (lower.includes('north-code')) return 'Cohere North Code';
    return raw.replace(/:free$/, '');
  }

  addCondensedMetadata(messageDiv, contentDiv, metadata) {
    const metaContainer = document.createElement('div');
    metaContainer.className = 'message-metadata-v2';
    if (metadata.generationId) {
      metaContainer.dataset.generationId = metadata.generationId;
    }

    // Determine query context (portfolio vs general)
    const userPrompt = String(messageDiv.assistmeTurn?.prompt || '');
    const contentText = String(contentDiv.textContent || '');
    const isPortfolioContext = Boolean(
      metadata.knowledgeContext ||
      /mangesh|raut|drexel|ioasiz|aramark|mangeshrautarchive|mangeshraut\.pro|portfolio/i.test(
        userPrompt + ' ' + contentText
      )
    );

    // Keep actions together; model details remain behind the disclosure.
    const primaryRow = document.createElement('div');
    primaryRow.className = 'meta-primary';

    // Retrieval indicates available evidence, not independent fact verification.
    if (metadata.liveGrounded || (metadata.liveSources && metadata.liveSources > 0)) {
      const groundedBadge = document.createElement('span');
      groundedBadge.className = 'meta-grounded-badge';
      groundedBadge.title = `Live search grounded (${metadata.liveSources || 1} sources)`;
      const globeIcon = document.createElement('i');
      globeIcon.className = 'fas fa-globe';
      groundedBadge.append(globeIcon, document.createTextNode(' Sources available'));
      primaryRow.appendChild(groundedBadge);
    } else if (isPortfolioContext) {
      const knowledgeBadge = document.createElement('span');
      knowledgeBadge.className = 'meta-knowledge-badge';
      knowledgeBadge.title = 'Uses information supplied by this portfolio';
      const bookIcon = document.createElement('i');
      bookIcon.className = 'fas fa-book-open';
      knowledgeBadge.append(bookIcon, document.createTextNode(' Portfolio context'));
      primaryRow.appendChild(knowledgeBadge);
    }

    // Retry badge
    if (metadata.retried) {
      const retryBadge = document.createElement('span');
      retryBadge.className = 'meta-retry-badge';
      retryBadge.textContent = '↻ retried';
      primaryRow.appendChild(retryBadge);
    }

    // Spacer
    const spacer = document.createElement('span');
    spacer.style.flex = '1';
    primaryRow.appendChild(spacer);

    // Action buttons
    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'meta-actions';

    const copyBtn = this.createActionButton('fa-copy', 'Copy', () => {
      this.copyText(contentDiv.textContent, copyBtn);
    });
    actionsDiv.appendChild(copyBtn);

    const regenBtn = this.createActionButton('fa-redo', 'Regenerate', () => {
      this.regenerateAssistantMessage(messageDiv);
    });
    if (messageDiv.assistmeTurn && !messageDiv.classList.contains('action-message')) {
      actionsDiv.appendChild(regenBtn);
    }

    const speakBtn = this.createActionButton('fa-volume-up', 'Read Aloud', () => {
      this.speakText(contentDiv.textContent, speakBtn);
    });
    actionsDiv.appendChild(speakBtn);

    // Expand/collapse button for details
    const detailBtn = this.createActionButton('fa-chevron-down', 'Details', () => {
      const details = metaContainer.querySelector('.meta-details');
      if (details) {
        const expanded = details.classList.toggle('expanded');
        details.hidden = !expanded;
        detailBtn.setAttribute('aria-expanded', String(expanded));
        const icon = detailBtn.querySelector('i');
        icon.className = details.classList.contains('expanded')
          ? 'fas fa-chevron-up'
          : 'fas fa-chevron-down';
        if (expanded) {
          setTimeout(() => {
            details.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }, 80);
        }
      }
    });
    detailBtn.setAttribute('aria-expanded', 'false');
    actionsDiv.appendChild(detailBtn);

    primaryRow.appendChild(actionsDiv);
    metaContainer.appendChild(primaryRow);

    // Details row (collapsed by default)
    const detailsRow = document.createElement('div');
    detailsRow.className = 'meta-details';
    detailsRow.hidden = true;

    const detailChips = [];

    if (metadata.model) {
      const fullModelName = this.formatDetailedModelName(metadata.model);
      detailChips.push(`Model: ${fullModelName}`);
    }

    if (metadata.finishReason === 'length') {
      detailChips.push('⚠️ Response limit reached — ask to continue');
    }

    detailChips.forEach(chipText => {
      const chip = document.createElement('span');
      chip.className = 'meta-detail-chip';
      chip.textContent = chipText;
      detailsRow.appendChild(chip);
    });

    if (Array.isArray(metadata.sources) && metadata.sources.length) {
      const sources = document.createElement('div');
      sources.className = 'meta-sources';
      const label = document.createElement('span');
      label.className = 'meta-sources-label';
      label.textContent = 'Sources ';
      sources.append(label);
      const seen = new Set();
      for (const source of metadata.sources.slice(0, 8)) {
        let url;
        try {
          url = new URL(source.url);
        } catch {
          continue;
        }
        if (url.protocol !== 'https:' || url.username || url.password || seen.has(url.href))
          continue;
        seen.add(url.href);
        const link = document.createElement('a');
        link.className = 'meta-sources-item';
        link.href = url.href;
        link.textContent = String(source.title || url.hostname).slice(0, 180);
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        sources.append(link, document.createTextNode(' '));
      }
      if (seen.size) {
        detailsRow.appendChild(sources);
        detailsRow.classList.add('has-sources');
      }
    } else if (isPortfolioContext) {
      const sources = document.createElement('div');
      sources.className = 'meta-sources';
      sources.innerHTML =
        '<span class="meta-sources-label">Sources</span> <span class="meta-sources-item">Portfolio site knowledge</span>';
      detailsRow.appendChild(sources);
      detailsRow.classList.add('has-sources');
    }

    metaContainer.appendChild(detailsRow);
    messageDiv.appendChild(metaContainer);
  }

  // ── Markdown Rendering ──────────────────────

  async renderMarkdown(text) {
    return markdownService.renderAsync(text);
  }

  // ── Fallback Typing (local mode) ──────────────────────

  async simulateTyping(text, startTime) {
    this.hideTypingIndicator();
    this.scrollEngine?.onStreamStart();

    const messageDiv = document.createElement('div');
    messageDiv.className = 'message assistant-message streaming';

    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';

    messageDiv.appendChild(contentDiv);
    this.appendToMessages(messageDiv, { pin: false });

    await new Promise(resolve => {
      let index = 0;
      const tick = () => {
        index += 1;
        contentDiv.textContent = text.substring(0, index) + '▊';
        this.scrollEngine?.followLiveContent(messageDiv);

        if (index >= text.length) {
          resolve();
          return;
        }

        setTimeout(tick, 20);
      };

      tick();
    });

    messageDiv.classList.remove('streaming');
    recordTurn(messageDiv, text);
    contentDiv.textContent = text;

    const metadata = {
      source: 'Local Intelligence',
      model: 'Portfolio RAG',
      category: 'Portfolio',
      runtime: Date.now() - startTime,
      tokens: Math.ceil(text.length / 4),
      tokensEstimated: true,
      timestamp: new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
    };

    this.addCondensedMetadata(messageDiv, contentDiv, metadata);
    this.showFollowupChips(text);
    this.decrementRemainingQueries();
    this.scrollEngine?.onStreamEnd();
  }

  // ── Chip helpers ──────────────────────

  createChip(icon, text, type) {
    const chip = document.createElement('span');
    chip.className = `meta-chip meta-chip-${type}`;
    chip.textContent = `${icon} ${text}`;
    return chip;
  }

  createActionButton(iconClass, title, onClick) {
    const btn = document.createElement('button');
    btn.setAttribute('type', 'button');
    btn.type = 'button';
    btn.className = 'msg-action-btn';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    const icon = document.createElement('i');
    icon.className = TRUSTED_ICON_CLASS.test(iconClass) ? `fas ${iconClass}` : 'fas fa-circle';
    icon.setAttribute('aria-hidden', 'true');
    btn.appendChild(icon);
    btn.onclick = e => {
      e.stopPropagation();
      onClick();
    };
    return btn;
  }

  escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  copyText(text, button) {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        const originalHTML = button.innerHTML;
        button.innerHTML = '<i class="fas fa-check"></i>';
        button.classList.add('success');
        setTimeout(() => {
          button.innerHTML = originalHTML;
          button.classList.remove('success');
        }, 2000);
      })
      .catch(err => {
        console.error('Copy failed:', err);
      });
  }

  speakText(text, button) {
    if (!('speechSynthesis' in window)) return;

    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      button.innerHTML = '<i class="fas fa-volume-up"></i>';
      button.classList.remove('speaking');
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    utterance.pitch = 1.02;
    utterance.volume = 0.85;

    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find(
        v =>
          v.lang.startsWith('en') &&
          (v.name.toLowerCase().includes('siri') ||
            v.name.toLowerCase().includes('natural') ||
            v.name.toLowerCase().includes('enhanced') ||
            v.name.toLowerCase().includes('premium'))
      ) ||
      voices.find(v => v.lang.startsWith('en-US')) ||
      voices.find(v => v.lang.startsWith('en'));

    if (preferred) utterance.voice = preferred;

    button.innerHTML = '<i class="fas fa-stop"></i>';
    button.classList.add('speaking');

    utterance.onend = () => {
      button.innerHTML = '<i class="fas fa-volume-up"></i>';
      button.classList.remove('speaking');
    };

    window.speechSynthesis.speak(utterance);
  }

  getFallbackResponse(message) {
    const lowerMessage = message.toLowerCase();

    if (
      lowerMessage.includes('ai') ||
      lowerMessage.includes('ml') ||
      lowerMessage.includes('machine learning')
    ) {
      return 'Mangesh has hands-on experience with Machine Learning and AI, including Real-Time Face Emotion Recognition with CNNs (published in IJFGCN), demand forecasting with LSTM models (TensorFlow), and building intelligent agentic systems with WebMCP and RAG architecture. His tech stack includes TensorFlow, Python, OpenCV, and modern LLM pipelines.';
    }
    if (lowerMessage.includes('skill') || lowerMessage.includes('technology')) {
      return 'Mangesh is proficient in Java, Python, Spring Boot, React, Angular, AWS, and Machine Learning. His expertise spans full-stack development, distributed microservices, and AI/ML engineering.';
    }
    if (lowerMessage.includes('experience') || lowerMessage.includes('work')) {
      return 'Mangesh was a Software Engineer at IoasiZ in Piscataway, NJ (Jul 2023 – Nov 2026), refactoring monoliths into Spring microservices and resolving 50+ critical bugs.';
    }
    if (lowerMessage.includes('project')) {
      return "Mangesh's key projects include this vanilla ESM + FastAPI portfolio (AssistMe), Gravity SaaS Agent, ai-ml-portfolio, HindAI, agent-console, and Real-Time Face Emotion Recognition. Visit the Projects section for live GitHub cards.";
    }
    if (lowerMessage.includes('education')) {
      return 'Mangesh holds a Master of Science in Computer Science from Drexel University (GPA 3.91/4.0) and a Bachelor of Engineering from Savitribai Phule Pune University (Distinction). He published research on Real-Time Face Emotion Recognition in IJFGCN.';
    }
    if (lowerMessage.includes('contact') || lowerMessage.includes('reach')) {
      return 'You can reach Mangesh at mbr63drexel@gmail.com / mbr63@drexel.edu, call at +91 727 681 9090 / +1 (609) 505-3500, or connect on LinkedIn (linkedin.com/in/mangeshraut71298). The Contact section below has a form too.';
    }
    return "I can help you learn about Mangesh's AI/ML expertise, projects, skills, experience, and education. Try asking something specific, or use the suggestion chips below!";
  }

  addMessage(text, role, options = {}) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role}-message`;
    if (options.transcript) recordTurn(messageDiv, text);
    messageDiv.dataset.messageId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const painted = this.elements.messages
      ? [...this.elements.messages.querySelectorAll(':scope > .message')].at(-1)
      : null;
    const previousRole = painted?.classList.contains('user-message')
      ? 'user'
      : painted?.classList.contains('assistant-message')
        ? 'assistant'
        : null;
    messageDiv.dataset.turnGap = transcriptTurnGap(previousRole, role);

    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    if (text) {
      contentDiv.textContent = text;
    }

    const images = Array.isArray(options.images) ? options.images : [];
    if (images.length) {
      messageDiv.classList.add('has-attachments');
      const thumbs = document.createElement('div');
      thumbs.className = 'attachment-thumbs';
      images.forEach((image, index) => {
        const card = this.createAttachmentCard(image, index, { removable: false });
        if (card) thumbs.appendChild(card);
      });
      contentDiv.appendChild(thumbs);
    }

    messageDiv.appendChild(contentDiv);
    // User turns: pin via beginUserTurn (anchors near top). Assistant: follow if reading.
    this.appendToMessages(messageDiv, {
      pin: options.forceScroll ? 'force' : role === 'user' ? false : 'if-following',
    });

    if (role === 'user') {
      this.scrollEngine?.beginUserTurn(messageDiv);
      // Re-pin after the message paints and any offline auto-reply starts
      requestAnimationFrame(() => {
        this.scrollEngine?.scrollTurnIntoView(messageDiv);
      });
    }

    return messageDiv;
  }

  addErrorMessage(text) {
    const messageDiv = document.createElement('div');
    messageDiv.className = 'message assistant-message error-message';

    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    contentDiv.textContent = text;
    messageDiv.appendChild(contentDiv);

    const failed = this.currentTurn;
    if (!failed) {
      this.appendToMessages(messageDiv);
      return;
    }
    const retryBtn = document.createElement('button');
    retryBtn.setAttribute('aria-label', 'Retry');
    retryBtn.type = 'button';
    retryBtn.className = 'chatbot-retry-btn';
    retryBtn.innerHTML = '<i class="fas fa-redo" aria-hidden="true"></i> Retry';
    retryBtn.onclick = e => {
      e.stopPropagation();
      if (this.isProcessing || this.contactIntake) return;
      messageDiv.remove();
      if (
        this.elements.input.value === failed.text &&
        this.pendingAttachments.length === failed.attachments.length &&
        this.pendingAttachments.every((file, index) => file === failed.attachments[index])
      )
        this.setDraft('');
      void this.handleSendMessage({ ...failed, repeat: true });
    };
    messageDiv.appendChild(retryBtn);

    this.appendToMessages(messageDiv, { pin: 'if-following' });
  }

  showFollowupChips(assistantText, userMessage = '') {
    this.removeFollowupChips();

    // Portfolio shortcuts should not interrupt unrelated general AI answers.
    if (
      !/\b(mangesh|portfolio|resume|projects?|skills?|experience|education|contact|changelog|travel|uses|monitor|this site|your work)\b/i.test(
        userMessage
      )
    )
      return;

    const topic = inferFollowupContext(userMessage);
    const ctx = topic === 'default' ? inferFollowupContext(assistantText) : topic;
    const chips = FOLLOWUP_CHIPS[ctx] || FOLLOWUP_CHIPS.default;

    const container = document.createElement('div');
    container.className = 'chatbot-followup-chips';
    container.setAttribute('role', 'group');
    container.setAttribute('aria-label', 'Follow-up suggestions');

    chips.forEach(label => {
      const btn = document.createElement('button');
      btn.setAttribute('type', 'button');
      btn.type = 'button';
      btn.className = 'followup-chip';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        this.removeFollowupChips();
        this.ask(normalizeFollowupPrompt(label) || label);
      });
      container.appendChild(btn);
    });

    this.appendToMessages(container);
  }

  removeFollowupChips() {
    this.elements.messages?.querySelectorAll('.chatbot-followup-chips').forEach(el => el.remove());
  }

  // ── Enhanced Thinking Indicator ─────────────────────────

  showThinkingIndicator() {
    this.hideTypingIndicator();
    this.setAgentComposerStatus('thinking');
    this._thinkingStartedAt = Date.now();
    const indicator = document.createElement('div');
    indicator.className = 'thinking-indicator rich-block-thinking';
    indicator.id = 'chatbot-typing-indicator';
    indicator.innerHTML = `
            <div class="thinking-content">
                <div class="thinking-brain">
                    <i class="fas fa-brain"></i>
                </div>
                <div class="thinking-text">
                    <span class="thinking-stage chat-text-shimmer" data-stage="thinking">Thinking</span>
                    <span class="thinking-dots"><span>.</span><span>.</span><span>.</span></span>
                </div>
                <div class="thinking-shimmer" aria-hidden="true">
                    <span class="thinking-shimmer-bar"></span>
                    <span class="thinking-shimmer-bar"></span>
                    <span class="thinking-shimmer-bar"></span>
                </div>
            </div>
        `;
    this.appendToMessages(indicator, { pin: false });
    this._thinkingTick = setInterval(() => {
      const stageEl = document.querySelector('#chatbot-typing-indicator .thinking-stage');
      if (!stageEl) return;
      const stage = stageEl.dataset.stage || 'thinking';
      const elapsed = Math.floor((Date.now() - (this._thinkingStartedAt || Date.now())) / 1000);
      stageEl.textContent = thinkingStageLabel(stage, elapsed);
    }, 1000);
  }

  updateThinkingStage(stage) {
    this.setAgentComposerStatus(stage);
    const indicator = document.getElementById('chatbot-typing-indicator');
    const stageEl = indicator?.querySelector('.thinking-stage');
    const iconEl = indicator?.querySelector('.thinking-brain i');
    const shimmer = indicator?.querySelector('.thinking-shimmer');
    if (stageEl) {
      const stages = {
        thinking: { icon: 'fas fa-brain' },
        generating: { icon: 'fas fa-wand-magic-sparkles' },
        streaming: { icon: 'fas fa-bolt' },
      };
      const s = stages[stage] || stages.thinking;
      stageEl.dataset.stage = stage;
      const elapsed = Math.floor((Date.now() - (this._thinkingStartedAt || Date.now())) / 1000);
      stageEl.textContent = thinkingStageLabel(stage, elapsed);
      stageEl.classList.add('chat-text-shimmer');
      if (iconEl) iconEl.className = s.icon;
      indicator?.classList.toggle('rich-block-thinking--streaming', stage === 'streaming');
      shimmer?.setAttribute('data-stage', stage);
    }
  }

  hideTypingIndicator() {
    if (this._thinkingTick) {
      clearInterval(this._thinkingTick);
      this._thinkingTick = null;
    }
    const indicator = document.getElementById('chatbot-typing-indicator');
    if (!indicator) {
      if (!this.isProcessing) this.setAgentComposerStatus('idle');
      return;
    }
    const wasFollowing = this.scrollEngine?.isFollowing();
    indicator.remove();
    if (!this.isProcessing) this.setAgentComposerStatus('idle');
    if (wasFollowing) {
      this.scrollEngine?.followLiveContent(
        this.elements.messages?.querySelector('.user-message:last-of-type')
      );
    }
  }

  appendToMessages(node, { pin = 'if-following' } = {}) {
    if (!node) return;
    this.scrollEngine?.insertNode(node);
    this.scrollEngine?.afterInsert(pin);
  }

  scrollToBottom(options = {}) {
    this.scrollEngine?.jumpToLatest({ announce: false, ...options });
  }

  async handleVoiceInput(_event) {
    // Voice Mode active → interrupt (ChatGPT-style barge-in)
    if (this.isVoiceModeActive()) {
      await this.voiceMode.interrupt();
      return;
    }

    // Active legacy live session → stop
    if (this.isRealtimeVoiceActive()) {
      await this.toggleRealtimeVoice();
      return;
    }

    // Mic is dictation-only. Voice Mode lives under + menu.
    if (this.isListening || this.dictationMode === 'listening') {
      this.dictationHoldActive = false;
      this.stopDictation(false);
      return;
    }

    if (this.dictationMode === 'review') {
      // Second tap while reviewing continues dictation
      this.startDictation({ hold: false, autoSend: false });
      return;
    }

    this.startDictation({ hold: false, autoSend: false });
  }

  bindDictationHold() {
    const btn = this.elements.voiceBtn;
    if (!btn || btn.dataset.dictationHoldBound === '1') return;
    btn.dataset.dictationHoldBound = '1';

    const HOLD_MS = 220;
    let holdTimer = 0;
    let holdStarted = false;

    const clearHoldTimer = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = 0;
      }
    };

    const endHold = event => {
      clearHoldTimer();
      if (!holdStarted) return;
      holdStarted = false;
      this._dictationIgnoreClick = true;
      this.dictationHoldActive = false;
      if (this.dictationPointerId != null && btn.hasPointerCapture?.(this.dictationPointerId)) {
        try {
          btn.releasePointerCapture(this.dictationPointerId);
        } catch {
          // ignore
        }
      }
      this.dictationPointerId = null;
      if (this.isListening || this.dictationMode === 'listening') {
        this.stopDictation(false);
      }
      event?.preventDefault?.();
    };

    btn.addEventListener('pointerdown', event => {
      if (event.button != null && event.button !== 0) return;
      if (this.isRealtimeVoiceActive() || this.isVoiceModeActive() || this.isProcessing) return;
      event.stopPropagation();
      this.dictationPointerId = event.pointerId;
      clearHoldTimer();
      holdStarted = false;
      holdTimer = window.setTimeout(() => {
        holdStarted = true;
        this._dictationIgnoreClick = true;
        try {
          btn.setPointerCapture?.(event.pointerId);
        } catch {
          // ignore
        }
        if (this.isListening) return;
        this.startDictation({ hold: true, autoSend: false });
        this.setDictationDockLabel('Hold to talk');
      }, HOLD_MS);
    });

    btn.addEventListener('pointerup', event => {
      event.stopPropagation();
      endHold(event);
    });
    btn.addEventListener('pointercancel', endHold);
    btn.addEventListener('pointerleave', event => {
      if (holdStarted) endHold(event);
      else clearHoldTimer();
    });
  }

  // ── Apple Intelligence: Conversation Summary (WWDC26) ──────────

  countUserMessages() {
    const root = this.elements.messages;
    if (!root) return this.messageCount || 0;
    return root.querySelectorAll('.message.user-message, .user-message').length;
  }

  summarizeConversation() {
    if (this.isProcessing) return;

    if (this.getRemainingQueries() <= 0) {
      this.updateRateLimitBadge();
      return;
    }
    if (this.countUserMessages() === 0 && this.messageCount === 0) {
      this.addMessage(
        'There is nothing to summarize yet — ask me something first, then I can recap the conversation.',
        'assistant'
      );
      return;
    }

    void this.runEphemeralAssistantTurn(
      'Summarize our conversation so far in 3 short bullet points. Do not invent details that were not discussed.'
    );
  }

  async runEphemeralAssistantTurn(prompt) {
    if (this.isProcessing || !prompt) return;
    if (!this.chatAPI || typeof this.chatAPI.ask !== 'function') {
      this.addErrorMessage('AssistMe is not ready yet. Try again in a moment.');
      return;
    }

    this.isProcessing = true;
    this.setComposerBusy(true);
    this.removeFollowupChips();
    this.showThinkingIndicator();
    const startTime = Date.now();
    try {
      await this.streamAIResponse(prompt, startTime, false, { ephemeral: true });
    } catch (error) {
      if (error?.name !== 'AbortError') {
        console.error('Ephemeral turn failed:', error);
        this.addErrorMessage('Could not complete that request. Please try again.');
      }
    } finally {
      this.activeAskController = null;
      this.isProcessing = false;
      this.setComposerBusy(false);
      this.setAgentComposerStatus('idle');
      this.updateRateLimitBadge();
    }
  }

  regenerateAssistantMessage(messageDiv) {
    const turn = messageDiv.assistmeTurn;
    if (this.isProcessing || this.contactIntake || !turn?.prompt) return;
    // A replay is a new turn. Keep later messages and any draft intact.
    void this.handleSendMessage({ text: turn.prompt, attachments: turn.attachments, repeat: true });
  }

  // ── Composer Plus menu (InputGroup pattern) ──────────────────

  togglePlusMenu() {
    const existing = this.elements.widget?.querySelector('.composer-plus-popover');
    if (existing) {
      this.closePlusMenu();
      return;
    }

    this.closeWritingTools();

    const popover = document.createElement('div');
    popover.className = 'composer-plus-popover';
    popover.setAttribute('role', 'menu');
    popover.setAttribute('aria-label', 'Add to message');

    const items = [
      {
        icon: 'fa-paperclip',
        label: 'Attach files',
        onSelect: () => this.elements.attachInput?.click(),
      },
      {
        icon: 'fa-pen-nib',
        label: 'Writing Tools',
        onSelect: () => this.toggleWritingTools(),
      },
      ...(this.voiceModeAvailable
        ? [
            {
              icon: 'fa-headset',
              label: this.isVoiceModeActive() ? 'End Voice Mode' : 'Voice Mode',
              onSelect: () => this.toggleVoiceMode(),
            },
          ]
        : []),
      {
        icon: 'fa-wand-magic-sparkles',
        label: 'Summarize chat',
        onSelect: () => this.summarizeConversation(),
      },
      {
        icon: 'fa-magnifying-glass',
        label: 'Find in chat',
        onSelect: () => this.chatFind.open(),
      },
      {
        icon: 'fa-download',
        label: 'Download chat (.txt)',
        disabled: !previousPrompts(this.elements.messages).length,
        onSelect: () => {
          downloadChat(this.elements.messages);
          this.elements.plusBtn.focus({ preventScroll: true });
        },
      },
    ];

    items.forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'composer-plus-option';
      btn.disabled = Boolean(item.disabled);
      btn.setAttribute('role', 'menuitem');
      const icon = document.createElement('i');
      icon.className = TRUSTED_ICON_CLASS.test(item.icon) ? `fas ${item.icon}` : 'fas fa-circle';
      icon.setAttribute('aria-hidden', 'true');
      btn.append(icon, document.createTextNode(` ${item.label}`));
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        this.closePlusMenu();
        item.onSelect();
      });
      popover.appendChild(btn);
    });

    const buttons = Array.from(popover.querySelectorAll('button:enabled'));
    popover.addEventListener('keydown', event => {
      const index = buttons.indexOf(event.target);
      const positions = {
        Home: 0,
        End: buttons.length - 1,
        ArrowDown: (index + 1) % buttons.length,
        ArrowUp: (index + buttons.length - 1) % buttons.length,
      };
      if (!Object.hasOwn(positions, event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      buttons[positions[event.key]].focus();
    });
    this.elements.form?.appendChild(popover);
    const header = this.elements.widget.querySelector('.chatbot-header');
    const available =
      this.elements.form.getBoundingClientRect().top - header.getBoundingClientRect().bottom - 12;
    popover.style.maxHeight = Math.max(56, available) + 'px';
    this.elements.plusBtn?.setAttribute('aria-expanded', 'true');
    buttons[0]?.focus({ preventScroll: true });
  }

  closePlusMenu() {
    this.elements.widget?.querySelectorAll('.composer-plus-popover').forEach(el => el.remove());
    this.elements.plusBtn?.setAttribute('aria-expanded', 'false');
  }

  // ── Apple Intelligence: Writing Tools (WWDC26) ──────────────────

  toggleWritingTools() {
    const existing = this.elements.widget?.querySelector('.writing-tools-popover');
    if (existing) {
      this.closeWritingTools();
      return;
    }

    this.closePlusMenu();

    const popover = document.createElement('div');
    popover.className = 'writing-tools-popover';
    popover.setAttribute('role', 'menu');
    popover.setAttribute('aria-label', 'Writing Tools');

    const title = document.createElement('div');
    title.className = 'writing-tools-title';
    title.innerHTML = '<i class="fas fa-wand-magic-sparkles" aria-hidden="true"></i> Writing Tools';
    popover.appendChild(title);

    const subtitle = document.createElement('p');
    subtitle.className = 'writing-tools-subtitle';
    subtitle.textContent = 'Polish the draft in your composer';
    popover.appendChild(subtitle);

    WRITING_TOOLS.forEach(tool => {
      const btn = document.createElement('button');
      btn.setAttribute('type', 'button');
      btn.type = 'button';
      btn.className = 'writing-tool-option';
      btn.setAttribute('role', 'menuitem');
      const icon = document.createElement('i');
      icon.className = TRUSTED_ICON_CLASS.test(tool.icon) ? `fas ${tool.icon}` : 'fas fa-circle';
      icon.setAttribute('aria-hidden', 'true');
      const copy = document.createElement('span');
      copy.className = 'writing-tool-copy';
      const label = document.createElement('span');
      label.className = 'writing-tool-label';
      label.textContent = tool.label;
      const hint = document.createElement('span');
      hint.className = 'writing-tool-hint';
      hint.textContent = tool.hint || '';
      copy.append(label, hint);
      btn.append(icon, copy);
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        this.applyWritingTool(tool);
      });
      popover.appendChild(btn);
    });

    this.elements.form?.appendChild(popover);
  }

  closeWritingTools() {
    this.elements.widget?.querySelectorAll('.writing-tools-popover').forEach(el => el.remove());
  }

  async applyWritingTool(tool) {
    const draft = this.normalizeInput(this.elements.input?.value);
    this.closeWritingTools();

    const setToolStatus = message => {
      if (this.elements.rateStatus) this.elements.rateStatus.textContent = message || '';
    };

    if (!draft) {
      setToolStatus('Type a message first, then pick a Writing Tool.');
      this.elements.input?.focus();
      return;
    }

    if (!this.chatAPI || typeof this.chatAPI.ask !== 'function') {
      setToolStatus('Writing Tools need the AI connection.');
      return;
    }

    if (this.getRemainingQueries() <= 0) {
      setToolStatus('Daily free-message estimate reached.');
      return;
    }

    if (this.isProcessing) {
      setToolStatus('Wait for this reply to finish before using Writing Tools.');
      return;
    }
    setToolStatus(`${tool.label}…`);
    this.isProcessing = true;
    this.setComposerBusy(true);

    try {
      const response = await this.chatAPI.ask(`${tool.instruction}\n\n"${draft}"`, {
        ephemeral: true,
        context: this.buildPageContextPayload(),
        session_id: this.chatAPI.sessionId,
      });
      const rewritten = this.normalizeInput(response?.answer || response?.content || '')
        .replace(/^["'\u201c]+/, '')
        .replace(/["'\u201d]+$/, '');

      if (rewritten) {
        this.decrementRemainingQueries();
        if (this.normalizeInput(this.elements.input.value) !== draft) {
          setToolStatus('Kept your newer draft.');
          return;
        }
        this.elements.input.value = rewritten;
        this.autoResizeTextarea(this.elements.input);
        setToolStatus(`${tool.label} applied — review and send.`);
      } else {
        setToolStatus('Writing Tools returned nothing. Try again.');
      }
    } catch (error) {
      console.warn('Writing Tools failed:', error);
      setToolStatus(
        error?.code === 'RATE_LIMITED'
          ? 'Too many requests — give it a moment.'
          : 'Writing Tools hit a snag. Try again.'
      );
    } finally {
      this.isProcessing = false;
      this.setComposerBusy(false);
      if (this.isOpen) this.elements.input?.focus({ preventScroll: true });
    }
  }

  async handleAttachFiles(files) {
    if (!files.length || this.readingFiles || this.contactIntake) return;
    this.dismissClearUndo();
    this.promptCursor = null;
    this.readingFiles = true;
    this.syncSendButtonState();
    try {
      await this.prepareAttachments(files);
    } catch {
      if (this.elements.rateStatus)
        this.elements.rateStatus.textContent = 'Could not read this file.';
    } finally {
      this.readingFiles = false;
      this.syncSendButtonState();
      this.syncComposerHeight();
    }
  }

  async prepareAttachments(files) {
    const available = Math.max(0, 2 - this.pendingAttachments.length);
    let attachmentError = files.length > available ? 'Attach up to two files per message.' : '';
    const next = [];
    for (const file of files.slice(0, available)) {
      const mime =
        file.type ||
        {
          txt: 'text/plain',
          md: 'text/markdown',
          csv: 'text/csv',
          json: 'application/json',
          wav: 'audio/wav',
          mp3: 'audio/mpeg',
          mp4: 'video/mp4',
          webm: 'video/webm',
          pdf: 'application/pdf',
        }[file.name.split('.').pop().toLowerCase()];
      const kind = mime?.startsWith('image/')
        ? 'image'
        : mime?.startsWith('audio/')
          ? 'audio'
          : mime?.startsWith('video/')
            ? 'video'
            : 'file';
      if (
        !/^(image\/(png|jpeg|webp|gif)|audio\/(wav|x-wav|mpeg|ogg|flac|aac|mp4)|video\/(mp4|webm|mpeg|quicktime)|application\/(pdf|json)|text\/(plain|markdown|csv))$/.test(
          mime || ''
        )
      ) {
        attachmentError = 'Choose an image, WAV/MP3, MP4/WebM, PDF, or text file.';
        continue;
      }
      const maxSize =
        kind === 'image'
          ? 1_200_000
          : kind === 'file' && mime !== 'application/pdf'
            ? 75_000
            : 3_000_000;
      if (file.size > maxSize) {
        attachmentError = `${file.name} is too large. Limit: ${Math.round(maxSize / 1000)} KB.`;
        continue;
      }
      if (
        kind === 'image' &&
        typeof globalThis.createImageBitmap === 'function' &&
        !(await decodeImageBitmap(file))
      ) {
        attachmentError = 'Image could not be decoded.';
        continue;
      }
      const src = await this.readFileAsDataUrl(new Blob([file], { type: mime }));
      if (src) next.push({ src, name: file.name, kind });
    }
    if (this.contactIntake) return;
    this.pendingAttachments.push(...next);
    this.renderAttachPreview();
    const count = this.pendingAttachments.length;
    if (this.elements.rateStatus)
      this.elements.rateStatus.textContent =
        attachmentError || `${count} file${count === 1 ? '' : 's'} attached`;
  }

  readFileAsDataUrl(file) {
    return new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  }

  createAttachmentCard(image, index, { removable = false } = {}) {
    const src = imageSrc(image);
    if (!src) return null;

    const figure = document.createElement('figure');
    figure.className = 'chat-attachment';

    const kind = image?.kind || 'image';
    if (kind === 'image') {
      const img = document.createElement('img');
      img.src = src;
      img.alt = imageDisplayName(image, index);
      img.loading = 'lazy';
      figure.appendChild(img);
    } else {
      const icon = document.createElement('i');
      icon.className = `fas ${kind === 'audio' ? 'fa-file-audio' : kind === 'video' ? 'fa-file-video' : 'fa-file-lines'}`;
      icon.setAttribute('aria-hidden', 'true');
      figure.appendChild(icon);
    }

    const caption = document.createElement('figcaption');
    caption.className = 'chat-attachment-meta';
    const name = document.createElement('span');
    name.className = 'chat-attachment-name';
    name.textContent = imageDisplayName(image, index);
    caption.appendChild(name);

    if (removable) {
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'chat-attachment-remove';
      removeBtn.textContent = 'Remove';
      removeBtn.setAttribute('aria-label', `Remove attachment ${imageDisplayName(image, index)}`);
      removeBtn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        this.pendingAttachments = (this.pendingAttachments || []).filter((_, i) => i !== index);
        this.renderAttachPreview();
        this.syncSendButtonState();
        if (this.elements.rateStatus && !this.pendingAttachments.length) {
          this.elements.rateStatus.textContent = '';
        }
      });
      caption.appendChild(removeBtn);
    }

    figure.appendChild(caption);
    return figure;
  }

  renderAttachPreview() {
    const wrapper = this.elements.form;
    wrapper?.querySelectorAll('.chatbot-attach-preview').forEach(el => el.remove());
    if (!this.pendingAttachments?.length || !wrapper) return;
    const bar = document.createElement('div');
    bar.className = 'chatbot-attach-preview';
    this.pendingAttachments.forEach((image, index) => {
      const card = this.createAttachmentCard(image, index, { removable: true });
      if (card) bar.appendChild(card);
    });
    wrapper.insertBefore(bar, this.elements.inputWrapper);
  }

  // ── Siri AI: On-Screen Awareness (WWDC26) ───────────────────────

  getVisibleSectionContext() {
    const viewportMid = window.innerHeight / 2;
    for (const [sectionId, context] of Object.entries(SECTION_CONTEXT_PROMPTS)) {
      const section = document.getElementById(sectionId);
      if (!section) continue;
      const rect = section.getBoundingClientRect();
      if (rect.top <= viewportMid && rect.bottom >= viewportMid) {
        return { sectionId, label: context[0], prompt: context[1] };
      }
    }

    // Fallback when hash targets a section that isn't centered yet (e.g. mid-smooth-scroll)
    const hashId = String(window.location.hash || '')
      .replace(/^#/, '')
      .trim();
    if (hashId && SECTION_CONTEXT_PROMPTS[hashId]) {
      const [label, prompt] = SECTION_CONTEXT_PROMPTS[hashId];
      return { sectionId: hashId, label, prompt };
    }

    return null;
  }

  buildPageContextPayload() {
    const pageCtx = this.getVisibleSectionContext();
    const projects = [];
    for (const element of document.querySelectorAll('[data-project-title], .project-card h3')) {
      const title = (element.getAttribute('data-project-title') || element.textContent || '')
        .trim()
        .slice(0, 80);
      if (title && !projects.some(p => p.title === title)) projects.push({ title });
      if (projects.length === 6) break;
    }

    const blogArticles = [];
    for (const element of document.querySelectorAll(
      '.blog-card h3, [data-blog-title], .blog-article-card h4'
    )) {
      const title = (element.getAttribute('data-blog-title') || element.textContent || '')
        .trim()
        .slice(0, 90);
      if (title && !blogArticles.includes(title)) blogArticles.push(title);
      if (blogArticles.length === 6) break;
    }

    const musicTrackEl = document.querySelector('#home .track-name, #track-name');
    const musicArtistEl = document.querySelector('#home .artist-name, #artist-name');
    const musicStatusEl = document.querySelector('#home #status-text, #status-text');
    const currentMusic = musicTrackEl?.textContent?.trim()
      ? {
          track: musicTrackEl.textContent.trim(),
          artist: musicArtistEl?.textContent?.trim() || '',
          status: musicStatusEl?.textContent?.trim() || 'Listening',
        }
      : null;

    return {
      currentSection: pageCtx?.label || pageCtx?.sectionId || '',
      sectionId: pageCtx?.sectionId || '',
      pagePath: typeof location !== 'undefined' ? location.pathname : '',
      pageTitle: typeof document !== 'undefined' ? document.title : '',
      visibleProjects: projects,
      visibleBlogArticles: blogArticles,
      gameAvailable: Boolean(document.getElementById('debug-runner-section')),
      currentMusic,
    };
  }

  updateViewingBar(context) {
    const bar = document.getElementById('chatbot-viewing-bar');
    if (!bar) return;

    const labelEl = bar.querySelector('[data-viewing-label]');
    if (!context?.label) {
      bar.hidden = true;
      bar.onclick = null;
      if (labelEl) labelEl.textContent = '—';
      return;
    }

    if (labelEl) labelEl.textContent = context.label;
    bar.hidden = false;
    bar.title = `Ask about ${context.label}`;
    bar.onclick = () => {
      if (context.prompt) this.ask(context.prompt);
    };
  }

  showContextAwareness({ force = false } = {}) {
    const context = this.getVisibleSectionContext();
    this.updateViewingBar(context);

    if (!force && context && context.sectionId === this.lastContextSectionId) return;
    this.lastContextSectionId = context?.sectionId || null;

    // Viewing lives in the fixed header bar — remove leftover in-message chips.
    this.elements.messages?.querySelectorAll('.context-aware-chip').forEach(el => el.remove());
  }

  /**
   * Public method to programmatically ask a question
   * Used by welcome action chips and external integrations
   */
  ask(question) {
    if (!question || typeof question !== 'string') return;

    if (!this.isOpen) {
      this.openWidget();
    }

    if (this.isProcessing || this.contactIntake) return;
    void this.handleSendMessage({ text: question, attachments: [] });
  }
}

// Initialize chatbot once — avoid wiping an open session if this module is
// dynamically imported again (lazy bootstrap / HMR / second import()).
function initAppleIntelligenceChatbot() {
  if (window.appleIntelligenceChatbot) return window.appleIntelligenceChatbot;
  window.appleIntelligenceChatbot = new AppleIntelligenceChatbot();
  return window.appleIntelligenceChatbot;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAppleIntelligenceChatbot, { once: true });
} else {
  initAppleIntelligenceChatbot();
}

export default AppleIntelligenceChatbot;
export { initAppleIntelligenceChatbot };
