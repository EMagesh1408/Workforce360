import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from 'react';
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
  useEffect(() => { const saved = localStorage.getItem('wf_email'); if (saved) setEmail(saved); }, []);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [slow, setSlow] = useState(false);
  const [entering, setEntering] = useState<Me | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true); setSlow(false);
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
    <div className="relative flex min-h-[100svh] flex-col overflow-hidden text-ink"
      style={{ background: 'radial-gradient(900px 560px at 85% -10%, rgba(124,58,237,.16), transparent 60%), radial-gradient(800px 520px at -10% 10%, rgba(34,211,238,.14), transparent 55%), radial-gradient(700px 500px at 50% 115%, rgba(217,70,239,.10), transparent 60%), linear-gradient(180deg,#fdfdff 0%,#f4f5fb 100%)' }}>
      {/* drifting aurora orbs behind the card */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div className="orb-a absolute -top-32 -left-24 size-[26rem] rounded-full bg-violet-300/35 blur-3xl" />
        <div className="orb-b absolute -bottom-36 -right-20 size-[24rem] rounded-full bg-cyan-200/40 blur-3xl" style={{ animationDelay: '-6s' }} />
        <div className="orb-a absolute left-1/2 top-[38%] size-72 rounded-full bg-fuchsia-200/30 blur-3xl" style={{ animationDelay: '-9s' }} />
      </div>

      <motion.header initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .5, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 mx-4 mt-4 flex items-center justify-between gap-3 rounded-full border border-white/65 bg-white/45 px-4 py-2.5 shadow-[inset_0_1px_1px_rgba(255,255,255,.85),inset_0_-1px_1px_rgba(255,255,255,.35),0_16px_36px_-16px_rgba(23,18,51,.28)] backdrop-blur-xl sm:mx-8 sm:mt-5 sm:px-5">
        <span className="flex items-center gap-2.5">
          <span className="group relative grid size-9 overflow-hidden place-items-center rounded-full bg-gradient-to-br from-violet-600 via-fuchsia-500 to-cyan-400 font-display text-base font-bold text-white shadow-md shadow-violet-600/30 ring-1 ring-white/50">W<span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-700 group-hover:translate-x-[320%]" aria-hidden /></span>
          <span className="font-display text-lg font-semibold tracking-tight">Workforce<span className="text-brass-dark">360</span></span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 ring-1 ring-emerald-200 backdrop-blur">
          <span className="relative flex size-1.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" /><span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" /></span>Secure
        </span>
      </motion.header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-6 pt-8 sm:pt-10">
        <motion.div initial={{ opacity: 0, y: 16, scale: .985 }} animate={entering ? { opacity: 0, y: -10, scale: .97, filter: 'blur(6px)' } : { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }} transition={{ duration: entering ? .5 : .5, ease: [0.22, 1, 0.36, 1] }} className="relative w-full max-w-[400px]">
          <div className="orb-a pointer-events-none absolute left-1/2 top-[42%] size-[420px] rounded-full opacity-70 blur-3xl" style={{ marginLeft: -210, marginTop: -210, background: 'radial-gradient(circle, rgba(139,92,246,.35), rgba(34,211,238,.18) 55%, transparent 70%)' }} aria-hidden />
          <div className="card-glow relative overflow-hidden rounded-[26px] p-[1.5px]">
            <span className="beam-spin absolute left-1/2 top-1/2 size-[640px]" style={{ marginLeft: -320, marginTop: -320, background: 'conic-gradient(from 0deg, transparent 0deg, #8b5cf6 55deg, #d946ef 95deg, #6366f1 135deg, #22d3ee 175deg, transparent 215deg, transparent 360deg)' }} aria-hidden />
            <form onSubmit={submit} className="relative overflow-hidden rounded-[25px] bg-white/80 p-6 shadow-[inset_0_1px_0_rgba(255,255,255,.9)] backdrop-blur-xl sm:p-8">
            <span className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400" aria-hidden />
            <motion.div initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: .08, delayChildren: .15 } } }}>
            <motion.div variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: .4, ease: [0.22, 1, 0.36, 1] } } }} className="flex items-start justify-between gap-3">
              <div>
                <h1 className="font-display text-[1.75rem] font-semibold leading-tight text-ink">Welcome <span className="text-aurora-light">back</span></h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate">Sign in to your workspace.</p>
              </div>
              <span className="mt-1 grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500/15 via-fuchsia-500/10 to-cyan-400/15 font-display text-xl font-bold text-aurora-light ring-1 ring-violet-200/70" aria-hidden>W</span>
            </motion.div>

            <motion.div variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: .4, ease: [0.22, 1, 0.36, 1] } } }} className="mt-6 space-y-4">
              <label className="block text-[13px] font-semibold text-slate-700"><span className="mb-1.5 block">Work email</span>
                <span className="relative block">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="mail" size={16} /></span>
                  <input className="field !pl-11 !py-3 !rounded-xl" type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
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

              <button className="btn btn-aurora group relative w-full overflow-hidden !rounded-xl !py-3.5 !text-[15px]" disabled={busy}>
                {busy
                  ? <><span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />Signing in…</>
                  : <><span>Sign in to Workforce360</span><Icon name="back" size={17} className="rotate-180 transition-transform group-hover:translate-x-1" /></>}
                {!busy && <span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-[450%]" aria-hidden />}
              </button>
              {busy && slow && <p role="status" className="text-xs text-slate">The server is waking up after a quiet spell. This can take up to a minute.</p>}
              {!busy && <p className="hidden text-center text-[11px] text-slate-400 sm:block">Press <kbd className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-slate-500 shadow-[0_1px_0_rgba(23,18,51,.08)]">Enter</kbd> to sign in</p>}
            </motion.div>

            <motion.p variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: .4, ease: [0.22, 1, 0.36, 1] } } }} className="mt-5 text-xs leading-relaxed text-slate">
              Forgot your password? Ask your admin for a temporary one.
            </motion.p>

            <motion.div variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: .4, ease: [0.22, 1, 0.36, 1] } } }} className="mt-6 grid grid-cols-3 gap-2 border-t border-line pt-5 [@media(max-height:820px)]:hidden" aria-hidden>
              {([['key', 'Encrypted', 'session'], ['users', 'Role-based', 'access'], ['check', 'Instant', 'revocation']] as const).map(([icon, a, b]) => (
                <div key={a} className="flex flex-col items-center gap-1.5 text-center">
                  <span className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-violet-500/12 via-fuchsia-500/10 to-cyan-400/15 text-brass-dark ring-1 ring-violet-200/60"><Icon name={icon} size={17} /></span>
                  <span className="text-[11px] font-semibold leading-tight text-slate-600">{a}<br />{b}</span>
                </div>
              ))}
            </motion.div>
            </motion.div>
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
  return (
    <motion.div className="fixed inset-0 z-[70] overflow-y-auto text-center text-ink"
      style={{ background: 'radial-gradient(900px 560px at 50% 18%, rgba(124,58,237,.16), transparent 60%), radial-gradient(700px 500px at 82% 92%, rgba(34,211,238,.18), transparent 55%), radial-gradient(600px 420px at 15% 85%, rgba(217,70,239,.10), transparent 55%), linear-gradient(180deg,#ffffff 0%,#f4f5fb 100%)' }}
      initial={{ clipPath: 'circle(0% at 50% 50%)' }} animate={{ clipPath: 'circle(150% at 50% 50%)' }} exit={{ opacity: 0, scale: .99 }}
      transition={{ duration: .65, ease: [0.76, 0, 0.24, 1] }} role="status" aria-live="polite">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div className="orb-a absolute -top-32 -left-24 size-[26rem] rounded-full bg-violet-300/35 blur-3xl" />
        <div className="orb-b absolute -bottom-36 -right-20 size-[24rem] rounded-full bg-cyan-200/40 blur-3xl" style={{ animationDelay: '-6s' }} />
      </div>

      <div className="relative mx-auto flex min-h-full w-full max-w-[560px] flex-col items-center justify-center gap-6 px-6 py-10 sm:gap-7">
        <motion.p initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .12, duration: .5 }}
          className="text-[11px] font-bold uppercase tracking-[0.34em] text-brass-dark">
          Workforce360
        </motion.p>

        <motion.div initial={{ opacity: 0, scale: .92 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: .28, duration: .65, ease: [0.22, 1, 0.36, 1] }}
          className="relative size-40 shrink-0 min-[400px]:size-44 sm:size-52" aria-hidden>
          {/* soft expanding pulse rings behind the emblem */}
          {!reduce && [0, 1].map((i) => (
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
            <motion.span initial={{ opacity: 0, scale: 0, rotate: -30 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ delay: .75, type: 'spring', stiffness: 260, damping: 16 }}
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
