import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui';

export function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        icon={Compass}
        title="This page doesn’t exist"
        description="The link may be old, or the page may have moved. Head back to your family home."
        action={
          <Link
            to="/"
            replace
            className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-brand-gradient px-5 text-sm font-bold text-white"
          >
            Back to Home
          </Link>
        }
      />
    </Card>
  );
}
