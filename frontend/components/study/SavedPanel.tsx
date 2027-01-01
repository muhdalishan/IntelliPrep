import React, { useState } from 'react';
import { RowsSkeleton } from '../Skeleton';
import { Trash2 } from 'lucide-react';
import { RowMenu, RowMenuItem } from '../RowMenu';
import { Button, Card, Spinner } from '../UIComponents';

export type LoadState = 'loading' | 'ready' | 'failed';

interface SavedPanelProps {
  title: string;
  state?: LoadState;
  onRetry?: () => void;
  children: React.ReactNode[];
}

const FIRST = 5;

/** What the student has already made: decks, quizzes, summaries or photos, newest first. Nothing is shown until there is something. */
export const SavedPanel: React.FC<SavedPanelProps> = ({ title, state = 'ready', onRetry, children }) => {
  const [all, setAll] = useState(false);
  if (!children.length && state === 'ready') return null;
  return (
    <Card role="region" aria-label={title} className="min-w-0">
      <h2 className="mb-1">{title}</h2>
      {children.length > 0 ? <>
        <ul>{all ? children : children.slice(0, FIRST)}</ul>
        {children.length > FIRST && <Button variant="ghost" size="sm" className="-ml-3.5 mt-1" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${children.length}`}</Button>}
      </> : state === 'failed' ? <div className="py-2"><p className="mb-3 text-muted">Couldn't load these</p><Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button></div>
        : <RowsSkeleton label={`Loading ${title.toLowerCase()}`} />}
    </Card>
  );
};

/** One saved thing. The whole line opens it; anything else is in its menu. */
export const SavedRow: React.FC<{
  title: string;
  note: React.ReactNode;
  /** What opening it does, in a word. */
  action: string;
  onOpen?: () => void;
  opening?: boolean;
  onDelete?: () => void;
  more?: RowMenuItem[];
}> = ({ title, note, action, onOpen, opening, onDelete, more = [] }) => {
  const items = onDelete ? [...more, { label: 'Delete', icon: Trash2, danger: true, onSelect: onDelete }] : more;
  return (
    <li className="flex items-center gap-1 border-t border-line first:border-0">
      <button type="button" disabled={!onOpen || opening} onClick={onOpen} className="group flex min-h-12 min-w-0 flex-1 items-center gap-4 rounded-item py-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{title}</span>
          <span className="block text-[15px] text-muted">{note}</span>
        </span>
        {opening ? <Spinner /> : onOpen && <span className="shrink-0 text-[15px] text-muted transition-colors duration-150 group-hover:text-ink">{action}</span>}
      </button>
      {items.length > 0 && <RowMenu label={`More for ${title}`} items={items} className="-mr-2" />}
    </li>
  );
};
