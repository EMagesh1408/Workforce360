import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, list, ApiError, fmtHours, fmtTime, isoToday } from '../api';
import { useAuth } from '../auth';
import { CheckInCard } from '../components/CheckInCard';
import { Badge, Card, Empty, ErrorNote, Label, PageTitle, Segmented, StatusPill } from '../components/ui';

type Rec = { _id: string; date: string; checkIn?: string; checkOut: string | null; workedMinutes: number; lateMinutes: number; overtimeMinutes: number; status: string; source?: string; user: { _id: string; name: string }; corrections?: unknown[] };
type Team = { _id: string; name: string };
type Person = { _id: string; name: string; role: string; team?: { _id: string; name: string } | null };
type Row = { id: string; name: string; designation?: string; isHead: boolean; locked: boolean; onLeave: boolean; shift: { startTime: string; endTime: string }; record: null | { status: string; checkIn?: string; checkOut: string | null; source: string; workedMinutes: number; lateMinutes: number } };
type Roster = { team: { id: string; name: string; color: string; head: { name: string } | null }; date: string; canMark: boolean; reason: string | null; members: Row[] };
type Choice = 'present' | 'half_day' | 'absent' | 'skip';

export default function Attendance() {
  const { user } = useAuth(); const me = user!;
  const [params, setParams] = useSearchParams();
  const staff = me.role !== 'employee';
  const [tab, setTab] = useState<'mine' | 'history' | 'mark'>(params.get('team') ? 'mark' : staff && me.role === 'admin' ? 'history' : 'mine');
  const [teams, setTeams] = useState<Team[]>([]);
  const [team, setTeam] = useState(params.get('team') ?? '');
  useEffect(() => { if (staff) api<{ teams: Team[] }>('/teams').then((r) => { const ts = list<Team>(r.teams); setTeams(ts); if (!team && ts[0]) setTeam(ts[0]._id); }).catch(() => {}); }, [staff]); // eslint-disable-line

  const tabs: ['mine' | 'history' | 'mark', string][] = [...(me.role !== 'admin' ? ([['mine', 'My attendance']] as ['mine', string][]) : []), ...(staff ? ([['history', me.role === 'admin' ? 'All attendance' : 'Team history'], ['mark', 'Mark team attendance']] as ['history' | 'mark', string][]) : [])];
  return (
    <>
      <PageTitle title="Attendance" sub="Times are shown in the company time zone." />
      {tabs.length > 1 && <div className="mb-4"><Segmented value={tab} onChange={setTab} options={tabs} /></div>}
      {tab === 'mine' && <History scope="mine" teams={teams} />}
      {tab === 'history' && <History scope="team" teams={teams} />}
      {tab === 'mark' && <Mark teams={teams} team={team} setTeam={(t) => { setTeam(t); setParams(t ? { team: t } : {}); }} />}
    </>
  );
}

function History({ scope, teams }: { scope: 'mine' | 'team'; teams: Team[] }) {
  const { user } = useAuth(); const me = user!;
  const [rows, setRows] = useState<Rec[]>([]); const [people, setPeople] = useState<Person[]>([]); const [err, setErr] = useState('');
  const [f, setF] = useState({ team: '', user: '', from: new Date(Date.now() - 29 * 864e5).toLocaleDateString('en-CA'), to: isoToday() });
  const [fix, setFix] = useState<{ user: string; date: string; checkIn: string; checkOut: string; reason: string } | null>(null);

  const seq = useRef(0);
  const load = useCallback(() => {
    const mine = ++seq.current;
    const qs = new URLSearchParams({ from: f.from, to: f.to });
    if (scope === 'mine') qs.set('mine', 'true');
    if (f.team) qs.set('team', f.team);
    if (f.user) qs.set('user', f.user);
    api<{ records: Rec[] }>(`/attendance?${qs}`)
      .then((r) => { if (seq.current === mine) { setRows(list<Rec>(r.records)); setErr(''); } })
      .catch((e) => { if (seq.current === mine) setErr(e.message); });
  }, [scope, f]);
  useEffect(load, [load]);
  useEffect(() => { if (scope === 'team') api<{ users: Person[] }>('/users').then((r) => setPeople(list<Person>(r.users).filter((u) => u.role !== 'admin'))).catch(() => {}); }, [scope]);

  async function save(e: FormEvent) {
    e.preventDefault(); if (!fix) return; setErr('');
    try { await api('/attendance/correct', { method: 'PUT', body: { ...fix, checkOut: fix.checkOut || null } }); setFix(null); load(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Failed'); }
  }
  return (
    <>
      {scope === 'mine' && me.role !== 'admin' && <div className="mb-4"><CheckInCard onChange={load} /></div>}
      <ErrorNote message={err} />
      <Card className="my-3"><div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        {scope === 'team' && me.role === 'admin' && <Label text="Team"><select className="field" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value, user: '' })}><option value="">All teams</option>{teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select></Label>}
        {scope === 'team' && <Label text="Person"><select className="field" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })}><option value="">Everyone</option>{people.filter((p) => !f.team || p.team?._id === f.team).map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</select></Label>}
        <Label text="From"><input className="field" type="date" max={f.to} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Label>
        <Label text="To"><input className="field" type="date" min={f.from} max={isoToday()} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Label>
        {me.role === 'admin' && scope === 'team' && <button className="btn btn-ghost" onClick={() => setFix({ user: people[0]?._id ?? '', date: isoToday(), checkIn: me.shift.startTime, checkOut: me.shift.endTime, reason: '' })}>Correct one person’s day</button>}
      </div></Card>
      {fix && (
        <Card className="my-3"><form onSubmit={save} className="grid sm:grid-cols-2 gap-3">
          <Label text="Employee"><select className="field" value={fix.user} onChange={(e) => setFix({ ...fix, user: e.target.value })} required>{people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</select></Label>
          <Label text="Date"><input className="field" type="date" max={isoToday()} value={fix.date} onChange={(e) => setFix({ ...fix, date: e.target.value })} required /></Label>
          <Label text="Check in"><input className="field" type="time" value={fix.checkIn} onChange={(e) => setFix({ ...fix, checkIn: e.target.value })} required /></Label>
          <Label text="Check out (empty if still open)"><input className="field" type="time" value={fix.checkOut} onChange={(e) => setFix({ ...fix, checkOut: e.target.value })} /></Label>
          <div className="sm:col-span-2"><Label text="Reason (the employee is told)"><input className="field" minLength={3} value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })} required /></Label></div>
          <div className="flex gap-2"><button className="btn btn-primary">Save correction</button><button type="button" className="btn btn-ghost" onClick={() => setFix(null)}>Cancel</button></div>
        </form></Card>)}
      <Card className="table-wrap">
        {rows.length === 0 ? <Empty>No attendance in this period.</Empty> : (
          <table className="t"><thead><tr><th>Date</th><th>Employee</th><th>In</th><th>Out</th><th>Hours</th><th>Late</th><th>Overtime</th><th>Status</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r._id}><td>{r.date}</td><td>{r.user?.name}</td><td>{fmtTime(r.checkIn, me.timezone)}</td>
                <td>{r.status === 'absent' ? '' : r.checkOut ? fmtTime(r.checkOut, me.timezone) : <Badge tone="warn">open</Badge>}</td>
                <td>{r.status === 'absent' ? '' : fmtHours(r.workedMinutes)}</td><td>{r.lateMinutes ? `${r.lateMinutes}m` : ''}</td><td>{r.overtimeMinutes ? fmtHours(r.overtimeMinutes) : ''}</td>
                <td><StatusPill status={r.status} />{r.source && r.source !== 'self' && <span className="text-xs text-slate ml-1">by {r.source === 'lead' ? 'team head' : 'admin'}</span>}{r.corrections?.length ? <span className="text-xs text-slate ml-1">· corrected</span> : null}</td></tr>))}</tbody></table>)}
      </Card>
    </>
  );
}

function Mark({ teams, team, setTeam }: { teams: Team[]; team: string; setTeam: (t: string) => void }) {
  const { user } = useAuth(); const me = user!;
  const [date, setDate] = useState(isoToday());
  const [method, setMethod] = useState<'quick' | 'detailed'>('quick');
  const [roster, setRoster] = useState<Roster>(); const [err, setErr] = useState(''); const [result, setResult] = useState('');
  const [choice, setChoice] = useState<Record<string, Choice>>({}); const [times, setTimes] = useState<Record<string, { in: string; out: string }>>({});

  const seq = useRef(0);
  const load = useCallback(() => {
    if (me.role === 'admin' && !team) return;
    const mine = ++seq.current;
    setErr(''); setRoster(undefined);
    api<Roster>(`/attendance/roster?date=${date}${me.role === 'admin' ? `&team=${team}` : ''}`).then((r) => {
      if (seq.current !== mine) return;
      setRoster(r);
      const c: Record<string, Choice> = {}, t: Record<string, { in: string; out: string }> = {};
      r.members.forEach((m) => {
        const rec = m.record;
        c[m.id] = m.locked || m.onLeave ? 'skip' : rec ? (rec.status === 'absent' ? 'absent' : rec.status === 'half_day' ? 'half_day' : 'present') : 'present';
        t[m.id] = { in: rec?.checkIn ? fmtTime(rec.checkIn, me.timezone) : m.shift.startTime, out: rec?.checkOut ? fmtTime(rec.checkOut, me.timezone) : m.shift.endTime };
      });
      setChoice(c); setTimes(t);
    }).catch((e) => { if (seq.current === mine) setErr(e.message); });
  }, [date, team, me.role, me.timezone]);
  useEffect(load, [load]);

  const [saving, setSaving] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); if (!roster || saving) return; setErr(''); setResult('');
    const entries = roster.members.filter((m) => choice[m.id] && choice[m.id] !== 'skip').map((m) => {
      const c = choice[m.id];
      if (c === 'present' && method === 'detailed') return { user: m.id, status: 'custom', checkIn: times[m.id].in, checkOut: times[m.id].out || null };
      return { user: m.id, status: c };
    });
    if (!entries.length) { setErr('Choose a status for at least one person'); return; }
    setSaving(true);
    try {
      const r = await api<{ saved: number; skipped: { name: string; reason: string }[] }>('/attendance/mark', { method: 'POST', body: { team: me.role === 'admin' ? team : undefined, date, entries } });
      setResult(`Saved ${r.saved} ${r.saved === 1 ? 'person' : 'people'}.${r.skipped.length ? ` Skipped: ${r.skipped.map((s) => `${s.name} (${s.reason})`).join('; ')}.` : ''}`);
      load();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Failed'); }
    finally { setSaving(false); }
  }
  const setAll = (c: Choice) => setChoice(Object.fromEntries(Object.entries(choice).map(([k, v]) => [k, v === 'skip' ? v : c])));
  const opts: [Choice, string][] = [['present', 'Present'], ['half_day', 'Half day'], ['absent', 'Absent']];

  return (
    <>
      <Card className="mb-4"><div className="grid sm:grid-cols-3 gap-3 items-end">
        {me.role === 'admin' ? <Label text="Team"><select className="field" value={team} onChange={(e) => setTeam(e.target.value)}>{teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select></Label>
          : <Label text="Team"><input className="field" disabled value={me.headedTeam?.name ?? 'No team'} /></Label>}
        <Label text="Date"><input className="field" type="date" max={isoToday()} value={date} onChange={(e) => setDate(e.target.value)} /></Label>
        <div><span className="block text-sm font-medium text-slate mb-1">Marking method</span>
          <Segmented value={method} onChange={setMethod} options={[['quick', 'Quick: shift times'], ['detailed', 'Detailed: set times']]} /></div>
      </div>
      <p className="text-xs text-slate mt-3">{method === 'quick' ? 'Present uses each person’s shift start and end. A shift still running today has no check-out yet.' : 'Choose Present, then set each person’s check-in and check-out time.'}</p></Card>

      <ErrorNote message={err} />
      {roster && !roster.canMark && <p role="status" className="my-3 rounded-xl border border-brass/40 bg-brass/10 text-brass-dark text-sm p-3">{roster.reason}</p>}
      {roster && roster.canMark && me.role === 'admin' && <p className="my-3 rounded-lg border border-teal/30 bg-teal/5 text-teal text-sm p-3">{roster.team.head ? `${roster.team.head.name} was not at work on ${roster.date}, so you can mark this team.` : 'This team has no head, so you can mark it.'}</p>}

      {roster && (
        <form onSubmit={submit}>
          <Card>
            <div className="flex flex-wrap items-center gap-2 mb-3"><h2 className="font-semibold text-lg mr-auto">{roster.team.name} · {roster.members.length} people</h2>
              <button type="button" className="btn btn-ghost !py-1.5" onClick={() => setAll('present')}>All present</button>
              <button type="button" className="btn btn-ghost !py-1.5" onClick={() => setAll('absent')}>All absent</button></div>
            {roster.members.length === 0 ? <Empty>No one is in this team yet.</Empty> : (
              <ul className="divide-y divide-line">{roster.members.map((m) => (
                <li key={m.id} className="py-3 flex flex-wrap items-center gap-3">
                  <div className="min-w-[10rem] flex-1"><p className="font-medium">{m.name}{m.isHead && <span className="text-xs text-slate"> · team head</span>}</p>
                    <p className="text-xs text-slate">{m.designation ?? 'Employee'} · shift {m.shift.startTime} to {m.shift.endTime}</p>
                    {m.record && <p className="text-xs mt-0.5"><StatusPill status={m.record.status} /> <span className="text-slate">{m.record.source === 'self' ? 'checked in themselves' : `marked by ${m.record.source === 'lead' ? 'team head' : 'admin'}`}</span></p>}</div>
                  {m.onLeave ? <Badge tone="info">On approved leave</Badge> : m.locked ? <Badge tone="neutral">You cannot mark yourself</Badge> : (<>
                    <Segmented value={choice[m.id] ?? 'present'} onChange={(v) => setChoice({ ...choice, [m.id]: v })} options={opts} />
                    {method === 'detailed' && choice[m.id] === 'present' && (
                      <div className="flex items-center gap-1.5"><input aria-label={`${m.name} check in`} className="field !w-36 !py-1.5" type="time" value={times[m.id]?.in ?? ''} onChange={(e) => setTimes({ ...times, [m.id]: { ...times[m.id], in: e.target.value } })} />
                        <span className="text-slate">to</span><input aria-label={`${m.name} check out`} className="field !w-36 !py-1.5" type="time" value={times[m.id]?.out ?? ''} onChange={(e) => setTimes({ ...times, [m.id]: { ...times[m.id], out: e.target.value } })} /></div>)}
                  </>)}
                </li>))}</ul>)}
            {result && <p role="status" className="text-sm text-teal mt-3">{result}</p>}
            <div className="mt-4"><button className="btn btn-primary" disabled={!roster.canMark || saving}>{saving ? 'Saving…' : 'Save attendance'}</button></div>
          </Card>
        </form>)}
    </>
  );
}
