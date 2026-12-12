// The company list is drawn in pieces on first load (the first screen at once,
// the rest after). Every piece put together must equal the list drawn whole.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPANIES } from '../../data.js';
import { estimate, typicalRaisedByStage } from '../../model.js';
import { GROUP_LABELS } from '../../filters.js';
import { renderCompanyList, renderListSlice } from '../../views-list.js';

const typicalRaised = typicalRaisedByStage(COMPANIES);
const companies = COMPANIES.map(company => ({ ...company, estimate: estimate(company, typicalRaised) }));
const shortlist = new Set([companies[3].slug, companies[200].slug]);

// Puts the pieces together the way app.js does, in a detached tree of strings:
// `rows` go into the last open list, `html` after it.
function assemble(list, options, first, step) {
  let html = renderCompanyList(list, shortlist, options, first);
  for (let from = first; from < list.length; from += step) {
    const piece = renderListSlice(list, shortlist, options, from, from + step);
    if (piece.rows) {
      const at = html.lastIndexOf('</ol>');
      html = html.slice(0, at) + piece.rows + html.slice(at);
    }
    html += piece.html;
  }
  return html;
}

const norm = html => html.replace(/>\s+</g, '><').trim();

for (const sort of [null, ...Object.keys(GROUP_LABELS)]) {
  test(`list drawn in pieces equals the whole list (${sort || 'no groups'})`, () => {
    const options = { groupLabel: sort ? GROUP_LABELS[sort] : undefined, total: companies.length, tracker: {} };
    const whole = renderCompanyList(companies, shortlist, options);
    for (const [first, step] of [[30, 50], [1, 7], [369, 50]]) {
      assert.equal(norm(assemble(companies, options, first, step)), norm(whole), `first ${first}, step ${step}`);
    }
  });
}

test('a short list drawn in one piece', () => {
  const list = companies.slice(0, 5);
  assert.equal(renderCompanyList(list, shortlist, {}, 30), renderCompanyList(list, shortlist, {}));
});
