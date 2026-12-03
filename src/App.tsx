import { useCallback, useEffect, useMemo, useState } from 'react';
import AddFood, { type AddFoodStart } from './components/AddFood';
import { GapsCard, MealCard, MyFoodsCard, NutrientsCard, WeekCard, type RepeatOption } from './components/Cards';
import Hero from './components/Hero';
import Settings from './components/Settings';
import { isoDate, parseDate, prettyDate, shiftDate } from './lib/dates';
import { readHealthFromUrl } from './lib/health';
import { dayEnergy } from './lib/energy';
import { totalFor } from './lib/nutrients';
import { useTracker, orderKey } from './lib/store';
import { dayNote } from './lib/suggest';
import { MEALS, type FoodCandidate, type Meal } from './lib/types';

function mealForNow(): Meal {
  const h = new Date().getHours();
  if (h < 11) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h >= 17 && h < 22) return 'dinner';
  return 'snacks';
}

interface Toast {
  text: string;
  undo?: () => void;
}

export default function App() {
  const tracker = useTracker();
  const { view, actions, sync } = tracker;
  const [date, setDate] = useState(isoDate);
  const [sheet, setSheet] = useState<AddFoodStart | null>(null);
  const [settings, setSettings] = useState<null | 'goals' | 'health' | 'sync'>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [syncHintHidden, setSyncHintHidden] = useState(() => {
    try {
      return localStorage.getItem('nourish:sync-hint-hidden') === '1';
    } catch {
      return false;
    }
  });

  const say = useCallback((t: Toast) => {
    setToast(t);
    window.setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 4000);
  }, []);

  // opened from another device's setup link
  useEffect(() => {
    try {
      if (sessionStorage.getItem('nourish:just-connected')) {
        sessionStorage.removeItem('nourish:just-connected');
        say({ text: 'Connected — this device now syncs with your others' });
      }
    } catch {
      /* ignore */
    }
  }, [say]);

  // Apple Health numbers arriving from the Shortcut
  useEffect(() => {
    const take = () => {
      const day = readHealthFromUrl();
      if (!day) return;
      actions.setHealth(day);
      setDate(day.date);
      say({ text: `Apple Health updated · ${[day.resting && `${day.resting} resting energy`, day.active && `${day.active} active energy`].filter(Boolean).join(', ')} kcal` });
    };
    take();
    window.addEventListener('hashchange', take);
    return () => window.removeEventListener('hashchange', take);
  }, [actions, say]);

  const dayEntries = useMemo(() => view.entries.filter((e) => e.date === date).sort((a, b) => orderKey(a) - orderKey(b)), [view.entries, date]);
  const eaten = useMemo(() => totalFor(dayEntries), [dayEntries]);
  const targets = view.settings.targets;
  const healthDay = view.health.find((h) => h.date === date);
  const energy = dayEnergy(date, view.health, view.settings, eaten.kcal);
  const energyOf = useCallback((d: string, kcal: number) => dayEnergy(d, view.health, view.settings, kcal), [view.health, view.settings]);
  const pretty = prettyDate(date);
  const isToday = date === isoDate();

  /** The most recent earlier day (within two weeks) that has this meal logged. */
  const repeatFor = (m: Meal): RepeatOption | undefined => {
    for (let i = 1; i <= 14; i++) {
      const d = shiftDate(date, -i);
      const list = view.entries.filter((e) => e.date === d && e.meal === m).sort((a, b) => a.createdAt - b.createdAt);
      if (list.length) {
        const label = i === 1 ? 'yesterday' : i < 7 ? parseDate(d).toLocaleDateString(undefined, { weekday: 'long' }) : parseDate(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        return { label, entries: list };
      }
    }
    return undefined;
  };

  const pick = (c: FoodCandidate) => setSheet({ mode: 'portion', meal: isToday ? mealForNow() : 'snacks', candidate: c });

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <span className="brand__name">Calorie Tracker</span>
        </div>
        <div className="top__actions">
          <button className={`sync sync--${sync.status}`} onClick={() => (sync.status === 'off' || sync.status === 'error' ? setSettings('sync') : void tracker.syncNow())} title={sync.message}>
            <i />
            {sync.status === 'off' ? 'This device' : sync.status === 'error' ? 'Sync issue' : sync.status === 'synced' ? 'Saved to GitHub' : 'Syncing'}
          </button>
          <button className="icon-btn" onClick={() => setSettings('goals')} aria-label="Settings">
            ⚙︎
          </button>
        </div>
      </header>

      {sync.status === 'off' && !syncHintHidden && (
        <div className="sync-hint" role="note">
          <span>
            <b>Only saved on this device.</b> Connect sync to see your log on all your devices.
          </span>
          <span className="sync-hint__actions">
            <button className="link link--accent" onClick={() => setSettings('sync')}>
              Set up sync
            </button>
            <button
              className="link"
              onClick={() => {
                setSyncHintHidden(true);
                try {
                  localStorage.setItem('nourish:sync-hint-hidden', '1');
                } catch {
                  /* ignore */
                }
              }}
            >
              Not now
            </button>
          </span>
        </div>
      )}

      <section className="masthead">
        <button className="icon-btn icon-btn--lg" onClick={() => setDate(shiftDate(date, -1))} aria-label="Previous day">
          ‹
        </button>
        <div className="masthead__title">
          <div className="kicker">{pretty.relative ?? pretty.weekday}</div>
          <h1>{pretty.relative ? `${pretty.weekday}, ${pretty.long.replace(/,? \d{4}$/, '')}` : pretty.long}</h1>
          {!isToday && (
            <button className="link" onClick={() => setDate(isoDate())}>
              Back to today
            </button>
          )}
        </div>
        <button className="icon-btn icon-btn--lg" onClick={() => setDate(shiftDate(date, 1))} aria-label="Next day">
          ›
        </button>
      </section>

      <Hero
        eaten={eaten}
        targets={targets}
        energy={energy}
        isToday={isToday}
        day={healthDay}
        note={dayNote(eaten, targets)}
        onHealthHelp={() => setSettings('health')}
        onProfile={() => setSettings('goals')}
        onSaveBurn={(resting, active) => actions.setHealth({ date, resting, active, steps: healthDay?.steps, source: 'manual' })}
      />

      <main className="layout">
        <div className="layout__main">
          {MEALS.map((m) => (
            <MealCard
              key={m}
              meal={m}
              entries={dayEntries.filter((e) => e.meal === m)}
              onAdd={() => setSheet({ mode: 'search', meal: m })}
              onEdit={(e) => setSheet({ mode: 'edit', entry: e })}
              onSwap={actions.swapEntries}
              onReorder={actions.setOrder}
              repeat={repeatFor(m)}
              onRepeat={(r) => {
                actions.repeatEntries(r.entries, date, m);
                say({ text: `Logged ${r.entries.length} item${r.entries.length > 1 ? 's' : ''} to ${m}` });
              }}
            />
          ))}
        </div>
        <aside className="layout__side">
          <GapsCard eaten={eaten} targets={targets} kcalLeft={energy.left} foods={view.foods} onPick={pick} />
          <NutrientsCard eaten={eaten} targets={targets} />
          <MyFoodsCard
            foods={view.foods}
            onPick={pick}
            onToggleFav={(f) => actions.updateFood(f.id, { favorite: !f.favorite })}
            onEdit={(f) => setSheet({ mode: 'food', food: f })}
            onForget={(f) => {
              actions.forgetFood(f.id);
              say({ text: `Forgot ${f.name}`, undo: () => actions.updateFood(f.id, { deleted: false }) });
            }}
          />
          <WeekCard date={date} entries={view.entries} energyOf={energyOf} onPick={setDate} />
        </aside>
      </main>

      <button className="fab" onClick={() => setSheet({ mode: 'search', meal: isToday ? mealForNow() : 'snacks' })} aria-label="Add food">
        +
      </button>

      {sheet && (
        <AddFood
          tracker={tracker}
          date={date}
          start={sheet}
          onClose={() => setSheet(null)}
          onDone={(text) => {
            const editing = sheet.mode === 'edit' ? sheet.entry : undefined;
            setSheet(null);
            say({ text, undo: editing && text === 'Entry removed' ? () => actions.restoreEntry(editing.id) : undefined });
          }}
        />
      )}
      {settings && <Settings tracker={tracker} initialTab={settings} onClose={() => setSettings(null)} />}

      {toast && (
        <div className="toast" role="status">
          {toast.text}
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
