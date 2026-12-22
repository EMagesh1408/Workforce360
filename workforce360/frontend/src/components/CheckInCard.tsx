import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, fmtHours, fmtTime } from '../api';
import { useAuth } from '../auth';
import { ErrorNote } from './ui';
import { Icon } from './icons';

type Rec = { checkIn?: string; checkOut: string | null; workedMinutes: number; lateMinutes: number; status: string };

export function CheckInCard({ onChange }: { onChange?: () => void }) {
  const { user } = useAuth(); const me = user!;
  const [s, setS] = useState<{ record: Rec | null; canCheckIn: boolean; canCheckOut: boolean }>();
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(() => { api('/attendance/today').then((r) => { setS(r); setErr(''); }).catch((e) => setErr(e.message)); }, []);
  useEffect(load, [load]);
  async function act(path: string) {
    if (busy) return; // a double tap must not fire check-in/check-out twice
    setErr(''); setBusy(true);
    try { await api(path, { method: 'POST' }); load(); onChange?.(); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Failed'); }
    finally { setBusy(false); }
  }
  const r = s?.record;
  const absent = r?.status === 'absent';
  return (
    <div className="card p-4 sm:p-5 flex flex-wrap items-center gap-4 justify-between border-l-4 border-l-teal">
      <div>
        <p className="text-xs text-slate">Today · shift {me.shift.startTime} to {me.shift.endTime}</p>
        <p className="text-xl font-semibold mt-0.5">
          {!s ? 'Loading…' : absent ? 'Marked absent today' : r ? (r.checkOut ? `Done: ${fmtHours(r.workedMinutes)} worked` : `Checked in at ${fmtTime(r.checkIn, me.timezone)}`) : 'Not checked in yet'}
        </p>
        {r && r.lateMinutes > 0 && !absent && <p className="text-brass-dark text-sm">{r.lateMinutes} minutes late</p>}
        <ErrorNote message={err} />
      </div>
      {s?.canCheckIn && <button className="btn btn-primary !px-5 !py-2.5" disabled={busy} onClick={() => act('/attendance/check-in')}><Icon name="sun" />{busy ? '…' : 'Check in'}</button>}
      {s?.canCheckOut && <button className="btn btn-dark !px-5 !py-2.5" disabled={busy} onClick={() => act('/attendance/check-out')}><Icon name="out" />{busy ? '…' : 'Check out'}</button>}
    </div>
  );
}
