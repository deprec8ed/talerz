import { useCallback, useEffect, useState } from 'react';
import { Home, CookingPot, Plus, Apple, ChartColumn } from 'lucide-react';
import { api } from './api.js';
import { DataProvider, useData } from './store.jsx';
import { Login } from './screens/Login.jsx';
import { WhoPicker } from './screens/WhoPicker.jsx';
import { Today } from './screens/Today.jsx';
import { Dishes } from './screens/Dishes.jsx';
import { Foods } from './screens/Foods.jsx';
import { Stats } from './screens/Stats.jsx';
import { Settings } from './screens/Settings.jsx';
import { AddMenu } from './components/AddMenu.jsx';
import { MealComposer } from './components/MealComposer.jsx';
import { todayISO, slotForNow, haptic } from './util.js';

export default function App() {
  const [session, setSession] = useState(null);
  const check = useCallback(() => api.get('/session').then(setSession).catch(() => setSession({ error: true })), []);
  useEffect(() => {
    check();
    const out = () => setSession((s) => ({ ...s, authed: false }));
    window.addEventListener('talerz:logout', out);
    return () => window.removeEventListener('talerz:logout', out);
  }, [check]);

  if (!session) return <div className="center-screen"><span className="spinner" /></div>;
  if (session.error)
    return (
      <div className="center-screen">
        <p>Can’t reach the server.</p>
        <button className="btn btn-primary" onClick={check}>Try again</button>
      </div>
    );
  if (!session.authed) return <Login onDone={check} />;
  return (
    <DataProvider session={session}>
      <Shell />
    </DataProvider>
  );
}

const TABS = [
  { key: 'today', label: 'Today', icon: Home },
  { key: 'dishes', label: 'Dishes', icon: CookingPot },
  { key: 'add' },
  { key: 'foods', label: 'Foods', icon: Apple },
  { key: 'stats', label: 'Progress', icon: ChartColumn },
];

function Shell() {
  const { people, toast } = useData();
  const [personId, setPersonId] = useState(() => Number(localStorage.getItem('talerz.person')) || null);
  const [picking, setPicking] = useState(false);
  const [tab, setTab] = useState('today');
  const [date, setDate] = useState(todayISO());
  const [menu, setMenu] = useState(null); // { slot }
  const [composer, setComposer] = useState(null); // { mode, slot, dish, batch }
  const [settings, setSettings] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Roll over to the new day if the app stays open past midnight.
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && setRefreshKey((k) => k + 1);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const person = people.find((p) => p.id === personId);
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', person?.color || '#2563eb');
  }, [person]);

  if (!people.length) return <div className="center-screen"><span className="spinner" /></div>;
  if (!person || picking)
    return (
      <WhoPicker
        onPick={(id) => {
          localStorage.setItem('talerz.person', String(id));
          setPersonId(id);
          setPicking(false);
          haptic();
        }}
      />
    );

  const openAdd = (mode, opts = {}) => {
    const slot = opts.slot || menu?.slot || slotForNow();
    if (!mode) return setMenu({ slot });
    setMenu(null);
    setComposer({ mode, slot, ...opts });
  };

  const switchTo = (id) => {
    if (id) {
      localStorage.setItem('talerz.person', String(id));
      setPersonId(id);
      haptic();
    } else setPicking(true);
  };

  return (
    <div className="app">
      <main>
        {tab === 'today' && (
          <Today
            person={person}
            date={date}
            setDate={setDate}
            onAdd={openAdd}
            onSwitch={switchTo}
            onSettings={() => setSettings(true)}
            refreshKey={refreshKey}
          />
        )}
        {tab === 'dishes' && <Dishes onCook={openAdd} refreshKey={refreshKey} />}
        {tab === 'foods' && <Foods />}
        {tab === 'stats' && <Stats person={person} refreshKey={refreshKey} />}
      </main>

      <nav className="tabbar">
        {TABS.map((t) =>
          t.key === 'add' ? (
            <button key="add" className="fab" onClick={() => openAdd(null)} aria-label="Log food">
              <Plus size={28} strokeWidth={2.5} />
            </button>
          ) : (
            <button key={t.key} className={`tab ${tab === t.key ? 'on' : ''}`} onClick={() => setTab(t.key)}>
              <t.icon size={22} />
              <span>{t.label}</span>
            </button>
          ),
        )}
      </nav>

      {menu && <AddMenu onChoose={openAdd} onClose={() => setMenu(null)} />}
      {composer && (
        <MealComposer
          key={`${composer.mode}-${composer.dish?.id}-${composer.batch?.id}`}
          {...composer}
          date={date}
          personId={person.id}
          onClose={() => setComposer(null)}
          onSaved={() => {
            setComposer(null);
            setTab('today');
            setRefreshKey((k) => k + 1);
          }}
        />
      )}
      {settings && <Settings onClose={() => setSettings(false)} />}
      {toast && (
        <div key={toast.id} className={`toast ${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}
