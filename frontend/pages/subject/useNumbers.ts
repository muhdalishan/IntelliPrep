import { useEffect, useState } from 'react';
import { lastDocuments, listDocuments, StoredDocument } from '../../services/documentService';
import { Deck, lastDecks, lastQuizzes, listDecks, listQuizzes, QuizSummary } from '../../services/studyService';
import { Flashcard } from '../../types';
import { LocalResult } from './useQuiz';

export interface Numbers {
  cards: { total: number; learned: number; toReview: number };
  /** Stored on the account; notes kept only in this browser are counted separately. */
  documents: number;
  lastQuiz: { score: number; total: number } | null;
}

const count = (decks: Deck[], quizzes: QuizSummary[], documents: StoredDocument[]): Numbers => {
  const sum = (pick: (deck: Deck) => number) => decks.reduce((total, deck) => total + pick(deck), 0);
  const taken = quizzes.find(q => q.last_score !== null);
  return {
    documents: documents.length,
    cards: { total: sum(d => d.card_count), learned: sum(d => d.mastered_count), toReview: sum(d => d.due_count) },
    lastQuiz: taken ? { score: taken.last_score!, total: taken.question_count } : null,
  };
};
const recall = (subjectId: string) => {
  const [decks, quizzes, documents] = [lastDecks(subjectId), lastQuizzes(subjectId), lastDocuments(subjectId)];
  return decks && quizzes && documents ? count(decks, quizzes, documents) : null;
};

/** Flashcard and quiz totals, asked for again each time the overview opens. Null until they arrive. */
export const useNumbers = (subjectId: string, onAccount: boolean, showing: boolean, localCards: Flashcard[], localQuizzes: LocalResult[]): Numbers | null => {
  const [remote, setRemote] = useState<Numbers | null>(() => (onAccount ? recall(subjectId) : null));
  useEffect(() => {
    if (!onAccount || !showing) return;
    let live = true;
    Promise.all([listDecks(subjectId), listQuizzes(subjectId), listDocuments(subjectId)]).then(([decks, quizzes, documents]) => {
      if (live) setRemote(count(decks, quizzes, documents));
    }).catch(() => { /* the overview does without these */ });
    return () => { live = false; };
  }, [subjectId, onAccount, showing]);
  if (onAccount) return remote;
  const learned = localCards.filter(c => c.mastered).length;
  return { documents: 0, cards: { total: localCards.length, learned, toReview: localCards.length - learned }, lastQuiz: localQuizzes[0] ?? null };
};
