import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { cn, IconButton } from '../UIComponents';

const FACE = 'backface-hidden absolute inset-0 flex overflow-y-auto rounded-panel p-6 text-center';

/** Flip through a deck. Space or Enter turns the card, arrows move between cards. */
export const SharedDeck: React.FC<{ cards: { front: string; back: string }[] }> = ({ cards }) => {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const face = useRef<HTMLButtonElement>(null);
  const go = (step: number) => { setFlipped(false); setIndex(i => Math.min(cards.length - 1, Math.max(0, i + step))); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
      const other = (e.target as HTMLElement).closest?.('button');
      if ((e.key === ' ' || e.key === 'Enter') && (!other || other === face.current)) { e.preventDefault(); setFlipped(f => !f); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards.length]);
  if (!cards.length) return <p className="py-6 text-muted">This deck has no cards</p>;
  const card = cards[index];
  return (
    <div className="pb-4 pt-2">
      {/* The key stops the next card showing its answer while this one turns back. */}
      <button key={index} ref={face} type="button" onClick={() => setFlipped(!flipped)} aria-label={flipped ? `Answer: ${card.back}` : `Question: ${card.front}. Show the answer`} className="perspective-1000 block h-72 w-full rounded-panel sm:h-80">
        <span className={cn('transform-style-3d relative block h-full w-full transition-transform duration-500 ease-settle', flipped && 'rotate-y-180')}>
          <span className={cn(FACE, 'bg-wash')}><span className="m-auto text-[20px] font-medium leading-[1.3] [overflow-wrap:anywhere]">{card.front}</span></span>
          <span className={cn(FACE, 'rotate-y-180 bg-panel shadow-[inset_0_0_0_1.5px_rgb(var(--hollow)/.45)]')}><span className="m-auto text-[18px] leading-[1.45] [overflow-wrap:anywhere]">{card.back}</span></span>
        </span>
      </button>
      <div className="mt-4 flex items-center justify-between">
        <IconButton icon={ArrowLeft} label="Previous card" disabled={index === 0} onClick={() => go(-1)} />
        <span className="tabular-nums text-muted">Card {index + 1} of {cards.length}</span>
        <IconButton icon={ArrowRight} label="Next card" disabled={index === cards.length - 1} onClick={() => go(1)} />
      </div>
    </div>
  );
};
