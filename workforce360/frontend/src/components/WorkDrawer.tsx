import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, fmtDay, fmtHours, fmtTime } from '../api';
import { useAuth } from '../auth';
import { WORK } from '../theme';
import type { Mode, RegRow } from './Register';
import { ErrorNote, Label, StatusPill, WorkPill } from './ui';

/** Side panel for one person on one day: attendance, leave, work assignment and the comment thread. */
export function WorkDrawer({ row, mode, onClose, onSaved }: { row: RegRow; mode: Mode; onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth(); const tz = user!.timezone;
  const canAssign = mode !== 'self'; // the server also checks this
  const [assignment, setAssignment] = useState(row.assignment);
  const [status, setStatus] = useState(row.workStatus ?? 'not_started');
  const [text, setText] = useState(''); const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);

  // Like Modal: Escape closes, background scroll locks, focus moves in and
  // returns to the row that opened the drawer.
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; before?.focus?.(); };
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(''); setOk(''); setBusy(true);
    try {
      const body: Record<string, unknown> = { user: row.user.id, date: row.date };
      if (canAssign && assignment.trim() !== row.assignment) body.assignment = assignment.trim();
      if (status !== (row.workStatus ?? 'not_started') && (assignment.trim() || row.assignment)) body.status = status;
      if (Object.keys(body).length === 2) { setOk('Nothing has changed.'); setBusy(false); return; }
      await api('/work', { method: 'PUT', body }); setOk('Saved.'); onSaved();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Failed'); }
    setBusy(false);
  }
  async function comment(e: FormEvent) {
    e.preventDefault(); if (!text.trim()) return; setErr(''); setBusy(true);
    try { await api('/work/comment', { method: 'POST', body: { user: row.user.id, date: row.date, text } }); setText(''); onSaved(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Failed'); }
    setBusy(false);
  }
  const Fact = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex justify-between gap-4 py-2 border-b border-line text-sm"><span className="text-slate">{k}</span><span className="text-right font-medium">{v}</span></div>;

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={`${row.user.name}, ${row.date}`}>
      <button className="absolute inset-0 bg-ink/40 fade" aria-label="Close" onClick={onClose} />
      <div ref={panel} tabIndex={-1} className="relative w-full max-w-md bg-white h-full overflow-y-auto shadow-2xl slide-in outline-none">
        <div className="sticky top-0 bg-white border-b border-line p-4 flex items-start justify-between gap-3 z-10">
          <div><h2 className="text-lg font-semibold">{row.user.name}</h2><p className="text-sm text-slate">{fmtDay(row.date)}{row.user.team && ` · ${row.user.team.name}`}</p></div>
          <button className="btn btn-ghost !px-3 !py-1.5" onClick={onClose}>Close</button>
        </div>
        <div className="p-4 space-y-6">
          <section><h3 className="font-semibold mb-1">Attendance</h3>
            <Fact k="Status" v={<StatusPill status={row.status} />} />
            <Fact k="In / Out" v={row.checkIn ? `${fmtTime(row.checkIn, tz)} to ${row.open ? 'open' : fmtTime(row.checkOut, tz) || '–'}` : '–'} />
            <Fact k="Working hours" v={row.open ? 'In progress' : row.workedMinutes ? fmtHours(row.workedMinutes) : '–'} />
            {row.lateMinutes > 0 && <Fact k="Late by" v={`${row.lateMinutes} minutes`} />}
            <Fact k="Leave" v={row.leave ? `${row.leave.status}, ${row.leave.type}${row.leave.halfDay ? ' (half day)' : ''}` : 'None'} />
            {row.leave && <Fact k="Reason" v={row.leave.reason} />}
          </section>

          <form onSubmit={save} className="space-y-3">
            <h3 className="font-semibold">Work</h3>
            {canAssign ? <Label text="Work assignment"><textarea className="field" rows={3} maxLength={500} placeholder="What should this person work on today?" value={assignment} onChange={(e) => setAssignment(e.target.value)} /></Label>
              : <div><p className="text-sm font-medium text-slate-700 mb-1">Work assignment</p><p className="text-sm rounded-lg bg-slate-50 p-3">{row.assignment || 'Nothing assigned for this day.'}</p></div>}
            {row.assignedBy && <p className="text-xs text-slate">Assigned by {row.assignedBy}</p>}
            <Label text="Work status"><select className="field" value={status} onChange={(e) => setStatus(e.target.value)} disabled={!assignment.trim() && !row.assignment}>{Object.entries(WORK).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Label>
            <div className="flex items-center gap-3"><button className="btn btn-primary" disabled={busy}>Save work</button>{ok && <span className="text-sm text-teal">{ok}</span>}{row.workStatus && <WorkPill status={row.workStatus} />}</div>
          </form>

          <section><h3 className="font-semibold mb-2">Comments ({row.comments.length})</h3>
            {row.comments.length === 0 && <p className="text-sm text-slate mb-3">No comments yet.</p>}
            <ul className="space-y-2 mb-3">{row.comments.map((c, i) => (
              <li key={i} className="rounded-lg bg-slate-50 p-3 text-sm"><div className="flex justify-between gap-2 text-xs text-slate mb-0.5"><b className="text-ink">{c.byName}</b><time>{new Date(c.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })}</time></div>{c.text}</li>))}</ul>
            <form onSubmit={comment} className="flex gap-2"><input className="field" placeholder="Add a comment" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} aria-label="New comment" /><button className="btn btn-dark" disabled={busy || !text.trim()}>Post</button></form>
          </section>
          <ErrorNote message={err} />
        </div>
      </div>
    </div>
  );
}
