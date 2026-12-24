import { cn } from '@/lib/cn';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('h-10 w-10 shrink-0', className)}>
      <defs>
        <linearGradient id="mf-logo-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fb923c" />
          <stop offset="1" stopColor="#e11d48" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#mf-logo-gradient)" />
      <path
        d="M32 51c-1 0-2-.4-2.7-1-6.1-5-15.3-11.8-15.3-20.9 0-6 4.5-10.4 10.2-10.4 3.2 0 6 1.4 7.8 3.6 1.8-2.2 4.5-3.6 7.8-3.6 5.7 0 10.2 4.4 10.2 10.4 0 9.1-9.2 15.9-15.3 20.9-.8.6-1.7 1-2.7 1Z"
        fill="#fff"
        fillOpacity=".96"
      />
      <circle cx="25.5" cy="27" r="3.1" fill="#fb923c" />
      <circle cx="38.5" cy="27" r="3.1" fill="#e11d48" />
      <path d="M21 39c1.8-5.5 6.2-8.5 11-8.5s9.2 3 11 8.5" fill="none" stroke="#f97316" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ compact = false, light = false }: { compact?: boolean; light?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <LogoMark className="h-10 w-10 rounded-2xl shadow-sm" />
      {!compact && (
        <div className="leading-none">
          <div className={cn('text-[1.05rem] font-extrabold tracking-tight', light ? 'text-white' : 'text-ink')}>
            My Family
          </div>
          <div className={cn('mt-1 text-[0.68rem] font-semibold tracking-[0.18em] uppercase', light ? 'text-white/70' : 'text-muted')}>
            Private &amp; shared
          </div>
        </div>
      )}
    </div>
  );
}
