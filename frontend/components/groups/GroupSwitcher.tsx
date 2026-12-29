import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, cn } from '../UIComponents';
import type { GroupSummary } from '../../services/groupService';
import { plural } from './parts';
import type { GroupFormKind } from './GroupForm';

/** The student's groups in an upright tube beside the chat; the open one is orange. */
export const GroupSwitcher: React.FC<{ list: GroupSummary[]; current?: string; onForm: (kind: GroupFormKind) => void; className?: string }> = ({ list, current, onForm, className }) => {
  const navigate = useNavigate();
  return (
    <nav aria-label="Your groups" className={cn('min-h-0 w-64 shrink-0 flex-col gap-3', className)}>
      <div className="min-h-0 overflow-hidden rounded-[38px] bg-tube">
        <ul className="no-scrollbar grid max-h-full gap-1 overflow-y-auto p-2">
          {list.map(group => {
            const open = group.id === current;
            return (
              <li key={group.id}>
                <button type="button" title={group.name} aria-current={open ? 'page' : undefined} onClick={() => navigate(`/groups/${group.id}`)}
                  className={cn('grid min-h-[60px] w-full content-center rounded-[30px] px-5 py-2 text-left leading-tight transition-colors duration-200 focus-visible:outline-offset-[-3px] focus-visible:outline-white', open ? 'bg-here text-on' : 'text-white hover:bg-white/10')}>
                  <span className="truncate font-medium">{group.name}</span>
                  <span className={cn('text-[15px]', !open && 'text-soft')}>{plural(group.member_count, 'member')}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex shrink-0 gap-1">
        <Button variant="ghost" size="sm" onClick={() => onForm('create')}>New group</Button>
        <Button variant="ghost" size="sm" aria-label="Join with a code" onClick={() => onForm('join')}>Join</Button>
      </div>
    </nav>
  );
};
