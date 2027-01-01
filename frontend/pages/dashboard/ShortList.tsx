import React, { useId, useState } from 'react';
import { Button, Card } from '../../components/UIComponents';

export interface ListItem { key: string; title: string; detail: string; go: () => void; urgent?: boolean }

const MOST = 3;

/** A few things to open, most important first. The rest wait behind "Show all". */
export const ShortList: React.FC<{ title: string; items: ListItem[]; empty?: string; action?: React.ReactNode; className?: string }> = ({ title, items, empty, action, className }) => {
  const [all, setAll] = useState(false);
  const heading = useId();
  return (
    <Card role="region" aria-labelledby={heading} className={className}>
      <div className="mb-1 flex min-h-[var(--control-sm)] items-center justify-between gap-4"><h2 id={heading}>{title}</h2>{action}</div>
      {!items.length && <p className="py-2 text-muted">{empty}</p>}
      <ul>
        {(all ? items : items.slice(0, MOST)).map(item => (
          <li key={item.key}>
            <button type="button" onClick={item.go} className="-mx-3 block min-h-11 w-[calc(100%+24px)] rounded-item px-3 py-2.5 text-left transition-colors duration-150 hover:bg-wash">
              <span className="block [overflow-wrap:anywhere]">{item.title}</span>
              <span className={item.urgent ? 'block text-[15px] text-hereink' : 'block text-[15px] text-muted'}>{item.detail}</span>
            </button>
          </li>
        ))}
      </ul>
      {items.length > MOST && <Button variant="ghost" size="sm" className="-ml-3.5" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${items.length}`}</Button>}
    </Card>
  );
};
