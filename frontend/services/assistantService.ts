import { Subject } from "../types";
import { apiFetch, ApiError, apiStream } from "./apiClient";
import { addNote, addReminder, addTask, STORE_EVENT } from "./studyStore";
import { createTask, isAccountSubjectId, listAccountSubjects, setExamDate } from "./workspaceService";
import { addNoteToBoard } from "./boardService";
import { createReminder } from "./reminderService";

export type ActionType = "add_note" | "set_reminder" | "add_task" | "open_section" | "set_exam_date";

export interface AssistantAction {
  type: ActionType;
  subject_id: string | null;
  title: string | null;
  content: string | null;
  due: string | null;
  section: string | null;
}

export interface AssistantTurn {
  role: "user" | "assistant";
  text: string;
}

export interface NoteSource {
  document_id: string;
  filename: string;
  page_start: number;
  page_end: number;
  /** The sentence on those pages closest to the answer ("" if none matched well). */
  quote?: string;
}

/** Something Nova noticed the student might want, offered for them to accept. */
export interface AssistantSuggestion {
  action: AssistantAction;
  reason: string;
}

export interface CommandResult {
  /** The full answer, in markdown. */
  reply: string;
  /** A short spoken version, for reading aloud. */
  speech: string;
  actions: AssistantAction[];
  suggestions: AssistantSuggestion[];
  follow_ups: string[];
  /** The student said goodbye: hands-free listening stops. */
  end_conversation: boolean;
  skipped: string[];
  /** Pages of the student's own notes the reply drew on. */
  sources?: NoteSource[];
}

const localNow = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const weekday = now.toLocaleDateString("en-GB", { weekday: "short" });
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())} ${weekday}`;
};

export const loadSubjects = (): Subject[] => {
  try {
    return JSON.parse(localStorage.getItem("prep_subjects") || "[]");
  } catch {
    return [];
  }
};

/** Subjects in this browser plus those on the account (a new device has only the latter). */
const knownSubjects = async () => {
  const local = loadSubjects().map(s => ({ id: s.id, name: s.name }));
  const remote = await listAccountSubjects().catch(() => []);
  return [...local, ...remote.filter(r => !local.some(l => l.id === r.id)).map(r => ({ id: r.id, name: r.name }))].slice(0, 50);
};

const commandBody = async (
  message: string,
  assistantName: string,
  currentSubjectId: string | null,
  history: AssistantTurn[],
  voice: boolean,
) => ({
  message,
  assistant_name: assistantName,
  now: localNow(),
  subjects: await knownSubjects(),
  current_subject_id: currentSubjectId,
  history: history.slice(-12).map(t => ({ role: t.role, text: t.text.slice(0, 6000) })),
  voice,
});

const failed = (error: unknown): CommandResult => {
  const reason = error instanceof ApiError ? error.message : "I can't reach the IntelliPrep server right now.";
  return { reply: reason, speech: reason, actions: [], suggestions: [], follow_ups: [], end_conversation: false, skipped: [] };
};

export const sendCommand = async (
  message: string,
  assistantName: string,
  currentSubjectId: string | null,
  history: AssistantTurn[],
  voice = false,
): Promise<CommandResult> => {
  try {
    return await apiFetch<CommandResult>("/assistant/command", {
      method: "POST",
      body: JSON.stringify(await commandBody(message, assistantName, currentSubjectId, history, voice)),
    });
  } catch (error) {
    return failed(error);
  }
};

/**
 * Like sendCommand, but the reply is shown as it's written: `onText` gets the reply so far each
 * time more arrives. Resolves with the full, checked answer (actions, sources...).
 */
export const streamCommand = async (
  message: string,
  assistantName: string,
  currentSubjectId: string | null,
  history: AssistantTurn[],
  onText: (replySoFar: string) => void,
): Promise<CommandResult> => {
  let soFar = '';
  let result: CommandResult | null = null;
  try {
    const body = await commandBody(message, assistantName, currentSubjectId, history, false);
    await apiStream("/assistant/command/stream", body, line => {
      if (line.type === 'delta') {
        soFar += line.text;
        onText(soFar);
      } else if (line.type === 'done') {
        result = line.result as CommandResult;
      } else if (line.type === 'error') {
        result = failed(new ApiError(503, line.message));
      }
    });
  } catch (error) {
    return failed(error);
  }
  return result ?? failed(new ApiError(503, "The answer was cut off. Try again."));
};

const notifyShared = (subjectId: string) =>
  window.dispatchEvent(new CustomEvent(STORE_EVENT, { detail: { kind: "shared", subjectId } }));

/**
 * Carries out the actions. Account subjects use the shared planner and board on the server;
 * subjects kept in this browser use local storage. Returns where to go if Nova was asked to open something.
 */
export const runActions = async (actions: AssistantAction[], currentSubjectId: string | null): Promise<string | null> => {
  let destination: string | null = null;
  for (const action of actions) {
    const subjectId = action.subject_id ?? currentSubjectId;
    const shared = subjectId !== null && isAccountSubjectId(subjectId);
    if (action.type === "add_task" && subjectId && action.title) {
      if (shared) { await createTask(subjectId, action.title); notifyShared(subjectId); }
      else addTask(subjectId, action.title);
    }
    if (action.type === "add_note" && action.title) {
      // Onto the subject's first board, or the student's own board when there's no subject.
      if (subjectId && !shared) addNote(subjectId, action.title, action.content);
      else { await addNoteToBoard(subjectId, action.title, action.content); if (subjectId) notifyShared(subjectId); }
    }
    if (action.type === "set_exam_date" && subjectId && action.due) {
      if (shared) await setExamDate(subjectId, action.due.slice(0, 10));
      else {
        const all = loadSubjects().map(s => (s.id === subjectId ? { ...s, examDate: action.due!.slice(0, 10) } : s));
        localStorage.setItem("prep_subjects", JSON.stringify(all));
      }
      window.dispatchEvent(new Event("subjects-changed"));
    }
    if (action.type === "set_reminder" && action.title && action.due) {
      // Saved on the server so it's delivered even if the app is closed; kept in this browser if the server is unreachable.
      const subjectName = loadSubjects().find(s => s.id === subjectId)?.name ?? null;
      try {
        await createReminder({ message: action.title, when: action.due, subjectKey: subjectId, subjectName, source: "nova" });
        window.dispatchEvent(new CustomEvent(STORE_EVENT, { detail: { kind: "reminders", subjectId } }));
      } catch {
        addReminder(subjectId, action.title, action.due);
      }
    }
    if (action.type === "open_section" && action.section) {
      destination = action.section === "studyroom" ? "/groups" : action.section === "dashboard" || !subjectId
        ? "/dashboard"
        : `/subject/${subjectId}?tab=${action.section}`;
    }
  }
  return destination;
};
