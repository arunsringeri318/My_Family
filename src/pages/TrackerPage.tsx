import { PageHeader } from '@/components/ui';
import { GrowthTracker } from '@/features/growth/GrowthTracker';

export function TrackerPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Growing up"
        title="Tracker"
        description="Keep an infant’s weight, height, dates, notes and custom measurements in one place. The name is chosen from your family profiles and entries are grouped per infant."
      />
      <GrowthTracker />
    </div>
  );
}
