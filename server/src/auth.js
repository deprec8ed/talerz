import crypto from 'node:crypto';

const COOKIE = 'talerz_session';
const MAX_AGE_S = 400 * 24 * 3600; // browsers cap cookies at 400 days

function sign(secret, value) {
  return crypto.createHmac('sha256', secret).update(value).digest('base64url');
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/**
 * Shared-PIN auth. If APP_PIN is unset, auth is off (local development).
 * The session token is an HMAC over the PIN, so changing APP_PIN logs everyone out.
 */
export function createAuth({ pin, secret, secureCookie }) {
  const enabled = Boolean(pin);
  const token = enabled ? sign(secret, `v1:${pin}`) : null;
  const attempts = new Map(); // ip -> { n, until }

  function isAuthed(req) {
    if (!enabled) return true;
    const c = parseCookies(req.headers.cookie)[COOKIE];
    return Boolean(c) && safeEqual(c, token);
  }

  function login(req, res) {
    if (!enabled) return res.json({ ok: true });
    const ip = req.ip || 'unknown';
    const a = attempts.get(ip) || { n: 0, until: 0 };
    if (a.until > Date.now()) {
      return res.status(429).json({ error: 'Too many attempts. Try again in a minute.' });
    }
    if (!safeEqual(String(req.body?.pin ?? ''), pin)) {
      a.n += 1;
      if (a.n >= 5) Object.assign(a, { n: 0, until: Date.now() + 60_000 });
      attempts.set(ip, a);
      return res.status(401).json({ error: 'Wrong PIN' });
    }
    attempts.delete(ip);
    const flags = ['Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${MAX_AGE_S}`];
    if (secureCookie) flags.push('Secure');
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; ${flags.join('; ')}`);
    res.json({ ok: true });
  }

  function logout(_req, res) {
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.json({ ok: true });
  }

  function guard(req, res, next) {
    if (isAuthed(req)) return next();
    res.status(401).json({ error: 'Not signed in' });
  }

  return { enabled, isAuthed, login, logout, guard };
}
