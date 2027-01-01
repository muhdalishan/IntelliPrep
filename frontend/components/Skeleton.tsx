import React from 'react';
import { Card, cn } from './UIComponents';

// Grey shapes the size of what is coming, so nothing jumps when it arrives.

export const Bone: React.FC<{ className?: string }> = ({ className }) => (
  <span aria-hidden="true" className={cn('block max-w-full animate-pulse rounded-full bg-hollow/25 motion-reduce:animate-none', className)} />
);

/** Lines of a list: a name with a few words under it. */
export const RowsSkeleton: React.FC<{ label: string; rows?: number; className?: string }> = ({ label, rows = 3, className }) => (
  <div role="status" aria-label={label} className={className}>
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="border-t border-line py-3 first:border-0">
        <div className="flex h-6 items-center"><Bone className="h-3.5 w-48" /></div>
        <div className="flex h-[22px] items-center"><Bone className="h-3 w-32" /></div>
      </div>
    ))}
  </div>
);

/** Two columns of cards with an icon, such as the mind maps. */
export const TilesSkeleton: React.FC<{ label: string; tiles?: number }> = ({ label, tiles = 4 }) => (
  <div role="status" aria-label={label} className="grid gap-3 sm:grid-cols-2">
    {Array.from({ length: tiles }, (_, i) => (
      <div key={i} className="flex min-h-[78px] items-center gap-4 rounded-card bg-panel p-4">
        <Bone className="h-6 w-6 shrink-0 rounded-item" />
        <div className="min-w-0 flex-1"><Bone className="h-3.5 w-36" /><Bone className="mt-3 h-3 w-28" /></div>
      </div>
    ))}
  </div>
);

/** A flashcard waiting to be turned, with its button. */
export const FlashcardSkeleton: React.FC = () => (
  <div role="status" aria-label="Loading your cards" className="grid gap-4">
    <Bone className="h-1.5 w-full" />
    <div className="grid min-h-[280px] place-content-center justify-items-center gap-4 rounded-panel bg-panel p-6"><Bone className="h-5 w-64" /><Bone className="h-5 w-40" /></div>
    <Bone className="h-[var(--control)] w-36 justify-self-center" />
  </div>
);

/** A subject's topics: what to study next, then the line of dots. */
export const TopicsSkeleton: React.FC = () => (
  <Card role="status" aria-label="Loading topics" className="min-h-[220px]">
    <Bone className="h-3 w-24" /><Bone className="mt-4 h-6 w-64" /><Bone className="mt-4 h-3 w-36" />
    <Bone className="mt-12 h-1.5 w-full" /><Bone className="mt-6 h-3 w-40" />
  </Card>
);
