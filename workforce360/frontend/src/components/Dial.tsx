import { useId } from 'react';
import { motion } from 'framer-motion';

/** A 24-hour dial. The aurora arc is the working shift; the needle is the current time. `light` suits white backgrounds. */
export function Dial({ start = 9, end = 18, size = 360, animate = true, light = false }: { start?: number; end?: number; size?: number; animate?: boolean; light?: boolean }) {
  const gid = useId();
  const c = 200, r = 150;
  const ang = (h: number) => ((h / 24) * 360 - 90) * (Math.PI / 180);
  const pt = (h: number, rad: number) => [c + rad * Math.cos(ang(h)), c + rad * Math.sin(ang(h))];
  const [x1, y1] = pt(start, r), [x2, y2] = pt(end, r);
  const large = ((end - start + 24) % 24) > 12 ? 1 : 0;
  const now = new Date(); const nowH = now.getHours() + now.getMinutes() / 60;
  const [nx, ny] = pt(nowH, 132);
  return (
    <svg viewBox="0 0 400 400" width={size} height={size} role="img" aria-label="Twenty-four hour dial showing a shift from nine to six" className="max-w-full h-auto" style={{ filter: 'drop-shadow(0 0 26px rgb(124 58 237 / .35))' }}>
      <defs>
        <linearGradient id={gid} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#c084fc" />
          <stop offset="30%" stopColor="#e879f9" />
          <stop offset="55%" stopColor="#818cf8" />
          <stop offset="80%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#fbbf24" />
        </linearGradient>
      </defs>
      {/* slow rotating dashed orbit */}
      <motion.g initial={false} animate={{ rotate: 360 }} transition={{ duration: 48, repeat: Infinity, ease: 'linear' }} style={{ originX: '200px', originY: '200px' }}>
        <circle cx={c} cy={c} r={193} fill="none" stroke="#8b5cf6" strokeWidth="1.5" strokeDasharray="2 12" opacity=".45" />
      </motion.g>
      <circle cx={c} cy={c} r={r} fill="none" stroke={light ? '#E7E9F5' : '#221c4d'} strokeWidth="22" />
      <circle cx={c} cy={c} r={r - 26} fill="none" stroke={light ? '#171233' : '#ffffff'} strokeOpacity={light ? '.06' : '.05'} strokeWidth="1" />
      {Array.from({ length: 48 }, (_, i) => {
        const h = i / 2, major = i % 6 === 0;
        const [a, b] = pt(h, major ? 172 : 178), [d, e] = pt(h, 186);
        return <line key={i} x1={a} y1={b} x2={d} y2={e} stroke={major ? '#8B5CF6' : light ? '#C6CBE3' : '#3730A3'} strokeWidth={major ? 2 : 1} />;
      })}
      {[0, 6, 12, 18].map((h) => { const [x, y] = pt(h, 206); return <text key={h} x={x} y={y} fill="#9BA3CC" fontSize="13" textAnchor="middle" dominantBaseline="middle">{String(h).padStart(2, '0')}</text>; })}
      <motion.path d={`M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`} fill="none" stroke={`url(#${gid})`} strokeWidth="22" strokeLinecap="round"
        initial={animate ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ duration: 1.8, delay: 0.3, ease: [0.22, 1, 0.36, 1] }} />
      <motion.g initial={animate ? { rotate: -120 } : false} animate={{ rotate: 0 }} transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }} style={{ originX: '200px', originY: '200px' }}>
        <line x1={c} y1={c} x2={nx} y2={ny} stroke={light ? '#171233' : '#fff'} strokeWidth="3" strokeLinecap="round" />
        <motion.circle cx={nx} cy={ny} r="6" fill="#22d3ee" animate={{ opacity: [1, .45, 1], scale: [1, 1.25, 1] }} transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }} style={{ originX: `${nx}px`, originY: `${ny}px` }} />
      </motion.g>
      <circle cx={c} cy={c} r="7" fill={light ? '#171233' : '#fff'} />
      <text x={c} y={c + 95} textAnchor="middle" fill={light ? '#171233' : '#fff'} fontSize="26" fontFamily="var(--font-display)" fontWeight="600">{`${String(start).padStart(2, '0')}:00 – ${String(end).padStart(2, '0')}:00`}</text>
    </svg>
  );
}
