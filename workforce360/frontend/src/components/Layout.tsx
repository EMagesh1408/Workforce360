import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api, roleLabel } from '../api';
import { useAuth } from '../auth';
import { Icon } from './icons';

// Sign-out cinematic (and framer-motion) loads on demand, not with the shell.
const Cinematic = lazy(() => import('./Cinematic').then((m) => ({ default: m.Cinematic })));
import { Footer } from './Footer';
import { Avatar, Badge } from './ui';
import { ErrorBoundary } from './ErrorBoundary';

type Note = { _id: string; title: string; message: string; read: boolean; createdAt: string; link?: string };
const REMIND_MS = 2 * 60 * 1000; // a dismissed reminder comes back after two minutes while notifications stay unseen
const ORG = (import.meta as unknown as { env: Record<string, string | undefined> }).env.VITE_ORG_NAME;
const TITLES: Record<string, string> = { '/': 'Dashboard', '/attendance': 'Attendance', '/leaves': 'Leave', '/teams': 'Teams', '/people': 'People', '/instructions': 'Instructions', '/reports': 'Reports', '/password': 'Account' };
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };

type NavItem = { to: string; label: string; icon: string; main: boolean };

export default function Layout() {
  const { user, setUser } = useAuth();
  const nav = useNavigate(); const { pathname } = useLocation();
  const [leaving, setLeaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [more, setMore] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [unread, setUnread] = useState(0);
  const [unseen, setUnseen] = useState(0);
  const [snoozeUntil, setSnoozeUntil] = useState(0);
  const [remindTick, setRemindTick] = useState(0);
  const unseenRef = useRef(0);
  const notifSeq = useRef(0); const pollSeq = useRef(0);
  const [installEvt, setInstallEvt] = useState<any>(null);
  useEffect(() => {
    const handler = (e: any) => { e.preventDefault(); setInstallEvt(e); };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const load = useCallback(() => {
    const mine = ++notifSeq.current;
    return api<{ notifications: Note[]; unread: number; unseen: number }>('/notifications')
      .then((r) => { if (notifSeq.current !== mine) return; unseenRef.current = r.unseen; setNotes(r.notifications); setUnread(r.unread); setUnseen(r.unseen); })
      .catch(() => {});
  }, []);
  // The 20s poll asks for counts only (one light aggregation server-side);
  // the full list is fetched on open, and in the background when a new
  // unseen notification arrives so the panel is ready. Hidden tabs don't
  // poll at all — they only burned data/battery and kept Render busy.
  const pollCounts = useCallback(() => {
    if (document.hidden) return;
    const mine = ++pollSeq.current;
    api<{ unread: number; unseen: number }>('/notifications?counts=1').then((r) => {
      if (pollSeq.current !== mine) return;
      setUnread(r.unread); setUnseen(r.unseen);
      if (r.unseen > unseenRef.current) load();
      unseenRef.current = r.unseen;
    }).catch(() => {});
  }, [load]);
  useEffect(() => { window.scrollTo(0, 0); }, []); // start aligned at the top when arriving via the login animation
  useEffect(() => {
    load();
    const t = setInterval(pollCounts, 20000);
    const onVisible = () => { if (!document.hidden) pollCounts(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [load, pollCounts]);
  useEffect(() => { setOpen(false); setMore(false); setMenu(false); }, [pathname]);
  // Escape closes any open popover/sheet.
  useEffect(() => {
    if (!open && !menu && !more) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setMenu(false); setMore(false); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, menu, more]);
  // Re-render exactly when a snoozed reminder expires (the 20s poll alone
  // may be skipped while the tab is hidden, snoozing the banner forever).
  useEffect(() => {
    if (!snoozeUntil) return;
    const ms = snoozeUntil - Date.now();
    if (ms <= 0) return;
    const t = setTimeout(() => setRemindTick((x) => x + 1), ms + 50);
    return () => clearTimeout(t);
  }, [snoozeUntil]);
  void remindTick; // re-evaluates showReminder below when it changes
  useEffect(() => { document.title = unseen > 0 ? `(${unseen}) Workforce360` : 'Workforce360'; }, [unseen]);

  /** Opening the list counts as seeing it: the dashboard reminder banner stops. */
  async function togglePanel() {
    const next = !open; setOpen(next); setMore(false);
    if (next) await load(); // fresh list each time the panel opens
    // Read the ref (updated by load) rather than the render-scope `unseen`,
    // which is stale by the time the await above resolves.
    if (next && unseenRef.current > 0) { setUnseen(0); unseenRef.current = 0; await api('/notifications/seen', { method: 'POST' }).catch(() => {}); load(); }
  }
  async function installApp() {
    const ev = installEvt as { prompt: () => void; userChoice: Promise<{ outcome: string }> } | null;
    if (!ev) return;
    ev.prompt();
    await ev.userChoice.catch(() => undefined);
    setInstallEvt(null); setMenu(false); setMore(false);
  }
  // Sign-out completes only when BOTH the API call has settled AND the bye
  // animation has finished, with a hard safety cap so a slow/waking backend
  // can never leave an invisible overlay trapping clicks and scroll.
  const logoutApiDone = useRef(false);
  const logoutAnimDone = useRef(false);
  const logoutSafety = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (logoutSafety.current) clearTimeout(logoutSafety.current); }, []);
  const finishLogout = () => { if (logoutSafety.current) clearTimeout(logoutSafety.current); setUser(null); };
  async function logout() {
    if (leaving) return;
    setLeaving(true); setMenu(false); setMore(false);
    logoutApiDone.current = false; logoutAnimDone.current = false;
    if (logoutSafety.current) clearTimeout(logoutSafety.current);
    logoutSafety.current = setTimeout(finishLogout, 6000);
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    logoutApiDone.current = true;
    if (logoutAnimDone.current) finishLogout();
  }
  if (!user) return null;
  const staff = user.role !== 'employee'; const admin = user.role === 'admin';
  const items: NavItem[] = [
    { to: '/', label: 'Dashboard', icon: 'home', main: true }, { to: '/attendance', label: 'Attendance', icon: 'clock', main: true }, { to: '/leaves', label: 'Leave', icon: 'calendar', main: true },
    ...(admin ? [{ to: '/teams', label: 'Teams', icon: 'users', main: true }, { to: '/people', label: 'People', icon: 'userplus', main: false }] : []),
    ...(user.role === 'team_head' ? [{ to: '/people', label: 'My team', icon: 'users', main: true }] : []),
    { to: '/instructions', label: 'Instructions', icon: 'megaphone', main: false },
    ...(staff ? [{ to: '/reports', label: 'Reports', icon: 'chart', main: false }] : []),
  ];
  const side = ({ isActive }: { isActive: boolean }) => `group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 ${isActive ? 'bg-gradient-to-r from-white/15 to-white/5 text-white ring-1 ring-white/15 shadow-lg shadow-black/10' : 'text-[#a7b2cc] hover:bg-white/5 hover:text-white hover:translate-x-0.5'}`;
  const tab = ({ isActive }: { isActive: boolean }) => `relative flex-1 min-w-0 flex flex-col items-center gap-1 pt-2.5 pb-2 text-[10.5px] leading-tight font-semibold transition-colors ${isActive ? 'text-brass-light' : 'text-[#8B93B8] hover:text-white'}`;
  const showReminder = unseen > 0 && !open && Date.now() >= snoozeUntil;
  const moreActive = items.filter((i) => !i.main).some((i) => pathname.startsWith(i.to)) || pathname === '/password';
  const mainItems = items.filter((i) => i.main); const extraItems = items.filter((i) => !i.main);

  const navLink = (i: NavItem) => (
    <NavLink key={i.to + i.label} to={i.to} end={i.to === '/'} className={side}>
      {({ isActive }) => (<>
        <span className={`transition-colors ${isActive ? 'text-brass-light' : 'text-[#8B93B8] group-hover:text-white'}`}><Icon name={i.icon} size={19} /></span>
        {i.label}
        {isActive && <span className="ml-auto size-1.5 rounded-full bg-brass-light shadow-[0_0_8px_2px_#A78BFA88]" aria-hidden />}
      </>)}
    </NavLink>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden lg:flex lg:w-72 lg:h-screen lg:sticky lg:top-0 flex-col p-5 sidebar-bg text-white border-r border-white/10 shadow-2xl">
        <div className="px-1 pb-6 mb-6 border-b border-white/10">
          <div className="flex items-center gap-3.5">
            <span className="size-11 rounded-2xl grid place-items-center text-white font-display font-bold text-xl shadow-lg shadow-[#5F68C3]/40 ring-1 ring-white/40" style={{ background: 'linear-gradient(135deg,#5F68C3,#48509E)' }}>W</span>
            <span className="min-w-0">
              <span className="block font-display text-[1.35rem] leading-tight font-semibold tracking-tight">Workforce<span className="text-gradient-brass">360</span></span>
              <span className="block text-[10px] uppercase tracking-[0.18em] text-[#9BA3CC] mt-0.5 truncate">{ORG || 'People operations, beautifully organised'}</span>
            </span>
          </div>
        </div>
        <nav className="flex flex-col gap-1.5 flex-1 overflow-y-auto" aria-label="Main">
          <p className="eyebrow text-[#7C86AD] px-3.5 pt-1 pb-2">Workspace</p>
          {mainItems.map(navLink)}
          {extraItems.length > 0 && <>
            <p className="eyebrow text-[#7C86AD] px-3.5 pt-5 pb-2">Manage</p>
            {extraItems.map(navLink)}
          </>}
        </nav>
        <div className="glass rounded-2xl p-4 mt-4 shadow-xl shadow-black/20">
          <div className="flex items-center gap-3">
            <Avatar name={user.name} color="#5F68C3" size={42} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold truncate leading-tight">{user.name}</p>
              <p className="text-[#9BA3CC] text-xs truncate">{roleLabel[user.role] ?? user.role}{user.headedTeam ? ` · ${user.headedTeam.name}` : ''}</p>
            </div>
          </div>
          <button className="mt-3.5 w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/5 ring-1 ring-white/10 px-3 py-2 text-xs font-semibold text-[#C7CDF2] hover:text-white hover:bg-white/10 hover:ring-brass/40 transition" onClick={() => nav('/password')}>
            <Icon name="key" size={14} />Change password
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 pb-28 lg:pb-0 flex flex-col min-h-screen">
        <header className="sticky top-0 z-30 flex items-center gap-3 px-4 sm:px-8 h-16 bg-canvas/80 backdrop-blur-xl border-b border-line/70 shadow-[0_10px_36px_-18px_rgb(15,23,41,.25)]">
          <span className="lg:hidden flex items-center gap-2.5 font-display text-lg font-semibold"><span className="size-8 rounded-xl grid place-items-center text-white text-sm font-bold shadow-md shadow-[#5F68C3]/40" style={{ background: 'linear-gradient(135deg,#5F68C3,#48509E)' }}>W</span>Workforce<span className="text-[#5F68C3] -ml-2.5">360</span></span>
          <h2 className="hidden lg:flex items-center gap-3 text-base font-semibold text-ink"><span className="h-5 w-1 rounded-full bg-gradient-to-b from-brass-light to-brass" aria-hidden />{TITLES[pathname] ?? (pathname.startsWith('/teams/') ? 'Team' : '')}</h2>
          <div className="ml-auto flex items-center gap-2 relative">
            <button className="btn btn-ghost !px-3 !rounded-full relative shadow-sm" aria-label={`Notifications, ${unread} unread`} aria-expanded={open} onClick={togglePanel}>
              <Icon name="bell" />{unread > 0 && <span className="absolute -top-1 -right-1 bg-gradient-to-br from-coral to-[#8a3626] text-white rounded-full text-[10px] font-bold min-w-4 h-4 px-0.5 grid place-items-center ring-2 ring-canvas shadow">{unread}</span>}
            </button>
            <button className="flex items-center gap-2.5 rounded-full border border-line bg-white/90 py-1 pl-1 pr-2.5 sm:pr-3 shadow-sm transition hover:border-brass hover:shadow" onClick={() => { setMenu(!menu); setOpen(false); }} aria-expanded={menu} aria-label="Account menu">
              <Avatar name={user.name} color="#5F68C3" size={32} />
              <span className="hidden sm:block text-left leading-tight">
                <span className="block text-[13px] font-semibold truncate max-w-[9rem]">{user.name}</span>
                <span className="block text-[11px] text-slate truncate max-w-[9rem]">{roleLabel[user.role] ?? user.role}</span>
              </span>
              <span className={`hidden sm:block text-slate transition-transform ${menu ? '-rotate-90' : 'rotate-90'}`}><Icon name="back" size={14} /></span>
            </button>
            {menu && (<>
              <button className="fixed inset-0 z-30 cursor-default" aria-label="Close account menu" tabIndex={-1} onClick={() => setMenu(false)} />
              <div className="absolute right-0 top-[calc(100%+8px)] z-40 w-72 rounded-2xl border border-line bg-white p-2 shadow-2xl shadow-navy/20 fade origin-top-right">
                <div className="flex items-center gap-3 px-3 py-2.5">
                  <Avatar name={user.name} color="#5F68C3" size={44} />
                  <div className="min-w-0">
                    <p className="font-semibold truncate leading-tight">{user.name}</p>
                    <p className="text-xs text-slate truncate">{user.email}</p>
                    <p className="mt-1 flex gap-1.5"><Badge tone={user.role === 'admin' ? 'info' : user.role === 'team_head' ? 'warn' : 'neutral'}>{roleLabel[user.role] ?? user.role}</Badge>{user.headedTeam && <Badge tone="ok">{user.headedTeam.name}</Badge>}</p>
                  </div>
                </div>
                <div className="my-1.5 border-t border-line/70" />
                <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink transition hover:bg-slate-50" onClick={() => { setMenu(false); nav('/password'); }}>
                  <span className="text-brass-dark"><Icon name="key" size={17} /></span>Change password
                </button>
                {installEvt && <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink transition hover:bg-slate-50" onClick={installApp}><span className="text-brass-dark"><Icon name="download" size={17} /></span>Install app</button>}
                <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-coral transition hover:bg-coral/10 disabled:opacity-50" onClick={logout} disabled={leaving}>
                  <Icon name="out" size={17} />{leaving ? 'Signing out…' : 'Sign out'}
                </button>
              </div></>)}
            {open && (<>
              <button className="fixed inset-0 z-30 cursor-default" aria-label="Close notifications" tabIndex={-1} onClick={() => setOpen(false)} />
              <div className="fixed sm:absolute z-40 inset-x-3 sm:inset-x-auto top-[4.5rem] sm:top-12 sm:right-0 sm:w-[24rem] max-h-[70vh] overflow-auto rounded-2xl bg-white border border-line shadow-2xl p-2 fade">
                <div className="flex justify-between items-center px-2 py-1.5"><b className="text-sm">Notifications</b>
                  <button className="text-sm text-brass-dark font-semibold hover:underline underline-offset-2" onClick={async () => { try { await api('/notifications/read-all', { method: 'POST' }); } catch { /* reload below resyncs counts */ } load(); }}>Mark all read</button></div>
                {notes.length === 0 && <p className="text-sm text-slate p-4 text-center">You are all caught up.</p>}
                {notes.map((n) => (
                  <button key={n._id} className={`block w-full text-left rounded-xl p-3 text-sm transition hover:bg-slate-50 ${n.read ? '' : 'bg-brass/10 ring-1 ring-brass/20'}`}
                    onClick={async () => { try { await api(`/notifications/${n._id}/read`, { method: 'POST' }); } catch { load(); return; } setOpen(false); load(); if (n.link) nav(n.link); }}>
                    <span className="flex justify-between gap-3"><b>{n.title}</b><span className="text-[11px] text-slate shrink-0">{ago(n.createdAt)}</span></span><span className="text-slate block mt-0.5 leading-relaxed">{n.message}</span>
                  </button>
                ))}
              </div></>)}
          </div>
        </header>

        {showReminder && (
          <div role="status" aria-live="polite" className="sticky top-16 z-20 text-white fade border-b border-brass/40 shadow-lg shadow-navy/20" style={{ background: 'linear-gradient(90deg,#171233,#4F46E5 55%,#171233)' }}>
            <div className="px-4 sm:px-8 py-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="flex items-center gap-2.5 min-w-0"><span className="size-2 rounded-full bg-brass-light animate-pulse shrink-0 shadow-[0_0_10px_2px_#A78BFA99]" /><span><b>{unseen} new {unseen === 1 ? 'notification' : 'notifications'}</b> waiting for you</span></span>
              <span className="ml-auto flex items-center gap-3">
                <button className="btn btn-brass !py-1.5 !px-4 !rounded-full" onClick={togglePanel}>View</button>
                <button className="text-[#B9C0E8] hover:text-white text-xs font-medium underline underline-offset-2" onClick={() => setSnoozeUntil(Date.now() + REMIND_MS)}>Remind me in 2 min</button>
              </span>
            </div>
          </div>)}

        <main className="px-4 sm:px-8 py-6 sm:py-8 max-w-[1340px] w-full flex-1">
          <div key={pathname} className="page-in"><ErrorBoundary key={pathname} inline><Outlet /></ErrorBoundary></div>
        </main>
        <Footer />
      </div>

      {more && (<>
        <button className="lg:hidden fixed inset-0 z-30 bg-navy/50 backdrop-blur-[2px] fade cursor-default" aria-label="Close menu" tabIndex={-1} onClick={() => setMore(false)} />
        <div className="lg:hidden fixed z-40 inset-x-3 bottom-24 max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-3xl sidebar-bg text-white border border-white/10 shadow-2xl p-3 rise" role="menu">
          <div className="flex items-center gap-3 px-2 pb-3 mb-2 border-b border-white/10"><Avatar name={user.name} color="#5F68C3" /><div className="min-w-0"><p className="font-semibold truncate">{user.name}</p><p className="text-xs text-[#9BA3CC] truncate">{roleLabel[user.role] ?? user.role}{user.headedTeam ? ` · ${user.headedTeam.name}` : ''}</p></div></div>
          {[...items.filter((i) => !i.main), { to: '/password', label: 'Change password', icon: 'key', main: false }].map((i) => (
            <NavLink key={i.to} to={i.to} role="menuitem" className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-3 text-[15px] font-medium transition ${isActive ? 'bg-white/10 text-white ring-1 ring-white/15' : 'text-[#C7CDF2] hover:bg-white/5 hover:text-white'}`}><span className="text-brass-light"><Icon name={i.icon} size={19} /></span>{i.label}</NavLink>))}
          {installEvt && <button role="menuitem" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[15px] font-medium text-[#C7CDF2] transition hover:bg-white/5 hover:text-white" onClick={installApp}><span className="text-brass-light"><Icon name="download" size={19} /></span>Install app</button>}
          <button role="menuitem" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[15px] font-medium text-[#f0a08e] hover:bg-coral/15 transition" onClick={logout}><Icon name="out" size={19} />Sign out</button>
        </div></>)}

      <nav className="lg:hidden fixed bottom-3 inset-x-3 z-40 flex rounded-3xl sidebar-bg border border-white/10 shadow-2xl shadow-navy/50 px-2 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-1" aria-label="Main">
        {items.filter((i) => i.main).map((i) => <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => tab({ isActive: isActive && !more })}><Icon name={i.icon} size={21} /><span className="truncate max-w-full px-0.5">{i.to === '/' ? 'Home' : i.label}</span></NavLink>)}
        <button className={tab({ isActive: more || moreActive })} aria-expanded={more} onClick={() => { setMore(!more); setOpen(false); }}><Icon name="menu" size={21} />More</button>
      </nav>
      {leaving && <Suspense fallback={null}><Cinematic mode="bye" text={`See you tomorrow, ${(user.name || '').split(' ')[0] || 'there'}`} sub="Signing you out securely" onDone={() => { logoutAnimDone.current = true; if (logoutApiDone.current) finishLogout(); }} /></Suspense>}
    </div>
  );
}
