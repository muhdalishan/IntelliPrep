import React from 'react';
import { RowMenu } from '../../components/RowMenu';
import { Button, Card } from '../../components/UIComponents';

/** The one topic to do now, across all subjects: the first card on the page, and the biggest. */
export const Focus: React.FC<{ topic: string; subject: string; exam: string | null; choices: string[]; onChoose: (topic: string) => void; onPractise: () => void }> = ({ topic, subject, exam, choices, onChoose, onPractise }) => (
  <Card role="region" aria-label="Do this next" className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between lg:p-8">
    <div className="min-w-0">
      <p className="flex items-center gap-2.5 text-muted">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-here" aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{subject}{exam && `, ${exam}`}</span>
      </p>
      <h2 className="mt-1.5 line-clamp-2 text-[30px] leading-[1.15] tracking-[-.02em] [overflow-wrap:anywhere] lg:text-[38px]">{topic}</h2>
    </div>
    <div className="flex shrink-0 items-center gap-2 max-sm:flex-row-reverse">
      {choices.length > 1 && <RowMenu label="Study another topic" text="Change topic" orange items={choices.map(name => ({ label: name, checked: name === topic, onSelect: () => onChoose(name) }))} />}
      <Button onClick={onPractise} className="px-7 max-sm:flex-1">Practise now</Button>
    </div>
  </Card>
);
