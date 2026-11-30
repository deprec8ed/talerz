import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useData } from '../store.jsx';
import { MACROS, fmt, shiftISO, todayISO } from '../util.js';

const RANGES = [7, 14, 30];

export function Stats({ person, refreshKey }) {
  const { people, notify } = useData();
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [who, setWho] = useState(person.id);
  const [showTable, setShowTable] = useState(false);
  const p = people.find((x) => x.id === who) || person;
  const to = todayISO();

  useEffect(() => {
    api.get(`/stats?days=${days}&to=${to}`).then(setData).catch((e) => notify(e.message, 'err'));
  }, [days, to, refreshKey, notify]);

  const series = useMemo(() => {
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = shiftISO(to, -i);
      const row = data?.days.find((d) => d.date === date && d.person_id === p.id);
      out.push({ date, kcal: row?.kcal || 0, protein: row?.protein || 0, fat: row?.fat || 0, carbs: row?.carbs || 0, fiber: row?.fiber || 0 });
    }
    return out;
  }, [data, days, p.id, to]);

  const logged = series.filter((d) => d.kcal > 0);
  const avg = (k) => (logged.length ? logged.reduce((s, d) => s + d[k], 0) / logged.length : 0);
  const onTarget = logged.filter((d) => Math.abs(d.kcal - p.kcal_goal) <= p.kcal_goal * 0.1).length;

  return (
    <div className="screen">
      <header className="page-head">
        <h1>Progress</h1>
      </header>

      <div className="filters">
        <div className="seg">
          {people.map((x) => (
            <button key={x.id} className={who === x.id ? 'on' : ''} onClick={() => setWho(x.id)}>
              {x.emoji} {x.name}
            </button>
          ))}
        </div>
        <div className="seg">
          {RANGES.map((r) => (
            <button key={r} className={days === r ? 'on' : ''} onClick={() => setDays(r)}>
              {r}d
            </button>
          ))}
        </div>
      </div>

      <div className="tiles">
        <div className="tile">
          <span className="tile-label">Avg calories</span>
          <b className="tile-num">{fmt(avg('kcal'))}</b>
          <span className="muted small">goal {fmt(p.kcal_goal)} kcal</span>
        </div>
        <div className="tile">
          <span className="tile-label">Days logged</span>
          <b className="tile-num">
            {logged.length}
            <small>/{days}</small>
          </b>
          <span className="muted small">{onTarget} within ±10% of goal</span>
        </div>
      </div>

      <section className="card chart-card">
        <div className="chart-head">
          <h3>Daily calories</h3>
          <button className="link-btn" onClick={() => setShowTable(!showTable)}>
            {showTable ? 'Chart' : 'Table'}
          </button>
        </div>
        {showTable ? <DayTable series={series} /> : <KcalBars series={series} goal={p.kcal_goal} color={p.color} />}
      </section>

      <section className="card">
        <h3 className="card-title">Average per logged day</h3>
        <div className="macro-tiles">
          {MACROS.map((m) => {
            const goal = p[`${m.key}_goal`];
            const v = avg(m.key);
            return (
              <div className="macro-tile" key={m.key}>
                <span className="mt-label">
                  <i style={{ background: m.color }} />
                  {m.label}
                </span>
                <b>{fmt(v)} g</b>
                <div className="bar">
                  <span style={{ width: `${goal ? Math.min(100, (v / goal) * 100) : 0}%`, background: m.color }} />
                </div>
                <span className="muted small">goal {fmt(goal)} g</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** Single-series bar chart: one bar per day, dashed goal line, tap a bar for its numbers. */
function KcalBars({ series, goal, color }) {
  const [active, setActive] = useState(null);
  const W = 340;
  const H = 180;
  const pad = { t: 12, r: 8, b: 22, l: 34 };
  const max = Math.max(goal * 1.15, ...series.map((d) => d.kcal), 1);
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const slot = iw / series.length;
  const bw = Math.max(3, Math.min(28, slot - 2));
  const y = (v) => pad.t + ih - (v / max) * ih;
  const step = max > 2400 ? 1000 : 500;
  const ticks = [];
  for (let t = 0; t <= max; t += step) ticks.push(t);
  const labelEvery = series.length > 14 ? 7 : series.length > 7 ? 2 : 1;
  const a = active != null ? series[active] : null;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Daily calories">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="grid" />
            <text x={pad.l - 6} y={y(t) + 3} className="axis" textAnchor="end">
              {t >= 1000 ? `${(t / 1000).toFixed(1).replace('.0', '')}k` : t}
            </text>
          </g>
        ))}
        {series.map((d, i) => {
          const x = pad.l + i * slot + (slot - bw) / 2;
          const h = Math.max(0, pad.t + ih - y(d.kcal));
          const r = Math.min(4, bw / 2, h);
          return (
            <g key={d.date} onClick={() => setActive(active === i ? null : i)} className="bar-hit">
              <rect x={pad.l + i * slot} y={pad.t} width={slot} height={ih} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${pad.t + ih} v${-(h - r)} q0,${-r} ${r},${-r} h${bw - 2 * r} q${r},0 ${r},${r} v${h - r} z`}
                  fill={d.kcal > goal * 1.1 ? 'var(--over)' : color}
                  opacity={active == null || active === i ? 1 : 0.45}
                />
              )}
              {i % labelEvery === 0 && (
                <text x={x + bw / 2} y={H - 6} className="axis" textAnchor="middle">
                  {new Date(`${d.date}T12:00:00`).toLocaleDateString('en-GB', series.length > 7 ? { day: 'numeric' } : { weekday: 'narrow' })}
                </text>
              )}
            </g>
          );
        })}
        <line x1={pad.l} x2={W - pad.r} y1={y(goal)} y2={y(goal)} className="goal-line" />
        <text x={W - pad.r} y={y(goal) - 4} className="axis goal-text" textAnchor="end">
          goal
        </text>
      </svg>
      <div className="chart-tip">
        {a ? (
          <>
            <b>{new Date(`${a.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</b>
            <span>{fmt(a.kcal)} kcal</span>
            <span className="muted">
              P {fmt(a.protein)} · F {fmt(a.fat)} · C {fmt(a.carbs)} · Fb {fmt(a.fiber)} g
            </span>
          </>
        ) : (
          <span className="muted">Tap a day for details</span>
        )}
      </div>
    </div>
  );
}

function DayTable({ series }) {
  return (
    <table className="day-table">
      <thead>
        <tr>
          <th>Day</th>
          <th>kcal</th>
          <th>P</th>
          <th>F</th>
          <th>C</th>
          <th>Fb</th>
        </tr>
      </thead>
      <tbody>
        {[...series].reverse().map((d) => (
          <tr key={d.date}>
            <td>{new Date(`${d.date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td>
            <td>{fmt(d.kcal)}</td>
            <td>{fmt(d.protein)}</td>
            <td>{fmt(d.fat)}</td>
            <td>{fmt(d.carbs)}</td>
            <td>{fmt(d.fiber)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
