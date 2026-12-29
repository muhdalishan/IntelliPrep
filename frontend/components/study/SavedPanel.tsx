import React from 'react';
import { Trash2 } from 'lucide-react';
import { Button, Card, IconButton, SectionHead } from '../UIComponents';

export type LoadState = 'loading' | 'ready' | 'failed';

interface SavedPanelProps {
  title: string;
  state?: LoadState;
  /** Shown when there is nothing saved. */
  empty: string;
  onRetry?: () => void;
  children: React.ReactNode[];
}

/** What the student has already made: decks, quizzes, summaries or photos, newest first. */
export const SavedPanel: React.FC<SavedPanelProps> = ({ title, state = 'ready', empty, onRetry, children }) => (
  <Card className="min-w-0">
    <SectionHead title={title} className="mb-2" />
    {children.length > 0 ? <ul className="-mx-3 max-h-[60vh] overflow-y-auto px-3">{children}</ul>
      : state === 'failed' ? <div className="py-3"><p className="mb-3 text-muted">Couldn't load these</p><Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button></div>
      : <p className="py-3 text-muted">{state === 'loading' ? 'Loading' : empty}</p>}
  </Card>
);

/** One saved thing: its name, a quiet line about it, what can be done with it, and delete. */
export const SavedRow: React.FC<{ title: string; note: React.ReactNode; onDelete: () => void; children?: React.ReactNode }> = ({ title, note, onDelete, children }) => (
  <li className="border-t border-line py-4 first:border-0">
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 [overflow-wrap:anywhere]">{title}</h3>
        <p className="mt-0.5 text-[15px] text-muted">{note}</p>
      </div>
      <IconButton label={`Delete ${title}`} icon={Trash2} size="sm" className="-mr-2 -mt-1.5" onClick={onDelete} />
    </div>
    {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
  </li>
);
