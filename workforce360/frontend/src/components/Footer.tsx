/** Ownership line shown at the foot of every screen. */
export function Footer({ dark = false, className = '' }: { dark?: boolean; className?: string }) {
  const year = new Date().getFullYear();
  const tone = dark ? 'text-[#9BA3CC] border-white/10' : 'text-slate border-line';
  return (
    <footer className={`border-t ${tone} px-4 sm:px-8 py-4 text-xs flex flex-wrap items-center justify-between gap-x-6 gap-y-1 ${className}`}>
      <p>Designed and developed by <b className={`font-semibold ${dark ? 'text-brass-light' : 'text-ink'}`}>Magesh Kumar E</b></p>
      <p>© {year} Workforce360. All rights reserved by <b className={`font-semibold ${dark ? 'text-brass-light' : 'text-ink'}`}>Magesh Kumar E</b>.</p>
    </footer>
  );
}
