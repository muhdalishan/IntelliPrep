import React from 'react';
import { Bone } from '../../components/Skeleton';
import { Card } from '../../components/UIComponents';

// Grey shapes the size of what is coming, so nothing jumps when it arrives.

export const FocusSkeleton: React.FC = () => (
  <Card role="status" aria-label="Loading what to do next" className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between lg:p-8">
    <div className="min-w-0 flex-1">
      <div className="flex h-6 items-center"><Bone className="h-3 w-56" /></div>
      <div className="mt-1.5 flex h-[35px] items-center lg:h-11"><Bone className="h-6 w-72 lg:h-7" /></div>
    </div>
    <Bone className="h-[var(--control)] w-full shrink-0 sm:w-36" />
  </Card>
);

export const ListSkeleton: React.FC<{ title: string; rows: number }> = ({ title, rows }) => (
  <Card role="status" aria-label={`Loading ${title.toLowerCase()}`}>
    <div className="mb-1 flex min-h-[var(--control-sm)] items-center"><h2>{title}</h2></div>
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="py-2.5">
        <div className="flex h-6 items-center"><Bone className="h-3.5 w-48" /></div>
        <div className="flex h-[22px] items-center"><Bone className="h-3 w-32" /></div>
      </div>
    ))}
  </Card>
);

const SubjectSkeleton: React.FC = () => (
  <Card className="flex min-h-[168px] flex-col lg:p-5">
    <div className="flex h-6 items-center"><Bone className="h-4 w-36" /></div>
    <div className="mt-1 flex h-6 items-center"><Bone className="h-3 w-24" /></div>
    <div className="mt-auto pt-5"><ReadinessSkeleton /></div>
  </Card>
);

export const ReadinessSkeleton: React.FC = () => <>
  <div className="mb-2 flex h-[22px] items-center"><Bone className="h-3 w-20" /></div>
  <Bone className="h-1.5 w-full" />
</>;

/** The whole page, before the subjects are known. */
export const HomeSkeleton: React.FC = () => (
  <div aria-busy="true">
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
      <div className="lg:col-span-2"><FocusSkeleton /></div>
      <ListSkeleton title="Reminders" rows={3} />
      <ListSkeleton title="To do today" rows={3} />
    </div>
    <div className="mb-3 mt-10 flex min-h-[var(--control-sm)] items-center"><h2>Your subjects</h2></div>
    <div role="status" aria-label="Loading your subjects" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-4">
      {[0, 1, 2, 3].map(i => <SubjectSkeleton key={i} />)}
    </div>
  </div>
);
