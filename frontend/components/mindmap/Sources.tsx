import React, { useEffect, useRef, useState } from 'react';
import { SubjectMastery } from '../../services/masteryService';
import { Button } from '../UIComponents';

/** The notes the map was made from. */
export const Sources: React.FC<{ sources: SubjectMastery['sources'] }> = ({ sources }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const count = sources.filter(s => s.in_map).length;
  return (
    <div ref={box} className="relative max-sm:flex-1">
      <Button variant="secondary" className="w-full bg-panel" aria-expanded={open} onClick={() => setOpen(!open)}>{count} source{count === 1 ? '' : 's'}</Button>
      {open && (
        <div className="animate-in absolute left-0 z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-card bg-panel p-5 shadow-[0_8px_24px_rgba(0,0,0,.3)] sm:left-auto sm:right-0">
          <h3>Made from</h3>
          <ul className="mt-1 max-h-60 overflow-y-auto">
            {sources.map(s => (
              <li key={s.id} className="border-t border-line py-2.5 text-[16px] first:border-0">
                <span className="block truncate" title={s.filename}>{s.filename}</span>
                {!s.in_map && <span className="text-[15px] text-muted">Not in the map yet</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
