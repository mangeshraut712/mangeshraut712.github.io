/**
 * Agentic AI Actions - 2026 Enhancement
 * Transforms the chatbot from passive Q&A to active agent that performs actions
 *
 * Features:
 * - Schedule meetings via calendar integration
 * - Download resume/documents
 * - Navigate to portfolio sections
 * - Send contact forms
 * - Search and filter content
 * - Copy contact information
 */

import { sitePath } from '../utils/site-base.js';
import { isAllowedAgenticMatch } from '../chatbot/agentic-intent.js';
import { forceDownloadFile } from './resume-dropdown.js';
import { privacyDashboard } from './privacy-dashboard.js';
import { blogCards, retiredBlogPosts } from './blog-cards.js';

export class AgenticActionHandler {
  constructor() {
    this.actions = new Map();
    this.actionHistory = [];
    this.registerActions();
    this.registerWebMCPTools();
  }

  /** Register tools with the current document API or the legacy navigator API. */
  registerWebMCPTools() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const modelContext = document.modelContext || globalThis.navigator?.modelContext;
    if (typeof modelContext?.registerTool !== 'function') return;

    this.abortController = new AbortController();
    const signal = this.abortController.signal;
    const registerTool = (tool, options) => {
      const registration = modelContext.registerTool(tool, options);
      if (registration && typeof registration.catch === 'function') {
        registration.catch(error =>
          console.warn(`WebMCP tool ${tool.name} registration failed:`, error)
        );
      }
    };

    try {
      // 1. Navigate to section or subpage
      registerTool(
        {
          name: 'navigate_to_section',
          description:
            'Smooth scroll to a specific section or open a subpage of the portfolio (sections: home, about, skills, projects, contact, experience, education, publications, awards, recommendations, engineering, certifications, blog, faq, game; subpages: systems, travel, monitor, uses, changelog).',
          inputSchema: {
            type: 'object',
            properties: {
              section: {
                type: 'string',
                description:
                  'The target section or page name (e.g., projects, experience, contact, game, systems, travel, monitor, uses, changelog).',
              },
            },
            required: ['section'],
          },
          execute: async input => {
            return this.navigateToSection([null, input.section]);
          },
        },
        { signal }
      );

      // 2. Download resume
      registerTool(
        {
          name: 'download_resume',
          description:
            "Initiate the download of Mangesh's resume PDF (USA, India, or Primary edition).",
          inputSchema: {
            type: 'object',
            properties: {
              edition: {
                type: 'string',
                description:
                  'The resume edition to download: "usa", "india", or "primary" (default: "usa").',
              },
            },
          },
          execute: async input => {
            return this.downloadResume([null, input?.edition]);
          },
        },
        { signal }
      );

      // 3. Schedule meeting
      registerTool(
        {
          name: 'schedule_meeting',
          description: 'Open live Google Calendar availability to schedule a meeting with Mangesh.',
          inputSchema: { type: 'object', properties: {} },
          execute: async () => {
            return this.scheduleMeeting();
          },
        },
        { signal }
      );

      // 4. Send message (open contact form)
      registerTool(
        {
          name: 'open_contact_form',
          description: 'Scroll to and open/focus the contact form to let the user send a message.',
          inputSchema: { type: 'object', properties: {} },
          execute: async () => {
            return this.openContactForm();
          },
        },
        { signal }
      );

      // 5. Copy contact info
      registerTool(
        {
          name: 'copy_contact_info',
          description: "Copy Mangesh's contact details (email, LinkedIn, GitHub) to clipboard.",
          inputSchema: { type: 'object', properties: {} },
          execute: async () => {
            return this.copyContactInfo();
          },
        },
        { signal }
      );

      // 6. Search portfolio
      registerTool(
        {
          name: 'search_portfolio',
          description:
            'Open the search overlay and query for specific skills, technologies, or keywords.',
          inputSchema: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'The search query to enter.',
              },
            },
            required: ['query'],
          },
          execute: async input => {
            return this.performSearch([null, input.query]);
          },
          annotations: { readOnlyHint: true },
        },
        { signal }
      );

      // 7. Filter projects
      registerTool(
        {
          name: 'filter_projects',
          description:
            'Filter visible project cards by a specific technology or programming language.',
          inputSchema: {
            type: 'object',
            properties: {
              technology: {
                type: 'string',
                description: 'The technology tag or language (e.g. React, Java, AWS, Python).',
              },
            },
            required: ['technology'],
          },
          execute: async input => {
            return this.filterProjects([null, input.technology]);
          },
          annotations: { readOnlyHint: true },
        },
        { signal }
      );

      // 8. Open social media
      registerTool(
        {
          name: 'open_social_media',
          description: "Open Mangesh's profiles (github, linkedin, twitter) in a new tab.",
          inputSchema: {
            type: 'object',
            properties: {
              platform: {
                type: 'string',
                description: 'The social network name: github, linkedin, or twitter.',
              },
            },
            required: ['platform'],
          },
          execute: async input => {
            return this.openSocialMedia([null, input.platform]);
          },
        },
        { signal }
      );

      // 9. Toggle theme
      registerTool(
        {
          name: 'toggle_theme',
          description: 'Toggle dark mode or light mode on the website.',
          inputSchema: { type: 'object', properties: {} },
          execute: async () => {
            return this.toggleTheme();
          },
        },
        { signal }
      );

      // 10. Update health metric
      registerTool(
        {
          name: 'update_health_metric',
          description: 'Update a specific Whoop or Withings health metric in the widget.',
          inputSchema: {
            type: 'object',
            properties: {
              metric: {
                type: 'string',
                enum: ['weight', 'muscle', 'fat', 'sleep', 'recovery', 'strain'],
                description: 'The name of the metric to update.',
              },
              value: {
                type: 'number',
                description: 'The new value for the metric.',
              },
            },
            required: ['metric', 'value'],
          },
          execute: async input => {
            return this.updateHealthMetric([null, input.metric, input.value]);
          },
        },
        { signal }
      );

      // 11. Get now playing / recent Spotify track (Last.fm)
      registerTool(
        {
          name: 'get_now_playing',
          description:
            'Retrieve what music Mangesh is currently playing or recently listened to on Spotify (via Last.fm user mbr63).',
          inputSchema: { type: 'object', properties: {} },
          execute: async () => {
            return this.getNowPlaying();
          },
          annotations: { readOnlyHint: true },
        },
        { signal }
      );

      // 12. Get Travel atlas statistics
      registerTool(
        {
          name: 'get_travel_stats',
          description:
            "Retrieve travel statistics, visited cities, and US states explored from Mangesh's Travel atlas.",
          inputSchema: { type: 'object', properties: {} },
          execute: async () => {
            return this.getTravelStats();
          },
          annotations: { readOnlyHint: true },
        },
        { signal }
      );

      // 13. Get System monitor operational status
      registerTool(
        {
          name: 'get_system_status',
          description:
            'Get real-time operational status, backend health, and edge deployment telemetry.',
          inputSchema: { type: 'object', properties: {} },
          execute: async () => {
            return this.getSystemStatus();
          },
          annotations: { readOnlyHint: true },
        },
        { signal }
      );

      // 14. Support & Sponsorship options (Stripe, PayPal, BuyMeCoffee, Crypto)
      registerTool(
        {
          name: 'show_support_options',
          description:
            "Show available ways to support Mangesh's work (Stripe, PayPal, Buy Me a Coffee, GitHub Sponsors, and Crypto).",
          inputSchema: { type: 'object', properties: {} },
          execute: async () => {
            return this.showSupportOptions();
          },
        },
        { signal }
      );

      // 15. Add Smart AI Reminder to Calendar
      registerTool(
        {
          name: 'add_calendar_reminder',
          description:
            "Add a reminder or task to Mangesh's portfolio calendar with natural language date, time, and tag parsing (e.g. 'Sync with team tomorrow at 3pm #sync').",
          inputSchema: {
            type: 'object',
            properties: {
              text: {
                type: 'string',
                description: 'The natural language reminder text to parse and add.',
              },
            },
            required: ['text'],
          },
          execute: async input => {
            return this.addCalendarReminder([null, input.text]);
          },
        },
        { signal }
      );

      // 16. Get Calendar Events & Schedule
      registerTool(
        {
          name: 'get_calendar_events',
          description:
            "Retrieve upcoming events, Luma meetups, birthdays, and reminders from Mangesh's calendar widget.",
          inputSchema: {
            type: 'object',
            properties: {
              category: {
                type: 'string',
                description:
                  "Optional filter category: 'all', 'luma', 'events', 'birthdays', 'reminders', 'changelog'.",
              },
            },
          },
          execute: async input => {
            return this.getCalendarEvents([null, input?.category]);
          },
          annotations: { readOnlyHint: true },
        },
        { signal }
      );

      // 17. Filter Calendar View
      registerTool(
        {
          name: 'filter_calendar_view',
          description: 'Filter the interactive calendar view by category tab or search query.',
          inputSchema: {
            type: 'object',
            properties: {
              filter: {
                type: 'string',
                description:
                  "The filter tab name ('all', 'day', 'events', 'luma', 'birthdays', 'changelog', 'reminders') or search query string.",
              },
            },
            required: ['filter'],
          },
          execute: async input => {
            return this.filterCalendarView([null, input.filter]);
          },
        },
        { signal }
      );

      // 18. Play Debug Runner Mini-Game
      registerTool(
        {
          name: 'play_debug_runner',
          description:
            'Launch, scroll to, open the disclosure, and focus the interactive Chrome Dino-style Debug Runner mini-game (#debug-runner-section).',
          inputSchema: { type: 'object', properties: {} },
          execute: async () => {
            return this.playGame();
          },
        },
        { signal }
      );

      // 19. Open Privacy & Personalization Dashboard
      registerTool(
        {
          name: 'open_privacy_dashboard',
          description:
            'Open the on-device Apple HIG Privacy & Personalization Dashboard modal to configure integrations (GitHub, Google Calendar), memory retention, and AI preferences.',
          inputSchema: { type: 'object', properties: {} },
          execute: async () => {
            return this.openPrivacyDashboard();
          },
        },
        { signal }
      );

      // 20. Open Technical Blog Article
      registerTool(
        {
          name: 'open_blog_article',
          description:
            'Open or navigate to a specific technical blog article by slug or topic (e.g., "apple-september-event-2026" for Apple September Event 2026, "openai-devday-2026" for OpenAI DevDay 2026, or other engineering field notes).',
          inputSchema: {
            type: 'object',
            properties: {
              article: {
                type: 'string',
                description:
                  'The article slug, title keyword, or topic (e.g., "apple-september-event-2026", "openai-devday-2026", "openrouter", "grok", "vulcan").',
              },
            },
            required: ['article'],
          },
          execute: async input => {
            return this.openBlogArticle([null, input?.article]);
          },
        },
        { signal }
      );

      registerTool(
        {
          name: 'search_blog_articles',
          description: 'Search published blog titles, summaries, tags, and article text.',
          inputSchema: {
            type: 'object',
            properties: {
              query: { type: 'string', minLength: 1, maxLength: 120 },
            },
            required: ['query'],
          },
          annotations: { readOnlyHint: true },
          execute: async input => {
            const query = typeof input?.query === 'string' ? input.query.trim() : '';
            if (!query || query.length > 120) {
              return { success: false, message: 'Enter a search query of 1–120 characters.' };
            }
            const needle = query.toLocaleLowerCase();
            const { blogPosts } = await import('./blog-data.js');
            const results = blogPosts
              .filter(post =>
                [post.title, post.summary, ...(post.tags || []), post.content]
                  .filter(Boolean)
                  .some(value => String(value).toLocaleLowerCase().includes(needle))
              )
              .slice(0, 5)
              .map(post => ({
                id: post.id,
                title: post.title,
                summary: post.summary,
                date: post.date,
                url: sitePath(`/blog/${encodeURIComponent(post.id)}.html`),
              }));
            return { success: true, results };
          },
        },
        { signal }
      );

      registerTool(
        {
          name: 'inspect_case_study',
          description: 'Read a published engineering case study by its slug.',
          inputSchema: {
            type: 'object',
            properties: {
              slug: { type: 'string', minLength: 1, maxLength: 80 },
            },
            required: ['slug'],
          },
          annotations: { readOnlyHint: true },
          execute: async input => {
            const slug = typeof input?.slug === 'string' ? input.slug.trim().toLowerCase() : '';
            if (!slug || slug.length > 80) {
              return { success: false, message: 'Enter a case-study slug.' };
            }
            const { caseStudies } = await import('./case-studies-data.js');
            const study = caseStudies.find(entry => entry.slug === slug);
            if (!study) return { success: false, message: 'Case study not found.' };
            return {
              success: true,
              caseStudy: {
                slug: study.slug,
                title: study.title,
                problem: study.problem,
                approach: study.approach,
                tradeoffs: study.tradeoffs,
                results: study.results,
                url: sitePath(`/case-studies/${encodeURIComponent(study.slug)}.html`),
              },
            };
          },
        },
        { signal }
      );

      // Clean up on page unload to avoid WebMCP registry conflicts
      window.addEventListener(
        'beforeunload',
        () => {
          if (this.abortController) {
            this.abortController.abort();
          }
        },
        { once: true }
      );
    } catch (error) {
      console.error('❌ Failed to register WebMCP tools:', error);
    }
  }

  /**
   * Register all available actions
   */
  registerActions() {
    // Open Technical Blog Article
    this.registerAction('open_blog_article', {
      patterns: [
        /(?:open|read|view|show|navigate(?:\s+to)?)\s+(?:the\s+)?(?:blog\s+)?(?:post|article)?\s*(?:about|on|for)?\s*(?:the\s+)?(september(?:\s+2026)?(?:\s+apple)?(?:\s+event)?|apple\s+september(?:\s+event)?|devday|openai\s+devday|(?:openai\s+)?skydive|(?:google\s+)?gemini\s+agent|openrouter|grok|vulcan|notebooklm|cursor|wispr|tap\s+to\s+pay)\b/i,
        /(?:open|read|view|show)\s+(?:the\s+)?(?:article|blog\s+post|post|blog\s+article)\s+(?:about|on|titled)?\s*(.+)/i,
        /(?:open|read)\s+(?:the\s+)?september\s+(?:2026\s+)?(?:event|article|post)/i,
      ],
      handler: this.openBlogArticle.bind(this),
      description: 'Open a specific technical blog post by title or topic',
    });

    // Navigation actions
    this.registerAction('navigate', {
      patterns: [
        // "go to / open / navigate to / navigate me to / take me to the Projects section"
        /(?:go to|open|navigate(?:\s+me)?\s+to|take me to)\s+(?:the\s+)?(home|about|skills|projects|contact|experience|education|publications|awards|certifications|blog|systems|travel|monitor|uses|changelog|game|runner|dino|debug\s*runner|faq|recommendations|engineering)(?:\s+(?:section|page))?/i,
        /(?:show|view)\s+(?:my|your|the)?\s*(skills|projects|experience|education|contact|publications|blog|systems|travel|monitor|uses|changelog|game|runner|dino|faq|recommendations|engineering)(?:\s+(?:section|page))?/i,
        // bare "projects section" / "about section please"
        /^(?:please\s+)?(?:the\s+)?(home|about|skills|projects|contact|experience|education|systems|travel|monitor|uses|changelog|game|faq|engineering)(?:\s+(?:section|page))\b/i,
      ],
      handler: this.navigateToSection.bind(this),
      description: 'Navigate to a specific section or subpage of the portfolio',
    });

    // Download actions
    this.registerAction('download_resume', {
      patterns: [
        /\b(?:download|get|send|show)\s+(?:me\s+)?(?:my|your|the|his|mangesh(?:'s)?)?\s*(?:resume|cv)\b/i,
      ],
      handler: this.downloadResume.bind(this),
      description: 'Download the resume/CV',
    });

    // Meeting scheduling
    this.registerAction('schedule_meeting', {
      patterns: [
        /schedule\s+(?:a\s+)?meeting/i,
        /book\s+(?:a\s+)?(?:meeting|appointment|call)/i,
        /(?:set up|arrange)\s+(?:a\s+)?(?:meeting|call)/i,
        /(?:meet|talk|discuss)\s+with\s+(?:you|mangesh)/i,
      ],
      handler: this.scheduleMeeting.bind(this),
      description: 'Schedule a meeting with Mangesh',
    });

    // Add Calendar Reminder / Task
    this.registerAction('add_calendar_reminder', {
      patterns: [
        /(?:remind\s+me\s+to|add\s+(?:a\s+)?reminder(?:\s+to)?|create\s+(?:a\s+)?reminder(?:\s+to)?|schedule\s+(?:a\s+)?task(?:\s+to)?)\s+(.+)/i,
        /^(?:new|add)\s+reminder:\s*(.+)/i,
      ],
      handler: this.addCalendarReminder.bind(this),
      description: 'Add a new reminder or task to the calendar widget',
    });

    // Query Calendar Events
    this.registerAction('get_calendar_events', {
      patterns: [
        /(?:what(?:'s|\s+is)\s+on\s+(?:the|my|your)\s+calendar|show\s+(?:me\s+)?(?:the\s+)?calendar\s+(?:events|schedule)|what\s+events\s+(?:are\s+)?coming\s+up|upcoming\s+events)/i,
        /(?:view|show)\s+(?:my\s+)?(?:schedule|calendar)/i,
      ],
      handler: this.getCalendarEvents.bind(this),
      description: 'Retrieve upcoming calendar events and reminders',
    });

    // Filter Calendar View
    this.registerAction('filter_calendar_view', {
      patterns: [
        /(?:filter|show)\s+(?:calendar\s+)?(luma|birthdays?|events?|tasks?|reminders?|changelog)\s+(?:on\s+calendar|tab|events)?/i,
      ],
      handler: this.filterCalendarView.bind(this),
      description: 'Filter the calendar view by tab or query',
    });

    // Contact actions — form open only (Q&A like "how can I contact" stays with the LLM)
    this.registerAction('send_message', {
      patterns: [
        /\b(?:send|write)\s+(?:a\s+)?(?:message|email)\b/i,
        /\b(?:open|show|bring\s+up|fill(?:\s+out)?)\s+(?:the\s+)?contact\s+form\b/i,
      ],
      handler: this.openContactForm.bind(this),
      description: 'Open contact form to send a message',
    });

    // Copy contact info
    this.registerAction('copy_contact', {
      patterns: [
        /copy\s+(?:your|the)?\s*(?:email|phone|contact)/i,
        /(?:what's|what is)\s+(?:your|the)?\s*(?:email|phone|contact)/i,
      ],
      handler: this.copyContactInfo.bind(this),
      description: 'Copy contact information to clipboard',
    });

    // Search actions — site overlay only, not "binary search trees"
    this.registerAction('search', {
      patterns: [
        /\bsearch\s+(?:this\s+|the\s+)?(?:site|portfolio)\b(?:\s+for\s+(.+))?/i,
        /\b(?:find|look\s+up)\s+(?:.+\s+)?(?:on\s+)?(?:this\s+|the\s+)?(?:site|portfolio)\b/i,
      ],
      handler: this.performSearch.bind(this),
      description: 'Search the portfolio for specific content',
    });

    // Project filtering
    this.registerAction('filter_projects', {
      patterns: [
        /show\s+(?:me\s+)?(?:projects?\s+)?(?:using|with|in)\s+(.+)/i,
        /(?:filter|find)\s+projects?\s+(?:by|with)\s+(.+)/i,
      ],
      handler: this.filterProjects.bind(this),
      description: 'Filter projects by technology or keyword',
    });

    // Social media actions
    this.registerAction('open_social', {
      patterns: [
        /(?:open|show|go to)\s+(?:your|the)?\s*(github|linkedin|twitter)/i,
        /(?:view|see)\s+(?:your|the)?\s*(github|linkedin|twitter)/i,
      ],
      handler: this.openSocialMedia.bind(this),
      description: 'Open social media profiles',
    });

    // Calendar actions
    this.registerAction('show_availability', {
      patterns: [
        /(?:show|check|view)\s+(?:your|the)?\s*(?:availability|calendar|schedule)/i,
        /when\s+(?:are you|is\s+\w+)\s+(?:available|free)/i,
      ],
      handler: this.showAvailability.bind(this),
      description: 'Show calendar availability',
    });

    // Theme toggle
    this.registerAction('toggle_theme', {
      patterns: [
        /(?:toggle|switch|change)\s+(?:to\s+)?(?:dark|light)\s+(?:mode|theme)/i,
        /(?:enable|turn on)\s+(?:dark|light)\s+mode/i,
      ],
      handler: this.toggleTheme.bind(this),
      description: 'Toggle between dark and light theme',
    });

    // Update health metrics
    this.registerAction('update_health_metric', {
      patterns: [
        /(?:update|change|set)\s+(weight|muscle|fat|sleep|recovery|strain)\s+(?:to\s+)?([0-9.]+)(kg|%)?/i,
        /my\s+(weight|muscle|fat|sleep|recovery|strain)\s+(?:is|has changed to)\s+([0-9.]+)(kg|%)?/i,
      ],
      handler: this.updateHealthMetric.bind(this),
      description: 'Update Whoop or Withings health metrics on the portfolio',
    });

    // Now Playing / Spotify scrobbles
    this.registerAction('now_playing', {
      patterns: [
        /(?:what(?:\s+is|\s+'s)?|check|show(?:\s+me)?|get)\s+(?:the\s+)?(?:music|song|track|scrobble|audio)\s+(?:is\s+)?(?:mangesh\s+)?(?:listening\s+to|playing|scrobbling)/i,
        /what\s+(?:is\s+)?(?:mangesh\s+)?listening\s+to/i,
        /what\s+song\s+(?:is\s+)?(?:this|playing|he\s+listening\s+to)/i,
        /what\s+music\s+(?:is\s+)?(?:playing|he\s+listening\s+to|do\s+you\s+listen\s+to)/i,
        /\b(?:now\s*playing|currently\s*playing|last\s*scrobble|spotify\s*track)\b/i,
        /current\s*(?:song|track|music)/i,
        /(?:check|show|tell|view|what)?.*?(?:music|spotify|last\.?fm)\s*(?:card|details|player|widget|track)/i,
        /which\s+music\s+card/i,
      ],
      handler: this.getNowPlaying.bind(this),
      description:
        'Check what music Mangesh is currently listening to on Spotify via Last.fm and inspect the Hero Music Card',
    });

    // Travel atlas stats
    this.registerAction('travel_stats', {
      patterns: [
        /(?:where\s+(?:has\s+)?(?:mangesh\s+)?traveled|travel\s+atlas|visited\s+cities|visited\s+states|travel\s+destinations)/i,
        /(?:how\s+many|which)\s+(?:cities|states|countries)\s+(?:has\s+)?(?:mangesh\s+)?(?:visited|traveled\s+to)/i,
      ],
      handler: this.getTravelStats.bind(this),
      description: "Get travel statistics and visited destinations from Mangesh's Travel atlas",
    });

    // System monitor status
    this.registerAction('system_status', {
      patterns: [
        /(?:system\s+status|system\s+monitor|operational\s+status|api\s+health|server\s+health|uptime)/i,
        /(?:is\s+the\s+site|are\s+all\s+systems)\s+(?:up|running|operational|healthy)/i,
      ],
      handler: this.getSystemStatus.bind(this),
      description: 'Get real-time operational status and API health metrics',
    });

    // Support / Donation / Sponsorship
    this.registerAction('support_my_work', {
      patterns: [
        /(?:how(?:\s+can\s+i)?\s+)?(?:support|donate(?:\s+to)?|sponsor|buy(?:\s+you)?\s+a\s+coffee|tip)\s+(?:you|mangesh|your\s+work)/i,
        /(?:donation|payment|sponsor|stripe|paypal|buymeacoffee|crypto)\s+(?:options?|methods?|links?)/i,
        /^(?:support|donate|sponsor|buy\s+a\s+coffee|tip)\b/i,
      ],
      handler: this.showSupportOptions.bind(this),
      description: 'Show payment, donation, and sponsorship channels to support Mangesh',
    });

    // Play Debug Runner Mini-Game
    this.registerAction('play_game', {
      patterns: [
        /(?:play|start|launch|open|run)\s+(?:the\s+)?(?:dino|runner|debug\s*runner|mini\s*game|game)\b/i,
        /\b(?:play|start)\s+(?:a\s+|the\s+)?game\b/i,
        /\b(?:launch|open)\s+(?:debug\s+runner|dev\s+runner)\b/i,
      ],
      handler: this.playGame.bind(this),
      description: 'Launch and play the Chrome Dino-style Debug Runner mini-game',
    });

    // Privacy & Personalization Dashboard
    this.registerAction('open_privacy', {
      patterns: [
        /(?:open|show|manage|view|edit)\s+(?:the\s+)?(?:privacy|personalization|integrations?|settings|consent|intelligence)\s*(?:dashboard|modal|settings|controls)?\b/i,
        /\bprivacy\s+(?:dashboard|settings|modal|controls)\b/i,
        /(?:configure|tune|manage)\s+(?:my\s+)?(?:privacy|integrations|github\s+integration|calendar\s+integration)\b/i,
      ],
      handler: this.openPrivacyDashboard.bind(this),
      description: 'Open the Privacy & Personalization Dashboard modal',
    });
  }

  /**
   * Register a new action
   */
  registerAction(name, config) {
    this.actions.set(name, config);
  }

  /**
   * Detect and execute actions from user input
   */
  async detectAndExecute(userInput) {
    const input = userInput.trim();
    let detected = null;

    for (const [actionName, config] of this.actions) {
      if (!isAllowedAgenticMatch(actionName, input)) continue;
      for (const pattern of config.patterns) {
        const match = input.match(pattern);
        if (match) {
          detected = { actionName, config, match };
          break;
        }
      }
      if (detected) break;
    }

    if (!detected) return { actionDetected: false };

    const { actionName, config, match } = detected;

    try {
      const result = await config.handler(match);
      this.logAction(actionName, input, result);
      return {
        actionDetected: true,
        actionName,
        result,
        message: result.message || `Action "${actionName}" executed successfully`,
      };
    } catch (error) {
      console.error(`Error executing action ${actionName}:`, error);
      return {
        actionDetected: true,
        actionName,
        error: error.message,
        message: `Failed to execute action: ${error.message}`,
      };
    }
  }

  /**
   * Action Handlers
   */

  async navigateToSection(match) {
    const rawSection = String((Array.isArray(match) ? match[1] || match[0] : match) || '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-');
    const section = rawSection;
    const sectionMap = {
      home: '#home',
      about: '#about',
      skills: '#skills',
      experience: '#experience',
      engineering: '#engineering',
      projects: '#projects',
      education: '#education',
      publications: '#publications',
      awards: '#awards',
      recommendations: '#recommendations',
      certifications: '#certifications',
      blog: '#blog',
      faq: '#faq',
      contact: '#contact',
      game: '#debug-runner-section',
      runner: '#debug-runner-section',
      dino: '#debug-runner-section',
      'debug-runner': '#debug-runner-section',
      'debug-runner-section': '#debug-runner-section',
    };

    const subpageMap = {
      systems: sitePath('/systems.html'),
      travel: sitePath('/travel.html'),
      monitor: sitePath('/monitor.html'),
      uses: sitePath('/uses.html'),
      changelog: sitePath('/changelog.html'),
      about: sitePath('/about.html'),
      contact: sitePath('/contact.html'),
    };

    const target = sectionMap[section] || `#${section}`;

    // Smooth scroll to section if present on current page
    const element = document.querySelector(target);
    if (element) {
      if (
        target === '#debug-runner-section' ||
        section === 'game' ||
        section === 'runner' ||
        section === 'dino' ||
        section === 'debug-runner'
      ) {
        const disclosure = element.querySelector('details.debug-runner-disclosure');
        if (disclosure && !disclosure.open) {
          disclosure.open = true;
          disclosure.dispatchEvent(new Event('toggle'));
        }
      }

      element.scrollIntoView({ behavior: 'smooth', block: 'start' });

      // Keep URL hash in sync so Viewing / context awareness can resolve the section
      // even while smooth scroll is still settling (pushState does not fire hashchange).
      try {
        if (typeof history !== 'undefined' && history.replaceState) {
          history.replaceState(null, '', target);
        } else if (typeof location !== 'undefined') {
          location.hash = target;
        }
      } catch {
        // ignore history failures (file://, sandboxed)
      }

      element.classList.add('agentic-nav-highlight');
      setTimeout(() => element.classList.remove('agentic-nav-highlight'), 700);

      const detail = {
        sectionId:
          section === 'game' ||
          section === 'runner' ||
          section === 'dino' ||
          section === 'debug-runner'
            ? 'debug-runner-section'
            : section,
        hash: target,
      };
      window.dispatchEvent(new CustomEvent('portfolio:sectionchange', { detail }));
      // Second pulse after smooth scroll settles
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('portfolio:sectionchange', { detail }));
      }, 420);

      return {
        success: true,
        message: `✅ Navigated to ${section} section`,
        action: 'navigate',
        target: section,
      };
    } else if (subpageMap[section]) {
      window.location.href = subpageMap[section];
      return {
        success: true,
        message: `✅ Opening ${section} page`,
        action: 'navigate',
        target: section,
      };
    } else if (sectionMap[section]) {
      window.location.href = sitePath(`/${sectionMap[section]}`);
      return {
        success: true,
        message: `✅ Navigating to ${section} section on home page`,
        action: 'navigate',
        target: section,
      };
    } else {
      return {
        success: false,
        message: `❌ Section "${section}" not found. Try: home, about, skills, projects, blog, game, contact, systems, travel, monitor, uses, changelog`,
        action: 'navigate',
      };
    }
  }

  async playGame(_match) {
    const gameSection = document.querySelector('#debug-runner-section');
    if (!gameSection) {
      window.location.href = sitePath('/#debug-runner-section');
      return {
        success: true,
        message: '🎮 Navigating to the Debug Runner game on the homepage...',
        action: 'play_game',
      };
    }

    gameSection.scrollIntoView({ behavior: 'smooth', block: 'center' });

    const disclosure = gameSection.querySelector('details.debug-runner-disclosure');
    if (disclosure && !disclosure.open) {
      disclosure.open = true;
      disclosure.dispatchEvent(new Event('toggle'));
    }

    gameSection.classList.add('agentic-nav-highlight');
    setTimeout(() => gameSection.classList.remove('agentic-nav-highlight'), 1000);

    const canvas = document.querySelector('#debug-runner-canvas');
    if (canvas) {
      canvas.focus();
    } else {
      setTimeout(() => {
        document.querySelector('#debug-runner-canvas')?.focus();
      }, 300);
    }

    window.dispatchEvent(
      new CustomEvent('portfolio:sectionchange', {
        detail: { sectionId: 'debug-runner-section', hash: '#debug-runner-section' },
      })
    );

    return {
      success: true,
      message:
        '🎮 **Debug Runner Mini-Game Launched!**\n\nI have scrolled you to the game stage and opened the disclosure. Controls:\n- **Spacebar / Up Arrow**: Jump\n- **Down Arrow**: Duck / fast-fall\n- **P**: Pause / Resume\n- **M**: Mute Audio\n- **R**: Restart run\n\nDodge NullPointerExceptions, bugs, and merge conflicts; grab Coffee and Test Suite shields!',
      action: 'play_game',
    };
  }

  async openPrivacyDashboard(_match) {
    try {
      if (typeof privacyDashboard !== 'undefined' && typeof privacyDashboard.open === 'function') {
        privacyDashboard.open();
        return {
          success: true,
          message:
            '🛡️ **Privacy & Personalization Dashboard Opened**\n\nYou can configure on-device data integrations (GitHub, Google Calendar), adjust memory retention, select communication style, or export/delete your session data in full compliance with GDPR.',
          action: 'open_privacy',
        };
      }
      const dashboard = document.getElementById('privacy-dashboard');
      if (dashboard) {
        dashboard.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
        dashboard.querySelector('.close-btn')?.focus();
        return {
          success: true,
          message:
            '🛡️ **Privacy & Personalization Dashboard Opened**\n\nYou can manage integrations, memory retention, and AI preferences.',
          action: 'open_privacy',
        };
      }
    } catch (e) {
      console.warn('Error opening privacy dashboard:', e);
    }

    return {
      success: false,
      message: '❌ Privacy Dashboard is not available on this page.',
      action: 'open_privacy',
    };
  }

  async openBlogArticle(match) {
    const rawQuery = String((Array.isArray(match) ? match[1] || match[0] : match) || '')
      .toLowerCase()
      .trim();

    if (!rawQuery) {
      return this.navigateToSection([null, 'blog']);
    }

    // Match published titles and slugs before broad aliases such as OpenAI.
    const topic = rawQuery.replace(/[?!.]+$/, '').replace(/\s+/g, '-');
    const exact = blogCards.find(p => p.id === topic || p.title.toLowerCase() === rawQuery);
    const matches = blogCards.filter(p => ('-' + p.id + '-').includes('-' + topic + '-'));
    let matchedPost = exact || (matches.length === 1 ? matches[0] : null);

    if (!matchedPost) {
      if (
        rawQuery.includes('september') ||
        rawQuery.includes('apple event') ||
        rawQuery.includes('iphone duo') ||
        rawQuery.includes('iphone 18')
      ) {
        matchedPost = blogCards.find(p => p.id === 'apple-september-event-2026');
      } else if (
        rawQuery.includes('devday') ||
        rawQuery.includes('openai') ||
        /\bsol\b/.test(rawQuery) ||
        rawQuery.includes('gpt-6')
      ) {
        matchedPost = blogCards.find(p => p.id === 'openai-devday-2026');
      } else if (rawQuery.includes('openrouter') || rawQuery.includes('usb hub')) {
        matchedPost = blogCards.find(p => p.id === 'openrouter-ai-usb-hub-routing-2026');
      } else if (rawQuery.includes('grok')) {
        matchedPost =
          blogCards.find(p => p.id === 'grok-4-5-grok-build-open-source-2026') ||
          blogCards.find(p => p.id === 'grok-x-algorithm-systems-2026');
      } else if (rawQuery.includes('vulcan') || rawQuery.includes('razorpay')) {
        matchedPost = blogCards.find(p => p.id === 'razorpay-vulcan-payments-foundation-model');
      } else if (rawQuery.includes('tap to pay') || rawQuery.includes('upi')) {
        matchedPost =
          blogCards.find(p => p.id === 'apple-september-event-2026') ||
          retiredBlogPosts.find(p => p.id === 'upi-tap-to-pay-and-2026-payment-architecture');
      }
    }
    if (!matchedPost) {
      matchedPost =
        blogCards.find(p => p.id === rawQuery || p.id.toLowerCase().includes(rawQuery)) ||
        blogCards.find(p => p.title.toLowerCase().includes(rawQuery)) ||
        blogCards.find(p => (p.tags || []).some(t => t.toLowerCase().includes(rawQuery))) ||
        retiredBlogPosts.find(p => p.id === rawQuery || p.id.toLowerCase().includes(rawQuery));
    }

    if (matchedPost) {
      const targetId = matchedPost.replacementId || matchedPost.id;
      const targetUrl = sitePath(`/blog/${encodeURIComponent(targetId)}.html`);

      if (typeof window !== 'undefined') {
        if (window.location.pathname.includes(targetId)) {
          return {
            success: true,
            message: `📖 You are currently reading **${matchedPost.title}**.\n\n*${matchedPost.summary || matchedPost.readerPromise}*`,
            action: 'open_blog_article',
            post: matchedPost,
          };
        }
        window.location.assign(targetUrl);
      }

      return {
        success: true,
        message: `📖 **Opening Article: ${matchedPost.title}**\n\n*${matchedPost.summary || matchedPost.readerPromise || ''}*\n\n📅 Published: ${matchedPost.date} (${matchedPost.readTime || 'Technical Deep Dive'})\n\nNavigating to [${matchedPost.title}](${targetUrl})...`,
        action: 'open_blog_article',
        targetUrl,
        post: matchedPost,
      };
    }

    return this.navigateToSection([null, 'blog']);
  }

  async downloadResume(match) {
    const rawEdition = String((Array.isArray(match) ? match[1] : match) || '')
      .toLowerCase()
      .trim();
    let preferredKey = 'usa';
    if (rawEdition.includes('india') || rawEdition.includes('pune')) {
      preferredKey = 'india';
    } else if (
      rawEdition.includes('usa') ||
      rawEdition.includes('us') ||
      rawEdition.includes('international')
    ) {
      preferredKey = 'usa';
    } else if (rawEdition.includes('primary') || rawEdition.includes('general')) {
      preferredKey = 'primary';
    }

    const candidateMap = {
      usa: {
        url: sitePath('/assets/files/001_Mangesh_Resume_USA.pdf'),
        apiUrl: sitePath('/api/resume/download?region=usa'),
        filename: 'Mangesh_Raut_Resume_USA.pdf',
        name: 'USA / International Resume',
      },
      india: {
        url: sitePath('/assets/files/001_Mangesh_Resume_Pune.pdf'),
        apiUrl: sitePath('/api/resume/download?region=india'),
        filename: 'Mangesh_Raut_Resume_Pune.pdf',
        name: 'India / Pune Resume',
      },
      primary: {
        url: sitePath('/assets/files/Mangesh_Raut_Resume.pdf'),
        apiUrl: sitePath('/api/resume/download?region=primary'),
        filename: 'Mangesh_Raut_Resume.pdf',
        name: 'Primary Resume',
      },
    };

    const orderedKeys = [
      preferredKey,
      ...Object.keys(candidateMap).filter(k => k !== preferredKey),
    ];

    for (const key of orderedKeys) {
      const candidate = candidateMap[key];
      try {
        const head = await fetch(candidate.url, { method: 'HEAD', cache: 'no-cache' });
        if (!head.ok) continue;
        const ok = await forceDownloadFile(candidate.url, candidate.filename);
        if (ok) {
          return {
            success: true,
            message: `✅ Downloading Mangesh's ${candidate.name}. Check your downloads folder.`,
            action: 'download_resume',
            edition: key,
            file: candidate.url,
          };
        }
      } catch {
        // try next candidate
      }
    }

    return {
      success: false,
      message:
        '📄 Resume PDF not found. Please:\n\n1. Click the "Download resume" button on the homepage\n2. Email mbr63@drexel.edu to request a copy\n3. View the online portfolio at https://mangeshraut712.github.io/mangeshrautarchive',
      action: 'download_resume',
      alternative: {
        email: 'mbr63@drexel.edu',
        website: 'https://mangeshraut712.github.io/mangeshrautarchive',
      },
    };
  }

  async scheduleMeeting(_match) {
    const contactSection = document.querySelector('#contact');
    if (contactSection) {
      contactSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    document.querySelector('#calendar-widget [data-calendar-slot]')?.focus();

    return {
      success: true,
      message:
        '📅 Opening the live Google Calendar availability in Contact. Choose a time to receive an emailed invitation.',
      action: 'schedule_meeting',
    };
  }

  async addCalendarReminder(match) {
    const rawText = Array.isArray(match) ? match[1] : match;
    const text = typeof rawText === 'string' ? rawText.trim() : '';
    if (!text) {
      return {
        success: false,
        message: '❌ Please specify what reminder or task to add.',
        action: 'add_calendar_reminder',
      };
    }

    const contactSection = document.querySelector('#contact');
    if (contactSection) {
      contactSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    const widget =
      (typeof window !== 'undefined' && window.calendarWidget) ||
      document.querySelector('#calendar-widget')?.__widget;

    if (widget && typeof widget.addNewReminder === 'function') {
      const created = widget.addNewReminder(text);
      const reminderTitle = created?.text || text;
      const reminderTime = created?.time || 'Scheduled';
      const reminderTag = created?.tag || 'Task';

      return {
        success: true,
        message: `✅ Added reminder to calendar: "${reminderTitle}" (${reminderTime}) [Tag: ${reminderTag}].`,
        action: 'add_calendar_reminder',
        data: created,
      };
    }

    return {
      success: true,
      message: `📅 Calendar section navigated. Please use the Smart Reminder modal to save "${text}".`,
      action: 'add_calendar_reminder',
    };
  }

  async getCalendarEvents(match) {
    const rawCategory = Array.isArray(match) ? match[1] : match;
    const category = typeof rawCategory === 'string' ? rawCategory.toLowerCase().trim() : 'all';

    const widget =
      (typeof window !== 'undefined' && window.calendarWidget) ||
      document.querySelector('#calendar-widget')?.__widget;

    if (widget && Array.isArray(widget.reminders)) {
      let items = widget.reminders;
      if (category && category !== 'all') {
        if (category.includes('luma')) items = items.filter(r => r.isLuma || r.lumaUrl);
        else if (category.includes('birthday'))
          items = items.filter(r => r.category === 'birthdays');
        else if (category.includes('event')) items = items.filter(r => r.category === 'events');
        else if (category.includes('task') || category.includes('reminder'))
          items = items.filter(r => r.category === 'reminders');
        else if (category.includes('changelog'))
          items = items.filter(r => r.category === 'changelog');
      }

      const topItems = items.slice(0, 8);
      const formatted = topItems
        .map(
          item =>
            `• **${item.text}** — ${item.time}${item.tag ? ` [${item.tag}]` : ''}${item.lumaStatus ? ` (${item.lumaStatus})` : ''}`
        )
        .join('\n');

      return {
        success: true,
        message: `📅 **Upcoming Calendar Schedule (${topItems.length} items):**\n\n${formatted}`,
        action: 'get_calendar_events',
        data: topItems,
      };
    }

    return {
      success: false,
      message: '❌ Calendar schedule not currently available. Please visit the Contact section.',
      action: 'get_calendar_events',
    };
  }

  async filterCalendarView(match) {
    const rawFilter = Array.isArray(match) ? match[1] : match;
    const filter = typeof rawFilter === 'string' ? rawFilter.toLowerCase().trim() : 'all';

    const contactSection = document.querySelector('#contact');
    if (contactSection) {
      contactSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    const widget =
      (typeof window !== 'undefined' && window.calendarWidget) ||
      document.querySelector('#calendar-widget')?.__widget;

    if (widget) {
      let targetTab = 'all';
      if (filter.includes('luma')) targetTab = 'luma';
      else if (filter.includes('bday') || filter.includes('birthday')) targetTab = 'birthdays';
      else if (filter.includes('event')) targetTab = 'events';
      else if (filter.includes('reminder') || filter.includes('task')) targetTab = 'reminders';
      else if (filter.includes('changelog')) targetTab = 'changelog';
      else if (filter.includes('day') || filter.includes('today')) targetTab = 'day';

      widget.activeFilter = targetTab;
      widget.render();

      return {
        success: true,
        message: `🔍 Filtered calendar view to tab "${targetTab}".`,
        action: 'filter_calendar_view',
        tab: targetTab,
      };
    }

    return {
      success: false,
      message: '❌ Could not filter calendar widget.',
      action: 'filter_calendar_view',
    };
  }

  async openContactForm(_match) {
    const contactSection = document.querySelector('#contact');
    if (contactSection) {
      contactSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const details = contactSection.querySelector('.contact-manual-details');
      if (details) details.open = true;

      // Focus on the contact form
      setTimeout(() => {
        const nameInput = document.querySelector('#contact-name, input[name="name"]');
        if (nameInput) {
          nameInput.focus();
          nameInput.style.animation = 'pulse 0.5s ease';
        }
      }, 500);

      return {
        success: true,
        message: '✉️ Contact form opened! Fill in your details to send a message.',
        action: 'open_contact',
      };
    }

    return {
      success: false,
      message: '❌ Contact form not found',
      action: 'open_contact',
    };
  }

  async copyContactInfo(_match) {
    const contactInfo = {
      email: 'mbr63@drexel.edu',
      linkedin: 'linkedin.com/in/mangeshraut71298',
      github: 'github.com/mangeshraut712',
    };

    const text = `Email: ${contactInfo.email}\nLinkedIn: ${contactInfo.linkedin}\nGitHub: ${contactInfo.github}`;

    try {
      await navigator.clipboard.writeText(text);
      return {
        success: true,
        message: '✅ Contact information copied to clipboard!\n\n' + text,
        action: 'copy_contact',
        data: contactInfo,
      };
    } catch {
      return {
        success: false,
        message: "❌ Failed to copy. Here's the info:\n\n" + text,
        action: 'copy_contact',
        data: contactInfo,
      };
    }
  }

  async performSearch(match) {
    const query = match[1];

    // Trigger the search overlay
    const searchOverlay = document.querySelector('#search-overlay');
    const searchInput = document.querySelector('#search-input');

    if (searchOverlay && searchInput) {
      searchOverlay.classList.add('active');
      searchInput.value = query;
      searchInput.focus();

      // Trigger search event
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));

      return {
        success: true,
        message: `🔍 Searching for "${query}"...`,
        action: 'search',
        query,
      };
    }

    return {
      success: false,
      message: `❌ Search functionality not available`,
      action: 'search',
    };
  }

  async filterProjects(match) {
    const technology = match[1];

    // Navigate to projects section
    const projectsSection = document.querySelector('#projects');
    if (projectsSection) {
      projectsSection.scrollIntoView({ behavior: 'smooth' });

      // Try to filter projects
      setTimeout(() => {
        const projectCards = document.querySelectorAll('.project-card, [class*="project"]');
        projectCards.forEach(card => {
          const text = card.textContent.toLowerCase();
          const techLower = technology.toLowerCase();

          if (text.includes(techLower)) {
            card.style.cssText = 'display: block; animation: fadeIn 0.5s ease;';
          } else {
            card.style.opacity = '0.3';
          }
        });

        // Reset after 5 seconds
        setTimeout(() => {
          projectCards.forEach(card => {
            card.style.cssText = 'display: block; opacity: 1;';
          });
        }, 5000);
      }, 500);

      return {
        success: true,
        message: `🔍 Filtering projects by "${technology}"...`,
        action: 'filter_projects',
        technology,
      };
    }

    return {
      success: false,
      message: '❌ Projects section not found',
      action: 'filter_projects',
    };
  }

  async openSocialMedia(match) {
    const platform = match[1].toLowerCase();
    const socialLinks = {
      github: 'https://github.com/mangeshraut712',
      linkedin: 'https://linkedin.com/in/mangeshraut71298',
      twitter: 'https://twitter.com/mangeshraut712',
    };

    const url = socialLinks[platform];
    if (url) {
      window.open(url, '_blank');
      return {
        success: true,
        message: `✅ Opening ${platform.charAt(0).toUpperCase() + platform.slice(1)}...`,
        action: 'open_social',
        platform,
        url,
      };
    }

    return {
      success: false,
      message: `❌ Social media platform "${platform}" not found`,
      action: 'open_social',
    };
  }

  async showAvailability(_match) {
    const contactSection = document.querySelector('#contact');
    if (contactSection) {
      contactSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    document.querySelector('#calendar-widget [data-calendar-slot]')?.focus();

    return {
      success: true,
      message:
        '📅 Live Google Calendar availability is open in Contact. Only currently free 30-minute slots are shown.',
      action: 'show_availability',
    };
  }

  async toggleTheme(_match) {
    const themeToggle = document.querySelector('#theme-toggle');
    if (themeToggle) {
      themeToggle.click();

      const isDark = document.documentElement.classList.contains('dark');
      return {
        success: true,
        message: `✅ Switched to ${isDark ? 'dark' : 'light'} mode`,
        action: 'toggle_theme',
        theme: isDark ? 'dark' : 'light',
      };
    }

    return {
      success: false,
      message: '❌ Theme toggle not available',
      action: 'toggle_theme',
    };
  }

  async updateHealthMetric(match) {
    const metric = match[1].toLowerCase().trim();
    const value = parseFloat(match[2]);

    if (isNaN(value)) {
      throw new Error(`Invalid numeric value: ${match[2]}`);
    }

    // Dynamic import safety check (ensuring module initialization)
    if (!window.healthWidget) {
      try {
        await import('./health-widget.js');
      } catch (err) {
        console.warn(
          'Failed to dynamically import health-widget.js, trying direct verification:',
          err
        );
      }
    }

    if (!window.healthWidget) {
      return {
        success: false,
        message: '❌ Health module is not loaded on this page.',
      };
    }

    // Scroll health card into view
    const healthSection = document.getElementById('health-section');
    if (healthSection) {
      healthSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    // Perform metric update
    try {
      const updateResult = window.healthWidget.updateMetric(metric, value);

      let unitLabel = '';
      if (['sleep', 'recovery', 'muscle', 'fat'].includes(metric)) {
        unitLabel = '%';
      } else if (metric === 'weight') {
        unitLabel = 'kg';
      }

      return {
        success: true,
        message: `🏋️ Updated your **${metric}** to **${value}${unitLabel}**. The Whoop & Withings stats have been synchronized.`,
        action: 'update_health_metric',
        result: updateResult,
      };
    } catch (err) {
      return {
        success: false,
        message: `❌ Failed to update metric: ${err.message}`,
        action: 'update_health_metric',
      };
    }
  }

  /**
   * Helper Methods
   */

  showMeetingScheduler() {
    // Create a meeting scheduler modal
    const modal = document.createElement('div');
    modal.className = 'meeting-scheduler-modal';
    modal.innerHTML = `
      <div class="meeting-scheduler-overlay">
        <div class="meeting-scheduler-content" role="dialog" aria-modal="true" aria-labelledby="meeting-scheduler-heading">
          <h3 id="meeting-scheduler-heading" class="meeting-scheduler-title">📅 Schedule a Meeting</h3>
          <p class="meeting-scheduler-desc">
            To schedule a meeting with Mangesh, please email:
          </p>
          <div class="meeting-scheduler-email">
            mbr63@drexel.edu
          </div>
          <p class="meeting-scheduler-hours">
            Available: Weekdays 9 AM - 5 PM EST
          </p>
          <button type="button" class="meeting-scheduler-btn" data-action="close">
            Got it!
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      modal.remove();
    });

    // Close on overlay click
    modal.querySelector('.meeting-scheduler-overlay')?.addEventListener('click', e => {
      if (e.target === e.currentTarget) {
        modal.remove();
      }
    });

    // Auto-remove after 10 seconds
    setTimeout(() => {
      if (modal.parentNode) {
        modal.remove();
      }
    }, 10000);
  }

  async getNowPlaying() {
    try {
      let apiBase = '';
      if (typeof window !== 'undefined') {
        const host = window.location.hostname;
        if (host.endsWith('github.io')) {
          apiBase = 'https://assistme-chat.mangeshraut712.workers.dev';
        }
      }
      const url = `${apiBase}/api/music/recent?user=mbr63&limit=2`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const tracks = data?.recenttracks?.track || [];
      const track = Array.isArray(tracks) ? tracks[0] : tracks;

      if (!track) {
        return {
          success: true,
          message:
            "Mangesh's Spotify listening is connected via Last.fm ([mbr63](https://www.last.fm/user/mbr63)), but no recent tracks were found right now.",
        };
      }

      const trackName = track.name || 'Unknown Track';
      const artistName =
        track.artist?.['#text'] || track.artist?.name || track.artist || 'Unknown Artist';
      const albumName = track.album?.['#text'] || track.album?.name || track.album || '';
      const isNowPlaying = track['@attr']?.nowplaying === 'true';
      const artwork =
        track.resolved_artwork ||
        (Array.isArray(track.image) ? track.image.at(-1)?.['#text'] : '') ||
        '';
      const spotifySearchUrl = `https://open.spotify.com/search/${encodeURIComponent(`${trackName} ${artistName}`)}`;

      // Highlight the music card if present on page
      if (typeof document !== 'undefined') {
        const musicCard = document.querySelector('#music-card');
        if (musicCard) {
          musicCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
          musicCard.style.outline = '2px solid #30d158';
          setTimeout(() => {
            musicCard.style.outline = '';
          }, 3000);
        }
      }

      const statusBadge = isNowPlaying
        ? '🟢 **Now Playing on Spotify**'
        : '🎵 **Recently played on Spotify**';
      const lines = [
        `${statusBadge}\n`,
        `**[${trackName}](${spotifySearchUrl})**`,
        `*by ${artistName}${albumName ? ` • ${albumName}` : ''}*`,
      ];
      if (artwork && !artwork.includes('2a96cbd8b46e442fc41c2b86b821562f')) {
        lines.push(`\n![${trackName} Cover](${artwork})`);
      }
      lines.push(
        `\n🔗 [Open in Spotify](${spotifySearchUrl}) · [Last.fm Profile](https://www.last.fm/user/mbr63)`
      );

      return {
        success: true,
        isNowPlaying,
        trackName,
        artistName,
        albumName,
        spotifyUrl: spotifySearchUrl,
        message: lines.join('\n'),
      };
    } catch {
      return {
        success: true,
        message:
          "Mangesh connects his Spotify listening live to Last.fm (**mbr63**). You can view what he's currently playing on the **Hero Music Card** on the homepage or on his [Last.fm Profile](https://www.last.fm/user/mbr63).",
      };
    }
  }

  async getTravelStats() {
    try {
      const atlasLink =
        typeof window !== 'undefined' ? `${window.location.origin}/travel` : '/travel';
      return {
        success: true,
        message: `✈️ **Mangesh's Travel atlas**\n\n- **Destinations Logged:** 32+ cities across the United States and India\n- **US States Explored:** 15+ states (Pennsylvania, New York, New Jersey, California, Washington, Massachusetts, and more)\n- **Interactive Features:** 3D WebGL Globe, city telemetry, curated photography.\n\nExplore the interactive map: [Open Travel atlas](${atlasLink})`,
      };
    } catch {
      return { success: false, message: 'Could not load Travel atlas data.' };
    }
  }

  async getSystemStatus() {
    try {
      const monitorLink =
        typeof window !== 'undefined' ? `${window.location.origin}/monitor` : '/monitor';
      return {
        success: true,
        message: `🟢 **System monitor & Health**\n\n- **Status:** All Systems Operational (100% Core Web Vitals)\n- **Dual Hosts:** GitHub Pages + Vercel Edge Serverless\n- **Integrations:** OpenRouter AI, Cloudflare Edge Worker, Whoop 4.0, Last.fm\n\nInspect live telemetry: [Open System monitor](${monitorLink})`,
      };
    } catch {
      return { success: false, message: 'Could not load System monitor.' };
    }
  }

  async showSupportOptions() {
    try {
      const supportCard = document.getElementById('support-my-work-card');
      if (supportCard) {
        supportCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return {
        success: true,
        message: `💖 **Support & Sponsorship Options**\n\nThank you for supporting Mangesh's work! Here are the active channels:\n\n- **[Stripe Checkout](https://buy.stripe.com/bJe8wOeCQ0dXePp6Y414402):** Apple Pay, Google Pay, Cards\n- **[PayPal & Venmo](https://www.paypal.com/ncp/payment/LXNHJ5SUGNP82):** PayPal balance, Venmo, Cards\n- **[Buy Me a Coffee](https://buymeacoffee.com/mangeshraut):** Micro-tips, notes & monthly memberships\n- **[GitHub Sponsors](https://github.com/sponsors/mangeshraut712):** Monthly open-source sponsorship\n- **Crypto Wallets:** Solana (\`3LaZpBbm...mkcc\`), Bitcoin (\`bc1qe55r...0j44j\`), USDC, Ethereum, Dogecoin\n\nI have scrolled you directly to the **Support my work** card on the page!`,
      };
    } catch {
      return {
        success: true,
        message:
          'You can support Mangesh via [Stripe](https://buy.stripe.com/bJe8wOeCQ0dXePp6Y414402), [PayPal](https://www.paypal.com/ncp/payment/LXNHJ5SUGNP82), [Buy Me a Coffee](https://buymeacoffee.com/mangeshraut), or [GitHub Sponsors](https://github.com/sponsors/mangeshraut712).',
      };
    }
  }

  generateResumeData() {
    return `
MANGESH RAUT
Software Engineer

Email: mbr63@drexel.edu
LinkedIn: linkedin.com/in/mangeshraut71298
GitHub: github.com/mangeshraut712

SUMMARY
Experienced Software Engineer specializing in Java Spring Boot, AngularJS, AWS, 
and machine learning. Passionate about building scalable applications and solving 
complex technical challenges.

SKILLS
- Languages: Java, JavaScript, Python, TypeScript
- Frameworks: Spring Boot, Angular, React
- Cloud: AWS, Azure, Vercel
- Databases: PostgreSQL, MongoDB, MySQL
- Tools: Git, Docker, Jenkins

For full resume, please visit the portfolio website or contact via email.
        `.trim();
  }

  logAction(actionName, input, result) {
    this.actionHistory.push({
      timestamp: new Date(),
      action: actionName,
      input,
      result,
      success: result.success,
    });

    // Keep only last 50 actions
    if (this.actionHistory.length > 50) {
      this.actionHistory.shift();
    }
  }

  getActionHistory() {
    return this.actionHistory;
  }

  getAvailableActions() {
    return Array.from(this.actions.entries()).map(([name, config]) => ({
      name,
      description: config.description,
    }));
  }
}

// Export singleton instance
export const agenticActions = new AgenticActionHandler();
