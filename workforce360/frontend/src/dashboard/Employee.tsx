import { Link } from 'react-router-dom';
import { fmtHours } from '../api';
import { useAuth } from '../auth';
import { Bars, Donut } from '../components/charts';
import { CheckInCard } from '../components/CheckInCard';
import { Icon } from '../components/icons';
import { Register } from '../components/Register';
import { Empty } from '../components/ui';
import { DashHeader, Kpi, Panel, greeting } from './parts';
import { C, LEAVE_COLORS } from '../theme';

export default function Employee({ p, reload }: { p: any; reload: () => void }) {
  const { user } = useAuth();
  const taken = Object.entries(p.leaveTaken as Record<string, number>).map(([label, value]) => ({ label, value, color: LEAVE_COLORS[label] ?? C.slate }));
  return (
    <>
      <DashHeader title={`${greeting(new Date())}, ${(user!.name || '').split(' ')[0] || 'there'}`} sub={`${user!.designation || 'Employee'}. Your shift is ${user!.shift.startTime} to ${user!.shift.endTime}.`}>
        <Link to="/leaves" className="btn btn-primary"><Icon name="calendar" size={16} />Apply for leave</Link>
      </DashHeader>
      <div className="mb-5"><CheckInCard onChange={reload} /></div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
        <Kpi label="This week" value={fmtHours(p.weekMinutes)} color={C.teal} icon="clock" to="/attendance" />
        <Kpi label="This month" value={fmtHours(p.monthMinutes)} color={C.sky} icon="trend" to="/attendance" />
        <Kpi label="Days worked" value={p.monthDays} sub={`${p.monthLate} late`} color={C.violet} icon="check" />
        <Kpi label="Overtime, month" value={fmtHours(p.monthOvertime)} color={C.amber} icon="sun" />
        <Kpi label="Leave pending" value={p.pendingLeaves} color="#F43F5E" icon="calendar" to="/leaves" />
      </div>
      <div className="mb-5"><Register mode="self" reload={reload} /></div>
      <div className="grid lg:grid-cols-3 gap-4">
        <Panel title="Hours, last 7 days" className="lg:col-span-2"><Bars data={p.last7.map((d: any) => ({ label: d.date.slice(8), value: d.minutes / 60 }))} /></Panel>
        <Panel title="Leave taken this year">{taken.length === 0 ? <Empty>You have not taken leave this year.</Empty> : <Donut parts={taken} center="days" />}</Panel>
      </div>
    </>
  );
}
