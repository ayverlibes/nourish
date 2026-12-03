import type { TrackerData } from './types';

/**
 * Saves the tracker as one JSON file in a GitHub repository, through the GitHub REST API, using a
 * fine-grained personal access token that only lives in this browser (never in the file or the repo).
 */

export interface GitHubConfig {
  owner: string;
  repo: string;
  branch: string;
  path: string;
  token: string;
}

const KEY = 'nourish:github:v1';

/** The private repository the tracker data lives in (the site itself is public, the data isn't). */
const DATA_REPO = 'my-tracker-data';

/** On username.github.io/… the owner is the GitHub username. */
function guessOwner(): string {
  return location.hostname.match(/^([^.]+)\.github\.io$/i)?.[1] ?? '';
}

export function loadGitHubConfig(): GitHubConfig {
  const base: GitHubConfig = { owner: guessOwner(), repo: DATA_REPO, branch: 'main', path: 'calories.json', token: '' };
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...base, ...(JSON.parse(raw) as Partial<GitHubConfig>) } : base;
  } catch {
    return base;
  }
}

export function saveGitHubConfig(c: GitHubConfig) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* private mode */
  }
}

/**
 * A link that connects another device in one tap: it carries the same settings, token included, in the
 * part of the address after "#", which browsers never send to any server. Treat it like a password.
 */
export function setupLink(c: GitHubConfig): string {
  const payload = btoa(JSON.stringify({ o: c.owner, r: c.repo, b: c.branch, p: c.path, t: c.token }));
  return `${location.origin}${location.pathname}#connect=${encodeURIComponent(payload)}`;
}

/** If the page was opened with a setup link, save its settings and tidy the address. Returns true if it did. */
export function importSetupLink(): boolean {
  const m = location.hash.match(/^#connect=(.+)$/);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const d = JSON.parse(atob(decodeURIComponent(m[1]))) as { o: string; r: string; b: string; p: string; t: string };
    if (!d.t || !d.o || !d.r) return false;
    saveGitHubConfig({ owner: d.o, repo: d.r, branch: d.b || 'main', path: d.p || 'calories.json', token: d.t });
    return true;
  } catch {
    return false;
  }
}

export function isConfigured(c: GitHubConfig): boolean {
  return !!(c.owner && c.repo && c.branch && c.path && c.token);
}

function encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function decode(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function api(c: GitHubConfig, path: string) {
  return `https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}${path}`;
}

function headers(c: GitHubConfig): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${c.token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export class GitHubError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function explain(status: number, fallback: string): string {
  if (status === 401) return 'GitHub rejected the token (expired or mistyped).';
  if (status === 403) return 'The token can’t write to this repository — give it “Contents: Read and write”.';
  if (status === 404) return 'Repository or branch not found (or the token can’t see it).';
  return fallback;
}

export interface Remote {
  data: TrackerData | null;
  sha?: string;
}

export async function pull(c: GitHubConfig): Promise<Remote> {
  const filePath = c.path.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(api(c, `/contents/${filePath}?ref=${encodeURIComponent(c.branch)}`), { headers: headers(c), cache: 'no-store' });
  if (res.status === 404) {
    // no file yet is fine, as long as the repo itself is reachable
    const repo = await fetch(api(c, ''), { headers: headers(c), cache: 'no-store' });
    if (!repo.ok) throw new GitHubError(explain(repo.status, `GitHub error ${repo.status}`), repo.status);
    return { data: null };
  }
  if (!res.ok) throw new GitHubError(explain(res.status, `GitHub error ${res.status}`), res.status);
  const meta = (await res.json()) as { sha: string; content?: string; encoding?: string };
  let text: string;
  if (meta.content && meta.encoding === 'base64') {
    text = decode(meta.content);
  } else {
    // files over 1 MB come without content: read the blob instead
    const blob = await fetch(api(c, `/git/blobs/${meta.sha}`), { headers: headers(c), cache: 'no-store' });
    if (!blob.ok) throw new GitHubError(explain(blob.status, `GitHub error ${blob.status}`), blob.status);
    text = decode(((await blob.json()) as { content: string }).content);
  }
  return { data: JSON.parse(text) as TrackerData, sha: meta.sha };
}

export async function push(c: GitHubConfig, data: TrackerData, sha: string | undefined, message: string): Promise<string> {
  const filePath = c.path.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(api(c, `/contents/${filePath}`), {
    method: 'PUT',
    headers: { ...headers(c), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      content: encode(JSON.stringify(data, null, 1) + '\n'),
      branch: c.branch,
      ...(sha ? { sha } : {}),
    }),
  });
  if (!res.ok) throw new GitHubError(explain(res.status, `GitHub error ${res.status}`), res.status);
  const out = (await res.json()) as { content: { sha: string } };
  return out.content.sha;
}
