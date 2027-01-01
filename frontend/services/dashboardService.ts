import { apiFetch } from "./apiClient";
import { remembered } from './remembered';

/** Everything the dashboard needs from the server in one request. */
export interface DashboardData {
  subjects: number;
  next_exam: { subject_id: string; subject_name: string; exam_date: string; days_left: number } | null;
  cards_due_today: number;
  streak_days: number;
  reviewed_today: boolean;
  tasks: { todo: number; learning: number; practiced: number; mastered: number };
  top_predictions: { subject_name: string; topic_name: string; confidence: number }[];
  recent_documents: { id: string; subject_id: string; filename: string; status: string; created_at: string }[];
  upcoming_reminders: { id: string; message: string; due_at: string; channel: string; subject_name: string | null }[];
  weak_topics: number;
  recent_quiz_scores: { quiz_title: string; subject_name: string; score: number; total: number; submitted_at: string }[];
  /** Which subjects the due cards and weak topics are in, most first. */
  cards_due_by_subject: { subject_id: string; count: number }[];
  weak_topics_by_subject: { subject_id: string; count: number }[];
  cards_learned: number;
  quizzes_taken: number;
}

const dashboard = remembered(() => apiFetch<DashboardData>("/dashboard"), { key: 'dashboard' });
export const fetchDashboard = dashboard.ask;
/** As last read, to show at once while a fresh one comes. */
export const lastDashboard = dashboard.last;
