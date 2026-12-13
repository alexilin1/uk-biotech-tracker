// #/for-you: the quiz and the ranked list of matches. Answers are kept in
// localStorage (bt-profile) and, when signed in, in student_prefs, so they
// follow the student to another device.

import { QUIZ, EMPTY_ANSWERS, cleanAnswers, hasAnswers, rankMatches } from './match.js';
import { PROGRAMMES } from './programmes.js';
import { companyHref, renderMonogram, renderStarButton, placeLabel, renderFieldChip } from './ui.js';
import { programmeHref, renderProgrammeMonogram, renderDeadlineBadge, renderSaveButton } from './views-programmes.js';
import { escapeHtml, plural } from './format.js';
import { icon } from './icons.js';
import { DURATION, EASE, reducedMotion, shake } from './motion.js';
import { backendState, onBackendChange, getClient, loadLive } from './backend.js';

const PROFILE_KEY = 'bt-profile';
const PAGE_SIZE = 25;
const byId = id => document.getElementById(id);

/* ---------- Saved answers ---------- */

// { answers, updatedAt } in this browser.
export function loadProfile() {
  try {
    const stored = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
    return stored ? { answers: cleanAnswers(stored.answers), updatedAt: Number(stored.updatedAt) || 0 } : { answers: { ...EMPTY_ANSWERS }, updatedAt: 0 };
  } catch {
    return { answers: { ...EMPTY_ANSWERS }, updatedAt: 0 };
  }
}

function saveProfile(profile) {
  try {
    if (profile) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    else localStorage.removeItem(PROFILE_KEY);
  } catch {
    // Storage full or blocked: the answers last for this visit only.
  }
}

// Signed in: the newer copy wins (this browser or the account), and both end up the same.
async function syncProfile() {
  const { user } = backendState();
  if (!user) return;
  const client = await getClient();
  if (!client) return;
  const local = loadProfile();
  const { data, error } = await client.from('student_prefs').select('answers,updated_at').eq('user_id', user.id).maybeSingle();
  if (error) return;
  const remoteTime = data ? Date.parse(data.updated_at) : 0;
  if (data && remoteTime > local.updatedAt) {
    saveProfile({ answers: cleanAnswers(data.answers), updatedAt: remoteTime });
    if (isShown()) render();
  } else if (local.updatedAt && hasAnswers(local.answers)) {
    await client.from('student_prefs').upsert({ user_id: user.id, answers: local.answers, updated_at: new Date(local.updatedAt).toISOString() });
  }
}

async function pushProfile(profile) {
  const { user } = backendState();
  if (!user) return;
  const client = await getClient();
  if (!client) return;
  if (profile) await client.from('student_prefs').upsert({ user_id: user.id, answers: profile.answers, updated_at: new Date(profile.updatedAt).toISOString() });
  else await client.from('student_prefs').delete().eq('user_id', user.id);
}

/* ---------- Page ---------- */

let companies = [];
let isStarred = () => false;
let isSaved = () => false;
let editing = false;
let showAll = false;
let shown = PAGE_SIZE;
let openings = new Map();

const isShown = () => !byId('for-you-content').closest('[hidden]');

// Staging: one question at a time, with where you are and a way back. Every
// question stays in the form (only the current one is shown), so answers
// survive Back and Next and the form still submits them all.
const QUESTION_KEYS = Object.keys(QUIZ);
let step = 0;

function renderQuiz(answers) {
  const groups = QUESTION_KEYS.map((key, index) => {
    const question = QUIZ[key];
    return `
    <fieldset class="quiz-question" data-question="${key}"${index === step ? '' : ' hidden'}>
      <legend><span class="quiz-step mono">${String(index + 1).padStart(2, '0')}</span>${escapeHtml(question.label)}${question.single ? '' : ' <span class="quiz-hint">Pick any</span>'}</legend>
      <div class="quiz-options">${question.options.map(([value, label]) => {
        const pressed = question.single ? answers[key] === value : answers[key].includes(value);
        return `<button class="quick-chip" type="button" data-answer="${escapeHtml(value)}" aria-pressed="${pressed}">${escapeHtml(label)}</button>`;
      }).join('')}</div>
    </fieldset>`;
  }).join('');
  const last = step === QUESTION_KEYS.length - 1;
  return `<form class="quiz" id="quiz-form" novalidate>
    <div class="quiz-progress">
      <p class="label" id="quiz-position" aria-live="polite">Question ${step + 1} of ${QUESTION_KEYS.length}</p>
      <span class="quiz-track" aria-hidden="true"><span class="quiz-fill" style="transform: scaleX(${(step + 1) / QUESTION_KEYS.length})"></span></span>
    </div>
    <div class="quiz-stage">${groups}</div>
    <div class="form-actions quiz-actions">
      <button class="button" type="button" data-quiz-back${step === 0 ? ' disabled' : ''}>${icon('arrow-left')}Back</button>
      <button class="button${last ? '' : ' primary'}" type="button" data-quiz-next${last ? ' hidden' : ''}>Next${icon('arrow-right')}</button>
      <button class="button${last ? ' primary' : ' quiet'}" type="submit">${last ? 'Show my matches' : 'Show matches now'}</button>
      ${hasAnswers(answers) ? '<button class="button" type="button" data-quiz-cancel>Cancel</button>' : ''}
    </div>
    <p class="form-message" id="quiz-message" role="status">Skip anything you like. Your answers stay in this browser${backendState().user ? ' and your account' : ''}.</p>
  </form>`;
}

// Moves to another question in place, without re-rendering the picks.
function goToStep(next) {
  const form = byId('quiz-form');
  if (!form) return;
  const forward = next > step;
  step = Math.max(0, Math.min(QUESTION_KEYS.length - 1, next));
  const last = step === QUESTION_KEYS.length - 1;
  const current = form.querySelector(`[data-question="${QUESTION_KEYS[step]}"]`);
  form.querySelectorAll('[data-question]').forEach(fieldset => { fieldset.hidden = fieldset !== current; });
  form.querySelector('#quiz-position').textContent = `Question ${step + 1} of ${QUESTION_KEYS.length}`;
  form.querySelector('.quiz-fill').style.transform = `scaleX(${(step + 1) / QUESTION_KEYS.length})`;
  form.querySelector('[data-quiz-back]').disabled = step === 0;
  form.querySelector('[data-quiz-next]').hidden = last;
  form.querySelector('[data-quiz-next]').classList.toggle('primary', !last);
  const submit = form.querySelector('button[type="submit"]');
  submit.classList.toggle('primary', last);
  submit.classList.toggle('quiet', !last);
  submit.textContent = last ? 'Show my matches' : 'Show matches now';
  if (!reducedMotion()) {
    current.animate([
      { opacity: 0, transform: `translateX(${forward ? 16 : -16}px)` },
      { opacity: 1, transform: 'none' },
    ], { duration: DURATION.slow, easing: EASE.out });
  }
  (current.querySelector('[aria-pressed="true"]') || current.querySelector('[data-answer]'))?.focus({ preventScroll: true });
}

function summary(answers) {
  const parts = [];
  for (const [key, question] of Object.entries(QUIZ)) {
    const values = question.single ? [answers[key]].filter(Boolean) : answers[key];
    if (!values.length || key === 'visa' || key === 'placement') continue;
    parts.push(values.map(value => question.options.find(([option]) => option === value)?.[1]).join(', '));
  }
  return parts.join(' · ');
}

function renderResult(result) {
  const why = !result.reasons.length ? '' : `<p class="match-why"><span class="match-why-label">Why it matches:</span> ${result.reasons.map(escapeHtml).join(' · ')}</p>`;
  const notFor = result.why ? `<p class="match-not">Not for you right now: ${escapeHtml(result.why)}</p>` : '';
  if (result.kind === 'startup') {
    const company = result.item;
    return `<li class="match-row field-${company.field}${result.available ? '' : ' is-muted'}">
      ${renderMonogram(company)}
      <div class="match-text">
        <p class="match-kind">Startup${result.openToInterns ? ' <span class="open-badge">Open to interns</span>' : ''}</p>
        <h3 class="match-name"><a href="${companyHref(company)}">${escapeHtml(company.name)}</a></h3>
        <p class="match-meta">${renderFieldChip(company.field)}<span>${escapeHtml(placeLabel(company))}</span></p>
        <p class="match-description">${escapeHtml(company.description)}</p>
        ${why}${notFor}
      </div>
      <div class="match-action">${renderStarButton(company, isStarred(company.slug))}</div>
    </li>`;
  }
  const programme = result.item;
  return `<li class="match-row${result.available ? '' : ' is-muted'}">
    ${renderProgrammeMonogram(programme.company, programme.companySector)}
    <div class="match-text">
      <p class="match-kind">${escapeHtml(programme.type)} ${renderDeadlineBadge(result.status, 'small')}</p>
      <h3 class="match-name"><a href="${programmeHref(programme)}">${escapeHtml(programme.programmeName)}</a></h3>
      <p class="match-meta"><span>${escapeHtml(programme.company)}</span><span>${escapeHtml(programme.cycle)}</span></p>
      ${why}${notFor}
    </div>
    <div class="match-action">${renderSaveButton(programme, isSaved(programme.id))}</div>
  </li>`;
}

function renderResults(answers) {
  const results = rankMatches(companies, PROGRAMMES, answers, { openings });
  const available = results.filter(result => result.available);
  const hidden = results.length - available.length;
  const list = showAll ? results : available;
  const visible = list.slice(0, shown);
  return `
    <div class="for-you-summary">
      <p><strong>Your answers:</strong> ${escapeHtml(summary(answers) || 'none yet')}</p>
      <div class="form-actions">
        <button class="button" type="button" data-quiz-edit>Edit my answers</button>
        <button class="button" type="button" data-quiz-clear>Clear</button>
      </div>
    </div>
    <div class="for-you-tools">
      <p class="result-count" aria-live="polite">${plural(available.length, 'match', 'matches')}: startups and programmes in one list, best first.</p>
      ${hidden ? `<button class="toggle" type="button" data-show-all aria-pressed="${showAll}">Show closed and not-eligible (${hidden})</button>` : ''}
    </div>
    <ol class="match-list">${visible.map(renderResult).join('')}</ol>
    ${list.length > shown ? `<p class="for-you-more"><button class="button" type="button" data-show-more>Show ${Math.min(PAGE_SIZE, list.length - shown)} more</button></p>` : ''}
    <p class="programmes-footnote">The order is a guide built from published information and our estimates, not a promise. “Not for you right now” uses what each employer publishes about year groups, placement degrees and visas.</p>`;
}

function render() {
  const { answers } = loadProfile();
  const content = byId('for-you-content');
  content.innerHTML = editing || !hasAnswers(answers) ? renderQuiz(answers) : renderResults(answers);
}

function readQuiz() {
  const answers = { ...EMPTY_ANSWERS };
  for (const fieldset of byId('quiz-form').querySelectorAll('[data-question]')) {
    const key = fieldset.dataset.question;
    const values = [...fieldset.querySelectorAll('[aria-pressed="true"]')].map(button => button.dataset.answer);
    answers[key] = QUIZ[key].single ? values[0] || '' : values;
  }
  return cleanAnswers(answers);
}

function onClick(event) {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.answer !== undefined) {
    const fieldset = button.closest('[data-question]');
    const single = QUIZ[fieldset.dataset.question].single;
    const on = button.getAttribute('aria-pressed') !== 'true';
    if (single) fieldset.querySelectorAll('[data-answer]').forEach(other => other.setAttribute('aria-pressed', 'false'));
    button.setAttribute('aria-pressed', String(on));
    return;
  }
  if (button.matches('[data-quiz-next]')) {
    goToStep(step + 1);
  } else if (button.matches('[data-quiz-back]')) {
    goToStep(step - 1);
  } else if (button.matches('[data-quiz-edit]')) {
    editing = true;
    step = 0;
    render();
    byId('quiz-form').querySelector('button')?.focus();
  } else if (button.matches('[data-quiz-cancel]')) {
    editing = false;
    render();
  } else if (button.matches('[data-quiz-clear]')) {
    saveProfile(null);
    pushProfile(null);
    editing = false;
    step = 0;
    render();
  } else if (button.matches('[data-show-all]')) {
    showAll = !showAll;
    render();
  } else if (button.matches('[data-show-more]')) {
    shown += PAGE_SIZE;
    render();
  }
}

function onSubmit(event) {
  if (event.target.id !== 'quiz-form') return;
  event.preventDefault();
  const answers = readQuiz();
  // Nothing picked at all: there is nothing to rank by. Say so, and shake.
  if (!hasAnswers(answers)) {
    const message = byId('quiz-message');
    message.textContent = 'Pick at least one answer first: any question will do.';
    message.classList.add('is-error');
    shake(byId('quiz-form').querySelector('.quiz-stage'));
    return;
  }
  const profile = { answers, updatedAt: Date.now() };
  step = 0;
  saveProfile(profile);
  pushProfile(profile);
  editing = false;
  shown = PAGE_SIZE;
  render();
  byId('for-you-title').focus();
}

let wired = false;
export function setupForYou(options) {
  ({ companies, isStarred, isSaved } = options);
}

export function showForYou() {
  if (!wired) {
    wired = true;
    byId('for-you-content').addEventListener('click', onClick);
    byId('for-you-content').addEventListener('submit', onSubmit);
    let lastUser = null;
    onBackendChange(state => {
      if (state.user?.id && state.user.id !== lastUser) syncProfile();
      lastUser = state.user?.id || null;
    });
    if (backendState().user) syncProfile();
    loadLive().then(live => {
      if (!live) return;
      openings = new Map((live.openings || []).map(opening => [opening.company_slug, opening]));
      if (isShown() && !editing) render();
    });
  }
  render();
  return 'For you';
}
