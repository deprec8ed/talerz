import { useData } from '../store.jsx';

export function WhoPicker({ onPick }) {
  const { people } = useData();
  return (
    <div className="center-screen who">
      <div className="brand-mark big">🍽️</div>
      <h1>Who’s eating?</h1>
      <p className="muted">This phone will remember. Switch any time by tapping your face at the top.</p>
      <div className="who-grid">
        {people.map((p) => (
          <button key={p.id} className="who-card" style={{ '--pc': p.color }} onClick={() => onPick(p.id)}>
            <span className="avatar xl" style={{ background: p.color }}>
              {p.emoji}
            </span>
            <b>{p.name}</b>
          </button>
        ))}
      </div>
    </div>
  );
}
