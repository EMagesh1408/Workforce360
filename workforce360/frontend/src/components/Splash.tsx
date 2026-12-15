import { useEffect, useState } from 'react';

/** Shown while the first request is in flight. Free hosting can take up to a minute to wake, so say so. */
export function Splash() {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 4000); return () => clearTimeout(t); }, []);
  return (
    <div className="min-h-screen sidebar-bg text-white grid place-items-center p-6 relative overflow-hidden" aria-busy="true" role="status">
      <div className="text-center relative">
        <span className="size-16 rounded-[20px] bg-gradient-to-br from-violet via-indigo-500 to-cyan-400 grid place-items-center text-white font-display font-bold text-3xl mx-auto shadow-2xl shadow-violet-600/50 ring-1 ring-white/30 float-y">W</span>
        <p className="font-display text-2xl mt-5">Workforce<span className="text-aurora font-semibold">360</span></p>
        <p className="text-sm text-[#9BA3CC] mt-2 min-h-5">{slow ? 'Waking up the server. The first visit can take up to a minute.' : 'Loading…'}</p>
        <div className="flex justify-center gap-1.5 mt-4" aria-hidden>
          {[0, 1, 2].map((i) => <span key={i} className="size-1.5 rounded-full bg-violet-300 animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />)}
        </div>
      </div>
    </div>
  );
}
