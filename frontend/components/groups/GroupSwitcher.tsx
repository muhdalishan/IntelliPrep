import React from 'react';
import { useNavigate } from 'react-router-dom';
import { RowMenu } from '../RowMenu';
import { cn } from '../UIComponents';
import type { GroupSummary } from '../../services/groupService';
import type { GroupFormKind } from './GroupForm';

/** The student's groups beside the chat. Starting and joining groups sit in the menu by the heading. */
export const GroupSwitcher: React.FC<{ list: GroupSummary[]; current?: string; onForm: (kind: GroupFormKind) => void; className?: string }> = ({ list, current, onForm, className }) => {
  const navigate = useNavigate();
  return (
    <nav aria-label="Your groups" className={cn('min-h-0 w-52 shrink-0 flex-col', className)}>
      <div className="flex shrink-0 items-center justify-between pl-3 text-[15px] text-muted">
        Your groups
        <RowMenu label="Add a group" items={[{ label: 'New group', onSelect: () => onForm('create') }, { label: 'Join with a code', onSelect: () => onForm('join') }]} />
      </div>
      <ul className="no-scrollbar mt-1 grid min-h-0 grid-cols-[minmax(0,1fr)] content-start gap-0.5 overflow-y-auto">
        {list.map(group => {
          const open = group.id === current;
          return (
            <li key={group.id}>
              <button type="button" title={group.name} aria-current={open ? 'page' : undefined} onClick={() => navigate(`/groups/${group.id}`)}
                className={cn('h-10 w-full truncate rounded-item px-3 text-left transition-colors duration-150 focus-visible:outline-offset-[-2px]', open ? 'bg-wash font-medium text-ink' : 'text-muted hover:bg-wash hover:text-ink')}>
                {group.name}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
