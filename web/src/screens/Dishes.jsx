import { useEffect, useState } from 'react';
import { CookingPot, Plus, X, Pencil, Check } from 'lucide-react';
import { api } from '../api.js';
import { useData } from '../store.jsx';
import { Sheet } from '../components/Sheet.jsx';
import { GramInput } from '../components/GramInput.jsx';
import { ProductPicker } from '../components/ProductPicker.jsx';
import { fmt, num, scale, sum, prettyDate } from '../util.js';

const EMOJIS = ['🍲', '🍝', '🍛', '🥘', '🍜', '🥗', '🍳', '🥞', '🌯', '🍕', '🥣', '🍗', '🐟', '🥟'];

export function Dishes({ onCook, refreshKey }) {
  const { dishes, reloadDishes, reloadBatches, notify } = useData();
  const [batches, setBatches] = useState([]);
  const [editDish, setEditDish] = useState(null);
  const [editBatch, setEditBatch] = useState(null);

  const loadBatches = () => api.get('/batches').then(setBatches);
  useEffect(() => {
    loadBatches();
  }, [refreshKey]);

  async function closeBatch(b) {
    await api.post(`/batches/${b.id}/close`, { closed: !b.closed });
    notify(b.closed ? 'Back in the pot list' : 'Marked as finished');
    loadBatches();
    reloadBatches();
  }

  return (
    <div className="screen">
      <header className="page-head">
        <h1>Dishes</h1>
        <button className="btn btn-soft" onClick={() => setEditDish({ name: '', emoji: '🍲', mode: 'cooked', items: [] })}>
          <Plus size={16} /> New
        </button>
      </header>

      <h3 className="section-title">Our usual dishes</h3>
      {!dishes.length && (
        <p className="empty card">
          Save a dish while logging a meal (“Save as a dish we make often”), or tap New. Next time it starts with the
          ingredients filled in.
        </p>
      )}
      <div className="dish-grid">
        {dishes.map((d) => {
          const t = sum(d.items.map((i) => scale(i, i.grams)));
          return (
            <div className="card dish" key={d.id}>
              <div className="dish-top">
                <span className="dish-emoji">{d.emoji}</span>
                <button className="icon-btn small" onClick={() => setEditDish(d)} aria-label="Edit">
                  <Pencil size={15} />
                </button>
              </div>
              <b className="dish-name">{d.name}</b>
              <span className="muted small">
                {d.items.length} ingredients · {fmt(t.kcal)} kcal {d.mode === 'cooked' ? 'per pot' : ''}
              </span>
              <span className="muted small">
                {d.timesCooked ? `Cooked ${d.timesCooked}× · last ${prettyDate(d.lastCooked)}` : d.mode === 'cooked' ? 'Whole pot' : 'Shared plates'}
              </span>
              <button className="btn btn-primary sm" onClick={() => onCook(d.mode, { dish: d })}>
                {d.mode === 'cooked' ? 'Cook again' : 'Eat again'}
              </button>
            </div>
          );
        })}
      </div>

      <h3 className="section-title">
        <CookingPot size={16} /> Recent pots
      </h3>
      <div className="card list">
        {!batches.length && <p className="empty">Pots you cook show up here, with what’s left.</p>}
        {batches.map((b) => (
          <div className={`batch-row ${b.closed || !b.remaining ? 'done' : ''}`} key={b.id}>
            <div className="batch-main" onClick={() => setEditBatch(b)}>
              <b>{b.name}</b>
              <span className="muted small">
                {prettyDate(b.date)} · {fmt(b.per100.kcal)} kcal/100 g
              </span>
              <div className="bar thin">
                <span style={{ width: `${Math.min(100, (b.eaten / b.cooked_weight) * 100)}%` }} />
              </div>
            </div>
            <div className="batch-actions">
              {!b.closed && b.remaining > 0 && (
                <button className="btn btn-soft sm" onClick={() => onCook('leftover', { batch: b })}>
                  Plate {fmt(b.remaining)} g
                </button>
              )}
              <button className="icon-btn small" onClick={() => closeBatch(b)} aria-label={b.closed ? 'Reopen' : 'Finished'}>
                {b.closed ? <CookingPot size={16} /> : <Check size={16} />}
              </button>
            </div>
          </div>
        ))}
      </div>

      {editDish && (
        <DishEditor
          dish={editDish}
          onClose={() => setEditDish(null)}
          onSaved={() => {
            setEditDish(null);
            reloadDishes();
          }}
        />
      )}
      {editBatch && (
        <BatchEditor
          batch={editBatch}
          onClose={() => setEditBatch(null)}
          onSaved={() => {
            setEditBatch(null);
            loadBatches();
            reloadBatches();
          }}
        />
      )}
    </div>
  );
}

let seq = 0;

function ItemsEditor({ items, setItems }) {
  const [picking, setPicking] = useState(false);
  return (
    <>
      <div className="ingr-list">
        {items.map((i) => (
          <div className="ingr card flat" key={i.key}>
            <div className="ingr-head">
              <div className="ingr-name">{i.name}</div>
              <button className="icon-btn small" onClick={() => setItems(items.filter((x) => x.key !== i.key))} aria-label="Remove">
                <X size={16} />
              </button>
            </div>
            <div className="ingr-inputs">
              <GramInput value={i.grams} onChange={(v) => setItems(items.map((x) => (x.key === i.key ? { ...x, grams: v } : x)))} />
              <span className="ingr-kcal">{fmt(scale(i, i.grams).kcal)} kcal</span>
            </div>
          </div>
        ))}
        <button className="add-row" onClick={() => setPicking(true)}>
          <Plus size={18} /> Add ingredient
        </button>
      </div>
      {picking && (
        <ProductPicker
          title="Add ingredient"
          onClose={() => setPicking(false)}
          onPick={(p) => {
            setItems([...items, { key: ++seq, productId: p.id, ...p, grams: '' }]);
            setPicking(false);
          }}
        />
      )}
    </>
  );
}

function DishEditor({ dish, onClose, onSaved }) {
  const { notify } = useData();
  const [name, setName] = useState(dish.name);
  const [emoji, setEmoji] = useState(dish.emoji);
  const [mode, setMode] = useState(dish.mode);
  const [items, setItems] = useState(dish.items.map((i) => ({ ...i, key: ++seq, grams: String(i.grams) })));

  async function save() {
    const body = { name, emoji, mode, items: items.map((i) => ({ productId: i.productId, grams: num(i.grams) })) };
    try {
      if (dish.id) await api.put(`/dishes/${dish.id}`, body);
      else await api.post('/dishes', body);
      notify('Dish saved');
      onSaved();
    } catch (e) {
      notify(e.message, 'err');
    }
  }
  async function remove() {
    await api.del(`/dishes/${dish.id}`);
    notify('Dish removed');
    onSaved();
  }

  return (
    <Sheet
      title={dish.id ? 'Edit dish' : 'New dish'}
      onClose={onClose}
      full
      footer={
        <div className="form-actions">
          {dish.id && (
            <button className="btn btn-ghost danger" onClick={remove}>
              Remove
            </button>
          )}
          <button className="btn btn-primary grow" onClick={save} disabled={!name.trim()}>
            Save dish
          </button>
        </div>
      }
    >
      <div className="form">
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="np. Leczo" autoFocus={!dish.id} />
        </label>
        <div className="emoji-row">
          {EMOJIS.map((e) => (
            <button key={e} className={`emoji-btn ${emoji === e ? 'on' : ''}`} onClick={() => setEmoji(e)}>
              {e}
            </button>
          ))}
        </div>
        <div className="seg">
          <button className={mode === 'cooked' ? 'on' : ''} onClick={() => setMode('cooked')}>
            Whole pot
          </button>
          <button className={mode === 'split' ? 'on' : ''} onClick={() => setMode('split')}>
            Shared plates
          </button>
        </div>
        <p className="hint">
          {mode === 'cooked'
            ? 'Usual amounts for the whole pot. You can change them each time you cook.'
            : 'Usual amount per person. Each of you can adjust when logging.'}
        </p>
        <ItemsEditor items={items} setItems={setItems} />
      </div>
    </Sheet>
  );
}

function BatchEditor({ batch, onClose, onSaved }) {
  const { products, notify } = useData();
  const [name, setName] = useState(batch.name);
  const [weight, setWeight] = useState(String(batch.cooked_weight));
  const [items, setItems] = useState(() =>
    batch.items.map((i) => ({ ...(products.find((p) => p.id === i.productId) || {}), ...i, key: ++seq, grams: String(i.grams) })),
  );

  async function save() {
    try {
      await api.put(`/batches/${batch.id}`, {
        name,
        cookedWeight: num(weight),
        items: items.filter((i) => num(i.grams) > 0).map((i) => ({ productId: i.productId, grams: num(i.grams) })),
      });
      notify('Pot updated. Plates already logged were recalculated.');
      onSaved();
    } catch (e) {
      notify(e.message, 'err');
    }
  }

  return (
    <Sheet
      title="Edit pot"
      onClose={onClose}
      full
      footer={
        <button className="btn btn-primary block" onClick={save}>
          Save and recalculate
        </button>
      }
    >
      <div className="form">
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Cooked weight</span>
          <GramInput value={weight} onChange={setWeight} />
        </label>
        <p className="hint">Fix a wrong amount here and every plate eaten from this pot updates.</p>
        <ItemsEditor items={items} setItems={setItems} />
      </div>
    </Sheet>
  );
}
