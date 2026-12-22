import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { api, ApiError, type Me } from '../api';
import { useAuth } from '../auth';
import { ErrorNote } from '../components/ui';
import { Icon } from '../components/icons';

// The welcome cinematic (and framer-motion with it) loads only after a
// successful sign-in, so the sign-in page itself stays light on first paint.
const Cinematic = lazy(() => import('../components/Cinematic').then((m) => ({ default: m.Cinematic })));

/** Deep-midnight-navy hero with two thick silk ribbons flowing diagonally
 *  across it — cyan -> indigo above, violet -> pink below — each with a
 *  blurred glow copy beneath its crisp band, and star dust in the navy
 *  gaps. A single white wave divider resolves into the
 *  white bottom section (drawn last, so it slices the ribbons cleanly).
 *  Pure decoration (aria-hidden); ribbons drift on their own CSS clocks
 *  (index.css: login-wave-*), the divider stays fixed so the seam with the
 *  page below never opens. The container is white-backed and the SVG
 *  overshoots its bottom edge by 2px, so no sub-pixel seam can show. */
function LoginWaves() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-[48svh] max-h-[470px] min-h-[340px] overflow-hidden bg-white" aria-hidden>
      {/* Wider than the container so the drift animations never expose an edge. */}
      <svg className="absolute -left-[3%] top-0 h-[calc(100%+2px)] w-[106%]" viewBox="0 0 1440 460" preserveAspectRatio="none">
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
          <filter id="login-soft" filterUnits="userSpaceOnUse" x="0" y="0" width="1440" height="460">
            <feGaussianBlur stdDeviation="16" />
          </filter>
        </defs>
        <rect width="1440" height="460" fill="url(#login-navy)" />
        <ellipse cx="1260" cy="-60" rx="540" ry="290" fill="url(#login-glow-violet)" opacity=".5" />
        <ellipse cx="30" cy="-50" rx="430" ry="250" fill="url(#login-glow-cyan)" opacity=".45" />
        <ellipse cx="1420" cy="300" rx="330" ry="200" fill="url(#login-glow-pink)" opacity=".35" />
        {/* Blurred glow under-layers (drawn first; the crisp bands sit on top). */}
        <path className="login-wave-b" filter="url(#login-soft)" fill="url(#login-ribbon-pink)" opacity=".55" d="M-160,300 C260,210 600,330 940,285 C1180,255 1380,300 1600,270 L1600,345 C1330,380 1100,340 830,385 C480,445 160,360 -160,385 Z" />
        <path className="login-wave-a" filter="url(#login-soft)" fill="url(#login-ribbon-cyan)" opacity=".5" d="M-160,40 C240,170 560,60 900,170 C1120,240 1330,250 1600,300 L1600,395 C1280,330 1040,310 780,240 C430,145 140,230 -160,140 Z" />
        {/* Crisp silk bands: violet -> pink below, cyan -> indigo above. */}
        <path className="login-wave-b" fill="url(#login-ribbon-pink)" opacity=".92" d="M-160,300 C260,210 600,330 940,285 C1180,255 1380,300 1600,270 L1600,345 C1330,380 1100,340 830,385 C480,445 160,360 -160,385 Z" />
        <path className="login-wave-a" fill="url(#login-ribbon-cyan)" opacity=".92" d="M-160,40 C240,170 560,60 900,170 C1120,240 1330,250 1600,300 L1600,395 C1280,330 1040,310 780,240 C430,145 140,230 -160,140 Z" />
        {/* Sparse star dust in the navy field. */}
        <g fill="#FFFFFF">
          <circle cx="170" cy="55" r="2.2" opacity=".7" /><circle cx="430" cy="36" r="1.8" opacity=".5" />
          <circle cx="720" cy="64" r="2" opacity=".6" /><circle cx="1010" cy="42" r="1.7" opacity=".5" />
          <circle cx="1280" cy="78" r="2.2" opacity=".65" /><circle cx="1150" cy="175" r="1.8" opacity=".45" />
          <circle cx="90" cy="90" r="1.6" opacity=".4" />
        </g>
        {/* One gentle sweeping white divider into the bottom section (static). */}
        <path fill="#FFFFFF" d="M0,352 C300,318 620,388 960,352 C1160,332 1310,344 1440,364 V460 H0 Z" />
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
  const enterSafety = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (enterSafety.current) clearTimeout(enterSafety.current); }, []);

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
      // The cinematic reports completion via onDone (its own clock, incl. the
      // shorter reduced-motion fade). This safety only fires if that never
      // arrives, so the user can never be trapped behind the overlay.
      if (enterSafety.current) clearTimeout(enterSafety.current);
      enterSafety.current = setTimeout(() => setUser(user), 8000);
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Could not reach the server. Please try again in a moment.'); setBusy(false); }
    finally { clearTimeout(wake); setSlow(false); }
  }

  return (
    <div className="relative flex min-h-[100svh] flex-col overflow-x-clip bg-white text-ink">
      <LoginWaves />
      {splash && (
        <div className="login-splash fixed inset-0 z-50 grid place-items-center bg-[#0A1045]" aria-hidden>
          <div className="login-splash-logo flex items-center gap-3.5">
            <span className="grid size-16 place-items-center rounded-[20px] bg-gradient-to-br from-[#2563EB] via-[#6366F1] to-[#E879F9] text-3xl font-bold text-white shadow-xl shadow-indigo-950/40 ring-1 ring-white/40">W</span>
            <span className="text-[2rem] font-bold tracking-tight text-white">Workforce<span className="text-sky-300">360</span></span>
          </div>
        </div>
      )}
      <header className="relative z-10 flex items-center justify-center px-5 py-5 sm:py-7">
        <span className="login-logo-in flex items-center gap-3">
          <span className="group relative grid size-11 overflow-hidden place-items-center rounded-2xl bg-gradient-to-br from-[#2563EB] via-[#6366F1] to-[#E879F9] text-xl font-bold text-white shadow-lg shadow-indigo-500/40 ring-1 ring-white/40">W<span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-700 group-hover:translate-x-[320%]" aria-hidden /></span>
          <span className="text-[1.35rem] font-bold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(10,16,69,.45)] sm:text-2xl">Workforce<span className="text-sky-300">360</span></span>
        </span>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-6 pt-2">
        <div className="relative w-full max-w-[420px]">
          <div className="login-card-in relative">
            {/* Colored ambient halo peeking out from behind the card. */}
            <span className="absolute -inset-4 rounded-[40px] bg-gradient-to-r from-blue-500/45 via-violet-500/45 to-pink-500/45 opacity-70 blur-2xl" aria-hidden />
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

      {entering && <Suspense fallback={null}><Cinematic mode="welcome" text={`Welcome, ${(entering.name || '').split(' ')[0] || 'there'}`} sub="Opening your day" onDone={() => { if (enterSafety.current) clearTimeout(enterSafety.current); setUser(entering); }} /></Suspense>}
    </div>
  );
}
