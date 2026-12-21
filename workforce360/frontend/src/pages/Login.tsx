import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { api, ApiError, type Me } from '../api';
import { useAuth } from '../auth';
import { ErrorNote } from '../components/ui';
import { Icon } from '../components/icons';

// The welcome cinematic (and framer-motion with it) loads only after a
// successful sign-in, so the sign-in page itself stays light on first paint.
const Cinematic = lazy(() => import('../components/Cinematic').then((m) => ({ default: m.Cinematic })));

/** Deep-midnight-navy brand panel artwork: two thick silk ribbons flowing
 *  diagonally across the panel — cyan -> indigo above, violet -> pink below —
 *  each with a blurred glow copy beneath its crisp band, a royal-blue base
 *  wave along the bottom, corner aurora glows, and star dust in the navy
 *  gaps. Drawn with preserveAspectRatio="slice" so the ribbons keep their
 *  shape at any panel size. On mobile (stacked layout) a white wave along
 *  the panel's bottom edge resolves into the form section below.
 *  Pure decoration (aria-hidden); ribbons drift on their own CSS clocks
 *  (index.css: login-wave-*). */
function LoginWaves() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="login-navy" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#060B36" /><stop offset="45%" stopColor="#0A1045" /><stop offset="100%" stopColor="#141F75" />
          </linearGradient>
          <radialGradient id="login-glow-cyan" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity=".5" /><stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="login-glow-violet" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity=".55" /><stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="login-glow-pink" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#E879F9" stopOpacity=".4" /><stop offset="100%" stopColor="#E879F9" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="login-ribbon-cyan" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38BDF8" /><stop offset="55%" stopColor="#2563EB" /><stop offset="100%" stopColor="#6366F1" />
          </linearGradient>
          <linearGradient id="login-ribbon-pink" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#7C3AED" /><stop offset="55%" stopColor="#A855F7" /><stop offset="100%" stopColor="#E879F9" />
          </linearGradient>
          <linearGradient id="login-ribbon-blue" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#2563EB" /><stop offset="60%" stopColor="#4F46E5" /><stop offset="100%" stopColor="#8B5CF6" />
          </linearGradient>
          <filter id="login-soft" filterUnits="userSpaceOnUse" x="0" y="0" width="1440" height="900">
            <feGaussianBlur stdDeviation="18" />
          </filter>
        </defs>
        <rect width="1440" height="900" fill="url(#login-navy)" />
        <ellipse cx="1250" cy="-40" rx="560" ry="320" fill="url(#login-glow-violet)" opacity=".5" />
        <ellipse cx="60" cy="60" rx="460" ry="280" fill="url(#login-glow-cyan)" opacity=".45" />
        <ellipse cx="1400" cy="640" rx="420" ry="260" fill="url(#login-glow-pink)" opacity=".35" />
        {/* Blurred glow under-layers (drawn first; the crisp bands sit on top). */}
        <path className="login-wave-b" filter="url(#login-soft)" fill="url(#login-ribbon-pink)" opacity=".5" d="M-160,520 C300,400 650,580 1000,480 C1220,420 1400,450 1600,420 L1600,525 C1350,560 1150,525 880,590 C520,675 180,560 -160,625 Z" />
        <path className="login-wave-a" filter="url(#login-soft)" fill="url(#login-ribbon-cyan)" opacity=".45" d="M-160,170 C300,50 700,295 1050,185 C1250,125 1400,150 1600,115 L1600,230 C1350,270 1120,255 880,330 C520,435 180,295 -160,315 Z" />
        {/* Royal-blue base wave along the bottom of the panel. */}
        <path className="login-wave-d" fill="url(#login-ribbon-blue)" opacity=".85" d="M-160,770 C350,665 750,815 1100,725 C1300,675 1450,695 1600,670 L1600,900 L-160,900 Z" />
        {/* Crisp silk bands: violet -> pink below, cyan -> indigo above. */}
        <path className="login-wave-b" fill="url(#login-ribbon-pink)" opacity=".92" d="M-160,520 C300,400 650,580 1000,480 C1220,420 1400,450 1600,420 L1600,525 C1350,560 1150,525 880,590 C520,675 180,560 -160,625 Z" />
        <path className="login-wave-a" fill="url(#login-ribbon-cyan)" opacity=".92" d="M-160,170 C300,50 700,295 1050,185 C1250,125 1400,150 1600,115 L1600,230 C1350,270 1120,255 880,330 C520,435 180,295 -160,315 Z" />
        {/* Sparse star dust in the navy field. */}
        <g fill="#FFFFFF">
          <circle cx="180" cy="80" r="2.2" opacity=".7" /><circle cx="460" cy="55" r="1.8" opacity=".5" />
          <circle cx="760" cy="105" r="2" opacity=".6" /><circle cx="1060" cy="65" r="1.7" opacity=".5" />
          <circle cx="1330" cy="115" r="2.2" opacity=".65" /><circle cx="1180" cy="305" r="1.8" opacity=".45" />
          <circle cx="90" cy="60" r="1.6" opacity=".4" />
        </g>
      </svg>
      {/* Mobile-only white wave resolving the panel into the form below. */}
      <svg className="absolute inset-x-0 bottom-0 h-14 w-full lg:hidden" viewBox="0 0 1440 120" preserveAspectRatio="none">
        <path fill="#FFFFFF" d="M0,66 C360,22 760,98 1120,52 C1260,34 1360,42 1440,58 V120 H0 Z" />
      </svg>
    </div>
  );
}

export default function Login() {
  const { setUser } = useAuth();
  // Brief deep-navy splash on arrival (CSS morph into the header wordmark);
  // removed from the DOM once it has faded so it never intercepts clicks.
  const [splash, setSplash] = useState(true);
  useEffect(() => { const t = setTimeout(() => setSplash(false), 1500); return () => clearTimeout(t); }, []);
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [caps, setCaps] = useState(false);
  const [remember, setRemember] = useState(true);
  const emailRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0); // always start aligned at the top (e.g. returning here after sign-out)
    const saved = localStorage.getItem('wf_email'); if (saved) setEmail(saved);
    // Autofocus on phones makes the browser zoom/scroll to the field and pop
    // the keyboard on load — only pre-focus on precise pointers (desktop).
    if (window.matchMedia('(pointer: fine)').matches) emailRef.current?.focus({ preventScroll: true });
  }, []);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [slow, setSlow] = useState(false);
  const [entering, setEntering] = useState<Me | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true); setSlow(false);
    // Dismiss the phone keyboard now, before the animation plays, so its
    // viewport resize doesn't snap/zoom the screen mid-cinematic.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.scrollTo(0, 0); // phone browsers scroll to the focused field; reset so the next screen starts aligned at the top
    const wake = setTimeout(() => setSlow(true), 5000);
    try {
      const { user } = await api<{ user: Me }>('/auth/login', { method: 'POST', body: { email, password } });
      if (remember) localStorage.setItem('wf_email', email.trim()); else localStorage.removeItem('wf_email');
      setEntering(user);
      void api('/dashboard', { cacheTtl: 30000 }).catch(() => {}); // prefetch (cached) while the welcome animation plays
      setTimeout(() => setUser(user), 2900); // let the 2.9s check -> vortex -> emblem sequence finish
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Could not reach the server. Please try again in a moment.'); setBusy(false); }
    finally { clearTimeout(wake); setSlow(false); }
  }

  return (
    <div className="relative flex min-h-[100svh] flex-col overflow-x-clip bg-white text-ink lg:flex-row">
      {splash && (
        <div className="login-splash fixed inset-0 z-50 grid place-items-center bg-[#0A1045]" aria-hidden>
          <div className="login-splash-logo flex items-center gap-3.5">
            <span className="grid size-16 place-items-center rounded-[20px] bg-gradient-to-br from-[#2563EB] via-[#6366F1] to-[#E879F9] text-3xl font-bold text-white shadow-xl shadow-indigo-950/40 ring-1 ring-white/40">W</span>
            <span className="text-[2rem] font-bold tracking-tight text-white">Workforce<span className="text-sky-300">360</span></span>
          </div>
        </div>
      )}

      {/* Brand panel: navy silk-ribbon showcase (hero strip on mobile). */}
      <aside className="relative shrink-0 overflow-hidden bg-[#070B33] lg:w-[55%] xl:w-[57%]">
        <LoginWaves />
        <div className="relative z-10 flex h-full flex-col px-5 pb-24 pt-5 sm:px-8 sm:pt-7 lg:px-10 lg:pb-10 xl:px-14">
          <span className="login-logo-in flex items-center gap-3 self-start">
            <span className="group relative grid size-10 overflow-hidden place-items-center rounded-[13px] bg-gradient-to-br from-[#2563EB] via-[#6366F1] to-[#E879F9] text-lg font-bold text-white shadow-lg shadow-indigo-500/40 ring-1 ring-white/40">W<span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-700 group-hover:translate-x-[320%]" aria-hidden /></span>
            <span className="text-xl font-bold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(10,16,69,.45)]">Workforce<span className="text-sky-300">360</span></span>
          </span>

          <div className="login-reveal mt-9 max-w-[540px] sm:mt-11 lg:my-auto" style={{ animationDelay: '1.05s' }}>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-200 ring-1 ring-white/15 backdrop-blur-sm"><span className="size-1.5 rounded-full bg-cyan-300" aria-hidden />People operations, simplified</p>
            <h2 className="login-title mt-4 text-[1.8rem] font-bold leading-[1.12] tracking-tight text-white drop-shadow-[0_2px_16px_rgba(5,10,40,0.45)] sm:text-4xl xl:text-[2.9rem]">Every workday,<br />beautifully in sync.</h2>
            <p className="mt-4 max-w-[460px] text-[15px] leading-relaxed text-slate-100/90 drop-shadow-[0_1px_10px_rgba(5,10,40,0.5)]">Attendance, leave, teams and tasks — one calm workspace for admins, team heads and employees.</p>
            <ul className="mt-7 hidden space-y-3 lg:block">
              {['One-tap attendance and check-ins', 'Leave requests approved in seconds', 'Teams and tasks, always up to date'].map((t) => (
                <li key={t} className="flex items-center gap-3 text-sm font-medium text-slate-200">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#2563EB] to-[#8B5CF6] text-white shadow-md shadow-indigo-950/40"><Icon name="check" size={13} /></span>{t}
                </li>
              ))}
            </ul>
            {/* Floating product widgets (decorative). */}
            <div className="mt-10 hidden gap-4 lg:flex" aria-hidden>
              <div className="float-y w-60 rounded-2xl bg-white/10 p-4 shadow-xl shadow-indigo-950/30 ring-1 ring-white/15 backdrop-blur-md">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/60">Attendance today</span>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300"><span className="size-1.5 rounded-full bg-emerald-400" />Live</span>
                </div>
                <p className="mt-2 text-3xl font-bold text-white">92%</p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full w-[92%] rounded-full bg-gradient-to-r from-[#38BDF8] via-[#2563EB] to-[#8B5CF6]" /></div>
                <p className="mt-2 text-xs text-white/55">128 of 139 present</p>
              </div>
              <div className="float-y mt-6 w-56 rotate-[1.5deg] rounded-2xl bg-white/10 p-4 shadow-xl shadow-indigo-950/30 ring-1 ring-white/15 backdrop-blur-md" style={{ animationDelay: '1.2s' }}>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/60">Annual leave</span>
                <p className="mt-2 text-3xl font-bold text-white">18 <span className="text-base font-semibold text-white/70">days left</span></p>
                <div className="mt-3 flex h-2 gap-1">
                  <span className="h-full w-[55%] rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#E879F9]" />
                  <span className="h-full w-[25%] rounded-full bg-[#38BDF8]" />
                  <span className="h-full flex-1 rounded-full bg-white/20" />
                </div>
                <p className="mt-2 text-xs text-white/55">Balance for 2026</p>
              </div>
            </div>
          </div>

          <p className="mt-10 hidden text-xs font-medium tracking-wide text-white/40 lg:mt-0 lg:block">Attendance · Leave · Teams · Tasks</p>
        </div>
      </aside>

      {/* Sign-in panel. */}
      <section className="relative flex flex-1 flex-col bg-white">
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-8 pt-2 lg:py-10">
        <div className="relative -mt-20 w-full max-w-[400px] sm:-mt-24 lg:mt-0">
          <div className="login-card-in relative">
            {/* Colored ambient halo peeking out from behind the card. */}
            <span className="absolute -inset-4 rounded-[40px] bg-gradient-to-r from-blue-500/30 via-violet-500/30 to-pink-500/30 opacity-60 blur-2xl" aria-hidden />
            <div className="login-card relative overflow-hidden">
            <span className="absolute inset-x-0 top-0 z-10 h-[2px] bg-gradient-to-r from-[#2563EB] via-[#8B5CF6] to-[#E879F9]" aria-hidden />
            <form onSubmit={submit} className="relative p-7 sm:p-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="login-title text-[1.7rem] font-bold leading-tight tracking-tight text-[#0A1045]">Welcome back</h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500">Sign in to your workspace.</p>
              </div>
              <span className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 shadow-sm ring-1 ring-emerald-200">
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />Secure
              </span>
            </div>

            <div className="mt-6 space-y-4">
              <label className="block text-[13px] font-semibold text-slate-700"><span className="mb-1.5 block">Work email</span>
                <span className="login-field-wrap relative block">
                  <span className="login-field-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="mail" size={16} /></span>
                  <input ref={emailRef} className="field login-field !pl-11 !py-3.5 !rounded-xl" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
                </span></label>

              <label className="block text-[13px] font-semibold text-slate-700"><span className="mb-1.5 block">Password</span>
                <span className="login-field-wrap relative block">
                  <span className="login-field-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="key" size={16} /></span>
                  <input className="field login-field !pl-11 !pr-11 !py-3.5 !rounded-xl" type={showPw ? 'text' : 'password'} autoComplete="current-password" required value={password}
                    onChange={(e) => setPassword(e.target.value)} placeholder="Your password" aria-describedby={caps ? 'caps-warn' : undefined}
                    onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.('CapsLock') ?? false)}
                    onKeyUp={(e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.('CapsLock') ?? false)}
                    onBlur={() => setCaps(false)} />
                  <button type="button" className="absolute right-2.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-ink" aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw} onClick={() => setShowPw(!showPw)}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" />
                      {showPw && <path d="M4 4l16 16" />}
                    </svg>
                  </button>
                </span></label>

              {caps && <p id="caps-warn" role="status" className="flex items-center gap-1.5 text-xs font-semibold text-amber-600"><Icon name="alert" size={13} />Caps Lock is on</p>}

              <label className="flex w-fit cursor-pointer items-center gap-2 text-[13px] font-medium text-slate-600 transition hover:text-ink">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 rounded accent-[#2563EB]" />
                Remember my email
              </label>

              <ErrorNote message={error} />

              <button className="btn login-btn group relative w-full overflow-hidden !rounded-xl !py-3.5 !text-[15px]" disabled={busy}>
                {busy
                  ? <><span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />Signing in…</>
                  : <><span>Sign in to Workforce360</span><Icon name="back" size={17} className="rotate-180 transition-transform group-hover:translate-x-1" /></>}
                {!busy && <span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-[450%]" aria-hidden />}
              </button>
              {busy && slow && <p role="status" className="text-xs text-slate">The server is waking up after a quiet spell. This can take up to a minute.</p>}
              {!busy && <p className="hidden text-center text-[11px] text-slate-400 sm:block">Press <kbd className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-slate-500 shadow-[0_1px_0_rgba(23,18,51,.08)]">Enter</kbd> to sign in</p>}
            </div>

            <p className="mt-5 text-xs leading-relaxed text-slate">
              Forgot your password? Ask your admin for a temporary one.
            </p>

            <div className="mt-6 grid grid-cols-3 gap-2 border-t border-line pt-5 [@media(max-height:820px)]:hidden" aria-hidden>
              {([['key', 'Encrypted', 'session'], ['users', 'Role-based', 'access'], ['check', 'Instant', 'revocation']] as const).map(([icon, a, b]) => (
                <div key={a} className="flex flex-col items-center gap-1.5 text-center">
                  <span className="grid size-8 place-items-center rounded-full bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100"><Icon name={icon} size={15} /></span>
                  <span className="text-[11px] font-semibold leading-tight text-slate-600">{a}<br />{b}</span>
                </div>
              ))}
            </div>
            </form>
            </div>
          </div>

          <p className="login-reveal mt-5 text-center text-xs leading-relaxed text-slate-500" style={{ animationDelay: '1.15s' }}>
            Accounts are created by your admin or team head.
          </p>
        </div>
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-[340px] px-4 pb-5 text-center text-xs leading-relaxed text-slate-500">
        Designed and developed by <b className="font-semibold text-slate-700">Magesh Kumar E</b> · © {new Date().getFullYear()} Workforce360. All rights reserved.
      </footer>
      </section>

      {entering && <Suspense fallback={null}><Cinematic mode="welcome" text={`Welcome, ${(entering.name || '').split(' ')[0] || 'there'}`} sub="Opening your day" /></Suspense>}
    </div>
  );
}
