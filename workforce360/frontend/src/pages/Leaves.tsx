import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, list, ApiError, isoToday } from '../api';
import { useAuth } from '../auth';
import { Badge, Card, Empty, ErrorNote, Label, PageTitle, Segmented, statusTone } from '../components/ui';
import { LEAVE_COLORS } from '../theme';

type Leave = { _id: string; type: string; from: string; to: string; days: number; halfDay: boolean; reason: string; status: string; canDecide: boolean; createdAt: string; user: { _id: string; name: string; role: string; team: { _id: string; name: string } | null } | null; decisionNote?: string; decidedBy?: { name: string } };
type Team = { _id: string; name: string };
const STATUSES = ['all', 'pending', 'approved', 'rejected', 'cancelled'] as const;

export default function Leaves() {
  const { user } = useAuth(); const me = user!;
  const [leaves, setLeaves] = useState<Leave[]>([]); const [teams, setTeams] = useState<Team[]>([]); const [err, setErr] = useState('');
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('all');
  const [f, setF] = useState({ type: '', team: '', from: '', to: '', q: '', scope: 'all' as 'all' | 'mine' });
  const [form, setForm] = useState({ type: 'casual', from: isoToday(), to: isoToday(), halfDay: false, reason: '' });
  const canApply = me.role !== 'admin';

  const load = useCallback(() => {
    const qs = new URLSearchParams();
    if (status !== 'all') qs.set('status', status);
    if (f.type) qs.set('type', f.type);
    if (f.team) qs.set('team', f.team);
    if (f.from) qs.set('from', f.from);
    if (f.to) qs.set('to', f.to);
    if (f.scope === 'mine' || me.role === 'employee') qs.set('mine', 'true');
    api<{ leaves: Leave[] }>(`/leaves?${qs}`).then((r) => setLeaves(list<Leave>(r.leaves))).catch((e) => setErr(e.message));
  }, [status, f.type, f.team, f.from, f.to, f.scope, me.role]);
  useEffect(load, [load]);
  useEffect(() => { if (me.role === 'admin') api<{ teams: Team[] }>('/teams').then((r) => setTeams(list<Team>(r.teams))).catch(() => {}); }, [me.role]);

  const shown = useMemo(() => leaves.filter((l) => !f.q || l.user?.name.toLowerCase().includes(f.q.toLowerCase())), [leaves, f.q]);
  const counts = useMemo(() => ({ pending: leaves.filter((l) => l.status === 'pending').length, approved: leaves.filter((l) => l.status === 'approved').length, days: leaves.filter((l) => l.status === 'approved').reduce((t, l) => t + l.days, 0) }), [leaves]);

  async function apply(e: FormEvent) {
    e.preventDefault(); setErr('');
    try { await api('/leaves', { method: 'POST', body: { ...form, to: form.halfDay ? form.from : form.to } }); setForm({ ...form, reason: '' }); load(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Failed'); }
  }
  async function decide(id: string, s: 'approved' | 'rejected') {
    const note = s === 'rejected' ? (prompt('Reason for rejecting (optional)') ?? undefined) : undefined;
    try { await api(`/leaves/${id}/decision`, { method: 'PATCH', body: { status: s, note: note || undefined } }); load(); } catch (x) { setErr((x as Error).message); }
  }
  async function cancel(id: string) { try { await api(`/leaves/${id}/cancel`, { method: 'PATCH' }); load(); } catch (x) { setErr((x as Error).message); } }

  const rule = me.role === 'admin' ? 'Team heads decide their own team’s leave. You decide team heads’ leave and can see everything.'
    : me.role === 'team_head' ? 'You decide leave for the employees in your team. An admin decides yours.' : 'Your team head decides your leave.';
  const waiting = (l: Leave) => l.user?.role === 'employee' ? 'Waiting for team head' : 'Waiting for admin';

  return (
    <>
      <PageTitle title="Leave" sub={rule} />
      <ErrorNote message={err} />
      {canApply && (
        <Card className="mb-5 mt-3"><h2 className="font-semibold mb-3">Apply for leave</h2><form onSubmit={apply} className="grid sm:grid-cols-4 gap-3 items-end">
          <Label text="Type"><select className="field capitalize" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{Object.keys(LEAVE_COLORS).map((t) => <option key={t}>{t}</option>)}</select></Label>
          <Label text="From"><input className="field" type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value, to: form.to < e.target.value ? e.target.value : form.to })} required /></Label>
          <Label text="To"><input className="field" type="date" min={form.from} disabled={form.halfDay} value={form.halfDay ? form.from : form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} required /></Label>
          <label className="flex items-center gap-2 text-sm pb-3"><input type="checkbox" checked={form.halfDay} onChange={(e) => setForm({ ...form, halfDay: e.target.checked })} />Half day</label>
          <div className="sm:col-span-3"><Label text="Reason"><input className="field" minLength={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required /></Label></div>
          <button className="btn btn-primary">Send for approval</button>
        </form></Card>)}

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <Segmented value={status} onChange={setStatus} options={STATUSES.map((s) => [s, s === 'all' ? 'All' : s[0].toUpperCase() + s.slice(1)] as [typeof s, string])} />
          <span className="ml-auto text-sm text-slate">{counts.pending} pending · {counts.approved} approved ({counts.days} days)</span>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {me.role !== 'employee' && <Label text="Search by name"><input className="field" placeholder="Name" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Label>}
          <Label text="Type"><select className="field capitalize" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">All types</option>{Object.keys(LEAVE_COLORS).map((t) => <option key={t}>{t}</option>)}</select></Label>
          {me.role === 'admin' && <Label text="Team"><select className="field" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}><option value="">All teams</option>{teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select></Label>}
          <Label text="From date"><input className="field" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Label>
          <Label text="To date"><input className="field" type="date" min={f.from} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Label>
          {me.role === 'team_head' && <Label text="Show"><select className="field" value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value as 'all' | 'mine' })}><option value="all">My team and me</option><option value="mine">Only my leave</option></select></Label>}
          <div className="flex items-end"><button className="btn btn-ghost w-full" onClick={() => { setStatus('all'); setF({ type: '', team: '', from: '', to: '', q: '', scope: 'all' }); }}>Clear filters</button></div>
        </div>
      </Card>

      <Card className="table-wrap">
        {shown.length === 0 ? <Empty>No leave requests match these filters.</Empty> : (
          <table className="t"><thead><tr>{me.role !== 'employee' && <th>Employee</th>}<th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th /></tr></thead><tbody>
            {shown.map((l) => (
              <tr key={l._id}>
                {me.role !== 'employee' && <td><b>{l.user?.name}</b><span className="block text-xs text-slate">{l.user?.team?.name ?? 'No team'}{l.user?.role === 'team_head' ? ' · head' : ''}</span></td>}
                <td><span className="inline-flex items-center gap-1.5 capitalize"><span className="size-2 rounded-full" style={{ background: LEAVE_COLORS[l.type] }} />{l.type}</span></td>
                <td className="whitespace-nowrap">{l.from}{l.to !== l.from && ` → ${l.to}`}{l.halfDay && <span className="text-xs text-slate"> (half)</span>}</td><td>{l.days}</td>
                <td className="max-w-xs">{l.reason}{l.decisionNote && <span className="block text-xs text-slate">Note: {l.decisionNote}</span>}</td>
                <td><Badge tone={statusTone(l.status)}>{l.status}</Badge>{l.status === 'pending' && !l.canDecide && l.user?._id !== me.id && <span className="block text-xs text-slate mt-1">{waiting(l)}</span>}{l.decidedBy && <span className="block text-xs text-slate mt-1">by {l.decidedBy.name}</span>}</td>
                <td className="whitespace-nowrap space-x-1">
                  {l.canDecide && <><button className="btn btn-primary !py-1" onClick={() => decide(l._id, 'approved')}>Approve</button><button className="btn btn-danger !py-1" onClick={() => decide(l._id, 'rejected')}>Reject</button></>}
                  {l.user?._id === me.id && ['pending', 'approved'].includes(l.status) && l.to >= isoToday() && <button className="btn btn-ghost !py-1" onClick={() => cancel(l._id)}>Cancel</button>}
                </td></tr>))}
          </tbody></table>)}
      </Card>
    </>
  );
}
