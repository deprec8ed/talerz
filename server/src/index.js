import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApp } from './app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;

const dbFile = env.DB_FILE || path.resolve(here, '../../data/talerz.db');
const staticDir = env.STATIC_DIR || path.resolve(here, '../../web/dist');
const port = Number(env.PORT || 8080);

if (env.APP_PIN && !env.SESSION_SECRET) {
  console.warn('[talerz] SESSION_SECRET is not set: sessions will reset on every restart.');
}

const db = openDb(dbFile);
const app = createApp({
  db,
  staticDir,
  pin: env.APP_PIN || '',
  secret: env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  secureCookie: env.COOKIE_SECURE === 'true',
});

const server = app.listen(port, () => {
  console.log(`[talerz] listening on http://0.0.0.0:${port} (db: ${dbFile}, auth: ${env.APP_PIN ? 'PIN' : 'off'})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });
}
