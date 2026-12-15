import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Area, Donut, HBar, Ring } from '../components/charts';
import { Icon } from '../components/icons';
import { Badge, Empty, ErrorNote, StatusPill } from '../components/ui';
import { C, LEAVE_COLORS } from '../theme';

export const greeting = (d: Date) => (d.getHours() < 12 ? 'Good morning' : d.getHours() < 17 ? 'Good afternoon' : 'Good evening');

export function DashHeader({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-5 sm:mb-6">
      <div className="min-w-0">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-brass/10 ring-1 ring-brass/25 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-brass-dark">
          <Icon name="calendar" size={12} />{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
        <h1 className="text-[1.9rem] sm:text-[2.3rem] font-semibold mt-2.5 leading-[1.12]">{title}</h1>
        <p className="text-slate text-sm mt-1.5 leading-relaxed">{sub}</p>
      </div>
      <div className="grid grid-cols-1 min-[440px]:grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">{children}</div>
    </div>
  );
}

export function Kpi({ label, value, sub, color, icon, to }: { label: string; value: ReactNode; sub?: string; color: string; icon: string; to?: string }) {
  const body = (
    <div className="card card-hover relative overflow-hidden p-3.5 sm:p-4 h-full">
      <span className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${color}, ${color}55)` }} aria-hidden />
      <div className="flex items-start justify-between">
        <span className="size-9 sm:size-10 rounded-xl grid place-items-center ring-1" style={{ background: `linear-gradient(135deg, ${color}26, ${color}0d)`, color, boxShadow: `inset 0 0 0 1px ${color}30, 0 6px 14px -8px ${color}` }}><Icon name={icon} size={18} /></span>
        {to && <span className="text-slate-300"><Icon name="back" size={16} className="rotate-180" /></span>}
      </div>
      <p className="text-[1.7rem] sm:text-3xl font-display font-semibold leading-none mt-3 tabular-nums">{value}</p>
      <p className="text-[13px] sm:text-sm text-slate mt-1.5 font-medium">{label}</p>
      {sub && <p className="text-xs mt-0.5 font-semibold" style={{ color }}>{sub}</p>}
    </div>
  );
  return to ? <Link to={to} className="block h-full">{body}</Link> : body;
}

export const Panel = ({ title, action, children, className = '' }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`card p-4 sm:p-5 ${className}`}>
    <div className="flex items-center justify-between gap-3 mb-4">
      <h2 className="flex items-center gap-2.5 text-base font-semibold"><span className="h-5 w-1 rounded-full bg-gradient-to-b from-brass-light to-brass" aria-hidden />{title}</h2>{action}
    </div>
    {children}
  </section>
);

type Alert = { level: 'urgent' | 'warn' | 'info'; title: string; detail: string; link: string };
const LEVEL = { urgent: '#F43F5E', warn: '#D97706', info: '#4338CA' };
export function Alerts({ alerts }: { alerts: Alert[] }) {
  if (!alerts.length) return <div className="text-center py-6"><span className="inline-grid place-items-center size-10 rounded-full bg-teal/10 text-teal mb-2"><Icon name="check" /></span><p className="text-sm text-slate">Nothing needs attention. Every team is on track.</p></div>;
  return (
    <ul className="space-y-2">{alerts.map((a, i) => (
      <li key={i}><Link to={a.link} className="flex gap-3 rounded-lg p-3 border border-line hover:bg-slate-50 transition" style={{ borderLeft: `3px solid ${LEVEL[a.level]}` }}>
        <span style={{ color: LEVEL[a.level] }} className="mt-0.5"><Icon name="alert" size={18} /></span>
        <span><b className="block text-sm">{a.title}</b><span className="text-xs text-slate">{a.detail}</span></span></Link></li>))}</ul>
  );
}

export type Team = { id: string; name: string; color: string; description?: string; head: { id: string; name: string } | null; headStatus: string; members: number; present: number; late: number; onLeave: number; absent: number; notIn: number; todayRate: number | null; rate30: number | null; avgMinutes: number; pendingLeaves: number; coverNeeded: boolean };
export function TeamCard({ t }: { t: Team }) {
  const stat = (label: string, v: number, color: string) => <div className="rounded-xl bg-gradient-to-b from-slate-50 to-slate-100/70 ring-1 ring-line/60 py-2 text-center"><p className="text-lg font-semibold tabular-nums" style={{ color }}>{v}</p><p className="text-[11px] font-medium text-slate">{label}</p></div>;
  return (
    <div className="card card-hover overflow-hidden">
      <div className="h-1.5" style={{ background: `linear-gradient(90deg, ${t.color}, ${t.color}66)` }} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><h3 className="font-semibold truncate"><Link to={`/teams/${t.id}`} className="hover:underline underline-offset-2">{t.name}</Link></h3>
            <p className="text-xs text-slate">{t.head ? `Head: ${t.head.name}` : 'No team head yet'}, {t.members} {t.members === 1 ? 'person' : 'people'}</p></div>
          <Ring value={t.todayRate} size={56} color={t.color} label={`${t.name} attendance today`} />
        </div>
        <div className="grid grid-cols-4 gap-2 mt-3">{stat('In', t.present, C.green)}{stat('Late', t.late, '#D97706')}{stat('Leave', t.onLeave, C.sky)}{stat('Not in', t.notIn + t.absent, C.slate)}</div>
        <div className="mt-3"><div className="flex justify-between text-xs text-slate mb-1"><span>30-day attendance</span><b className="text-ink">{t.rate30 ?? '–'}%</b></div><HBar value={t.rate30} color={t.color} /></div>
        <div className="flex flex-wrap items-center gap-2 mt-3 text-xs">
          {t.avgMinutes > 0 && <span className="text-slate">Avg {Math.floor(t.avgMinutes / 60)}h {String(t.avgMinutes % 60).padStart(2, '0')}m a day</span>}
          {t.pendingLeaves > 0 && <Badge tone="warn">{t.pendingLeaves} leave pending</Badge>}
          {t.coverNeeded && <Link to={`/attendance?team=${t.id}`} className="ml-auto"><Badge tone="bad">Head away: mark attendance</Badge></Link>}
          <Link to={`/teams/${t.id}`} className="ml-auto text-brass-dark font-medium hover:underline underline-offset-2">Open team</Link>
        </div>
      </div>
    </div>
  );
}

export function Roster({ rows }: { rows: { id: string; name: string; isHead: boolean; status: string; checkIn: string | null }[] }) {
  if (!rows.length) return <Empty>No one is in this team yet.</Empty>;
  return (
    <ul className="grid sm:grid-cols-2 gap-2">{rows.map((r) => (
      <li key={r.id} className="flex items-center gap-3 rounded-lg border border-line p-2.5">
        <span className="size-9 rounded-full grid place-items-center font-bold text-white bg-gradient-to-br from-navy-3 to-navy-2 ring-2 ring-white shadow-sm">{(r.name || '?').trim().charAt(0).toUpperCase() || '?'}</span>
        <div className="min-w-0 flex-1"><p className="text-sm font-medium truncate">{r.name}{r.isHead && <span className="text-xs text-slate"> (you)</span>}</p></div>
        <StatusPill status={r.status} />
      </li>))}</ul>
  );
}

export const TrendPanel = ({ trend, color = C.teal }: { trend: { date: string; rate: number | null }[]; color?: string }) => (
  <Panel title="Attendance rate, last 14 days"><Area points={trend.map((t) => t.rate)} labels={trend.map((t) => t.date)} color={color} /></Panel>
);

export const LeaveMix = ({ mix }: { mix: { type: string; days: number }[] }) => (
  <Panel title="Leave taken this month">{mix.length === 0 ? <Empty>No approved leave this month.</Empty> :
    <Donut center="days" parts={mix.map((m) => ({ label: m.type, value: m.days, color: LEAVE_COLORS[m.type] ?? C.slate }))} />}</Panel>
);

export const TopLate = ({ rows }: { rows: { name: string; team: string; count: number; minutes: number }[] }) => (
  <Panel title="Late arrivals this month">{rows.length === 0 ? <Empty>No late arrivals. Well done.</Empty> :
    <ul className="space-y-2.5">{rows.map((r, i) => (
      <li key={r.name} className="flex items-center gap-3"><span className="size-7 rounded-full grid place-items-center text-xs font-bold bg-brass/10 text-brass-dark">{i + 1}</span>
        <div className="flex-1 min-w-0"><p className="text-sm font-medium truncate">{r.name}</p><p className="text-xs text-slate">{r.team}</p></div>
        <div className="text-right"><b className="text-sm">{r.count}×</b><p className="text-xs text-slate">{r.minutes} min</p></div></li>))}</ul>}</Panel>
);

export const Upcoming = ({ rows }: { rows: { name: string; type: string; from: string; to: string }[] }) => (
  <Panel title="Away now and coming up">{rows.length === 0 ? <Empty>No approved leave coming up.</Empty> :
    <ul className="space-y-2">{rows.map((r, i) => (
      <li key={i} className="flex items-center gap-3 text-sm"><span className="w-1 h-9 rounded-full" style={{ background: LEAVE_COLORS[r.type] ?? C.slate }} />
        <div className="flex-1"><p className="font-medium">{r.name}</p><p className="text-xs text-slate capitalize">{r.type}</p></div>
        <span className="text-xs text-slate">{r.from}{r.to !== r.from && ` → ${r.to.slice(5)}`}</span></li>))}</ul>}</Panel>
);

// ---- Attention board ----
type Notice = { _id: string; title: string; message: string; priority: 'info' | 'important' | 'urgent'; createdAt: string; acknowledged: boolean; recipients?: { name: string; acknowledged: boolean }[] };
const PRIORITY: Record<string, { color: string; label: string }> = { info: { color: '#4338CA', label: 'Info' }, important: { color: '#D97706', label: 'Important' }, urgent: { color: '#F43F5E', label: 'Urgent' } };

/** Admin only: post a notice to team heads and see who has acknowledged it. */
export function NoticeBoardAdmin({ teams }: { teams: { id: string; name: string }[] }) {
  const [items, setItems] = useState<Notice[]>([]); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const [f, setF] = useState({ title: '', message: '', priority: 'info', team: '' });
  const load = () => api<{ notices: Notice[] }>('/notices').then((r) => setItems(Array.isArray(r.notices) ? r.notices : [])).catch(() => {});
  useEffect(() => { load(); }, []);
  async function post(e: FormEvent) {
    e.preventDefault(); setErr(''); setOk('');
    try { const r = await api<{ sent: number }>('/notices', { method: 'POST', body: { ...f, team: f.team || undefined } }); setOk(`Sent to ${r.sent} team ${r.sent === 1 ? 'head' : 'heads'}.`); setF({ ...f, title: '', message: '' }); load(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Failed'); }
  }
  return (
    <Panel title="Attention board" action={<Badge tone="info">Team heads only</Badge>}>
      <form onSubmit={post} className="space-y-2.5 mb-4">
        <div className="grid sm:grid-cols-3 gap-2.5">
          <div className="sm:col-span-2"><input className="field" placeholder="Title, for example: Submit month-end sheets" required minLength={2} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Notice title" /></div>
          <select className="field" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} aria-label="Priority"><option value="info">Info</option><option value="important">Important</option><option value="urgent">Urgent</option></select>
        </div>
        <textarea className="field" rows={2} placeholder="What should team heads know or do?" required minLength={2} maxLength={600} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} aria-label="Notice message" />
        <div className="flex flex-wrap gap-2 items-center">
          <select className="field !w-auto" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })} aria-label="Send to"><option value="">All team heads</option>{teams.map((t) => <option key={t.id} value={t.id}>Head of {t.name}</option>)}</select>
          <button className="btn btn-primary">Post to team heads</button>
        </div>
        <ErrorNote message={err} />{ok && <p className="text-sm text-teal">{ok}</p>}
      </form>
      <ul className="space-y-2 max-h-64 overflow-auto">{items.length === 0 && <Empty>No notices posted yet.</Empty>}
        {items.map((n) => { const p = PRIORITY[n.priority]; const done = n.recipients?.filter((r) => r.acknowledged).length ?? 0; const total = n.recipients?.length ?? 0;
          return (<li key={n._id} className="rounded-lg border border-line p-3" style={{ borderLeft: `3px solid ${p.color}` }}>
            <div className="flex justify-between gap-2"><b className="text-sm">{n.title}</b>
              <button className="text-xs text-slate hover:text-coral" aria-label={`Delete ${n.title}`} onClick={async () => { await api(`/notices/${n._id}`, { method: 'DELETE' }); load(); }}>Delete</button></div>
            <p className="text-xs text-slate mt-0.5">{n.message}</p>
            <p className="text-xs mt-1.5 font-medium" style={{ color: done === total ? '#059669' : '#D97706' }}>{done} of {total} acknowledged{n.recipients && done < total && <span className="text-slate font-normal"> · waiting: {n.recipients.filter((r) => !r.acknowledged).map((r) => r.name).join(', ')}</span>}</p></li>);})}</ul>
    </Panel>
  );
}

/** Team head: notices from the admin that still need an acknowledgement. */
export function NoticesForHead({ notices, onDone }: { notices: { _id: string; title: string; message: string; priority: string; from?: string }[]; onDone: () => void }) {
  if (!notices.length) return null;
  return (
    <div className="space-y-2 mb-5">{notices.map((n) => { const p = PRIORITY[n.priority] ?? PRIORITY.info; return (
      <div key={n._id} className="card p-4 flex flex-wrap items-center gap-3 justify-between" style={{ borderLeft: `4px solid ${p.color}` }}>
        <div className="min-w-0"><p className="text-xs font-semibold" style={{ color: p.color }}>{p.label} · from {n.from ?? 'admin'}</p><p className="font-semibold">{n.title}</p><p className="text-sm text-slate">{n.message}</p></div>
        <button className="btn btn-ghost" onClick={async () => { await api(`/notices/${n._id}/ack`, { method: 'POST' }); onDone(); }}><Icon name="check" size={16} />Got it</button>
      </div>); })}</div>
  );
}

