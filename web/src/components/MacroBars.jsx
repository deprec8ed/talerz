import { MACROS, fmt } from '../util.js';

export function MacroBars({ totals, person, compact = false }) {
  return (
    <div className={`macros ${compact ? 'macros-compact' : ''}`}>
      {MACROS.map((m) => {
        const goal = person?.[`${m.key}_goal`] || 0;
        const v = totals?.[m.key] || 0;
        const pct = goal ? Math.min(100, (v / goal) * 100) : 0;
        return (
          <div className="macro" key={m.key}>
            <div className="macro-top">
              <span className="macro-label">{m.label}</span>
              <span className="macro-val">
                <b>{fmt(v)}</b>
                {goal ? <span className="muted">/{fmt(goal)} g</span> : ' g'}
              </span>
            </div>
            <div className="bar">
              <span style={{ width: `${pct}%`, background: m.color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** One-line macro summary, e.g. for list rows. */
export function MacroLine({ v, showKcal = false }) {
  return (
    <span className="macro-line">
      {showKcal && <span className="ml-kcal">{fmt(v.kcal)} kcal</span>}
      {MACROS.map((m) => (
        <span key={m.key} className="ml-item">
          <i style={{ background: m.color }} />
          {m.short} {fmt(v[m.key], 1)}
        </span>
      ))}
    </span>
  );
}
