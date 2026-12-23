export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

// GET responses are de-duplicated while in flight (React StrictMode and
// overlapping polls otherwise fire the same request twice), and callers may
// cache a GET briefly (e.g. /dashboard, which Login prefetches and several
// pages read). Any mutation clears the cache, so data never stays stale
// after a write.
const inflight = new Map<string, Promise<any>>();
const cache = new Map<string, { at: number; ttl: number; val: any }>();
// Bumped on every mutation. A GET that started before a mutation must not
// write its (now stale) result into the cache when it eventually resolves.
let generation = 0;

/** Dispatched when the server says the session is gone (401). AuthProvider
 *  listens and sends the user back to Login instead of leaving a zombie UI
 *  where every page silently fails against stale data. */
export const SESSION_EXPIRED_EVENT = 'wf:session-expired';

async function request<T>(path: string, opts: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method ?? 'GET',
      credentials: 'same-origin',
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your internet connection and try again.');
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 && path !== '/auth/me' && path !== '/auth/login') {
    cache.clear();
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  if (!res.ok) throw new ApiError(res.status, data?.message || (res.status >= 500 ? 'The server had a problem. Please try again.' : 'Something went wrong'));
  // A healthy reply is always JSON. Anything else means the API address is wrong or the server is starting up.
  if (data === null || typeof data !== 'object') throw new ApiError(502, 'The server sent an unexpected reply. Please try again in a moment.');
  return data as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; cacheTtl?: number } = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  if (method !== 'GET') {
    generation += 1;
    cache.clear();
    // Drop in-flight GET promises too: a GET that started before this write
    // must not be handed to a caller asking for data after the write.
    inflight.clear();
    try {
      return await request<T>(path, opts);
    } finally {
      // A GET that started during the mutation may still resolve afterwards;
      // bumping again stops it being cached as if it were post-mutation data.
      generation += 1;
      cache.clear();
      inflight.clear();
    }
  }
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.val as T;
  const pending = inflight.get(path);
  if (pending) return pending;
  const startedAtGeneration = generation;
  // Identity-checked cleanup: an older pre-mutation promise must not delete a
  // newer request stored under the same path when it finally settles.
  let p!: Promise<T>;
  p = (async () => {
    try {
      return await request<T>(path, opts);
    } catch (e) {
      // The free backend sleeps and wakes over ~30s; a GET that fails while it
      // wakes (network drop or proxy 502/503/504) usually succeeds on retry,
      // by which time the server is awake. Retrying once also stops a
      // transient wake-up failure from bouncing a signed-in user to Login.
      if (e instanceof ApiError && (e.status === 0 || e.status === 502 || e.status === 503 || e.status === 504)) {
        await sleep(2000);
        return request<T>(path, opts);
      }
      throw e;
    }
  })()
    .then((v) => {
      if (opts.cacheTtl && generation === startedAtGeneration) cache.set(path, { at: Date.now(), ttl: opts.cacheTtl, val: v });
      return v;
    })
    .finally(() => {
      if (inflight.get(path) === p) inflight.delete(path);
    });
  inflight.set(path, p);
  return p;
}

/** Treats a missing or malformed list from the server as empty, so a page never crashes on it. */
export const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export async function download(path: string, filename: string) {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your internet connection and try again.');
  }
  if (res.status === 401) {
    cache.clear();
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.message || 'Download failed');
  }
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking synchronously can cancel the download in some browsers before it starts.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type Me = {
  id: string; name: string; email: string; role: 'admin' | 'team_head' | 'employee';
  designation?: string; mustChangePassword: boolean; canApproveLeave: boolean;
  headedTeam: { id: string; name: string } | null; shift: { name: string; startTime: string; endTime: string }; timezone: string;
};

export const roleLabel = { admin: 'Admin', team_head: 'Team head', employee: 'Employee' } as const;
export const fmtTime = (iso?: string | null, tz?: string) =>
  iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }) : '';
export const fmtHours = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
export const isoToday = () => new Date().toLocaleDateString('en-CA');

export const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
