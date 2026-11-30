import { num } from '../util.js';

/**
 * Number field for grams. Accepts "12,5". Shows quick piece buttons when the
 * product has a serving size (e.g. 1 egg = 55 g).
 */
export function GramInput({ value, onChange, serving, autoFocus, placeholder = '0', color, label, small }) {
  return (
    <div className={`gram ${small ? 'gram-small' : ''}`} style={color ? { '--ring': color } : undefined}>
      {label && <span className="gram-label">{label}</span>}
      <div className="gram-field">
        <input
          inputMode="decimal"
          enterKeyHint="done"
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={value ?? ''}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
        />
        <span className="gram-unit">g</span>
      </div>
      {serving?.serving_g ? (
        <div className="gram-chips">
          {[1, 2].map((n) => (
            <button
              type="button"
              key={n}
              className="chip chip-xs"
              onClick={() => onChange(String(Math.round(num(serving.serving_g) * n)))}
            >
              {n}× {serving.serving_name || 'szt.'}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
