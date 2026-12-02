import { useEffect, useMemo, useRef, useState } from 'react';
import Sheet from './Sheet';
import { searchOff, searchUsda } from '../lib/foodSearch';
import { KEYS, LABEL, UNIT, fmt, round, scale } from '../lib/nutrients';
import { searchPantry } from '../lib/pantry';
import { foodToCandidate, uid, type Tracker } from '../lib/store';
import { MEALS, type Entry, type Food, type FoodCandidate, type Meal, type Nutrients } from '../lib/types';

const SOURCE_LABEL: Record<string, string> = { usda: 'USDA', off: 'Open Food Facts', pantry: 'Basics', custom: 'Custom', mine: 'My foods' };

export type AddFoodStart =
  | { mode: 'search'; meal: Meal }
  | { mode: 'portion'; meal: Meal; candidate: FoodCandidate }
  | { mode: 'edit'; entry: Entry }
  | { mode: 'food'; food: Food };

interface Props {
  tracker: Tracker;
  date: string;
  start: AddFoodStart;
  onClose: () => void;
  onDone: (message: string) => void;
}

export default function AddFood({ tracker, date, start, onClose, onDone }: Props) {
  const [meal, setMeal] = useState<Meal>(start.mode === 'edit' ? start.entry.meal : start.mode === 'food' ? 'snacks' : start.meal);
  const [candidate, setCandidate] = useState<FoodCandidate | null>(() => {
    if (start.mode === 'portion') return start.candidate;
    if (start.mode === 'edit') return entryCandidate(start.entry, tracker.view.foods);
    if (start.mode === 'food') return foodToCandidate(start.food);
    return null;
  });
  const [custom, setCustom] = useState(false);
  // editing the food itself (name, serving, nutrition), from a portion screen or from My foods
  const [editingFood, setEditingFood] = useState(start.mode === 'food');
  const editing = start.mode === 'edit' ? start.entry : undefined;

  // sugar already eaten that day, not counting the entry being edited
  const limit = tracker.view.settings.targets.sugar;
  const daySugar = tracker.view.entries.filter((e) => e.date === date && e.id !== editing?.id).reduce((t, e) => t + e.nutrients.sugar, 0);

  const saved = candidate ? tracker.view.foods.find((f) => f.id === candidate.key) : undefined;
  const loggedWith = saved ? tracker.view.entries.filter((e) => e.foodId === saved.id).length : 0;

  const title = editingFood ? 'Edit food' : editing ? 'Edit entry' : custom ? 'Custom food' : candidate ? 'How much?' : 'Add food';
  const back =
    editingFood && start.mode !== 'food'
      ? () => setEditingFood(false)
      : !editing && start.mode !== 'food' && (candidate || custom)
        ? () => (setCandidate(null), setCustom(false))
        : undefined;

  return (
    <Sheet title={title} kicker={editingFood ? candidate?.name : cap(meal)} onClose={onClose} onBack={back}>
      {editingFood && candidate ? (
        <FoodForm
          initial={candidate}
          submitLabel="Save food"
          loggedCount={loggedWith}
          onSubmit={(c, updateEntries) => {
            const next = { ...c, key: candidate.key, source: candidate.source };
            if (saved) tracker.actions.editFood(saved.id, next, updateEntries);
            if (start.mode === 'food') {
              onDone(`Saved ${next.name}`);
              return;
            }
            setCandidate(next);
            setEditingFood(false);
          }}
        />
      ) : candidate ? (
        <Portion
          candidate={candidate}
          meal={meal}
          setMeal={setMeal}
          entry={editing}
          daySugar={daySugar}
          sugarLimit={limit}
          onEditFood={() => setEditingFood(true)}
          onSubmit={(qty, unit, nutrients, amountLabel) => {
            if (editing) {
              tracker.actions.updateEntry(editing.id, { qty, unit, nutrients, amountLabel, meal, name: candidate.brand ? `${candidate.name} · ${candidate.brand}` : candidate.name });
              onDone('Entry updated');
            } else {
              tracker.actions.logFood(candidate, { date, meal, qty, unit, nutrients, amountLabel });
              onDone(`Added to ${meal}`);
            }
          }}
          onDelete={
            editing
              ? () => {
                  tracker.actions.deleteEntry(editing.id);
                  onDone('Entry removed');
                }
              : undefined
          }
        />
      ) : custom ? (
        <FoodForm submitLabel="Continue" onSubmit={(c) => setCandidate(c)} />
      ) : (
        <Search foods={tracker.view.foods} onPick={setCandidate} onCustom={() => setCustom(true)} />
      )}
    </Sheet>
  );
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function entryCandidate(e: Entry, foods: Food[]): FoodCandidate {
  const f = foods.find((x) => x.id === e.foodId);
  if (f) return foodToCandidate(f);
  // the food was forgotten: rebuild one serving from the entry itself
  const per = e.unit === 'serving' && e.qty ? scale(e.nutrients, 1 / e.qty) : e.nutrients;
  return { key: e.foodId ?? `custom:${uid()}`, name: e.name, source: 'custom', servingLabel: e.unit === 'serving' ? '1 serving' : e.amountLabel, perServing: per };
}

/* ---------- search ---------- */

function Search({ foods, onPick, onCustom }: { foods: Food[]; onPick: (c: FoodCandidate) => void; onCustom: () => void }) {
  const [q, setQ] = useState('');
  const [remote, setRemote] = useState<FoodCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  useEffect(() => {
    const query = q.trim();
    setError(undefined);
    if (query.length < 2) {
      setRemote([]);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const t = window.setTimeout(async () => {
      const [usda, off] = await Promise.allSettled([searchUsda(query, ctrl.signal), searchOff(query, ctrl.signal)]);
      if (ctrl.signal.aborted) return;
      const list = [...(usda.status === 'fulfilled' ? usda.value : []), ...(off.status === 'fulfilled' ? off.value.slice(0, 10) : [])];
      setRemote(list);
      const errs = [usda, off].filter((r): r is PromiseRejectedResult => r.status === 'rejected').map((r) => String(r.reason?.message ?? r.reason));
      if (errs.length === 2) setError('Couldn’t reach the nutrition databases. Basics and My foods still work.');
      else if (usda.status === 'rejected') setError(errs[0]);
      setLoading(false);
    }, 450);
    return () => {
      ctrl.abort();
      window.clearTimeout(t);
    };
  }, [q]);

  const query = q.trim().toLowerCase();
  const mine = useMemo(() => {
    const words = query.split(/\s+/).filter(Boolean);
    return foods
      .filter((f) => words.every((w) => `${f.name} ${f.brand ?? ''}`.toLowerCase().includes(w)))
      .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || b.uses - a.uses)
      .slice(0, query ? 8 : 12)
      .map(foodToCandidate);
  }, [foods, query]);
  const basics = useMemo(() => searchPantry(query).filter((p) => !mine.some((m) => m.key === p.key)), [query, mine]);

  return (
    <div className="search">
      <div className="search__field">
        <input
          ref={input}
          type="search"
          placeholder="Search foods, brands, dishes…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          enterKeyHint="search"
          autoComplete="off"
        />
        {loading && <span className="spinner" aria-label="Searching" />}
      </div>

      {mine.length > 0 && <Group title={query ? 'My foods' : 'Recent & favourites'} items={mine} badge="mine" onPick={onPick} />}
      {basics.length > 0 && <Group title="Basics" items={basics} onPick={onPick} />}
      {remote.length > 0 && <Group title="From the databases" items={remote} onPick={onPick} />}

      {error && <p className="note note--warn">{error}</p>}
      {query.length >= 2 && !loading && !mine.length && !basics.length && !remote.length && !error && (
        <p className="note">Nothing found for “{q.trim()}”.</p>
      )}
      {!query && !mine.length && <p className="note">Foods you log are remembered here, so next time they’re one tap away.</p>}

      <button className="btn btn--ghost btn--block" onClick={onCustom}>
        + Enter nutrition by hand
      </button>
    </div>
  );
}

function Group({ title, items, onPick, badge }: { title: string; items: FoodCandidate[]; onPick: (c: FoodCandidate) => void; badge?: string }) {
  return (
    <section className="results">
      <h3 className="kicker">{title}</h3>
      <ul>
        {items.map((c) => (
          <li key={c.key}>
            <button className="result" onClick={() => onPick(c)}>
              <span className="result__main">
                <span className="result__name">{c.name}</span>
                <span className="result__meta">
                  {c.brand ? `${c.brand} · ` : ''}
                  {c.servingLabel} · <em>{SOURCE_LABEL[badge ?? c.source]}</em>
                </span>
              </span>
              <span className="result__kcal">
                {fmt(c.perServing.kcal, 'kcal')}
                <small>kcal</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- portion ---------- */

interface PortionProps {
  candidate: FoodCandidate;
  meal: Meal;
  setMeal: (m: Meal) => void;
  entry?: Entry;
  daySugar: number;
  sugarLimit: number;
  onEditFood: () => void;
  onSubmit: (qty: number, unit: 'serving' | 'g', nutrients: Nutrients, amountLabel: string) => void;
  onDelete?: () => void;
}

function Portion({ candidate, meal, setMeal, entry, daySugar, sugarLimit, onEditFood, onSubmit, onDelete }: PortionProps) {
  const [unit, setUnit] = useState<'serving' | 'g'>(entry?.unit === 'g' && candidate.servingGrams ? 'g' : 'serving');
  const [qtyText, setQtyText] = useState(String(entry?.qty ?? (unit === 'g' ? candidate.servingGrams ?? 100 : 1)));
  const qty = Math.max(0, parseFloat(qtyText.replace(',', '.')) || 0);
  const factor = unit === 'serving' ? qty : qty / (candidate.servingGrams || 100);
  const n = scale(candidate.perServing, factor);
  const label = unit === 'g' ? `${round(qty)} g` : qty === 1 ? candidate.servingLabel : `${round(qty, 2)} × ${candidate.servingLabel}`;
  const presets = unit === 'serving' ? [0.5, 1, 1.5, 2] : [50, 100, 150, 200];
  const sugarAfter = daySugar + n.sugar;
  const sugarOver = sugarAfter - sugarLimit;

  const switchUnit = (u: 'serving' | 'g') => {
    if (u === unit || !candidate.servingGrams) return;
    setQtyText(String(u === 'g' ? round(qty * candidate.servingGrams) : round(qty / candidate.servingGrams, 2)));
    setUnit(u);
  };

  return (
    <form
      className="portion"
      onSubmit={(e) => {
        e.preventDefault();
        if (qty > 0) onSubmit(qty, unit, n, label);
      }}
    >
      <div className="portion__food">
        <div className="portion__name">{candidate.name}</div>
        <div className="result__meta">
          {candidate.brand}
          {candidate.brand && candidate.servingLabel !== '1 serving' ? ' · ' : ''}
          {candidate.servingLabel !== '1 serving' && `1 serving = ${candidate.servingLabel}`}
        </div>
        <button type="button" className="link link--accent portion__edit" onClick={onEditFood}>
          Edit food details
        </button>
      </div>

      <div className="portion__amount">
        <input inputMode="decimal" value={qtyText} onChange={(e) => setQtyText(e.target.value)} aria-label="Amount" onFocus={(e) => e.target.select()} />
        {candidate.servingGrams ? (
          <div className="seg" role="group" aria-label="Unit">
            <button type="button" className={unit === 'serving' ? 'on' : ''} onClick={() => switchUnit('serving')}>
              servings
            </button>
            <button type="button" className={unit === 'g' ? 'on' : ''} onClick={() => switchUnit('g')}>
              grams
            </button>
          </div>
        ) : (
          <span className="portion__unit">servings</span>
        )}
      </div>
      <div className="chips">
        {presets.map((p) => (
          <button type="button" key={p} className={`chip ${qty === p ? 'chip--on' : ''}`} onClick={() => setQtyText(String(p))}>
            {unit === 'serving' ? (p === 0.5 ? '½' : p === 1.5 ? '1½' : p) : `${p} g`}
          </button>
        ))}
      </div>

      <div className="portion__preview">
        <div className="portion__kcal">
          <span className="display">{fmt(n.kcal, 'kcal')}</span> kcal
        </div>
        <dl className="mini-facts">
          {KEYS.filter((k) => k !== 'kcal').map((k) => (
            <div key={k} className={`fact fact--${k}`}>
              <dt>{LABEL[k]}</dt>
              <dd>
                {fmt(n[k], k)}
                <small>{UNIT[k]}</small>
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {n.sugar >= 0.5 && (
        <p className={`sugar-warn ${sugarOver > 0 ? 'sugar-warn--over' : sugarAfter >= sugarLimit * 0.75 ? 'sugar-warn--near' : ''}`} role={sugarOver > 0 ? 'alert' : undefined}>
          {sugarOver > 0
            ? `This puts you ${fmt(sugarOver)} g over your ${sugarLimit} g sugar limit for the day.`
            : `Sugar: ${fmt(sugarAfter)} of ${sugarLimit} g today with this — ${fmt(sugarLimit - sugarAfter)} g left.`}
        </p>
      )}

      <div className="chips chips--meals">
        {MEALS.map((m) => (
          <button type="button" key={m} className={`chip ${meal === m ? 'chip--on' : ''}`} onClick={() => setMeal(m)}>
            {cap(m)}
          </button>
        ))}
      </div>

      <div className="portion__actions">
        {onDelete && (
          <button type="button" className="btn btn--ghost btn--danger" onClick={onDelete}>
            Remove
          </button>
        )}
        <button type="submit" className="btn btn--primary" disabled={!(qty > 0)}>
          {entry ? 'Save' : 'Add to log'}
        </button>
      </div>
    </form>
  );
}

/* ---------- custom food ---------- */

interface FoodFormProps {
  initial?: FoodCandidate;
  submitLabel: string;
  /** how many logged entries use this food (offers to update them too) */
  loggedCount?: number;
  onSubmit: (c: FoodCandidate, updateEntries: boolean) => void;
}

/** Name, serving and nutrition for one serving: used to add a food by hand and to edit a saved one. */
function FoodForm({ initial, submitLabel, loggedCount = 0, onSubmit }: FoodFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [brand, setBrand] = useState(initial?.brand ?? '');
  const [serving, setServing] = useState(initial?.servingLabel ?? '1 serving');
  const [grams, setGrams] = useState(initial?.servingGrams ? String(round(initial.servingGrams, 1)) : '');
  const [vals, setVals] = useState<Record<string, string>>(() =>
    initial ? Object.fromEntries(KEYS.map((k) => [k, String(round(initial.perServing[k], k === 'kcal' || k === 'sodium' ? 0 : 1))])) : {}
  );
  const [updateEntries, setUpdateEntries] = useState(true);
  const v = (k: string) => Math.max(0, parseFloat((vals[k] ?? '').replace(',', '.')) || 0);

  return (
    <form
      className="custom"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const g = parseFloat(grams);
        onSubmit(
          {
            key: initial?.key ?? `custom:${uid()}`,
            name: name.trim(),
            brand: brand.trim() || undefined,
            source: initial?.source ?? 'custom',
            servingLabel: serving.trim() || '1 serving',
            servingGrams: g > 0 ? g : undefined,
            perServing: { kcal: v('kcal'), protein: v('protein'), carbs: v('carbs'), fat: v('fat'), fiber: v('fiber'), sugar: v('sugar'), sodium: v('sodium') },
          },
          updateEntries
        );
      }}
    >
      <div className="field-row">
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Mum’s lasagna" autoFocus={!initial} />
        </label>
        <label className="field">
          <span>Brand (optional)</span>
          <input value={brand} onChange={(e) => setBrand(e.target.value)} />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          <span>Serving</span>
          <input value={serving} onChange={(e) => setServing(e.target.value)} />
        </label>
        <label className="field">
          <span>Grams (optional)</span>
          <input inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} />
        </label>
      </div>
      <p className="note">Per serving — copy them from the label.</p>
      <div className="field-grid">
        {KEYS.map((k) => (
          <label className={`field ${k === 'sugar' ? 'field--sugar' : ''}`} key={k}>
            <span>
              {LABEL[k]} <small>{UNIT[k]}</small>
            </span>
            <input inputMode="decimal" value={vals[k] ?? ''} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} placeholder="0" />
          </label>
        ))}
      </div>
      {loggedCount > 0 && (
        <label className="check">
          <input type="checkbox" checked={updateEntries} onChange={(e) => setUpdateEntries(e.target.checked)} />
          <span>
            Also update the {loggedCount} {loggedCount === 1 ? 'entry' : 'entries'} already logged with this food
          </span>
        </label>
      )}
      <button type="submit" className="btn btn--primary btn--block" disabled={!name.trim()}>
        {submitLabel}
      </button>
    </form>
  );
}
