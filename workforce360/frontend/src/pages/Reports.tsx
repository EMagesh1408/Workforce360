import { useEffect, useState } from 'react';
import { api, list, ApiError, download, isoToday } from '../api';
import { useAuth } from '../auth';
import { Card, Empty, ErrorNote, Label, PageTitle } from '../components/ui';

type Report = { title: string; subtitle: string; columns: string[]; rows: (string | number)[][] };
type Team = { _id: string; name: string };
const monthStart = () => `${isoToday().slice(0, 8)}01`;

export default function Reports() {
  const { user } = useAuth();
  const [type, setType] = useState('summary'); const [from, setFrom] = useState(monthStart()); const [to, setTo] = useState(isoToday());
  const [team, setTeam] = useState(''); const [teams, setTeams] = useState<Team[]>([]);
  const [data, setData] = useState<Report>(); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (user!.role === 'admin') api<{ teams: Team[] }>('/teams').then((r) => setTeams(list<Team>(r.teams))).catch(() => {}); }, [user]);
  const qs = (format: string) => `?from=${from}&to=${to}&format=${format}${team ? `&team=${team}` : ''}`;
  async function run() { setErr(''); setBusy(true); try { const d = await api<Report>(`/reports/${type}${qs('json')}`); if (!Array.isArray(d.rows) || !Array.isArray(d.columns)) throw new ApiError(502, 'The report came back in an unexpected form. Please try again.'); setData(d); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Failed'); } setBusy(false); }
  async function save(format: 'csv' | 'xlsx' | 'pdf') { setErr(''); try { await download(`/reports/${type}${qs(format)}`, `workforce360-${type}-${from}-to-${to}.${format}`); } catch (e) { setErr((e as Error).message); } }
  useEffect(() => { run(); /* eslint-disable-next-line */ }, []);
  return (
    <>
      <PageTitle title="Reports" sub={user!.role === 'admin' ? 'All employees.' : 'Your team only.'} />
      <Card className="mb-4"><div className="grid sm:grid-cols-5 gap-3 items-end">
        <Label text="Report"><select className="field" value={type} onChange={(e) => setType(e.target.value)}><option value="register">Daily register (work and comments)</option><option value="summary">Monthly summary</option><option value="attendance">Daily attendance</option><option value="leave">Leave</option></select></Label>
        <Label text="From"><input className="field" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Label>
        <Label text="To"><input className="field" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Label>
        {user!.role === 'admin' ? <Label text="Team"><select className="field" value={team} onChange={(e) => setTeam(e.target.value)}><option value="">All teams</option>{teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select></Label> : <span />}
        <button className="btn btn-dark" onClick={run} disabled={busy}>{busy ? 'Loading…' : 'Show report'}</button>
      </div>
      <div className="flex flex-wrap gap-2 mt-4"><span className="text-sm text-slate self-center mr-1">Download as</span>
        {(['csv', 'xlsx', 'pdf'] as const).map((f) => <button key={f} className="btn btn-ghost" onClick={() => save(f)}>{f === 'xlsx' ? 'Excel' : f.toUpperCase()}</button>)}</div></Card>
      <ErrorNote message={err} />
      <Card className="table-wrap mt-3">{!data ? null : data.rows.length === 0 ? <Empty>No records for this period.</Empty> :
        <table className="t"><thead><tr>{data.columns.map((c, i) => <th key={`${c}-${i}`}>{c}</th>)}</tr></thead><tbody>{data.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>}</Card>
    </>
  );
}
