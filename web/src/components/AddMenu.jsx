import { CookingPot, Users, Zap, ScanBarcode, ChevronRight } from 'lucide-react';
import { Sheet } from './Sheet.jsx';
import { useData } from '../store.jsx';
import { fmt } from '../util.js';

const OPTIONS = [
  {
    mode: 'cooked',
    icon: CookingPot,
    title: 'Cooked a dish',
    desc: 'Everything into one pot. Weigh the dish, then each plate.',
  },
  {
    mode: 'split',
    icon: Users,
    title: 'Shared meal',
    desc: 'Same ingredients, weighed separately for each of you.',
  },
  {
    mode: 'quick',
    icon: Zap,
    title: 'Quick add',
    desc: 'A single food, like a snack or a coffee.',
  },
  {
    mode: 'quick',
    key: 'scan',
    opts: { scan: true },
    icon: ScanBarcode,
    title: 'Scan a barcode',
    desc: 'Point the camera at a package. Known foods log in one step.',
  },
];

export function AddMenu({ onChoose, onClose }) {
  const { dishes, openBatches } = useData();
  return (
    <Sheet title="Log food" onClose={onClose}>
      <div className="add-options">
        {OPTIONS.map((o) => (
          <button key={o.key || o.mode} className={`add-opt add-${o.key || o.mode}`} onClick={() => onChoose(o.mode, o.opts)}>
            <span className="add-icon">
              <o.icon size={22} />
            </span>
            <span className="add-text">
              <b>{o.title}</b>
              <small>{o.desc}</small>
            </span>
            <ChevronRight size={18} className="muted" />
          </button>
        ))}
      </div>

      {openBatches.length > 0 && (
        <>
          <div className="section-label">Still in the pot</div>
          <div className="chip-wrap">
            {openBatches.map((b) => (
              <button key={b.id} className="chip chip-lg" onClick={() => onChoose('leftover', { batch: b })}>
                🍲 {b.name} <span className="muted">· {fmt(b.remaining)} g</span>
              </button>
            ))}
          </div>
        </>
      )}

      {dishes.length > 0 && (
        <>
          <div className="section-label">Our usual dishes</div>
          <div className="chip-wrap">
            {dishes.map((d) => (
              <button key={d.id} className="chip chip-lg" onClick={() => onChoose(d.mode, { dish: d })}>
                {d.emoji} {d.name}
              </button>
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}
