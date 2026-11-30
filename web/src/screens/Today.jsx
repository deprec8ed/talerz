import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, CookingPot, Trash2, Settings } from 'lucide-react';
import { api } from '../api.js';
import { useData } from '../store.jsx';
import { Ring } from '../components/Ring.jsx';
import { MacroBars, MacroLine } from '../components/MacroBars.jsx';
import { Sheet } from '../components/Sheet.jsx';
import { GramInput } from '../components/GramInput.jsx';
import { SLOTS, fmt, num, prettyDate, shiftISO, todayISO, sum } from '../util.js';

export function Today({ person, date, setDate, onAdd, onSwitch, onSettings, refreshKey }) {
  const { people, openBatches, notify } = useData();
  const [day, setDay] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => api.get(`/day?date=${date}`).then(setDay).catch((e) => notify(e.message, 'err')), [date, notify]);
  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const totals = day?.totals?.[person.id] || { kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0 };
  const mine = (day?.entries || []).filter((e) => e.person_id === person.id);
  const left = person.kcal_goal - totals.kcal;
  const others = people.filter((p) => p.id !== person.id);

  return (
    <div className="screen today">
      <header className="topbar">
        <button className="avatar-btn" onClick={onSwitch} aria-label="Switch person">
          <span className="avatar" style={{ background: person.color }}>
            {person.emoji}
          </span>
          <span className="who-name">{person.name}</span>
        </button>
        <div className="date-nav">
          <button className="icon-btn" onClick={() => setDate(shiftISO(date, -1))} aria-label="Previous day">
            <ChevronLeft size={20} />
          </button>
          <button className="date-label" onClick={() => setDate(todayISO())}>
            {prettyDate(date)}
          </button>
          <button className="icon-btn" onClick={() => setDate(shiftISO(date, 1))} aria-label="Next day">
            <ChevronRight size={20} />
          </button>
        </div>
        <button className="icon-btn" onClick={onSettings} aria-label="Settings">
          <Settings size={20} />
        </button>
      </header>

      <section className="card hero">
        <Ring value={totals.kcal} goal={person.kcal_goal} color={person.color}>
          <div className="ring-num">{fmt(totals.kcal)}</div>
          <div className="ring-sub">of {fmt(person.kcal_goal)} kcal</div>
        </Ring>
        <div className="hero-side">
          <div className={`left-pill ${left < 0 ? 'over' : ''}`}>
            {left >= 0 ? (
              <>
                <b>{fmt(left)}</b> kcal left
              </>
            ) : (
              <>
                <b>{fmt(-left)}</b> kcal over
              </>
            )}
          </div>
          <MacroBars totals={totals} person={person} compact />
        </div>
      </section>

      {others.map((o) => {
        const t = day?.totals?.[o.id] || { kcal: 0 };
        return (
          <button key={o.id} className="card partner" onClick={() => onSwitch(o.id)} style={{ '--pc': o.color }}>
            <span className="avatar sm" style={{ background: o.color }}>
              {o.emoji}
            </span>
            <span className="partner-name">{o.name}</span>
            <span className="partner-bar">
              <span style={{ width: `${Math.min(100, (t.kcal / (o.kcal_goal || 1)) * 100)}%`, background: o.color }} />
            </span>
            <span className="partner-kcal">
              <b>{fmt(t.kcal)}</b>/{fmt(o.kcal_goal)}
            </span>
          </button>
        );
      })}

      {openBatches.length > 0 && (
        <section className="leftovers">
          <h3 className="section-title">
            <CookingPot size={16} /> In the pot
          </h3>
          <div className="hscroll">
            {openBatches.map((b) => (
              <button key={b.id} className="pot-chip" onClick={() => onAdd('leftover', { batch: b })}>
                <b>{b.name}</b>
                <span>
                  {fmt(b.remaining)} g left · {fmt(b.per100.kcal)} kcal/100 g
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {SLOTS.map((s) => {
        const list = mine.filter((e) => e.slot === s.key);
        const t = sum(list);
        const groups = groupByMeal(list);
        return (
          <section className="card slot" key={s.key}>
            <header className="slot-head">
              <span className="slot-emoji">{s.emoji}</span>
              <h3>{s.label}</h3>
              {list.length > 0 && <span className="slot-kcal">{fmt(t.kcal)} kcal</span>}
              <button className="icon-btn add-mini" onClick={() => onAdd(null, { slot: s.key })} aria-label={`Add to ${s.label}`}>
                <Plus size={18} />
              </button>
            </header>
            {groups.map((g) => (
              <div className="meal" key={g.key}>
                {g.title && g.items.length > 1 && (
                  <div className="meal-title">
                    {g.title}
                    <span>{fmt(sum(g.items).kcal)} kcal</span>
                  </div>
                )}
                {g.items.map((e) => (
                  <button className="entry" key={e.id} onClick={() => setEditing(e)}>
                    <span className="entry-name">
                      {e.batch_id && <CookingPot size={13} className="muted" />} {e.label}
                    </span>
                    <span className="entry-g">{fmt(e.grams)} g</span>
                    <span className="entry-kcal">{fmt(e.kcal)}</span>
                  </button>
                ))}
              </div>
            ))}
            {!list.length && <p className="slot-empty">Nothing yet</p>}
          </section>
        );
      })}

      <p className="footnote">
        Fiber today: <b>{fmt(totals.fiber, 1)} g</b> of {fmt(person.fiber_goal)} g
      </p>

      {editing && (
        <EditEntry
          entry={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function groupByMeal(list) {
  const map = new Map();
  for (const e of list) {
    const key = e.meal_id ?? `e${e.id}`;
    if (!map.has(key)) map.set(key, { key, title: e.meal_title, items: [] });
    map.get(key).items.push(e);
  }
  return [...map.values()];
}

function EditEntry({ entry, onClose, onDone }) {
  const { notify, reloadBatches } = useData();
  const [grams, setGrams] = useState(String(entry.grams));
  const [slot, setSlot] = useState(entry.slot);
  const ratio = entry.grams ? num(grams) / entry.grams : 0;
  const preview = {
    kcal: entry.kcal * ratio,
    protein: entry.protein * ratio,
    carbs: entry.carbs * ratio,
    fat: entry.fat * ratio,
    fiber: entry.fiber * ratio,
  };

  async function save() {
    try {
      await api.put(`/entries/${entry.id}`, { grams: num(grams), slot });
      reloadBatches();
      onDone();
    } catch (e) {
      notify(e.message, 'err');
    }
  }
  async function remove() {
    try {
      await api.del(`/entries/${entry.id}`);
      reloadBatches();
      notify('Removed');
      onDone();
    } catch (e) {
      notify(e.message, 'err');
    }
  }

  return (
    <Sheet
      title={entry.label}
      onClose={onClose}
      footer={
        <div className="form-actions">
          <button className="btn btn-ghost danger" onClick={remove}>
            <Trash2 size={16} /> Remove
          </button>
          <button className="btn btn-primary grow" onClick={save}>
            Save
          </button>
        </div>
      }
    >
      <div className="slot-tabs">
        {SLOTS.map((s) => (
          <button key={s.key} className={slot === s.key ? 'on' : ''} onClick={() => setSlot(s.key)}>
            {s.emoji} {s.label}
          </button>
        ))}
      </div>
      <GramInput value={grams} onChange={setGrams} autoFocus />
      <div className="edit-preview">
        <b>{fmt(preview.kcal)} kcal</b>
        <MacroLine v={preview} />
      </div>
    </Sheet>
  );
}
