import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { tx } from './db.js';
import { NUTRIENTS, zero, scale, add, rounded, round, fold } from './nutrition.js';
import { offByBarcode, offSearch, aiEstimate, aiAvailable } from './lookup.js';
import { createAuth } from './auth.js';

const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
const Date_ = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Grams = z.coerce.number().min(0).max(20000);
const Nutr = z.coerce.number().min(0).max(1000);
const Id = z.coerce.number().int().positive();

const ProductIn = z.object({
  name: z.string().trim().min(1).max(200),
  brand: z.string().trim().max(200).nullish(),
  barcode: z.string().trim().max(32).nullish(),
  kcal: z.coerce.number().min(0).max(1000),
  protein: Nutr.default(0),
  fat: Nutr.default(0),
  carbs: Nutr.default(0),
  fiber: Nutr.default(0),
  serving_g: z.coerce.number().positive().max(5000).nullish(),
  serving_name: z.string().trim().max(60).nullish(),
  source: z.enum(['manual', 'openfoodfacts', 'ai', 'seed']).default('manual'),
  favorite: z.coerce.boolean().optional(),
});

const ItemIn = z.object({ productId: Id, grams: Grams });

const DishIn = z.object({
  name: z.string().trim().min(1).max(120),
  emoji: z.string().max(16).default('🍲'),
  mode: z.enum(['cooked', 'split']).default('cooked'),
  notes: z.string().max(2000).nullish(),
  items: z.array(ItemIn.extend({ grams: Grams.default(0) })).max(100).default([]),
});

const BatchIn = z.object({
  name: z.string().trim().min(1).max(120),
  dishId: Id.nullish(),
  date: Date_,
  cookedWeight: z.coerce.number().positive().max(50000),
  items: z.array(ItemIn).min(1).max(100),
});

const PortionItem = z
  .object({
    productId: Id.optional(),
    batchId: Id.optional(),
    fromBatch: z.boolean().optional(), // the batch created in this same request
    grams: Grams,
  })
  .refine((v) => [v.productId, v.batchId, v.fromBatch].filter(Boolean).length === 1, {
    message: 'Each item needs exactly one of productId, batchId or fromBatch',
  });

const MealIn = z.object({
  date: Date_,
  slot: z.enum(SLOTS),
  title: z.string().trim().max(120).nullish(),
  batch: BatchIn.omit({ date: true }).optional(),
  portions: z
    .array(z.object({ personId: Id, items: z.array(PortionItem).max(100) }))
    .min(1)
    .max(10),
  saveAsDish: z
    .object({ name: z.string().trim().min(1).max(120), mode: z.enum(['cooked', 'split']) })
    .optional(),
});

const PersonIn = z.object({
  name: z.string().trim().min(1).max(40),
  emoji: z.string().max(16),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  kcal_goal: z.coerce.number().min(0).max(10000),
  protein_goal: z.coerce.number().min(0).max(1000),
  fat_goal: z.coerce.number().min(0).max(1000),
  carbs_goal: z.coerce.number().min(0).max(2000),
  fiber_goal: z.coerce.number().min(0).max(500),
});

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Wrap a handler so thrown errors (sync or async) reach the error middleware. */
const h = (fn) => (req, res, next) => {
  try {
    const out = fn(req, res, next);
    if (out && typeof out.catch === 'function') out.catch(next);
  } catch (err) {
    next(err);
  }
};

export function createApp({ db, staticDir, pin, secret = 'dev-secret', secureCookie = false }) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  const auth = createAuth({ pin, secret, secureCookie });

  // ---------- data helpers ----------

  const getProduct = (id) => db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  const mustProduct = (id) => {
    const p = getProduct(id);
    if (!p) throw new HttpError(400, `Unknown product ${id}`);
    return p;
  };

  function batchInfo(id) {
    const batch = db.prepare('SELECT * FROM batches WHERE id = ?').get(id);
    if (!batch) return null;
    const items = db
      .prepare(
        `SELECT bi.id, bi.product_id, bi.grams, p.name, p.kcal, p.protein, p.fat, p.carbs, p.fiber
         FROM batch_items bi JOIN products p ON p.id = bi.product_id WHERE bi.batch_id = ? ORDER BY bi.id`,
      )
      .all(id);
    let totals = zero();
    for (const it of items) totals = add(totals, scale(it, it.grams));
    const per100 = zero();
    for (const k of NUTRIENTS) per100[k] = (totals[k] * 100) / batch.cooked_weight;
    const { eaten } = db
      .prepare('SELECT COALESCE(SUM(grams), 0) AS eaten FROM entries WHERE batch_id = ?')
      .get(id);
    return {
      ...batch,
      closed: Boolean(batch.closed),
      raw_weight: items.reduce((s, i) => s + i.grams, 0),
      items: items.map((i) => ({ productId: i.product_id, name: i.name, grams: i.grams })),
      totals: rounded(totals),
      per100: rounded(per100),
      per100Exact: per100,
      eaten,
      remaining: Math.max(0, round(batch.cooked_weight - eaten, 0)),
    };
  }

  function entryValues(item, ctxBatchId) {
    const batchId = item.fromBatch ? ctxBatchId : item.batchId;
    if (batchId) {
      const b = batchInfo(batchId);
      if (!b) throw new HttpError(400, `Unknown dish batch ${batchId}`);
      return { label: b.name, product_id: null, batch_id: batchId, ...scale(b.per100Exact, item.grams) };
    }
    const p = mustProduct(item.productId);
    return { label: p.name, product_id: p.id, batch_id: null, ...scale(p, item.grams) };
  }

  function recomputeEntries(where, param) {
    const rows = db.prepare(`SELECT id, product_id, batch_id, grams FROM entries WHERE ${where}`).all(param);
    const upd = db.prepare(
      'UPDATE entries SET label=?, kcal=?, protein=?, fat=?, carbs=?, fiber=? WHERE id=?',
    );
    for (const r of rows) {
      const v = entryValues({ productId: r.product_id, batchId: r.batch_id, grams: r.grams });
      upd.run(v.label, v.kcal, v.protein, v.fat, v.carbs, v.fiber, r.id);
    }
  }

  function insertBatch(b, date) {
    const { lastInsertRowid } = db
      .prepare('INSERT INTO batches (name, dish_id, date, cooked_weight) VALUES (?,?,?,?)')
      .run(b.name, b.dishId ?? null, date, b.cookedWeight);
    const ins = db.prepare('INSERT INTO batch_items (batch_id, product_id, grams) VALUES (?,?,?)');
    for (const it of b.items) {
      mustProduct(it.productId);
      ins.run(lastInsertRowid, it.productId, it.grams);
    }
    return Number(lastInsertRowid);
  }

  function dishWithItems(d) {
    const items = db
      .prepare(
        `SELECT di.product_id AS productId, di.grams, p.name, p.kcal, p.protein, p.fat, p.carbs, p.fiber
         FROM dish_items di JOIN products p ON p.id = di.product_id WHERE di.dish_id = ? ORDER BY di.sort, di.id`,
      )
      .all(d.id);
    const { n, last } = db
      .prepare(
        `SELECT COUNT(*) AS n, MAX(date) AS last FROM batches WHERE dish_id = ?`,
      )
      .get(d.id);
    return { ...d, items, timesCooked: n, lastCooked: last };
  }

  function saveDishItems(dishId, items) {
    db.prepare('DELETE FROM dish_items WHERE dish_id = ?').run(dishId);
    const ins = db.prepare('INSERT INTO dish_items (dish_id, product_id, grams, sort) VALUES (?,?,?,?)');
    items.forEach((it, i) => {
      mustProduct(it.productId);
      ins.run(dishId, it.productId, it.grams, i);
    });
  }

  // ---------- public routes ----------

  const api = express.Router();

  api.get('/health', (_req, res) => res.json({ ok: true }));
  api.get('/session', (req, res) =>
    res.json({ authRequired: auth.enabled, authed: auth.isAuthed(req), ai: aiAvailable() }),
  );
  api.post('/login', auth.login);
  api.post('/logout', auth.logout);

  api.use(auth.guard);

  // ---------- people ----------

  api.get('/people', (_req, res) => {
    res.json(db.prepare('SELECT * FROM people ORDER BY sort, id').all());
  });

  api.put(
    '/people/:id',
    h((req, res) => {
      const id = Id.parse(req.params.id);
      const p = PersonIn.parse(req.body);
      const r = db
        .prepare(
          `UPDATE people SET name=?, emoji=?, color=?, kcal_goal=?, protein_goal=?, fat_goal=?, carbs_goal=?, fiber_goal=? WHERE id=?`,
        )
        .run(p.name, p.emoji, p.color, p.kcal_goal, p.protein_goal, p.fat_goal, p.carbs_goal, p.fiber_goal, id);
      if (!r.changes) throw new HttpError(404, 'Person not found');
      res.json(db.prepare('SELECT * FROM people WHERE id = ?').get(id));
    }),
  );

  // ---------- products ----------

  api.get(
    '/products',
    h((req, res) => {
      const q = fold(req.query.q || '');
      const rows = db
        .prepare(
          `SELECT p.*, (SELECT COUNT(*) FROM entries e WHERE e.product_id = p.id) +
                       (SELECT COUNT(*) FROM batch_items b WHERE b.product_id = p.id) AS uses
           FROM products p WHERE archived = 0`,
        )
        .all();
      const words = q.split(/\s+/).filter(Boolean);
      const filtered = words.length
        ? rows.filter((r) => {
            const hay = fold(`${r.name} ${r.brand || ''} ${r.barcode || ''}`);
            return words.every((w) => hay.includes(w));
          })
        : rows;
      filtered.sort(
        (a, b) => b.favorite - a.favorite || b.uses - a.uses || a.name.localeCompare(b.name, 'pl'),
      );
      res.json(filtered.map((r) => ({ ...r, favorite: Boolean(r.favorite) })));
    }),
  );

  api.post(
    '/products',
    h((req, res) => {
      const p = ProductIn.parse(req.body);
      if (p.barcode) {
        const existing = db
          .prepare('SELECT * FROM products WHERE barcode = ? AND archived = 0')
          .get(p.barcode);
        if (existing) return res.status(200).json({ ...existing, existed: true });
      }
      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO products (name, brand, barcode, kcal, protein, fat, carbs, fiber, serving_g, serving_name, source, favorite)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          p.name,
          p.brand || null,
          p.barcode || null,
          p.kcal,
          p.protein,
          p.fat,
          p.carbs,
          p.fiber,
          p.serving_g || null,
          p.serving_name || null,
          p.source,
          p.favorite ? 1 : 0,
        );
      res.status(201).json(getProduct(lastInsertRowid));
    }),
  );

  api.put(
    '/products/:id',
    h((req, res) => {
      const id = Id.parse(req.params.id);
      const p = ProductIn.parse(req.body);
      tx(db, () => {
        const r = db
          .prepare(
            `UPDATE products SET name=?, brand=?, barcode=?, kcal=?, protein=?, fat=?, carbs=?, fiber=?,
             serving_g=?, serving_name=?, favorite=?, updated_at=datetime('now') WHERE id=?`,
          )
          .run(
            p.name,
            p.brand || null,
            p.barcode || null,
            p.kcal,
            p.protein,
            p.fat,
            p.carbs,
            p.fiber,
            p.serving_g || null,
            p.serving_name || null,
            p.favorite ? 1 : 0,
            id,
          );
        if (!r.changes) throw new HttpError(404, 'Product not found');
        // Corrected values flow into everything already logged with this product.
        recomputeEntries('product_id = ?', id);
        const batchIds = db.prepare('SELECT DISTINCT batch_id FROM batch_items WHERE product_id = ?').all(id);
        for (const { batch_id } of batchIds) recomputeEntries('batch_id = ?', batch_id);
      });
      res.json(getProduct(id));
    }),
  );

  api.patch(
    '/products/:id/favorite',
    h((req, res) => {
      const id = Id.parse(req.params.id);
      db.prepare('UPDATE products SET favorite = ? WHERE id = ?').run(req.body?.favorite ? 1 : 0, id);
      res.json(getProduct(id));
    }),
  );

  api.delete(
    '/products/:id',
    h((req, res) => {
      // Archive, never hard-delete: history and dishes still point at it.
      const id = Id.parse(req.params.id);
      db.prepare('UPDATE products SET archived = 1 WHERE id = ?').run(id);
      res.json({ ok: true });
    }),
  );

  // ---------- lookups ----------

  api.get(
    '/lookup/off',
    h(async (req, res) => {
      const { q, barcode } = req.query;
      try {
        const items = barcode ? await offByBarcode(barcode) : await offSearch(q || '');
        res.json(items);
      } catch {
        throw new HttpError(502, 'Open Food Facts is not reachable right now');
      }
    }),
  );

  api.post(
    '/lookup/ai',
    h(async (req, res) => {
      const q = z.object({ q: z.string().trim().min(2).max(500) }).parse(req.body);
      res.json(await aiEstimate(q.q));
    }),
  );

  // ---------- dishes (templates) ----------

  api.get('/dishes', (_req, res) => {
    const rows = db.prepare('SELECT * FROM dishes ORDER BY name COLLATE NOCASE').all();
    res.json(rows.map(dishWithItems));
  });

  api.post(
    '/dishes',
    h((req, res) => {
      const d = DishIn.parse(req.body);
      const id = tx(db, () => {
        const { lastInsertRowid } = db
          .prepare('INSERT INTO dishes (name, emoji, mode, notes) VALUES (?,?,?,?)')
          .run(d.name, d.emoji, d.mode, d.notes || null);
        saveDishItems(lastInsertRowid, d.items);
        return lastInsertRowid;
      });
      res.status(201).json(dishWithItems(db.prepare('SELECT * FROM dishes WHERE id = ?').get(id)));
    }),
  );

  api.put(
    '/dishes/:id',
    h((req, res) => {
      const id = Id.parse(req.params.id);
      const d = DishIn.parse(req.body);
      tx(db, () => {
        const r = db
          .prepare('UPDATE dishes SET name=?, emoji=?, mode=?, notes=? WHERE id=?')
          .run(d.name, d.emoji, d.mode, d.notes || null, id);
        if (!r.changes) throw new HttpError(404, 'Dish not found');
        saveDishItems(id, d.items);
      });
      res.json(dishWithItems(db.prepare('SELECT * FROM dishes WHERE id = ?').get(id)));
    }),
  );

  api.delete(
    '/dishes/:id',
    h((req, res) => {
      db.prepare('DELETE FROM dishes WHERE id = ?').run(Id.parse(req.params.id));
      res.json({ ok: true });
    }),
  );

  // ---------- batches (a pot that was actually cooked) ----------

  api.get(
    '/batches',
    h((req, res) => {
      const open = req.query.open === '1';
      const rows = db
        .prepare(
          `SELECT id FROM batches ${open ? 'WHERE closed = 0' : ''} ORDER BY date DESC, id DESC LIMIT 60`,
        )
        .all();
      const list = rows.map((r) => batchInfo(r.id)).map(({ per100Exact, ...b }) => b);
      res.json(open ? list.filter((b) => b.remaining > 0) : list);
    }),
  );

  api.get(
    '/batches/:id',
    h((req, res) => {
      const b = batchInfo(Id.parse(req.params.id));
      if (!b) throw new HttpError(404, 'Not found');
      const { per100Exact, ...rest } = b;
      res.json(rest);
    }),
  );

  api.put(
    '/batches/:id',
    h((req, res) => {
      const id = Id.parse(req.params.id);
      const b = BatchIn.omit({ date: true, dishId: true }).parse(req.body);
      tx(db, () => {
        const r = db
          .prepare('UPDATE batches SET name=?, cooked_weight=? WHERE id=?')
          .run(b.name, b.cookedWeight, id);
        if (!r.changes) throw new HttpError(404, 'Not found');
        db.prepare('DELETE FROM batch_items WHERE batch_id = ?').run(id);
        const ins = db.prepare('INSERT INTO batch_items (batch_id, product_id, grams) VALUES (?,?,?)');
        for (const it of b.items) {
          mustProduct(it.productId);
          ins.run(id, it.productId, it.grams);
        }
        recomputeEntries('batch_id = ?', id);
      });
      const { per100Exact, ...rest } = batchInfo(id);
      res.json(rest);
    }),
  );

  api.post(
    '/batches/:id/close',
    h((req, res) => {
      db.prepare('UPDATE batches SET closed = ? WHERE id = ?').run(
        req.body?.closed === false ? 0 : 1,
        Id.parse(req.params.id),
      );
      res.json({ ok: true });
    }),
  );

  // ---------- meals & entries ----------

  api.post(
    '/meals',
    h((req, res) => {
      const m = MealIn.parse(req.body);
      const people = new Set(db.prepare('SELECT id FROM people').all().map((p) => p.id));
      for (const p of m.portions) if (!people.has(p.personId)) throw new HttpError(400, 'Unknown person');
      const needsBatch = m.portions.some((p) => p.items.some((i) => i.fromBatch));
      if (needsBatch && !m.batch) throw new HttpError(400, 'fromBatch items need a batch');

      const result = tx(db, () => {
        let dishId = m.batch?.dishId ?? null;
        if (m.saveAsDish) {
          const items =
            m.saveAsDish.mode === 'cooked'
              ? m.batch?.items || []
              : mergeSplitItems(m.portions);
          const { lastInsertRowid } = db
            .prepare('INSERT INTO dishes (name, mode) VALUES (?, ?)')
            .run(m.saveAsDish.name, m.saveAsDish.mode);
          saveDishItems(lastInsertRowid, items);
          dishId = Number(lastInsertRowid);
        }
        const batchId = m.batch ? insertBatch({ ...m.batch, dishId }, m.date) : null;
        const { lastInsertRowid: mealId } = db
          .prepare('INSERT INTO meals (date, slot, title, batch_id) VALUES (?,?,?,?)')
          .run(m.date, m.slot, m.title || m.batch?.name || null, batchId);
        const ins = db.prepare(
          `INSERT INTO entries (meal_id, person_id, date, slot, label, product_id, batch_id, grams, kcal, protein, fat, carbs, fiber)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        );
        let count = 0;
        for (const portion of m.portions) {
          for (const item of portion.items) {
            if (!item.grams) continue;
            const v = entryValues(item, batchId);
            ins.run(mealId, portion.personId, m.date, m.slot, v.label, v.product_id, v.batch_id, item.grams,
              v.kcal, v.protein, v.fat, v.carbs, v.fiber);
            count++;
          }
        }
        if (!count) throw new HttpError(400, 'Nothing to log: every amount is 0 g');
        return { mealId: Number(mealId), batchId, dishId, entries: count };
      });
      res.status(201).json(result);
    }),
  );

  function mergeSplitItems(portions) {
    // Template default = the larger of the two portions, so either person can start from it.
    const map = new Map();
    for (const p of portions)
      for (const i of p.items)
        if (i.productId) map.set(i.productId, Math.max(map.get(i.productId) || 0, i.grams));
    return [...map].map(([productId, grams]) => ({ productId, grams }));
  }

  api.put(
    '/entries/:id',
    h((req, res) => {
      const id = Id.parse(req.params.id);
      const body = z.object({ grams: Grams, slot: z.enum(SLOTS).optional() }).parse(req.body);
      const e = db.prepare('SELECT * FROM entries WHERE id = ?').get(id);
      if (!e) throw new HttpError(404, 'Not found');
      const v = entryValues({ productId: e.product_id, batchId: e.batch_id, grams: body.grams });
      db.prepare(
        'UPDATE entries SET grams=?, slot=?, kcal=?, protein=?, fat=?, carbs=?, fiber=? WHERE id=?',
      ).run(body.grams, body.slot || e.slot, v.kcal, v.protein, v.fat, v.carbs, v.fiber, id);
      res.json(db.prepare('SELECT * FROM entries WHERE id = ?').get(id));
    }),
  );

  api.delete(
    '/entries/:id',
    h((req, res) => {
      const id = Id.parse(req.params.id);
      tx(db, () => {
        const e = db.prepare('SELECT meal_id FROM entries WHERE id = ?').get(id);
        db.prepare('DELETE FROM entries WHERE id = ?').run(id);
        if (e?.meal_id) {
          const { n } = db.prepare('SELECT COUNT(*) AS n FROM entries WHERE meal_id = ?').get(e.meal_id);
          if (!n) db.prepare('DELETE FROM meals WHERE id = ?').run(e.meal_id);
        }
      });
      res.json({ ok: true });
    }),
  );

  api.get(
    '/day',
    h((req, res) => {
      const date = Date_.parse(req.query.date);
      const entries = db
        .prepare(
          `SELECT e.*, m.title AS meal_title FROM entries e LEFT JOIN meals m ON m.id = e.meal_id
           WHERE e.date = ? ORDER BY e.created_at, e.id`,
        )
        .all(date);
      const people = db.prepare('SELECT id FROM people').all();
      const totals = {};
      for (const p of people) totals[p.id] = zero();
      for (const e of entries) totals[e.person_id] = add(totals[e.person_id] || zero(), e);
      for (const k of Object.keys(totals)) totals[k] = rounded(totals[k]);
      res.json({
        date,
        totals,
        entries: entries.map((e) => ({ ...e, ...rounded(e) })),
      });
    }),
  );

  api.get(
    '/stats',
    h((req, res) => {
      const days = z.coerce.number().int().min(1).max(366).default(30).parse(req.query.days);
      const to = Date_.default(new Date().toISOString().slice(0, 10)).parse(req.query.to);
      const from = shiftDate(to, -(days - 1));
      const rows = db
        .prepare(
          `SELECT person_id, date, SUM(kcal) AS kcal, SUM(protein) AS protein, SUM(fat) AS fat,
                  SUM(carbs) AS carbs, SUM(fiber) AS fiber
           FROM entries WHERE date BETWEEN ? AND ? GROUP BY person_id, date ORDER BY date`,
        )
        .all(from, to);
      res.json({ from, to, days: rows.map((r) => ({ ...r, ...rounded(r) })) });
    }),
  );

  api.get('/export', (_req, res) => {
    const dump = {};
    for (const t of ['people', 'products', 'dishes', 'dish_items', 'batches', 'batch_items', 'meals', 'entries'])
      dump[t] = db.prepare(`SELECT * FROM ${t}`).all();
    res.setHeader('Content-Disposition', `attachment; filename="talerz-export-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json({ exportedAt: new Date().toISOString(), version: 1, ...dump });
  });

  app.use('/api', api);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // ---------- static frontend ----------
  if (staticDir && fs.existsSync(staticDir)) {
    app.use(
      express.static(staticDir, {
        index: false,
        setHeaders(res, file) {
          if (file.includes(`${path.sep}assets${path.sep}`))
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          else res.setHeader('Cache-Control', 'no-cache');
        },
      }),
    );
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  // ---------- errors ----------
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof z.ZodError) {
      const first = err.issues[0];
      return res.status(400).json({ error: `${first.path.join('.') || 'input'}: ${first.message}` });
    }
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 && !err.expose ? err.message || 'Server error' : err.message });
  });

  return app;
}

export function shiftDate(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
