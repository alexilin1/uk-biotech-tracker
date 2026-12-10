// The Investors page (#/investors): each investor, the companies it backed and a count.

import { escapeHtml, plural } from './format.js';
import { icon } from './icons.js';
import { companyHref } from './ui.js';

function renderInvestor(investor) {
  const companies = investor.companies
    .map(company => `<li><a class="investor-company field-${company.field}" href="${companyHref(company)}"><span class="dot"></span>${escapeHtml(company.name)}</a></li>`)
    .join('');
  const led = investor.leads ? ` · led ${investor.leads}` : '';
  return `<li class="investor-card" data-investor-name="${escapeHtml(investor.name.toLowerCase())}">
    <div class="investor-head">
      <h2 class="investor-name">${escapeHtml(investor.name)}</h2>
      <span class="investor-count" aria-label="${plural(investor.companies.length, 'company', 'companies')}">${investor.companies.length}</span>
    </div>
    <p class="investor-meta">${plural(investor.companies.length, 'company', 'companies')}${led}</p>
    <ul class="investor-companies">${companies}</ul>
    <a class="text-link" href="#/?investor=${encodeURIComponent(investor.key)}">Show in list${icon('arrow-right')}</a>
  </li>`;
}

export function renderInvestorsView(investors, companies) {
  const backed = companies.filter(company => company.investors).length;
  return `<p class="page-intro investors-summary">${plural(investors.length, 'investor')} named in the latest rounds of ${backed} of the ${companies.length} companies, as published. Most companies here are too new to have named investors.</p>
    <div class="investor-tools">
      <label class="visually-hidden" for="investor-search">Find an investor</label>
      <input class="input" id="investor-search" type="search" placeholder="Find an investor" autocomplete="off">
      <p class="investor-shown" id="investor-shown" aria-live="polite"></p>
    </div>
    <ol class="investor-list" id="investor-list">${investors.map(renderInvestor).join('')}</ol>`;
}
