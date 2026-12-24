import type { ReactNode } from 'react';
import { HeartHandshake, LockKeyhole, ShieldCheck, type LucideIcon } from 'lucide-react';
import { Logo } from './Logo';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      <aside className="bg-brand-gradient relative hidden overflow-hidden p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-white/15 blur-2xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-rose-900/25 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute top-1/3 right-10 h-28 w-28 rotate-12 rounded-[2rem] border border-white/20 bg-white/10" aria-hidden="true" />

        <div className="relative">
          <Logo light />
        </div>

        <div className="relative max-w-md py-10">
          <div className="mb-6 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
            <HeartHandshake className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-balance text-3xl leading-[1.15] font-extrabold tracking-tight xl:text-4xl">
            The people you love, held together in one private place.
          </h2>
          <p className="mt-4 text-pretty text-[0.95rem] leading-relaxed text-white/85">
            Profiles, relationships, birthdays, documents and expenses — shared with the family you choose, and no one else.
          </p>
          <ul className="mt-8 space-y-3 text-sm font-semibold text-white/90">
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              </span>
              Private to your family&apos;s accounts
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              Invite-only access, controlled by you
            </li>
          </ul>
        </div>

        <p className="relative max-w-sm text-xs leading-relaxed text-white/70">
          Your family&apos;s information is never public. Access is limited to active members you invite.
        </p>
      </aside>

      <main className="bg-mesh relative flex min-h-dvh flex-col overflow-y-auto px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
        <div className="mb-8 flex items-center justify-between lg:hidden">
          <Logo />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-4 sm:py-8">{children}</div>
        <p className="mx-auto mt-8 max-w-md text-center text-xs leading-relaxed text-muted">
          By continuing you agree to keep family information private and respect every member&apos;s trust.
        </p>
      </main>
    </div>
  );
}

export function AuthCard({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[1.75rem] border border-line bg-surface/95 p-6 shadow-card backdrop-blur-sm sm:p-8">
      <div className="mb-6">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-strong">
          <Icon className="h-5.5 w-5.5" aria-hidden="true" />
        </div>
        <h1 className="text-balance text-2xl font-extrabold tracking-tight text-ink sm:text-[1.7rem]">{title}</h1>
        {description && <p className="mt-2 text-pretty text-sm leading-relaxed text-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}
