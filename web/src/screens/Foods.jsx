import { useMemo, useState } from 'react';
import { Plus, Search, Star } from 'lucide-react';
import { api } from '../api.js';
import { useData } from '../store.jsx';
import { Sheet } from '../components/Sheet.jsx';
import { ProductForm } from '../components/ProductForm.jsx';
import { ProductPicker, ProductRow } from '../components/ProductPicker.jsx';
import { fold, fmt } from '../util.js';

const SOURCE = { seed: 'Starter', manual: 'Label', openfoodfacts: 'OFF', ai: 'AI' };

export function Foods() {
  const { products, reloadProducts, notify } = useData();
  const [q, setQ] = useState('');
  const [onlyFav, setOnlyFav] = useState(false);
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);

  const list = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return products.filter(
      (p) =>
        (!onlyFav || p.favorite) &&
        words.every((w) => fold(`${p.name} ${p.brand || ''} ${p.barcode || ''}`).includes(w)),
    );
  }, [q, onlyFav, products]);

  async function toggleFav(p) {
    await api.patch(`/products/${p.id}/favorite`, { favorite: !p.favorite });
    reloadProducts();
  }

  async function remove(p) {
    await api.del(`/products/${p.id}`);
    await reloadProducts();
    notify(`${p.name} removed from your foods`);
    setEditing(null);
  }

  return (
    <div className="screen">
      <header className="page-head">
        <h1>Foods</h1>
        <button className="btn btn-soft" onClick={() => setAdding(true)}>
          <Plus size={16} /> Add
        </button>
      </header>
      <div className="search sticky">
        <Search size={18} />
        <input placeholder={`Search ${products.length} foods`} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={`icon-btn small ${onlyFav ? 'fav-on' : ''}`} onClick={() => setOnlyFav(!onlyFav)} aria-label="Favourites only">
          <Star size={18} />
        </button>
      </div>
      <div className="card list plist">
        {list.map((p) => (
          <div className="food-row" key={p.id}>
            <button className={`star-btn ${p.favorite ? 'on' : ''}`} onClick={() => toggleFav(p)} aria-label="Favourite">
              <Star size={16} />
            </button>
            <ProductRow
              p={{ ...p, favorite: false }}
              onClick={() => setEditing(p)}
              right={
                <>
                  <b>{fmt(p.kcal)}</b>
                  <span className="muted">{SOURCE[p.source] || ''}</span>
                </>
              }
            />
          </div>
        ))}
        {!list.length && <p className="empty">No foods match.</p>}
      </div>

      {editing && (
        <Sheet title="Edit food" onClose={() => setEditing(null)} full>
          <p className="hint">Changing values also corrects everything already logged with this food.</p>
          <ProductForm initial={editing} onSaved={() => setEditing(null)} onDelete={() => remove(editing)} />
        </Sheet>
      )}
      {adding && (
        <ProductPicker
          title="Add a food"
          onClose={() => setAdding(false)}
          onPick={(p) => {
            setAdding(false);
            if (products.some((x) => x.id === p.id) && !p.existed) setEditing(p);
          }}
        />
      )}
    </div>
  );
}
