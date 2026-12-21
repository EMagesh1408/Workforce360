import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import Admin from '../dashboard/Admin';
import Head from '../dashboard/Head';
import Employee from '../dashboard/Employee';

export default function Dashboard() {
  const { user } = useAuth();
  const [d, setD] = useState<any>(); const [err, setErr] = useState('');
  const load = useCallback(() => { api('/dashboard', { cacheTtl: 30000 }).then(setD).catch((e) => setErr(e.message)); }, []);
  useEffect(load, [load]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) load(); }, 60000); return () => clearInterval(t); }, [load]);
  if (err) return <p role="alert" className="text-coral">{err}</p>;
  if (!d) return (
    <div role="status" aria-label="Loading your dashboard">
      <div className="skeleton h-24 mb-5" />
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-5">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton h-28" />)}</div>
      <div className="skeleton h-72" />
    </div>
  );
  const staff = user!.role !== 'employee';
  if ((staff && !d.overview) || (!staff && !d.personal)) return <p role="alert" className="text-coral">The dashboard could not load. Please refresh the page.</p>;
  if (user!.role === 'admin') return <Admin o={d.overview} />;
  if (user!.role === 'team_head') return <Head o={d.overview} reload={load} />;
  return <Employee p={d.personal} reload={load} />;
}
