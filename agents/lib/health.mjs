// Source health: a source needs attention when more than
// config.health.errorRateForIssue of its requests failed in this run, or it
// has failed on config.health.failDaysForIssue days in a row. Then one GitHub
// issue, "Agents need attention", is opened (or commented on if it's open).

const failedRun = s => s.requests > 0 && s.errors / s.requests > 0.5;

export function healthReport({ agentRuns, recent = [], config, today = new Date().toISOString().slice(0, 10) }) {
  const problems = [];
  const now = {};
  for (const run of agentRuns) {
    for (const [source, s] of Object.entries(run.sources || {})) {
      const t = (now[source] ||= { requests: 0, errors: 0 });
      t.requests += s.requests;
      t.errors += s.errors;
    }
  }
  for (const [source, s] of Object.entries(now)) {
    if (s.requests >= 5 && s.errors / s.requests > config.health.errorRateForIssue) problems.push(`${source}: ${s.errors} of ${s.requests} requests failed in this run (${Math.round((100 * s.errors) / s.requests)}%).`);
  }
  // Days on which each source failed, from earlier runs plus this one.
  const failedDays = {};
  for (const run of recent) {
    const day = String(run.started_at).slice(0, 10);
    for (const [source, s] of Object.entries(run.sources || {})) if (failedRun(s)) (failedDays[source] ||= new Set()).add(day);
  }
  for (const [source, s] of Object.entries(now)) if (failedRun(s)) (failedDays[source] ||= new Set()).add(today);
  for (const [source, days] of Object.entries(failedDays)) {
    let streak = 0;
    for (let d = 0; d < 14; d += 1) {
      const day = new Date(Date.parse(today) - d * 86400000).toISOString().slice(0, 10);
      if (days.has(day)) streak += 1; else break;
    }
    if (streak >= config.health.failDaysForIssue) problems.push(`${source}: failing for ${streak} days in a row.`);
  }
  return { problems: [...new Set(problems)], sources: now };
}

export async function reportIssue({ problems, config, env = process.env, log = () => {} }) {
  const token = env.GITHUB_TOKEN;
  const repo = env.GITHUB_REPOSITORY;
  if (!token || !repo) { log('  (no GITHUB_TOKEN: not opening an issue)'); return null; }
  const api = `https://api.github.com/repos/${repo}`;
  const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'uk-biotech-tracker-agents' };
  const runUrl = env.GITHUB_RUN_ID ? `${env.GITHUB_SERVER_URL || 'https://github.com'}/${repo}/actions/runs/${env.GITHUB_RUN_ID}` : '';
  const body = `${problems.map(p => `- ${p}`).join('\n')}\n\n${runUrl ? `Run: ${runUrl}\n\n` : ''}See README.md, "The placement agents", for what each source is and how to switch one off in agents/config.json.`;
  try {
    const open = await (await fetch(`${api}/issues?state=open&per_page=100`, { headers })).json();
    const existing = Array.isArray(open) ? open.find(issue => issue.title === config.health.issueTitle && !issue.pull_request) : null;
    if (existing) {
      await fetch(`${api}/issues/${existing.number}/comments`, { method: 'POST', headers, body: JSON.stringify({ body: `${new Date().toISOString().slice(0, 10)}:\n${body}` }) });
      return existing.number;
    }
    const created = await (await fetch(`${api}/issues`, { method: 'POST', headers, body: JSON.stringify({ title: config.health.issueTitle, body }) })).json();
    return created.number;
  } catch (error) {
    log(`  could not open the issue: ${error.message}`);
    return null;
  }
}
