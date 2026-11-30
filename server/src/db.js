import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_PRODUCTS } from './seed.js';

/**
 * Schema migrations. Each entry runs once, in order, and bumps PRAGMA user_version.
 * Never edit a migration that has shipped: append a new one instead.
 */
const MIGRATIONS = [
  // 1: initial schema
  `
  CREATE TABLE people (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    emoji TEXT NOT NULL DEFAULT '🙂',
    color TEXT NOT NULL DEFAULT '#3b82f6',
    kcal_goal REAL NOT NULL DEFAULT 2000,
    protein_goal REAL NOT NULL DEFAULT 120,
    fat_goal REAL NOT NULL DEFAULT 70,
    carbs_goal REAL NOT NULL DEFAULT 220,
    fiber_goal REAL NOT NULL DEFAULT 30,
    sort INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE products (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    brand TEXT,
    barcode TEXT,
    kcal REAL NOT NULL DEFAULT 0,
    protein REAL NOT NULL DEFAULT 0,
    fat REAL NOT NULL DEFAULT 0,
    carbs REAL NOT NULL DEFAULT 0,
    fiber REAL NOT NULL DEFAULT 0,
    serving_g REAL,
    serving_name TEXT,
    source TEXT NOT NULL DEFAULT 'manual',
    favorite INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE UNIQUE INDEX products_barcode ON products(barcode) WHERE barcode IS NOT NULL AND archived = 0;

  CREATE TABLE dishes (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    emoji TEXT NOT NULL DEFAULT '🍲',
    mode TEXT NOT NULL DEFAULT 'cooked',
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE dish_items (
    id INTEGER PRIMARY KEY,
    dish_id INTEGER NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    grams REAL NOT NULL DEFAULT 0,
    sort INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE batches (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    dish_id INTEGER REFERENCES dishes(id) ON DELETE SET NULL,
    date TEXT NOT NULL,
    cooked_weight REAL NOT NULL,
    closed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE batch_items (
    id INTEGER PRIMARY KEY,
    batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    grams REAL NOT NULL
  );

  CREATE TABLE meals (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL,
    slot TEXT NOT NULL,
    title TEXT,
    batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE entries (
    id INTEGER PRIMARY KEY,
    meal_id INTEGER REFERENCES meals(id) ON DELETE CASCADE,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    slot TEXT NOT NULL,
    label TEXT NOT NULL,
    product_id INTEGER REFERENCES products(id),
    batch_id INTEGER REFERENCES batches(id) ON DELETE CASCADE,
    grams REAL NOT NULL,
    kcal REAL NOT NULL DEFAULT 0,
    protein REAL NOT NULL DEFAULT 0,
    fat REAL NOT NULL DEFAULT 0,
    carbs REAL NOT NULL DEFAULT 0,
    fiber REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX entries_person_date ON entries(person_id, date);
  CREATE INDEX entries_batch ON entries(batch_id);
  CREATE INDEX entries_product ON entries(product_id);
  `,
];

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  seed(db);
  return db;
}

function migrate(db) {
  const { user_version: current } = db.prepare('PRAGMA user_version').get();
  for (let v = current; v < MIGRATIONS.length; v++) {
    tx(db, () => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}

function seed(db) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM people').get();
  if (n === 0) {
    const ins = db.prepare(
      'INSERT INTO people (name, emoji, color, kcal_goal, protein_goal, fat_goal, carbs_goal, fiber_goal, sort) VALUES (?,?,?,?,?,?,?,?,?)',
    );
    ins.run('Me', '🧔', '#2563eb', 2500, 150, 80, 280, 35, 0);
    ins.run('Wife', '👩', '#db2777', 1900, 110, 65, 210, 28, 1);
  }
  const { p } = db.prepare('SELECT COUNT(*) AS p FROM products').get();
  if (p === 0) {
    const ins = db.prepare(
      `INSERT INTO products (name, kcal, protein, fat, carbs, fiber, serving_g, serving_name, source)
       VALUES (?,?,?,?,?,?,?,?, 'seed')`,
    );
    tx(db, () => {
      for (const s of SEED_PRODUCTS) {
        ins.run(s.name, s.kcal, s.protein, s.fat, s.carbs, s.fiber, s.serving_g ?? null, s.serving_name ?? null);
      }
    });
  }
}

/** Run fn inside a transaction (node:sqlite has no helper for this). */
export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
