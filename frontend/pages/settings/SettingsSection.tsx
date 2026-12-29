import React from 'react';
import { Card } from '../../components/UIComponents';

export type SectionId = 'profile' | 'goal' | 'appearance' | 'nova' | 'notifications' | 'calendar' | 'account';

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'profile', label: 'Profile' },
  { id: 'goal', label: 'Study goal' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'nova', label: 'Nova' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'account', label: 'Account and data' },
];

/** For a Card that holds only Rows, which bring their own spacing. */
export const ROWS = 'py-2 lg:py-3';

/** For a Row whose control is a field: on phones the field takes the full width under its text. */
export const FIELD_ROW = 'max-sm:[&>div:last-child]:w-full';

/** For a Row whose control is small enough to stay beside the text on phones. */
export const SIDE_ROW = 'max-sm:flex-nowrap max-sm:gap-x-4';

export const problem = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

/** One group of settings: its name and what it's for on the left, the controls in a panel on the right. */
export const SettingsSection: React.FC<{ id: SectionId; note: string; className?: string; children: React.ReactNode }> = ({ id, note, className, children }) => {
  const heading = `settings-${id}-title`;
  return (
    <section id={`settings-${id}`} aria-labelledby={heading} className="grid scroll-mt-[88px] grid-cols-[minmax(0,1fr)] gap-4 pt-10 xl:grid-cols-[240px_minmax(0,1fr)] xl:gap-12">
      <div className="px-5 lg:px-8 xl:px-0 xl:pt-4">
        <h2 id={heading}>{SECTIONS.find(section => section.id === id)?.label}</h2>
        <p className="mt-1 text-pretty text-muted xl:mt-2">{note}</p>
      </div>
      <Card className={className}>{children}</Card>
    </section>
  );
};
