import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, download, fmtDay, fmtHours, fmtTime, isoToday } from '../api';
import { useAuth } from '../auth';
import { Badge, Card, Empty, ErrorNote, Label, StatusPill, WorkPill } from './ui';
import { WorkDrawer } from './WorkDrawer';
import { Icon } from './icons';

export type RegRow = {
  key: string; date: string; checkIn: string | null; checkOut: string | null; open: boolean; workedMinutes: number; lateMinutes: number; status: string;
  user: { id: string; name: string; team: { id: string; name: string; color: string } | null };
  leave: null | { status: string; type: string; reason: string; halfDay: boolean };
  assignment: string; assignedBy: string | null; workStatus: string | null; comments: { byName: string; text: string; at: string }[];
};
/** admin: every column. team: the team head's view. self: an employee's own days. */
export type Mode = 'admin' | 'team' | 'self';

const leaveTone = { approved: 'info', pending: 'warn', rejected: 'bad' } as const;
const LeaveCell = ({ r }: { r: RegRow }) => r.leave ? <div><Badge tone={leaveTone[r.leave.status as keyof typeof leaveTone] ?? 'neutral'}>{r.leave.status[0].toUpperCase() + r.leave.status.slice(1)}</Badge><p className="text-xs text-slate mt-0.5 capitalize">{r.leave.type}{r.leave.halfDay ? ', half day' : ''}</p></div> : <span className="text-slate">None</span>;
const Time = ({ r, tz }: { r: RegRow; tz: string }) => r.checkIn ? <div><b className="font-medium">{fmtTime(r.checkIn, tz)}</b> <span className="text-slate">to</span> {r.open ? <span className="text-brass-dark font-medium">open</span> : <b className="font-medium">{fmtTime(r.checkOut, tz) || '–'}</b>}</div> : <span className="text-slate">–</span>;
const Comments = ({ r }: { r: RegRow }) => r.comments.length ? <div className="max-w-[16rem]"><p className="line-clamp-2"><b className="font-medium">{(r.comments.at(-1)!.byName || '').split(' ')[0] || 'Someone'}:</b> {r.comments.at(-1)!.text}</p>{r.comments.length > 1 && <p className="text-xs text-slate">+{r.comments.length - 1} more</p>}</div> : <span className="text-slate">None</span>;
const Assignment = ({ r }: { r: RegRow }) => r.assignment ? <div className="max-w-[16rem]"><p className="line-clamp-2">{r.assignment}</p>{r.workStatus && <div className="mt-1"><WorkPill status={r.workStatus} /></div>}</div> : <span className="text-slate">Not assigned</span>;
const Hours = ({ r }: { r: RegRow }) => r.open ? <span className="text-slate">In progress</span> : r.workedMinutes ? <b className="font-medium">{fmtHours(r.workedMinutes)}</b> : <span className="text-slate">–</span>;
const Person = ({ r }: { r: RegRow }) => <div className="flex items-center gap-2.5"><span className="size-8 rounded-full grid place-items-center text-xs font-semibold text-white shrink-0" style={{ background: r.user.team?.color ?? '#767B9B' }}>{r.user.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span><b className="font-medium">{r.user.name}</b></div>;

export function Register({ mode, teams = [], reload, lockTeam }: { mode: Mode; teams?: { id: string; name: string }[]; reload?: () => void; lockTeam?: string }) {
  const { user } = useAuth(); const tz = user!.timezone;
  const [f, setF] = useState({ from: isoToday(), to: isoToday(), team: lockTeam ?? '', q: '', status: '' });
  const [rows, setRows] = useState<RegRow[]>([]); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  const seq = useRef(0);
  const load = useCallback(() => {
    const mine = ++seq.current;
    const qs = new URLSearchParams({ from: f.from, to: f.to });
    if (f.team) qs.set('team', f.team);
    setLoading(true);
    // Ignore stale responses: changing dates quickly can otherwise show the
    // previous range's rows under the new range's heading.
    api<{ rows: RegRow[] }>(`/work/register?${qs}`)
      .then((r) => { if (seq.current === mine) { setRows(r.rows); setErr(''); } })
      .catch((e) => { if (seq.current === mine) setErr(e.message); })
      .finally(() => { if (seq.current === mine) setLoading(false); });
  }, [f.from, f.to, f.team]);
  useEffect(load, [load]);

  const shown = useMemo(() => rows.filter((r) => (!f.q || r.user.name.toLowerCase().includes(f.q.toLowerCase())) && (!f.status || (f.status === 'leave' ? r.leave : f.status === 'work' ? r.assignment : r.status === f.status))), [rows, f.q, f.status]);
  const selected = shown.find((r) => r.key === open) ?? rows.find((r) => r.key === open) ?? null;
  const single = f.from === f.to;
  const exportAs = (format: string) => download(`/reports/register?from=${f.from}&to=${f.to}&format=${format}${f.team ? `&team=${f.team}` : ''}`, `daily-register-${f.from}-to-${f.to}.${format}`).catch((e) => setErr(e.message));
  const shift = (days: number) => { const d = new Date(`${f.from}T00:00:00`); d.setDate(d.getDate() + days); const v = d.toLocaleDateString('en-CA'); setF({ ...f, from: v, to: v }); };
  const cols = mode === 'admin' ? 9 : mode === 'team' ? 8 : 6;

  return (
    <Card className="!p-0 overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-line">
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <div><h2 className="text-lg font-semibold">{mode === 'admin' ? 'Daily register' : mode === 'team' ? 'Team register' : 'My work and attendance'}</h2>
            <p className="text-xs text-slate">{single ? fmtDay(f.from) : `${fmtDay(f.from)} to ${fmtDay(f.to)}`} · {shown.length} {shown.length === 1 ? 'row' : 'rows'}. Select a row to open work, comments and details.</p></div>
          {mode !== 'self' && <div className="w-full sm:w-auto sm:ml-auto grid grid-cols-3 sm:flex gap-2">{(['csv', 'xlsx', 'pdf'] as const).map((x) => <button key={x} className="btn btn-ghost !py-1.5 !px-2 sm:!px-4" onClick={() => exportAs(x)}><Icon name="chart" size={14} />{x === 'xlsx' ? 'Excel' : x.toUpperCase()}</button>)}</div>}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3 items-end">
          <Label text="From"><input className="field" type="date" max={f.to} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: f.to < e.target.value ? e.target.value : f.to })} /></Label>
          <Label text="To"><input className="field" type="date" min={f.from} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Label>
          {mode === 'admin' && !lockTeam && <Label text="Team"><select className="field" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}><option value="">All teams</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Label>}
          {mode !== 'self' && <Label text="Search name"><input className="field" placeholder="Name" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Label>}
          <Label text="Show"><select className="field" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            <option value="">Everything</option><option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option><option value="not_in">Not in yet</option><option value="leave">Has leave</option><option value="work">Has work assigned</option></select></Label>
          <div className="col-span-full sm:col-span-1 grid grid-cols-[3rem_1fr_3rem] sm:flex gap-2"><button className="btn btn-ghost" onClick={() => shift(-1)} aria-label="Previous day">‹</button><button className="btn btn-ghost" onClick={() => setF({ ...f, from: isoToday(), to: isoToday() })}>Today</button><button className="btn btn-ghost" onClick={() => shift(1)} aria-label="Next day">›</button></div>
        </div>
        <div className="mt-3"><ErrorNote message={err} /></div>
      </div>

      <div className="hidden md:block table-wrap max-h-[640px] overflow-y-auto">
        <table className="t"><thead><tr>
          {mode !== 'self' && <th>Name</th>}{mode === 'admin' && <th>Team</th>}<th>Date</th><th>In / Out</th><th>Leave status</th><th>Reason</th>
          {mode === 'admin' && <th>Working hours</th>}{mode === 'admin' ? <th>Work assignment</th> : <th>Work status</th>}<th>Comments</th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan={cols}><Empty>Loading…</Empty></td></tr>}
            {!loading && shown.length === 0 && <tr><td colSpan={cols}><Empty>No records match these filters.</Empty></td></tr>}
            {shown.map((r) => (
              <tr key={r.key} className="click" onClick={() => setOpen(r.key)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(r.key)}>
                {mode !== 'self' && <td><Person r={r} /></td>}
                {mode === 'admin' && <td>{r.user.team ? <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: r.user.team.color }} />{r.user.team.name}</span> : <span className="text-slate">No team</span>}</td>}
                <td className="whitespace-nowrap">{fmtDay(r.date)}</td>
                <td><Time r={r} tz={tz} /><div className="mt-1"><StatusPill status={r.status} />{r.lateMinutes > 0 && <span className="text-xs text-slate ml-1">{r.lateMinutes}m</span>}</div></td>
                <td><LeaveCell r={r} /></td>
                <td className="max-w-[14rem]">{r.leave ? <span className="line-clamp-2">{r.leave.reason}</span> : <span className="text-slate">–</span>}</td>
                {mode === 'admin' && <td><Hours r={r} /></td>}
                {mode === 'admin' ? <td><Assignment r={r} /></td> : <td>{r.workStatus ? <div><WorkPill status={r.workStatus} />{r.assignment && <p className="text-xs text-slate mt-1 max-w-[14rem] line-clamp-2">{r.assignment}</p>}</div> : <span className="text-slate">Not assigned</span>}</td>}
                <td><Comments r={r} /></td></tr>))}
          </tbody></table>
      </div>

      <ul className="md:hidden divide-y divide-line">
        {!loading && shown.length === 0 && <li><Empty>No records match these filters.</Empty></li>}
        {shown.map((r) => (
          <li key={r.key}><button className="w-full text-left p-4 space-y-2" onClick={() => setOpen(r.key)}>
            <div className="flex items-center justify-between gap-2">{mode !== 'self' ? <Person r={r} /> : <b>{fmtDay(r.date)}</b>}<StatusPill status={r.status} /></div>
            <div className="text-sm text-slate flex flex-wrap gap-x-4 gap-y-1">{mode !== 'self' && !single && <span>{fmtDay(r.date)}</span>}{r.user.team && mode === 'admin' && <span>{r.user.team.name}</span>}<span><Time r={r} tz={tz} /></span>{r.workedMinutes > 0 && <span>{fmtHours(r.workedMinutes)}</span>}</div>
            {r.leave && <div className="text-sm"><LeaveCell r={r} /> <span className="text-slate">{r.leave.reason}</span></div>}
            {r.assignment && <div className="text-sm"><p className="line-clamp-2">{r.assignment}</p>{r.workStatus && <div className="mt-1"><WorkPill status={r.workStatus} /></div>}</div>}
            {r.comments.length > 0 && <p className="text-xs text-slate line-clamp-2">{(r.comments.at(-1)!.byName || '').split(' ')[0] || 'Someone'}: {r.comments.at(-1)!.text}</p>}
          </button></li>))}
      </ul>
      {selected && <WorkDrawer key={selected.key} row={selected} mode={mode} onClose={() => setOpen(null)} onSaved={() => { load(); reload?.(); }} />}
    </Card>
  );
}
