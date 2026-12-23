import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import Admin from '../dashboard/Admin';
import Head from '../dashboard/Head';
import Employee from '../dashboard/Employee';

export default function Dashboard() {
  const { user } = useAuth();
  const [d, setD] = useState<any>(); const [err, setErr] = useState('');
  const seq = useRef(0);
  const load = useCallback(() => {
    const mine = ++seq.current;
    // Clear any earlier error on success — otherwise one transient failure
    // (e.g. backend asleep) bricks this page even after the poll recovers.
    api('/dashboard', { cacheTtl: 30000 })
      .then((r) => { if (seq.current === mine) { setD(r); setErr(''); } })
      .catch((e) => { if (seq.current === mine) setErr(e.message); });
  }, []);
  useEffect(load, [load]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) load(); }, 60000); return () => clearInterval(t); }, [load]);
  if (!d) {
    if (err) return <p role="alert" className="text-coral">{err}</p>;
    return (
      <div role="status" aria-label="Loading your dashboard">
        <div className="skeleton h-24 mb-5" />
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-5">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton h-28" />)}</div>
        <div className="skeleton h-72" />
      </div>
    );
  }
  const staff = user!.role !== 'employee';
  if ((staff && !d.overview) || (!staff && !d.personal)) return <p role="alert" className="text-coral">The dashboard could not load. Please refresh the page.</p>;
  // A failed background poll must not wipe the dashboard the user is looking at:
  // keep the last good data visible and show the error as a small notice.
  const notice = err ? <p role="alert" className="text-coral text-sm mb-3">{err}</p> : null;
  if (user!.role === 'admin') return <>{notice}<Admin o={d.overview} /></>;
  if (user!.role === 'team_head') return <>{notice}<Head o={d.overview} reload={load} /></>;
  return <>{notice}<Employee p={d.personal} reload={load} /></>;
}
