import { useState } from 'react';
import Ring from './Ring';
import { BASIS_NOTE, type DayEnergy } from '../lib/energy';
import { LABEL, fmt } from '../lib/nutrients';
import type { HealthDay, NutrientKey, Nutrients } from '../lib/types';

interface Props {
  eaten: Nutrients;
  targets: Nutrients;
  energy: DayEnergy;
  isToday: boolean;
  day?: HealthDay;
  note?: string;
  onSaveBurn: (resting?: number, active?: number) => void;
  onHealthHelp: () => void;
  onProfile: () => void;
}

/**
 * The top of the page, in order of importance: calories left (big), then what was eaten and
 * burned (smaller), then the three macros.
 */
export default function Hero({ eaten, targets, energy: b, isToday, day, note, onSaveBurn, onHealthHelp, onProfile }: Props) {
  const [editing, setEditing] = useState(false);
  const [r, setR] = useState('');
  const [a, setA] = useState('');
  const burn = b.burn;
  // "What I burn" with no burn yet: don't show a made-up number
  const waiting = b.needsBurn;
  const over = !waiting && b.left < 0;
  // the two small rings share a scale so they can be compared at a glance
  const scale = Math.max(b.budget, eaten.kcal, burn.total ?? 0, b.projectedTotal ?? 0, 1);
  // "by tonight" only when the day is still going and more burn is expected
  const tonight = isToday && b.mode === 'projected' && b.projectedTotal != null && burn.total != null && b.projectedTotal > burn.total + 20;

  const startEdit = () => {
    setR(day?.resting != null ? String(day.resting) : '');
    setA(day?.active != null ? String(day.active) : '');
    setEditing(true);
  };

  return (
    <section className="hero">
      <div className="hero__rings">
        <div className="hero__main">
          {/* the arc is what's left (cyan); when over budget it shows the overage in red */}
          <Ring
            value={waiting ? 0 : over ? Math.min(-b.left, b.budget) : b.left}
            max={b.budget}
            size={260}
            stroke={14}
            color={over ? 'var(--over)' : 'var(--accent)'}
            glow={!over && !waiting}
            label={waiting ? 'Calories left: needs what you burn' : `${Math.round(Math.abs(b.left))} calories ${over ? 'over' : 'left'}`}
          >
            <span className={`num num--hero ${waiting ? 'num--muted' : ''}`}>{waiting ? '—' : fmt(Math.abs(b.left), 'kcal')}</span>
            <span className="hero__caption" style={over ? { color: 'var(--over)' } : undefined}>{over ? 'calories over' : 'calories left'}</span>
          </Ring>
        </div>

        <div className="hero__small hero__small--eaten">
          <Ring value={eaten.kcal} max={scale} size={116} stroke={7} color="var(--eaten)" label={`${Math.round(eaten.kcal)} calories eaten`}>
            <span className="num num--md">{fmt(eaten.kcal, 'kcal')}</span>
          </Ring>
          <div className="hero__label" style={{ color: 'var(--eaten)' }}>
            Eaten
            <small>{waiting ? 'today' : `of ${fmt(b.budget, 'kcal')} budget`}</small>
          </div>
        </div>

        <div className="hero__small hero__small--burned">
          {burn.total != null ? (
            <Ring
              segments={[
                { value: burn.resting ?? 0, color: 'var(--resting)' },
                { value: burn.active ?? 0, color: 'var(--active)' },
              ]}
              max={scale}
              size={116}
              stroke={7}
              label={`${Math.round(burn.total)} calories burned`}
            >
              <span className="num num--md">{fmt(burn.total, 'kcal')}</span>
            </Ring>
          ) : (
            <Ring value={0} max={1} size={116} stroke={7}>
              <span className="num num--md num--muted">—</span>
            </Ring>
          )}
          <div className="hero__label" style={{ color: 'var(--active)' }}>
            Burned
            {burn.total != null ? (
              <small>
                <i className="dot" style={{ background: 'var(--resting)' }} />
                {burn.resting != null ? fmt(burn.resting, 'kcal') : '—'} resting energy{burn.restingEstimated ? ' (est.)' : ''}
                <br />
                <i className="dot" style={{ background: 'var(--active)' }} />
                {burn.active != null ? fmt(burn.active, 'kcal') : '—'} active energy
                {tonight && (
                  <>
                    <br />≈ {fmt(b.projectedTotal!, 'kcal')} by tonight
                  </>
                )}
              </small>
            ) : (
              <small>
                <button className="link" onClick={onHealthHelp}>
                  Connect Apple Health
                </button>
              </small>
            )}
          </div>
        </div>
      </div>

      {waiting ? (
        <p className="hero__sum hero__sum--waiting">
          <span>
            Calories left needs what you burn.{' '}
            <button className="link link--accent" onClick={onHealthHelp}>
              Connect Apple Health
            </button>
            ,{' '}
            <button className="link link--accent" onClick={onProfile}>
              add your height, weight and age
            </button>{' '}
            or{' '}
            <button className="link link--accent" onClick={() => (editing ? setEditing(false) : startEdit())}>
              type today’s burn
            </button>
            .
          </span>
        </p>
      ) : (
      <p className="hero__sum">
        {b.parts.map(([label, v], i) => (
          <span key={label}>
            {i > 0 && <span className="op">{v < 0 ? '−' : '+'}</span>}
            <b>{fmt(Math.abs(v), 'kcal')}</b> {label}
          </span>
        ))}
        <span className="hero__edit">
          {b.mode === 'projected' && BASIS_NOTE[b.basis] && <>{BASIS_NOTE[b.basis]} · </>}
          {day?.source === 'shortcut' && <>Apple Health {new Date(day.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · </>}
          <button className="link" onClick={() => (editing ? setEditing(false) : startEdit())}>
            {editing ? 'Cancel' : 'Edit burned'}
          </button>
        </span>
      </p>
      )}

      {editing && (
        <form
          className="burn-edit"
          onSubmit={(e) => {
            e.preventDefault();
            const p = (s: string) => (s.trim() === '' ? undefined : Math.max(0, Math.round(parseFloat(s) || 0)));
            onSaveBurn(p(r), p(a));
            setEditing(false);
          }}
        >
          <label className="field">
            <span>Resting energy <small>kcal</small></span>
            <input inputMode="numeric" value={r} onChange={(e) => setR(e.target.value)} autoFocus />
          </label>
          <label className="field">
            <span>Active energy <small>kcal</small></span>
            <input inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} />
          </label>
          <button className="btn btn--primary" type="submit">
            Save
          </button>
        </form>
      )}

      <div className="macros">
        {(['protein', 'carbs', 'fat'] as NutrientKey[]).map((k) => {
          const left = targets[k] - eaten[k];
          return (
            <div className="macro" key={k}>
              <Ring value={eaten[k]} max={targets[k]} size={84} stroke={6} color={`var(--${k})`} label={`${LABEL[k]} ${Math.round(eaten[k])} of ${targets[k]} g`}>
                <span className="num num--sm">{fmt(eaten[k], k)}</span>
              </Ring>
              <div className="macro__label" style={{ color: `var(--${k})` }}>
                {LABEL[k]}
                <small>{left >= 0 ? `${fmt(left, k)} g to go` : `${fmt(-left, k)} g over`}</small>
              </div>
            </div>
          );
        })}
      </div>
      <SugarMeter sugar={eaten.sugar} limit={targets.sugar} />
      {note && <p className="note note--warn hero__note">{note}</p>}
    </section>
  );
}

/**
 * Sugar gets its own meter: it's a limit (36 g a day by default), so the bar fills toward the line and
 * warns early — amber from 75 %, red once you're over.
 */
function SugarMeter({ sugar, limit }: { sugar: number; limit: number }) {
  const share = limit > 0 ? sugar / limit : 0;
  const state = share > 1 ? 'over' : share >= 0.75 ? 'near' : 'ok';
  const left = limit - sugar;
  return (
    <div className={`sugar sugar--${state}`} role="group" aria-label="Sugar limit">
      <div className="sugar__head">
        <span className="sugar__title">Sugar</span>
        <span className="sugar__value">
          <b>{fmt(sugar)}</b> / {limit} g limit
        </span>
      </div>
      <div className="sugar__bar">
        <i style={{ width: `${Math.min(share, 1) * 100}%` }} />
      </div>
      <p className="sugar__msg">
        {state === 'over'
          ? `${fmt(-left)} g over today’s limit — try to keep added sugar under ${limit} g.`
          : state === 'near'
            ? `Only ${fmt(left)} g left before your limit.`
            : `${fmt(left)} g left today. Staying under ${limit} g matters more than any other target here.`}
      </p>
    </div>
  );
}
