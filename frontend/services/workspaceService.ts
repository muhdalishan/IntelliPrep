import { KanbanTask, StickyNote, Subject, TaskTag } from "../types";
import { apiFetch } from "./apiClient";
import { isAccountSubjectId } from "./groupService";
import { remembered, rememberedBy } from "./remembered";
import { loadItems } from "./studyStore";

// Subjects saved to the student's account (and subjects shared with them through groups),
// plus the shared planner and board those subjects use.

export interface AccountSubject {
  id: string;
  name: string;
  instructor: string | null;
  credits: number | null;
  exam_date: string | null;
  color: string | null;
  schedule: { day: string; time: string; room: string; type: string }[];
  owned: boolean;
  shared_in: string[];
}

interface RemoteTask {
  id: string;
  subject_id: string;
  title: string;
  status: KanbanTask["status"];
  tags?: TaskTag[];
  created_by: string;
}

const toTask = (t: RemoteTask) => ({ id: t.id, title: t.title, status: t.status, tags: t.tags ?? [], subjectId: t.subject_id });

interface RemoteNote {
  id: string;
  subject_id: string;
  content: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
  created_by: string;
}

export const toSubject = (remote: AccountSubject): Subject & { owned: boolean; sharedIn: string[] } => ({
  id: remote.id,
  name: remote.name,
  teacher: remote.instructor ?? (remote.owned ? "" : "Shared with you"),
  attendance: 100,
  credits: remote.credits ?? 3,
  progress: 0,
  color: remote.color || (remote.owned ? "bg-primary-500" : "bg-indigo-500"),
  examDate: remote.exam_date ?? undefined,
  schedule: remote.schedule?.length ? remote.schedule.map(s => ({ ...s, type: s.type === "Lab" ? "Lab" : "Lecture" })) : undefined,
  nextClass: remote.schedule?.[0] ? `${remote.schedule[0].day.substring(0, 3)} ${remote.schedule[0].time}` : undefined,
  owned: remote.owned,
  sharedIn: remote.shared_in,
});

const accountSubjects = remembered(() => apiFetch<AccountSubject[]>("/workspace/subjects"), { key: 'subjects' });
export const listAccountSubjects = accountSubjects.ask;
/** The list as last read, to show at once while a fresh one comes. */
export const lastAccountSubjects = accountSubjects.last;

/** Deletes a subject you own from your account, with everything saved under it. */
/** Sets (or clears, with null) the exam date of a subject you own. */
export const setExamDate = (subjectId: string, examDate: string | null) =>
  apiFetch<{ id: string; exam_date: string | null }>(`/workspace/subjects/${subjectId}`, { method: "PATCH", body: JSON.stringify({ exam_date: examDate }) });

export const deleteAccountSubject = (subjectId: string) => apiFetch<void>(`/workspace/subjects/${subjectId}`, { method: "DELETE" });

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});

/** Tasks from every account subject the student can open, each with its subject. */
const allTasks = rememberedBy(async (): Promise<(KanbanTask & { subjectId: string })[]> =>
  (await apiFetch<RemoteTask[]>("/workspace/tasks")).map(toTask), { key: 'tasks' });
export const listAllTasks = () => allTasks.ask();
export const lastAllTasks = () => allTasks.last();

export const listTasks = async (subjectId: string): Promise<KanbanTask[]> =>
  (await apiFetch<RemoteTask[]>(`/workspace/subjects/${subjectId}/tasks`)).map(toTask);

/** Maps legacy local task statuses ('doing'/'done') to the backend enum so migrations never 422. */
export const normalizeTaskStatus = (status: string): KanbanTask["status"] => {
  if (status === "doing") return "learning";
  if (status === "done") return "mastered";
  if (status === "todo" || status === "learning" || status === "practiced" || status === "mastered") return status;
  return "todo";
};

export const createTask = async (subjectId: string, title: string, status: KanbanTask["status"] = "todo", tags: TaskTag[] = []) => {
  const normalized = normalizeTaskStatus(status);
  const t = await apiFetch<RemoteTask>(`/workspace/subjects/${subjectId}/tasks`, json("POST", { title, status: normalized, tags }));
  return toTask(t);
};

export const updateTask = (taskId: string, changes: Partial<Pick<KanbanTask, "title" | "status" | "tags">>) =>
  apiFetch<RemoteTask>(`/workspace/tasks/${taskId}`, json("PATCH", changes));

export const deleteTask = (taskId: string) => apiFetch<void>(`/workspace/tasks/${taskId}`, json("DELETE"));

export const listNotes = async (subjectId: string): Promise<StickyNote[]> =>
  (await apiFetch<RemoteNote[]>(`/workspace/subjects/${subjectId}/notes`)).map(({ id, content, color, x, y, width, height }) => ({ id, content, color, x, y, w: width, h: height }));

export const createNote = async (subjectId: string, note: Omit<StickyNote, "id">) => {
  const n = await apiFetch<RemoteNote>(`/workspace/subjects/${subjectId}/notes`, json("POST", {
    content: note.content, color: note.color, x: Math.max(0, Math.round(note.x)), y: Math.max(0, Math.round(note.y)),
    ...(note.w ? { width: Math.round(note.w), height: Math.round(note.h ?? note.w) } : {}),
  }));
  return { id: n.id, content: n.content, color: n.color, x: n.x, y: n.y, w: n.width, h: n.height } as StickyNote;
};

export const updateNote = (noteId: string, { w, h, ...changes }: Partial<Omit<StickyNote, "id">>) =>
  apiFetch<RemoteNote>(`/workspace/notes/${noteId}`, json("PATCH", {
    ...changes,
    ...(w !== undefined ? { width: Math.round(w) } : {}),
    ...(h !== undefined ? { height: Math.round(h) } : {}),
    ...(changes.x !== undefined ? { x: Math.max(0, Math.round(changes.x)) } : {}),
    ...(changes.y !== undefined ? { y: Math.max(0, Math.round(changes.y)) } : {}),
  }));

export const deleteNote = (noteId: string) => apiFetch<void>(`/workspace/notes/${noteId}`, json("DELETE"));

const inFlightSubjectSaves = new Map<string, Promise<string>>();

/**
 * Saves a subject that so far lived only in this browser to the student's account, carrying its
 * planner tasks and moodboard notes over. Returns the new account id.
 * Deduplicates concurrent calls for the same local subject id (e.g. React StrictMode double mounts).
 */
export const saveSubjectToAccount = (subject: Subject): Promise<string> => {
  const existing = inFlightSubjectSaves.get(subject.id);
  if (existing) return existing;

  const work = (async () => {
    const created = await apiFetch<AccountSubject>("/workspace/subjects", json("POST", {
      name: subject.name,
      instructor: subject.teacher || null,
      credits: subject.credits >= 1 && subject.credits <= 6 ? subject.credits : null,
      exam_date: subject.examDate ?? null,
      color: subject.color || null,
      schedule: (subject.schedule ?? []).slice(0, 14).map(s => ({ day: s.day, time: s.time, room: s.room ?? "", type: s.type ?? "Lecture" })),
    }));
    // Point this browser's copy at the account subject immediately so a later task/note failure cannot re-create duplicates.
    const saved: Subject[] = JSON.parse(localStorage.getItem("prep_subjects") || "[]");
    localStorage.setItem("prep_subjects", JSON.stringify(saved.map(s => (s.id === subject.id ? { ...s, id: created.id } : s))));
    const oldReminders = localStorage.getItem(`ip_reminders_${subject.id}`);
    if (oldReminders) localStorage.setItem(`ip_reminders_${created.id}`, oldReminders);

    // The subject is on the account now, so one task or note that fails must not undo that: the
    // caller would keep the old id and save the whole subject a second time.
    const carry = (work: Promise<unknown>) => work.catch(error => console.error("Couldn't move a task or note to the account:", error));
    for (const task of loadItems("tasks", subject.id)) await carry(createTask(created.id, task.title, task.status, task.tags));
    for (const note of loadItems("notes", subject.id)) await carry(createNote(created.id, note));
    return created.id;
  })();

  inFlightSubjectSaves.set(subject.id, work);
  const done = () => { inFlightSubjectSaves.delete(subject.id); };
  work.then(done, done);
  return work;
};

export { isAccountSubjectId };
