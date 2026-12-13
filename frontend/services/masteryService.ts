import { apiFetch } from "./apiClient";

export type MasteryStatus = "strong" | "good" | "shaky" | "weak" | "untested";

export interface TopicMastery {
  topic: string;
  status: MasteryStatus;
  /** Share of the last five answers that were right, 0–1. */
  score: number;
  attempts: number;
  correct: number;
  streak: number;
  trend: "improving" | "slipping" | "steady";
  last_seen: string | null;
  /** A weak point the student has turned around. */
  fixed: boolean;
  /** Subtopics under it, read from the notes (for the mind map). */
  subtopics: string[];
}

export interface ChapterMastery {
  name: string;
  status: MasteryStatus;
  score: number;
  tested: number;
  total: number;
  topics: TopicMastery[];
}

export interface PathStep {
  kind: "fix" | "try" | "strengthen" | "refresh";
  title: string;
  reason: string;
  topic: string | null;
  chapter: string;
}

export interface StudentProfile {
  answered: number;
  accuracy: number;
  accuracy_this_week: number | null;
  accuracy_last_week: number | null;
  strongest: string | null;
  weakest: string | null;
  fixed: string[];
  summary: string;
}

export interface SubjectMastery {
  subject_id: string;
  name: string;
  color: string | null;
  /** 0–1; chapters not tested yet count as 0. */
  readiness: number;
  counts: Record<MasteryStatus, number>;
  chapters: ChapterMastery[];
  pathway: PathStep[];
  profile: StudentProfile;
  has_notes: boolean;
  has_outline: boolean;
  outline_stale: boolean;
  outline_updated_at: string | null;
  /** The subject's processed documents; in_map is false for ones uploaded since the map. */
  sources: { id: string; filename: string; in_map: boolean }[];
}

/** Everything the app knows about the student: every account subject, or one. */
export const getMastery = (subjectId?: string) =>
  apiFetch<{ subjects: SubjectMastery[] }>(
    `/mastery/overview${subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : ""}`,
  );

/** Reads the subject's notes and maps its chapters, topics and subtopics (one AI call). */
export const mapChapters = (subjectId: string) =>
  apiFetch<{ chapters: { name: string; topics: string[] }[] }>(`/mastery/${subjectId}/outline`, { method: "POST" });
