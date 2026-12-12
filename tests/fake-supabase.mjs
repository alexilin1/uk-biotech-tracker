// A small in-memory stand-in for the parts of Supabase the browser talks to
// directly: email-code sign-in (Auth) and the REST API for the user's own
// rows (profiles, student_prefs, tracker_items), with the same "own rows
// only" rule as the real RLS policies. For browser tests with the backend
// mocked; the real thing is tested in tests/backend/.
//
// Every sign-in code is 123456.

import http from 'node:http';
import { randomUUID } from 'node:crypto';

const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');

export function startFakeSupabase() {
  const users = new Map(); // email -> { id, email, role }
  const tokens = new Map(); // access token -> user id
  const tables = { profiles: [], student_prefs: [], tracker_items: [] };
  const KEYS = { student_prefs: ['user_id'], tracker_items: ['user_id', 'item_type', 'item_id'], profiles: ['id'] };
  let offline = false;

  const userFor = request => {
    const match = /^Bearer (.+)$/.exec(request.headers.authorization || '');
    const id = match && tokens.get(match[1]);
    return id ? [...users.values()].find(user => user.id === id) : null;
  };

  function session(user) {
    const now = Math.floor(Date.now() / 1000);
    const access = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now })}.fake`;
    tokens.set(access, user.id);
    return {
      access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: randomUUID(),
      user: { id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
    };
  }

  // PostgREST-style filters: only eq.<value>, which is all the site uses.
  function matches(row, params) {
    for (const [key, value] of params) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(key)) continue;
      if (value.startsWith('in.(')) {
        if (!value.slice(4, -1).split(',').map(item => item.replace(/^"|"$/g, '')).includes(String(row[key]))) return false;
        continue;
      }
      if (!value.startsWith('eq.')) continue;
      if (String(row[key]) !== value.slice(3)) return false;
    }
    return true;
  }

  const ownerColumn = table => (table === 'profiles' ? 'id' : 'user_id');

  const server = http.createServer(async (request, response) => {
    const cors = {
      'access-control-allow-origin': request.headers.origin || '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,PUT,OPTIONS',
      'access-control-expose-headers': 'content-range',
    };
    const send = (status, body) => {
      response.writeHead(status, { ...cors, 'content-type': 'application/json' });
      response.end(body === undefined ? '' : JSON.stringify(body));
    };
    if (request.method === 'OPTIONS') return send(204);
    if (offline) {
      request.socket.destroy();
      return;
    }
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = raw ? JSON.parse(raw) : null;
    const url = new URL(request.url, 'http://x');
    const path = url.pathname;

    if (path === '/auth/v1/otp') return send(200, {});
    if (path === '/auth/v1/verify') {
      if (body?.token !== '123456') return send(403, { code: 'otp_expired', msg: 'Token has expired or is invalid' });
      let user = users.get(body.email);
      if (!user) {
        user = { id: randomUUID(), email: body.email, role: 'student' };
        users.set(body.email, user);
        tables.profiles.push({ id: user.id, role: 'student', display_name: null });
      }
      return send(200, session(user));
    }
    if (path === '/auth/v1/user') {
      const user = userFor(request);
      return user ? send(200, session(user).user) : send(401, { msg: 'invalid' });
    }
    if (path === '/auth/v1/logout') return send(204);
    if (path === '/auth/v1/token') return send(400, { msg: 'no refresh in the fake' });

    const rest = /^\/rest\/v1\/([a-z_]+)$/.exec(path);
    if (rest && tables[rest[1]]) {
      const table = rest[1];
      const user = userFor(request);
      if (!user) return send(401, { message: 'permission denied' });
      const owner = ownerColumn(table);
      const own = tables[table].filter(row => row[owner] === user.id);
      const params = [...url.searchParams];
      if (request.method === 'GET') {
        const rows = own.filter(row => matches(row, params));
        if (/vnd\.pgrst\.object/.test(request.headers.accept || '')) return rows.length === 1 ? send(200, rows[0]) : send(406, { message: 'not one row' });
        return send(200, rows);
      }
      if (request.method === 'POST') {
        const rows = Array.isArray(body) ? body : [body];
        if (rows.some(row => row[owner] !== user.id)) return send(403, { message: 'new row violates row-level security policy' });
        const keys = KEYS[table];
        const saved = [];
        for (const row of rows) {
          const existing = tables[table].find(other => keys.every(key => other[key] === row[key]));
          if (existing) {
            if (!/merge-duplicates/.test(request.headers.prefer || '')) return send(409, { message: 'duplicate key' });
            Object.assign(existing, row);
            saved.push(existing);
          } else {
            const fresh = { created_at: new Date().toISOString(), ...row };
            tables[table].push(fresh);
            saved.push(fresh);
          }
        }
        return send(201, /return=representation/.test(request.headers.prefer || '') ? saved : undefined);
      }
      if (request.method === 'PATCH') {
        const rows = own.filter(row => matches(row, params));
        if (table === 'profiles' && 'role' in (body || {})) return send(403, { message: 'permission denied for table profiles' });
        rows.forEach(row => Object.assign(row, body));
        return send(200, rows);
      }
      if (request.method === 'DELETE') {
        const doomed = new Set(own.filter(row => matches(row, params)));
        tables[table] = tables[table].filter(row => !doomed.has(row));
        return send(200, [...doomed]);
      }
    }
    send(404, { message: 'not in the fake' });
  });

  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}`,
    users,
    tables,
    setRole(email, role) {
      const user = users.get(email);
      user.role = role;
      tables.profiles.find(row => row.id === user.id).role = role;
    },
    setOffline(value) {
      offline = value;
    },
    close: () => server.close(),
  })));
}
