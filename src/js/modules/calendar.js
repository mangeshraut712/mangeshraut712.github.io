import {
  CALENDAR_SYNC_INTERVAL,
  fetchPublicCalendar,
  reconcilePublicCalendar,
} from '../services/calendar-sync.js';
import { LUMA_CALENDARS_URL } from '../utils/luma.js';
import { escapeHtml } from '../utils/escape-html.js';
import { initContactTime } from './contact-time.js';
import { appleCalendarSnapshot } from '../data/apple-calendar-snapshot.js';
import { lumaEventsList } from '../data/luma-events-data.js';
import { portfolioRemindersList } from '../data/portfolio-reminders-data.js';

function ensureContactSolidStyles() {
  const id = 'contact-solid-css';
  const href = 'assets/css/contact-solid.css?v=20260824theme1';
  if (document.getElementById(id) || document.querySelector('link[href*="contact-solid.css"]')) {
    return;
  }
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

export function dateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function isReminderOnDay(reminder, key) {
  return !reminder.isChangelog && reminder.dateKey === key;
}

/**
 * Smart Natural Language Reminder & Event Parser
 * Automatically parses relative dates, times, categories, and tags from plain text.
 */
export function parseNaturalLanguageReminder(rawText, baseDate = new Date()) {
  const currentBase =
    baseDate instanceof Date && !isNaN(baseDate.getTime()) ? baseDate : new Date();
  if (!rawText || typeof rawText !== 'string') {
    return {
      title: 'New Reminder',
      dateKey: dateKey(currentBase.getFullYear(), currentBase.getMonth(), currentBase.getDate()),
      time: 'Scheduled',
      timeOnly: 'Scheduled',
      category: 'reminders',
      tag: 'Task',
      color: 'blue',
      icon: 'bell',
    };
  }

  let text = rawText.trim();
  let targetDate = new Date(
    currentBase.getFullYear(),
    currentBase.getMonth(),
    currentBase.getDate()
  );
  let timeStr = 'Scheduled';
  let category = 'reminders';
  let tag = 'Task';
  let color = 'blue';
  let icon = 'bell';

  const lower = text.toLowerCase();

  // 1. Detect Category / Tag / Color / Icon
  if (/#urgent\b/i.test(lower) || /\burgent\b|\basap\b|\bdeadline\b|\bpriority\b/i.test(lower)) {
    tag = 'Urgent';
    color = 'red';
    icon = 'bolt';
    text = text.replace(/#urgent\b/gi, '').trim();
  } else if (
    /#ai\b/i.test(lower) ||
    /\bai\b|\bllm\b|\bmodel\b|\bgpt\b|\bclaude\b|\bagent\b/i.test(lower)
  ) {
    tag = 'AI';
    color = 'purple';
    icon = 'brain';
    text = text.replace(/#ai\b/gi, '').trim();
  } else if (/#design\b/i.test(lower) || /\bdesign\b|\bui\b|\bux\b|\bfigma\b/i.test(lower)) {
    tag = 'Design';
    color = 'blue';
    icon = 'palette';
    text = text.replace(/#design\b/gi, '').trim();
  } else if (/#birthday\b/i.test(lower) || /\bbirthday\b|\bbday\b/i.test(lower)) {
    tag = 'Birthday';
    color = 'pink';
    icon = 'cake-candles';
    category = 'birthdays';
    text = text.replace(/#birthday\b/gi, '').trim();
  } else if (
    /#meetup\b/i.test(lower) ||
    /\bmeetup\b|\bhackathon\b|\bconference\b|\bworkshop\b/i.test(lower)
  ) {
    tag = 'Event';
    color = 'green';
    icon = 'ticket';
    category = 'events';
    text = text.replace(/#meetup\b/gi, '').trim();
  } else if (
    /#sync\b/i.test(lower) ||
    /\bsync\b|\b1:1\b|\bcall\b|\bmeeting\b|\bcatchup\b/i.test(lower)
  ) {
    tag = 'Sync';
    color = 'blue';
    icon = 'handshake';
    text = text.replace(/#sync\b/gi, '').trim();
  }

  // 2. Relative & Named Date Parsing
  const monthNames = [
    'jan',
    'feb',
    'mar',
    'apr',
    'may',
    'jun',
    'jul',
    'aug',
    'sep',
    'oct',
    'nov',
    'dec',
  ];
  const fullMonthNames = [
    'january',
    'february',
    'march',
    'april',
    'may',
    'june',
    'july',
    'august',
    'september',
    'october',
    'november',
    'december',
  ];
  const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const dayShortNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  let matchedDate = false;

  // "tomorrow" / "tmrw"
  if (/\b(?:tomorrow|tmrw)\b/i.test(text)) {
    targetDate.setDate(targetDate.getDate() + 1);
    text = text.replace(/\b(?:tomorrow|tmrw)\b/gi, '').trim();
    matchedDate = true;
  }
  // "today" / "tonight"
  else if (/\b(?:today|tonight)\b/i.test(text)) {
    text = text.replace(/\b(?:today|tonight)\b/gi, '').trim();
    matchedDate = true;
  }
  // "in X days"
  else if (/\bin\s+(\d+)\s+days?\b/i.test(text)) {
    const m = text.match(/\bin\s+(\d+)\s+days?\b/i);
    if (m) {
      targetDate.setDate(targetDate.getDate() + parseInt(m[1], 10));
      text = text.replace(/\bin\s+\d+\s+days?\b/gi, '').trim();
      matchedDate = true;
    }
  }
  // "next Monday" / "this Friday" / "on Friday"
  else if (
    /\b(?:next|this|on)?\s*(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/i.test(
      text
    )
  ) {
    const m = text.match(
      /\b(?:next|this|on)?\s*(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/i
    );
    if (m) {
      const dayTargetStr = m[1].toLowerCase();
      let targetDayIdx = dayNames.indexOf(dayTargetStr);
      if (targetDayIdx === -1) targetDayIdx = dayShortNames.indexOf(dayTargetStr);
      if (targetDayIdx !== -1) {
        const currentDayIdx = targetDate.getDay();
        let daysUntil = (targetDayIdx - currentDayIdx + 7) % 7;
        if (daysUntil === 0) daysUntil = 7;
        targetDate.setDate(targetDate.getDate() + daysUntil);
        text = text.replace(m[0], '').trim();
        matchedDate = true;
      }
    }
  }

  // Explicit date: "Sep 15", "September 15", "15 Sep", "2026-09-15"
  if (!matchedDate) {
    const isoMatch = text.match(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/);
    if (isoMatch) {
      targetDate = new Date(
        parseInt(isoMatch[1], 10),
        parseInt(isoMatch[2], 10) - 1,
        parseInt(isoMatch[3], 10)
      );
      text = text.replace(isoMatch[0], '').trim();
    } else {
      const monthRegex = new RegExp(
        `\\b(?:on\\s+)?(${fullMonthNames.join('|')}|${monthNames.join('|')})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d\\d))?\\b`,
        'i'
      );
      const mMatch = text.match(monthRegex);
      if (mMatch) {
        const mStr = mMatch[1].toLowerCase().slice(0, 3);
        const mIdx = monthNames.indexOf(mStr);
        const dayVal = parseInt(mMatch[2], 10);
        const yearVal = mMatch[3] ? parseInt(mMatch[3], 10) : targetDate.getFullYear();
        if (mIdx !== -1 && dayVal >= 1 && dayVal <= 31) {
          targetDate = new Date(yearVal, mIdx, dayVal);
          text = text.replace(mMatch[0], '').trim();
        }
      }
    }
  }

  // 3. Time Parsing: "at 3pm", "3:30pm", "10:00 AM", "14:00", "at noon"
  const timeRegex =
    /\b(?:at\s+)?(?:(\d{1,2})(?::(\d{2}))?\s*(am|pm)|(\d{1,2}):(\d{2})|noon|midnight)\b/i;
  const tMatch = text.match(timeRegex);
  if (tMatch) {
    const rawMatch = tMatch[0];
    const matchLower = rawMatch.toLowerCase();
    if (matchLower.includes('noon')) {
      timeStr = '12:00 PM';
    } else if (matchLower.includes('midnight')) {
      timeStr = '12:00 AM';
    } else if (tMatch[1] && tMatch[3]) {
      const hh = parseInt(tMatch[1], 10);
      const mm = tMatch[2] ? tMatch[2] : '00';
      const ampm = tMatch[3].toUpperCase();
      timeStr = `${hh}:${mm} ${ampm}`;
    } else if (tMatch[4] && tMatch[5]) {
      const hh = parseInt(tMatch[4], 10);
      const mm = tMatch[5];
      const ampm = hh >= 12 ? 'PM' : 'AM';
      const dispH = hh % 12 || 12;
      timeStr = `${dispH}:${mm} ${ampm}`;
    }
    text = text.replace(rawMatch, '').trim();
  }

  // Clean up residual prepositions / punctuation
  text = text.replace(/^(?:at|on|for|to|remind me to|reminder:?)\s+/i, '');
  text = text.replace(/\s+(?:at|on|for)\s*$/i, '');
  text = text.replace(/^[-,.:;\s]+|[-,.:;\s]+$/g, '').trim();

  const finalTitle = text || 'New Reminder';
  const finalKey = dateKey(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
  const monthAbbr = targetDate.toLocaleString('en-US', { month: 'short' });
  const displayTime =
    timeStr !== 'Scheduled'
      ? `${monthAbbr} ${targetDate.getDate()} · ${timeStr}`
      : `${monthAbbr} ${targetDate.getDate()} · Scheduled`;

  return {
    title: finalTitle,
    dateKey: finalKey,
    time: displayTime,
    timeOnly: timeStr,
    category,
    tag,
    color,
    icon,
  };
}

/**
 * Collapse Gmail / Outlook / Apple / Luma title variants onto one canonical name.
 * Strips RSVP prefixes, ticket prefixes, and status suffixes used by calendar copies.
 */
export function normalizeCalendarTitle(title) {
  if (!title || typeof title !== 'string') return '';
  return title
    .replace(/^(?:declined|tentative|accepted|cancelled|canceled):\s*/i, '')
    .replace(/^ticket:\s*/i, '')
    .replace(/\s*\[(?:pending|waitlisted|attended|going|done|invited|submitted)\]\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function calendarTitlesMatch(left, right) {
  const a = normalizeCalendarTitle(left).toLowerCase();
  const b = normalizeCalendarTitle(right).toLowerCase();
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

export class CalendarWidget {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    const now = new Date();
    this.date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    this.selectedDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    this.selectedDayCell = null;
    this.selectedDayFilter = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
    this.activeFilter = 'month';
    this.showAllReminders = false;
    this.viewMode = 'month';
    this.searchQuery = '';
    this.aiBriefData = null;
    this.syncState = { configured: false, lastSuccessAt: null, stale: false };

    // Public 2026 snapshot from visible Apple, Google, and Outlook calendars.
    const importedEvents = (appleCalendarSnapshot.events || []).map(event => ({
      ...event,
      isSynced: true,
    }));

    // Verified real-world Luma event tickets and community schedule (mbr63@drexel.edu)
    const lumaEvents = lumaEventsList.map(event => ({
      ...event,
      isSynced: true,
      sourceFreshness: 'snapshot',
    }));

    // Core developer reminders and active portfolio tasks
    const devReminders = portfolioRemindersList.map(item => ({ ...item }));

    // Combine all calendar sources with deduplication by id and date/text
    this.reminders = [...importedEvents];
    for (const item of lumaEvents) {
      const matches = this.reminders.filter(
        r =>
          r.id === item.id ||
          item.calendarSourceIds?.includes(r.id) ||
          (r.text &&
            item.text &&
            normalizeCalendarTitle(r.text).toLowerCase() ===
              normalizeCalendarTitle(item.text).toLowerCase() &&
            r.dateKey === item.dateKey)
      );
      this.reminders = this.reminders.filter(r => !matches.includes(r));
      const imported = matches[0];
      const sameDay = matches.filter(r => r.dateKey === item.dateKey);
      const timing =
        sameDay.find(r => r.sourceCalendars?.includes('Google Calendar')) || sameDay[0];
      this.reminders.push({
        ...imported,
        ...item,
        id: imported?.id || item.id,
        endAt: item.endAt || timing?.endAt,
        endDateKey: timing?.endDateKey || item.dateKey,
        sourceCalendars: [...new Set(matches.flatMap(r => r.sourceCalendars || []).concat('Luma'))],
      });
    }
    for (const item of devReminders) {
      if (!this.reminders.some(r => r.id === item.id)) {
        this.reminders.push(item);
      }
    }

    // Sort chronologically
    this.reminders.sort(
      (a, b) =>
        (a.dateKey || '').localeCompare(b.dateKey || '') ||
        (a.time || '').localeCompare(b.time || '')
    );

    // Load local storage persisted reminders & completion states
    this.loadPersistedReminders();
  }

  loadPersistedReminders() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const stored = window.localStorage.getItem('mangesh_portfolio_reminders');
      if (!stored) return;
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && item.id && item.isCustomUserReminder) {
            const exists = this.reminders.some(r => r.id === item.id);
            if (!exists) {
              this.reminders.unshift(item);
            }
          }
        }
        const completionMap = new Map();
        for (const item of parsed) {
          if (item && item.id !== undefined && typeof item.completed === 'boolean') {
            completionMap.set(item.id, item.completed);
          }
        }
        for (const r of this.reminders) {
          if (r.isCustomUserReminder && completionMap.has(r.id)) {
            r.completed = completionMap.get(r.id);
          }
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  persistReminders() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const toSave = this.reminders
        .filter(r => r.isCustomUserReminder || r.completed)
        .map(r => ({
          id: r.id,
          text: r.text,
          time: r.time,
          dateKey: r.dateKey,
          category: r.category,
          tag: r.tag,
          color: r.color,
          icon: r.icon,
          completed: Boolean(r.completed),
          isCustomUserReminder: Boolean(r.isCustomUserReminder),
        }));
      window.localStorage.setItem('mangesh_portfolio_reminders', JSON.stringify(toSave));
    } catch {
      // Ignore storage write errors
    }
  }

  checkScheduleConflict(targetDateKey, timeStr = '') {
    if (!targetDateKey) {
      return { hasConflict: false, conflictItem: null, countOnDay: 0, message: '' };
    }

    const itemsOnDay = this.reminders.filter(r => isReminderOnDay(r, targetDateKey));

    if (itemsOnDay.length === 0) {
      return {
        hasConflict: false,
        conflictItem: null,
        countOnDay: 0,
        message: 'No listed items on this day. Check your private calendars for conflicts.',
      };
    }

    if (timeStr && timeStr !== 'Scheduled' && timeStr !== 'All Day') {
      const normalizedTime = timeStr.toLowerCase().replace(/\s+/g, '');
      const exactTimeConflict = itemsOnDay.find(r => {
        if (!r.time) return false;
        const rTime = r.time.toLowerCase().replace(/\s+/g, '');
        return rTime.includes(normalizedTime);
      });

      if (exactTimeConflict) {
        return {
          hasConflict: true,
          conflictItem: exactTimeConflict,
          countOnDay: itemsOnDay.length,
          message: `Time conflict: "${exactTimeConflict.text}" is already scheduled at ${exactTimeConflict.time}.`,
        };
      }
    }

    if (itemsOnDay.length >= 3) {
      return {
        hasConflict: false,
        isDense: true,
        conflictItem: itemsOnDay[0],
        countOnDay: itemsOnDay.length,
        message: `Notice: ${itemsOnDay.length} items already scheduled on this day.`,
      };
    }

    return {
      hasConflict: false,
      conflictItem: itemsOnDay[0],
      countOnDay: itemsOnDay.length,
      message: `${itemsOnDay.length} existing item(s) on this date.`,
    };
  }

  generateDailyBrief(targetDateKey) {
    const key =
      targetDateKey ||
      this.selectedDayFilter ||
      dateKey(this.date.getFullYear(), this.date.getMonth(), this.date.getDate());

    const items = this.reminders.filter(r => isReminderOnDay(r, key));

    const lumaItems = items.filter(r => r.isLuma || r.lumaUrl);
    const birthdays = items.filter(r => r.category === 'birthdays');
    const tasks = items.filter(r => r.category === 'reminders');
    const going = lumaItems.filter(r => r.lumaStatus === 'going');
    const waitlisted = lumaItems.filter(r => r.lumaStatus === 'waitlisted');
    const pending = lumaItems.filter(r => r.lumaStatus === 'pending');
    const invited = lumaItems.filter(r => r.lumaStatus === 'invited');
    const done = lumaItems.filter(r => r.lumaStatus === 'done' || r.lumaStatus === 'attended');

    let density = 'Clear';
    if (items.length >= 3) density = 'High Density';
    else if (items.length > 0) density = 'Moderate';

    let summaryText;
    if (items.length === 0) {
      summaryText = 'No listed items on this day. Private calendars may contain other events.';
    } else {
      const parts = [];
      if (birthdays.length > 0) {
        parts.push(`Celebrate ${birthdays.map(b => b.text).join(', ')}`);
      }
      if (going.length > 0) {
        parts.push(
          `RSVP confirmed for ${going.length} event(s): ${going.map(e => e.text).join('; ')}`
        );
      }
      if (waitlisted.length > 0) {
        parts.push(
          `Waitlisted for ${waitlisted.length} event(s): ${waitlisted.map(e => e.text).join('; ')}`
        );
      }
      if (pending.length > 0) {
        parts.push(`Registration submitted for ${pending.length} event(s)`);
      }
      if (invited.length > 0) {
        parts.push(`Invited to ${invited.length} event(s); RSVP not confirmed`);
      }
      if (done.length > 0) {
        parts.push(`Attended ${done.length} past community event(s)`);
      }
      if (tasks.length > 0) {
        const completedTasks = tasks.filter(t => t.completed).length;
        parts.push(`${tasks.length} task(s) on schedule (${completedTasks} completed)`);
      }
      summaryText = parts.length
        ? parts.join('. ') + '.'
        : items.map(item => item.text || 'Calendar item').join(' · ');
    }

    this.aiBriefData = {
      dateKey: key,
      density,
      totalCount: items.length,
      lumaCount: lumaItems.length,
      tasksCount: tasks.length,
      birthdaysCount: birthdays.length,
      summaryText,
      items,
    };

    this.render();
    return this.aiBriefData;
  }

  init() {
    if (!this.container) return;
    if (typeof window !== 'undefined') {
      window.calendarWidget?.stopSync?.();
      window.calendarWidget = this;
    }
    ensureContactSolidStyles();
    if (this.selectedDate) {
      this.selectedDayFilter = dateKey(
        this.selectedDate.getFullYear(),
        this.selectedDate.getMonth(),
        this.selectedDate.getDate()
      );
    } else if (this.date) {
      this.selectedDate = new Date(
        this.date.getFullYear(),
        this.date.getMonth(),
        this.date.getDate()
      );
      this.selectedDayFilter = dateKey(
        this.selectedDate.getFullYear(),
        this.selectedDate.getMonth(),
        this.selectedDate.getDate()
      );
    }
    this.render();
    this.startSync();
  }

  startSync() {
    this.stopSync();
    const controller = new AbortController();
    this.syncController = controller;
    const refresh = async () => {
      if (document.hidden || this.syncPending) return;
      this.syncPending = true;
      try {
        const snapshot = await fetchPublicCalendar(undefined, controller.signal);
        if (controller.signal.aborted) return;
        this.reminders = reconcilePublicCalendar(this.reminders, snapshot);
        this.syncState = {
          configured: snapshot.configured,
          lastSuccessAt: snapshot.lastSuccessAt || this.syncState.lastSuccessAt,
          stale: Boolean(snapshot.stale),
        };
        this.aiBriefData = null;
      } catch {
        if (controller.signal.aborted) return;
        this.syncState.stale = true;
      } finally {
        this.syncPending = false;
      }
      if (!controller.signal.aborted) this.render({ sync: true });
    };
    this.syncVisibility = () => {
      clearInterval(this.syncTimer);
      if (!document.hidden) {
        void refresh();
        this.syncTimer = setInterval(refresh, CALENDAR_SYNC_INTERVAL);
      }
    };
    document.addEventListener('visibilitychange', this.syncVisibility);
    this.syncVisibility();
  }

  stopSync() {
    this.syncController?.abort();
    clearInterval(this.syncTimer);
    if (this.syncVisibility) document.removeEventListener('visibilitychange', this.syncVisibility);
  }

  getLiveEventDays(year, month) {
    const eventDays = new Set();

    // Check synced Apple events and browser-created reminders for this month.
    for (const r of this.reminders) {
      if (r.dateKey && r.dateKey.length >= 10) {
        const parts = r.dateKey.split('-');
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        const d = parseInt(parts[2], 10);
        if (y === year && m === month) {
          eventDays.add(d);
        }
      }
    }

    return eventDays;
  }

  getEventDotColor(year, month, day) {
    const dKey = dateKey(year, month, day);

    const birthdayMatch = this.reminders.find(
      r => r.category === 'birthdays' && isReminderOnDay(r, dKey)
    );
    if (birthdayMatch) return 'dot-pink';

    const holidayMatch = this.reminders.find(
      r => r.category === 'holidays' && isReminderOnDay(r, dKey)
    );
    if (holidayMatch) return 'dot-gold';

    return 'dot-blue';
  }

  getFilteredReminders() {
    let list = this.reminders;

    // Apply text search query across title, host, location, tag, time, dateKey
    if (this.searchQuery && typeof this.searchQuery === 'string') {
      const q = this.searchQuery.trim().toLowerCase();
      if (q) {
        list = list.filter(r => {
          const textMatch = r.text && r.text.toLowerCase().includes(q);
          const hostMatch = r.lumaHost && r.lumaHost.toLowerCase().includes(q);
          const locMatch = r.location && r.location.toLowerCase().includes(q);
          const tagMatch = r.tag && r.tag.toLowerCase().includes(q);
          const timeMatch = r.time && r.time.toLowerCase().includes(q);
          const dateMatch = r.dateKey && r.dateKey.toLowerCase().includes(q);
          return textMatch || hostMatch || locMatch || tagMatch || timeMatch || dateMatch;
        });
        return list.filter(r => !r.isChangelog);
      }
    }

    if (this.activeFilter === 'upcoming' || this.activeFilter === 'past') {
      const now = new Date();
      const today = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
      return list
        .filter(
          r =>
            !r.isChangelog &&
            r.dateKey &&
            (this.activeFilter === 'past' ? r.dateKey < today : r.dateKey >= today)
        )
        .sort((left, right) =>
          this.activeFilter === 'past'
            ? right.dateKey.localeCompare(left.dateKey)
            : left.dateKey.localeCompare(right.dateKey)
        );
    }

    if (this.activeFilter === 'month') {
      const prefix = `${this.date.getFullYear()}-${String(this.date.getMonth() + 1).padStart(2, '0')}-`;
      return list.filter(r => r.dateKey?.startsWith(prefix));
    }

    // Filter by specific day if activeFilter === 'day'
    if (this.activeFilter === 'day') {
      const targetDateKey =
        this.selectedDayFilter ||
        dateKey(this.date.getFullYear(), this.date.getMonth(), this.date.getDate());
      return list.filter(r => isReminderOnDay(r, targetDateKey));
    }

    if (this.activeFilter === 'week') {
      const first = new Date(this.selectedDate);
      first.setDate(first.getDate() - first.getDay());
      const startKey = dateKey(first.getFullYear(), first.getMonth(), first.getDate());
      first.setDate(first.getDate() + 7);
      const endKey = dateKey(first.getFullYear(), first.getMonth(), first.getDate());
      return list.filter(r => r.dateKey >= startKey && r.dateKey < endKey);
    }

    if (this.activeFilter === 'year') {
      return list.filter(r => r.dateKey?.startsWith(`${this.date.getFullYear()}-`));
    }

    // Filter by category tab
    if (this.activeFilter === 'luma') {
      return list.filter(r => (r.isLuma || r.lumaUrl) && !r.isChangelog);
    }
    if (this.activeFilter === 'events') {
      return list.filter(r => r.category === 'events');
    }
    if (this.activeFilter === 'reminders') {
      return list.filter(r => r.category === 'reminders');
    }
    if (this.activeFilter === 'birthdays') {
      return list.filter(r => r.category === 'birthdays');
    }
    if (this.activeFilter === 'holidays') {
      return list.filter(r => r.category === 'holidays');
    }
    if (this.activeFilter === 'changelog') {
      return list.filter(r => r.category === 'changelog' || r.isChangelog);
    }

    // "all" shows all tasks, events, and birthdays (excluding changelog entries)
    return list.filter(r => !r.isChangelog);
  }

  renderCalendarView(year, month) {
    if (this.viewMode === 'year') {
      const monthNames = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
      ];
      return `<div class="calendar-year-view" aria-label="${year} calendar overview">${monthNames
        .map((label, index) => {
          const prefix = `${year}-${String(index + 1).padStart(2, '0')}-`;
          const count = this.reminders.filter(item => item.dateKey?.startsWith(prefix)).length;
          return `<button type="button" class="calendar-year-month" data-month="${index}" aria-label="${label} ${year}, ${count} items"><strong>${label}</strong><span>${count} ${count === 1 ? 'item' : 'items'}</span></button>`;
        })
        .join('')}</div>`;
    }

    const days = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const selected = this.selectedDate || new Date(year, month, 1);
    if (this.viewMode === 'day') {
      const key = dateKey(selected.getFullYear(), selected.getMonth(), selected.getDate());
      const count = this.reminders.filter(item => item.dateKey === key).length;
      return `<div class="calendar-day-view"><strong>${selected.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</strong><span>${count} ${count === 1 ? 'item' : 'items'} on this day</span></div>`;
    }

    const first = this.viewMode === 'week' ? new Date(selected) : new Date(year, month, 1);
    if (this.viewMode === 'week') first.setDate(first.getDate() - first.getDay());
    const count = this.viewMode === 'week' ? 7 : new Date(year, month + 1, 0).getDate();
    const blanks = this.viewMode === 'week' ? 0 : first.getDay();
    let cells = Array.from({ length: blanks }, () => '<span class="day-cell empty"></span>');
    for (let index = 0; index < count; index++) {
      const current = new Date(first);
      current.setDate(first.getDate() + index);
      const key = dateKey(current.getFullYear(), current.getMonth(), current.getDate());
      const today = new Date();
      const isToday = key === dateKey(today.getFullYear(), today.getMonth(), today.getDate());
      const selectedKey = dateKey(selected.getFullYear(), selected.getMonth(), selected.getDate());
      const hasEvent = this.reminders.some(item => item.dateKey === key);
      const classes = [
        'day-cell',
        isToday ? 'today' : '',
        key === selectedKey ? 'selected' : '',
        hasEvent ? 'has-event' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const dot = hasEvent
        ? `<span class="event-dot ${this.getEventDotColor(current.getFullYear(), current.getMonth(), current.getDate())}" aria-hidden="true"></span>`
        : '';
      cells.push(
        `<button type="button" class="${classes}" data-date-key="${key}" aria-label="${current.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}">${current.getDate()}${dot}</button>`
      );
    }
    return `<div class="ios-weekdays">${days.map(day => `<span>${day}</span>`).join('')}</div><div class="ios-grid ${this.viewMode === 'week' ? 'week-view' : ''}">${cells.join('')}</div>`;
  }

  render({ searchOnly = false, sync = false } = {}) {
    // A calendar refresh must not detach the live IME composition target.
    if (this.composingSearch && this.composingSearch === document.activeElement) {
      this.refreshAfterComposition = true;
      return;
    }
    const refreshCalendar = sync || this.refreshAfterComposition;
    this.refreshAfterComposition = false;
    const input = this.container.querySelector('.reminders-search-input');
    const selection =
      input && document.activeElement === input
        ? [input.selectionStart, input.selectionEnd, input.selectionDirection]
        : null;
    const monthNames = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    const year = this.date.getFullYear();
    const month = this.date.getMonth();
    const today = new Date().getDate();
    const filteredReminders = this.getFilteredReminders();

    const currentDayKey =
      this.selectedDayFilter ||
      dateKey(year, month, this.selectedDate ? this.selectedDate.getDate() : today);
    const dayMatchesCount = this.reminders.filter(r => isReminderOnDay(r, currentDayKey)).length;

    const totalEventsCount = this.reminders.filter(
      r => r.category === 'events' && !r.isChangelog
    ).length;
    const totalLumaCount = this.reminders.filter(
      r => (r.isLuma || r.lumaUrl) && !r.isChangelog
    ).length;
    const totalRemindersCount = this.reminders.filter(
      r => r.category === 'reminders' && !r.isChangelog
    ).length;
    const totalBirthdaysCount = this.reminders.filter(
      r => r.category === 'birthdays' && !r.isChangelog
    ).length;
    const totalHolidaysCount = this.reminders.filter(r => r.category === 'holidays').length;
    const totalCount = this.reminders.filter(r => !r.isChangelog).length;
    const nowKey = dateKey(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
    const upcomingCount = this.reminders.filter(
      r => !r.isChangelog && r.dateKey && r.dateKey >= nowKey
    ).length;

    const pastCount = this.reminders.filter(
      r => !r.isChangelog && r.dateKey && r.dateKey < nowKey
    ).length;

    const now = new Date();
    const currentYear = now.getFullYear();
    const yearStart = Date.UTC(currentYear, 0, 1);
    const yearEnd = Date.UTC(currentYear + 1, 0, 1);
    const totalYearDays = (yearEnd - yearStart) / 86400000;
    const elapsedDays =
      (Date.UTC(currentYear, now.getMonth(), now.getDate()) - yearStart) / 86400000 + 1;
    const daysLeft = totalYearDays - elapsedDays;
    const percentPassed = Math.round((elapsedDays / totalYearDays) * 100);

    let html = `
      <div class="ios-widget-wrapper">
        <!-- Calendar Section -->
        <div class="ios-calendar-section">
          <div class="ios-header">
            <div class="month-title">
              <span class="current-month">${monthNames[month]}</span>
              <span class="current-year">${year}</span>
            </div>
            <div class="ios-actions">
              <button type="button" class="ios-btn icon-only" title="Previous ${this.viewMode}" aria-label="Previous ${this.viewMode}"><i class="fas fa-chevron-left" aria-hidden="true"></i></button>
              <button type="button" class="ios-btn today-btn" title="Go to Today" aria-label="Go to today"><i class="fas fa-calendar-day" aria-hidden="true"></i></button>
              <button type="button" class="ios-btn icon-only" title="Next ${this.viewMode}" aria-label="Next ${this.viewMode}"><i class="fas fa-chevron-right" aria-hidden="true"></i></button>
            </div>
          </div>
          
          <div class="calendar-view-switch" role="group" aria-label="Calendar view">
            ${['day', 'week', 'month', 'year'].map(mode => `<button type="button" data-calendar-view="${mode}" aria-pressed="${this.viewMode === mode}" class="${this.viewMode === mode ? 'active' : ''}">${mode[0].toUpperCase() + mode.slice(1)}</button>`).join('')}
          </div>
          ${this.renderCalendarView(year, month)}
          <section id="contact-panchang" class="contact-panchang" aria-label="Official Kalnirnay Panchang"></section>
        </div>

        <!-- Reminders Section -->
        <div class="ios-reminders-section">
          <div class="reminders-header">
            <div class="reminders-title">
              <i class="fas fa-list-check" aria-hidden="true"></i>
              <span>Events &amp; Reminders</span>
            </div>
            <div class="reminders-header-actions">
              <button type="button" class="ios-btn-small" title="Add Reminder" aria-label="Add new reminder"><i class="fas fa-plus" aria-hidden="true"></i> New</button>
            </div>
          </div>

          <div class="year-progress-widget">
            <div class="year-progress-caption"><span>${currentYear} · ${percentPassed}% complete</span><span>${daysLeft} days left</span></div>
            <progress class="year-progress-track" value="${elapsedDays}" max="${totalYearDays}" aria-label="Year ${currentYear} progress">${percentPassed}%</progress>
          </div>

          <!-- Calendar Search Bar -->
          <div class="calendar-search-wrap">
            <div class="calendar-search-box">
              <i class="fas fa-search search-icon" aria-hidden="true"></i>
              <input type="search" class="reminders-search-input" placeholder="Search events, meetups, reminders, tags..." value="${escapeHtml(this.searchQuery)}" aria-label="Search calendar and reminders">
              ${this.searchQuery ? `<button type="button" class="calendar-search-clear" aria-label="Clear search"><i class="fas fa-times" aria-hidden="true"></i></button>` : ''}
            </div>
          </div>

          <!-- Category Filter Tabs -->
          <div class="calendar-filter-tabs" role="group" aria-label="Filter events by category">
            <button type="button" class="filter-tab ${this.activeFilter === 'upcoming' ? 'active' : ''}" data-filter="upcoming" aria-pressed="${this.activeFilter === 'upcoming'}">
              <i class="fas fa-arrow-right" aria-hidden="true"></i> Upcoming (${upcomingCount})
            </button>
            <button type="button" class="filter-tab ${this.activeFilter === 'past' ? 'active' : ''}" data-filter="past" aria-pressed="${this.activeFilter === 'past'}">
              <i class="fas fa-clock-rotate-left" aria-hidden="true"></i> Past (${pastCount})
            </button>
            <button type="button" class="filter-tab ${this.activeFilter === 'day' ? 'active' : ''}" data-filter="day" aria-pressed="${this.activeFilter === 'day'}">
              <i class="fas fa-calendar-day" aria-hidden="true"></i> Day (${dayMatchesCount})
            </button>
            <button type="button" class="filter-tab ${this.activeFilter === 'all' ? 'active' : ''}" data-filter="all" aria-pressed="${this.activeFilter === 'all'}">
              <i class="fas fa-layer-group" aria-hidden="true"></i> All (${totalCount})
            </button>
            <button type="button" class="filter-tab ${this.activeFilter === 'events' ? 'active' : ''}" data-filter="events" aria-pressed="${this.activeFilter === 'events'}">
              <i class="fas fa-calendar-check" aria-hidden="true"></i> Events (${totalEventsCount})
            </button>
            <button type="button" class="filter-tab ${this.activeFilter === 'luma' ? 'active' : ''}" data-filter="luma" aria-pressed="${this.activeFilter === 'luma'}">
              <i class="fas fa-ticket" aria-hidden="true"></i> Luma (${totalLumaCount})
            </button>
            <button type="button" class="filter-tab ${this.activeFilter === 'birthdays' ? 'active' : ''}" data-filter="birthdays" aria-pressed="${this.activeFilter === 'birthdays'}">
              <i class="fas fa-cake-candles" aria-hidden="true"></i> Birthdays (${totalBirthdaysCount})
            </button>
            <button type="button" class="filter-tab ${this.activeFilter === 'holidays' ? 'active' : ''}" data-filter="holidays" aria-pressed="${this.activeFilter === 'holidays'}">
              <i class="fas fa-star" aria-hidden="true"></i> Holidays (${totalHolidaysCount})
            </button>
            <button type="button" class="filter-tab ${this.activeFilter === 'reminders' ? 'active' : ''}" data-filter="reminders" aria-pressed="${this.activeFilter === 'reminders'}">
              <i class="fas fa-list-check" aria-hidden="true"></i> Tasks (${totalRemindersCount})
            </button>
          </div>

          <!-- Day Inspector Banner (when filtering by selected date) -->
          ${
            this.activeFilter === 'day' && this.selectedDate
              ? `
            <div class="day-inspector-banner">
              <div class="day-inspector-info">
                <i class="fas fa-calendar-check" aria-hidden="true"></i>
                <span>Showing items for <strong>${monthNames[this.selectedDate.getMonth()]} ${this.selectedDate.getDate()}, ${this.selectedDate.getFullYear()}</strong></span>
              </div>
              <div class="day-inspector-actions">
                <button type="button" class="day-inspector-ai-brief" title="Generate AI Daily Brief" aria-label="Generate AI Daily Brief">
                  <i class="fas fa-wand-magic-sparkles" aria-hidden="true"></i> AI Brief
                </button>
                <button type="button" class="day-inspector-clear" aria-label="View all days">
                  <i class="fas fa-times" aria-hidden="true"></i> All Items
                </button>
              </div>
            </div>
          `
              : ''
          }

          <!-- AI Daily Briefing HUD -->
          ${
            this.aiBriefData
              ? `
            <div class="ai-daily-brief-hud" role="region" aria-label="AI Daily Briefing">
              <div class="ai-brief-header">
                <div class="ai-brief-title">
                  <i class="fas fa-wand-magic-sparkles" aria-hidden="true"></i>
                  <span>AI Daily Brief · ${escapeHtml(this.aiBriefData.density)}</span>
                </div>
                <div class="ai-brief-actions">
                  <button type="button" class="ai-brief-discuss-btn" title="Discuss in AssistMe" aria-label="Discuss in AssistMe">
                    <i class="fas fa-comments" aria-hidden="true"></i> Discuss in AssistMe
                  </button>
                  <button type="button" class="ai-brief-dismiss-btn" title="Dismiss Brief" aria-label="Dismiss Brief">
                    <i class="fas fa-times" aria-hidden="true"></i>
                  </button>
                </div>
              </div>
              <div class="ai-brief-body">
                <p class="ai-brief-summary">${escapeHtml(this.aiBriefData.summaryText)}</p>
                <div class="ai-brief-stats">
                  <span class="brief-stat-chip"><i class="fas fa-calendar-day" aria-hidden="true"></i> ${this.aiBriefData.totalCount} item(s)</span>
                  ${this.aiBriefData.lumaCount > 0 ? `<span class="brief-stat-chip tag-luma"><i class="fas fa-ticket" aria-hidden="true"></i> ${this.aiBriefData.lumaCount} Luma</span>` : ''}
                  ${this.aiBriefData.tasksCount > 0 ? `<span class="brief-stat-chip tag-blue"><i class="fas fa-list-check" aria-hidden="true"></i> ${this.aiBriefData.tasksCount} task(s)</span>` : ''}
                  ${this.aiBriefData.birthdaysCount > 0 ? `<span class="brief-stat-chip tag-pink"><i class="fas fa-cake-candles" aria-hidden="true"></i> ${this.aiBriefData.birthdaysCount} Birthday</span>` : ''}
                </div>
              </div>
            </div>
          `
              : ''
          }
          
          <div class="reminders-list ${this.showAllReminders ? 'is-expanded' : ''}" id="reminders-list-container" role="region" aria-label="Calendar events and reminders" tabindex="0">
            ${
              filteredReminders.length === 0
                ? `
              <div class="day-empty-state">
                <div class="empty-state-icon">
                  <i class="fas fa-calendar-plus" aria-hidden="true"></i>
                </div>
                <div class="empty-state-title">No matching items</div>
                <div class="empty-state-subtitle">No items match this date or filter. Try another view or browse the full year.</div>
                <div class="empty-state-actions">
                  <button type="button" class="empty-action-btn show-all-btn">
                    <i class="fas fa-layer-group" aria-hidden="true"></i> View All Items
                  </button>
                </div>
              </div>
            `
                : filteredReminders
                    .map(
                      r => `
              <div class="reminder-card ${r.completed ? 'completed' : ''} accent-${escapeHtml(r.color || 'blue')}" data-id="${escapeHtml(String(r.id))}">
                <div class="card-accent-strip"></div>
                <div class="card-content">
                  <div class="card-header-flex">
                    <span class="card-time"><i class="fas fa-${escapeHtml(r.icon || 'clock')}" aria-hidden="true"></i> ${escapeHtml(r.time)}</span>
                    <div class="card-tags-group">
                      ${r.isCustomUserReminder ? '<span class="card-tag">Local · this browser</span>' : ''}
                      ${r.tag && (!r.lumaHost || r.tag.trim().toLowerCase() !== r.lumaHost.trim().toLowerCase()) ? `<span class="card-tag tag-${escapeHtml(r.color || 'blue')}">${escapeHtml(r.tag)}</span>` : ''}
                      ${(r.isLuma || r.lumaUrl) && !r.lumaStatus ? `<span class="card-tag tag-luma"><i class="fas fa-ticket" aria-hidden="true"></i> Luma</span>` : ''}
                      ${
                        r.lumaStatus
                          ? `
                        <span class="card-tag tag-luma tag-luma-status tag-luma-status--${escapeHtml(r.lumaStatus)}">
                          ${r.isLuma && r.dateKey < nowKey ? 'Past · ' : ''}
                          ${r.lumaStatus === 'going' ? '<i class="fas fa-circle-check" aria-hidden="true"></i> Going' : ''}
                          ${r.lumaStatus === 'waitlisted' ? '<i class="fas fa-clock" aria-hidden="true"></i> Waitlisted' : ''}
                          ${r.lumaStatus === 'pending' ? '<i class="fas fa-hourglass-half" aria-hidden="true"></i> Pending' : ''}
                          ${r.lumaStatus === 'invited' ? '<i class="fas fa-envelope" aria-hidden="true"></i> Invited' : ''}
                          ${r.lumaStatus === 'done' || r.lumaStatus === 'attended' ? '<i class="fas fa-check-double" aria-hidden="true"></i> Attended' : ''}
                        </span>
                      `
                          : ''
                      }
                    </div>
                  </div>
                  <div class="card-title">${escapeHtml(r.text)}</div>
                  ${r.lumaHost ? `<div class="card-host"><i class="fas fa-user-circle" aria-hidden="true"></i> By ${escapeHtml(r.lumaHost)}</div>` : ''}
                  ${r.location ? `<div class="card-location"><i class="fas fa-map-pin" aria-hidden="true"></i> ${escapeHtml(r.location)}</div>` : ''}
                  ${r.url ? `<a class="card-event-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">Event link <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i></a>` : ''}
                  ${r.notes ? `<details class="card-notes"><summary>Event details</summary><p>${escapeHtml(r.notes)}</p></details>` : ''}
                </div>
                <div class="card-action-area">
                  ${
                    r.isLuma || r.lumaUrl
                      ? `
                    <a href="${escapeHtml(r.lumaUrl || LUMA_CALENDARS_URL)}" target="_blank" rel="noopener noreferrer" class="card-action-btn luma-btn" title="View event details on Luma" aria-label="View event details on Luma">
                      <i class="fas fa-ticket" aria-hidden="true"></i>
                    </a>
                  `
                      : ''
                  }
                  <button type="button" class="card-action-btn ask-ai-btn" data-id="${escapeHtml(String(r.id))}" title="Ask AI Assistant about this item" aria-label="Ask AI about ${escapeHtml(r.text)}">
                    <i class="fas fa-wand-magic-sparkles" aria-hidden="true"></i>
                  </button>
                  ${
                    r.isCustomUserReminder
                      ? `
                    <button type="button" class="card-action-btn ical-btn" data-id="${escapeHtml(String(r.id))}" title="Export a one-time calendar copy" aria-label="Export ${escapeHtml(r.text)} as a calendar file">
                      <i class="fas fa-download" aria-hidden="true"></i>
                    </button>
                  `
                      : ''
                  }
                  ${
                    !r.isChangelog &&
                    !r.isSynced &&
                    !r.isLuma &&
                    !r.lumaUrl &&
                    r.category !== 'events' &&
                    r.category !== 'birthdays' &&
                    !r.isBirthday
                      ? `
                    <button type="button" class="card-action-btn edit-btn" data-id="${escapeHtml(String(r.id))}" title="Edit text" aria-label="Edit reminder">
                      <i class="fas fa-pen" aria-hidden="true"></i>
                    </button>
                    <button type="button" class="status-circle ${r.completed ? 'checked' : ''}" data-id="${escapeHtml(String(r.id))}" title="Toggle Complete" aria-label="Toggle Complete">
                      <i class="fas fa-check" aria-hidden="true"></i>
                    </button>
                  `
                      : ''
                  }
                </div>
              </div>
            `
                    )
                    .join('')
            }
          </div>
          ${filteredReminders.length > 5 ? `<button type="button" class="reminders-more-button" aria-controls="reminders-list-container" aria-expanded="${this.showAllReminders}">${this.showAllReminders ? 'Show first 5' : `View all ${filteredReminders.length} items`}</button>` : ''}
        </div>
      </div>
    `;

    if ((searchOnly || sync) && input) {
      // Replacing the active search input discards the browser's undo history.
      const template = document.createElement('template');
      template.innerHTML = html;
      if (refreshCalendar) {
        // Replay sync data without detaching the input or its next focus target.
        for (const selector of [
          '.ios-grid, .calendar-year-view, .calendar-day-view',
          '.year-progress-widget',
        ]) {
          this.container
            .querySelector(selector)
            .replaceWith(template.content.querySelector(selector));
        }
        this.container.querySelectorAll('.filter-tab').forEach(tab => {
          const updated = template.content.querySelector(`[data-filter="${tab.dataset.filter}"]`);
          tab.replaceChildren(...updated.childNodes);
        });
        if (!this.aiBriefData) this.container.querySelector('.ai-daily-brief-hud')?.remove();
      }
      const previousClear = this.container.querySelector('.calendar-search-clear');
      const clear = template.content.querySelector('.calendar-search-clear');
      if (!clear) previousClear?.remove();
      else if (!previousClear) input.after(clear);
      this.container.querySelector('.reminders-more-button')?.remove();
      const list = this.container.querySelector('#reminders-list-container');
      const results = template.content.querySelector('#reminders-list-container');
      const more = template.content.querySelector('.reminders-more-button');
      list.replaceWith(results);
      if (more) results.after(more);
      this.bindEvents();
      return;
    }
    this.container.innerHTML = html;
    initContactTime();
    this.bindEvents();
    if (selection) {
      const next = this.container.querySelector('.reminders-search-input');
      next.focus({ preventScroll: true });
      next.setSelectionRange(...selection);
    }
  }

  bindEvents() {
    const moreButton = this.container.querySelector('.reminders-more-button');
    if (moreButton)
      moreButton.onclick = () => {
        this.showAllReminders = !this.showAllReminders;
        this.render();
        this.container.querySelector('.reminders-more-button')?.focus();
      };

    // Month Navigation
    const prevBtn = this.container.querySelector('.ios-actions button:first-child');
    const todayBtn = this.container.querySelector('.today-btn');
    const nextBtn = this.container.querySelector('.ios-actions button:last-child');

    if (prevBtn) prevBtn.onclick = () => this.navigateView(-1);
    if (todayBtn) todayBtn.onclick = () => this.goToToday();
    if (nextBtn) nextBtn.onclick = () => this.navigateView(1);

    this.container.querySelectorAll('[data-calendar-view]').forEach(button => {
      button.onclick = () => this.setViewMode(button.dataset.calendarView);
    });
    this.container.querySelectorAll('.calendar-year-month').forEach(button => {
      button.onclick = () => {
        const month = Number(button.dataset.month);
        this.date = new Date(this.date.getFullYear(), month, 1);
        this.selectedDate = new Date(this.date);
        this.selectedDayFilter = dateKey(this.date.getFullYear(), month, 1);
        this.setViewMode('month');
      };
    });

    // Search input
    const searchInput = this.container.querySelector('.reminders-search-input');
    if (searchInput && !searchInput.oninput) {
      const commitSearch = () => {
        this.composingSearch = null;
        if (
          !searchInput.isConnected ||
          (this.searchQuery === searchInput.value && !this.refreshAfterComposition)
        )
          return;
        this.searchQuery = searchInput.value;
        this.render({ searchOnly: true });
      };
      searchInput.addEventListener('compositionstart', () => {
        this.composingSearch = searchInput;
      });
      searchInput.addEventListener('compositionend', commitSearch);
      searchInput.addEventListener('blur', () => {
        if (this.composingSearch === searchInput) commitSearch();
      });
      searchInput.oninput = e => {
        // Some keyboards omit compositionstart or commit without compositionend.
        if (e.isComposing) this.composingSearch = searchInput;
        else commitSearch();
      };
    }
    const searchClear = this.container.querySelector('.calendar-search-clear');
    if (searchClear) {
      searchClear.onclick = () => {
        this.searchQuery = '';
        this.render();
        this.container.querySelector('.reminders-search-input').focus();
      };
    }

    // AI Daily Brief Button
    const aiBriefBtn = this.container.querySelector('.day-inspector-ai-brief');
    if (aiBriefBtn) {
      aiBriefBtn.onclick = () => {
        const curKey =
          this.selectedDayFilter ||
          dateKey(
            this.date.getFullYear(),
            this.date.getMonth(),
            this.selectedDate ? this.selectedDate.getDate() : new Date().getDate()
          );
        this.generateDailyBrief(curKey);
      };
    }

    // Dismiss AI Brief
    const dismissBriefBtn = this.container.querySelector('.ai-brief-dismiss-btn');
    if (dismissBriefBtn) {
      dismissBriefBtn.onclick = () => {
        this.aiBriefData = null;
        this.render();
      };
    }

    // Discuss AI Brief in AssistMe
    const discussBriefBtn = this.container.querySelector('.ai-brief-discuss-btn');
    if (discussBriefBtn) {
      discussBriefBtn.onclick = () => {
        const chatbotToggle = document.getElementById('chatbot-toggle');
        if (chatbotToggle) {
          chatbotToggle.click();
          setTimeout(() => {
            const input = document.getElementById('chatbot-input');
            if (input) {
              input.value = `Discuss my schedule for ${this.selectedDayFilter || 'today'}: ${this.aiBriefData?.summaryText || ''}`;
              input.focus();
            }
          }, 300);
        }
      };
    }

    // Smart Reminder Modal Trigger (Header)
    const smartAddBtn = this.container.querySelector('.smart-reminder-trigger-btn');
    if (smartAddBtn) {
      smartAddBtn.onclick = () => this.openSmartReminderModal('', smartAddBtn);
    }

    // Empty State Smart Add
    const emptySmartAddBtn = this.container.querySelector('.empty-action-btn.smart-add-btn');
    if (emptySmartAddBtn) {
      emptySmartAddBtn.onclick = () => this.openSmartReminderModal('', emptySmartAddBtn);
    }

    // Filter Tabs
    this.container.querySelectorAll('.filter-tab').forEach(tab => {
      tab.onclick = () => {
        this.activeFilter = tab.dataset.filter || 'all';
        this.render();
      };
    });

    // Clear Day Inspector / View All
    const clearDayBtn = this.container.querySelector('.day-inspector-clear');
    if (clearDayBtn) {
      clearDayBtn.onclick = () => {
        this.activeFilter = 'all';
        this.render();
      };
    }
    const showAllBtn = this.container.querySelector('.show-all-btn');
    if (showAllBtn) {
      showAllBtn.onclick = () => {
        this.activeFilter = 'all';
        this.render();
      };
    }

    // Empty State: Add Reminder
    const emptyAddBtn = this.container.querySelector('.empty-action-btn.add-reminder-btn');
    if (emptyAddBtn) {
      emptyAddBtn.onclick = () => this.openSmartReminderModal('', emptyAddBtn);
    }

    // Header Add New Reminder
    const newBtn = this.container.querySelector('.ios-btn-small');
    if (newBtn) {
      newBtn.onclick = () => this.openSmartReminderModal('', newBtn);
    }

    // Day Selection & Day Filter Click
    this.container.querySelectorAll('.day-cell:not(.empty)').forEach(day => {
      day.onclick = () => {
        const [year, month, date] = day.dataset.dateKey.split('-').map(Number);
        this.selectedDate = new Date(year, month - 1, date);
        this.date = new Date(year, month - 1, 1);
        this.selectedDayFilter = day.dataset.dateKey;
        this.viewMode = 'day';
        this.activeFilter = 'day';
        this.render();
      };
    });

    // Card Action Buttons & Status Toggle
    this.container.querySelectorAll('.reminder-card').forEach(item => {
      const id = item.dataset.id;
      const reminder = this.reminders.find(r => String(r.id) === id);
      if (!reminder) return;

      // Click card to toggle
      item.onclick = e => {
        if (reminder.isSynced) return;
        if (e.target.closest('.card-action-btn') || e.target.closest('.status-circle')) return;
        reminder.completed = !reminder.completed;
        this.persistReminders();
        this.render();
      };

      // Toggle Circle
      const statusCircle = item.querySelector('.status-circle');
      if (statusCircle) {
        statusCircle.onclick = e => {
          e.stopPropagation();
          reminder.completed = !reminder.completed;
          this.persistReminders();
          this.render();
        };
      }

      // Edit Button
      const editBtn = item.querySelector('.edit-btn');
      if (editBtn) {
        editBtn.onclick = e => {
          e.stopPropagation();
          const newText = prompt('Update Reminder:', reminder.text);
          if (newText !== null && newText.trim() !== '') {
            reminder.text = newText.trim();
            this.persistReminders();
            this.render();
          }
        };
      }

      // Ask AI Button
      const askAiBtn = item.querySelector('.ask-ai-btn');
      if (askAiBtn) {
        askAiBtn.onclick = e => {
          e.stopPropagation();
          this.askAiAboutEvent(reminder);
        };
      }

      // iCal Download Button
      const icalBtn = item.querySelector('.ical-btn');
      if (icalBtn) {
        icalBtn.onclick = e => {
          e.stopPropagation();
          this.downloadIcsForEvent(reminder);
        };
      }
    });
  }

  addNewReminder(titleOverride) {
    const selDay = this.selectedDate ? this.selectedDate.getDate() : new Date().getDate();
    const selMonth = this.selectedDate ? this.selectedDate.getMonth() : new Date().getMonth();
    const selYear = this.selectedDate ? this.selectedDate.getFullYear() : new Date().getFullYear();
    const dKey = dateKey(selYear, selMonth, selDay);
    const monthNames = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];

    let reminderData;
    if (typeof titleOverride === 'string' && titleOverride.trim()) {
      reminderData = parseNaturalLanguageReminder(
        titleOverride,
        this.selectedDate || new Date(selYear, selMonth, selDay)
      );
    } else {
      let title = null;
      if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
        try {
          const inputTitle = window.prompt(
            `Add New Reminder / Event for ${monthNames[selMonth]} ${selDay}, ${selYear}:`,
            'New Reminder'
          );
          if (inputTitle === null) return null;
          if (typeof inputTitle === 'string') {
            title = inputTitle.trim() || 'New Reminder';
          }
        } catch {
          title = 'New Reminder';
        }
      }
      if (!title) {
        title = 'New Reminder';
      }
      reminderData = {
        title,
        dateKey: dKey,
        time: `${monthNames[selMonth]} ${selDay} · Scheduled`,
        timeOnly: 'Scheduled',
        category: 'reminders',
        color: ['blue', 'red', 'orange', 'green', 'purple'][Math.floor(Math.random() * 5)],
        tag: 'Custom',
        icon: 'bell',
      };
    }

    const newReminder = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      text: reminderData.title,
      time: reminderData.time,
      dateKey: reminderData.dateKey,
      category: reminderData.category || 'reminders',
      color: reminderData.color || 'blue',
      tag: reminderData.tag || 'Custom',
      icon: reminderData.icon || 'bell',
      completed: false,
      isCustomUserReminder: true,
    };

    this.reminders.unshift(newReminder);
    this.persistReminders();
    this.activeFilter = 'day';
    this.selectedDayFilter = newReminder.dateKey;
    if (newReminder.dateKey && newReminder.dateKey.length >= 10) {
      const parts = newReminder.dateKey.split('-');
      this.selectedDate = new Date(
        parseInt(parts[0], 10),
        parseInt(parts[1], 10) - 1,
        parseInt(parts[2], 10)
      );
    }
    this.render();
    return newReminder;
  }

  openSmartReminderModal(initialText = '', trigger = null) {
    if (typeof document === 'undefined') return;

    // Remove any existing modal
    const existing = document.querySelector('.smart-reminder-modal-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.className = 'smart-reminder-modal-overlay';
    overlay.id = 'smart-reminder-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'New reminder');
    const opener = trigger || document.activeElement;

    const selDay = this.selectedDate ? this.selectedDate.getDate() : new Date().getDate();
    const selMonth = this.selectedDate ? this.selectedDate.getMonth() : new Date().getMonth();
    const selYear = this.selectedDate ? this.selectedDate.getFullYear() : new Date().getFullYear();
    const baseDate = this.selectedDate || new Date(selYear, selMonth, selDay);

    overlay.innerHTML = `
      <div class="smart-reminder-modal-card">
        <div class="smart-modal-header">
          <div class="smart-modal-title">
            <i class="fas fa-wand-magic-sparkles" aria-hidden="true"></i>
            <span>New reminder</span>
          </div>
          <button type="button" class="smart-modal-close" aria-label="Close modal">
            <i class="fas fa-times" aria-hidden="true"></i>
          </button>
        </div>

        <p class="smart-modal-description">
          Write a reminder with a date or time, then review it before saving. Your reminders stay in this browser.
        </p>

        <div class="smart-modal-input-wrap">
          <textarea
            class="smart-modal-textarea"
            placeholder="e.g. Follow up tomorrow at 3pm"
            rows="3"
            aria-label="Reminder details in natural language"
          >${escapeHtml(initialText)}</textarea>
        </div>

        <!-- Quick Tag Presets -->
        <div class="smart-modal-presets" aria-label="Quick preset chips">
          <button type="button" class="preset-chip" data-preset="Sync with engineering team tomorrow at 3pm #sync">
            <i class="fas fa-handshake" aria-hidden="true"></i> Team Sync
          </button>
          <button type="button" class="preset-chip" data-preset="Follow up tomorrow at 11am">
            <i class="fas fa-brain" aria-hidden="true"></i> Follow-up
          </button>
          <button type="button" class="preset-chip" data-preset="Critical architecture deadline next Monday 2pm #urgent">
            <i class="fas fa-bolt" aria-hidden="true"></i> Deadline
          </button>
          <button type="button" class="preset-chip" data-preset="DevFest workshop on Saturday 9:30am #meetup">
            <i class="fas fa-ticket" aria-hidden="true"></i> Workshop
          </button>
        </div>

        <!-- Live Parsed Preview & Conflict Detection -->
        <div class="smart-modal-preview-box">
          <div class="smart-preview-label">
            <i class="fas fa-eye" aria-hidden="true"></i> Reminder preview
          </div>
          <div class="smart-preview-content">
            <div class="smart-preview-title" id="smart-preview-title">New Reminder</div>
            <div class="smart-preview-meta">
              <span class="preview-badge badge-time" id="smart-preview-time">Scheduled</span>
              <span class="preview-badge badge-tag" id="smart-preview-tag">Task</span>
            </div>
          </div>
          <div class="smart-conflict-alert" id="smart-conflict-alert" hidden></div>
        </div>

        <div class="smart-modal-actions">
          <button type="button" class="smart-modal-btn btn-cancel">Cancel</button>
          <button type="button" class="smart-modal-btn btn-save">
            <i class="fas fa-plus" aria-hidden="true"></i> Save reminder
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const textarea = overlay.querySelector('.smart-modal-textarea');
    const previewTitle = overlay.querySelector('#smart-preview-title');
    const previewTime = overlay.querySelector('#smart-preview-time');
    const previewTag = overlay.querySelector('#smart-preview-tag');
    const previewCat = overlay.querySelector('#smart-preview-category');
    const conflictAlert = overlay.querySelector('#smart-conflict-alert');
    const closeBtn = overlay.querySelector('.smart-modal-close');
    const cancelBtn = overlay.querySelector('.btn-cancel');
    const saveBtn = overlay.querySelector('.btn-save');

    const updatePreview = () => {
      const text = textarea ? textarea.value.trim() : '';
      const parsed = parseNaturalLanguageReminder(text || 'New Reminder', baseDate);
      if (previewTitle) previewTitle.textContent = parsed.title;
      if (previewTime) previewTime.textContent = parsed.time;
      if (previewTag) {
        previewTag.textContent = parsed.tag;
        previewTag.className = `preview-badge badge-tag tag-${parsed.color || 'blue'}`;
      }
      if (previewCat) previewCat.textContent = parsed.category;

      // Conflict Check
      const conflict = this.checkScheduleConflict(parsed.dateKey, parsed.timeOnly);
      if (conflictAlert) {
        if (conflict.hasConflict) {
          conflictAlert.hidden = false;
          conflictAlert.className = 'smart-conflict-alert conflict-warning';
          conflictAlert.innerHTML = `<i class="fas fa-triangle-exclamation" aria-hidden="true"></i> <span>${escapeHtml(conflict.message)}</span>`;
        } else if (conflict.isDense) {
          conflictAlert.hidden = false;
          conflictAlert.className = 'smart-conflict-alert conflict-notice';
          conflictAlert.innerHTML = `<i class="fas fa-info-circle" aria-hidden="true"></i> <span>${escapeHtml(conflict.message)}</span>`;
        } else {
          conflictAlert.hidden = true;
        }
      }
    };

    if (textarea) {
      textarea.addEventListener('input', updatePreview);
    }
    updatePreview();

    // Preset chip clicks
    overlay.querySelectorAll('.preset-chip').forEach(btn => {
      btn.onclick = () => {
        if (textarea) {
          textarea.value = btn.dataset.preset || '';
          updatePreview();
          textarea.focus();
        }
      };
    });

    const closeModal = () => {
      window.removeEventListener('keydown', handleKeydown);
      overlay.classList.add('closing');
      setTimeout(() => {
        overlay.remove();
        const target = opener?.isConnected
          ? opener
          : this.container.querySelector('.reminders-header-actions button');
        target?.focus();
      }, 200);
    };

    const handleSave = () => {
      const val = textarea ? textarea.value.trim() : '';
      this.addNewReminder(val || 'New Reminder');
      closeModal();
    };

    if (closeBtn) closeBtn.onclick = closeModal;
    if (cancelBtn) cancelBtn.onclick = closeModal;
    if (saveBtn) saveBtn.onclick = handleSave;

    overlay.onclick = e => {
      if (e.target === overlay) closeModal();
    };

    // Keyboard support
    const handleKeydown = e => {
      if (e.key === 'Tab') {
        const controls = [...overlay.querySelectorAll('button, textarea')].filter(
          control => !control.disabled && control.offsetParent !== null
        );
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
        window.removeEventListener('keydown', handleKeydown);
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleSave();
        window.removeEventListener('keydown', handleKeydown);
      }
    };
    window.addEventListener('keydown', handleKeydown);

    if (textarea) {
      textarea.focus();
    }
  }

  addConfirmedBooking({ title, time, tag = 'Confirmed' } = {}) {
    const targetDate = this.selectedDate || this.date || new Date();
    const bookingDateKey =
      this.selectedDayFilter ||
      dateKey(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const bookingReminder = {
      id: Date.now(),
      text: title || 'Confirmed Consultation (Google Meet)',
      time: time || 'Confirmed',
      dateKey: bookingDateKey,
      category: 'events',
      color: 'green',
      tag,
      icon: 'calendar-check',
      completed: false,
    };
    this.reminders.unshift(bookingReminder);
    this.render();
  }

  setViewMode(mode) {
    if (!['day', 'week', 'month', 'year'].includes(mode)) return;
    this.viewMode = mode;
    this.activeFilter = mode;
    this.render();
  }

  navigateView(offset) {
    const target = new Date(this.selectedDate || this.date);
    if (this.viewMode === 'day') target.setDate(target.getDate() + offset);
    else if (this.viewMode === 'week') target.setDate(target.getDate() + offset * 7);
    else if (this.viewMode === 'year') target.setFullYear(target.getFullYear() + offset);
    else {
      target.setDate(1);
      target.setMonth(target.getMonth() + offset);
    }
    this.selectedDate = target;
    this.date = new Date(target.getFullYear(), target.getMonth(), 1);
    this.selectedDayFilter = dateKey(target.getFullYear(), target.getMonth(), target.getDate());
    this.activeFilter = this.viewMode;
    this.render();
  }

  goToToday() {
    const today = new Date();
    this.date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    this.selectedDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    this.selectedDayFilter = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
    this.activeFilter = 'day';
    this.render();
  }

  askAiAboutEvent(reminder) {
    const chatbotToggle = document.getElementById('chatbot-toggle');
    if (chatbotToggle) {
      chatbotToggle.click();
      setTimeout(() => {
        const input = document.getElementById('chatbot-input');
        if (input) {
          input.value = `Tell me more about "${reminder.text}" on ${reminder.time} from your calendar.`;
          input.focus();
        }
      }, 300);
    }
  }

  downloadIcsForEvent(reminder) {
    const icsContent = buildReminderCalendarCopy(reminder);
    if (!icsContent) return;
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${reminder.text.replace(/[^a-zA-Z0-9]/g, '_')}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
}

export { CalendarWidget as CalendarBookingWidget };

// Auto-init
export const initCalendarWidget = () => {
  ensureContactSolidStyles();
  const container = document.getElementById('calendar-widget');
  if (!container) return null;
  const widget = new CalendarWidget('calendar-widget');
  widget.init();
  return widget;
};

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCalendarWidget);
  } else {
    initCalendarWidget();
  }
}
export function escapeIcsText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** A one-time event copy, deliberately separate from live account synchronization. */
export function buildReminderCalendarCopy(reminder) {
  if (!reminder?.isCustomUserReminder || !/^\d{4}-\d{2}-\d{2}$/.test(reminder.dateKey || '')) {
    return null;
  }
  const [year, month, day] = reminder.dateKey.split('-').map(Number);
  const start = new Date(year, month - 1, day);
  if (start.getFullYear() !== year || start.getMonth() !== month - 1 || start.getDate() !== day) {
    return null;
  }
  const pad = number => String(number).padStart(2, '0');
  const formatDate = date =>
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const formatLocal = date =>
    `${formatDate(date)}T${pad(date.getHours())}${pad(date.getMinutes())}00`;
  const timeMatch = String(reminder.time || '').match(/\b(\d{1,2}):(\d{2})\s*(AM|PM)\b/i);
  let startLine;
  let endLine;
  if (timeMatch) {
    const hour = (Number(timeMatch[1]) % 12) + (timeMatch[3].toUpperCase() === 'PM' ? 12 : 0);
    const minute = Number(timeMatch[2]);
    if (Number(timeMatch[1]) > 12 || minute > 59) return null;
    start.setHours(hour, minute);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    startLine = `DTSTART:${formatLocal(start)}`;
    endLine = `DTEND:${formatLocal(end)}`;
  } else {
    const end = new Date(year, month - 1, day + 1);
    startLine = `DTSTART;VALUE=DATE:${formatDate(start)}`;
    endLine = `DTEND;VALUE=DATE:${formatDate(end)}`;
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mangesh Raut//Portfolio Task Export//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:portfolio-task-${escapeIcsText(reminder.id)}@mangeshraut.pro`,
    `DTSTAMP:${stamp}`,
    startLine,
    endLine,
    `SUMMARY:${escapeIcsText(reminder.text)}`,
    'DESCRIPTION:One-time calendar copy of a browser-saved task. Changes do not sync.',
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
