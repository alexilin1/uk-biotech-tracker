// The Outreach coach's rules: word bands, one question, banned phrases,
// placeholders, names, subjects, the LinkedIn limit, the send links, and the
// emails built from our real data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPANIES } from '../../data.js';
import { PROGRAMMES } from '../../programmes.js';
import {
  parseLeaders, recommendedIndex, splitName, techPhrase, buildEmail, checkEmail, wordCount, lengthBand,
  composeLinks, linkedinFits, greetingName, nameMatches, senderDefaults, introPhrase, subjectOptions,
  programmeShortName, programmeBodyName,
} from '../../outreach.js';
import { VARIANTS, LINKEDIN_NOTE_MAX } from '../../outreach-rules.js';

const words = count => Array.from({ length: count }, (_, i) => `word${i}`).join(' ');
const check = (id, options) => checkEmail(options).find(item => item.id === id);
const SENDER = senderDefaults({ name: 'Alex', course: 'Biochemistry', year: 'second', uni: 'UCL', proof: 'I cloned and expressed a GFP construct in my lab module', proofLink: 'https://github.com/alex/gfp', offer: 'lab', timing: 'summer' });
const company = slug => COMPANIES.find(item => item.slug === slug);

test('word bands: 50–120 green, 121–150 amber, over 150 red, under 50 amber', () => {
  assert.equal(lengthBand(49), 'amber');
  assert.equal(lengthBand(50), 'green');
  assert.equal(lengthBand(120), 'green');
  assert.equal(lengthBand(121), 'amber');
  assert.equal(lengthBand(150), 'amber');
  assert.equal(lengthBand(151), 'red');
  assert.equal(lengthBand(59, { followUp: true }), 'green');
  assert.equal(lengthBand(60, { followUp: true }), 'red');
});

test('word count: a link is one word, punctuation alone is not a word', () => {
  assert.equal(wordCount('Hi Anna,\n\nSee https://example.com/a?b=c – thanks!'), 5);
  assert.equal(wordCount(''), 0);
});

test('one question: none, one, two', () => {
  const body = q => `Hi Anna,\n\n${words(60)}${q}`;
  assert.equal(check('question', { body: body('.') }).pass, false);
  assert.equal(check('question', { body: body('?') }).pass, true);
  const two = check('question', { body: body('? And another?') });
  assert.equal(two.pass, false);
  assert.match(two.tip, /there are 2/);
});

test('banned phrases, and asking for a call only where the variant allows it', () => {
  for (const phrase of ['Dear Sir or Madam,', 'To whom it may concern', 'I am writing to ask', 'I hope this email finds you well', "I’m writing to you"]) {
    assert.equal(check('banned', { body: `${phrase} ${words(60)}?` }).pass, false, phrase);
  }
  const call = `Hi Anna,\n\n${words(60)} Could we hop on a call?`;
  assert.equal(check('banned', { variant: 'founder', body: call }).pass, false);
  assert.equal(check('banned', { variant: 'advice', body: call }).pass, true);
  assert.equal(check('banned', { body: `Hi Anna,\n\n${words(60)}?` }).pass, true);
});

test('attachments: not in a first email, fine in a reply', () => {
  const body = `Hi Anna,\n\n${words(60)} I've attached my CV. Would you?`;
  assert.equal(check('noAttachment', { variant: 'founder', body }).pass, false);
  assert.equal(checkEmail({ variant: 'reply', body }).some(item => item.id === 'noAttachment'), false);
  assert.equal(check('noAttachment', { body: `Hi Anna,\n\n${words(60)} Happy to send my CV.` }).pass, true);
});

test('placeholders left in the body or the subject fail', () => {
  assert.equal(check('placeholders', { subject: 'hello there', body: 'Hi [name],' }).pass, false);
  assert.equal(check('placeholders', { subject: 'hi {company}', body: 'Hi Anna,' }).pass, false);
  assert.equal(check('placeholders', { subject: 'hello there', body: 'Hi Anna,' }).pass, true);
});

test('the name in the greeting is spelled as in our data (accents count)', () => {
  const known = ['Zhuoyan Shen', 'Charles-Antoine Collins Fekete', 'Esther Bär'];
  assert.equal(greetingName('Hi Esther,\n\nmore'), 'Esther');
  assert.equal(greetingName('Hi Octopath AI team,\n\nmore'), null);
  assert.equal(nameMatches('Esther', known), true);
  assert.equal(nameMatches('Dr Esther Bär', known), true);
  assert.equal(nameMatches('Esther Bar', known), false);
  const wrong = check('name', { body: 'Hi Ester,\n\ntext', knownNames: known });
  assert.equal(wrong.pass, false);
  assert.equal(check('name', { body: 'Dear Esther Bar,\n\ntext', knownNames: known }).tip, 'Check the spelling: our data has “Esther Bär”.');
  assert.equal(check('name', { body: 'Hi Charles-Antoine,\n\ntext', knownNames: known }).pass, true);
});

test('subject: never blank, 2–6 words, not “Internship application”, no capitals-only', () => {
  const subject = value => check('subject', { subject: value, body: 'Hi Anna,' });
  assert.equal(subject('').pass, false);
  assert.equal(subject('hello').pass, false);
  assert.equal(subject('one two three four five six seven').pass, false);
  assert.equal(subject('Internship application – Alex').pass, false);
  assert.equal(subject('SUMMER HELP AT HELICAL').pass, false);
  assert.equal(subject('summer help at Helical?').pass, true);
  assert.equal(subject('question about your CAR-T cell platform').pass, true);
});

test('LinkedIn note: 300 characters, counted as the user sees them', () => {
  assert.equal(LINKEDIN_NOTE_MAX, 300);
  assert.equal(linkedinFits('a'.repeat(300)), true);
  assert.equal(linkedinFits('a'.repeat(301)), false);
  assert.equal(linkedinFits('£'.repeat(300)), true);
  assert.equal(linkedinFits(`${'a'.repeat(299)}🧬`), true);
});

test('send links encode the subject and body (£, accents, line breaks)', () => {
  const subject = 'Café + £2M round';
  const body = 'Hi Zoë,\n\nCongrats on the £2M round.\nBest';
  const links = composeLinks({ to: 'zoe@example.com', subject, body });
  const gmail = new URL(links.gmail);
  assert.equal(gmail.hostname, 'mail.google.com');
  assert.equal(gmail.searchParams.get('su'), subject);
  assert.equal(gmail.searchParams.get('body'), body);
  assert.equal(gmail.searchParams.get('to'), 'zoe@example.com');
  const outlook = new URL(links.outlook);
  assert.equal(outlook.searchParams.get('subject'), subject);
  assert.equal(outlook.searchParams.get('body'), body);
  assert.match(links.mailto, /^mailto:zoe%40example\.com\?subject=Caf%C3%A9%20%2B%20%C2%A32M%20round&body=Hi%20Zo%C3%AB%2C%0D%0A%0D%0ACongrats/);
  assert.equal(decodeURIComponent(links.mailto.split('body=')[1]), body.replace(/\n/g, '\r\n'));
});

test('leaders: every format in data.js', () => {
  const people = text => parseLeaders(text).people.map(person => `${person.title}|${person.first}|${person.rest}|${person.role}`);
  assert.deepEqual(people('Zhuoyan Shen, Charles-Antoine Collins Fekete, Esther Bär (founders)'),
    ['|Zhuoyan|Shen|founder', '|Charles-Antoine|Collins Fekete|founder', '|Esther|Bär|founder']);
  assert.deepEqual(people('Nicolas Koebel (CEO); Prof Dimitri Kullmann (scientific founder and CSO)'),
    ['|Nicolas|Koebel|CEO', 'Professor|Dimitri|Kullmann|scientific founder and CSO']);
  assert.deepEqual(people('Guy Levy-Yurista (CEO); founders Andrew Almond, Andrew Currin, Tim Eyes'),
    ['|Guy|Levy-Yurista|CEO', '|Andrew|Almond|founder', '|Andrew|Currin|founder', '|Tim|Eyes|founder']);
  assert.deepEqual(people('Dr Steven Powell (CEO); co-founder Dr John Foerster'), ['Dr|Steven|Powell|CEO', 'Dr|John|Foerster|co-founder']);
  assert.deepEqual(people('Directors (Companies House): Dr. Carmine Circelli, Mrs. Laura Towart'), ['Dr|Carmine|Circelli|director', 'Mrs|Laura|Towart|director']);
  assert.equal(parseLeaders('').source, 'none');
  assert.equal(parseLeaders('Directors (Companies House): A B').source, 'register');
  for (const item of COMPANIES) {
    for (const person of parseLeaders(item.leaders).people) assert.ok(person.first && !/[(),;]/.test(person.name), `${item.slug}: ${person.name}`);
  }
});

test('the suggested recipient: CSO for lab work, CTO for data, else CEO', () => {
  const { people } = parseLeaders('Raphael Peralta (CEO), Thelma Zablocki (COO), Namshik Han (CTO)');
  assert.equal(people[recommendedIndex(people, 'data')].first, 'Namshik');
  assert.equal(people[recommendedIndex(people, 'research')].first, 'Raphael');
  const kullmann = parseLeaders('Nicolas Koebel (CEO); Prof Dimitri Kullmann (scientific founder and CSO)').people;
  assert.equal(kullmann[recommendedIndex(kullmann, 'lab')].first, 'Dimitri');
  assert.equal(recommendedIndex([], 'lab'), -1);
});

test('names, titles and the student’s line', () => {
  assert.deepEqual(splitName('Prof Rafael Carazo Salas'), { title: 'Professor', first: 'Rafael', rest: 'Carazo Salas', name: 'Rafael Carazo Salas' });
  assert.equal(introPhrase({ course: 'Biochemistry', year: 'second' }), 'a 2nd-year Biochemistry student');
  assert.equal(introPhrase({ course: 'Chemistry', year: 'masters' }), 'a Chemistry Master’s student');
  const defaults = senderDefaults({}, { course: 'biochem', year: 'final', skills: ['data-python'], timing: ['term'] });
  assert.deepEqual([defaults.course, defaults.year, defaults.offer, defaults.timing, defaults.tone], ['Biochemistry', 'final', 'data', 'term', 'warm']);
  assert.equal(senderDefaults({ hook: 'old hook' }).proof, 'old hook', 'the old one-line hook carries over');
});

test('a founder email built from real data passes every check', () => {
  const target = company('epilepsygtx');
  const { people } = parseLeaders(target.leaders);
  const email = buildEmail({ target, recipient: people[1], sender: SENDER, inputs: { noticed: 'your $33M Series A will take your epilepsy gene therapy into Phase 1/2a trials' } });
  assert.match(email.body, /^Hi Dimitri,\n\nYour \$33M Series A will take/);
  assert.match(email.body, /I'm Alex, a 2nd-year Biochemistry student at UCL\./);
  assert.match(email.body, /cell culture, cloning and PCR, for 4–8 weeks this summer\. Happy to send my CV\./);
  const results = checkEmail({ subject: email.subjects[0], body: email.body, knownNames: people.map(person => person.name) });
  assert.deepEqual(results.filter(item => !item.pass), []);
  assert.equal(results.length, 9);
  const formal = buildEmail({ target, recipient: people[1], sender: { ...SENDER, tone: 'formal' }, inputs: { noticed: 'x' } });
  assert.match(formal.body, /^Dear Professor Kullmann,/);
  assert.match(formal.body, /Kind regards,\nAlex$/);
});

test('an unfilled email shows placeholders, and they fail the checks', () => {
  const target = company('cambiotics');
  const email = buildEmail({ target, sender: senderDefaults({}) });
  assert.match(email.body, /^Hi Cambiotics team,/);
  const failed = checkEmail({ subject: email.subjects[0], body: email.body }).filter(item => !item.pass).map(item => item.id);
  assert.deepEqual(failed.sort(), ['opener', 'placeholders', 'proof'].sort());
});

test('each variant has its own template and checks', () => {
  const target = company('epilepsygtx');
  const spinout = buildEmail({ variant: 'spinout', target, sender: SENDER, inputs: { noticed: 'a b c d e f g', group: 'the Kullmann lab at UCL' } });
  assert.match(spinout.body, /followed the research from the Kullmann lab at UCL that EpilepsyGTx grew out of/);
  assert.equal(check('group', { variant: 'spinout', body: spinout.body, inputs: { group: 'the Kullmann lab at UCL' } }).pass, true);

  const programme = PROGRAMMES[0];
  const bigco = buildEmail({ variant: 'bigco', target: { name: programme.company, programme: programme.programmeName, field: 'other' }, recipient: { name: 'Priya Shah' }, sender: SENDER, inputs: { appliedOn: '2 Dec 2026', question: 'does the placement include time in the bioassay team' } });
  assert.match(bigco.body, /^Hi Priya,\n\nI applied for the .+ on 2 Dec 2026 and have one quick question: does the placement include time in the bioassay team\?/);
  assert.equal((bigco.body.match(/\?/g) || []).length, 1);

  const advice = buildEmail({ variant: 'advice', target, sender: SENDER, inputs: { noticed: 'a b c d e f g', area: 'gene therapy' } });
  assert.match(advice.body, /not asking for a job/);
  assert.equal(check('noJobAsk', { variant: 'advice', body: advice.body }).pass, true);
  assert.equal(check('noJobAsk', { variant: 'advice', body: `${advice.body} Do you have an internship?` }).pass, false);

  const event = buildEmail({ variant: 'event', target, sender: SENDER, inputs: { event: 'BioWednesday', eventTopic: 'AAV manufacturing' } });
  assert.match(event.body, /It was great to speak with you at BioWednesday about AAV manufacturing\./);
  assert.match(event.subjects[0], /BioWednesday/);

  const reply = buildEmail({ variant: 'reply', target, sender: SENDER, inputs: { original: 'summer help at EpilepsyGTx?', availability: 'any afternoon next week' } });
  assert.deepEqual(reply.subjects, ['Re: summer help at EpilepsyGTx?']);
  assert.match(reply.body, /I've attached my CV, and I'm available any afternoon next week\./);
  assert.deepEqual(checkEmail({ variant: 'reply', subject: reply.subjects[0], body: reply.body, inputs: { availability: 'x' } }).filter(item => !item.pass).map(item => item.id), ['length']);
});

test('every subject option, for every company and variant, passes the subject rules', () => {
  for (const item of COMPANIES) {
    for (const variant of ['founder', 'spinout', 'advice']) {
      const subjects = subjectOptions(variant, { company: item.name, courseShort: 'biochemistry', tech: techPhrase(item) });
      assert.equal(subjects.length, VARIANTS[variant].subjects.length);
      for (const subject of subjects) {
        const result = check('subject', { subject, body: 'Hi Anna,' });
        assert.ok(result.pass, `${item.slug}: “${subject}” ${result.tip}`);
      }
    }
  }
});

test('big company: every programme in our data gets three 2–6 word subjects and a readable name', () => {
  assert.equal(programmeShortName('Year in industry placement | Infectious Diseases, Research', 'Immunocore'), 'Year in industry placement');
  assert.equal(programmeShortName('Industrial Placement Programme 2027/28'), 'Industrial Placement Programme');
  assert.equal(programmeShortName('Programming, Statistics & Data Science (Multiple Roles) Industrial Placement, 2027', 'GSK'), 'GSK placement');
  assert.equal(programmeShortName('University Intern - Real World Evidence (RWE)', 'Boehringer Ingelheim'), 'Boehringer Ingelheim internship');
  assert.equal(programmeBodyName('Year in industry placement | Infectious Diseases, Research'), 'Year in industry placement (Infectious Diseases, Research)');
  for (const programme of PROGRAMMES) {
    const email = buildEmail({ variant: 'bigco', target: { name: programme.company, programme: programme.programmeName, field: 'other' }, sender: SENDER, inputs: { appliedOn: '2 Dec 2026', question: 'is the placement paid' } });
    for (const subject of email.subjects) {
      const result = check('subject', { variant: 'bigco', subject, body: email.body, inputs: {} });
      assert.ok(result.pass, `${programme.id}: “${subject}” ${result.tip || ''}`);
    }
    assert.doesNotMatch(email.body, / \| /, programme.id);
  }
});
