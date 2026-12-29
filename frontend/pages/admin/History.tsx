import React from 'react';
import type { LogEntry } from '../../services/adminService';
import { count } from './DailyUse';

const amount = (n: number) => `${count(n)} credit${n === 1 ? '' : 's'}`;

const say = ({ action, detail, student, admin }: LogEntry, about: boolean) => {
  const whom = about ? '' : ` ${student ?? 'a deleted account'}`;
  switch (action) {
    case 'bonus': return (detail.credits ?? 0) > 0 ? `${admin} gave${whom} ${amount(detail.credits!)} extra` : `${admin} took back ${amount(-(detail.credits ?? 0))}${about ? '' : ` from${whom}`}`;
    case 'daily': return detail.after == null ? `${admin} put${whom || ' them'} back on the default` : `${admin} set${whom || ' them'} to ${amount(detail.after)} a day`;
    case 'paused': return `${admin} paused AI${about ? '' : ` for${whom}`}`;
    case 'resumed': return `${admin} turned AI back on${about ? '' : ` for${whom}`}`;
    case 'admin_added': return `${admin} made${whom || ' them'} an admin`;
    case 'admin_removed': return `${admin} removed${whom || ' them'} as an admin`;
    default: return `${admin} changed the default from ${count(detail.before ?? 0)} to ${amount(detail.after ?? 0)} a day`;
  }
};

/** What admins changed, newest first. `about`: it is all about one student, so leave the name out. */
export const History: React.FC<{ log: LogEntry[]; about?: boolean }> = ({ log, about = false }) => {
  if (!log.length) return <p className="py-3 text-muted">No changes yet</p>;
  return (
    <ul>
      {log.map(entry => (
        <li key={entry.id} className="flex flex-wrap justify-between gap-x-6 border-t border-line py-3 first:border-0">
          <span className="min-w-0 [overflow-wrap:anywhere]">{say(entry, about)}</span>
          <time dateTime={entry.at} className="text-[15px] text-muted">{new Date(entry.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
        </li>
      ))}
    </ul>
  );
};
