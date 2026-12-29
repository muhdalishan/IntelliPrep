import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BoardRef, useCanvasDoc } from '../../hooks/useCanvasDoc';
import { notify } from '../Feedback';
import { ImageItem, Item, newId, Point, preparePicture, Rect, round, Tool, unionRect } from './model';
import { Prefs } from './prefs';
import { BoardCamera } from './useCamera';

// What is on the board and what is selected, with undo. Everything that changes the board goes
// through here.

const HISTORY = 100;

export const useBoardEditor = (boardRef: BoardRef, camera: BoardCamera, prefs: Prefs, setTool: (tool: Tool) => void) => {
  const doc = useCanvasDoc(boardRef);
  const items = doc.items;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const { viewport, viewCenter, fit, setCam } = camera;

  const [selection, setSelectionState] = useState<string[]>([]);
  const selectionRef = useRef(selection);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editingRef = useRef<string | null>(null);
  editingRef.current = editingId;
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const [, setHistoryTick] = useState(0);
  const past = useRef<Item[][]>([]);
  const future = useRef<Item[][]>([]);
  const snapshot = useRef<Item[] | null>(null);
  const fitted = useRef(false);

  const setSelection = useCallback((next: string[]) => { selectionRef.current = next; setSelectionState(next); }, []);

  // History ---------------------------------------------------------------------------------

  const setLive = useCallback((next: Item[]) => { itemsRef.current = next; doc.setItems(next); }, [doc.setItems]);

  const remember = (before: Item[]) => {
    past.current.push(before);
    if (past.current.length > HISTORY) past.current.shift();
    future.current = [];
    setHistoryTick(t => t + 1);
  };

  const commit = useCallback((next: Item[]) => {
    remember(itemsRef.current);
    setLive(next);
  }, [setLive]);

  /** Everything between begin and end is one step of undo. */
  const begin = () => { snapshot.current = itemsRef.current; };
  const end = () => {
    if (snapshot.current && snapshot.current !== itemsRef.current) remember(snapshot.current);
    snapshot.current = null;
  };

  const step = useCallback((from: Item[][], to: Item[][]) => {
    const next = from.pop();
    if (!next) return;
    to.push(itemsRef.current);
    setLive(next);
    setSelection(selectionRef.current.filter(id => next.some(i => i.id === id)));
    setHistoryTick(t => t + 1);
  }, [setLive, setSelection]);
  const undo = useCallback(() => step(past.current, future.current), [step]);
  const redo = useCallback(() => step(future.current, past.current), [step]);

  // Someone else changed the board: our undo steps no longer line up with it.
  useEffect(() => {
    past.current = [];
    future.current = [];
    setSelection(selectionRef.current.filter(id => itemsRef.current.some(i => i.id === id)));
    setHistoryTick(t => t + 1);
  }, [doc.remoteChange, setSelection]);

  // A new board starts fresh.
  useEffect(() => {
    past.current = [];
    future.current = [];
    fitted.current = false;
    setSelection([]);
    setEditingId(null);
    setCam({ x: 0, y: 0, z: 1 });
  }, [boardRef.boardId, setSelection, setCam]);

  // Show what's on a board when it opens.
  useEffect(() => {
    if (fitted.current || doc.state === 'loading') return;
    fitted.current = true;
    if (items.length) fit(items);
  }, [doc.state, items, fit]);

  // Selection -------------------------------------------------------------------------------

  const boxOf = useCallback((item: Item): Rect => (
    item.type === 'text' ? { x: item.x, y: item.y, w: item.w, h: measured[item.id] ?? item.h } : item
  ), [measured]);
  const selected = useMemo(() => items.filter(i => selection.includes(i.id)), [items, selection]);
  const selectionBox = useMemo(() => unionRect(selected.map(boxOf)), [selected, boxOf]);

  const updateSelected = (change: (item: Item) => Item) => {
    const ids = new Set(selectionRef.current);
    commit(itemsRef.current.map(i => (ids.has(i.id) ? change(i) : i)));
  };

  const deleteSelected = useCallback(() => {
    const ids = new Set(selectionRef.current);
    if (!ids.size) return;
    commit(itemsRef.current.filter(i => !ids.has(i.id)));
    setSelection([]);
  }, [commit, setSelection]);

  const duplicate = useCallback((source: Item[] = itemsRef.current.filter(i => selectionRef.current.includes(i.id)), offset = 24) => {
    if (!source.length) return;
    const copies = source.map(i => ({ ...i, id: newId(), x: round(i.x + offset), y: round(i.y + offset) }) as Item);
    commit([...itemsRef.current, ...copies]);
    setSelection(copies.map(c => c.id));
  }, [commit, setSelection]);

  const reorder = (toFront: boolean) => {
    const ids = new Set(selectionRef.current);
    const chosen = itemsRef.current.filter(i => ids.has(i.id));
    const rest = itemsRef.current.filter(i => !ids.has(i.id));
    commit(toFront ? [...rest, ...chosen] : [...chosen, ...rest]);
  };

  // Writing ---------------------------------------------------------------------------------

  const startEditing = useCallback((id: string) => {
    setSelection([id]);
    begin();
    setEditingId(id);
  }, [setSelection]);

  const finishEditing = useCallback(() => {
    const id = editingRef.current;
    if (!id) return;
    editingRef.current = null; // the blur caused by moving focus below must not finish it twice
    setEditingId(null);
    // Keep keyboard shortcuts working (Delete, Esc, undo) the moment the text box closes.
    const active = document.activeElement;
    if (!active || active === document.body || active.tagName === 'TEXTAREA') viewport.current?.focus({ preventScroll: true });
    const item = itemsRef.current.find(i => i.id === id);
    if (item?.type === 'text' && !item.text.trim()) {
      setLive(itemsRef.current.filter(i => i.id !== id));
      setSelection([]);
    }
    end();
  }, [setLive, setSelection]); // eslint-disable-line react-hooks/exhaustive-deps

  const onText = useCallback((id: string, text: string) => {
    setLive(itemsRef.current.map(i => {
      if (i.id !== id) return i;
      if (i.type === 'image') return { ...i, caption: text };
      if (i.type === 'sticky' || i.type === 'text') return { ...i, text };
      return i;
    }));
  }, [setLive]);

  const onMeasure = useCallback((id: string, h: number) => {
    setMeasured(m => (Math.abs((m[id] ?? 0) - h) > 1 ? { ...m, [id]: h } : m));
  }, []);

  // Adding things ---------------------------------------------------------------------------

  const addSticky = (at: Point) => {
    const id = newId();
    commit([...itemsRef.current, { id, type: 'sticky', x: round(at.x - 100), y: round(at.y - 100), w: 200, h: 200, text: '', color: prefs.sticky, font: 'hand', fontSize: 18 }]);
    setTool('select');
    startEditing(id);
  };

  const addText = (at: Point) => {
    const id = newId();
    commit([...itemsRef.current, { id, type: 'text', x: round(at.x), y: round(at.y - 16), w: 280, h: 32, text: '', color: prefs.color.pen, fontSize: 22, font: 'sans' }]);
    setTool('select');
    startEditing(id);
  };

  const addPastedText = (text: string) => {
    const at = viewCenter();
    const id = newId();
    commit([...itemsRef.current, { id, type: 'text', x: round(at.x - 140), y: round(at.y), w: 280, h: 32, text: text.slice(0, 5000), color: prefs.color.pen, fontSize: 22, font: 'sans' }]);
    setSelection([id]);
  };

  const addPictures = async (files: File[], at?: Point) => {
    const pictures = files.filter(f => f.type.startsWith('image/'));
    if (!pictures.length) return;
    const center = at ?? viewCenter();
    const added: ImageItem[] = [];
    for (const [index, file] of pictures.slice(0, 10).entries()) {
      try {
        const { src, width, height } = await preparePicture(file);
        const w = Math.min(320, width);
        const h = (w * height) / width;
        const framed = h + w * 0.26; // room for the polaroid's caption strip
        added.push({
          id: newId(), type: 'image', src, frame: 'polaroid',
          x: round(center.x - w / 2 + index * 28), y: round(center.y - framed / 2 + index * 28), w: round(w), h: round(framed),
        });
      } catch (e) {
        notify(e instanceof Error ? e.message : "Couldn't add that picture", 'error');
      }
    }
    if (added.length) {
      commit([...itemsRef.current, ...added]);
      setSelection(added.map(i => i.id));
      setTool('select');
    }
  };

  return {
    doc, items, itemsRef, selection, selectionRef, setSelection, selected, selectionBox, boxOf, editingId, editingRef,
    canUndo: past.current.length > 0, canRedo: future.current.length > 0, undo, redo, setLive, commit, begin, end,
    updateSelected, deleteSelected, duplicate, reorder, startEditing, finishEditing, onText, onMeasure,
    addSticky, addText, addPastedText, addPictures,
  };
};

export type BoardEditor = ReturnType<typeof useBoardEditor>;
