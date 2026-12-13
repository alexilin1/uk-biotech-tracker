// Postel's law: the searches and the Outreach coach's fields accept messy input.
import test from 'node:test';
import assert from 'node:assert/strict';
import { foldText, matchesQuery, cleanEmail, cleanUrl, editDistance } from '../../forgiving.js';
import { COMPANIES } from '../../data.js';
import { matches } from '../../filters.js';
import { PROGRAMMES } from '../../programmes.js';
import { matchesProgramme, EMPTY_PROGRAMME_FILTERS } from '../../programmes-model.js';
import { buildEmail, senderDefaults } from '../../outreach.js';

test('foldText: case, accents, "&" and punctuation', () => {
  assert.equal(foldText('Gène & Cell-Therapy'), 'gene and cell therapy');
  assert.equal(foldText('  King’s College   London '), 'kings college london');
  assert.equal(foldText('£1.5M seed'), '£1 5m seed');
});

test('matchesQuery: every word, in any order', () => {
  const text = foldText('Oxford cancer immunotherapy, seed-funded');
  assert.ok(matchesQuery(text, 'cancer oxford'));
  assert.ok(matchesQuery(text, 'SEED funded'));
  assert.ok(matchesQuery(text, ''));
  assert.ok(!matchesQuery(text, 'oxford cambridge'));
});

const search = query => COMPANIES.filter(company => matches(company, { query, quick: [] }, new Set())).map(company => company.slug);

test('company search: accents, "and" for "&", word order', () => {
  const plain = search('oxford');
  assert.ok(plain.length > 0);
  assert.deepEqual(search('OXFORD'), plain);
  // Words in any order find at least what the phrase finds.
  const phrase = search('gene therapy');
  assert.ok(phrase.length > 0);
  for (const slug of phrase) assert.ok(search('therapy gene').includes(slug));
  // An accent typed or not makes no difference.
  const accented = COMPANIES.find(company => /[éèàüö]/i.test(`${company.name} ${company.description}`));
  if (accented) {
    const word = `${accented.name} ${accented.description}`.match(/\S*[éèàüö]\S*/i)[0].replace(/[^\p{L}]/gu, '');
    const bare = word.normalize('NFD').replace(/\p{M}/gu, '');
    assert.ok(search(bare).includes(accented.slug), `${bare} finds ${accented.slug}`);
  }
});

test('programme search: "&" and "and", company and function', () => {
  const find = q => PROGRAMMES.filter(programme => matchesProgramme(programme, { ...EMPTY_PROGRAMME_FILTERS, q })).length;
  const amp = PROGRAMMES.find(programme => programme.programmeName.includes('&'));
  if (amp) {
    const words = amp.programmeName.split(/\s+/).slice(0, 3).join(' ').replace('&', 'and');
    assert.ok(find(words) > 0, words);
  }
  assert.equal(find('gsk'), find('GSK'));
  assert.ok(find('placement gsk') > 0);
});

test('cleanEmail: names, mailto and stray punctuation', () => {
  assert.equal(cleanEmail('Dr Ada Lovelace <ada@lab.ac.uk>'), 'ada@lab.ac.uk');
  assert.equal(cleanEmail('mailto:ada@lab.ac.uk'), 'ada@lab.ac.uk');
  assert.equal(cleanEmail('mailto:ada@lab.ac.uk?subject=Hi'), 'ada@lab.ac.uk');
  assert.equal(cleanEmail('  ada@lab.ac.uk. '), 'ada@lab.ac.uk');
  assert.equal(cleanEmail('(ada@lab.ac.uk)'), 'ada@lab.ac.uk');
  assert.equal(cleanEmail(''), '');
});

test('cleanUrl: adds https:// only to things that look like web addresses', () => {
  assert.equal(cleanUrl('github.com/me/project'), 'https://github.com/me/project');
  assert.equal(cleanUrl('www.example.org'), 'https://www.example.org');
  assert.equal(cleanUrl('<https://example.org/a>'), 'https://example.org/a');
  assert.equal(cleanUrl('http://example.org'), 'http://example.org');
  assert.equal(cleanUrl('https://example.org/x.'), 'https://example.org/x');
  assert.equal(cleanUrl('my poster'), 'my poster');
  assert.equal(cleanUrl(''), '');
});

test('the email builder puts a cleaned link in the email', () => {
  const sender = senderDefaults({ name: 'Sam', course: 'Biology', year: 'second', uni: 'UCL', proof: 'I built a pipeline', proofLink: 'github.com/sam/pipeline' });
  const email = buildEmail({ variant: 'founder', target: COMPANIES[0], sender, inputs: { noticed: 'Your seed round caught my eye' } });
  assert.match(email.body, /\(https:\/\/github\.com\/sam\/pipeline\)/);
});

test('search reads short forms, aliases and typos (Postel)', () => {
  const cambridge = search('cambridge');
  for (const slug of cambridge) assert.ok(search('cambs').includes(slug), `cambs finds ${slug}`);
  // "kings" and "kcl" find King's College London spinouts.
  const kings = COMPANIES.filter(company => /King's College/.test(company.origin)).map(company => company.slug);
  assert.ok(kings.length > 0);
  for (const slug of kings) {
    assert.ok(search('kings').includes(slug));
    assert.ok(search('kcl').includes(slug));
  }
  // "gene therapy" finds the Gene & cell therapy field.
  const gene = COMPANIES.filter(company => company.field === 'gene').map(company => company.slug);
  for (const slug of gene) assert.ok(search('gene therapy').includes(slug) || search('cgt').includes(slug));
  // "ucl spinout" and "ucl spin-out" find UCL spinouts.
  const ucl = COMPANIES.filter(company => /UCL/.test(company.origin)).map(company => company.slug);
  assert.ok(ucl.length > 0);
  for (const slug of ucl) {
    assert.ok(search('ucl spinout').includes(slug));
    assert.ok(search('UCL spin-out').includes(slug));
  }
  // One slip in a long word is forgiven; a different word is not.
  // (Words that only contain it, like "biotherapeutics", need the exact spelling.)
  const exact = search('therapeutics');
  const typo = search('therapuetics');
  assert.ok(typo.filter(slug => exact.includes(slug)).length >= exact.length * 0.9, `${typo.length} of ${exact.length}`);
  assert.ok(search('diagnostcs').length > 0);
  assert.ok(!matchesQuery(foldText('cancer screening'), 'dancer'));
  assert.ok(!matchesQuery(foldText('Oxford cancer immunotherapy'), 'cambridge'));
});

test('editDistance counts swaps as one and stops early', () => {
  assert.equal(editDistance('therapeutics', 'therapuetics'), 1);
  assert.equal(editDistance('oxford', 'oxfrod'), 1);
  assert.ok(editDistance('cambridge', 'edinburgh', 2) > 2);
});
