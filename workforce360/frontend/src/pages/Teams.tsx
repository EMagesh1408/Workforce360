import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, list } from '../api';
import { Icon } from '../components/icons';
import { Empty, ErrorNote, PageTitle, Segmented } from '../components/ui';
import { TeamCard, type Team } from '../dashboard/parts';

type Filter = 'all' | 'nohead' | 'low' | 'leave';
type Sort = 'name' | 'rate' | 'size';

/** Every team at a glance. Built for companies with many teams: search, filter by what needs attention, sort. */
export default function Teams() {
  const [teams, setTeams] = useState<Team[] | null>(null); const [err, setErr] = useState('');
  const [q, setQ] = useState(''); const [f, setF] = useState<Filter>('all'); const [sort, setSort] = useState<Sort>('name');
  const seq = useRef(0);
  useEffect(() => {
    const go = () => {
      const mine = ++seq.current;
      api('/dashboard', { cacheTtl: 30000 })
        .then((d) => { if (seq.current === mine) { setTeams(list<Team>(d.overview?.teams)); setErr(''); } })
        .catch((e) => { if (seq.current === mine) setErr(e.message); });
    };
    go(); const t = setInterval(() => { if (!document.hidden) go(); }, 60000);
    return () => { clearInterval(t); seq.current += 1; };
  }, []);

  const counts = useMemo(() => ({
    nohead: teams?.filter((t) => !t.head).length ?? 0,
    low: teams?.filter((t) => t.todayRate !== null && t.todayRate < 75).length ?? 0,
    leave: teams?.filter((t) => t.pendingLeaves > 0).length ?? 0,
  }), [teams]);
  const shown = useMemo(() => (teams ?? [])
    .filter((t) => (!q || `${t.name} ${t.head?.name ?? ''}`.toLowerCase().includes(q.toLowerCase())) && (f === 'all' || (f === 'nohead' ? !t.head : f === 'low' ? t.todayRate !== null && t.todayRate < 75 : t.pendingLeaves > 0)))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'rate' ? (a.todayRate ?? 101) - (b.todayRate ?? 101) : b.members - a.members), [teams, q, f, sort]);
  const people = teams?.reduce((n, t) => n + t.members, 0) ?? 0;

  return (
    <>
      <PageTitle title="Teams" sub={teams ? `${teams.length} ${teams.length === 1 ? 'team' : 'teams'} and ${people} ${people === 1 ? 'person' : 'people'}. Open a team to see its people, attendance and work.` : 'Loading teams…'}
        action={<Link to="/people" className="btn btn-brass"><Icon name="plus" size={16} />Create or edit teams</Link>} />
      <ErrorNote message={err} />
      {teams && teams.length > 0 && (
        <div className="card p-3 sm:p-4 mb-5 flex flex-col lg:flex-row lg:items-center gap-3">
          <label className="relative flex-1 lg:max-w-sm"><span className="sr-only">Search teams</span>
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate"><Icon name="search" size={16} /></span>
            <input className="field !pl-9" placeholder="Search by team or head" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="overflow-x-auto -mx-1 px-1"><Segmented value={f} onChange={setF} options={[['all', `All ${teams.length}`], ['nohead', `No head ${counts.nohead}`], ['low', `Low attendance ${counts.low}`], ['leave', `Leave pending ${counts.leave}`]]} /></div>
          <label className="flex items-center gap-2 text-sm text-slate lg:ml-auto">Sort by
            <select className="field !w-auto !py-1.5" value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="name">Name</option><option value="rate">Attendance today</option><option value="size">Size</option></select></label>
        </div>)}
      {teams && teams.length === 0 && <div className="card p-10 text-center"><h2 className="text-xl font-semibold">No teams yet</h2><p className="text-sm text-slate mt-1 mb-5">Create your first team and choose who leads it.</p><Link to="/people" className="btn btn-brass">Create a team</Link></div>}
      {teams && teams.length > 0 && shown.length === 0 && <Empty>No team matches this filter.</Empty>}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{shown.map((t) => <TeamCard key={t.id} t={t} />)}</div>
    </>
  );
}
