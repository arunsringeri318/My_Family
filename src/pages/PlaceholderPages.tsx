import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Network, Sparkles, UsersRound } from 'lucide-react';
import { Card, EmptyState, PageHeader } from '@/components/ui';

function ComingSoonNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-brand/15 bg-brand-soft/70 px-4 py-3.5 text-xs leading-relaxed text-brand-strong">
      <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}

export function FamilyPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="People"
        title="Family"
        description="The people who make up your family will live here — every profile, relationship and story in one place."
      />
      <Card>
        <EmptyState
          icon={UsersRound}
          title="No family profiles yet"
          description="Member profiles are the next milestone. You’ll be able to add photographs, contact details, birthdays, addresses, relationships and optional medical notes. We never pre-fill fake people."
          action={
            <Link
              to="/"
              className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-line-strong bg-surface px-5 text-sm font-bold text-ink hover:bg-surface-2"
            >
              Back to Home
            </Link>
          }
        />
      </Card>
      <ComingSoonNote>
        Already working today: every family user signs in with their own account, and owners/admins can invite people
        from <Link to="/settings/access" className="font-extrabold underline underline-offset-4">Family access</Link>.
      </ComingSoonNote>
    </div>
  );
}

export function TreePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Connections"
        title="Family Tree"
        description="A living map of parents, children, spouses and siblings across every generation."
      />
      <Card>
        <EmptyState
          icon={Network}
          title="Your tree will grow here"
          description="Once family profiles and relationships are added, this page will draw an interactive tree with zoom, pan and an accessible list view. Nothing is shown until there are real people and relationships to display."
          action={
            <Link
              to="/family"
              className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-line-strong bg-surface px-5 text-sm font-bold text-ink hover:bg-surface-2"
            >
              Visit Family
            </Link>
          }
        />
      </Card>
      <ComingSoonNote>
        Relationships will be stored separately from profiles, with checks that stop impossible links and keep both
        people in the same family.
      </ComingSoonNote>
    </div>
  );
}

export function CalendarPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dates that matter"
        title="Calendar"
        description="Birthdays, anniversaries and custom family events, gathered in one gentle reminder list."
      />
      <Card>
        <EmptyState
          icon={CalendarDays}
          title="No events yet"
          description="Your calendar is intentionally empty. Birthdays, anniversaries and custom events will appear here once profiles and the event calendar are added."
          action={
            <Link
              to="/"
              className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-line-strong bg-surface px-5 text-sm font-bold text-ink hover:bg-surface-2"
            >
              Back to Home
            </Link>
          }
        />
      </Card>
      <ComingSoonNote>
        When reminders arrive, the app will ask for notification permission first and will explain clearly when a
        browser cannot notify you while the app is closed.
      </ComingSoonNote>
    </div>
  );
}
