import React, { useEffect, useRef } from 'react';
import { cn } from '../UIComponents';
import type { DueCard, Rating } from '../../services/studyService';

const RATINGS: { rating: Rating; label: string; hint: string }[] = [
  { rating: 'again', label: 'Again', hint: 'Forgot it' },
  { rating: 'hard', label: 'Hard', hint: 'Barely' },
  { rating: 'good', label: 'Good', hint: 'Got it' },
  { rating: 'easy', label: 'Easy', hint: 'Instantly' },
];

const FACE = 'backface-hidden absolute inset-0 flex flex-col rounded-panel px-6 py-6 text-center lg:px-14 lg:py-8';
const long = (text: string) => text.length > 160;

const Face: React.FC<{ text: string; hint: string; shown: boolean; className?: string; hintClass: string }> = ({ text, hint, shown, className, hintClass }) => (
  <div className={cn(FACE, className)} aria-hidden={!shown}>
    <div className="flex min-h-0 flex-1 overflow-y-auto">
      <p className={cn('m-auto max-w-[24em] whitespace-pre-line font-medium [overflow-wrap:anywhere] [text-wrap:pretty]', long(text) ? 'text-[20px] leading-snug lg:text-[23px]' : 'text-[26px] leading-[1.2] tracking-[-.01em] lg:text-[36px]')}>{text}</p>
    </div>
    <p className={cn('pt-4', hintClass)}>{hint}</p>
  </div>
);

/** One flashcard: turns over when pressed. Give it the card's id as its key, so the next card never shows its answer while turning back. */
export const ReviewCard: React.FC<{ card: DueCard; flipped: boolean; onFlip: () => void; focus?: boolean }> = ({ card, flipped, onFlip, focus }) => {
  const box = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a new card takes the last one's place
  useEffect(() => { if (focus) box.current?.focus({ preventScroll: true }); }, []);
  return (
    <div
      ref={box}
      role="button"
      tabIndex={0}
      aria-label={flipped ? `Answer: ${card.back}` : `Question: ${card.front}. Show the answer`}
      onClick={onFlip}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFlip(); } }}
      className="animate-in perspective-1000 h-[clamp(200px,calc(100dvh-30rem),380px)] cursor-pointer rounded-panel"
    >
      <div className={cn('transform-style-3d relative h-full w-full transition-transform duration-500 ease-settle', flipped && 'rotate-y-180')}>
        <Face text={card.front} hint={`${card.repetitions === 0 ? 'New card' : `Seen ${card.repetitions} time${card.repetitions === 1 ? '' : 's'}`}, tap to turn`} shown={!flipped} className="bg-panel" hintClass="text-muted" />
        <Face text={card.back} hint="How well did you know it?" shown={flipped} className="rotate-y-180 bg-tube text-white" hintClass="text-soft" />
      </div>
    </div>
  );
};

/** How well the student knew the card; this decides when it comes back. */
export const RatingTube: React.FC<{ onRate: (rating: Rating) => void; disabled: boolean }> = ({ onRate, disabled }) => (
  <div role="group" aria-label="Rate this card" className="animate-in grid grid-cols-4 gap-1.5 rounded-full bg-tube p-2">
    {RATINGS.map(({ rating, label, hint }) => (
      <button key={rating} type="button" disabled={disabled} onClick={() => onRate(rating)}
        className="grid h-16 place-content-center rounded-full text-center leading-tight text-white shadow-[inset_0_0_0_3px_rgb(var(--hollow))] transition-[background-color,color,box-shadow] duration-150 hover:bg-done hover:text-on hover:shadow-none focus-visible:outline-white disabled:opacity-50">
        <span className="font-medium">{label}</span>
        <span className="text-[14px] opacity-80">{hint}</span>
      </button>
    ))}
  </div>
);
