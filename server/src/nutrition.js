export const NUTRIENTS = ['kcal', 'protein', 'fat', 'carbs', 'fiber'];

export const zero = () => ({ kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0 });

/** Nutrients for `grams` of something described per 100 g. */
export function scale(per100, grams) {
  const out = zero();
  for (const k of NUTRIENTS) out[k] = ((per100[k] || 0) * grams) / 100;
  return out;
}

export function add(a, b) {
  const out = zero();
  for (const k of NUTRIENTS) out[k] = (a[k] || 0) + (b[k] || 0);
  return out;
}

export function round(n, digits = 1) {
  const f = 10 ** digits;
  return Math.round((n + Number.EPSILON) * f) / f;
}

export function rounded(obj) {
  const out = {};
  for (const k of NUTRIENTS) out[k] = round(obj[k] || 0, k === 'kcal' ? 0 : 1);
  return out;
}

/** Strip Polish diacritics and case so "zolty" finds "Żółty". */
export function fold(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}
