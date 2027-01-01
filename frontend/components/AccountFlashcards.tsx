import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlashcardSkeleton } from './Skeleton';
import { Layers, Plus } from 'lucide-react';
import { Button, Card, EmptyState, ProgressBar } from './UIComponents';
import { confirmAction, notify } from './Feedback';
import { Deck, deckCards, deleteDeck, DueCard, dueCards, listDecks, Rating, reviewCard, savedAt } from '../services/studyService';
import { ResourceViewer } from './GroupResources';
import { RatingTube, ReviewCard } from './study/ReviewCard';
import { useQuietOwl } from '../hooks/useQuietOwl';
import { LoadState, SavedPanel, SavedRow } from './study/SavedPanel';
import { StepTube } from './study/StepTube';

const MOST_CIRCLES = 14;

const days = (n: number) => (n === 1 ? 'tomorrow' : `in ${n} days`);

/**
 * Flashcards for subjects saved to the account: saved decks, today's due cards
 * and Again / Hard / Good / Easy ratings that schedule each card with SM-2 on the server.
 */
export const AccountFlashcards: React.FC<{
  subjectId: string;
  refreshKey: number;
  /** Opens the pop-up that makes a deck. */
  onNew: () => void;
  /** A deck is being written. */
  writing: boolean;
  /** Shown while there is no deck yet, and while one is being written. */
  start: React.ReactNode;
  onFlagWeak: (card: { front: string; back: string }) => void;
  onReviewed: () => void;
  initialDeckId?: string | null;
  onDeckOpened?: () => void;
}> = ({ subjectId, refreshKey, onNew, writing, start, onFlagWeak, onReviewed, initialDeckId = null, onDeckOpened }) => {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [deckId, setDeckId] = useState<string | undefined>();
  // Flip through a whole deck, due or not.
  const [studying, setStudying] = useState<{ title: string; cards: { front: string; back: string }[] } | null>(null);
  const study = async (deck: Deck) => {
    try { setStudying({ title: deck.title, cards: await deckCards(deck.id) }); }
    catch { notify("Couldn't open that deck.", 'error'); }
  };
  const [queue, setQueue] = useState<DueCard[]>([]);
  const reviewing = useRef(false);
  reviewing.current = queue.length > 0;
  const [dueTotal, setDueTotal] = useState(0);
  const [streak, setStreak] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [rating, setRating] = useState(false);
  const [state, setState] = useState<LoadState>('loading');
  const [problem, setProblem] = useState('');
  const [reviewed, setReviewed] = useState(0);
  const [lastNext, setLastNext] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [deckList, due] = await Promise.all([listDecks(subjectId), dueCards(subjectId, deckId)]);
      setDecks(deckList);
      setQueue(due.cards);
      setDueTotal(due.due_total);
      setStreak(due.streak_days);
      setFlipped(false);
      setState('ready');
    } catch (error) {
      setState('failed');
      const reason = error instanceof Error ? error.message : '';
      setProblem(reason);
      // With no card on screen, the page itself says what went wrong.
      if (reviewing.current) notify(`Couldn't load your flashcards. ${reason}`, 'error');
    }
  }, [subjectId, deckId]);

  useEffect(() => { load(); }, [load, refreshKey]);
  useEffect(() => { setReviewed(0); setLastNext(null); }, [subjectId, deckId]);

  const openedDeckRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialDeckId) { openedDeckRef.current = null; return; }
    if (state !== 'ready' || openedDeckRef.current === initialDeckId) return;
    const target = decks.find(d => d.id === initialDeckId);
    if (!target) return;
    openedDeckRef.current = initialDeckId;
    if (target.due_count > 0) setDeckId(target.id);
    else void study(target);
    onDeckOpened?.();
  }, [initialDeckId, state, decks, onDeckOpened]);

  const card = queue[0];
  useQuietOwl(Boolean(card) && !writing);
  const deckName = deckId ? decks.find(d => d.id === deckId)?.title : undefined;

  const rate = async (value: Rating) => {
    if (!card || rating) return;
    setRating(true);
    try {
      const result = await reviewCard(card.id, value);
      onReviewed();
      setStreak(result.streak_days);
      setLastNext(value === 'again' ? 'That one comes back tomorrow' : `You'll see that one again ${days(result.interval_days)}`);
      setReviewed(n => n + 1);
      setQueue(rest => rest.slice(1));
      setDueTotal(n => Math.max(0, n - 1));
      setDecks(list => list.map(d => (d.id === card.deck_id ? { ...d, due_count: Math.max(0, d.due_count - 1) } : d)));
      setFlipped(false);
      if (queue.length === 1) load(); // fetch the next batch, and fresh deck counts
    } catch (error) {
      notify(`Couldn't save the rating. ${error instanceof Error ? error.message : ''}`, 'error');
    } finally {
      setRating(false);
    }
  };

  const remove = async (deck: Deck) => {
    const ok = await confirmAction({
      title: `Delete "${deck.title}"?`,
      message: `Its ${deck.card_count} cards and their review history will be deleted.`,
      confirmLabel: 'Delete deck',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteDeck(deck.id);
      if (deckId === deck.id) setDeckId(undefined);
      else load();
      notify('Deck deleted', 'success');
    } catch (error) {
      notify(`Couldn't delete the deck. ${error instanceof Error ? error.message : ''}`, 'error');
    }
  };

  const session = reviewed + dueTotal;
  const hasDecks = decks.length > 0;

  const emptyBody = state === 'failed' ? (
    <EmptyState pose="oops" title="Couldn't load your flashcards" note={problem} action={<Button onClick={load}>Try again</Button>} />
  ) : <EmptyState pose="celebrating" title="All caught up for today" note="You can still study a deck below" />;

  const review = (deck: Deck) => setDeckId(deck.id);

  return (
    <div className={hasDecks ? 'grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]' : 'grid'}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        {hasDecks && !writing && (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <div className="min-w-0">
              <h2 className="[overflow-wrap:anywhere]">{deckName ?? 'Due today'}</h2>
              <p className="text-[15px] text-muted">{dueTotal > 0 && `${dueTotal} ${dueTotal === 1 ? 'card' : 'cards'} to review, `}{streak}-day streak</p>
            </div>
            <div className="flex gap-1">
              {deckId && <Button variant="ghost" onClick={() => setDeckId(undefined)}>Show all decks</Button>}
              <Button icon={Plus} onClick={onNew}>Make flashcards</Button>
            </div>
          </div>
        )}
        {writing || (state === 'ready' && !hasDecks) ? start : (
          <section aria-label="Review">
            {card ? (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                {session <= MOST_CIRCLES ? (
                  <StepTube
                    label="Cards due"
                    steps={Array.from({ length: session }, (_, i) => ({ state: i < reviewed ? 'done' : i === reviewed ? 'now' : 'ahead', label: `Card ${i + 1}` }))}
                  />
                ) : <ProgressBar value={(reviewed / session) * 100} label="Cards reviewed" />}
                <ReviewCard key={card.id} card={card} flipped={flipped} onFlip={() => setFlipped(f => !f)} focus={reviewed > 0} />
                <div className="min-h-14">
                  {flipped ? <RatingTube onRate={rate} disabled={rating} /> : (
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button onClick={() => setFlipped(true)}>Show answer</Button>
                      <Button variant="ghost" onClick={() => onFlagWeak(card)}>Flag as weak</Button>
                    </div>
                  )}
                </div>
                {lastNext && <p className="text-center text-[15px] text-muted" role="status">{lastNext}</p>}
              </div>
            ) : state === 'loading' ? <FlashcardSkeleton /> : <Card>{emptyBody}</Card>}
          </section>
        )}
        {state === 'failed' && !hasDecks && !writing && start}
      </div>

      {hasDecks && <SavedPanel title="Your decks" state={state}>
        {decks.map(deck => (
          <SavedRow key={deck.id} title={deck.title} onDelete={() => remove(deck)} note={`${deck.card_count} cards, ${deck.mastered_count} learned`}
            action={deck.due_count ? `Review ${deck.due_count}` : 'Study'} onOpen={() => { if (deck.due_count) review(deck); else void study(deck); }}
            more={deck.due_count ? [{ label: 'Study the whole deck', icon: Layers, onSelect: () => { void study(deck); } }] : []} />
        ))}
      </SavedPanel>}
      {studying && <ResourceViewer resource={{ kind: 'deck', title: studying.title, subject: '', cards: studying.cards }} from="your decks" onClose={() => setStudying(null)} />}
    </div>
  );
};
