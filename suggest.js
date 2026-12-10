// "Suggest a startup": a link to a new GitHub issue, pre-filled from the form.
// The body matches .github/ISSUE_TEMPLATE/suggest-a-startup.md.

export const REPO_URL = 'https://github.com/alexilin1/uk-biotech-tracker';

const or = (value, fallback) => (value || '').trim() || fallback;

export function suggestionBody({ name, what, where, link } = {}) {
  return `### Company name
${or(name, '')}

### What they do
${or(what, '')}

### Where they're based
${or(where, '')}

### Public source
<!-- Funding news, a university spinout page or the Companies House record. Every company on the tracker needs one. -->
${or(link, '')}

### Anything else
`;
}

export function suggestionIssueUrl(details = {}) {
  const params = new URLSearchParams({
    title: `Suggestion: ${or(details.name, 'new startup')}`,
    body: suggestionBody(details),
    labels: 'suggestion',
  });
  return `${REPO_URL}/issues/new?${params}`;
}
