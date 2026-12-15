import { useId } from 'react';
import { C } from '../theme';

export function Ring({ value, size = 96, color = C.teal, label }: { value: number | null; size?: number; color?: string; label?: string }) {
  const r = 40, len = 2 * Math.PI * r, v = value ?? 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'Rate'}: ${value ?? 'not available'}%`}>
      <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#E4E7F5" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - v / 100)} style={{ transition: 'stroke-dashoffset .9s cubic-bezier(.22,1,.36,1)' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center font-semibold text-ink" style={{ fontSize: size / 4.2 }}>{value === null ? '–' : `${value}%`}</div>
    </div>
  );
}

export function Donut({ parts, size = 140, center }: { parts: { label: string; value: number; color: string }[]; size?: number; center?: string }) {
  const total = parts.reduce((t, p) => t + p.value, 0);
  const r = 38, len = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="flex items-center gap-5 flex-wrap">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
          <circle cx="50" cy="50" r={r} fill="none" stroke="#E7EAF6" strokeWidth="14" />
          {total > 0 && parts.map((p) => {
            const seg = (p.value / total) * len, off = acc; acc += seg;
            return <circle key={p.label} cx="50" cy="50" r={r} fill="none" stroke={p.color} strokeWidth="14" strokeDasharray={`${Math.max(0, seg - 1.5)} ${len}`} strokeDashoffset={-off} />;
          })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center"><div><p className="text-2xl font-semibold leading-none text-ink">{total}</p><p className="text-[11px] text-slate">{center ?? 'total'}</p></div></div>
      </div>
      <ul className="space-y-1.5 text-sm">{parts.map((p) => (
        <li key={p.label} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: p.color }} /><span className="capitalize text-slate-700">{p.label}</span><b className="ml-auto pl-4 text-ink">{p.value}</b></li>))}</ul>
    </div>
  );
}

/** Line and area chart. Values are percentages (0 to 100); null days are skipped. */
export function Area({ points, labels, color = C.teal, height = 170 }: { points: (number | null)[]; labels: string[]; color?: string; height?: number }) {
  const id = useId();
  const W = 600, H = 170, pad = 24;
  const xs = (i: number) => pad + (i * (W - pad * 2)) / Math.max(1, points.length - 1);
  const ys = (v: number) => H - pad - (v / 100) * (H - pad * 2);
  const valid = points.map((v, i) => (v === null ? null : [xs(i), ys(v), v, i] as const)).filter(Boolean) as (readonly [number, number, number, number])[];
  const line = valid.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} role="img" aria-label="Attendance rate trend">
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".22" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {[0, 50, 100].map((g) => (<g key={g}><line x1={pad} x2={W - pad} y1={ys(g)} y2={ys(g)} stroke="#E4E7F5" /><text x="0" y={ys(g) + 4} fontSize="10" fill="#767B9B">{g}</text></g>))}
      {valid.length > 1 && <path d={`${line} L${valid.at(-1)![0]},${H - pad} L${valid[0][0]},${H - pad} Z`} fill={`url(#${id})`} />}
      <path d={line} fill="none" stroke={color} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
      {valid.map((p) => (<circle key={p[3]} cx={p[0]} cy={p[1]} r="3.5" fill="#fff" stroke={color} strokeWidth="2"><title>{`${labels[p[3]]}: ${p[2]}%`}</title></circle>))}
      {labels.map((l, i) => (i % 2 === 0 ? <text key={i} x={xs(i)} y={H - 6} fontSize="10" fill="#767B9B" textAnchor="middle">{l.slice(8)}</text> : null))}
    </svg>
  );
}

export function Bars({ data, color = C.teal, unit = 'h' }: { data: { label: string; value: number }[]; color?: string; unit?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-2 h-36" role="img" aria-label="Hours worked per day">
      {data.map((d) => (
        <div key={d.label} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
          <span className="text-[11px] text-slate">{d.value ? d.value.toFixed(1) + unit : ''}</span>
          <div className="w-full rounded-t-md" style={{ height: `${(d.value / max) * 78}%`, minHeight: d.value ? 4 : 2, background: d.value ? color : '#E4E7F5' }} title={`${d.label}: ${d.value.toFixed(1)}${unit}`} />
          <span className="text-[11px] text-slate">{d.label}</span>
        </div>))}
    </div>
  );
}

export const HBar = ({ value, color = C.teal }: { value: number | null; color?: string }) => (
  <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${value ?? 0}%`, background: color, transition: 'width .9s cubic-bezier(.22,1,.36,1)' }} /></div>
);
