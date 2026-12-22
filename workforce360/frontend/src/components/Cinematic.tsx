import { useEffect, useId, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * Post-login success sequence (welcome) and the simpler sign-out fade (bye).
 *
 * Welcome is a fixed ~2.9s, three-stage timeline driven by a stage state
 * (timers at 0.7s / 1.8s). Callers swap screens from onDone (fired when the
 * root animation completes), never from their own fixed timer:
 *   0.0–0.7s  Stage 1: emerald check drawing inside a glowing dark circle
 *             over a translucent deep-navy blur overlay.
 *   0.7–1.8s  Stage 2: six gradient ribbons sweep in, rotate and tighten
 *             into a spiral vortex over solid midnight navy.
 *   1.8–2.9s  Stage 3: the vortex tightens into the app emblem (diagonal
 *             blue/pink/purple split, white rim), the Workforce360 title
 *             and personal welcome fade in, hold, then the whole overlay
 *             fades out — the caller swaps screens underneath, so there
 *             is never a white flash.
 * Stage visibility uses single-value opacity animations keyed off the
 * stage state, NOT one long keyframe timeline: verified in-browser that
 * full-timeline opacity keyframes on these wrappers do not apply
 * (transforms/pathLength animate correctly, opacity stays stuck).
 * Only scale/rotate the centred emblems, never the full-screen layer:
 * scaling the root read as the phone auto-zooming (see git history).
 */
export function Cinematic({ text, sub, mode = 'welcome', onDone }: { text: string; sub: string; mode?: 'welcome' | 'bye'; onDone?: () => void }) {
  const reduce = useReducedMotion();
  const gid = useId().replace(/:/g, '');
  // Completion is reported by the animation itself, so callers never swap
  // screens on a fixed timer that the (lazy-loaded) sequence may not match.
  const doneRef = useRef(false);
  const finish = () => { if (!doneRef.current) { doneRef.current = true; onDone?.(); } };
  const [stage, setStage] = useState(1);
  // Lock background scroll while shown so the page behind can't shift.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  // Stage clock for the welcome sequence (mount = auth success).
  useEffect(() => {
    if (mode !== 'welcome' || reduce) return;
    const t1 = setTimeout(() => setStage(2), 700);
    const t2 = setTimeout(() => setStage(3), 1800);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [mode, reduce]);

  const emblem = (
    <div
      className="grid size-28 place-items-center rounded-full shadow-[0_18px_50px_-12px_rgba(99,102,241,.65)] ring-4 ring-white/90 sm:size-36"
      style={{ background: 'linear-gradient(135deg,#2563EB 0%,#2563EB 34%,#38BDF8 34%,#38BDF8 50%,#7C3AED 50%,#7C3AED 74%,#E879F9 74%,#E879F9 100%)' }}
    >
      <span className="font-display text-5xl font-bold text-white drop-shadow-[0_2px_10px_rgba(10,16,69,.45)] sm:text-6xl">W</span>
    </div>
  );

  /* ---------------- sign-out: calm fade, no vortex ---------------- */
  if (mode === 'bye') {
    return (
      <motion.div className="fixed inset-0 z-[70] grid place-items-center overflow-hidden bg-[#0A1045] text-center"
        initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: 2.1, times: [0, 0.12, 0.82, 1], ease: 'linear' }}
        onAnimationComplete={finish}
        role="status" aria-live="polite">
        <div className="px-6">
          <motion.h2 className="font-display text-3xl font-semibold text-white sm:text-4xl"
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>{text}</motion.h2>
          <motion.p className="mt-3 text-sm font-medium text-sky-200/80"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45, duration: 0.5 }}>{sub}</motion.p>
        </div>
      </motion.div>
    );
  }

  /* ---------------- reduced motion: static brand reveal ---------------- */
  if (reduce) {
    return (
      <motion.div className="fixed inset-0 z-[70] grid place-items-center overflow-hidden bg-[#0A1045] text-center"
        initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: 1.2, times: [0, 0.15, 0.8, 1], ease: 'linear' }}
        onAnimationComplete={finish}
        role="status" aria-live="polite">
        <div className="flex flex-col items-center gap-5 px-6">
          {emblem}
          <h2 className="font-display text-3xl font-semibold text-white sm:text-4xl">Workforce<span className="text-sky-300">360</span></h2>
          <p className="text-sm font-medium text-sky-200/80">{text}</p>
        </div>
      </motion.div>
    );
  }

  /* ---------------- welcome: check -> vortex -> emblem ---------------- */
  const T = 2.9; // total seconds; the root fade is the only full-timeline keyframes
  const ribbons = [
    ['#2563EB', '#38BDF8', 168, 17], ['#38BDF8', '#6366F1', 150, 15],
    ['#6366F1', '#8B5CF6', 132, 14], ['#8B5CF6', '#E879F9', 114, 12],
    ['#E879F9', '#2563EB', 96, 10], ['#2563EB', '#7C3AED', 78, 9],
  ] as const;
  const EASE = [0.22, 1, 0.36, 1] as const;

  return (
    <motion.div className="fixed inset-0 z-[70] overflow-hidden text-center"
      initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }}
      transition={{ duration: T, times: [0, 0.04, 0.92, 1], ease: 'linear' }}
      onAnimationComplete={finish}
      role="status" aria-live="polite">
      <span className="sr-only">{text} — {sub}</span>

      {/* Stage 1 backdrop: translucent deep navy + blur over the login screen. */}
      <motion.div className="absolute inset-0 bg-[#0B1148]/[0.88] backdrop-blur-[6px]"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35, ease: 'easeOut' }} aria-hidden />
      {/* Stage 2 backdrop: solid midnight navy crossfades in over it. */}
      <motion.div className="absolute inset-0 bg-[#0A1045]"
        initial={{ opacity: 0 }} animate={{ opacity: stage >= 2 ? 1 : 0 }} transition={{ duration: 0.5, ease: 'easeInOut' }} aria-hidden />
      <div className="absolute inset-0" aria-hidden style={{
        background: 'radial-gradient(620px 420px at 30% 20%, rgba(232,121,249,.14), transparent 60%), radial-gradient(720px 520px at 78% 85%, rgba(37,99,235,.22), transparent 60%), radial-gradient(520px 380px at 55% 45%, rgba(56,189,248,.10), transparent 65%)',
      }} />

      {/* Stage 2: ribbon vortex. Mounts at stage 2 (draws/rotates 1.15s),
          then fades+coils away as the emblem locks in at stage 3. */}
      {stage >= 2 && (
        <motion.div className="absolute left-1/2 top-1/2"
          style={{ width: 'min(88vmin,560px)', height: 'min(88vmin,560px)', marginLeft: 'calc(min(88vmin,560px) / -2)', marginTop: 'calc(min(88vmin,560px) / -2)' }}
          initial={{ opacity: 0, rotate: -30, scale: 1.22 }}
          animate={{ opacity: stage >= 3 ? 0 : 1, rotate: stage >= 3 ? 330 : 150, scale: stage >= 3 ? 0.72 : 0.95 }}
          transition={{ opacity: { duration: stage >= 3 ? 0.45 : 0.3, ease: 'easeOut' }, rotate: { duration: 1.35, ease: EASE }, scale: { duration: 1.35, ease: EASE } }} aria-hidden>
          <svg viewBox="0 0 400 400" className="h-full w-full">
            <defs>
              {ribbons.map(([a, b], i) => (
                <linearGradient key={i} id={`${gid}-r${i}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={a} /><stop offset="100%" stopColor={b} />
                </linearGradient>
              ))}
            </defs>
            {ribbons.map(([a, b, r, w], i) => (
              <motion.circle key={i} cx="200" cy="200" r={r} fill="none" stroke={`url(#${gid}-r${i})`} strokeWidth={w} strokeLinecap="round"
                style={{ transformOrigin: '50% 50%', transformBox: 'fill-box' }}
                initial={{ pathLength: 0, opacity: 0, rotate: i * 53 }} animate={{ pathLength: 0.74 - i * 0.045, opacity: 1, rotate: i * 53 }}
                transition={{ pathLength: { delay: i * 0.08, duration: 0.85, ease: EASE }, opacity: { delay: i * 0.08, duration: 0.15 } }} />
            ))}
          </svg>
        </motion.div>
      )}

      {/* Stage 1: glowing emerald check in a dark circle (0.85 -> 1.05 -> 1.0 pulse). */}
      <motion.div className="absolute left-1/2 top-1/2" style={{ x: '-50%', y: '-50%' }}
        initial={{ opacity: 0, scale: 0.85 }}
        animate={stage === 1 ? { opacity: 1, scale: [0.85, 1.05, 1] } : { opacity: 0, scale: 0.9 }}
        transition={{ opacity: { duration: stage === 1 ? 0.25 : 0.35, ease: 'easeOut' }, scale: { duration: 0.55, ease: EASE } }} aria-hidden>
        <svg viewBox="0 0 200 200" className="size-36 sm:size-44" style={{ filter: 'drop-shadow(0 0 22px rgba(74,222,128,.55))' }}>
          <defs>
            <linearGradient id={`${gid}-check`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#22C55E" /><stop offset="100%" stopColor="#4ADE80" />
            </linearGradient>
          </defs>
          <circle cx="100" cy="100" r="80" fill="#0D1440" stroke="rgba(74,222,128,.28)" strokeWidth="2" />
          <motion.circle cx="100" cy="100" r="80" fill="none" stroke={`url(#${gid}-check)`} strokeWidth="7" strokeLinecap="round"
            style={{ transformOrigin: '50% 50%', transformBox: 'fill-box' }}
            initial={{ pathLength: 0, rotate: -90 }} animate={{ pathLength: 1, rotate: -90 }}
            transition={{ delay: 0.08, duration: 0.45, ease: EASE }} />
          <motion.path d="M58 102 L88 132 L144 68" fill="none" stroke="#4ADE80" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }}
            transition={{ delay: 0.4, duration: 0.32, ease: EASE }} />
        </svg>
      </motion.div>

      {/* Stage 3: emblem lock + brand reveal. */}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 px-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.55 }}
          animate={stage >= 3 ? { opacity: 1, scale: [0.55, 1.07, 1] } : { opacity: 0, scale: 0.55 }}
          transition={{ opacity: { duration: 0.3, ease: 'easeOut' }, scale: { duration: 0.7, ease: EASE } }}>{emblem}</motion.div>
        <motion.h2 className="font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl"
          initial={{ opacity: 0, y: 16 }}
          animate={stage >= 3 ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
          transition={{ delay: stage >= 3 ? 0.18 : 0, duration: 0.5, ease: EASE }}>
          Workforce<span className="text-sky-300">360</span>
        </motion.h2>
        <motion.p className="text-sm font-medium tracking-wide text-sky-200/85 sm:text-base"
          initial={{ opacity: 0, y: 10 }}
          animate={stage >= 3 ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
          transition={{ delay: stage >= 3 ? 0.34 : 0, duration: 0.45, ease: 'easeOut' }}>{text}</motion.p>
      </div>
    </motion.div>
  );
}
