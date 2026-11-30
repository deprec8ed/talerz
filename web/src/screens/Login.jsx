import { useState } from 'react';
import { Lock } from 'lucide-react';
import { api } from '../api.js';

export function Login({ onDone }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await api.post('/login', { pin });
      onDone();
    } catch (e2) {
      setErr(e2.message);
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center-screen">
      <form className="login card" onSubmit={submit}>
        <div className="brand-mark big">🍽️</div>
        <h1>Talerz</h1>
        <p className="muted">Enter the family PIN</p>
        <div className="pin-field">
          <Lock size={18} />
          <input
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="••••"
          />
        </div>
        {err && <p className="error">{err}</p>}
        <button className="btn btn-primary block" disabled={busy || !pin}>
          Unlock
        </button>
      </form>
    </div>
  );
}
