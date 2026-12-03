import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GitHubError, isConfigured, loadGitHubConfig, pull, push, saveGitHubConfig, type GitHubConfig } from './github';
import { DEFAULT_TARGETS, round, scale } from './nutrients';
import type { Entry, Food, FoodCandidate, HealthDay, Settings, TrackerData } from './types';

const KEY = 'nourish:data:v1';

export function uid(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function foodToCandidate(f: Food): FoodCandidate {
  return { key: f.id, name: f.name, brand: f.brand, source: f.source, servingLabel: f.servingLabel, servingGrams: f.servingGrams, perServing: f.perServing };
}

/** Where an entry sits within its meal: a position you set by reordering, otherwise when it was logged. */
export const orderKey = (e: Entry) => e.position ?? e.createdAt;

export function emptyData(): TrackerData {
  return {
    version: 1,
    settings: { targets: { ...DEFAULT_TARGETS }, profile: {}, updatedAt: 0 },
    foods: [],
    entries: [],
    health: [],
  };
}

function normalize(d: Partial<TrackerData> | null | undefined): TrackerData {
  const base = emptyData();
  if (!d) return base;
  // one-time move from the old 50 g sugar default to the 36 g limit (a limit you chose yourself is kept)
  const sugar = d.settings?.targets?.sugar;
  const migrateSugar = !d.settings?.sugar36 && (sugar == null || sugar === 50);
  const result: TrackerData = {
    version: 1,
    settings: {
      targets: { ...base.settings.targets, ...(d.settings?.targets ?? {}) },
      profile: { ...(d.settings?.profile ?? {}) },
      budget: d.settings?.budget === 'goal' ? 'goal' : 'projected',
      deficit: d.settings?.deficit ?? 0,
      sugar36: true,
      updatedAt: d.settings?.updatedAt ?? 0,
    },
    foods: Array.isArray(d.foods) ? d.foods : [],
    entries: Array.isArray(d.entries) ? d.entries : [],
    health: Array.isArray(d.health) ? d.health : [],
  };
  if (migrateSugar) result.settings.targets.sugar = 36;
  return result;
}

function loadLocal(): TrackerData {
  try {
    const raw = localStorage.getItem(KEY);
    return normalize(raw ? (JSON.parse(raw) as TrackerData) : null);
  } catch {
    return emptyData();
  }
}

function saveLocal(d: TrackerData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* storage full or private mode: GitHub sync (if on) still has it */
  }
}

/** Union by id; the most recently updated copy wins (deletions are kept as tombstones so they sync). */
function mergeBy<T extends { updatedAt: number }>(a: T[], b: T[], id: (x: T) => string): T[] {
  const map = new Map<string, T>();
  for (const x of a) map.set(id(x), x);
  for (const x of b) {
    const cur = map.get(id(x));
    if (!cur || x.updatedAt > cur.updatedAt) map.set(id(x), x);
  }
  return [...map.values()];
}

export function merge(local: TrackerData, remote: TrackerData): TrackerData {
  const r = normalize(remote);
  return {
    version: 1,
    settings: r.settings.updatedAt > local.settings.updatedAt ? r.settings : local.settings,
    foods: mergeBy(local.foods, r.foods, (f) => f.id),
    entries: mergeBy(local.entries, r.entries, (e) => e.id),
    health: mergeBy(local.health, r.health, (h) => h.date),
  };
}

function stable(d: TrackerData): string {
  const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify({
    ...d,
    foods: byId(d.foods),
    entries: byId(d.entries),
    health: [...d.health].sort((a, b) => a.date.localeCompare(b.date)),
  });
}

export type SyncStatus = 'off' | 'pending' | 'syncing' | 'synced' | 'error';
export interface SyncState {
  status: SyncStatus;
  message?: string;
  at?: number;
}

export function useTracker() {
  const [data, setData] = useState<TrackerData>(loadLocal);
  const [github, setGithubState] = useState<GitHubConfig>(loadGitHubConfig);
  const [sync, setSync] = useState<SyncState>(() => ({ status: isConfigured(loadGitHubConfig()) ? 'pending' : 'off' }));

  const dataRef = useRef(data);
  dataRef.current = data;
  const ghRef = useRef(github);
  ghRef.current = github;
  const inflight = useRef(false);
  const again = useRef(false);
  const timer = useRef<number>();

  useEffect(() => saveLocal(data), [data]);

  const syncNow = useCallback(async () => {
    const gh = ghRef.current;
    if (!isConfigured(gh)) {
      setSync({ status: 'off' });
      return;
    }
    if (inflight.current) {
      again.current = true;
      return;
    }
    inflight.current = true;
    setSync((s) => ({ ...s, status: 'syncing' }));
    try {
      for (let attempt = 0; ; attempt++) {
        const remote = await pull(gh);
        const merged = remote.data ? merge(dataRef.current, remote.data) : dataRef.current;
        if (stable(merged) !== stable(dataRef.current)) {
          dataRef.current = merged;
          setData((cur) => merge(cur, merged));
        }
        if (remote.data && stable(normalize(remote.data)) === stable(merged)) break;
        try {
          const n = merged.entries.filter((e) => !e.deleted).length;
          await push(gh, merged, remote.sha, `Update calorie log (${n} entries)`);
          break;
        } catch (e) {
          // someone else (another device) saved in between: pull again and re-merge
          if (e instanceof GitHubError && (e.status === 409 || e.status === 422) && attempt < 3) continue;
          throw e;
        }
      }
      setSync({ status: 'synced', at: Date.now() });
    } catch (e) {
      setSync({ status: 'error', message: e instanceof Error ? e.message : String(e) });
    } finally {
      inflight.current = false;
      if (again.current) {
        again.current = false;
        void syncNow();
      }
    }
  }, []);

  const scheduleSync = useCallback(() => {
    if (!isConfigured(ghRef.current)) return;
    setSync((s) => ({ ...s, status: s.status === 'syncing' ? 'syncing' : 'pending' }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      void syncNow();
    }, 2000);
  }, [syncNow]);

  // Pull on open, when the app comes back to the foreground, and every minute while it's on screen (another
  // device may have logged). When it goes to the background, save anything still waiting right away:
  // iPhone may close a home-screen app before the usual 2-second delay is up.
  useEffect(() => {
    void syncNow();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void syncNow();
      else if (timer.current) {
        window.clearTimeout(timer.current);
        timer.current = undefined;
        void syncNow();
      }
    };
    const every = window.setInterval(() => document.visibilityState === 'visible' && void syncNow(), 60_000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', onVisible);
    return () => {
      window.clearInterval(every);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', onVisible);
    };
  }, [syncNow]);

  const mutate = useCallback(
    (fn: (d: TrackerData) => TrackerData) => {
      setData((d) => {
        const next = fn(d);
        dataRef.current = next;
        return next;
      });
      scheduleSync();
    },
    [scheduleSync]
  );

  const actions = useMemo(
    () => ({
      /** Log a food and remember it in "My foods". */
      logFood(c: FoodCandidate, entry: Omit<Entry, 'id' | 'createdAt' | 'updatedAt' | 'foodId' | 'name'>) {
        const now = Date.now();
        mutate((d) => {
          const existing = d.foods.find((f) => f.id === c.key);
          const food: Food = existing
            ? { ...existing, deleted: false, uses: existing.uses + 1, lastUsed: entry.date, updatedAt: now }
            : {
                id: c.key,
                name: c.name,
                brand: c.brand,
                source: c.source,
                servingLabel: c.servingLabel,
                servingGrams: c.servingGrams,
                perServing: c.perServing,
                uses: 1,
                lastUsed: entry.date,
                updatedAt: now,
              };
          const e: Entry = { ...entry, id: uid(), foodId: c.key, name: c.brand ? `${c.name} · ${c.brand}` : c.name, createdAt: now, updatedAt: now };
          return { ...d, foods: [...d.foods.filter((f) => f.id !== food.id), food], entries: [...d.entries, e] };
        });
      },
      /** Copy earlier entries (e.g. last Monday's breakfast) onto another day and meal. */
      repeatEntries(source: Entry[], date: string, meal: Entry['meal']) {
        const now = Date.now();
        mutate((d) => ({
          ...d,
          entries: [...d.entries, ...source.map((e, i) => ({ ...e, id: uid(), date, meal, deleted: false, createdAt: now + i, updatedAt: now + i }))],
          foods: d.foods.map((f) => {
            const n = source.filter((e) => e.foodId === f.id).length;
            return n ? { ...f, uses: f.uses + n, lastUsed: date, updatedAt: now } : f;
          }),
        }));
      },
      /** Put a meal's entries in this order (drag to reorder). */
      setOrder(ordered: Entry[]) {
        const now = Date.now();
        const pos = new Map(ordered.map((e, i) => [e.id, i]));
        mutate((d) => ({ ...d, entries: d.entries.map((e) => (pos.has(e.id) ? { ...e, position: pos.get(e.id)!, updatedAt: now } : e)) }));
      },
      /** Swap two entries' places within a meal (reordering with the arrows). */
      swapEntries(a: Entry, b: Entry) {
        const now = Date.now();
        const ka = orderKey(a);
        let kb = orderKey(b);
        if (ka === kb) kb = ka + 1;
        mutate((d) => ({
          ...d,
          entries: d.entries.map((e) => (e.id === a.id ? { ...e, position: kb, updatedAt: now } : e.id === b.id ? { ...e, position: ka, updatedAt: now } : e)),
        }));
      },
      updateEntry(id: string, patch: Partial<Entry>) {
        mutate((d) => ({ ...d, entries: d.entries.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: Date.now() } : e)) }));
      },
      deleteEntry(id: string) {
        mutate((d) => ({ ...d, entries: d.entries.map((e) => (e.id === id ? { ...e, deleted: true, updatedAt: Date.now() } : e)) }));
      },
      restoreEntry(id: string) {
        mutate((d) => ({ ...d, entries: d.entries.map((e) => (e.id === id ? { ...e, deleted: false, updatedAt: Date.now() } : e)) }));
      },
      /**
       * Change a saved food's name, serving or nutrition. With `updateEntries`, entries already logged
       * with it are recalculated for their amounts (and renamed) too.
       */
      editFood(id: string, c: FoodCandidate, updateEntries: boolean) {
        const now = Date.now();
        const label = (e: Entry) =>
          e.unit === 'g' ? e.amountLabel : e.qty === 1 ? c.servingLabel : `${round(e.qty, 2)} × ${c.servingLabel}`;
        mutate((d) => ({
          ...d,
          foods: d.foods.map((f) =>
            f.id === id
              ? { ...f, name: c.name, brand: c.brand, servingLabel: c.servingLabel, servingGrams: c.servingGrams, perServing: c.perServing, updatedAt: now }
              : f
          ),
          entries: updateEntries
            ? d.entries.map((e) =>
                e.foodId === id && !e.deleted
                  ? {
                      ...e,
                      name: c.brand ? `${c.name} · ${c.brand}` : c.name,
                      nutrients: scale(c.perServing, e.unit === 'serving' ? e.qty : e.qty / (c.servingGrams || 100)),
                      amountLabel: label(e),
                      updatedAt: now,
                    }
                  : e
              )
            : d.entries,
        }));
      },
      updateFood(id: string, patch: Partial<Food>) {
        mutate((d) => ({ ...d, foods: d.foods.map((f) => (f.id === id ? { ...f, ...patch, updatedAt: Date.now() } : f)) }));
      },
      forgetFood(id: string) {
        mutate((d) => ({ ...d, foods: d.foods.map((f) => (f.id === id ? { ...f, deleted: true, updatedAt: Date.now() } : f)) }));
      },
      setHealth(day: Omit<HealthDay, 'updatedAt'>) {
        mutate((d) => ({ ...d, health: [...d.health.filter((h) => h.date !== day.date), { ...day, updatedAt: Date.now() }] }));
      },
      setSettings(s: Omit<Settings, 'updatedAt'>) {
        mutate((d) => ({ ...d, settings: { ...s, updatedAt: Date.now() } }));
      },
      replaceAll(next: TrackerData) {
        mutate(() => normalize(next));
      },
    }),
    [mutate]
  );

  const setGithub = useCallback(
    (c: GitHubConfig) => {
      saveGitHubConfig(c);
      ghRef.current = c;
      setGithubState(c);
      void syncNow();
    },
    [syncNow]
  );

  const view = useMemo(
    () => ({
      foods: data.foods.filter((f) => !f.deleted),
      entries: data.entries.filter((e) => !e.deleted),
      health: data.health,
      settings: data.settings,
    }),
    [data]
  );

  return { data, view, actions, github, setGithub, sync, syncNow };
}

export type Tracker = ReturnType<typeof useTracker>;
