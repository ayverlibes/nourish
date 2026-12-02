import { useState } from 'react';
import { foodToCandidate } from '../lib/store';
import { lastNDays, shortWeekday } from '../lib/dates';
import type { DayEnergy } from '../lib/energy';
import { IS_LIMIT, LABEL, UNIT, fmt, macroSplit } from '../lib/nutrients';
import { findGaps, suggest } from '../lib/suggest';
import type { Entry, Food, FoodCandidate, Meal, NutrientKey, Nutrients } from '../lib/types';

const MACRO_COLOR: Record<string, string> = {
  protein: 'var(--protein)',
  carbs: 'var(--carbs)',
  fat: 'var(--fat)',
  fiber: 'var(--fiber)',
  sugar: 'var(--sugar)',
  sodium: 'var(--sodium)',
};

/* ---------- meals ---------- */

export interface RepeatOption {
  label: string;
  entries: Entry[];
}

export function MealCard({
  meal,
  entries,
  onAdd,
  onEdit,
  onSwap,
  onReorder,
  repeat,
  onRepeat,
}: {
  meal: Meal;
  entries: Entry[];
  onAdd: () => void;
  onEdit: (e: Entry) => void;
  onSwap: (a: Entry, b: Entry) => void;
  onReorder: (ordered: Entry[]) => void;
  repeat?: RepeatOption;
  onRepeat?: (r: RepeatOption) => void;
}) {
  const kcal = entries.reduce((s, e) => s + e.nutrients.kcal, 0);
  const protein = entries.reduce((s, e) => s + e.nutrients.protein, 0);
  const [reordering, setReordering] = useState(false);
  const canReorder = entries.length > 1;
  const moving = reordering && canReorder;

  // drag to reorder: the row follows your finger; the others slide out of the way
  const [drag, setDrag] = useState<{ id: string; from: number; to: number; dy: number; startY: number; mids: number[]; h: number } | null>(null);
  const startDrag = (e: React.PointerEvent<HTMLLIElement>, i: number) => {
    if (!moving || (e.target as HTMLElement).closest('.move')) return;
    const li = e.currentTarget;
    const rows = [...(li.parentElement?.children ?? [])].map((c) => c.getBoundingClientRect());
    li.setPointerCapture(e.pointerId);
    setDrag({ id: entries[i].id, from: i, to: i, dy: 0, startY: e.clientY, mids: rows.map((r) => r.top + r.height / 2), h: rows[i].height });
  };
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag) return;
    const dy = e.clientY - drag.startY;
    const centre = drag.mids[drag.from] + dy;
    let to = 0;
    drag.mids.forEach((m, j) => j !== drag.from && centre > m && to++);
    setDrag({ ...drag, dy, to });
  };
  const endDrag = () => {
    if (!drag) return;
    if (drag.to !== drag.from) {
      const next = [...entries];
      const [item] = next.splice(drag.from, 1);
      next.splice(drag.to, 0, item);
      onReorder(next);
    }
    setDrag(null);
  };
  const shift = (i: number) => {
    if (!drag || i === drag.from) return 0;
    if (drag.from < i && i <= drag.to) return -drag.h;
    if (drag.to <= i && i < drag.from) return drag.h;
    return 0;
  };
  return (
    <article className="block block--meal">
      <div className="card__head">
        <h2 className="meal-title">{meal}</h2>
        {entries.length > 0 && (
          <span className="meal-total">
            {fmt(kcal, 'kcal')} kcal · {fmt(protein)} g protein
          </span>
        )}
      </div>
      {entries.length > 0 && (
        <ul className="entries">
          {entries.map((e, i) => (
            <li
              key={e.id}
              className={`entry-row ${moving ? 'entry-row--moving' : ''} ${drag?.id === e.id ? 'entry-row--dragging' : ''}`}
              style={drag ? { transform: `translateY(${drag.id === e.id ? drag.dy : shift(i)}px)` } : undefined}
              onPointerDown={(ev) => startDrag(ev, i)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              {moving && (
                <span className="grip" aria-hidden="true">
                  ⋮⋮
                </span>
              )}
              <button className="entry" onClick={() => onEdit(e)} disabled={moving}>
                <span className="entry__main">
                  <span className="entry__name">{e.name}</span>
                  <span className="entry__amt">{e.amountLabel}</span>
                </span>
                <span className="entry__kcal">{fmt(e.nutrients.kcal, 'kcal')}</span>
              </button>
              {moving && (
                <span className="move">
                  <button type="button" aria-label={`Move ${e.name} up`} disabled={i === 0} onClick={() => onSwap(e, entries[i - 1])}>
                    ↑
                  </button>
                  <button type="button" aria-label={`Move ${e.name} down`} disabled={i === entries.length - 1} onClick={() => onSwap(e, entries[i + 1])}>
                    ↓
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="meal-actions">
        <button className="add-line" onClick={onAdd}>
          <span>+</span> Add {entries.length ? 'more' : 'food'}
        </button>
        {canReorder && (
          <button className={`reorder-line ${reordering ? 'on' : ''}`} onClick={() => setReordering(!reordering)}>
            {reordering ? 'Done' : '⇅ Reorder'}
          </button>
        )}
        {moving && <span className="reorder-hint">Drag items, or use the arrows</span>}
        {!entries.length && repeat && onRepeat && (
          <button className="repeat-line" onClick={() => onRepeat(repeat)} title={repeat.entries.map((e) => e.name).join(', ')}>
            ↻ Repeat {repeat.label}’s {meal}
            <small>
              {repeat.entries.length} item{repeat.entries.length > 1 ? 's' : ''} · {fmt(repeat.entries.reduce((t, e) => t + e.nutrients.kcal, 0), 'kcal')} kcal
            </small>
          </button>
        )}
      </div>
    </article>
  );
}

/* ---------- nutrient detail ---------- */

export function NutrientsCard({ eaten, targets }: { eaten: Nutrients; targets: Nutrients }) {
  const split = macroSplit(eaten);
  const keys: NutrientKey[] = ['protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];
  return (
    <article className="block">
      <h2 className="block__title">Nutrients</h2>
      {eaten.kcal > 0 && (
        <>
          <div className="split" aria-label="Calories by macro">
            {(['protein', 'carbs', 'fat'] as const).map((k) => (
              <i key={k} style={{ flexGrow: split[k], background: MACRO_COLOR[k] }} />
            ))}
          </div>
          <div className="legend legend--split">
            {(['protein', 'carbs', 'fat'] as const).map((k) => (
              <span key={k}>
                <i style={{ background: MACRO_COLOR[k] }} />
                {LABEL[k]} {Math.round(split[k] * 100)}%
              </span>
            ))}
          </div>
        </>
      )}
      <ul className="nutrients">
        {keys.map((k) => {
          const p = targets[k] ? eaten[k] / targets[k] : 0;
          const over = IS_LIMIT[k] && p > 1;
          return (
            <li key={k} className={over ? 'is-over' : ''}>
              <div className="nutrients__row">
                <span>{LABEL[k]}</span>
                <span>
                  <b>{fmt(eaten[k], k)}</b> / {fmt(targets[k], k)} {UNIT[k]}
                  {IS_LIMIT[k] && <small> max</small>}
                </span>
              </div>
              <div className="bar bar--thin">
                <i style={{ width: `${Math.min(p, 1) * 100}%`, background: over ? 'var(--over)' : MACRO_COLOR[k] }} />
              </div>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

/* ---------- fill the gaps ---------- */

export function GapsCard({ eaten, targets, kcalLeft, foods, onPick }: { eaten: Nutrients; targets: Nutrients; kcalLeft: number; foods: Food[]; onPick: (c: FoodCandidate) => void }) {
  const gaps = findGaps(eaten, targets);
  const ideas = suggest(eaten, targets, foods, kcalLeft);
  return (
    <article className="block">
      <h2 className="block__title">Fill the gaps</h2>
      {gaps.length === 0 ? (
        <p className="quote">Every goal is met today. Beautifully done.</p>
      ) : (
        <>
          <p className="quote">
            Still to go:{' '}
            {gaps.map((g, i) => (
              <span key={g.key}>
                {i > 0 && (i === gaps.length - 1 ? ' and ' : ', ')}
                <b>
                  {fmt(g.remaining, g.key)} {UNIT[g.key]}
                </b>{' '}
                {LABEL[g.key].toLowerCase()}
              </span>
            ))}
            .
          </p>
          {ideas.length > 0 && (
            <ul className="ideas">
              {ideas.map((s) => (
                <li key={s.food.key}>
                  <button className="idea" onClick={() => onPick(s.food)}>
                    <span className="idea__name">
                      {s.food.name}
                      {s.mine && <em> · yours</em>}
                    </span>
                    <span className="idea__why">
                      {s.food.servingLabel} — {s.reason}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </article>
  );
}

/* ---------- my foods ---------- */

export function MyFoodsCard({
  foods,
  onPick,
  onToggleFav,
  onEdit,
  onForget,
}: {
  foods: Food[];
  onPick: (c: FoodCandidate) => void;
  onToggleFav: (f: Food) => void;
  onEdit: (f: Food) => void;
  onForget: (f: Food) => void;
}) {
  const [manage, setManage] = useState(false);
  const list = [...foods].sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || b.uses - a.uses).slice(0, manage ? 60 : 14);
  return (
    <article className="block">
      <div className="card__head">
        <h2 className="block__title">My foods</h2>
        {foods.length > 0 && (
          <button className="link" onClick={() => setManage(!manage)}>
            {manage ? 'Done' : 'Manage'}
          </button>
        )}
      </div>
      {foods.length === 0 ? (
        <p className="empty">Everything you log is remembered here for one-tap logging.</p>
      ) : manage ? (
        <ul className="manage">
          {list.map((f) => (
            <li key={f.id}>
              <button className={`star ${f.favorite ? 'on' : ''}`} onClick={() => onToggleFav(f)} aria-label={f.favorite ? 'Unfavourite' : 'Favourite'}>
                {f.favorite ? '★' : '☆'}
              </button>
              <span className="manage__name">
                {f.name}
                <small>
                  {f.servingLabel} · {fmt(f.perServing.kcal, 'kcal')} kcal · logged {f.uses}×
                </small>
              </span>
              <button className="link" onClick={() => onEdit(f)}>
                Edit
              </button>
              <button className="link link--danger" onClick={() => onForget(f)}>
                Forget
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="pins">
          {list.map((f) => (
            <button key={f.id} className={`pin ${f.favorite ? 'pin--fav' : ''}`} onClick={() => onPick(foodToCandidate(f))}>
              {f.favorite && <span aria-hidden>★ </span>}
              {f.name}
              <small>{fmt(f.perServing.kcal, 'kcal')}</small>
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

/* ---------- week ---------- */

export function WeekCard({ date, entries, energyOf, onPick }: { date: string; entries: Entry[]; energyOf: (d: string, eaten: number) => DayEnergy; onPick: (d: string) => void }) {
  const days = lastNDays(date, 7).map((d) => {
    const eaten = entries.filter((e) => e.date === d).reduce((s, e) => s + e.nutrients.kcal, 0);
    const en = energyOf(d, eaten);
    return { d, eaten, budget: en.budget, burned: en.burn.total };
  });
  const max = Math.max(...days.map((x) => Math.max(x.eaten, x.budget, x.burned ?? 0)), 1) * 1.08;
  const logged = days.filter((x) => x.eaten > 0);
  const avg = logged.length ? logged.reduce((s, x) => s + x.eaten, 0) / logged.length : 0;
  const net = logged.reduce((s, x) => s + (x.budget - x.eaten), 0);

  return (
    <article className="block">
      <div className="card__head">
        <h2 className="block__title">Last 7 days</h2>
        {avg > 0 && (
          <span className="meal-total">
            avg {fmt(avg, 'kcal')} kcal · {net >= 0 ? `${fmt(net, 'kcal')} under` : `${fmt(-net, 'kcal')} over`} budget
          </span>
        )}
      </div>
      <div className="week">
        {days.map((x) => (
          <button
            key={x.d}
            className={`week__day ${x.d === date ? 'on' : ''}`}
            onClick={() => onPick(x.d)}
            aria-label={`${x.d}: ${Math.round(x.eaten)} kcal eaten of ${Math.round(x.budget)} budget`}
          >
            <div className="week__col">
              <i
                className="week__bar"
                style={{
                  height: `${(x.eaten / max) * 100}%`,
                  // only the part above the budget turns red
                  ...(x.eaten > x.budget ? { '--within': `${(x.budget / x.eaten) * 100}%` } : {}),
                } as React.CSSProperties}
              />
              <i className="week__budget" style={{ bottom: `${(x.budget / max) * 100}%` }} />
              {x.burned != null && <i className="week__burn" style={{ bottom: `${(x.burned / max) * 100}%` }} />}
            </div>
            <span>{shortWeekday(x.d)}</span>
          </button>
        ))}
      </div>
      <div className="legend">
        <span>
          <i style={{ background: 'var(--eaten)' }} /> Eaten
        </span>
        <span>
          <i className="legend__line" style={{ borderColor: 'var(--accent)' }} /> Budget
        </span>
        <span>
          <i style={{ background: 'var(--active)', borderRadius: 99 }} /> Burned
        </span>
      </div>
    </article>
  );
}
