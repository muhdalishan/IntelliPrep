import React from 'react';
import type { LogEntry } from '../../services/adminService';
import { count, money } from './money';

// Changes made before budgets were in dollars are still written down in credits.
const worth = (usd: number | null | undefined, credits: number | null | undefined) =>
  usd != null ? money(usd) : credits != null ? `${count(credits)} credit${credits === 1 ? '' : 's'}` : null;

const say = ({ action, detail, student, admin }: LogEntry, about: boolean) => {
  const whom = about ? '' : ` ${student ?? 'a deleted account'}`;
  const before = worth(detail.before_usd, detail.before), after = worth(detail.after_usd, detail.after);
  switch (action) {
    case 'bonus': {
      const extra = worth(detail.usd && Math.abs(detail.usd), detail.credits && Math.abs(detail.credits)) ?? 'nothing';
      return (detail.usd ?? detail.credits ?? 0) < 0 ? `${admin} took back ${extra}${about ? '' : ` from${whom}`}` : `${admin} gave${whom} ${extra} extra`;
    }
    case 'daily': return after === null ? `${admin} put${whom || ' them'} back on the default` : `${admin} set${whom || ' them'} to ${after} a day`;
    case 'paused': return `${admin} paused AI${about ? '' : ` for${whom}`}`;
    case 'resumed': return `${admin} turned AI back on${about ? '' : ` for${whom}`}`;
    case 'blocked': return `${admin} blocked${whom || ' them'}${detail.reason ? `: “${detail.reason}”` : ''}`;
    case 'unblocked': return `${admin} unblocked${whom || ' them'}`;
    case 'deleted': return `${admin} deleted ${detail.name ?? 'a student'}’s account`;
    case 'admin_added': return `${admin} made${whom || ' them'} an admin`;
    case 'admin_removed': return `${admin} removed${whom || ' them'} as an admin`;
    default: return `${admin} changed the default${before ? ` from ${before}` : ''} to ${after ?? 'the server’s amount'} a day`;
  }
};

/** What admins changed, newest first. `about`: it is all about one student, so leave the name out. */
export const History: React.FC<{ log: LogEntry[]; about?: boolean }> = ({ log, about = false }) => {
  if (!log.length) return <p className="py-3 text-muted">No changes yet</p>;
  return (
    <ul>
      {log.map(entry => (
        <li key={entry.id} className="flex flex-wrap justify-between gap-x-6 py-2">
          <span className="min-w-0 [overflow-wrap:anywhere]">{say(entry, about)}</span>
          <time dateTime={entry.at} className="text-[15px] text-muted">{new Date(entry.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
        </li>
      ))}
    </ul>
  );
};
