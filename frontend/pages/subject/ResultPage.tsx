import React, { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button, Card } from '../../components/UIComponents';

/** Something the AI made, open on its own: a way back, its title, what to do with it, and nothing else. */
export const ResultPage: React.FC<{ back: string; onBack: () => void; title: string; note?: string; actions?: React.ReactNode; children: React.ReactNode }> = ({ back, onBack, title, note, actions, children }) => {
  const top = useRef<HTMLDivElement>(null);
  // Opened from halfway down a list, it still starts at its beginning.
  useEffect(() => { top.current?.closest('main')?.scrollTo({ top: 0 }); top.current?.focus({ preventScroll: true }); }, [title]);
  return (
    <div ref={top} tabIndex={-1} className="animate-in outline-none">
      <Button variant="ghost" size="sm" icon={ArrowLeft} className="-ml-3 mb-3" onClick={onBack}>{back}</Button>
      <Card className="lg:px-10 lg:py-9">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="text-[28px] tracking-[-.02em] [overflow-wrap:anywhere] lg:text-[34px] lg:leading-[1.15]">{title}</h2>
            {note && <p className="mt-1 text-muted">{note}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
        {children}
      </Card>
    </div>
  );
};
