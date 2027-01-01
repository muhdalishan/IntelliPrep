import React, { useState } from 'react';
import { RowsSkeleton } from '../Skeleton';
import { useNavigate } from 'react-router-dom';
import { Button, Card, EmptyState, Input } from '../UIComponents';
import type { GroupSummary } from '../../services/groupService';
import { plural } from './parts';
import type { GroupFormKind } from './GroupForm';

const SEARCH_FROM = 6;

const GroupRow: React.FC<{ group: GroupSummary; onOpen: () => void }> = ({ group, onOpen }) => (
  <li className="border-t border-line py-1 first:border-0">
    <button type="button" onClick={onOpen} className="-mx-3 block min-h-12 w-[calc(100%+24px)] rounded-item px-3 py-2.5 text-left transition-colors hover:bg-wash">
      <span className="block min-w-0 lg:flex lg:items-center lg:justify-between lg:gap-10">
        <span className="line-clamp-2 font-medium leading-snug [overflow-wrap:anywhere]">{group.name}</span>
        <span className="mt-0.5 block text-[15px] text-muted lg:mt-0 lg:shrink-0">
          {group.role === 'lead' && 'You lead, '}{plural(group.member_count, 'member')}{group.subject_count > 0 && `, ${plural(group.subject_count, 'shared subject')}`}
        </span>
      </span>
    </button>
  </li>
);

/** Every group the student is in. */
export const GroupsHome: React.FC<{ list: GroupSummary[] | null; problem: string | null; onRetry: () => void; onForm: (kind: GroupFormKind) => void }> = ({ list, problem, onRetry, onForm }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  if (problem) return <Card><EmptyState pose="oops" title="Study groups didn't load" note={problem} action={<Button onClick={onRetry}>Try again</Button>} /></Card>;
  if (!list) return <Card><RowsSkeleton label="Loading your groups" rows={4} /></Card>;
  if (!list.length) return (
    <Card>
      <EmptyState pose="hello" title="Study with your classmates" note="Start a group for your class, or join one with a code from a classmate" action={<>
        <Button onClick={() => onForm('create')}>New group</Button>
        <Button variant="secondary" onClick={() => onForm('join')}>Join with a code</Button>
      </>} />
    </Card>
  );

  const shown = list.filter(g => g.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      {list.length >= SEARCH_FROM && <Input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search groups" aria-label="Search groups" className="mb-4" />}
      <Card className="py-1.5 lg:py-2">
        {shown.length ? <ul>{shown.map(group => <GroupRow key={group.id} group={group} onOpen={() => navigate(`/groups/${group.id}`)} />)}</ul> : <p className="py-6 text-muted">No group has that name</p>}
      </Card>
    </>
  );
};
