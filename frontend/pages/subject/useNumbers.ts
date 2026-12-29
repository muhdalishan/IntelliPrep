import { useEffect, useState } from 'react';
import { listDocuments } from '../../services/documentService';
import { listDecks, listQuizzes } from '../../services/studyService';
import { Flashcard } from '../../types';
import { LocalResult } from './useQuiz';

export interface Numbers {
  cards: { total: number; learned: number; toReview: number };
  /** Stored on the account; notes kept only in this browser are counted separately. */
  documents: number;
  lastQuiz: { score: number; total: number } | null;
}

/** Flashcard and quiz totals, asked for again each time the overview opens. Null until they arrive. */
export const useNumbers = (subjectId: string, onAccount: boolean, showing: boolean, localCards: Flashcard[], localQuizzes: LocalResult[]): Numbers | null => {
  const [remote, setRemote] = useState<Numbers | null>(null);
  useEffect(() => {
    if (!onAccount || !showing) return;
    let live = true;
    Promise.all([listDecks(subjectId), listQuizzes(subjectId), listDocuments(subjectId)]).then(([decks, quizzes, documents]) => {
      if (!live) return;
      const sum = (pick: (deck: typeof decks[number]) => number) => decks.reduce((total, deck) => total + pick(deck), 0);
      const taken = quizzes.find(q => q.last_score !== null);
      setRemote({
        documents: documents.length,
        cards: { total: sum(d => d.card_count), learned: sum(d => d.mastered_count), toReview: sum(d => d.due_count) },
        lastQuiz: taken ? { score: taken.last_score!, total: taken.question_count } : null,
      });
    }).catch(() => { /* the overview does without these */ });
    return () => { live = false; };
  }, [subjectId, onAccount, showing]);
  if (onAccount) return remote;
  const learned = localCards.filter(c => c.mastered).length;
  return { documents: 0, cards: { total: localCards.length, learned, toReview: localCards.length - learned }, lastQuiz: localQuizzes[0] ?? null };
};
