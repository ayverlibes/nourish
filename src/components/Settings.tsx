import { useState } from 'react';
import Sheet from './Sheet';
import { USDA_KEY_STORAGE } from '../lib/foodSearch';
import { setupLink, type GitHubConfig } from '../lib/github';
import { shortcutUrl } from '../lib/health';
import { DEFAULT_TARGETS, KEYS, LABEL, UNIT, estimateResting } from '../lib/nutrients';
import type { Tracker } from '../lib/store';
import type { BudgetMode, Nutrients, Profile, TrackerData } from '../lib/types';

type Tab = 'goals' | 'health' | 'sync';

export default function Settings({ tracker, onClose, initialTab = 'goals' }: { tracker: Tracker; onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="seg seg--wide" role="tablist">
        {(['goals', 'health', 'sync'] as Tab[]).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {t === 'goals' ? 'Goals' : t === 'health' ? 'Apple Health' : 'Sync & data'}
          </button>
        ))}
      </div>
      {tab === 'goals' && <Goals tracker={tracker} />}
      {tab === 'health' && <HealthHelp />}
      {tab === 'sync' && <Sync tracker={tracker} />}
      <p className="fine version">Version: {__BUILT__}</p>
    </Sheet>
  );
}

function numOrUndef(s: string): number | undefined {
  const v = parseFloat(s.replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : undefined;
}

function Goals({ tracker }: { tracker: Tracker }) {
  const s = tracker.view.settings;
  const [targets, setTargets] = useState<Record<string, string>>(() => Object.fromEntries(KEYS.map((k) => [k, String(s.targets[k])])));
  const [profile, setProfile] = useState<Profile>(s.profile);
  const [budget, setBudget] = useState<BudgetMode>(s.budget ?? 'projected');
  const [deficit, setDeficit] = useState(String(s.deficit ?? 0));
  const [saved, setSaved] = useState(false);
  const est = estimateResting(profile);

  return (
    <form
      className="settings"
      onSubmit={(e) => {
        e.preventDefault();
        const t = { ...DEFAULT_TARGETS };
        for (const k of KEYS) t[k] = numOrUndef(targets[k]) ?? DEFAULT_TARGETS[k];
        tracker.actions.setSettings({ targets: t as Nutrients, profile, budget, deficit: Math.max(0, Math.round(parseFloat(deficit) || 0)) });
        setSaved(true);
        window.setTimeout(() => setSaved(false), 1800);
      }}
    >
      <h3 className="kicker">Calories left</h3>
      <p className="note note--tight">Choose how the big number on the main screen is worked out.</p>
      <div className="options" role="radiogroup" aria-label="How calories left is worked out">
        <div className={`option ${budget === 'projected' ? 'option--on' : ''}`}>
          <button type="button" role="radio" aria-checked={budget === 'projected'} className="option__head" onClick={() => setBudget('projected')}>
            <span className="option__dot" aria-hidden="true" />
            <span>
              <span className="option__title">What I burn − deficit</span>
              <span className="option__desc">Recommended with Apple Health. Projected burn (a full day of resting energy plus the active energy you’ve earned so far) − your deficit − what you’ve eaten.</span>
            </span>
          </button>
          {budget === 'projected' && (
            <div className="option__body">
              <label className="field-label" htmlFor="deficit">
                Target deficit <small>kcal / day</small>
              </label>
              <div className="deficit">
                <input id="deficit" inputMode="numeric" value={deficit} onChange={(e) => setDeficit(e.target.value)} placeholder="0" />
                <div className="chips chips--tight">
                  {[0, 250, 500].map((v) => (
                    <button type="button" key={v} className={`chip ${Number(deficit || 0) === v ? 'chip--on' : ''}`} onClick={() => setDeficit(String(v))}>
                      {v === 0 ? 'Maintain' : v}
                    </button>
                  ))}
                </div>
              </div>
              <p className="note note--tight">0 maintains your weight. About 500 a day is roughly 1 lb (0.45 kg) a week.</p>
            </div>
          )}
        </div>

        <div className={`option ${budget === 'goal' ? 'option--on' : ''}`}>
          <button type="button" role="radio" aria-checked={budget === 'goal'} className="option__head" onClick={() => setBudget('goal')}>
            <span className="option__dot" aria-hidden="true" />
            <span>
              <span className="option__title">Fixed goal + active energy</span>
              <span className="option__desc">A set calorie goal (about your resting energy) + Apple Health’s active energy − what you’ve eaten.</span>
            </span>
          </button>
          {budget === 'goal' && (
            <div className="option__body">
              <label className="field field--narrow">
                <span>
                  Calorie goal <small>kcal / day</small>
                </span>
                <input inputMode="numeric" value={targets.kcal} onChange={(e) => setTargets({ ...targets, kcal: e.target.value })} />
              </label>
            </div>
          )}
        </div>
      </div>

      <h3 className="kicker">Macro targets</h3>
      <p className="note note--tight">The same in both modes. Sugar and sodium are daily limits.</p>
      <div className="field-grid">
        {KEYS.filter((k) => k !== 'kcal').map((k) => (
          <label className="field" key={k}>
            <span>
              {LABEL[k]}{' '}
              <small>
                {UNIT[k]}
                {k === 'sugar' || k === 'sodium' ? ' · max' : ''}
              </small>
            </span>
            <input inputMode="decimal" value={targets[k]} onChange={(e) => setTargets({ ...targets, [k]: e.target.value })} />
          </label>
        ))}
      </div>

      <h3 className="kicker">About you <small>(optional — estimates your resting energy when Health hasn’t sent it)</small></h3>
      <div className="field-grid">
        <label className="field">
          <span>Sex</span>
          <select value={profile.sex ?? ''} onChange={(e) => setProfile({ ...profile, sex: (e.target.value || undefined) as Profile['sex'] })}>
            <option value="">—</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
        <label className="field">
          <span>Age</span>
          <input inputMode="numeric" value={profile.age ?? ''} onChange={(e) => setProfile({ ...profile, age: numOrUndef(e.target.value) })} />
        </label>
        <label className="field">
          <span>Height <small>cm</small></span>
          <input inputMode="decimal" value={profile.heightCm ?? ''} onChange={(e) => setProfile({ ...profile, heightCm: numOrUndef(e.target.value) })} />
        </label>
        <label className="field">
          <span>Weight <small>kg</small></span>
          <input inputMode="decimal" value={profile.weightKg ?? ''} onChange={(e) => setProfile({ ...profile, weightKg: numOrUndef(e.target.value) })} />
        </label>
      </div>
      {est && <p className="note">Estimated resting energy: {est.toLocaleString()} kcal/day (Mifflin–St Jeor).</p>}
      <button className="btn btn--primary btn--block" type="submit">
        {saved ? 'Saved ✓' : 'Save goals'}
      </button>
    </form>
  );
}

function HealthHelp() {
  const url = shortcutUrl();
  const [copied, setCopied] = useState(false);
  return (
    <div className="settings prose">
      <p>
        Apple Health can’t be read by websites directly, so a small <strong>Shortcut</strong> on your iPhone reads today’s
        burn and sends it here. Build it once in the Shortcuts app:
      </p>
      <ol>
        <li>
          New shortcut → add <b>Find Health Samples</b>: Type <i>Resting Energy</i>, Start Date <i>is today</i>.
        </li>
        <li>
          Add <b>Calculate Statistics</b> → <i>Sum</i> of the Health Samples. Rename the result <i>resting</i>.
        </li>
        <li>
          Repeat both steps for <i>Active Energy</i> (→ <i>active</i>) and, if you like, <i>Steps</i> (→ <i>steps</i>).
        </li>
        <li>
          Add <b>Format Date</b>: Current Date, custom format <code>yyyy-MM-dd</code> (→ <i>date</i>).
        </li>
        <li>
          Add <b>Text</b> with this address, replacing each <code>[…]</code> with the matching variable, then <b>Open URLs</b>:
        </li>
      </ol>
      <div className="codebox">
        <code>{url}</code>
        <button
          className="btn btn--ghost"
          onClick={() => {
            void navigator.clipboard?.writeText(url).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p>
        Run it any time (or add it as a <b>Personal Automation</b>, e.g. every evening at 9 pm). Each run replaces that
        day’s numbers, so it’s fine to run it several times a day.
      </p>
      <p className="note">
        Shortcuts opens Safari. If you also use the home-screen version of this page, turn on <b>Sync &amp; data → GitHub</b>{' '}
        so both see the same numbers. You can also type the numbers in on the Energy card.
      </p>
    </div>
  );
}

function Sync({ tracker }: { tracker: Tracker }) {
  const [c, setC] = useState<GitHubConfig>(tracker.github);
  const [usda, setUsda] = useState(() => {
    try {
      return localStorage.getItem(USDA_KEY_STORAGE) ?? '';
    } catch {
      return '';
    }
  });
  const field = (k: keyof GitHubConfig, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="field">
      <span>{label}</span>
      <input value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value.trim() })} autoCapitalize="off" autoCorrect="off" spellCheck={false} {...props} />
    </label>
  );
  const { sync } = tracker;

  return (
    <div className="settings prose">
      <h3 className="kicker">Save to GitHub</h3>
      <p>
        Your log is kept on this device and, once connected, saved as <code>{c.path || 'calories.json'}</code> in a GitHub repository —
        so it’s backed up, has full history, and every device stays in step.
      </p>
      <p className="note">
        Saved to your <b>private</b> repository <code>{c.owner || 'you'}/{c.repo || 'my-tracker-data'}</code> — only you can see it.
      </p>
      <ol>
        <li>
          On GitHub: profile picture → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new
          token.
        </li>
        <li>
          Expiration: up to a year. Repository access: <i>Only select repositories</i> → <b>{c.repo || 'my-tracker-data'}</b>.
        </li>
        <li>
          Permissions → Repository permissions → <b>Contents: Read and write</b>. Generate, copy, and paste it below. It stays in this
          browser only — do this once on each device.
        </li>
      </ol>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          tracker.setGithub(c);
        }}
      >
        <div className="field-row">
          {field('owner', 'Owner')}
          {field('repo', 'Repository')}
        </div>
        <div className="field-row">
          {field('branch', 'Branch')}
          {field('path', 'File')}
        </div>
        {field('token', 'Token', { type: 'password', placeholder: 'github_pat_…' })}
        <div className="portion__actions">
          {tracker.github.token && (
            <button type="button" className="btn btn--ghost btn--danger" onClick={() => (setC({ ...c, token: '' }), tracker.setGithub({ ...c, token: '' }))}>
              Disconnect
            </button>
          )}
          <button className="btn btn--primary" type="submit">
            {tracker.github.token ? 'Save & sync' : 'Connect'}
          </button>
        </div>
      </form>
      <p className={`note ${sync.status === 'error' ? 'note--warn' : ''}`}>
        {sync.status === 'off' && 'Not connected — saving on this device only.'}
        {sync.status === 'pending' && 'Waiting to sync…'}
        {sync.status === 'syncing' && 'Syncing…'}
        {sync.status === 'synced' && `Synced ${sync.at ? new Date(sync.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}.`}
        {sync.status === 'error' && sync.message}
      </p>

      {tracker.github.token && <OtherDevice config={tracker.github} />}

      <h3 className="kicker">Food database key</h3>
      <p>
        Searches use USDA FoodData Central’s shared demo key, which is limited per hour. A free personal key from{' '}
        <a href="https://api.data.gov/signup/" target="_blank" rel="noreferrer">
          api.data.gov
        </a>{' '}
        removes the limit.
      </p>
      <div className="field-row field-row--end">
        <label className="field">
          <span>USDA API key</span>
          <input value={usda} onChange={(e) => setUsda(e.target.value.trim())} placeholder="DEMO_KEY" autoCapitalize="off" spellCheck={false} />
        </label>
        <button
          className="btn btn--ghost"
          onClick={() => {
            try {
              if (usda) localStorage.setItem(USDA_KEY_STORAGE, usda);
              else localStorage.removeItem(USDA_KEY_STORAGE);
            } catch {
              /* ignore */
            }
          }}
        >
          Save key
        </button>
      </div>

      <h3 className="kicker">Backup</h3>
      <div className="portion__actions portion__actions--start">
        <button className="btn btn--ghost" onClick={() => download(tracker.data)}>
          Download JSON
        </button>
        <label className="btn btn--ghost">
          Import JSON
          <input
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const parsed = JSON.parse(await f.text()) as TrackerData;
                if (confirm('Replace everything on this device with this file?')) tracker.actions.replaceAll(parsed);
              } catch {
                alert('That file isn’t a tracker backup.');
              }
            }}
          />
        </label>
      </div>
    </div>
  );
}

function download(d: TrackerData) {
  const blob = new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'calories.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Connect another phone or computer without making a second token. */
function OtherDevice({ config }: { config: GitHubConfig }) {
  const [done, setDone] = useState<string>();
  const link = setupLink(config);
  const flash = (t: string) => {
    setDone(t);
    window.setTimeout(() => setDone(undefined), 2000);
  };
  return (
    <>
      <h3 className="kicker">Set up another device</h3>
      <p>
        Open this link on your other phone, tablet or computer and it connects to the same log — no second token needed. If
        you use the home-screen app there, open the link in Safari first, then add it to the Home Screen from that page.
      </p>
      <div className="portion__actions portion__actions--start">
        {typeof navigator.share === 'function' && (
          <button type="button" className="btn btn--primary" onClick={() => void navigator.share({ title: 'Calorie Tracker setup', url: link }).catch(() => {})}>
            Share link (AirDrop, Messages…)
          </button>
        )}
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => void navigator.clipboard?.writeText(link).then(() => flash('Copied'), () => flash('Couldn’t copy'))}
        >
          {done ?? 'Copy link'}
        </button>
      </div>
      <p className="note note--warn">The link contains your access key. Only send it to yourself — treat it like a password.</p>
    </>
  );
}
