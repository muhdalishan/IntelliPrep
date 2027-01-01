import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../services/apiClient';
import { loadItems, saveItems, STORE_EVENT } from '../services/studyStore';
import { fromOldNote, Item, mergeBoards } from '../components/canvas/model';
import { localItemsKey, touchLocalBoard } from '../services/boardService';

// Loads and saves one board.
// - Boards of account subjects (and personal boards) live on the server and are shared:
//   changes are saved a moment after you stop, a small version check runs every few seconds, and
//   when two people save at once their changes are merged instead of one overwriting the other.
// - Subjects kept only in this browser save to local storage.

export type SaveState = 'loading' | 'saved' | 'saving' | 'unsaved' | 'error';

interface RemoteCanvas { items: Item[]; version: number }
interface Saved { saved: boolean; canvas: RemoteCanvas }

const SAVE_DELAY = 700;
const POLL_MS = 4000;
export interface BoardRef {
  boardId: string;
  /** null for the student's own boards. */
  subjectId: string | null;
  /** On the server (shared) rather than in this browser. */
  remote: boolean;
  /** The subject's first board, where notes added the old way (e.g. by Ollie) arrive. */
  foldNotes?: boolean;
}

export const useCanvasDoc = ({ boardId, subjectId, remote, foldNotes = false }: BoardRef) => {
  const [items, setItemsState] = useState<Item[]>([]);
  const [state, setState] = useState<SaveState>('loading');
  const [error, setError] = useState<string | null>(null);
  /** Goes up whenever the board was replaced by someone else's changes. */
  const [remoteChange, setRemoteChange] = useState(0);

  const itemsRef = useRef<Item[]>([]);
  const base = useRef<Item[]>([]); // the board as last saved / loaded
  const version = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const saving = useRef(false);
  const loaded = useRef(false);
  const saveRef = useRef<() => void>(() => undefined);

  const dirty = () => itemsRef.current !== base.current;

  const replace = (next: Item[], fromElsewhere: boolean) => {
    itemsRef.current = next;
    setItemsState(next);
    if (fromElsewhere) setRemoteChange(n => n + 1);
  };

  // Local boards -------------------------------------------------------------------------------

  const foldLocalNotes = useCallback((current: Item[]): Item[] => {
    if (!subjectId || !foldNotes) return current;
    const notes = loadItems('notes', subjectId);
    if (!notes.length) return current;
    saveItems('notes', subjectId, []);
    const known = new Set(current.map(i => i.id));
    return [...current, ...notes.filter(n => !known.has(n.id)).map(fromOldNote)];
  }, [subjectId, foldNotes]);

  const saveLocal = useCallback((next: Item[]) => {
    if (!subjectId) return;
    try {
      localStorage.setItem(localItemsKey(subjectId, boardId), JSON.stringify(next));
      touchLocalBoard(subjectId, boardId);
      base.current = next;
      setState('saved');
      setError(null);
    } catch {
      setState('error');
      setError("This board is too big to keep in this browser. Remove a few pictures, or save the subject to your account.");
    }
  }, [subjectId, boardId]);

  // Server boards ------------------------------------------------------------------------------

  const load = useCallback(async () => {
    const canvas = await apiFetch<RemoteCanvas>(`/workspace/boards/${boardId}`);
    version.current = canvas.version;
    if (dirty() && loaded.current) {
      const merged = mergeBoards(base.current, itemsRef.current, canvas.items);
      base.current = canvas.items;
      replace(merged, true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => saveRef.current(), SAVE_DELAY);
      return;
    }
    base.current = canvas.items;
    replace(canvas.items, loaded.current);
    loaded.current = true;
  }, [boardId]);

  const saveRemote = useCallback(async () => {
    if (saving.current || !dirty()) return;
    saving.current = true;
    setState('saving');
    const sending = itemsRef.current;
    try {
      const result = await apiFetch<Saved>(`/workspace/boards/${boardId}`, {
        method: 'PUT',
        body: JSON.stringify({ items: sending, base_version: version.current }),
      });
      version.current = result.canvas.version;
      if (result.saved) {
        base.current = sending;
      } else {
        // Someone saved first: keep their changes and ours, then save the combination.
        const merged = mergeBoards(base.current, itemsRef.current, result.canvas.items);
        base.current = result.canvas.items;
        replace(merged, true);
      }
      setError(null);
      setState(dirty() ? 'unsaved' : 'saved');
    } catch (e) {
      setState('error');
      setError(e instanceof Error ? e.message : "Couldn't save the board.");
    } finally {
      saving.current = false;
      if (dirty()) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(saveRemote, SAVE_DELAY);
      }
    }
  }, [boardId]);
  saveRef.current = saveRemote;

  // Opening a board ----------------------------------------------------------------------------

  useEffect(() => {
    loaded.current = false;
    base.current = [];
    version.current = 0;
    replace([], false);
    setRemoteChange(0);
    setState('loading');
    setError(null);
    let cancelled = false;

    if (!remote) {
      let saved: Item[] = [];
      try { saved = subjectId ? JSON.parse(localStorage.getItem(localItemsKey(subjectId, boardId)) || '[]') : []; } catch { saved = []; }
      const withNotes = foldLocalNotes(saved);
      base.current = saved;
      replace(withNotes, false);
      loaded.current = true;
      if (withNotes !== saved) saveLocal(withNotes); else setState('saved');
      const onStore = (event: Event) => {
        const detail = (event as CustomEvent<{ kind: string; subjectId: string }>).detail;
        if (detail.kind === 'notes' && detail.subjectId === subjectId) {
          const next = foldLocalNotes(itemsRef.current);
          if (next !== itemsRef.current) { replace(next, true); saveLocal(next); }
        }
      };
      window.addEventListener(STORE_EVENT, onStore);
      return () => window.removeEventListener(STORE_EVENT, onStore);
    }

    load()
      .then(() => { if (!cancelled) setState('saved'); })
      .catch(e => { if (!cancelled) { setState('error'); setError(e instanceof Error ? e.message : "Couldn't open the board."); } });

    const poll = window.setInterval(async () => {
      if (!loaded.current || saving.current || dirty() || document.hidden) return;
      try {
        const check = await apiFetch<{ version: number; waiting_notes: number }>(`/workspace/boards/${boardId}/version`);
        if (check.version !== version.current || check.waiting_notes > 0) await load();
      } catch {
        // Offline for a moment; the next check tries again.
      }
    }, POLL_MS);
    // Ollie adds notes through the API, then signals here.
    const onStore = (event: Event) => {
      if (foldNotes && (event as CustomEvent<{ subjectId: string }>).detail.subjectId === subjectId) load().catch(() => undefined);
    };
    window.addEventListener(STORE_EVENT, onStore);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
      window.removeEventListener(STORE_EVENT, onStore);
      // Save what's left before leaving.
      if (dirty() && loaded.current) {
        window.clearTimeout(timer.current);
        apiFetch(`/workspace/boards/${boardId}`, {
          method: 'PUT',
          body: JSON.stringify({ items: itemsRef.current, base_version: version.current }),
        }).catch(() => undefined);
      }
    };
  }, [boardId, subjectId, remote, foldNotes, load, foldLocalNotes, saveLocal]);

  /** Changes the board; it's saved shortly after. */
  const setItems = useCallback((next: Item[]) => {
    replace(next, false);
    if (!loaded.current) return;
    setState('unsaved');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (remote) saveRemote();
      else saveLocal(itemsRef.current);
    }, remote ? SAVE_DELAY : 250);
  }, [remote, saveRemote, saveLocal]);

  const retry = useCallback(() => {
    setError(null);
    if (!remote) { saveLocal(itemsRef.current); return; }
    if (!loaded.current) {
      setState('loading');
      load().then(() => setState('saved')).catch(e => { setState('error'); setError(e instanceof Error ? e.message : "Couldn't open the board."); });
    } else saveRemote();
  }, [remote, load, saveRemote, saveLocal]);

  return { items, setItems, state, error, remoteChange, retry, ready: state !== 'loading' || loaded.current };
};
