import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, list } from '../api';
import { Icon } from '../components/icons';
import { Register } from '../components/Register';
import { Avatar, Badge, Card, Empty, ErrorNote } from '../components/ui';
import type { Team } from '../dashboard/parts';
import { C } from '../theme';

type Member = { _id: string; name: string; email: string; designation: string; role: string };

/** One team: who leads it, who is in it, and how today and the last 30 days look. */
export default function TeamDetail() {
  const { id } = useParams();
  const [team, setTeam] = useState<Team | null>(null); const [members, setMembers] = useState<Member[]>([]);
  const [missing, setMissing] = useState(false); const [err, setErr] = useState('');
  const seq = useRef(0);
  useEffect(() => {
    const go = () => {
      const mine = ++seq.current;
      api('/dashboard', { cacheTtl: 30000 })
        .then((d) => { if (seq.current !== mine) return; const t = list<Team>(d.overview?.teams).find((x) => x.id === id); setTeam(t ?? null); setMissing(!t); setErr(''); })
        .catch((e) => { if (seq.current === mine) setErr(e.message); });
      api<{ teams: { _id: string; people: Member[] }[] }>('/teams').then((r) => { if (seq.current === mine) setMembers(list<{ _id: string; people: Member[] }>(r.teams).find((t) => t._id === id)?.people ?? []); }).catch(() => {});
    };
    go(); const t = setInterval(() => { if (!document.hidden) go(); }, 60000);
    return () => { clearInterval(t); seq.current += 1; };
  }, [id]);

  if (missing) return <Card className="text-center !py-12"><h1 className="text-xl font-semibold">That team does not exist</h1><p className="text-sm text-slate mt-1 mb-4">It may have been deleted.</p><Link to="/teams" className="btn btn-primary">Back to teams</Link></Card>;
  if (!team) return <><ErrorNote message={err} /><p className="text-slate">Loading team…</p></>;
  const tile = (label: string, v: string | number, color: string) => <div className="card p-3.5 sm:p-4"><p className="text-2xl sm:text-3xl font-display font-semibold tabular-nums leading-none" style={{ color }}>{v}</p><p className="text-xs sm:text-sm text-slate mt-1.5">{label}</p></div>;

  return (
    <>
      <Link to="/teams" className="inline-flex items-center gap-1 text-sm text-slate hover:text-ink mb-3"><Icon name="back" size={16} />All teams</Link>
      <div className="card overflow-hidden mb-5">
        <div className="h-1.5" style={{ background: team.color }} />
        <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center gap-5 justify-between">
          <div className="min-w-0"><h1 className="text-2xl sm:text-3xl font-semibold leading-tight">{team.name}</h1>
            <p className="text-sm text-slate mt-1">{team.description || `${team.members} ${team.members === 1 ? 'person' : 'people'}`}</p>
            <div className="flex items-center gap-3 mt-4">{team.head ? <><Avatar name={team.head.name} color={team.color} size={40} /><div><p className="text-xs text-slate">Team head</p><p className="font-medium">{team.head.name}</p></div></> :
              <div className="rounded border border-brass/40 bg-brass/10 px-3 py-2 text-sm text-brass-dark">No team head yet. <Link to="/people" className="underline font-medium">Assign one</Link></div>}</div></div>
          <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2 lg:w-[26rem]">
            <Link to={`/attendance?team=${team.id}`} className="btn btn-primary"><Icon name="clock" size={16} />Mark attendance</Link>
            <Link to="/instructions" className="btn btn-ghost"><Icon name="megaphone" size={16} />Instruct</Link>
            <Link to="/people" className="btn btn-ghost"><Icon name="userplus" size={16} />Manage</Link>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
        {tile('At work today', team.present, C.green)}{tile('Late', team.late, '#D97706')}{tile('On leave', team.onLeave, C.sky)}
        {tile('Not in', team.notIn + team.absent, C.slate)}{tile('Today', team.todayRate === null ? 'Day off' : `${team.todayRate}%`, team.color)}{tile('30 days', team.rate30 === null ? '–' : `${team.rate30}%`, team.color)}
      </div>
      {team.pendingLeaves > 0 && <Link to="/leaves" className="block mb-5"><Badge tone="warn">{team.pendingLeaves} leave {team.pendingLeaves === 1 ? 'request' : 'requests'} waiting</Badge></Link>}

      <Card className="mb-5 !p-0 overflow-hidden"><div className="px-4 sm:px-5 py-4 border-b border-line flex items-center justify-between"><h2 className="text-base font-semibold">Members</h2><span className="text-xs text-slate">{members.length}</span></div>
        {members.length === 0 ? <Empty>No members yet. Add people from the Manage button.</Empty> : <ul className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-px bg-line">{members.map((m) => (
          <li key={m._id} className="flex items-center gap-3 px-4 sm:px-5 py-3 bg-white"><Avatar name={m.name} color={team.color} size={36} /><div className="min-w-0 flex-1"><p className="text-sm font-medium truncate">{m.name}</p><p className="text-xs text-slate truncate">{m.designation || m.email}</p></div>{m._id === team.head?.id && <Badge tone="warn">Head</Badge>}</li>))}</ul>}
      </Card>
      <Register mode="admin" teams={[{ id: team.id, name: team.name }]} lockTeam={team.id} />
    </>
  );
}
