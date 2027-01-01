import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Layers } from 'lucide-react';
import { AccountFlashcards } from '../../components/AccountFlashcards';
import { MakeCard } from '../../components/study/MakeCard';
import { Button, Card, cn, IconButton, Working } from '../../components/UIComponents';
import { logStudyDay } from '../../services/studyStore';
import { Earlier } from './Earlier';
import { StepTube } from '../../components/study/StepTube';
import { Cards } from './useCards';
import { Material } from './useMaterial';
import { useNotesMaker } from './useNotesMaker';

const FACE = 'backface-hidden absolute inset-0 flex overflow-y-auto rounded-panel p-6 sm:p-10';
const MOST_STEPS = 12;

/** The open deck, one card at a time. */
const DeckView: React.FC<{ deck: Cards; onFlagWeak: (card: { front: string; back: string }) => void }> = ({ deck, onFlagWeak }) => {
  const { cards, index } = deck;
  const [flipped, setFlipped] = useState(false);
  const card = cards[index] ?? cards[0];
  const go = (i: number) => { setFlipped(false); deck.setIndex(i); };
  return (
    <section aria-label="Flashcards" className="grid min-w-0 gap-4">
      <div className="flex items-center gap-2">
        <IconButton icon={ArrowLeft} label="Previous card" disabled={index === 0} onClick={() => go(index - 1)} />
        {cards.length <= MOST_STEPS
          ? <StepTube label="Cards" onPick={go} className="mx-auto min-w-0 flex-1"
            steps={cards.map((c, i) => ({ state: i === index ? 'now' : c.mastered ? 'done' : 'ahead', label: `Card ${i + 1}${c.mastered ? ', mastered' : ''}`, content: i + 1 }))} />
          : <p className="flex-1 text-center tabular-nums text-muted">Card {index + 1} of {cards.length}, {cards.filter(c => c.mastered).length} mastered</p>}
        <IconButton icon={ArrowRight} label="Next card" disabled={index >= cards.length - 1} onClick={() => go(index + 1)} />
      </div>
      {/* The key stops the next card showing its answer while this one turns back. */}
      <button key={card.id} type="button" className="perspective-1000 block h-[260px] w-full rounded-panel text-center lg:h-[320px]" onClick={() => setFlipped(!flipped)} aria-label={flipped ? `Answer: ${card.back}` : `Question: ${card.front}`}>
        <span className={cn('transform-style-3d relative block h-full w-full transition-transform duration-500 ease-settle', flipped && 'rotate-y-180')}>
          <span className={cn(FACE, 'bg-panel')}><span className="m-auto max-w-[24em] text-[22px] font-medium leading-[1.3] [overflow-wrap:anywhere] lg:text-[26px]">{card.front}</span></span>
          <span className={cn(FACE, 'rotate-y-180 bg-panel')}><span className="m-auto max-w-[24em] text-[18px] leading-[1.5] [overflow-wrap:anywhere]">{card.back}</span></span>
        </span>
      </button>
      <div className="flex justify-center gap-2">
        <Button variant={card.mastered ? 'secondary' : 'primary'} aria-pressed={card.mastered} onClick={deck.toggleMastered}>{card.mastered ? 'Mastered' : 'Mark mastered'}</Button>
        <Button variant="ghost" onClick={() => onFlagWeak(card)}>Flag as weak</Button>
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
  /** A topic the student came here to make cards about. */
  topic: string | null;
}> = ({ subjectId, onAccount, material, cards, onFlagWeak, initialDeckId = null, onDeckOpened, topic }) => {
  const maker = useNotesMaker(material, {
    title: 'Make flashcards', note: 'Everything you tick becomes one deck',
    action: ({ notes }) => (notes.length > 1 ? `Make a deck from ${notes.length} notes` : 'Make deck'),
    onMake: cards.make,
  });
  const openFor = useRef(maker.open);
  openFor.current = maker.open;
  useEffect(() => { if (topic) openFor.current(topic); }, [topic]);
  const start = cards.busy
    ? <Card><Working title={maker.count > 1 ? `Writing a deck from ${maker.count} notes` : 'Writing your flashcards'} note="This can take up to a minute" /></Card>
    : <MakeCard icon={Layers} title="Flashcards" note="Turn the notes of a chapter into one deck" action="Make flashcards" onMake={() => maker.open()} />;
  if (onAccount) return <>
    <AccountFlashcards subjectId={subjectId} refreshKey={cards.version} onFlagWeak={onFlagWeak} onReviewed={logStudyDay} initialDeckId={initialDeckId} onDeckOpened={onDeckOpened} onNew={() => maker.open()} writing={cards.busy} start={start} />
    {maker.dialog}
  </>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {cards.cards.length > 0 && !cards.busy && <DeckView key={cards.cards[0].id} deck={cards} onFlagWeak={onFlagWeak} />}
      {start}
      {cards.earlier.length > 0 && <Earlier title="Your decks" items={cards.earlier.map(d => ({
        id: d.id, title: d.title ?? (d.doc.join(', ') || 'Deck'), note: `${d.cardCount} cards, ${d.date}`, action: 'Study', onOpen: d.cards?.length ? () => cards.open(d.cards!) : undefined,
      }))} />}
      {maker.dialog}
    </div>
  );
};
