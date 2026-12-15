export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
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
  if (!res.ok) throw new ApiError(res.status, data?.message || (res.status >= 500 ? 'The server had a problem. Please try again.' : 'Something went wrong'));
  // A healthy reply is always JSON. Anything else means the API address is wrong or the server is starting up.
  if (data === null || typeof data !== 'object') throw new ApiError(502, 'The server sent an unexpected reply. Please try again in a moment.');
  return data as T;
}

/** Treats a missing or malformed list from the server as empty, so a page never crashes on it. */
export const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export async function download(path: string, filename: string) {
  const res = await fetch(`/api${path}`, { credentials: 'same-origin' });
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))).message || 'Download failed');
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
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
