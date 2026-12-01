import { useEffect, useMemo, useState } from 'react';
import { Search, Globe, Sparkles, PenLine, ScanBarcode, Star, ChevronLeft } from 'lucide-react';
import { BarcodeScanner } from './BarcodeScanner.jsx';
import { Sheet } from './Sheet.jsx';
import { ProductForm } from './ProductForm.jsx';
import { api } from '../api.js';
import { fold, fmt } from '../util.js';
import { useData } from '../store.jsx';
import { MacroLine } from './MacroBars.jsx';

export function ProductRow({ p, onClick, right }) {
  return (
    <button type="button" className="prow" onClick={onClick}>
      <div className="prow-main">
        <div className="prow-name">
          {p.favorite && <Star size={12} className="star-on" />} {p.name}
        </div>
        <div className="prow-sub">
          {p.brand && <span className="muted">{p.brand} · </span>}
          <MacroLine v={p} />
        </div>
      </div>
      <div className="prow-right">
        {right ?? (
          <>
            <b>{fmt(p.kcal)}</b>
            <span className="muted">kcal/100g</span>
          </>
        )}
      </div>
    </button>
  );
}

/**
 * Search the family's food library; fall back to Open Food Facts, an AI estimate,
 * or manual entry. Calls onPick(product) with a saved product.
 */
export function ProductPicker({ onPick, onClose, title = 'Add food', startWithScan = false }) {
  const { products, session, notify } = useData();
  const [q, setQ] = useState('');
  const [view, setView] = useState('list'); // list | off | form
  const [offResults, setOffResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState(null);
  const [scanning, setScanning] = useState(startWithScan);

  const filtered = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    if (!words.length) return products.slice(0, 60);
    return products.filter((p) => {
      const hay = fold(`${p.name} ${p.brand || ''} ${p.barcode || ''}`);
      return words.every((w) => hay.includes(w));
    });
  }, [q, products]);

  const isBarcode = /^\d{8,14}$/.test(q.trim());

  async function searchOff() {
    setLoading(true);
    setView('off');
    try {
      const items = await api.get(isBarcode ? `/lookup/off?barcode=${q.trim()}` : `/lookup/off?q=${encodeURIComponent(q)}`);
      setOffResults(items);
    } catch (err) {
      notify(err.message, 'err');
      setOffResults([]);
    } finally {
      setLoading(false);
    }
  }

  async function handleCode(code) {
    setScanning(false);
    setQ(code);
    // Already in our foods? Then a scan is all it takes.
    const known = products.find((p) => p.barcode === code);
    if (known) {
      notify(`Found: ${known.name}`);
      return onPick(known);
    }
    setView('off');
    setLoading(true);
    setOffResults([]);
    try {
      const items = await api.get(`/lookup/off?barcode=${code}`);
      if (items.length) {
        openForm(items[0]);
      } else {
        notify('Not in Open Food Facts yet. Type it from the label once and it’s saved.', 'err');
        openForm({ barcode: code });
      }
    } catch (err) {
      notify(err.message, 'err');
      openForm({ barcode: code });
    } finally {
      setLoading(false);
    }
  }

  function openForm(initial) {
    setDraft(initial);
    setView('form');
  }

  const back = (
    <button className="link-btn" onClick={() => setView('list')}>
      <ChevronLeft size={16} /> Back to search
    </button>
  );

  return (
    <Sheet title={view === 'form' ? (draft?.source === 'openfoodfacts' ? 'Check and save' : 'New food') : title} onClose={onClose} full>
      {view === 'list' && (
        <>
          <div className="search">
            <Search size={18} />
            <input
              autoFocus
              placeholder="Search your foods or type a barcode"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              enterKeyHint="search"
            />
            <button className="icon-btn scan-btn" onClick={() => setScanning(true)} aria-label="Scan a barcode">
              <ScanBarcode size={20} />
            </button>
          </div>
          <div className="plist">
            {filtered.map((p) => (
              <ProductRow key={p.id} p={p} onClick={() => onPick(p)} />
            ))}
            {!filtered.length && <p className="empty">Nothing in your foods matches “{q}”.</p>}
          </div>
          <div className="find-more">
            <div className="section-label">Can’t find it?</div>
            <button className="action-row" onClick={searchOff} disabled={!q.trim()}>
              {isBarcode ? <ScanBarcode size={20} /> : <Globe size={20} />}
              <span>
                <b>{isBarcode ? 'Look up barcode' : 'Search Open Food Facts'}</b>
                <small>Free product database with many Polish products</small>
              </span>
            </button>
            {session?.ai && (
              <button className="action-row" onClick={() => openForm({ name: q, autoAi: true })} disabled={!q.trim()}>
                <Sparkles size={20} />
                <span>
                  <b>Estimate with AI</b>
                  <small>Good for home foods and things without a label</small>
                </span>
              </button>
            )}
            <button className="action-row" onClick={() => openForm({ name: isBarcode ? '' : q, barcode: isBarcode ? q.trim() : '' })}>
              <PenLine size={20} />
              <span>
                <b>Enter from the label</b>
                <small>Type the values per 100 g yourself</small>
              </span>
            </button>
          </div>
        </>
      )}

      {view === 'off' && (
        <>
          {back}
          {loading && <div className="spinner-row"><span className="spinner" /> Searching Open Food Facts…</div>}
          {!loading && !offResults.length && (
            <p className="empty">No results. Try a shorter name, the brand, or enter it from the label.</p>
          )}
          <div className="plist">
            {offResults.map((p, i) => (
              <ProductRow key={`${p.barcode}-${i}`} p={p} onClick={() => openForm(p)} />
            ))}
          </div>
        </>
      )}

      {view === 'form' && (
        <AutoAiForm
          initial={draft}
          onCancel={() => setView('list')}
          onSaved={(p) => onPick(p)}
        />
      )}
      {scanning && <BarcodeScanner onDetected={handleCode} onClose={() => setScanning(false)} />}
    </Sheet>
  );
}

/** ProductForm that can kick off the AI estimate straight away. */
function AutoAiForm({ initial, ...rest }) {
  const { notify } = useData();
  const [values, setValues] = useState(initial?.autoAi ? null : initial);

  useEffect(() => {
    if (!initial?.autoAi) return;
    let live = true;
    api
      .post('/lookup/ai', { q: initial.name })
      .then((e) => live && setValues({ ...e, name: e.name || initial.name }))
      .catch((err) => {
        if (!live) return;
        notify(err.message, 'err');
        setValues({ name: initial.name });
      });
    return () => {
      live = false;
    };
  }, [initial, notify]);

  if (!values) {
    return (
      <div className="spinner-row">
        <span className="spinner" /> Asking the AI about “{initial.name}”…
      </div>
    );
  }
  return <ProductForm initial={values} {...rest} />;
}
