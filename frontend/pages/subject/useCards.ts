import { useState } from 'react';
import { notify } from '../../components/Feedback';
import { usePersistentState } from '../../hooks/usePersistentState';
import { generateFlashcards } from '../../services/aiService';
import { logStudyDay } from '../../services/studyStore';
import { saveDeck, savedAt } from '../../services/studyService';
import { Flashcard } from '../../types';
import { Material } from './useMaterial';

export interface LocalDeck { id: string; doc: string[]; cardCount: number; date: string; cards?: Flashcard[]; title?: string }

/** Account subjects keep decks on the server (AccountFlashcards); others keep one open deck here. */
export const useCards = (subjectId: string, onAccount: boolean, material: Material) => {
  const [cards, setCards] = usePersistentState<Flashcard[]>(`ip_cards_${subjectId}`, () => []);
  const [earlier, setEarlier] = usePersistentState<LocalDeck[]>(`ip_decks_${subjectId}`, () => []);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const open = (deck: Flashcard[]) => { setCards(deck); setIndex(0); };

  const make = async () => {
    if (!material.ready || busy) return;
    const { text, focus, subjectId: account } = material.source;
    const title = material.titleFor('deck');
    setBusy(true);
    const made = await generateFlashcards(text, focus, account);
    if (made.length && onAccount) {
      try {
        await saveDeck(subjectId, title, made.map(({ front, back }) => ({ front, back })), (await material.documentIds()) ?? []);
        logStudyDay();
        setVersion(v => v + 1);
        notify(`Deck of ${made.length} cards saved, due today`, 'success');
      } catch (error) {
        notify(`Couldn't save the deck. ${error instanceof Error ? error.message : ''}`, 'error');
      }
    } else if (made.length) {
      open(made);
      logStudyDay();
      setEarlier(all => [{ id: crypto.randomUUID(), doc: material.picked, cardCount: made.length, cards: made, title, date: savedAt(new Date().toISOString()) }, ...all]);
    }
    setBusy(false);
  };

  const toggleMastered = () => {
    logStudyDay();
    setCards(all => all.map((c, i) => (i === index ? { ...c, mastered: !c.mastered } : c)));
  };

  const removeLocal = (id: string) => setEarlier(all => all.filter(d => d.id !== id));

  return { cards, index, setIndex, earlier, open, busy, version, make, toggleMastered, removeLocal };
};

export type Cards = ReturnType<typeof useCards>;
