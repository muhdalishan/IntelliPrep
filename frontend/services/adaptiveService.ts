import { apiFetch } from "./apiClient";
import { notesPayload } from "./aiService";

export type Level = "easy" | "medium" | "hard" | "very_hard";

export const LEVEL_LABEL: Record<Level, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  very_hard: "Very hard",
};

export interface AdaptiveAnswer {
  topic: string;
  level: Level;
  correct: boolean;
}

export interface AdaptiveQuestion {
  level: Level;
  focus_topic: string | null;
  question: { question: string; options: string[]; topic: string };
  token: string;
}

export interface AnswerCheck {
  correct: boolean;
  correct_index: number;
  explanation: string;
  topic: string;
  level: Level;
  /** This answer turned a weak point around. */
  fixed?: boolean;
}

export interface AdaptiveSummary {
  score: number;
  total: number;
  final_level: Level;
  highest_level: Level;
  topics: { topic: string; correct: number; total: number }[];
}

export const nextAdaptiveQuestion = (
  text: string,
  focus: string | undefined,
  history: AdaptiveAnswer[],
  weakTopics: string[],
  previousQuestions: string[],
  subjectId?: string,
) =>
  apiFetch<AdaptiveQuestion>("/adaptive-exam/next", {
    method: "POST",
    body: JSON.stringify({
      text: notesPayload(text),
      focus: focus?.trim() ? focus.trim().slice(0, 500) : undefined,
      history,
      weak_topics: weakTopics.slice(0, 20).map(topic => ({ topic: topic.slice(0, 200), misses: 1 })),
      previous_questions: previousQuestions.slice(-60),
      // An account subject: a typed topic is asked about from its uploaded notes.
      ...(subjectId ? { subject_id: subjectId } : {}),
    }),
  });

export const checkAdaptiveAnswer = (token: string, chosenIndex: number) =>
  apiFetch<AnswerCheck>("/adaptive-exam/answer", {
    method: "POST",
    body: JSON.stringify({ token, chosen_index: chosenIndex }),
  });

export const adaptiveSummary = (history: AdaptiveAnswer[]) =>
  apiFetch<AdaptiveSummary>("/adaptive-exam/summary", {
    method: "POST",
    body: JSON.stringify({ history }),
  });
