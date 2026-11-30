import { useState } from 'react';
import { Download, LogOut } from 'lucide-react';
import { api } from '../api.js';
import { useData } from '../store.jsx';
import { Sheet } from '../components/Sheet.jsx';
import { num } from '../util.js';

const COLORS = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#0891b2', '#dc2626', '#475569'];
const FACES = ['🧔', '👩', '👨', '👱‍♀️', '🧑', '👧', '👦', '🐻', '🦊', '🐱', '🐶', '🌻'];
const GOALS = [
  { key: 'kcal_goal', label: 'Calories', unit: 'kcal' },
  { key: 'protein_goal', label: 'Protein', unit: 'g' },
  { key: 'fat_goal', label: 'Fat', unit: 'g' },
  { key: 'carbs_goal', label: 'Carbs', unit: 'g' },
  { key: 'fiber_goal', label: 'Fiber', unit: 'g' },
];

export function Settings({ onClose }) {
  const { people, session } = useData();
  return (
    <Sheet title="Settings" onClose={onClose} full>
      {people.map((p) => (
        <PersonForm key={p.id} person={p} />
      ))}
      <div className="card settings-links">
        <a className="action-row" href="/api/export" download>
          <Download size={20} />
          <span>
            <b>Export all data</b>
            <small>A JSON backup of foods, dishes and every logged meal</small>
          </span>
        </a>
        {session?.authRequired && (
          <button
            className="action-row"
            onClick={async () => {
              await api.post('/logout');
              location.reload();
            }}
          >
            <LogOut size={20} />
            <span>
              <b>Lock this phone</b>
              <small>Asks for the PIN again</small>
            </span>
          </button>
        )}
      </div>
      <p className="footnote">Talerz v{__APP_VERSION__}</p>
    </Sheet>
  );
}

function PersonForm({ person }) {
  const { reloadPeople, notify } = useData();
  const [f, setF] = useState(() => ({ ...person, ...Object.fromEntries(GOALS.map((g) => [g.key, String(person[g.key])])) }));
  const dirty = JSON.stringify(f) !== JSON.stringify({ ...person, ...Object.fromEntries(GOALS.map((g) => [g.key, String(person[g.key])])) });

  async function save() {
    try {
      await api.put(`/people/${person.id}`, { ...f, ...Object.fromEntries(GOALS.map((g) => [g.key, num(f[g.key])])) });
      await reloadPeople();
      notify('Saved');
    } catch (e) {
      notify(e.message, 'err');
    }
  }

  // Suggest the calorie total implied by the macro goals.
  const implied = num(f.protein_goal) * 4 + num(f.carbs_goal) * 4 + num(f.fat_goal) * 9;

  return (
    <section className="card person-form" style={{ '--pc': f.color }}>
      <div className="pf-head">
        <span className="avatar lg" style={{ background: f.color }}>
          {f.emoji}
        </span>
        <input className="title-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </div>
      <div className="emoji-row">
        {FACES.map((e) => (
          <button key={e} className={`emoji-btn ${f.emoji === e ? 'on' : ''}`} onClick={() => setF({ ...f, emoji: e })}>
            {e}
          </button>
        ))}
      </div>
      <div className="color-row">
        {COLORS.map((c) => (
          <button
            key={c}
            className={`color-dot ${f.color === c ? 'on' : ''}`}
            style={{ background: c }}
            onClick={() => setF({ ...f, color: c })}
            aria-label={c}
          />
        ))}
      </div>
      <div className="section-label">Daily goals</div>
      <div className="nutri-grid">
        {GOALS.map((g) => (
          <label className="field" key={g.key}>
            <span>{g.label}</span>
            <div className="suffix">
              <input inputMode="decimal" value={f[g.key]} onChange={(e) => setF({ ...f, [g.key]: e.target.value })} />
              <em>{g.unit}</em>
            </div>
          </label>
        ))}
      </div>
      {Math.abs(implied - num(f.kcal_goal)) > num(f.kcal_goal) * 0.1 && (
        <p className="hint">Your macro goals add up to about {Math.round(implied)} kcal.</p>
      )}
      {dirty && (
        <button className="btn btn-primary block" onClick={save}>
          Save {f.name}
        </button>
      )}
    </section>
  );
}
