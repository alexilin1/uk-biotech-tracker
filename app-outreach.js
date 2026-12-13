// The Outreach coach's email builder, on company pages (#/company/<slug>) and
// programme pages (#/programmes/<id>). A guided form on the left, a live
// preview on the right with subject options, a word meter and a checklist.
// Nothing is sent from the site: the buttons open the student's own email.
// outreach.js holds the logic, outreach-rules.js the rules.

import {
  parseLeaders, recommendedIndex, openerPrompts, exampleOpener, senderDefaults, buildEmail, checkEmail,
  wordCount, lengthBand, composeLinks, isEmailAddress,
} from './outreach.js';
import { VARIANTS, DEFAULT_VARIANT, PROGRAMME_VARIANTS, OFFERS, TIMINGS, TONES, ROLE_GUIDANCE, LENGTH, YEAR_PHRASES } from './outreach-rules.js';
import { QUIZ } from './match.js';
import { escapeHtml, sourceHost } from './format.js';
import { icon } from './icons.js';
import { loadSender, saveSender, loadOutreach, saveOutreach } from './storage.js';
import { loadProfile } from './app-for-you.js';
import { sentRecord, outreachState, followUpDue } from './outreach-followups.js';
import { formatDay, todayIso } from './tracker.js';
import { cleanEmail, cleanUrl, dateFieldValue } from './forgiving.js';
import { celebrate, firstTime, shake, spotlight, tick, toast } from './motion.js';

const byId = id => document.getElementById(id);
const COMPANIES_HOUSE = 'https://find-and-update.company-information.service.gov.uk/company/';

// Universities and institutes in `origin` (not "Oxford-trained co-founder" or "Backed by …").
export const isSpinout = company => Boolean(company.origin) && !/trained|backed|alumni|founder/i.test(company.origin);

const FUNCTION_OFFERS = { 'R&D lab': 'lab', 'Data & computational': 'data', 'Commercial & business': 'business', Regulatory: 'research', Clinical: 'research' };

/* ---------- Targets ---------- */

// What the builder writes to: a startup from data.js, or a programme at a big company.
export function companyTarget(company) {
  const leaders = parseLeaders(company.leaders);
  return {
    kind: 'company', id: company.slug, name: company.name, field: company.field, origin: company.origin,
    description: company.description, latestRound: company.latestRound, roundDate: company.roundDate,
    hiringSignal: company.hiringSignal, grants: company.grants, sourceUrl: company.sourceUrl,
    people: leaders.people, peopleSource: leaders.source, company,
    variants: Object.keys(VARIANTS), defaultVariant: isSpinout(company) ? 'spinout' : DEFAULT_VARIANT,
  };
}

export function programmeTarget(programme) {
  return {
    kind: 'programme', id: programme.id, name: programme.company, programme: programme.programmeName,
    field: 'other', description: '', people: [], peopleSource: 'bigco', programmeRecord: programme,
    areaLabel: programme.function && programme.function !== 'Other' ? programme.function.toLowerCase() : 'industry',
    variants: PROGRAMME_VARIANTS, defaultVariant: 'bigco', offer: FUNCTION_OFFERS[programme.function],
  };
}

/* ---------- Saved answers ---------- */

const draftKey = target => `${target.kind}:${target.id}`;

function loadDraft(target) {
  const saved = loadOutreach().drafts[draftKey(target)] || {};
  const variant = target.variants.includes(saved.variant) ? saved.variant : target.defaultVariant;
  return {
    variant,
    recipient: saved.recipient ?? null,
    customName: saved.customName || '',
    to: saved.to || '',
    subjectIndex: Number.isInteger(saved.subjectIndex) ? saved.subjectIndex : 0,
    subject: saved.subject || '',
    body: saved.body || '',
    inputs: {
      group: target.origin || '', programme: target.programme || '', area: target.areaLabel || '',
      ...(saved.inputs || {}),
    },
  };
}

function saveDraft(target, draft) {
  const outreach = loadOutreach();
  outreach.drafts[draftKey(target)] = draft;
  saveOutreach(outreach);
}

export function loadSenderDefaults(target) {
  const saved = loadSender();
  const defaults = senderDefaults(saved, loadProfile().answers);
  if (!saved.offer && target.offer) defaults.offer = target.offer;
  return defaults;
}

/* ---------- Rendering ---------- */

const radio = (name, value, label, checked, extra = '') => `<label class="choice-chip"><input type="radio" name="${name}" value="${escapeHtml(value)}"${checked ? ' checked' : ''}${extra}><span>${label}</span></label>`;

const field = (id, label, input, hint = '') => `<div class="builder-field">
    <label for="${id}">${label}</label>${input}${hint ? `<p class="fact-note" id="${id}-hint">${hint}</p>` : ''}
  </div>`;

const textInput = (id, value, attributes = '') => `<input class="input" id="${id}" value="${escapeHtml(value || '')}" autocomplete="off"${attributes}>`;

function recipientOptions(target, draft, sender) {
  const options = target.people.map((person, index) => {
    const role = person.role ? ` (${person.role})` : '';
    return `<option value="${index}"${String(draft.recipient) === String(index) ? ' selected' : ''}>${escapeHtml(person.display)}${escapeHtml(role)}</option>`;
  });
  const teamLabel = target.kind === 'programme' ? 'The early careers team (no name)' : 'The team (no name)';
  options.push(`<option value="team"${draft.recipient === 'team' ? ' selected' : ''}>${teamLabel}</option>`);
  options.push(`<option value="custom"${draft.recipient === 'custom' ? ' selected' : ''}>${target.kind === 'programme' ? 'A named recruiter…' : 'Someone else…'}</option>`);
  const suggested = recommendedIndex(target.people, sender.offer);
  return { html: options.join(''), suggested };
}

function guidanceFor(target) {
  if (target.kind === 'programme') return ROLE_GUIDANCE.bigco;
  if (target.peopleSource === 'register') return `${ROLE_GUIDANCE.startup} ${ROLE_GUIDANCE.directors}`;
  if (target.peopleSource === 'none') return ROLE_GUIDANCE.none;
  return ROLE_GUIDANCE.startup;
}

// Public routes only: the company's own pages, LinkedIn, the register, the source.
function contactRoutes(target) {
  const company = target.company;
  const routes = [];
  const link = (url, label) => routes.push(`<li>${icon('external-link')}<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${label}</a> <span class="fact-note">${escapeHtml(sourceHost(url))}</span></li>`);
  if (company) {
    if (company.website) link(company.website, 'Company website (look for Contact or Team)');
    if (company.careersUrl) link(company.careersUrl, 'Careers page');
    if (company.linkedin) link(company.linkedin, 'LinkedIn company page (People tab)');
    if (company.companyNumber) link(`${COMPANIES_HOUSE}${company.companyNumber}/officers`, 'Directors on Companies House');
    if (company.sourceUrl) link(company.sourceUrl, 'The news our data comes from');
  } else if (target.programmeRecord) {
    const programme = target.programmeRecord;
    if (programme.careersHubUrl) link(programme.careersHubUrl, 'Early careers page');
    if (programme.applyUrl) link(programme.applyUrl, 'Where to apply');
  }
  return routes.length ? `<ul class="contact-links">${routes.join('')}</ul>` : '<p class="muted">No public pages for this company in our data yet.</p>';
}

const FIND_EMAIL_GUIDE = `<details class="builder-details">
    <summary>How to find the right email</summary>
    <ol class="find-email-steps">
      <li><strong>The company’s website:</strong> the Contact, Team or About page often lists an address, or the pattern the team uses.</li>
      <li><strong>LinkedIn:</strong> the company’s People tab shows who works there and their role.</li>
      <li><strong>Papers:</strong> for a spinout, the founder is often the corresponding author on the group’s papers, with an email address.</li>
      <li><strong>The general inbox:</strong> write to info@ or hello@ and ask them to forward it to the right person. It works more often than you’d think.</li>
    </ol>
    <p class="fact-note">We never guess or generate email addresses: a wrong guess bounces or reaches the wrong person.</p>
  </details>`;

function variantFields(target, draft) {
  const { inputs } = draft;
  const prompts = target.kind === 'company' ? openerPrompts(target.company) : [];
  const example = target.kind === 'company' ? exampleOpener(target.company) : '';
  const promptList = prompts.length ? `<ul class="opener-prompts">${prompts.map(prompt => `<li>${escapeHtml(prompt.text)}${prompt.source ? ` <a href="${escapeHtml(prompt.source)}" target="_blank" rel="noopener">${escapeHtml(sourceHost(prompt.source))}</a>` : ''}</li>`).join('')}</ul>` : '';
  const exampleButton = example ? `<p class="opener-example"><span class="fact-note">Example from our data: “${escapeHtml(example)}”</span> <button class="text-button" type="button" data-use-example>Use it as a start</button></p>` : '';
  const noticed = `<div class="builder-field" data-for="founder spinout advice event">
      <label for="builder-noticed">One specific thing I noticed <span class="required-mark" aria-hidden="true">*</span></label>
      <textarea class="input" id="builder-noticed" rows="3" maxlength="300" aria-describedby="builder-noticed-hint" data-input="noticed">${escapeHtml(inputs.noticed || '')}</textarea>
      <p class="fact-note" id="builder-noticed-hint">Their latest round, a result, a paper, a talk or a job ad: one sentence in your own words. Starts the email.</p>
      ${promptList}${exampleButton}
    </div>`;
  return `${noticed}
    <div data-for="spinout">${field('builder-group', 'The university group or lab it came from', textInput('builder-group', inputs.group, ' data-input="group" maxlength="120"'), 'e.g. “the Kullmann lab at UCL”. Check their website or papers.')}</div>
    <div data-for="event">
      ${field('builder-event', 'Where you met', textInput('builder-event', inputs.event, ' data-input="event" maxlength="120" list="builder-event-list"'), 'The event’s name, e.g. “BioWednesday”.')}
      <datalist id="builder-event-list"></datalist>
      ${field('builder-event-topic', 'What you talked about (optional)', textInput('builder-event-topic', inputs.eventTopic, ' data-input="eventTopic" maxlength="120"'))}
    </div>
    <div data-for="bigco">
      ${field('builder-programme', 'The programme you applied for', textInput('builder-programme', inputs.programme, ' data-input="programme" maxlength="160"'))}
      ${field('builder-applied', 'When you applied', `<input class="input" id="builder-applied" type="text" value="${escapeHtml(formatDay(inputs.appliedDate || ''))}" data-input="appliedDate" data-clean="date" data-prefer="past" autocomplete="off" placeholder="e.g. 2 Dec">`, 'Apply through the official route first.')}
      ${field('builder-question', 'Your one specific question', `<textarea class="input" id="builder-question" rows="2" maxlength="200" data-input="question">${escapeHtml(inputs.question || '')}</textarea>`, 'Something only they can answer, e.g. “Does the Biosciences placement include any time in the bioassay team?”')}
    </div>
    <div data-for="advice">${field('builder-area', 'What you want advice on', textInput('builder-area', inputs.area, ' data-input="area" maxlength="80"'), 'e.g. “computational biology at a startup”.')}</div>
    <div data-for="reply">
      ${field('builder-original', 'Subject of your first email', textInput('builder-original', inputs.original, ' data-input="original" maxlength="120"'))}
      ${field('builder-reply-summary', 'What they said, in a few words (optional)', textInput('builder-reply-summary', inputs.replySummary, ' data-input="replySummary" maxlength="160"'), 'e.g. “glad to hear you might have a summer project”.')}
      ${field('builder-availability', 'When you’re available', textInput('builder-availability', inputs.availability, ' data-input="availability" maxlength="120"'), 'e.g. “for a call any afternoon next week, and to start from 16 June”.')}
    </div>`;
}

function aboutYou(sender) {
  const years = QUIZ.year.options.filter(([key]) => YEAR_PHRASES[key]);
  return `<fieldset class="builder-group">
      <legend>About you <span class="legend-note">saved in this browser for every email</span></legend>
      <div class="builder-grid">
        ${field('builder-name', 'Your first name', textInput('builder-name', sender.name, ' data-sender="name" autocomplete="given-name" maxlength="60"'))}
        ${field('builder-course', 'Your course', textInput('builder-course', sender.course, ' data-sender="course" maxlength="60"'))}
        ${field('builder-year', 'Year', `<select class="input" id="builder-year" data-sender="year"><option value=""${sender.year ? '' : ' selected'}>Not set</option>${years.map(([key, label]) => `<option value="${key}"${sender.year === key ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select>`)}
        ${field('builder-uni', 'Your university', textInput('builder-uni', sender.uni, ' data-sender="uni" maxlength="80"'))}
      </div>
      ${field('builder-proof', 'One proof point', textInput('builder-proof', sender.proof, ' data-sender="proof" maxlength="160"'), 'Something you’ve done, e.g. “I built a qPCR analysis pipeline for my final-year project”.')}
      ${field('builder-proof-link', 'Link to it', textInput('builder-proof-link', sender.proofLink, ' data-sender="proofLink" type="text" inputmode="url" maxlength="300" placeholder="https://"'), 'A project page, poster, GitHub or blog. No attachments in a first email.')}
      <fieldset class="choice-row"><legend>What you can offer</legend>
        ${Object.entries(OFFERS).map(([key, offer]) => radio('builder-offer', key, offer.label, sender.offer === key, ' data-sender="offer"')).join('')}
      </fieldset>
      <div class="builder-grid">
        ${field('builder-timing', 'When', `<select class="input" id="builder-timing" data-sender="timing">${TIMINGS.map(timing => `<option value="${timing.key}"${sender.timing === timing.key ? ' selected' : ''}>${escapeHtml(timing.text.replace(/^for /, ''))}</option>`).join('')}</select>`)}
        <fieldset class="choice-row"><legend>Tone</legend>
          ${Object.entries(TONES).map(([key, tone]) => radio('builder-tone', key, tone.label, sender.tone === key, ' data-sender="tone"')).join('')}
        </fieldset>
      </div>
    </fieldset>`;
}

function renderBuilder(target) {
  const sender = loadSenderDefaults(target);
  const draft = loadDraft(target);
  const { html: recipientHtml, suggested } = recipientOptions(target, draft, sender);
  return `<section class="panel outreach-builder" aria-labelledby="section-email" id="outreach-builder" data-variant="${draft.variant}">
      <h2 class="section-title" id="section-email">Write my email</h2>
      <p class="builder-intro">The Outreach coach builds a short, researched email from your answers and checks it as you type. <a href="#/outreach">How to write a cold email that gets replies</a></p>
      <div class="builder-layout">
        <form class="builder-form" id="builder-form" novalidate>
          <fieldset class="builder-group">
            <legend>Situation</legend>
            <div class="choice-row variant-row">${[target.defaultVariant, ...target.variants.filter(key => key !== target.defaultVariant)]
              .map(key => radio('builder-variant', key, key === target.defaultVariant ? `${VARIANTS[key].label}<small class="recommended">Recommended</small>` : VARIANTS[key].label, draft.variant === key)).join('')}</div>
            <p class="fact-note" id="builder-variant-hint">${escapeHtml(VARIANTS[draft.variant].hint)}</p>
          </fieldset>
          <fieldset class="builder-group">
            <legend>Who you’re writing to</legend>
            ${field('builder-recipient', 'Recipient', `<select class="input" id="builder-recipient" aria-describedby="builder-recipient-hint" data-suggested="${suggested}">${recipientHtml}</select>`)}
            <div class="builder-field" id="builder-custom-field" hidden>
              <label for="builder-custom-name">Their name, as they write it</label>${textInput('builder-custom-name', draft.customName, ' maxlength="80" data-draft="customName"')}
            </div>
            <p class="fact-note role-guidance" id="builder-recipient-hint">${escapeHtml(guidanceFor(target))}</p>
            ${field('builder-to', 'Their email address (optional)', textInput('builder-to', draft.to, ' type="text" inputmode="email" maxlength="200" data-draft="to" placeholder="From their website or a paper"'), 'Fills the To line when you open your email app. Never stored anywhere but this browser.')}
            <details class="builder-details"><summary>Public places to find them</summary>${contactRoutes(target)}</details>
            ${FIND_EMAIL_GUIDE}
          </fieldset>
          <fieldset class="builder-group">
            <legend>About them</legend>
            ${variantFields(target, draft)}
          </fieldset>
          ${aboutYou(sender)}
        </form>
        <div class="builder-preview">
          <h3 class="builder-preview-title">Preview</h3>
          <fieldset class="choice-row subject-options" id="builder-subject-options"><legend>Subject</legend></fieldset>
          <label class="builder-small-label" for="builder-subject">Subject line (edit it if you like)</label>
          ${textInput('builder-subject', '', ' maxlength="120"')}
          <label class="visually-hidden" for="email-draft">Email</label>
          <textarea class="email-draft" id="email-draft" spellcheck="true"></textarea>
          <p class="builder-edited" id="builder-edited" hidden>You’ve edited the email by hand, so form changes won’t overwrite it. <button class="text-button" type="button" id="builder-rebuild">Rebuild from the form</button></p>
          <div class="word-meter" id="word-meter">
            <span class="word-meter-bar" aria-hidden="true"><span class="word-meter-fill" id="word-meter-fill"></span><span class="word-meter-target"></span></span>
            <p class="word-count" id="email-words"></p>
          </div>
          <div class="builder-checks">
            <p class="check-summary" id="check-summary" role="status" aria-live="polite"></p>
            <ul class="checklist" id="builder-checks" aria-label="Checklist"></ul>
          </div>
          <div class="send-row">
            <a class="button primary" id="send-gmail" href="#" target="_blank" rel="noopener" data-send>${icon('send')}Open in Gmail</a>
            <a class="button" id="send-outlook" href="#" target="_blank" rel="noopener" data-send>${icon('send')}Open in Outlook</a>
            <a class="button" id="send-mailto" href="#">Email app</a>
            <button class="button" id="copy-email" type="button">${icon('copy')}Copy</button>
          </div>
          <p class="form-message" id="copy-message" aria-live="polite"></p>
          <p class="fact-note send-note">Nothing is sent from this site. These open a new email in your own account, to one person: read it, then send it yourself.</p>
          <div class="sent-panel" id="builder-sent"></div>
        </div>
      </div>
    </section>`;
}

/* ---------- Behaviour ---------- */

let eventTitles = null;
async function loadEventTitles() {
  if (eventTitles) return eventTitles;
  try {
    const response = await fetch('data/events.json');
    const data = await response.json();
    eventTitles = [...new Set((data.events || []).map(event => event.title))];
  } catch {
    eventTitles = [];
  }
  return eventTitles;
}

// The email address typed in the builder (kept only in this browser).
export function savedTo(target) {
  const to = cleanEmail(loadDraft(target).to);
  return isEmailAddress(to) ? to : '';
}

function readRecipient(target, draft) {
  if (draft.recipient === 'team' || draft.recipient == null) return null;
  if (draft.recipient === 'custom') return draft.customName.trim() ? { name: draft.customName.trim() } : null;
  return target.people[Number(draft.recipient)] || null;
}

function wireBuilder(target) {
  const root = byId('outreach-builder');
  if (!root) return;
  const form = byId('builder-form');
  const bodyBox = byId('email-draft');
  const subjectBox = byId('builder-subject');
  const draft = loadDraft(target);
  let sender = loadSenderDefaults(target);
  let lastSummary = '';
  let current = { subjects: [], body: '' };

  // A first visit picks the suggested person (CSO for lab work, else CEO, …).
  const recipientSelect = byId('builder-recipient');
  if (draft.recipient == null) {
    const suggested = Number(recipientSelect.dataset.suggested);
    draft.recipient = suggested >= 0 ? String(suggested) : 'team';
    recipientSelect.value = draft.recipient;
  }

  const knownNames = () => [...target.people.map(person => person.name), ...(draft.recipient === 'custom' && draft.customName.trim() ? [draft.customName.trim()] : [])];

  function inputsForEmail() {
    const inputs = { ...draft.inputs };
    inputs.appliedOn = inputs.appliedDate ? formatDay(inputs.appliedDate) : '';
    return inputs;
  }

  function showVariantFields() {
    root.dataset.variant = draft.variant;
    form.querySelectorAll('[data-for]').forEach(element => {
      element.hidden = !element.dataset.for.split(' ').includes(draft.variant);
    });
    byId('builder-variant-hint').textContent = VARIANTS[draft.variant].hint;
    byId('builder-custom-field').hidden = draft.recipient !== 'custom';
  }

  function renderSubjects() {
    const holder = byId('builder-subject-options');
    holder.innerHTML = `<legend>Subject</legend>${current.subjects.map((subject, index) => radio('builder-subject-choice', String(index), escapeHtml(subject), index === draft.subjectIndex)).join('')}`;
  }

  function renderChecks() {
    const subject = subjectBox.value;
    const body = bodyBox.value;
    const checks = checkEmail({ variant: draft.variant, subject, body, knownNames: knownNames(), inputs: inputsForEmail() });
    const passed = checks.filter(check => check.pass).length;
    byId('builder-checks').innerHTML = checks.map(check => `<li class="builder-check ${check.pass ? 'is-pass' : 'is-fail'}">
        <span class="check-icon" aria-hidden="true">${icon(check.pass ? 'check' : 'x')}</span>
        <span class="check-text"><span class="visually-hidden">${check.pass ? 'Passed: ' : 'Not yet: '}</span>${escapeHtml(check.label)}${check.tip ? `<span class="check-tip">${escapeHtml(check.tip)}</span>` : ''}</span>
      </li>`).join('');
    const summary = `${passed}/${checks.length} checks passed`;
    // Announced only when the count changes, not on every keystroke.
    if (summary !== lastSummary) byId('check-summary').textContent = summary;
    lastSummary = summary;
    root.querySelector('.builder-checks').classList.toggle('all-pass', passed === checks.length);

    const words = wordCount(body);
    const band = lengthBand(words);
    const meter = byId('word-meter');
    meter.dataset.band = band;
    byId('word-meter-fill').style.width = `${Math.min(100, words / LENGTH.amberMax * 100)}%`;
    const bandText = { green: 'good length', amber: words < LENGTH.greenMin ? 'a little short' : 'getting long', red: 'too long' }[band];
    byId('email-words').textContent = `${words} words · ${bandText} (aim for ${LENGTH.greenMin}–${LENGTH.greenMax})`;

    const to = cleanEmail(draft.to);
    const links = composeLinks({ to: isEmailAddress(to) ? to : '', subject, body });
    byId('send-gmail').href = links.gmail;
    byId('send-outlook').href = links.outlook;
    byId('send-mailto').href = links.mailto;
  }

  function rebuild({ keepBody = false } = {}) {
    current = buildEmail({ variant: draft.variant, target, recipient: readRecipient(target, draft), sender, inputs: inputsForEmail() });
    if (draft.subjectIndex >= current.subjects.length) draft.subjectIndex = 0;
    renderSubjects();
    if (!draft.subject) subjectBox.value = current.subjects[draft.subjectIndex];
    else subjectBox.value = draft.subject;
    const edited = keepBody && draft.body;
    bodyBox.value = edited ? draft.body : current.body;
    byId('builder-edited').hidden = !draft.body;
    renderChecks();
  }

  const persist = () => saveDraft(target, draft);

  // Text fields update on "input"; selects, radios and dates on "change".
  const isChoice = element => element.matches('select, input[type="radio"], input[type="date"]');
  function onField(element) {
    if (element.dataset.input) {
      // Forgiving dates ("2 dec", "yesterday") are kept as ISO dates.
      draft.inputs[element.dataset.input] = element.dataset.clean === 'date' ? dateFieldValue(element) : element.value;
    } else if (element.dataset.sender) {
      if (element.type === 'radio' && !element.checked) return;
      const saved = loadSender();
      saved[element.dataset.sender] = element.value;
      if (element.dataset.sender === 'proof') delete saved.hook;
      saveSender(saved);
      sender = loadSenderDefaults(target);
    } else if (element.dataset.draft) {
      draft[element.dataset.draft] = element.value;
    } else if (element.name === 'builder-variant') {
      draft.variant = element.value;
      draft.subjectIndex = 0;
      draft.subject = '';
      draft.body = '';
      showVariantFields();
    } else if (element.id === 'builder-recipient') {
      draft.recipient = element.value;
      showVariantFields();
    } else {
      return;
    }
    persist();
    rebuild({ keepBody: true });
  }
  form.addEventListener('input', event => { if (!isChoice(event.target)) onField(event.target); });
  form.addEventListener('change', event => { if (isChoice(event.target)) onField(event.target); });
  // Pasted addresses and links are tidied when you leave the field: "Dr Ada <ada@lab.ac.uk>"
  // becomes "ada@lab.ac.uk", "github.com/me/project" gets its https://.
  const tidiers = { 'builder-to': cleanEmail, 'builder-proof-link': cleanUrl };
  form.addEventListener('focusout', event => {
    const tidy = tidiers[event.target.id];
    if (!tidy) return;
    const clean = tidy(event.target.value);
    // An address that still isn't one after tidying: say so next to it, and shake.
    const hint = byId(`${event.target.id}-hint`);
    if (event.target.id === 'builder-to' && hint) {
      const bad = clean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
      event.target.toggleAttribute('aria-invalid', bad);
      hint.classList.toggle('is-error', bad);
      hint.textContent = bad ? 'That doesn’t look like an email address: it needs a name, an @ and a domain, like ada@lab.ac.uk.'
        : 'Fills the To line when you open your email app. Never stored anywhere but this browser.';
      if (bad) shake(event.target);
    }
    if (clean === event.target.value) return;
    event.target.value = clean;
    onField(event.target);
  });

  root.querySelector('[data-use-example]')?.addEventListener('click', () => {
    const box = byId('builder-noticed');
    box.value = exampleOpener(target.company);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.focus();
  });

  byId('builder-subject-options').addEventListener('change', event => {
    if (event.target.name !== 'builder-subject-choice') return;
    draft.subjectIndex = Number(event.target.value);
    draft.subject = '';
    subjectBox.value = current.subjects[draft.subjectIndex];
    persist();
    renderChecks();
  });
  subjectBox.addEventListener('input', () => {
    draft.subject = subjectBox.value === current.subjects[draft.subjectIndex] ? '' : subjectBox.value;
    persist();
    renderChecks();
  });
  bodyBox.addEventListener('input', () => {
    draft.body = bodyBox.value === current.body ? '' : bodyBox.value;
    byId('builder-edited').hidden = !draft.body;
    persist();
    renderChecks();
  });
  byId('builder-rebuild').addEventListener('click', () => {
    draft.body = '';
    persist();
    rebuild();
    bodyBox.focus();
  });
  byId('copy-email').addEventListener('click', async () => {
    const message = byId('copy-message');
    const text = `Subject: ${subjectBox.value}\n\n${bodyBox.value}`;
    try {
      await navigator.clipboard.writeText(text);
      message.textContent = 'Copied the subject and the email. Paste them into your email.';
      tick(byId('copy-email'));
    } catch {
      bodyBox.select();
      message.textContent = 'Select the email above and copy it.';
    }
  });

  if (target.variants.includes('event')) {
    loadEventTitles().then(titles => {
      const list = byId('builder-event-list');
      if (list) list.innerHTML = titles.map(title => `<option value="${escapeHtml(title)}"></option>`).join('');
    });
  }

  showVariantFields();
  rebuild({ keepBody: true });
}

// The email as the saved draft would build it now, and its sent record.
function draftEmail(target) {
  const draft = loadDraft(target);
  const sender = loadSenderDefaults(target);
  const inputs = { ...draft.inputs, appliedOn: draft.inputs.appliedDate ? formatDay(draft.inputs.appliedDate) : '' };
  const built = buildEmail({ variant: draft.variant, target, recipient: readRecipient(target, draft), sender, inputs });
  const index = Math.min(draft.subjectIndex, built.subjects.length - 1);
  return { draft, sender, subject: draft.subject || built.subjects[index], body: draft.body || built.body, index };
}

function recipientForRecord(target, draft) {
  const recipient = readRecipient(target, draft);
  if (recipient) return recipient;
  return target.kind === 'programme' ? { role: 'early careers team' } : null;
}

// What to record when the student marks the email as sent, from the builder
// or by setting "Emailed" in the tracker: from the saved draft (or the
// defaults, if they wrote the email elsewhere).
export function recordFromDraft(target, sentOn = todayIso()) {
  const { draft, sender, subject, body, index } = draftEmail(target);
  return sentRecord({
    sentOn, recipient: recipientForRecord(target, draft), variant: draft.variant, subject,
    subjectIndex: index, subjectEdited: Boolean(draft.subject), words: wordCount(body), tone: sender.tone,
  });
}

// The "I've sent it" panel under the preview.
function renderSentPanel(target, hooks) {
  const panel = byId('builder-sent');
  if (!panel) return;
  const record = hooks.record?.();
  if (!hooks.onSent) {
    panel.hidden = true;
    return;
  }
  if (!record) {
    panel.innerHTML = `<h3 class="builder-small-title">Sent it?</h3>
      <div class="sent-row">
        <label class="builder-small-label" for="builder-sent-on">Sent on</label>
        <input class="input" type="date" id="builder-sent-on" value="${todayIso()}" max="${todayIso()}">
        <button class="button" type="button" id="builder-mark-sent" data-send>${icon('send')}Mark as sent</button>
      </div>
      <p class="fact-note">Adds it to <a href="#/tracker">My list</a> with the date, who it went to, the situation, the subject style and the word count, and schedules two follow-ups: a week later and two weeks after that.</p>`;
    return;
  }
  const state = outreachState(record, todayIso());
  const to = record.name || record.role || 'them';
  const next = {
    waiting: state.n ? `Follow-up #${state.n} is due ${formatDay(state.dueOn)}.` : `If there’s no reply by ${formatDay(state.dueOn)}, try LinkedIn or an event.`,
    due: state.n ? `Follow-up #${state.n} is due now (since ${formatDay(state.dueOn)}).` : '',
    switch: 'Two follow-ups and no reply: time to try another channel.',
    replied: 'They replied, so the follow-ups have stopped.',
    closed: 'Closed with no reply.',
  }[state.stage] || '';
  panel.innerHTML = `<p class="builder-sent-status">${icon('check')}<span>Sent ${escapeHtml(formatDay(record.sentOn))} to ${escapeHtml(to)}${record.followUps.length ? `, with ${record.followUps.length} follow-up${record.followUps.length > 1 ? 's' : ''}` : ''}. ${escapeHtml(next)}</span></p>
    <p class="sent-links"><a href="#/tracker">See it in My list</a> <button class="text-button" type="button" id="builder-undo-sent">Undo “sent”</button></p>`;
}

function wireSentPanel(target, hooks) {
  const panel = byId('builder-sent');
  if (!panel || !hooks.onSent) return;
  renderSentPanel(target, hooks);
  panel.addEventListener('click', event => {
    if (event.target.closest('#builder-mark-sent')) {
      const chosen = byId('builder-sent-on').value;
      const sentOn = /^\d{4}-\d{2}-\d{2}$/.test(chosen) && chosen <= todayIso() ? chosen : todayIso();
      hooks.onSent(recordFromDraft(target, sentOn));
      renderSentPanel(target, hooks);
      const status = panel.querySelector('.builder-sent-status');
      status?.setAttribute('tabindex', '-1');
      status?.focus();
      spotlight(panel);
      // The first email a student ever sends is a rare moment; later ones are routine.
      if (firstTime('first-email')) celebrate(status, 'Your first email is on its way');
      else toast('Marked as sent');
      byId('copy-message').textContent = `Marked as sent. Follow-up #1 is due ${formatDay(followUpDue(hooks.record(), 1))}.`;
    } else if (event.target.closest('#builder-undo-sent')) {
      hooks.onUndo?.();
      renderSentPanel(target, hooks);
      byId('builder-mark-sent')?.focus();
      byId('copy-message').textContent = 'No longer marked as sent.';
    }
  });
}

// Puts the builder into the outreach slot inside `container` (the page just
// drawn). Only one builder exists at a time, so its ids stay unique: the copy
// on a page that is now hidden is removed.
// hooks: { record() (the sent record or null), onSent(record), onUndo(),
// variant (to open on, e.g. 'reply' from "They replied" in the tracker) }.
export function mountBuilder(target, container, hooks = {}) {
  const slot = container?.querySelector('.outreach-slot');
  if (!slot) return;
  document.querySelectorAll('.outreach-builder').forEach(element => element.remove());
  if (hooks.variant && target.variants.includes(hooks.variant)) openOnVariant(target, hooks.variant, hooks.record?.());
  slot.innerHTML = renderBuilder(target);
  wireBuilder(target);
  wireSentPanel(target, hooks);
  if (hooks.variant) byId('outreach-builder')?.scrollIntoView({ block: 'start' });
}

// Switches the saved draft to a variant, filling in what the sent record knows.
function openOnVariant(target, variant, record) {
  const draft = loadDraft(target);
  if (draft.variant === variant) return;
  draft.variant = variant;
  draft.subjectIndex = 0;
  draft.subject = '';
  draft.body = '';
  if (variant === 'reply' && record?.subject && !draft.inputs.original) draft.inputs.original = record.subject.replace(/^re:\s*/i, '');
  saveDraft(target, draft);
}
