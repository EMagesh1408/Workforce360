import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { HBar } from '../components/charts';
import { Icon } from '../components/icons';
import { Register } from '../components/Register';
import { Empty } from '../components/ui';
import { Alerts, DashHeader, Kpi, LeaveMix, NoticeBoardAdmin, Panel, TeamCard, TopLate, TrendPanel, Upcoming, greeting, type Team } from './parts';
import { C } from '../theme';

export default function Admin({ o }: { o: any }) {
  const { user } = useAuth();
  const teams: Team[] = o.teams;
  const ranked = [...teams].filter((t) => t.rate30 !== null).sort((a, b) => (b.rate30 ?? 0) - (a.rate30 ?? 0));
  const w = o.workToday;
  return (
    <>
      <DashHeader title={`${greeting(new Date())}, ${(user!.name || '').split(' ')[0] || 'there'}`} sub={`${o.present} of ${o.employees} people are at work today across ${teams.length} ${teams.length === 1 ? 'team' : 'teams'}.`}>
        <Link to="/attendance" className="btn btn-primary"><Icon name="clock" size={16} />Mark team attendance</Link>
        <Link to="/instructions" className="btn btn-ghost"><Icon name="megaphone" size={16} />Send instruction</Link>
      </DashHeader>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-5">
        <Kpi label="People" value={o.employees} sub={`${teams.length} teams`} color={C.violet} icon="users" />
        <Kpi label="At work" value={o.present} sub={o.todayRate !== null ? `${o.todayRate}% attendance` : 'Day off'} color={C.green} icon="check" />
        <Kpi label="Late today" value={o.late} sub={`${o.monthLateCount} this month`} color="#D97706" icon="clock" />
        <Kpi label="On leave" value={o.onLeave} color={C.sky} icon="calendar" to="/leaves" />
        <Kpi label="Work completed" value={w.assigned ? `${w.completed}/${w.assigned}` : '–'} sub={w.blocked ? `${w.blocked} blocked` : w.assigned ? 'assigned today' : 'Nothing assigned'} color={C.teal} icon="trend" />
        <Kpi label="Leave for you" value={o.pendingDecisions} sub={o.awaitingHeads ? `${o.awaitingHeads} with team heads` : 'Team head requests'} color={C.amber} icon="bell" to="/leaves" />
      </div>

      <div className="mb-5"><Register mode="admin" teams={teams} /></div>

      <div className="grid lg:grid-cols-5 gap-4 mb-5">
        <Panel title="Needs your attention" className="lg:col-span-2" action={o.alerts.length ? <span className="text-xs rounded-full px-2 py-0.5 bg-coral/10 text-coral font-semibold">{o.alerts.length}</span> : undefined}><Alerts alerts={o.alerts} /></Panel>
        <div className="lg:col-span-3"><NoticeBoardAdmin teams={teams} /></div>
      </div>

      <div className="flex items-end justify-between mb-3"><h2 className="text-lg font-semibold">Teams today</h2><Link to="/teams" className="text-sm text-brass-dark font-medium hover:underline underline-offset-2">View all teams</Link></div>
      {teams.length === 0 ? <Panel title="No teams yet"><Empty>Create your first team on the People page.</Empty></Panel> : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 mb-5">{teams.map((t) => <TeamCard key={t.id} t={t} />)}</div>)}

      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <div className="lg:col-span-2"><TrendPanel trend={o.trend} /></div>
        <Panel title="Team ranking, 30 days">{ranked.length === 0 ? <Empty>Not enough history yet.</Empty> : (
          <ul className="space-y-3">{ranked.map((t, i) => (<li key={t.id}><div className="flex justify-between text-sm mb-1"><span><b className="text-slate mr-2">{i + 1}</b>{t.name}</span><b>{t.rate30}%</b></div><HBar value={t.rate30} color={t.color} /></li>))}</ul>)}</Panel>
      </div>
      <div className="grid md:grid-cols-3 gap-4 mb-4"><LeaveMix mix={o.leaveMix} /><TopLate rows={o.topLate} /><Upcoming rows={o.upcomingLeaves} /></div>
    </>
  );
}
