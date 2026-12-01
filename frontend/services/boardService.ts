import { apiFetch } from "./apiClient";
import type { Item } from "../components/canvas/model";

// A subject's boards (one per chapter, say), or the student's own boards for all subjects.
// Boards of account subjects and personal boards live on the server; boards of subjects kept only
// in this browser live in local storage.

export interface BoardSummary {
  id: string;
  subject_id: string | null;
  title: string;
  item_count: number;
  updated_at: string;
  /** The board's items without picture data, to sketch it on the boards page. */
  preview: Item[];
  /** Made by this student, so they can delete it. */
  mine: boolean;
}

export interface Board {
  id: string;
  subject_id: string | null;
  title: string;
  items: Item[];
  version: number;
}

/** Where a set of boards lives: a subject's (shared or in this browser) or the student's own. */
export interface BoardScope {
  subjectId: string | null;
  remote: boolean;
}

const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });
const scopeQuery = (subjectId: string | null) => (subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : "");

// Boards kept in this browser -----------------------------------------------------------------

interface LocalBoard { id: string; title: string; updated_at: string }

const listKey = (subjectId: string) => `ip_canvas_boards_${subjectId}`;
export const localItemsKey = (subjectId: string, boardId: string) => `ip_canvas_${subjectId}_${boardId}`;

const readLocalList = (subjectId: string): LocalBoard[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(listKey(subjectId)) || "null") as LocalBoard[] | null;
    if (saved?.length) return saved;
  } catch { /* fall through to a first board */ }
  // First visit (or a single board from before boards could be many): one board, keeping its items.
  const first: LocalBoard = { id: "board-1", title: "Board", updated_at: new Date().toISOString() };
  try {
    const legacy = localStorage.getItem(`ip_canvas_${subjectId}`);
    if (legacy) { localStorage.setItem(localItemsKey(subjectId, first.id), legacy); localStorage.removeItem(`ip_canvas_${subjectId}`); }
    localStorage.setItem(listKey(subjectId), JSON.stringify([first]));
  } catch { /* storage blocked: the board still works for this visit */ }
  return [first];
};

const writeLocalList = (subjectId: string, list: LocalBoard[]) => {
  localStorage.setItem(listKey(subjectId), JSON.stringify(list));
};

const readLocalItems = (subjectId: string, boardId: string): Item[] => {
  try { return JSON.parse(localStorage.getItem(localItemsKey(subjectId, boardId)) || "[]"); } catch { return []; }
};

/** Marks a browser board as just edited (for the "edited …" line on its card). */
export const touchLocalBoard = (subjectId: string, boardId: string) => {
  const list = readLocalList(subjectId).map(b => (b.id === boardId ? { ...b, updated_at: new Date().toISOString() } : b));
  try { writeLocalList(subjectId, list); } catch { /* storage full: the items save reports it */ }
};

// One API for both --------------------------------------------------------------------------------

export const listBoards = async ({ subjectId, remote }: BoardScope): Promise<BoardSummary[]> => {
  if (remote) return apiFetch<BoardSummary[]>(`/workspace/boards${scopeQuery(subjectId)}`);
  if (!subjectId) return [];
  return readLocalList(subjectId).map(b => {
    const items = readLocalItems(subjectId, b.id);
    return {
      ...b, subject_id: subjectId, item_count: items.length, mine: true,
      preview: items.slice(-150).map(i => (i.type === "image" ? { ...i, src: "" } : i)),
    };
  });
};

export const createBoard = async ({ subjectId, remote }: BoardScope, title: string): Promise<{ id: string; title: string }> => {
  if (remote) return apiFetch<Board>("/workspace/boards", json("POST", { subject_id: subjectId, title }));
  if (!subjectId) throw new Error("No subject.");
  const board: LocalBoard = { id: `board-${Date.now().toString(36)}`, title: title.trim().slice(0, 80), updated_at: new Date().toISOString() };
  writeLocalList(subjectId, [...readLocalList(subjectId), board]);
  return board;
};

export const renameBoard = async ({ subjectId, remote }: BoardScope, boardId: string, title: string) => {
  if (remote) { await apiFetch<Board>(`/workspace/boards/${boardId}`, json("PATCH", { title })); return; }
  if (!subjectId) return;
  writeLocalList(subjectId, readLocalList(subjectId).map(b => (b.id === boardId ? { ...b, title: title.trim().slice(0, 80) } : b)));
};

export const deleteBoard = async ({ subjectId, remote }: BoardScope, boardId: string) => {
  if (remote) { await apiFetch<void>(`/workspace/boards/${boardId}`, json("DELETE")); return; }
  if (!subjectId) return;
  const list = readLocalList(subjectId);
  if (list.length <= 1) throw new Error("This is the only board. Add another before deleting it.");
  writeLocalList(subjectId, list.filter(b => b.id !== boardId));
  try { localStorage.removeItem(localItemsKey(subjectId, boardId)); } catch { /* already gone */ }
};

/** Next title in a "Chapter 1, Chapter 2…" run, so adding chapter boards is one click. */
export const nextChapterTitle = (titles: string[]) => {
  const numbers = titles.map(t => /^chapter\s+(\d+)/i.exec(t.trim())?.[1]).filter(Boolean).map(Number);
  return `Chapter ${numbers.length ? Math.max(...numbers) + 1 : 1}`;
};

/** Plain text for a sticky note: markdown marks removed, lists kept readable. */
const stickyText = (title: string, content: string | null) => {
  const body = (content ?? '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\$\$?([^$]+)\$\$?/g, '$1')
    .trim();
  return (body && !body.toLowerCase().startsWith(title.toLowerCase()) ? `${title}\n\n${body}` : body || title).slice(0, 4000);
};

/**
 * Adds a sticky note to a board: the subject's first board, or the student's own board when
 * there's no subject. Placed to the right of what's already there. Returns the board's title.
 */
export const addNoteToBoard = async (subjectId: string | null, title: string, content: string | null): Promise<string> => {
  const [first] = await listBoards({ subjectId, remote: true });
  if (!first) throw new Error("Couldn't find a board for the note.");
  const text = stickyText(title, content);
  const height = Math.min(520, 200 + Math.ceil(text.length / 34) * 22);
  for (let attempt = 0; attempt < 3; attempt++) {
    const board = await apiFetch<Board>(`/workspace/boards/${first.id}`);
    const right = board.items.reduce((max, i) => Math.max(max, i.x + i.w), 0);
    const note = {
      id: (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`).slice(0, 36),
      type: 'sticky' as const,
      x: board.items.length ? Math.round(right + 40) : 120,
      y: 120,
      w: text.length > 160 ? 300 : 220,
      h: text.length > 160 ? height : 200,
      text,
      color: '#fef08a',
      font: 'hand' as const,
      fontSize: text.length > 160 ? 15 : 18,
    };
    const saved = await apiFetch<{ saved: boolean }>(`/workspace/boards/${first.id}`, json("PUT", { items: [...board.items, note], base_version: board.version }));
    if (saved.saved) return first.title;
  }
  throw new Error("The board was busy; the note wasn't saved. Try again.");
};
