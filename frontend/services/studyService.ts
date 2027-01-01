import { apiFetch } from "./apiClient";
import { rememberedBy } from "./remembered";

// Study data saved to the account (subjects saved to the account only): flashcard decks with
// SM-2 review, quizzes scored on the server, weak topics, saved summaries and past papers.

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});
const q = (params: Record<string, string | undefined>) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][]).toString();

// Flashcards ---------------------------------------------

export interface Deck {
  id: string;
  subject_id: string;
  title: string;
  card_count: number;
  due_count: number;
  mastered_count: number;
  source_document_ids?: string[];
  created_at: string;
}

export interface DueCard {
  id: string;
  deck_id: string | null;
  front: string;
  back: string;
  repetitions: number;
  interval_days: number;
}

export interface DueQueue {
  today: string;
  due_total: number;
  cards: DueCard[];
  streak_days: number;
  reviewed_today: boolean;
}

export type Rating = "again" | "hard" | "good" | "easy";

export const saveDeck = (subjectId: string, title: string, cards: { front: string; back: string }[], sourceDocumentIds: string[] = []) =>
  apiFetch<Deck>("/flashcards/decks", json("POST", {
    subject_id: subjectId, title: title.slice(0, 120), cards, source_document_ids: sourceDocumentIds,
  }));

const decks = rememberedBy((subjectId: string) => apiFetch<Deck[]>(`/flashcards/decks?${q({ subject_id: subjectId })}`), { key: 'decks' });
export const listDecks = decks.ask;
export const lastDecks = decks.last;

/** Every card in a deck, due or not, to flip through. */
export const deckCards = (deckId: string) => apiFetch<{ id: string; front: string; back: string; mastered: boolean }[]>(`/flashcards/decks/${deckId}/cards`);

export const deleteDeck = (deckId: string) => apiFetch<void>(`/flashcards/decks/${deckId}`, json("DELETE"));

export const dueCards = (subjectId: string, deckId?: string) =>
  apiFetch<DueQueue>(`/flashcards/due?${q({ subject_id: subjectId, deck_id: deckId, limit: "50" })}`);

export const reviewCard = (cardId: string, rating: Rating) =>
  apiFetch<{ next_review: string; interval_days: number; streak_days: number }>(`/flashcards/${cardId}/review`, json("POST", { rating }));

// Quizzes and weak topics --------------------------------------------

export interface SavedQuestion {
  id: string;
  position: number;
  question: string;
  options: string[];
  topic: string;
}

export interface SavedQuiz {
  id: string;
  subject_id: string;
  title: string;
  created_at: string;
  questions: SavedQuestion[];
  source_document_ids?: string[];
  /** The weak points this quiz targets (when it was just made). */
  focused_on?: string[];
}

export interface QuizSummary {
  id: string;
  title: string;
  question_count: number;
  created_at: string;
  attempts: number;
  best_score: number | null;
  last_score: number | null;
  source_document_ids?: string[];
}

/** Mock exams are saved as quizzes; the title tells them apart, so they stay out of the practice quizzes. */
export const isMockExam = (quiz: { title: string }) => /^mock exam\b/i.test(quiz.title);

export interface QuestionResult {
  question_id: string;
  chosen_index: number | null;
  correct_index: number;
  is_correct: boolean;
  explanation: string;
  topic: string;
}

export interface AttemptResult {
  score: number;
  total: number;
  results: QuestionResult[];
  new_weak_topics: string[];
  /** Weak points answered right three times in a row. */
  fixed_topics?: string[];
}

export const createQuiz = (subjectId: string, text: string, focus: string | undefined, title: string, sourceDocumentIds: string[] = []) =>
  apiFetch<SavedQuiz>("/quiz/quizzes", json("POST", {
    subject_id: subjectId, text: text.slice(0, 60_000), focus: focus?.trim() ? focus.trim().slice(0, 500) : undefined, count: 5, title: title.slice(0, 120), source_document_ids: sourceDocumentIds,
  }));

const quizzes = rememberedBy((subjectId: string) => apiFetch<QuizSummary[]>(`/quiz/quizzes?${q({ subject_id: subjectId })}`), { key: 'quizzes' });
export const listQuizzes = quizzes.ask;
export const lastQuizzes = quizzes.last;

export const getQuiz = (quizId: string) => apiFetch<SavedQuiz>(`/quiz/quizzes/${quizId}`);

export const deleteQuiz = (quizId: string) => apiFetch<void>(`/quiz/quizzes/${quizId}`, json("DELETE"));

export const submitAttempt = (quizId: string, answers: { question_id: string; chosen_index: number | null }[], timeTakenS?: number) =>
  apiFetch<AttemptResult>(`/quiz/quizzes/${quizId}/attempts`, json("POST", { answers, time_taken_s: timeTakenS }));

export type WeakOrigin = "quiz" | "flashcard" | "exam" | "manual";

export interface WeakTopic {
  id: string;
  subject_id: string;
  topic: string;
  origin: WeakOrigin;
  note: string | null;
  misses: number;
  last_missed_at: string;
}

const weakTopics = rememberedBy((subjectId: string) => apiFetch<WeakTopic[]>(`/quiz/weak-topics?${q({ subject_id: subjectId })}`), { key: 'weakTopics' });
export const listWeakTopics = weakTopics.ask;
export const lastWeakTopics = weakTopics.last;

export const addWeakTopic = (subjectId: string, topic: string, origin: WeakOrigin, note?: string) =>
  apiFetch<WeakTopic>("/quiz/weak-topics", json("POST", {
    subject_id: subjectId, topic: topic.slice(0, 200), origin, note: note ? note.slice(0, 500) : null,
  }));

export const clearWeakTopic = (topicId: string) => apiFetch<void>(`/quiz/weak-topics/${topicId}`, json("DELETE"));

// Saved summaries ----------------------------------------------------

export interface SavedSummary {
  id: string;
  subject_id: string;
  title: string;
  content: string;
  source_document_ids: string[];
  cites_pages: boolean;
  created_at: string;
}

const summaries = rememberedBy((subjectId: string) => apiFetch<SavedSummary[]>(`/summary/saved?${q({ subject_id: subjectId })}`), { key: 'summaries' });
export const listSummaries = summaries.ask;
export const lastSummaries = summaries.last;

export const saveSummary = (subjectId: string, title: string, content: string) =>
  apiFetch<SavedSummary>("/summary/saved", json("POST", { subject_id: subjectId, title: title.slice(0, 160), content }));

/** Summarises documents stored in the library; the summary cites pages and is saved. */
export const summariseDocuments = (subjectId: string, documentIds: string[], focus?: string, title?: string) =>
  apiFetch<SavedSummary>("/summary/documents", json("POST", {
    subject_id: subjectId, document_ids: documentIds, focus: focus ? focus.slice(0, 500) : null, title: title || null,
  }));

export const deleteSummary = (summaryId: string) => apiFetch<void>(`/summary/saved/${summaryId}`, json("DELETE"));

// Past papers and predictions -------------------------------------

export type ExamKind = "mid" | "final" | "quiz" | "other";

export interface PastPaper {
  id: string;
  exam: ExamKind;
  year: number;
  filename: string;
  status: "processing" | "completed" | "failed";
  failure_reason: string | null;
  question_count: number;
  created_at: string;
}

export interface RankedTopic {
  rank: number;
  topic_name: string;
  confidence: number;
  frequency: number;
  years: number[];
  example_questions: { text: string; year: number; marks: number | null }[];
}

export interface Predictions {
  papers: number;
  ready: boolean;
  papers_needed: number;
  topics: RankedTopic[];
}

export const uploadPastPaper = (subjectId: string, year: number, exam: ExamKind, file: File) => {
  const form = new FormData();
  form.append("subject_id", subjectId);
  form.append("year", String(year));
  form.append("exam", exam);
  form.append("file", file);
  return apiFetch<PastPaper>("/exam-guess/papers", { method: "POST", body: form });
};

const pastPapers = rememberedBy((subjectId: string) => apiFetch<PastPaper[]>(`/exam-guess/papers?${q({ subject_id: subjectId })}`), { key: 'pastPapers' });
export const listPastPapers = pastPapers.ask;
export const lastPastPapers = pastPapers.last;

export const deletePastPaper = (paperId: string) => apiFetch<void>(`/exam-guess/papers/${paperId}`, json("DELETE"));

const predictions = rememberedBy((subjectId: string) => apiFetch<Predictions>(`/exam-guess/predictions?${q({ subject_id: subjectId })}`), { key: 'predictions' });
export const fetchPredictions = predictions.ask;
export const lastPredictions = predictions.last;

/** One predicted topic in full: every past question behind it, newest first. */
export interface TopicDetail {
  topic: RankedTopic;
  questions: RankedTopic["example_questions"];
}

export const fetchTopicDetail = (subjectId: string, rank: number) =>
  apiFetch<TopicDetail>(`/exam-guess/predictions/${rank}?${q({ subject_id: subjectId })}`);

/** "3 Nov": the day something was saved. */
export const savedAt = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
