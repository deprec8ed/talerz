import { useState } from 'react';
import { Sparkles, AlertTriangle } from 'lucide-react';
import { api } from '../api.js';
import { num, fmt } from '../util.js';
import { useData } from '../store.jsx';

const FIELDS = [
  { key: 'kcal', label: 'Calories', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'fiber', label: 'Fiber', unit: 'g' },
];

const toStr = (v) => (v === null || v === undefined ? '' : String(v));

/** Create or edit a product. Values are per 100 g. */
export function ProductForm({ initial = {}, onSaved, onCancel, onDelete }) {
  const { reloadProducts, notify, session } = useData();
  const [f, setF] = useState(() => ({
    name: initial.name || '',
    brand: initial.brand || '',
    barcode: initial.barcode || '',
    serving_g: toStr(initial.serving_g),
    serving_name: initial.serving_name || '',
    ...Object.fromEntries(FIELDS.map((x) => [x.key, toStr(initial[x.key])])),
  }));
  const [busy, setBusy] = useState(false);
  const [aiNote, setAiNote] = useState(initial.note || '');
  const [source, setSource] = useState(initial.source || 'manual');
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  // Atwater check: do the macros roughly add up to the calories?
  const fromMacros = num(f.protein) * 4 + num(f.carbs) * 4 + num(f.fat) * 9 + num(f.fiber) * 2;
  const mismatch = num(f.kcal) > 20 && Math.abs(fromMacros - num(f.kcal)) / num(f.kcal) > 0.2;

  async function estimate() {
    if (!f.name.trim()) return notify('Type a product name first', 'err');
    setBusy(true);
    try {
      const e = await api.post('/lookup/ai', { q: [f.name, f.brand].filter(Boolean).join(' ') });
      setF((s) => ({
        ...s,
        ...Object.fromEntries(FIELDS.map((x) => [x.key, toStr(e[x.key])])),
        serving_g: s.serving_g || toStr(e.serving_g),
        serving_name: s.serving_name || e.serving_name || '',
      }));
      setSource('ai');
      setAiNote(`AI estimate (${e.confidence} confidence). ${e.note}`);
    } catch (err) {
      notify(err.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const body = {
      ...f,
      ...Object.fromEntries(FIELDS.map((x) => [x.key, num(f[x.key])])),
      serving_g: num(f.serving_g) || null,
      barcode: f.barcode.trim() || null,
      source,
      favorite: initial.favorite,
    };
    try {
      const saved = initial.id ? await api.put(`/products/${initial.id}`, body) : await api.post('/products', body);
      await reloadProducts();
      notify(saved.existed ? 'Already in your foods' : initial.id ? 'Saved' : 'Added to your foods');
      onSaved?.(saved);
    } catch (err) {
      notify(err.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={save}>
      <label className="field">
        <span>Name</span>
        <input value={f.name} onChange={set('name')} placeholder="np. Twaróg półtłusty" required autoFocus={!initial.id} />
      </label>
      <div className="row2">
        <label className="field">
          <span>Brand</span>
          <input value={f.brand} onChange={set('brand')} placeholder="optional" />
        </label>
        <label className="field">
          <span>Barcode</span>
          <input value={f.barcode} onChange={set('barcode')} inputMode="numeric" placeholder="optional" />
        </label>
      </div>

      <div className="section-label">
        Per 100 g
        {session?.ai && (
          <button type="button" className="link-btn" onClick={estimate} disabled={busy}>
            <Sparkles size={14} /> {busy ? 'Estimating…' : 'Estimate with AI'}
          </button>
        )}
      </div>
      {aiNote && <p className="hint hint-ai">{aiNote} Check it against the label if you have one.</p>}
      <div className="nutri-grid">
        {FIELDS.map((x) => (
          <label className={`field nutri nutri-${x.key}`} key={x.key}>
            <span>{x.label}</span>
            <div className="suffix">
              <input inputMode="decimal" value={f[x.key]} onChange={set(x.key)} placeholder="0" required={x.key === 'kcal'} />
              <em>{x.unit}</em>
            </div>
          </label>
        ))}
      </div>
      {mismatch && (
        <p className="hint hint-warn">
          <AlertTriangle size={14} /> Macros add up to about {fmt(fromMacros)} kcal, not {fmt(num(f.kcal))}. Worth a second look.
        </p>
      )}

      <div className="section-label">One piece / serving (optional)</div>
      <div className="row2">
        <label className="field">
          <span>Weighs</span>
          <div className="suffix">
            <input inputMode="decimal" value={f.serving_g} onChange={set('serving_g')} placeholder="np. 55" />
            <em>g</em>
          </div>
        </label>
        <label className="field">
          <span>Called</span>
          <input value={f.serving_name} onChange={set('serving_name')} placeholder="np. jajko, kromka" />
        </label>
      </div>

      <div className="form-actions">
        {onDelete && (
          <button type="button" className="btn btn-ghost danger" onClick={onDelete}>
            Remove
          </button>
        )}
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Back
          </button>
        )}
        <button className="btn btn-primary grow" disabled={busy}>
          {initial.id ? 'Save changes' : 'Save food'}
        </button>
      </div>
    </form>
  );
}
