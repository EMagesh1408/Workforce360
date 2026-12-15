import { useState, type FormEvent } from 'react';
import { api, ApiError, type Me } from '../api';
import { useAuth } from '../auth';
import { Card, ErrorNote, Label, PageTitle } from '../components/ui';
import { Footer } from '../components/Footer';

export default function ChangePassword({ forced = false }: { forced?: boolean }) {
  const { setUser } = useAuth();
  const [currentPassword, setCur] = useState(''); const [newPassword, setNew] = useState('');
  const [error, setError] = useState(''); const [done, setDone] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    try { const r = await api<{ user: Me }>('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }); setDone(true); setCur(''); setNew(''); setUser(r.user); }
    catch (err) { setError(err instanceof ApiError ? err.message : 'Could not change the password'); }
  }
  const form = (
    <Card className="max-w-md">
      <form onSubmit={submit} className="space-y-4">
        <Label text={forced ? "Temporary password you were given" : "Current password"}><input className="field" type="password" autoComplete="current-password" required value={currentPassword} onChange={(e) => setCur(e.target.value)} /></Label>
        <Label text="New password (10+ characters, letters and numbers)"><input className="field" type="password" autoComplete="new-password" required minLength={10} value={newPassword} onChange={(e) => setNew(e.target.value)} /></Label>
        <ErrorNote message={error} />
        {done && <p className="text-sm text-teal">Password changed.</p>}
        <button className="btn btn-primary">Save new password</button>
      </form>
    </Card>
  );
  if (!forced) return <><PageTitle title="Change password" />{form}</>;
  return <div className="min-h-screen bg-navy flex flex-col"><div className="flex-1 grid place-items-center p-4"><div className="w-full max-w-md"><h1 className="text-white text-2xl font-semibold mb-1">Choose your own password</h1><p className="text-[#B9C0E8] text-sm mb-4">You signed in with a temporary password. Enter it as your current password, then choose a new one.</p>{form}</div></div><Footer dark /></div>;
}
