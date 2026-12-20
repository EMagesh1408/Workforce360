import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { api, ApiError, type Me } from '../api';
import { useAuth } from '../auth';
import { ErrorNote } from '../components/ui';
import { Icon } from '../components/icons';

export default function Login() {
  const { setUser } = useAuth();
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
      void api('/dashboard').catch(() => {}); // prefetch while the welcome animation plays
      setTimeout(() => setUser(user), 2200); // let the entry cinematic finish
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Could not reach the server. Please try again in a moment.'); setBusy(false); }
    finally { clearTimeout(wake); setSlow(false); }
  }

  return (
    <div className="flex min-h-[100svh] flex-col bg-[#FCFCFD] text-ink">
      <header className="flex items-center justify-between gap-3 px-5 py-4 sm:px-8 sm:py-5">
        <span className="flex items-center gap-2.5">
          <span className="group relative grid size-9 overflow-hidden place-items-center rounded-[11px] bg-gradient-to-br from-violet-600 to-indigo-600 font-display text-base font-bold text-white shadow-md shadow-violet-600/25">W<span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-700 group-hover:translate-x-[320%]" aria-hidden /></span>
          <span className="font-display text-lg font-semibold tracking-tight">Workforce<span className="text-brass-dark">360</span></span>
        </span>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-6 pt-2">
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .45, ease: [0.22, 1, 0.36, 1] }} className="relative w-full max-w-[400px]">
          <div className="orb-a pointer-events-none absolute left-1/2 top-[42%] size-[420px] rounded-full opacity-70 blur-3xl" style={{ marginLeft: -210, marginTop: -210, background: 'radial-gradient(circle, rgba(139,92,246,.35), rgba(34,211,238,.18) 55%, transparent 70%)' }} aria-hidden />
          <div className="card-glow relative overflow-hidden rounded-[21px] p-[1.5px]">
            <span className="beam-spin absolute left-1/2 top-1/2 size-[640px]" style={{ marginLeft: -320, marginTop: -320, background: 'conic-gradient(from 0deg, transparent 0deg, #8b5cf6 55deg, #6366f1 115deg, transparent 175deg, transparent 360deg)' }} aria-hidden />
            <form onSubmit={submit} className="relative rounded-[20px] bg-white p-6 sm:p-8">
            <span className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400" aria-hidden />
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
                <span className="relative block">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="mail" size={16} /></span>
                  <input ref={emailRef} className="field !pl-11 !py-3 !rounded-xl" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
                </span></label>

              <label className="block text-[13px] font-semibold text-slate-700"><span className="mb-1.5 block">Password</span>
                <span className="relative block">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="key" size={16} /></span>
                  <input className="field !pl-11 !pr-11 !py-3 !rounded-xl" type={showPw ? 'text' : 'password'} autoComplete="current-password" required value={password}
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

              <button className="btn btn-brass group relative w-full overflow-hidden !rounded-xl !py-3.5 !text-[15px] shadow-lg shadow-violet-600/20" disabled={busy}>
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

          <p className="mt-4 text-center text-xs leading-relaxed text-slate-500">
            Accounts are created by your admin or team head.
          </p>
        </motion.div>
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-[340px] px-4 pb-5 text-center text-xs leading-relaxed text-slate-500">
        Designed and developed by <b className="font-semibold text-slate-700">Magesh Kumar E</b> · © {new Date().getFullYear()} Workforce360. All rights reserved.
      </footer>

      <AnimatePresence>{entering && <Cinematic mode="welcome" text={`Welcome, ${(entering.name || '').split(' ')[0] || 'there'}`} sub="Opening your day" />}</AnimatePresence>
    </div>
  );
}

/** Sign-in / sign-out sequence. One centred emblem: concentric rings share the
 *  dial's centre, the badge is flex-centred so it can never drift off-axis.
 *  `mode="welcome"` draws a check; `mode="bye"` slides an arrow out. */
export function Cinematic({ text, sub, mode = 'welcome' }: { text: string; sub: string; mode?: 'welcome' | 'bye' }) {
  const reduce = useReducedMotion();
  const gid = useId();
  const words = text.split(' ');
  const bye = mode === 'bye';
  // No zoom-in on phones/tablets — the expanding circle, emblem scale, badge
  // pop and expanding pulse rings read as the screen auto-zooming; mobile
  // gets a plain fade instead. <1024px matches the app's phone layout, so
  // landscape phones and tablets are covered too.
  const small = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 1023px)').matches;
  // Lock background scroll while shown so the page behind can't shift; restored on unmount.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <motion.div className="fixed inset-x-0 top-0 h-[100svh] w-full overflow-y-auto overflow-x-hidden text-center text-ink"
      style={{ background: 'radial-gradient(900px 560px at 50% 18%, rgba(124,58,237,.16), transparent 60%), radial-gradient(700px 500px at 82% 92%, rgba(34,211,238,.18), transparent 55%), radial-gradient(600px 420px at 15% 85%, rgba(217,70,239,.10), transparent 55%), linear-gradient(180deg,#ffffff 0%,#f4f5fb 100%)' }}
      initial={small ? { opacity: 0 } : { clipPath: 'circle(0% at 50% 50%)' }} animate={small ? { opacity: 1 } : { clipPath: 'circle(150% at 50% 50%)' }} exit={{ opacity: 0, scale: small ? 1 : .99 }}
      transition={{ duration: small ? .35 : .65, ease: [0.76, 0, 0.24, 1] }} role="status" aria-live="polite">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div className="orb-a absolute -top-32 -left-24 size-[26rem] rounded-full bg-violet-300/35 blur-3xl" />
        <div className="orb-b absolute -bottom-36 -right-20 size-[24rem] rounded-full bg-cyan-200/40 blur-3xl" style={{ animationDelay: '-6s' }} />
      </div>

      <div className="relative mx-auto flex min-h-full w-full max-w-[560px] flex-col items-center justify-center gap-6 px-6 py-10 sm:gap-7">
        <motion.p initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .12, duration: .5 }}
          className="text-[11px] font-bold uppercase tracking-[0.34em] text-brass-dark">
          Workforce360
        </motion.p>

        <motion.div initial={{ opacity: 0, scale: small ? 1 : .92 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: .28, duration: .65, ease: [0.22, 1, 0.36, 1] }}
          className="relative size-40 shrink-0 min-[400px]:size-44 sm:size-52" aria-hidden>
          {/* soft expanding pulse rings behind the emblem */}
          {!reduce && !small && [0, 1].map((i) => (
            <motion.span key={i} className="absolute inset-0 rounded-full border border-violet-400/35"
              initial={{ scale: 1, opacity: .7 }} animate={{ scale: 1.55, opacity: 0 }}
              transition={{ duration: 2.2, repeat: Infinity, delay: i * 1.1, ease: 'easeOut' }} />
          ))}
          {/* dashed orbit — exactly the emblem box, so it shares the dial's centre */}
          <span className="absolute inset-0 rounded-full border border-dashed border-violet-400/40" style={reduce ? undefined : { animation: 'rotate360 24s linear infinite' }} />
          {/* aurora arc sweeping clockwise from the top (reverse sweep when signing out) */}
          <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full -rotate-90">
            <defs>
              <linearGradient id={gid} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8b5cf6" /><stop offset="45%" stopColor="#d946ef" />
                <stop offset="75%" stopColor="#6366f1" /><stop offset="100%" stopColor="#22d3ee" />
              </linearGradient>
            </defs>
            <circle cx="100" cy="100" r="84" fill="none" stroke="#E7E9F5" strokeWidth="9" />
            <motion.circle cx="100" cy="100" r="84" fill="none" stroke={`url(#${gid})`} strokeWidth="9" strokeLinecap="round"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }}
              transition={{ delay: .35, duration: 1.15, ease: [0.22, 1, 0.36, 1] }} />
            <circle cx="100" cy="100" r="68" fill="none" stroke="#171233" strokeOpacity=".07" strokeWidth="1" />
          </svg>
          {/* orbiting dot, riding exactly on the arc (centre − radius from the top edge) */}
          {!reduce && (
            <motion.div className="absolute inset-0" animate={{ rotate: bye ? -360 : 360 }} transition={{ duration: 7, repeat: Infinity, ease: 'linear' }}>
              <span className="absolute left-1/2 size-2.5 rounded-full bg-cyan-400 shadow-[0_0_12px_2px_rgb(34_211_238/.65)]" style={{ top: 'calc(8% - 5px)', marginLeft: -5 }} />
            </motion.div>
          )}
          {/* frosted-glass centre disc with the brand monogram */}
          <div className="absolute inset-0 grid place-items-center">
            <span className="grid size-[57%] place-items-center rounded-full bg-white/70 font-display text-5xl font-semibold text-aurora-light shadow-[0_18px_40px_-16px_rgb(124_58_237/.45)] ring-1 ring-white/80 backdrop-blur-md sm:text-6xl">W</span>
          </div>
          {/* badge straddling the bottom of the ring, flex-centred so it stays on-axis */}
          <div className="absolute inset-x-0 -bottom-3 flex justify-center">
            <motion.span initial={small ? { opacity: 0 } : { opacity: 0, scale: 0, rotate: -30 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ delay: .75, type: 'spring', stiffness: 260, damping: 16 }}
              className="grid size-12 place-items-center rounded-full bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 shadow-[0_16px_36px_-8px_rgb(217_70_239/.55)] ring-4 ring-white">
              {bye ? (
                <motion.svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"
                  initial={{ x: -6, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: .95, duration: .4, ease: 'easeOut' }}>
                  <path d="M4 12h13M13 6l6 6-6 6" />
                </motion.svg>
              ) : (
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <motion.path d="M4 12.5l5 5L19.5 6.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 1, duration: .4, ease: 'easeOut' }} />
                </svg>
              )}
            </motion.span>
          </div>
        </motion.div>

        <motion.h2 className="flex flex-wrap items-baseline justify-center gap-x-[0.26em] font-display text-4xl font-semibold leading-tight text-ink sm:text-5xl" initial="hidden" animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: .09, delayChildren: .55 } } }}>
          {words.map((w, i) => (
            <motion.span key={i} variants={{ hidden: { opacity: 0, y: 26 }, show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 120, damping: 20 } } }}
              className={i === words.length - 1 ? 'text-aurora-light' : ''}>
              {w}
            </motion.span>
          ))}
        </motion.h2>

        <motion.div className="h-[3px] w-44 max-w-full overflow-hidden rounded-full bg-slate-200/80" aria-hidden>
          <motion.div className="h-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ delay: .5, duration: 1.25, ease: 'easeInOut' }} />
        </motion.div>

        <motion.p className="font-medium tracking-wide text-slate" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.15 }}>{sub}</motion.p>
      </div>
    </motion.div>
  );
}
