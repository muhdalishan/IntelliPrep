import React, { useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { AccountFlashcards } from '../../components/AccountFlashcards';
import { Button, cn, IconButton } from '../../components/UIComponents';
import { logStudyDay } from '../../services/studyStore';
import { Composer } from './Composer';
import { Earlier, WithEarlier } from './Earlier';
import { StepTube } from '../../components/study/StepTube';
import { Cards } from './useCards';
import { Material } from './useMaterial';

const FACE = 'backface-hidden absolute inset-0 flex overflow-y-auto rounded-panel p-6 sm:p-10';
const MOST_STEPS = 12;

/** The open deck, one card at a time. */
const DeckView: React.FC<{ deck: Cards; onFlagWeak: (card: { front: string; back: string }) => void }> = ({ deck, onFlagWeak }) => {
  const { cards, index } = deck;
  const [flipped, setFlipped] = useState(false);
  const card = cards[index] ?? cards[0];
  const go = (i: number) => { setFlipped(false); deck.setIndex(i); };
  return (
    <section aria-label="Flashcards" className="grid min-w-0 gap-5">
      <div className="flex items-center gap-2">
        <IconButton variant="secondary" className="bg-panel" icon={ArrowLeft} label="Previous card" disabled={index === 0} onClick={() => go(index - 1)} />
        {cards.length <= MOST_STEPS
          ? <StepTube label="Cards" onPick={go} className="min-w-0 flex-1"
            steps={cards.map((c, i) => ({ state: i === index ? 'now' : c.mastered ? 'done' : 'ahead', label: `Card ${i + 1}${c.mastered ? ', mastered' : ''}`, content: i + 1 }))} />
          : <p className="flex-1 text-center tabular-nums text-muted">Card {index + 1} of {cards.length}, {cards.filter(c => c.mastered).length} mastered</p>}
        <IconButton variant="secondary" className="bg-panel" icon={ArrowRight} label="Next card" disabled={index >= cards.length - 1} onClick={() => go(index + 1)} />
      </div>
      {/* The key stops the next card showing its answer while this one turns back. */}
      <button key={card.id} type="button" className="perspective-1000 block h-[300px] w-full rounded-panel text-center lg:h-[380px]" onClick={() => setFlipped(!flipped)} aria-label={flipped ? `Answer: ${card.back}` : `Question: ${card.front}`}>
        <span className={cn('transform-style-3d relative block h-full w-full transition-transform duration-500 ease-settle', flipped && 'rotate-y-180')}>
          <span className={cn(FACE, 'bg-panel')}><span className="m-auto max-w-[24em] text-[26px] font-medium leading-[1.2] tracking-[-.01em] [overflow-wrap:anywhere] lg:text-[36px]">{card.front}</span></span>
          <span className={cn(FACE, 'rotate-y-180 bg-tube text-white')}><span className="m-auto max-w-[24em] text-[20px] font-medium leading-[1.4] [overflow-wrap:anywhere] lg:text-[25px]">{card.back}</span></span>
        </span>
      </button>
      <div className="flex justify-center gap-2">
        <Button size="lg" className={cn('max-sm:flex-1', card.mastered && 'bg-panel')} variant={card.mastered ? 'secondary' : 'primary'} aria-pressed={card.mastered} onClick={deck.toggleMastered}>{card.mastered ? 'Mastered' : 'Mark mastered'}</Button>
        <Button size="lg" variant="secondary" className="bg-panel max-sm:flex-1" onClick={() => onFlagWeak(card)}>Flag as weak</Button>
      </div>
    </section>
  );
};

export const Flashcards: React.FC<{
  subjectId: string;
  onAccount: boolean;
  material: Material;
  cards: Cards;
  onFlagWeak: (card: { front: string; back: string }) => void;
  initialDeckId?: string | null;
  onDeckOpened?: () => void;
  stacked?: boolean;
  embedded?: boolean;
}> = ({ subjectId, onAccount, material, cards, onFlagWeak, initialDeckId = null, onDeckOpened, stacked = false, embedded = false }) => {
  const title = cards.cards.length ? 'Make another deck' : 'Make flashcards';
  const composer = <Composer embedded={embedded} material={material} title={title} action="Make deck" onMake={cards.make} busy={cards.busy} working={embedded ? undefined : 'Writing your flashcards'} />;
  if (onAccount) return (
    <AccountFlashcards subjectId={subjectId} refreshKey={cards.version} onFlagWeak={onFlagWeak} onReviewed={logStudyDay} initialDeckId={initialDeckId} onDeckOpened={onDeckOpened} stacked={stacked} embedded={embedded} input={composer} />
  );
  if (embedded) return (
    <div className="grid gap-5">
      {cards.cards.length > 0 && !cards.busy && <DeckView key={cards.cards[0].id} deck={cards} onFlagWeak={onFlagWeak} />}
      {composer}
    </div>
  );
  return (
    <WithEarlier stacked={stacked} earlier={cards.earlier.length > 0 && <Earlier title="Earlier decks" items={cards.earlier.map(d => ({
      id: d.id, title: d.title ?? (d.doc.join(', ') || 'Deck'), note: `${d.cardCount} cards, ${d.date}`, action: 'Study', onOpen: d.cards?.length ? () => cards.open(d.cards!) : undefined,
    }))} />}>
      {cards.cards.length > 0 && !cards.busy && <DeckView key={cards.cards[0].id} deck={cards} onFlagWeak={onFlagWeak} />}
      <Composer material={material} title={title} action="Make deck" onMake={cards.make} busy={cards.busy} working="Writing your flashcards" />
    </WithEarlier>
  );
};
