import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { CheckInCard } from '../components/CheckInCard';
import { Icon } from '../components/icons';
import { Register } from '../components/Register';
import { DashHeader, Kpi, LeaveMix, NoticesForHead, TopLate, TrendPanel, Upcoming, greeting } from './parts';
import { C } from '../theme';

export default function Head({ o, reload }: { o: any; reload: () => void }) {
  const { user } = useAuth();
  const w = o.workToday;
  return (
    <>
      <DashHeader title={`${greeting(new Date())}, ${(user!.name || '').split(' ')[0] || 'there'}`} sub={o.teamName ? `${o.teamName}: ${o.present} of ${o.employees} at work today.` : 'You are not assigned to a team yet. Ask your admin.'}>
        <Link to="/attendance" className="btn btn-primary"><Icon name="clock" size={16} />Mark team attendance</Link>
        <Link to="/instructions" className="btn btn-ghost"><Icon name="megaphone" size={16} />Instruct my team</Link>
      </DashHeader>
      <NoticesForHead notices={o.notices} onDone={reload} />
      <div className="mb-5"><CheckInCard onChange={reload} /></div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
        <Kpi label="At work" value={o.present} sub={o.todayRate !== null ? `${o.todayRate}% attendance` : 'Day off'} color={C.green} icon="check" />
        <Kpi label="Late" value={o.late} color="#D97706" icon="clock" />
        <Kpi label="On leave" value={o.onLeave} color={C.sky} icon="calendar" />
        <Kpi label="Work completed" value={w.assigned ? `${w.completed}/${w.assigned}` : '–'} sub={w.blocked ? `${w.blocked} blocked` : w.assigned ? 'assigned today' : 'Nothing assigned'} color={C.teal} icon="trend" />
        <Kpi label="Leave to decide" value={o.pendingDecisions} sub="Only you can decide these" color={C.violet} icon="bell" to="/leaves" />
      </div>
      <div className="mb-5"><Register mode="team" reload={reload} /></div>
      <div className="mb-4"><TrendPanel trend={o.trend} /></div>
      <div className="grid md:grid-cols-3 gap-4"><LeaveMix mix={o.leaveMix} /><TopLate rows={o.topLate} /><Upcoming rows={o.upcomingLeaves} /></div>
    </>
  );
}
