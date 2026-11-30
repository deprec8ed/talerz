export const MACROS = [
  { key: 'protein', label: 'Protein', short: 'P', color: 'var(--protein)' },
  { key: 'fat', label: 'Fat', short: 'F', color: 'var(--fat)' },
  { key: 'carbs', label: 'Carbs', short: 'C', color: 'var(--carbs)' },
  { key: 'fiber', label: 'Fiber', short: 'Fb', color: 'var(--fiber)' },
];
export const NUTRIENTS = ['kcal', 'protein', 'fat', 'carbs', 'fiber'];

export const SLOTS = [
  { key: 'breakfast', label: 'Breakfast', emoji: '🌅' },
  { key: 'lunch', label: 'Lunch', emoji: '☀️' },
  { key: 'dinner', label: 'Dinner', emoji: '🌙' },
  { key: 'snack', label: 'Snacks', emoji: '🍎' },
];

/** Best guess at which meal the user is logging right now. */
export function slotForNow(d = new Date()) {
  const h = d.getHours();
  if (h < 11) return 'breakfast';
  if (h < 16) return 'lunch';
  if (h < 21) return 'dinner';
  return 'snack';
}

export function todayISO(d = new Date()) {
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}

export function shiftISO(iso, days) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return todayISO(d);
}

export function prettyDate(iso) {
  const today = todayISO();
  if (iso === today) return 'Today';
  if (iso === shiftISO(today, -1)) return 'Yesterday';
  if (iso === shiftISO(today, 1)) return 'Tomorrow';
  return new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Parse "12,5" or "12.5" (Polish keyboards use a comma). */
export function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? '').replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? n : 0;
}

export const fmt = (n, d = 0) =>
  Number(n || 0).toLocaleString('pl-PL', { maximumFractionDigits: d, minimumFractionDigits: 0 });

export const zero = () => ({ kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0 });

export function scale(per100, grams) {
  const o = zero();
  for (const k of NUTRIENTS) o[k] = ((per100?.[k] || 0) * num(grams)) / 100;
  return o;
}

export function sum(list) {
  const o = zero();
  for (const x of list) for (const k of NUTRIENTS) o[k] += x?.[k] || 0;
  return o;
}

export function per100Of(totals, weight) {
  const o = zero();
  const w = num(weight);
  if (!w) return o;
  for (const k of NUTRIENTS) o[k] = (totals[k] * 100) / w;
  return o;
}

export function fold(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

export const haptic = () => navigator.vibrate?.(8);
