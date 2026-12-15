// A small robots.txt reader: the groups for our bot (or *), Allow/Disallow
// with * and $ wildcards, the longest match wins, Allow wins a tie.

export function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const at = line.indexOf(':');
    if (at < 0) continue;
    const field = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).trim();
    if (field === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === 'allow' || field === 'disallow') current.rules.push({ allow: field === 'allow', path: value });
  }
  return { groups };
}

function matches(pattern, path) {
  if (!pattern) return false;
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern).split('*').map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path);
}

export function robotsAllows(robots, url, agent = 'ukbiotechtrackerbot') {
  if (!robots) return true;
  if (robots.disallowAll) return false;
  const name = agent.toLowerCase();
  const specific = robots.groups.filter(group => group.agents.some(a => a !== '*' && name.includes(a)));
  const groups = specific.length ? specific : robots.groups.filter(group => group.agents.includes('*'));
  const { pathname, search } = new URL(url);
  const path = pathname + search;
  let best = null;
  for (const rule of groups.flatMap(group => group.rules)) {
    if (rule.path === '' ) continue; // "Disallow:" with nothing means allow all
    if (!matches(rule.path, path)) continue;
    const length = rule.path.length;
    if (!best || length > best.length || (length === best.length && rule.allow)) best = { length, allow: rule.allow };
  }
  return best ? best.allow : true;
}
