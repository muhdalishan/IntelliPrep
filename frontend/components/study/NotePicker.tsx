import React, { useId } from 'react';
import { Button } from '../UIComponents';

/** Ticks for choosing notes, with one button for all of them. */
export const NotePicker: React.FC<{
  title: string;
  notes: { id: string; name: string }[];
  picked: string[];
  onChange: (picked: string[]) => void;
}> = ({ title, notes, picked, onChange }) => {
  const heading = useId();
  const all = notes.every(n => picked.includes(n.id));
  const toggle = (id: string) => onChange(picked.includes(id) ? picked.filter(p => p !== id) : [...picked, id]);
  return (
    <div>
      <div className="flex min-h-[var(--control-sm)] items-center justify-between gap-4">
        <h3 id={heading}>{title}</h3>
        {notes.length > 1 && <Button variant="ghost" size="sm" className="-mr-3.5" onClick={() => onChange(all ? [] : notes.map(n => n.id))}>{all ? 'Untick all' : 'Tick all'}</Button>}
      </div>
      <ul aria-labelledby={heading} className="max-h-[min(320px,40dvh)] overflow-y-auto">
        {notes.map(n => (
          <li key={n.id} className="border-t border-line first:border-0">
            <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2.5">
              <input type="checkbox" checked={picked.includes(n.id)} onChange={() => toggle(n.id)} className="h-[18px] w-[18px] shrink-0 accent-ink" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{n.name}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
};
