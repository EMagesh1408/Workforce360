import { useEffect, useRef, type ReactNode } from 'react';
import { STATUS, WORK } from '../theme';
import { Icon } from './icons';

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <section className={`card p-4 sm:p-5 ${className}`}>{children}</section>
);

/** Page heading with a brass accent rule, so every screen shares one premium opening. */
export const PageTitle = ({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) => (
  <div className="flex flex-wrap items-end justify-between gap-4 mb-5 sm:mb-6">
    <div className="min-w-0">
      <span className="block h-1 w-12 rounded-full bg-gradient-to-r from-brass-light to-brass mb-2.5" aria-hidden />
      <h1 className="text-[1.8rem] sm:text-[2.1rem] leading-[1.12] font-semibold text-ink">{title}</h1>
      {sub && <p className="text-slate text-sm mt-1.5 max-w-2xl leading-relaxed">{sub}</p>}
    </div>
    {action && <div className="w-full sm:w-auto [&>.btn]:w-full sm:[&>.btn]:w-auto">{action}</div>}
  </div>
);

export const Badge = ({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'neutral' | 'info'; children: ReactNode }) => {
  const c = {
    ok: 'bg-teal/10 text-teal ring-teal/25', warn: 'bg-brass/10 text-brass-dark ring-brass/30', bad: 'bg-coral/10 text-coral ring-coral/25',
    neutral: 'bg-slate-100 text-slate-600 ring-slate-500/20', info: 'bg-navy-3/10 text-navy-3 ring-navy-3/25',
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide ring-1 ring-inset ${c}`}>{children}</span>;
};
export const statusTone = (s: string) => (['approved', 'present', 'completed'].includes(s) ? 'ok' : ['pending', 'late', 'half_day'].includes(s) ? 'warn' : ['rejected', 'absent', 'blocked'].includes(s) ? 'bad' : 'neutral') as 'ok' | 'warn' | 'bad' | 'neutral';
const pill = (label: string, color: string) => (
  <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap" style={{ background: `${color}14`, color, boxShadow: `inset 0 0 0 1px ${color}38` }}><span className="size-1.5 rounded-full" style={{ background: color }} />{label}</span>
);
export const StatusPill = ({ status }: { status: string }) => { const s = STATUS[status] ?? { label: status, color: '#767B9B' }; return pill(s.label, s.color); };
export const WorkPill = ({ status }: { status: string }) => { const s = WORK[status] ?? { label: status, color: '#767B9B' }; return pill(s.label, s.color); };
export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="py-10 px-4 text-center">
    <span className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-brass/10 text-brass-dark ring-1 ring-brass/20" aria-hidden><Icon name="check" size={18} /></span>
    <p className="text-slate text-sm max-w-sm mx-auto leading-relaxed">{children}</p>
  </div>
);
export const ErrorNote = ({ message }: { message?: string }) => message ? (
  <p role="alert" className="flex items-start gap-2 text-sm font-medium text-coral bg-coral/10 border border-coral/30 rounded-xl px-3.5 py-2.5">
    <span className="mt-0.5 shrink-0"><Icon name="alert" size={15} /></span><span>{message}</span>
  </p>) : null;
export const Label = ({ text, children }: { text: string; children: ReactNode }) => (
  <label className="block text-[13px] font-semibold text-slate-700"><span className="mb-1.5 block">{text}</span>{children}</label>
);
export const Segmented = <T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) => (
  <div className="inline-flex min-w-0 max-w-full flex-nowrap gap-1 overflow-x-auto rounded-full border border-line bg-white/90 p-1 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_.chip]:border-transparent [&_.chip]:shadow-none" role="group">
    {options.map(([v, l]) => <button key={v} type="button" className="chip whitespace-nowrap" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
  </div>
);

/** Premium pill tabs for switching between sections of a page. */
export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string, number?][] }) {
  return (
    <div className="flex w-fit max-w-full gap-1.5 rounded-2xl border border-line bg-white/90 p-1.5 shadow-sm mb-5 overflow-x-auto" role="tablist">
      {options.map(([v, label, count]) => (
        <button key={v} role="tab" type="button" aria-selected={value === v} onClick={() => onChange(v)}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap transition-all ${value === v ? 'bg-gradient-to-br from-navy-3 to-navy-2 text-white shadow-md shadow-navy/25' : 'text-slate hover:text-ink hover:bg-slate-50'}`}>
          {label}{count !== undefined && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${value === v ? 'bg-brass text-navy' : 'bg-slate-100 text-slate-600'}`}>{count}</span>}
        </button>))}
    </div>
  );
}

/** Initials are defensive: legacy records may arrive without a usable name. */
export const initials = (name: unknown) => {
  const n = typeof name === 'string' ? name.trim() : '';
  if (!n) return '?';
  return n.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?';
};
export const Avatar = ({ name, color = '#4338CA', size = 36 }: { name?: unknown; color?: string; size?: number }) => (
  <span className="rounded-full grid place-items-center font-bold text-white shrink-0 select-none ring-2 ring-white/50 shadow-sm"
    style={{ width: size, height: size, background: `linear-gradient(135deg, ${color}, ${color}b8)`, fontSize: Math.max(10, size * 0.36), boxShadow: `inset 0 1px 0 rgb(255 255 255/.35), 0 4px 10px -4px ${color}90` }} aria-hidden>
    {initials(name)}
  </span>
);

/** Shimmering placeholder block for loading states. */
export const Skeleton = ({ className = '' }: { className?: string }) => <div className={`skeleton ${className}`} aria-hidden />;

/** A centred dialog with a title, scrolling body and optional footer. Escape or the backdrop closes it. */
export function Modal({ title, sub, onClose, children, footer, wide = false }: { title: string; sub?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { close.current(); return; }
      // Simple focus trap: keep Tab cycling inside the dialog.
      if (e.key === 'Tab' && panel.current) {
        const focusable = Array.from(panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'));
        if (!focusable.length) return;
        const first = focusable[0]; const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; before?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="absolute inset-0 bg-navy/55 backdrop-blur-[3px] fade cursor-default" aria-label="Close dialog" tabIndex={-1} onClick={onClose} />
      <div ref={panel} tabIndex={-1} className={`relative card w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[92vh] flex flex-col rise outline-none !rounded-[20px] !shadow-2xl overflow-hidden`}>
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-line/80 flex items-start justify-between gap-4 bg-gradient-to-b from-white to-slate-50/60">
          <div className="min-w-0"><h2 className="text-xl font-semibold">{title}</h2>{sub && <p className="text-sm text-slate mt-1 leading-relaxed">{sub}</p>}</div>
          <button type="button" className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate hover:text-ink hover:bg-slate-200 text-xl leading-none transition" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="px-5 sm:px-6 py-5 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 sm:px-6 py-4 border-t border-line/80 bg-slate-50/80 flex flex-wrap items-center gap-2 justify-end">{footer}</div>}
      </div>
    </div>
  );
}

/** Asks before something that cannot be undone, in place of the browser's confirm box. */
export function Confirm({ title, body, action, danger = false, onYes, onNo }: { title: string; body: string; action: string; danger?: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <Modal title={title} onClose={onNo} footer={<><button className="btn btn-ghost" onClick={onNo}>Cancel</button><button className={`btn ${danger ? 'btn-dark !bg-coral hover:!bg-[#8a3626]' : 'btn-primary'}`} onClick={onYes}>{action}</button></>}>
      <p className="text-sm text-slate-700 leading-relaxed">{body}</p>
    </Modal>
  );
}

/** A short confirmation that fades by itself, shown above the phone tab bar. */
export const Toast = ({ message }: { message: string }) => message ? (
  <div role="status" aria-live="polite" className="fixed z-[60] left-1/2 -translate-x-1/2 bottom-28 lg:bottom-8 max-w-[calc(100vw-2rem)] rise">
    <div className="flex items-center gap-2.5 rounded-full border border-brass/50 bg-gradient-to-r from-navy-3 to-navy px-4 py-2.5 text-sm font-medium text-white shadow-2xl shadow-navy/40">
      <span className="grid size-5 place-items-center rounded-full bg-brass text-navy"><Icon name="check" size={12} /></span>{message}
    </div>
  </div>) : null;
