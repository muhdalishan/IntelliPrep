import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, EmptyState, Input, Spinner } from '../UIComponents';
import type { GroupSummary } from '../../services/groupService';
import { Avatar, plural } from './parts';
import type { GroupFormKind } from './GroupForm';

const SEARCH_FROM = 6;

const GroupRow: React.FC<{ group: GroupSummary; onOpen: () => void }> = ({ group, onOpen }) => (
  <li className="border-t border-line py-1.5 first:border-0">
    <button type="button" onClick={onOpen} className="-mx-3 flex w-[calc(100%+24px)] items-center gap-4 rounded-card px-3 py-3.5 text-left transition-colors hover:bg-field lg:gap-5">
      <Avatar name={group.name} className="h-14 w-14 text-[19px] lg:h-16 lg:w-16 lg:text-[21px]" />
      <span className="min-w-0 flex-1 lg:flex lg:items-center lg:justify-between lg:gap-10">
        <span className="line-clamp-2 text-[19px] font-medium leading-snug [overflow-wrap:anywhere] lg:text-[21px]">{group.name}</span>
        <span className="mt-0.5 block text-muted lg:mt-0 lg:shrink-0">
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
  if (!list) return <Card className="grid min-h-64 place-items-center text-muted" role="status"><span className="flex items-center gap-3"><Spinner />Loading your groups</span></Card>;
  if (!list.length) return (
    <Card className="lg:py-14">
      <EmptyState pose="hello" title="Study with your classmates" note="Start a group for your class, or join one with a code from a classmate" action={<>
        <Button onClick={() => onForm('create')}>New group</Button>
        <Button variant="secondary" onClick={() => onForm('join')}>Join with a code</Button>
      </>} />
    </Card>
  );

  const shown = list.filter(g => g.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      {list.length >= SEARCH_FROM && <Input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search groups" aria-label="Search groups" className="mb-4 bg-panel sm:max-w-sm" />}
      <Card className="py-2 lg:py-3">
        {shown.length ? <ul>{shown.map(group => <GroupRow key={group.id} group={group} onOpen={() => navigate(`/groups/${group.id}`)} />)}</ul> : <p className="py-6 text-muted">No group has that name</p>}
      </Card>
    </>
  );
};
