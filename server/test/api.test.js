import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { normalizeOff } from '../src/lookup.js';
import { fold } from '../src/nutrition.js';

let server, base, db;
const DATE = '2026-11-30';

async function call(method, url, body, headers = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data, res };
}

before(async () => {
  db = openDb(':memory:');
  server = createApp({ db }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

const product = async (name, kcal, protein = 0, fat = 0, carbs = 0, fiber = 0) =>
  (await call('POST', '/products', { name, kcal, protein, fat, carbs, fiber })).data;

test('seeds two people and a starter pantry', async () => {
  const people = (await call('GET', '/people')).data;
  assert.equal(people.length, 2);
  const products = (await call('GET', '/products')).data;
  assert.ok(products.length > 20);
});

test('search ignores Polish diacritics', async () => {
  assert.equal(fold('Żółty Łosoś'), 'zolty losos');
  const r = (await call('GET', '/products?q=losos')).data;
  assert.ok(r.some((p) => p.name.startsWith('Łosoś')));
});

test('split meal: same ingredients, different grams per person', async () => {
  const [me, wife] = (await call('GET', '/people')).data;
  const rice = await product('Test rice', 350, 7, 1, 78, 1);
  const chicken = await product('Test chicken', 110, 23, 1.5, 0, 0);
  const r = await call('POST', '/meals', {
    date: DATE,
    slot: 'lunch',
    title: 'Rice & chicken',
    portions: [
      { personId: me.id, items: [{ productId: rice.id, grams: 100 }, { productId: chicken.id, grams: 200 }] },
      { personId: wife.id, items: [{ productId: rice.id, grams: 60 }, { productId: chicken.id, grams: 120 }] },
    ],
  });
  assert.equal(r.status, 201);
  const day = (await call('GET', `/day?date=${DATE}`)).data;
  assert.equal(day.totals[me.id].kcal, 350 + 220);
  assert.equal(day.totals[wife.id].kcal, 210 + 132);
});

test('cooked dish: per-plate grams from total cooked weight, plus an extra', async () => {
  const [me, wife] = (await call('GET', '/people')).data;
  const pasta = await product('Pot pasta', 350, 12, 1.5, 72, 3);
  const sauce = await product('Pot sauce', 50, 1, 2, 6, 1);
  const cheese = await product('Extra cheese', 400, 25, 33, 0, 0);
  // 500 g pasta (1750 kcal) + 1000 g sauce (500 kcal) = 2250 kcal; cooks down to 2250 g => 1 kcal/g
  const r = await call('POST', '/meals', {
    date: '2026-11-29',
    slot: 'dinner',
    batch: {
      name: 'Pasta bake',
      cookedWeight: 2250,
      items: [{ productId: pasta.id, grams: 500 }, { productId: sauce.id, grams: 1000 }],
    },
    portions: [
      { personId: me.id, items: [{ fromBatch: true, grams: 450 }, { productId: cheese.id, grams: 20 }] },
      { personId: wife.id, items: [{ fromBatch: true, grams: 300 }] },
    ],
    saveAsDish: { name: 'Pasta bake', mode: 'cooked' },
  });
  assert.equal(r.status, 201);
  const day = (await call('GET', '/day?date=2026-11-29')).data;
  assert.equal(day.totals[me.id].kcal, 450 + 80);
  assert.equal(day.totals[wife.id].kcal, 300);

  const batch = (await call('GET', `/batches/${r.data.batchId}`)).data;
  assert.equal(batch.remaining, 1500);
  assert.equal(batch.dish_id, r.data.dishId);

  // leftovers next day from the same pot
  await call('POST', '/meals', {
    date: DATE,
    slot: 'lunch',
    portions: [{ personId: wife.id, items: [{ batchId: r.data.batchId, grams: 250 }] }],
  });
  const open = (await call('GET', '/batches?open=1')).data;
  assert.equal(open.find((b) => b.id === r.data.batchId).remaining, 1250);

  // fixing the pot's recipe updates every plate already logged from it
  await call('PUT', `/batches/${r.data.batchId}`, {
    name: 'Pasta bake',
    cookedWeight: 2250,
    items: [{ productId: pasta.id, grams: 500 }, { productId: sauce.id, grams: 1000 }, { productId: cheese.id, grams: 0 }],
  });
  await call('PUT', `/batches/${r.data.batchId}`, {
    name: 'Pasta bake',
    cookedWeight: 4500,
    items: [{ productId: pasta.id, grams: 500 }, { productId: sauce.id, grams: 1000 }],
  });
  const after = (await call('GET', '/day?date=2026-11-29')).data;
  assert.equal(after.totals[wife.id].kcal, 150);

  const dishes = (await call('GET', '/dishes')).data;
  assert.equal(dishes.find((d) => d.name === 'Pasta bake').items.length, 2);
});

test('editing a product recomputes logged entries', async () => {
  const [me] = (await call('GET', '/people')).data;
  const p = await product('Typo product', 1000, 0, 0, 0, 0);
  await call('POST', '/meals', { date: '2026-11-01', slot: 'snack', portions: [{ personId: me.id, items: [{ productId: p.id, grams: 50 }] }] });
  await call('PUT', `/products/${p.id}`, { name: 'Fixed product', kcal: 100 });
  const day = (await call('GET', '/day?date=2026-11-01')).data;
  assert.equal(day.totals[me.id].kcal, 50);
  assert.equal(day.entries[0].label, 'Fixed product');
});

test('rejects empty meals and bad input', async () => {
  const [me] = (await call('GET', '/people')).data;
  const r = await call('POST', '/meals', { date: DATE, slot: 'lunch', portions: [{ personId: me.id, items: [] }] });
  assert.equal(r.status, 400);
  const r2 = await call('POST', '/products', { name: '', kcal: 10 });
  assert.equal(r2.status, 400);
});

test('stats aggregates per person per day', async () => {
  const s = (await call('GET', `/stats?days=7&to=${DATE}`)).data;
  assert.equal(s.from, '2026-11-24');
  assert.ok(s.days.length >= 3);
});

test('Open Food Facts normalisation', () => {
  const p = normalizeOff({
    code: '5900000000000',
    product_name_pl: 'Serek wiejski',
    brands: 'Piątnica, Other',
    nutriments: { energy_100g: 418.4, proteins_100g: 11, fat_100g: 5, carbohydrates_100g: 2, fiber_100g: 0 },
  });
  assert.equal(p.kcal, 100);
  assert.equal(p.brand, 'Piątnica');
  assert.equal(normalizeOff({ product_name: 'x', nutriments: {} }), null);
});

test('PIN auth blocks the API until login', async () => {
  const db2 = openDb(':memory:');
  const s = createApp({ db: db2, pin: '4321', secret: 's' }).listen(0);
  await new Promise((r) => s.once('listening', r));
  const b = `http://127.0.0.1:${s.address().port}/api`;
  try {
    assert.equal((await fetch(`${b}/people`)).status, 401);
    const bad = await fetch(`${b}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"pin":"0000"}' });
    assert.equal(bad.status, 401);
    const ok = await fetch(`${b}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"pin":"4321"}' });
    const cookie = ok.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(`${b}/people`, { headers: { cookie } })).status, 200);
  } finally {
    s.close();
  }
});
