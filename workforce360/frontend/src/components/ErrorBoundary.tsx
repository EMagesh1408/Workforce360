import { Component, type ErrorInfo, type ReactNode } from 'react';

/** Catches a crash on one page so the person sees a clear message and a way out, never a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode; inline?: boolean }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Page crashed:', error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    const box = (
      <div className="card max-w-lg mx-auto p-6 sm:p-8 text-center rise overflow-hidden relative" role="alert">
        <span className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-brass-light via-brass to-brass-light" aria-hidden />
        <span className="size-14 rounded-full bg-gradient-to-br from-brass/25 to-brass/5 text-brass-dark ring-1 ring-brass/30 grid place-items-center mx-auto text-2xl font-display font-bold shadow-inner">!</span>
        <h1 className="text-[1.4rem] font-semibold mt-4">This page ran into a problem</h1>
        <p className="text-sm text-slate mt-1.5 leading-relaxed">Nothing was lost. Reload the page, or go back to the dashboard. If it keeps happening, tell your admin what you clicked.</p>
        <details className="text-left mt-4 text-xs text-slate"><summary className="cursor-pointer font-medium hover:text-ink">Technical details</summary><pre className="mt-2 whitespace-pre-wrap break-words bg-slate-50 border border-line rounded-xl p-3">{this.state.error.message}</pre></details>
        <div className="flex flex-wrap justify-center gap-2 mt-6">
          <button className="btn btn-brass !px-5" onClick={() => location.reload()}>Reload page</button>
          <button className="btn btn-ghost !px-5" onClick={() => { location.href = '/'; }}>Go to dashboard</button>
        </div>
      </div>);
    return this.props.inline ? box : <div className="min-h-screen bg-canvas grid place-items-center p-4">{box}</div>;
  }
}
