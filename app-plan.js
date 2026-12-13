// "Your outreach plan" on My list (#/tracker): the weekly goal and streak, the
// funnel, and reply rates by situation and subject style once there are 5+
// emails of a kind. outreach-stats.js holds the logic; app.js passes the
// tracked items in (setupPlan). Nothing here leaves the browser.

import { PLAN, cleanGoal, thisWeek, streak, funnel, groupStats } from './outreach-stats.js';
import { loadOutreach, saveOutreach } from './storage.js';
import { escapeHtml, plural } from './format.js';
import { formatDay, todayIso } from './tracker.js';

const byId = id => document.getElementById(id);
let itemsOf = () => [];
let wired = false;

const loadGoal = () => cleanGoal(loadOutreach().plan?.goal);
function saveGoal(goal) {
  const outreach = loadOutreach();
  outreach.plan = { ...(outreach.plan || {}), goal };
  saveOutreach(outreach);
}

function renderGroups(title, by, items) {
  const { shown, tooFew } = groupStats(items, by);
  if (!shown.length) return '';
  const head = by === 'variant' ? 'Situation' : 'Subject style';
  return `<table class="plan-table">
      <caption>${escapeHtml(title)}</caption>
      <thead><tr><th scope="col">${head}</th><th scope="col">Sent</th><th scope="col">Replies</th><th scope="col">Reply rate</th></tr></thead>
      <tbody>${shown.map(group => `<tr><th scope="row">${escapeHtml(group.label)}</th><td>${group.sent}</td><td>${group.replies}</td><td>${group.rate}%</td></tr>`).join('')}</tbody>
    </table>${tooFew ? `<p class="fact-note">${plural(tooFew, 'more email', 'more emails')} in groups of fewer than ${PLAN.minForStats}, not shown.</p>` : ''}`;
}

export function renderPlan() {
  const slot = byId('outreach-plan');
  if (!slot) return;
  const items = itemsOf();
  if (!items.length) {
    slot.innerHTML = '';
    slot.hidden = true;
    return;
  }
  slot.hidden = false;
  const today = todayIso();
  const goal = loadGoal();
  const week = thisWeek(items, goal, today);
  const weeks = streak(items, goal, today);
  const stages = funnel(items);
  const top = Math.max(1, stages[0].count);
  const variantTable = renderGroups('Reply rate by situation', 'variant', items);
  const subjectTable = renderGroups('Reply rate by subject style', 'subjectStyle', items);
  const weekNote = week.met
    ? 'Goal met for this week. Quality beats volume: no need to send more.'
    : `${plural(week.left, 'more email', 'more emails')} by ${escapeHtml(formatDay(week.end))} to meet your goal.`;
  slot.innerHTML = `<section class="panel outreach-plan" aria-labelledby="plan-title">
      <h2 class="section-title" id="plan-title">Your outreach plan</h2>
      <div class="plan-grid">
        <div class="plan-week">
          <p class="plan-big"><strong>${week.sent}</strong> of ${goal} new emails this week</p>
          <div class="plan-bar" role="progressbar" aria-label="New emails this week" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.min(week.sent, goal)}" aria-valuetext="${week.sent} of ${goal}">
            <span class="plan-bar-fill" style="width:${Math.min(100, (week.sent / goal) * 100)}%"></span>
          </div>
          <p class="plan-note">${weekNote}</p>
          <p class="plan-streak" id="plan-streak">${weeks ? `<strong>${plural(weeks, 'week', 'weeks')}</strong> in a row at your goal.` : 'Meet your goal this week to start a streak.'}</p>
          <div class="plan-goal">
            <label for="plan-goal">Weekly goal (new emails)</label>
            <input class="input" id="plan-goal" type="number" inputmode="numeric" min="1" max="${PLAN.maxGoal}" value="${goal}" aria-describedby="plan-goal-hint">
            <p class="fact-note" id="plan-goal-hint">${PLAN.defaultGoal} researched emails a week is plenty alongside a degree. Follow-ups don’t count.</p>
          </div>
        </div>
        <div class="plan-funnel">
          <h3 class="builder-small-title">Your funnel</h3>
          <ol class="funnel" aria-label="Your outreach funnel">
            ${stages.map(stage => `<li class="funnel-step is-${stage.key}"><span class="funnel-label">${stage.label}<span class="visually-hidden">: </span></span><span class="funnel-track" aria-hidden="true"><span class="funnel-fill" style="width:${(stage.count / top) * 100}%"></span></span><span class="funnel-count">${stage.count}</span></li>`).join('')}
          </ol>
          <p class="fact-note">Researched: companies on your list and saved programmes. Most cold emails get no reply; a few replies from 20 emails is a good start.</p>
        </div>
      </div>
      <details class="plan-stats">
        <summary>Reply rates by situation and subject</summary>
        ${variantTable || subjectTable
          ? `<p class="plan-noisy"><strong>Noisy:</strong> a handful of emails can’t tell you much. Treat these as a hint, not a rule.</p>${variantTable}${subjectTable}`
          : `<p class="muted">These appear once you’ve marked ${PLAN.minForStats} emails of the same situation or subject style as sent.</p>`}
      </details>
      <p class="fact-note">Your plan and stats are worked out in this browser from My list. Nobody else sees them.</p>
    </section>`;
}

export function setupPlan({ items }) {
  itemsOf = items;
  if (wired) return;
  wired = true;
  document.addEventListener('change', event => {
    if (event.target.id !== 'plan-goal') return;
    const goal = cleanGoal(event.target.value);
    saveGoal(goal);
    renderPlan();
    byId('plan-goal')?.focus();
  });
}
