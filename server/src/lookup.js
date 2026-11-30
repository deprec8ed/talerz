import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { round } from './nutrition.js';

const OFF_HOSTS = ['https://pl.openfoodfacts.org', 'https://world.openfoodfacts.org'];
const OFF_FIELDS = 'code,product_name,product_name_pl,brands,nutriments,serving_quantity,serving_size';
const UA = 'Talerz/0.1 (self-hosted family calorie tracker)';

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Map an Open Food Facts product to our per-100 g shape. Returns null if it has no usable data. */
export function normalizeOff(p) {
  if (!p) return null;
  const n = p.nutriments || {};
  let kcal = num(n['energy-kcal_100g']);
  if (kcal == null && num(n.energy_100g) != null) kcal = num(n.energy_100g) / 4.184;
  const name = (p.product_name_pl || p.product_name || '').trim();
  if (!name || kcal == null) return null;
  return {
    name,
    brand: (p.brands || '').split(',')[0].trim() || null,
    barcode: p.code || null,
    kcal: round(kcal, 0),
    protein: round(num(n.proteins_100g) ?? 0),
    fat: round(num(n.fat_100g) ?? 0),
    carbs: round(num(n.carbohydrates_100g) ?? 0),
    fiber: round(num(n.fiber_100g) ?? 0),
    serving_g: num(p.serving_quantity) || null,
    serving_name: p.serving_size || null,
    source: 'openfoodfacts',
  };
}

async function getJson(url, fetchImpl) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetchImpl(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export async function offByBarcode(code, fetchImpl = fetch) {
  const clean = String(code).replace(/\D/g, '');
  if (!clean) return [];
  for (const host of OFF_HOSTS) {
    const data = await getJson(`${host}/api/v2/product/${clean}.json?fields=${OFF_FIELDS}`, fetchImpl);
    const p = normalizeOff(data?.product);
    if (p) return [p];
  }
  return [];
}

export async function offSearch(q, fetchImpl = fetch) {
  const terms = encodeURIComponent(String(q).trim());
  if (!terms) return [];
  for (const host of OFF_HOSTS) {
    const url = `${host}/cgi/search.pl?search_terms=${terms}&search_simple=1&action=process&json=1&page_size=24&fields=${OFF_FIELDS}`;
    const data = await getJson(url, fetchImpl);
    const items = (data?.products || []).map(normalizeOff).filter(Boolean);
    if (items.length) return items;
  }
  return [];
}

// ---- LLM estimate -------------------------------------------------------

const Estimate = z.object({
  name: z.string().describe('Product name, in Polish if the user wrote Polish'),
  kcal: z.number().describe('kcal per 100 g'),
  protein: z.number().describe('grams of protein per 100 g'),
  fat: z.number().describe('grams of fat per 100 g'),
  carbs: z.number().describe('grams of carbohydrates per 100 g'),
  fiber: z.number().describe('grams of dietary fiber per 100 g'),
  serving_g: z.number().nullable().describe('typical weight of one piece/serving in grams, or null'),
  serving_name: z.string().nullable().describe('name of that serving, e.g. "sztuka", "kromka", or null'),
  confidence: z.enum(['low', 'medium', 'high']),
  note: z.string().describe('One short sentence on assumptions, e.g. raw vs cooked'),
});

export function aiAvailable() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export async function aiEstimate(description) {
  if (!aiAvailable()) {
    const err = new Error('AI estimates are off. Set ANTHROPIC_API_KEY on the server to turn them on.');
    err.status = 501;
    throw err;
  }
  const client = new Anthropic();
  const response = await client.messages.parse({
    model: process.env.LLM_MODEL || 'claude-opus-5-5',
    max_tokens: 2000,
    output_config: { effort: 'low', format: zodOutputFormat(Estimate) },
    system:
      'You are a nutrition database for a family in Poland. Given a food or product description ' +
      '(often Polish, sometimes a brand from a Polish supermarket), give typical nutrition values per 100 g ' +
      'as sold or as described. Prefer raw/uncooked values unless the user says cooked. Use values from ' +
      'standard food composition tables (e.g. IŻŻ, USDA) or the brand label when you know it.',
    messages: [{ role: 'user', content: String(description).slice(0, 500) }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    const err = new Error('The AI could not estimate this product. Try a more specific name.');
    err.status = 422;
    throw err;
  }
  const e = response.parsed_output;
  return {
    name: e.name,
    kcal: round(e.kcal, 0),
    protein: round(e.protein),
    fat: round(e.fat),
    carbs: round(e.carbs),
    fiber: round(e.fiber),
    serving_g: e.serving_g,
    serving_name: e.serving_name,
    confidence: e.confidence,
    note: e.note,
    source: 'ai',
  };
}
