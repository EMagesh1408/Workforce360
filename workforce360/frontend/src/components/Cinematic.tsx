import { useEffect, useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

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
    <motion.div className="fixed inset-0 z-[70] overflow-y-auto overflow-x-hidden text-center text-ink"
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
