import { whoburnedmoreProfile as usage } from '../data/whoburnedmore-data.js';
import { escapeHtml } from '../utils/escape-html.js';

// Display precision and scope match the signed-in profile. WBM counts multiple
// products and overlaps with Codex, so the two totals must never be added.
export const codexProfile = {
  url: 'https://chatgpt.com/u/mangeshraut712',
  lifetime: '30.7B',
  peak: '3B',
  longestTask: '15h 2m',
  longestStreak: '30 days',
  asOf: '17 Dec 2026 IST',
};

export function renderUsageProfiles() {
  const root = document.querySelector('[data-usage-profiles]');
  if (root)
    root.innerHTML = `
    <a class="usage-profile" href="${codexProfile.url}" target="_blank" rel="noopener noreferrer">
      <span>Codex profile ↗</span>
      <strong>${codexProfile.lifetime} tokens</strong>
      <span>Lifetime · @mangeshraut712</span>
      <small>Longest task ${codexProfile.longestTask} · Longest streak ${codexProfile.longestStreak}</small>
      <small>${codexProfile.asOf} · Sign-in may be required</small>
    </a>
    <a class="usage-profile" href="${usage.profileUrl}" target="_blank" rel="noopener noreferrer">
      <span>WhoBurnedMore ↗</span>
      <strong>${escapeHtml(usage.lifetimeBurn)} tokens</strong>
      <span>Across ${usage.tools.length} tools · @${usage.username}</span>
      <small>${usage.activeDays} active days · ${usage.estimatedCost} estimated cost</small>
      <small>${usage.lastSynced} · All-time rank #${usage.rankings.allTime}</small>
    </a>`;
  const tools = document.querySelector('[data-usage-tools]');
  if (tools)
    tools.innerHTML = usage.tools
      .map(
        tool =>
          `<li><strong>${escapeHtml(tool.name)}</strong><span>${escapeHtml(tool.tokens)} tokens</span><span>${escapeHtml(tool.share)}</span></li>`
      )
      .join('');
}
