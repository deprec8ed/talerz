import { useMemo, useState } from 'react';
import { Plus, X, Scale, BookmarkPlus, CookingPot, Check } from 'lucide-react';
import { Sheet } from './Sheet.jsx';
import { ProductPicker } from './ProductPicker.jsx';
import { GramInput } from './GramInput.jsx';
import { MacroLine } from './MacroBars.jsx';
import { api } from '../api.js';
import { useData } from '../store.jsx';
import { SLOTS, num, fmt, scale, sum, per100Of, haptic } from '../util.js';

let keySeq = 0;
const k = () => ++keySeq;

const TITLES = {
  cooked: 'Cooked dish',
  split: 'Shared meal',
  quick: 'Quick add',
  leftover: 'From the pot',
};

/**
 * One flow for every way of logging food:
 *  - cooked:   whole pot of ingredients + cooked weight, then each person's plate in grams
 *  - split:    same ingredients, each person's grams per ingredient
 *  - quick:    split with just the current person switched on
 *  - leftover: plate from a pot cooked earlier
 * Every mode allows per-person extras (bread, cheese on top…).
 */
export function MealComposer({ mode, date, slot: initialSlot, personId, dish, batch, scan, onClose, onSaved }) {
  const { people: allPeople, notify, reloadBatches, reloadDishes } = useData();
  // Whoever is holding the phone comes first.
  const people = useMemo(
    () => [...allPeople].sort((a, b) => (b.id === personId) - (a.id === personId)),
    [allPeople, personId],
  );
  const isCooked = mode === 'cooked';
  const isSplit = mode === 'split' || mode === 'quick';
  const isLeftover = mode === 'leftover';

  const [slot, setSlot] = useState(initialSlot);
  const [title, setTitle] = useState(dish?.name || batch?.name || '');
  const [ingredients, setIngredients] = useState(() =>
    (dish?.items || []).map((it) => ({
      key: k(),
      product: { id: it.productId, ...it },
      grams: String(it.grams || ''),
      split: Object.fromEntries(people.map((p) => [p.id, it.grams ? String(it.grams) : ''])),
    })),
  );
  const [cookedWeight, setCookedWeight] = useState('');
  const [useTare, setUseTare] = useState(false);
  const [tare, setTare] = useState(() => localStorage.getItem('talerz.potTare') || '');
  const [eaters, setEaters] = useState(() =>
    Object.fromEntries(
      people.map((p) => [p.id, { on: mode === 'quick' || mode === 'leftover' ? p.id === personId : true, plate: '', extras: [] }]),
    ),
  );
  const [saveTemplate, setSaveTemplate] = useState(false);
  const [picker, setPicker] = useState(mode === 'quick' && !dish ? { type: 'ingredient', scan } : null);
  const [busy, setBusy] = useState(false);

  const activePeople = people.filter((p) => eaters[p.id]?.on);

  // ---- maths ----
  const rawTotals = useMemo(
    () => sum(ingredients.map((i) => scale(i.product, i.grams))),
    [ingredients],
  );
  const rawWeight = ingredients.reduce((s, i) => s + num(i.grams), 0);
  const netWeight = Math.max(0, num(cookedWeight) - (useTare ? num(tare) : 0));
  const potPer100 = isLeftover ? batch.per100 : isCooked ? per100Of(rawTotals, netWeight) : null;

  const perPerson = useMemo(() => {
    const out = {};
    for (const p of people) {
      const e = eaters[p.id];
      if (!e?.on) continue;
      const parts = e.extras.map((x) => scale(x.product, x.grams));
      if (potPer100) parts.push(scale(potPer100, e.plate));
      if (isSplit) parts.push(...ingredients.map((i) => scale(i.product, i.split[p.id])));
      out[p.id] = sum(parts);
    }
    return out;
  }, [people, eaters, potPer100, isSplit, ingredients]);

  const plated = activePeople.reduce((s, p) => s + num(eaters[p.id].plate), 0);
  const potLeft = (isLeftover ? batch.remaining : netWeight) - plated;

  // ---- mutations ----
  const updEater = (id, patch) => setEaters((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  const updIngr = (key, patch) => setIngredients((s) => s.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  function onPicked(product) {
    haptic();
    if (picker.type === 'ingredient') {
      const def = product.serving_g ? String(product.serving_g) : '';
      setIngredients((s) => [
        ...s,
        {
          key: k(),
          product,
          grams: '',
          split: Object.fromEntries(people.map((p) => [p.id, eaters[p.id]?.on ? def : ''])),
        },
      ]);
    } else {
      const e = eaters[picker.personId];
      updEater(picker.personId, {
        extras: [...e.extras, { key: k(), product, grams: product.serving_g ? String(product.serving_g) : '' }],
      });
    }
    setPicker(null);
  }

  // ---- save ----
  async function save() {
    const portions = activePeople
      .map((p) => {
        const e = eaters[p.id];
        const items = e.extras
          .filter((x) => num(x.grams) > 0)
          .map((x) => ({ productId: x.product.id, grams: num(x.grams) }));
        if (isCooked && num(e.plate) > 0) items.unshift({ fromBatch: true, grams: num(e.plate) });
        if (isLeftover && num(e.plate) > 0) items.unshift({ batchId: batch.id, grams: num(e.plate) });
        if (isSplit)
          for (const i of ingredients)
            if (num(i.split[p.id]) > 0) items.push({ productId: i.product.id, grams: num(i.split[p.id]) });
        return { personId: p.id, items };
      })
      .filter((p) => p.items.length);

    if (isCooked && !ingredients.some((i) => num(i.grams) > 0)) return notify('Add what went into the pot', 'err');
    if (isCooked && !netWeight) return notify('Weigh the finished dish first', 'err');
    if (!portions.length) return notify('Enter how much someone ate', 'err');

    const name =
      title.trim() ||
      (isLeftover ? batch.name : ingredients.length ? ingredients[0].product.name + (ingredients.length > 1 ? ` +${ingredients.length - 1}` : '') : null);

    const body = { date, slot, title: name, portions };
    if (isCooked) {
      if (useTare) localStorage.setItem('talerz.potTare', String(num(tare)));
      body.batch = {
        name: name || 'Home-cooked dish',
        dishId: dish?.id ?? null,
        cookedWeight: netWeight,
        items: ingredients.filter((i) => num(i.grams) > 0).map((i) => ({ productId: i.product.id, grams: num(i.grams) })),
      };
    }
    if (saveTemplate && !dish && name) body.saveAsDish = { name, mode: isCooked ? 'cooked' : 'split' };

    setBusy(true);
    try {
      await api.post('/meals', body);
      haptic();
      notify(isCooked && potLeft > 30 ? `Logged. ${fmt(potLeft)} g left in the pot for later.` : 'Logged');
      reloadBatches();
      if (body.saveAsDish || dish) reloadDishes();
      onSaved?.();
    } catch (err) {
      notify(err.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  // ---- UI pieces ----
  const whoChips = (
    <div className="who-chips">
      {people.map((p) => (
        <button
          key={p.id}
          type="button"
          className={`who-chip ${eaters[p.id]?.on ? 'on' : ''}`}
          style={{ '--pc': p.color }}
          onClick={() => updEater(p.id, { on: !eaters[p.id].on })}
        >
          <span>{p.emoji}</span> {p.name}
          {eaters[p.id]?.on && <Check size={14} />}
        </button>
      ))}
    </div>
  );

  const footer = (
    <div className="composer-foot">
      <div className="foot-sum">
        {activePeople.map((p) => (
          <span key={p.id} className="foot-person" style={{ '--pc': p.color }}>
            {p.emoji} <b>{fmt(perPerson[p.id]?.kcal)}</b> kcal
          </span>
        ))}
      </div>
      <button className="btn btn-primary" onClick={save} disabled={busy}>
        {busy ? 'Saving…' : 'Log meal'}
      </button>
    </div>
  );

  return (
    <>
      <Sheet title={TITLES[mode]} onClose={onClose} full footer={footer}>
        <div className="composer">
          <div className="slot-tabs">
            {SLOTS.map((s) => (
              <button key={s.key} className={slot === s.key ? 'on' : ''} onClick={() => setSlot(s.key)}>
                {s.emoji} {s.label}
              </button>
            ))}
          </div>

          {!isLeftover && (
            <input
              className="title-input"
              placeholder={isCooked ? 'Name the dish (np. Spaghetti bolognese)' : 'Name this meal (optional)'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}

          {isLeftover && (
            <div className="card pot-card">
              <CookingPot size={22} />
              <div>
                <b>{batch.name}</b>
                <div className="muted small">
                  {fmt(batch.remaining)} g left of {fmt(batch.cooked_weight)} g · {fmt(batch.per100.kcal)} kcal/100 g
                </div>
              </div>
            </div>
          )}

          {(isSplit || isLeftover) && (
            <section>
              <h3 className="step">Who’s eating?</h3>
              {whoChips}
            </section>
          )}

          {/* ---------- ingredients ---------- */}
          {!isLeftover && (
            <section>
              <h3 className="step">
                {isCooked ? <><i>1</i> What went into the pot?</> : 'What’s on the plates?'}
              </h3>
              {isCooked && (
                <p className="hint">Raw weights of everything you used. Oil and butter count too.</p>
              )}
              {isSplit && activePeople.length > 1 && (
                <p className="hint">Weigh each ingredient for each person. Leave 0 if someone skipped it.</p>
              )}
              <div className="ingr-list">
                {ingredients.map((i) => (
                  <div className="ingr card" key={i.key}>
                    <div className="ingr-head">
                      <div>
                        <div className="ingr-name">{i.product.name}</div>
                        <div className="muted small">{fmt(i.product.kcal)} kcal/100 g</div>
                      </div>
                      <button
                        className="icon-btn small"
                        aria-label="Remove"
                        onClick={() => setIngredients((s) => s.filter((x) => x.key !== i.key))}
                      >
                        <X size={16} />
                      </button>
                    </div>
                    {isCooked ? (
                      <div className="ingr-inputs">
                        <GramInput value={i.grams} onChange={(v) => updIngr(i.key, { grams: v })} serving={i.product} autoFocus={!i.grams} />
                        <span className="ingr-kcal">{fmt(scale(i.product, i.grams).kcal)} kcal</span>
                      </div>
                    ) : (
                      <div className="ingr-split">
                        {activePeople.map((p, idx) => (
                          <GramInput
                            key={p.id}
                            small
                            label={`${p.emoji} ${p.name}`}
                            color={p.color}
                            value={i.split[p.id]}
                            serving={i.product}
                            autoFocus={idx === 0 && !i.split[p.id]}
                            onChange={(v) => updIngr(i.key, { split: { ...i.split, [p.id]: v } })}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                <button className="add-row" onClick={() => setPicker({ type: 'ingredient' })}>
                  <Plus size={18} /> Add ingredient
                </button>
              </div>
              {isCooked && ingredients.length > 0 && (
                <div className="pot-total">
                  <span>
                    Raw: <b>{fmt(rawWeight)} g</b>
                  </span>
                  <span>
                    Whole pot: <b>{fmt(rawTotals.kcal)} kcal</b>
                  </span>
                </div>
              )}
            </section>
          )}

          {/* ---------- cooked weight ---------- */}
          {isCooked && (
            <section>
              <h3 className="step">
                <i>2</i> Weigh the finished dish
              </h3>
              <p className="hint">Cooking changes weight (water boils off, pasta soaks it up), so weigh it after cooking.</p>
              <div className="card weigh-card">
                <GramInput value={cookedWeight} onChange={setCookedWeight} placeholder="np. 1850" />
                <label className="toggle-line">
                  <input type="checkbox" checked={useTare} onChange={(e) => setUseTare(e.target.checked)} />
                  <span>I weighed it in the pot</span>
                </label>
                {useTare && (
                  <div className="tare">
                    <GramInput small label="Empty pot weighs" value={tare} onChange={setTare} />
                    <span className="muted small">Food: {fmt(netWeight)} g</span>
                  </div>
                )}
                {netWeight > 0 && (
                  <div className="per100">
                    <Scale size={16} /> <b>{fmt(potPer100.kcal)} kcal</b> per 100 g
                    <MacroLine v={potPer100} />
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ---------- plates ---------- */}
          {(isCooked || isLeftover) && (
            <section>
              <h3 className="step">
                {isCooked && <i>3</i>} Weigh each plate
              </h3>
              {isCooked && whoChips}
              <div className="plates">
                {activePeople.map((p) => (
                  <div className="card plate" key={p.id} style={{ '--pc': p.color }}>
                    <div className="plate-head">
                      <span className="avatar sm" style={{ background: p.color }}>{p.emoji}</span>
                      <b>{p.name}</b>
                      <span className="plate-kcal">{fmt(perPerson[p.id]?.kcal)} kcal</span>
                    </div>
                    <GramInput value={eaters[p.id].plate} onChange={(v) => updEater(p.id, { plate: v })} color={p.color} />
                    <Extras
                      person={p}
                      extras={eaters[p.id].extras}
                      onChange={(extras) => updEater(p.id, { extras })}
                      onAdd={() => setPicker({ type: 'extra', personId: p.id })}
                    />
                  </div>
                ))}
              </div>
              {potLeft > 30 && plated > 0 && (
                <p className="hint">≈ {fmt(potLeft)} g stays in the pot. You can log it later from Today → Leftovers.</p>
              )}
            </section>
          )}

          {isSplit && activePeople.length > 0 && (
            <section>
              <h3 className="step">Extras just for one person</h3>
              <div className="plates">
                {activePeople.map((p) => (
                  <div className="card plate" key={p.id} style={{ '--pc': p.color }}>
                    <div className="plate-head">
                      <span className="avatar sm" style={{ background: p.color }}>{p.emoji}</span>
                      <b>{p.name}</b>
                      <span className="plate-kcal">{fmt(perPerson[p.id]?.kcal)} kcal</span>
                    </div>
                    <MacroLine v={perPerson[p.id] || {}} />
                    <Extras
                      person={p}
                      extras={eaters[p.id].extras}
                      onChange={(extras) => updEater(p.id, { extras })}
                      onAdd={() => setPicker({ type: 'extra', personId: p.id })}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {!isLeftover && !dish && mode !== 'quick' && (
            <label className="toggle-line card save-tpl">
              <input type="checkbox" checked={saveTemplate} onChange={(e) => setSaveTemplate(e.target.checked)} />
              <BookmarkPlus size={18} />
              <span>
                Save as a dish we make often
                <small>Next time it starts with these ingredients</small>
              </span>
            </label>
          )}
        </div>
      </Sheet>
      {picker && (
        <ProductPicker
          title={picker.type === 'extra' ? `Extra for ${people.find((p) => p.id === picker.personId)?.name}` : 'Add ingredient'}
          onClose={() => {
            setPicker(null);
            if (mode === 'quick' && !ingredients.length) onClose();
          }}
          onPick={onPicked}
          startWithScan={Boolean(picker.scan)}
        />
      )}
    </>
  );
}

function Extras({ extras, onChange, onAdd }) {
  return (
    <div className="extras">
      {extras.map((x) => (
        <div className="extra" key={x.key}>
          <span className="extra-name">{x.product.name}</span>
          <GramInput
            small
            value={x.grams}
            serving={x.product}
            autoFocus={!x.grams}
            onChange={(v) => onChange(extras.map((y) => (y.key === x.key ? { ...y, grams: v } : y)))}
          />
          <button className="icon-btn small" aria-label="Remove" onClick={() => onChange(extras.filter((y) => y.key !== x.key))}>
            <X size={14} />
          </button>
        </div>
      ))}
      <button className="link-btn" onClick={onAdd}>
        <Plus size={14} /> Add extra
      </button>
    </div>
  );
}
