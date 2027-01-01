import React from 'react';
import { LucideIcon } from 'lucide-react';
import { Button, Card } from '../UIComponents';

/** The top of a study tool: what it is, and the one button that makes a new one. */
export const MakeCard: React.FC<{ icon: LucideIcon; title: string; note: string; action: string; onMake: () => void }> = ({ icon: Icon, title, note, action, onMake }) => (
  <Card className="flex flex-wrap items-center gap-x-5 gap-y-4">
    <Icon className="h-6 w-6 shrink-0" strokeWidth={1.75} aria-hidden="true" />
    <div className="min-w-0 flex-1 basis-52">
      <h2>{title}</h2>
      <p className="text-[15px] text-muted">{note}</p>
    </div>
    <Button className="max-sm:w-full" onClick={onMake}>{action}</Button>
  </Card>
);
