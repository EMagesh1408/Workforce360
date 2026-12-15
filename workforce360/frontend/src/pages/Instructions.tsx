import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, list, ApiError } from '../api';
import { useAuth } from '../auth';
import { Badge, Card, Empty, ErrorNote, Label, PageTitle, Segmented } from '../components/ui';

type I = { _id: string; title: string; message: string; audience: string; createdAt: string; from: { _id: string; name: string }; recipientCount: number };
type Team = { _id: string; name: string };
type U = { _id: string; name: string; role: string; active: boolean; team?: { _id: string } | null };
type Aud = 'all' | 'team_heads' | 'employees' | 'admins' | 'team' | 'person';

export default function Instructions() {
  const { user } = useAuth(); const me = user!; const admin = me.role === 'admin'; const canSend = me.role !== 'employee';
  const [items, setItems] = useState<I[]>([]); const [teams, setTeams] = useState<Team[]>([]); const [users, setUsers] = useState<U[]>([]);
  const [f, setF] = useState<{ title: string; message: string; audience: Aud; team: string; person: string }>({ title: '', message: '', audience: admin ? 'all' : 'team', team: '', person: '' });
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const load = useCallback(() => { api<{ instructions: I[] }>('/instructions').then((r) => setItems(list<I>(r.instructions))).catch(() => {}); }, []);
  useEffect(load, [load]);
  useEffect(() => { if (canSend) { api<{ users: U[] }>('/users').then((r) => setUsers(list<U>(r.users))).catch(() => {}); if (admin) api<{ teams: Team[] }>('/teams').then((r) => { const ts = list<Team>(r.teams); setTeams(ts); setF((p) => ({ ...p, team: p.team || ts[0]?._id || '' })); }).catch(() => {}); } }, [canSend, admin]);

  // The count shown before sending uses the same rules as the server.
  const audienceUsers = useMemo(() => users.filter((u) => u.active && u._id !== me.id && (
    f.audience === 'all' ? true : f.audience === 'team_heads' ? u.role === 'team_head' : f.audience === 'employees' ? u.role === 'employee' : f.audience === 'admins' ? u.role === 'admin'
      : f.audience === 'team' ? (admin ? u.team?._id === f.team : true) : u._id === f.person)), [users, f, admin, me.id]);

  async function send(e: FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      const r = await api<{ sent: number; audience: string }>('/instructions', { method: 'POST', body: { title: f.title, message: f.message, audience: f.audience, team: f.audience === 'team' && admin ? f.team : undefined, person: f.audience === 'person' ? f.person : undefined } });
      setMsg(`Sent to ${r.sent} ${r.sent === 1 ? 'person' : 'people'} (${r.audience}).`); setF({ ...f, title: '', message: '' }); load();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Failed'); }
  }
  const adminOpts: [Aud, string][] = [['all', 'Everyone'], ['team_heads', 'Team heads'], ['employees', 'Employees'], ['admins', 'Admins'], ['team', 'One team'], ['person', 'One person']];
  const headOpts: [Aud, string][] = [['team', 'My whole team'], ['person', 'One team member']];
  const people = users.filter((u) => u.active && u._id !== me.id && u.role !== 'admin' || (admin && u.active && u._id !== me.id));

  return (
    <>
      <PageTitle title="Instructions" sub={canSend ? 'Everyone you choose gets a notification straight away.' : 'Messages from your admin and team head.'} />
      {canSend && (
        <Card className="mb-5"><form onSubmit={send} className="space-y-4">
          <div><span className="block text-sm font-medium text-slate mb-1.5">Send to</span><Segmented value={f.audience} onChange={(audience) => setF({ ...f, audience })} options={admin ? adminOpts : headOpts} /></div>
          {f.audience === 'team' && admin && <Label text="Team"><select className="field sm:max-w-xs" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}>{teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select></Label>}
          {f.audience === 'person' && <Label text="Person"><select className="field sm:max-w-xs" required value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })}><option value="">Choose someone</option>{people.map((u) => <option key={u._id} value={u._id}>{u.name}</option>)}</select></Label>}
          <Label text="Title"><input className="field" required minLength={2} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Label>
          <Label text="Message"><textarea className="field" rows={3} required minLength={2} maxLength={1000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Label>
          <ErrorNote message={err} />{msg && <p role="status" className="text-sm text-teal">{msg}</p>}
          <div className="flex flex-wrap items-center gap-3"><button className="btn btn-primary" disabled={audienceUsers.length === 0}>Send instruction</button>
            <span className="text-sm text-slate">Will notify <b className="text-ink">{audienceUsers.length}</b> {audienceUsers.length === 1 ? 'person' : 'people'}</span></div>
        </form></Card>)}
      <div className="space-y-3">
        {items.length === 0 && <Card><Empty>No instructions yet.</Empty></Card>}
        {items.map((i) => (<Card key={i._id}><div className="flex justify-between gap-3"><h3 className="font-semibold">{i.title}</h3><time className="text-xs text-slate whitespace-nowrap">{new Date(i.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time></div>
          <p className="text-sm mt-1">{i.message}</p>
          <p className="text-xs text-slate mt-2 flex flex-wrap items-center gap-2">From {i.from?.name}{i.from?._id === me.id && <>, sent to {i.recipientCount}</>} <Badge tone="info">{i.audience}</Badge></p></Card>))}
      </div>
    </>
  );
}
