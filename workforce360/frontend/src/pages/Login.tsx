import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { api, ApiError, type Me } from '../api';
import { useAuth } from '../auth';
import { ErrorNote } from '../components/ui';
import { Icon } from '../components/icons';

// The welcome cinematic (and framer-motion with it) loads only after a
// successful sign-in, so the sign-in page itself stays light on first paint.
const Cinematic = lazy(() => import('../components/Cinematic').then((m) => ({ default: m.Cinematic })));

/** Layered royal-blue waves behind the header. Pure decoration (aria-hidden);
 *  each layer drifts on its own CSS clock (index.css: login-wave-*). */
function LoginWaves() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-[300px] overflow-hidden sm:h-[360px]" aria-hidden>
      {/* Wider than the container so the drift animations never expose an edge. */}
      <svg className="absolute inset-y-0 -left-[3%] h-full w-[106%]" viewBox="0 0 1440 360" preserveAspectRatio="none">
        <defs>
          <linearGradient id="login-wave-main" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0A1045" /><stop offset="34%" stopColor="#2563EB" /><stop offset="68%" stopColor="#6366F1" /><stop offset="100%" stopColor="#8B5CF6" />
          </linearGradient>
          <linearGradient id="login-wave-soft" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity=".55" /><stop offset="60%" stopColor="#2563EB" stopOpacity=".35" /><stop offset="100%" stopColor="#7C3AED" stopOpacity=".5" />
          </linearGradient>
          <linearGradient id="login-wave-neon" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#E879F9" stopOpacity=".5" /><stop offset="55%" stopColor="#8B5CF6" stopOpacity=".4" /><stop offset="100%" stopColor="#38BDF8" stopOpacity=".45" />
          </linearGradient>
        </defs>
        <path className="login-wave-a" fill="url(#login-wave-soft)" opacity=".55" d="M0,0 H1440 V70 C1180,150 900,40 560,105 C320,150 140,135 0,95 Z" />
        <path className="login-wave-b" fill="#38BDF8" opacity=".22" d="M0,0 H1440 V45 C1200,120 920,18 600,78 C350,122 150,108 0,68 Z" />
        <path className="login-wave-d" fill="url(#login-wave-neon)" opacity=".5" d="M0,0 H1440 V92 C1120,175 820,70 480,128 C260,165 130,152 0,118 Z" />
        <path className="login-wave-c" fill="url(#login-wave-main)" d="M0,0 H1440 V118 C1100,205 780,92 450,152 C230,190 110,172 0,138 Z" />
      </svg>
    </div>
  );
}

export default function Login() {
  const { setUser } = useAuth();
  // Brief royal-blue splash on arrival (CSS morph into the header wordmark);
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
    <div className="relative flex min-h-[100svh] flex-col overflow-x-clip bg-[#F4F6FD] text-ink">
      <LoginWaves />
      {splash && (
        <div className="login-splash fixed inset-0 z-50 grid place-items-center bg-[#2563EB]" aria-hidden>
          <div className="login-splash-logo flex items-center gap-3.5">
            <span className="grid size-16 place-items-center rounded-[20px] bg-white font-display text-3xl font-bold text-[#2563EB] shadow-xl shadow-blue-900/30">W</span>
            <span className="font-display text-[2rem] font-semibold tracking-tight text-white">Workforce<span className="text-sky-200">360</span></span>
          </div>
        </div>
      )}
      <header className="relative z-10 flex items-center justify-between gap-3 px-5 py-4 sm:px-8 sm:py-5">
        <span className="login-logo-in flex items-center gap-2.5">
          <span className="group relative grid size-9 overflow-hidden place-items-center rounded-[11px] bg-gradient-to-br from-violet-600 to-indigo-600 font-display text-base font-bold text-white shadow-md shadow-violet-600/25 ring-1 ring-white/40">W<span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-700 group-hover:translate-x-[320%]" aria-hidden /></span>
          <span className="font-display text-lg font-semibold tracking-tight text-white">Workforce<span className="text-sky-200">360</span></span>
        </span>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-6 pt-2">
        <div className="relative w-full max-w-[400px]">
          <div className="login-card-in login-card relative overflow-hidden">
            <form onSubmit={submit} className="relative p-6 sm:p-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="font-display text-[1.65rem] font-semibold leading-tight text-ink">Welcome back</h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate">Sign in to your workspace.</p>
              </div>
              <span className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 ring-1 ring-emerald-200">
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />Secure
              </span>
            </div>

            <div className="mt-6 space-y-4">
              <label className="block text-[13px] font-semibold text-slate-700"><span className="mb-1.5 block">Work email</span>
                <span className="login-field-wrap relative block">
                  <span className="login-field-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="mail" size={16} /></span>
                  <input ref={emailRef} className="field login-field !pl-11 !py-3 !rounded-xl" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
                </span></label>

              <label className="block text-[13px] font-semibold text-slate-700"><span className="mb-1.5 block">Password</span>
                <span className="login-field-wrap relative block">
                  <span className="login-field-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="key" size={16} /></span>
                  <input className="field login-field !pl-11 !pr-11 !py-3 !rounded-xl" type={showPw ? 'text' : 'password'} autoComplete="current-password" required value={password}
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
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 rounded accent-violet-600" />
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
                  <span className="text-brass-dark"><Icon name={icon} size={18} /></span>
                  <span className="text-[11px] font-semibold leading-tight text-slate-600">{a}<br />{b}</span>
                </div>
              ))}
            </div>
            </form>
          </div>

          <p className="login-reveal mt-4 text-center text-xs leading-relaxed text-slate-500" style={{ animationDelay: '1.15s' }}>
            Accounts are created by your admin or team head.
          </p>
        </div>
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-[340px] px-4 pb-5 text-center text-xs leading-relaxed text-slate-500">
        Designed and developed by <b className="font-semibold text-slate-700">Magesh Kumar E</b> · © {new Date().getFullYear()} Workforce360. All rights reserved.
      </footer>

      {entering && <Suspense fallback={null}><Cinematic mode="welcome" text={`Welcome, ${(entering.name || '').split(' ')[0] || 'there'}`} sub="Opening your day" /></Suspense>}
    </div>
  );
}
