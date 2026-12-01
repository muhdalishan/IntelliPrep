import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownToLine, ArrowUpToLine, Bold, Brush, Circle, Copy, Eraser, Hand, Highlighter, ImagePlus, Loader2,
  Maximize2, Minimize2, Minus, MousePointer2, MoveUpRight, PenLine, Plus, Redo2, Scan, Square, StickyNote,
  Trash2, Type, Undo2,
} from 'lucide-react';
import { cn } from '../UIComponents';
import { notify } from '../Feedback';
import { BoardRef, useCanvasDoc } from '../../hooks/useCanvasDoc';
import { ItemView, ShapeGraphic } from './ItemView';
import {
  Camera, FRAMES, Frame, HIGHLIGHT_COLORS, INK_COLORS, INK_SIZES, InkTool, Item, ImageItem, inkPath, makeStroke, newId,
  overlaps, preparePicture, Rect, rectFrom, round, ShapeItem, ShapeKind, STICKY_COLORS, STICKY_TEXT_SIZES, strokeHit,
  TEXT_SIZES, Tool, unionRect,
} from './model';

// A blank board to think on: sticky notes, text, pens, markers and highlighters, shapes and arrows,
// and pictures in frames. Everything can be moved, resized, recoloured and layered; the board pans
// and zooms like a map. Shared boards sync with classmates.

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;
const GRID = 24;
const HISTORY = 100;
const CLIP_MARK = 'intelliprep-board:';
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type Handle = typeof HANDLES[number];

type Point = { x: number; y: number };
type Gesture =
  | { kind: 'pan'; start: Point; cam: Camera }
  | { kind: 'pinch'; dist: number; mid: Point; cam: Camera }
  | { kind: 'draw'; tool: InkTool; points: number[] }
  | { kind: 'erase'; hits: Set<string> }
  | { kind: 'shape'; shape: ShapeKind; start: Point }
  | { kind: 'move'; start: Point; originals: Map<string, Point>; moved: boolean }
  | { kind: 'resize'; handle: Handle; start: Point; box: Rect; originals: Map<string, Item> }
  | { kind: 'marquee'; start: Point; initial: string[] };

interface Prefs {
  color: Record<InkTool | 'shape', string>;
  size: Record<InkTool, number>;
  sticky: string;
  shape: ShapeKind;
}

const DEFAULT_PREFS: Prefs = {
  color: { pen: INK_COLORS[0].value, marker: INK_COLORS[1].value, highlighter: HIGHLIGHT_COLORS[0].value, shape: INK_COLORS[0].value },
  size: { pen: INK_SIZES.pen[1], marker: INK_SIZES.marker[1], highlighter: INK_SIZES.highlighter[1] },
  sticky: STICKY_COLORS[0].value,
  shape: 'rect',
};

const loadPrefs = (): Prefs => {
  try {
    const saved = JSON.parse(localStorage.getItem('ip_canvas_prefs') || 'null');
    return saved ? { ...DEFAULT_PREFS, ...saved, color: { ...DEFAULT_PREFS.color, ...saved.color }, size: { ...DEFAULT_PREFS.size, ...saved.size } } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
};

const isInk = (t: Tool): t is InkTool => t === 'pen' || t === 'marker' || t === 'highlighter';
const isShapeTool = (t: Tool): t is ShapeKind => t === 'rect' || t === 'ellipse' || t === 'arrow';
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const TOOL_CURSOR: Partial<Record<Tool, string>> = {
  hand: 'grab', pen: 'crosshair', marker: 'crosshair', highlighter: 'crosshair', eraser: 'cell',
  sticky: 'copy', text: 'text', rect: 'crosshair', ellipse: 'crosshair', arrow: 'crosshair',
};

// Small UI pieces ---------------------------------------------------------------------------------

const ToolButton: React.FC<{
  label: string; shortcut?: string; active?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode;
}> = ({ label, shortcut, active, disabled, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={shortcut ? `${label} (${shortcut})` : label}
    aria-label={label}
    aria-pressed={active}
    className={cn(
      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors disabled:pointer-events-none disabled:opacity-30',
      active
        ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
        : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/[.08] dark:hover:text-white',
    )}
  >
    {children}
  </button>
);

const Divider = () => <span className="mx-1 h-6 w-px shrink-0 bg-gray-200 dark:bg-white/10" aria-hidden="true" />;

const Swatch: React.FC<{ color: string; name: string; active: boolean; onClick: () => void; round?: boolean }> = ({ color, name, active, onClick, round: isRound = true }) => (
  <button
    type="button"
    onClick={onClick}
    title={name}
    aria-label={name}
    aria-pressed={active}
    className={cn('h-6 w-6 shrink-0 border border-black/10 transition-transform hover:scale-110', isRound ? 'rounded-full' : 'rounded-md', active && 'ring-2 ring-gray-900 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-gray-900')}
    style={{ background: color }}
  />
);

const panel = 'rounded-2xl border border-gray-200 bg-white/95 shadow-lg backdrop-blur dark:border-white/10 dark:bg-gray-900/95';

// The board -----------------------------------------------------------------------------------

export const StudyCanvas: React.FC<{
  /** Which board, and where it's kept. */
  board: BoardRef;
  /** The board's name, shown in full screen where the page header isn't. */
  title?: string;
  /** Shown beside the save status, e.g. "Shared with your study groups". */
  sharedNote?: string;
  className?: string;
}> = ({ board: boardRef, title, sharedNote, className }) => {
  const doc = useCanvasDoc(boardRef);
  const items = doc.items;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const [tool, setTool] = useState<Tool>('select');
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [cam, setCam] = useState<Camera>({ x: 0, y: 0, z: 1 });
  const camRef = useRef(cam);
  camRef.current = cam;
  const [selection, setSelectionState] = useState<string[]>([]);
  const selectionRef = useRef(selection);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editingRef = useRef<string | null>(null);
  editingRef.current = editingId;
  const [draft, setDraft] = useState<{ tool: InkTool; points: number[] } | null>(null);
  const [shapeDraft, setShapeDraft] = useState<ShapeItem | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [erasing, setErasing] = useState<Set<string>>(new Set());
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const [expanded, setExpanded] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const [, setHistoryTick] = useState(0);

  const viewport = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const selectionBar = useRef<HTMLDivElement>(null);
  const [barWidth, setBarWidth] = useState(0);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const frame = useRef<number | undefined>(undefined);
  const past = useRef<Item[][]>([]);
  const future = useRef<Item[][]>([]);
  const snapshot = useRef<Item[] | null>(null);
  const fitted = useRef(false);

  const setSelection = useCallback((next: string[]) => { selectionRef.current = next; setSelectionState(next); }, []);

  useEffect(() => {
    try { localStorage.setItem('ip_canvas_prefs', JSON.stringify(prefs)); } catch { /* storage blocked */ }
  }, [prefs]);

  // History ---------------------------------------------------------------------------------

  const setLive = useCallback((next: Item[]) => { itemsRef.current = next; doc.setItems(next); }, [doc.setItems]);

  const commit = useCallback((next: Item[]) => {
    past.current.push(itemsRef.current);
    if (past.current.length > HISTORY) past.current.shift();
    future.current = [];
    setLive(next);
    setHistoryTick(t => t + 1);
  }, [setLive]);

  const begin = () => { snapshot.current = itemsRef.current; };
  const end = () => {
    if (snapshot.current && snapshot.current !== itemsRef.current) {
      past.current.push(snapshot.current);
      if (past.current.length > HISTORY) past.current.shift();
      future.current = [];
      setHistoryTick(t => t + 1);
    }
    snapshot.current = null;
  };

  const undo = useCallback(() => {
    const previous = past.current.pop();
    if (!previous) return;
    future.current.push(itemsRef.current);
    setLive(previous);
    setSelection(selectionRef.current.filter(id => previous.some(i => i.id === id)));
    setHistoryTick(t => t + 1);
  }, [setLive, setSelection]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(itemsRef.current);
    setLive(next);
    setSelection(selectionRef.current.filter(id => next.some(i => i.id === id)));
    setHistoryTick(t => t + 1);
  }, [setLive, setSelection]);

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
  }, [boardRef.boardId, setSelection]);

  // Geometry --------------------------------------------------------------------------------

  const boxOf = useCallback((item: Item): Rect => (
    item.type === 'text' ? { x: item.x, y: item.y, w: item.w, h: measured[item.id] ?? item.h } : item
  ), [measured]);

  const screenPoint = (e: { clientX: number; clientY: number }): Point => {
    const r = viewport.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };
  const toWorld = (p: Point, c: Camera = camRef.current): Point => ({ x: (p.x - c.x) / c.z, y: (p.y - c.y) / c.z });
  const viewCenter = (): Point => {
    const r = viewport.current?.getBoundingClientRect();
    return toWorld({ x: (r?.width ?? 800) / 2, y: (r?.height ?? 600) / 2 });
  };

  const zoomAt = useCallback((sx: number, sy: number, factor: number) => {
    setCam(c => {
      const z = clamp(c.z * factor, MIN_ZOOM, MAX_ZOOM);
      const wx = (sx - c.x) / c.z, wy = (sy - c.y) / c.z;
      return { x: sx - wx * z, y: sy - wy * z, z };
    });
  }, []);

  const zoomBy = (factor: number) => {
    const r = viewport.current?.getBoundingClientRect();
    zoomAt((r?.width ?? 800) / 2, (r?.height ?? 600) / 2, factor);
  };

  const fit = useCallback((list: Item[] = itemsRef.current) => {
    const r = viewport.current?.getBoundingClientRect();
    if (!r) return;
    const b = unionRect(list.map(i => (i.type === 'text' ? { x: i.x, y: i.y, w: i.w, h: i.h } : i)));
    if (!b) { setCam({ x: r.width / 2 - 400, y: r.height / 2 - 300, z: 1 }); return; }
    const z = clamp(Math.min((r.width - 120) / Math.max(b.w, 1), (r.height - 160) / Math.max(b.h, 1), 1), MIN_ZOOM, MAX_ZOOM);
    setCam({ x: r.width / 2 - (b.x + b.w / 2) * z, y: r.height / 2 - (b.y + b.h / 2) * z, z });
  }, []);

  // Show what's on a board when it opens.
  useEffect(() => {
    if (fitted.current || doc.state === 'loading') return;
    fitted.current = true;
    if (items.length) fit(items);
  }, [doc.state, items, fit]);

  const selectionBox = useMemo(() => {
    const chosen = items.filter(i => selection.includes(i.id));
    return unionRect(chosen.map(boxOf));
  }, [items, selection, boxOf]);

  // Adding things ---------------------------------------------------------------------------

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
  }, [setLive, setSelection]);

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

  const addPictures = useCallback(async (files: File[], at?: Point) => {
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
        notify(e instanceof Error ? e.message : "Couldn't add that picture.", 'error');
      }
    }
    if (added.length) {
      commit([...itemsRef.current, ...added]);
      setSelection(added.map(i => i.id));
      setTool('select');
    }
  }, [commit, setSelection]);

  // Changing the selection -------------------------------------------------------------------

  const selectedItems = items.filter(i => selection.includes(i.id));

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

  // Pointer gestures ------------------------------------------------------------------------

  const eraseAt = (p: Point, g: Extract<Gesture, { kind: 'erase' }>) => {
    const radius = 10 / camRef.current.z;
    let changed = false;
    for (const item of itemsRef.current) {
      if (item.type === 'stroke' && !g.hits.has(item.id) && strokeHit(item, p.x, p.y, radius)) { g.hits.add(item.id); changed = true; }
    }
    if (changed) setErasing(new Set(g.hits));
  };

  const shapeFrom = (start: Point, end: Point, shape: ShapeKind, square: boolean): ShapeItem => {
    let to = end;
    if (square && shape !== 'arrow') {
      const side = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y));
      to = { x: start.x + Math.sign(end.x - start.x || 1) * side, y: start.y + Math.sign(end.y - start.y || 1) * side };
    }
    const r = rectFrom(start, to);
    return {
      id: 'draft', type: 'shape', kind: shape, color: prefs.color.shape, size: 3, fill: false,
      x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h), fx: to.x < start.x, fy: to.y < start.y,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    if ((e.target as Element).closest('[data-ui]')) return;
    viewport.current?.focus({ preventScroll: true });
    const p = screenPoint(e);
    pointers.current.set(e.pointerId, p);
    e.currentTarget.setPointerCapture(e.pointerId);

    // Two fingers: pinch to zoom and pan, abandoning whatever the first finger started.
    if (pointers.current.size === 2) {
      const g = gesture.current;
      if (g?.kind === 'move' || g?.kind === 'resize') end();
      setDraft(null); setShapeDraft(null); setMarquee(null); setErasing(new Set());
      const [a, b] = [...pointers.current.values()];
      gesture.current = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, cam: camRef.current };
      return;
    }
    if (pointers.current.size > 2) return;
    if (editingRef.current) finishEditing();

    const world = toWorld(p);
    if (e.button === 1 || tool === 'hand' || spaceHeld) {
      gesture.current = { kind: 'pan', start: p, cam: camRef.current };
      setPanning(true);
      return;
    }
    if (isInk(tool)) {
      const pressure = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
      const points = [round(world.x), round(world.y), round(pressure)];
      gesture.current = { kind: 'draw', tool, points };
      setDraft({ tool, points });
      return;
    }
    if (tool === 'eraser') {
      const g: Gesture = { kind: 'erase', hits: new Set() };
      gesture.current = g;
      eraseAt(world, g);
      return;
    }
    // These open a text box; stop the click from moving focus back to the board.
    if (tool === 'sticky') { e.preventDefault(); addSticky(world); return; }
    if (tool === 'text') { e.preventDefault(); addText(world); return; }
    if (isShapeTool(tool)) {
      gesture.current = { kind: 'shape', shape: tool, start: world };
      setShapeDraft(shapeFrom(world, world, tool, false));
      return;
    }

    // Selecting, moving and resizing.
    const target = e.target as Element;
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle') as Handle | null;
    if (handle && selectionBox) {
      begin();
      gesture.current = {
        kind: 'resize', handle, start: world, box: selectionBox,
        originals: new Map(itemsRef.current.filter(i => selectionRef.current.includes(i.id)).map(i => [i.id, i])),
      };
      return;
    }
    const hitId = target.closest('[data-item-id]')?.getAttribute('data-item-id');
    let chosen = selectionRef.current;
    if (hitId) {
      if (e.shiftKey) {
        chosen = chosen.includes(hitId) ? chosen.filter(id => id !== hitId) : [...chosen, hitId];
        setSelection(chosen);
        if (!chosen.includes(hitId)) return;
      } else if (!chosen.includes(hitId)) {
        chosen = [hitId];
        setSelection(chosen);
      }
    } else if (!(selectionBox && chosen.length > 1 && world.x >= selectionBox.x && world.x <= selectionBox.x + selectionBox.w && world.y >= selectionBox.y && world.y <= selectionBox.y + selectionBox.h)) {
      if (!e.shiftKey) setSelection([]);
      gesture.current = { kind: 'marquee', start: world, initial: e.shiftKey ? chosen : [] };
      return;
    }
    begin();
    gesture.current = {
      kind: 'move', start: world, moved: false,
      originals: new Map(itemsRef.current.filter(i => chosen.includes(i.id)).map(i => [i.id, { x: i.x, y: i.y }])),
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    const p = screenPoint(e);
    pointers.current.set(e.pointerId, p);
    const world = toWorld(p);

    switch (g.kind) {
      case 'pinch': {
        if (pointers.current.size < 2) return;
        const [a, b] = [...pointers.current.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const z = clamp(g.cam.z * (dist / g.dist), MIN_ZOOM, MAX_ZOOM);
        const wx = (g.mid.x - g.cam.x) / g.cam.z, wy = (g.mid.y - g.cam.y) / g.cam.z;
        setCam({ x: mid.x - wx * z, y: mid.y - wy * z, z });
        return;
      }
      case 'pan':
        setCam({ ...g.cam, x: g.cam.x + p.x - g.start.x, y: g.cam.y + p.y - g.start.y });
        return;
      case 'draw': {
        const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
        const minGap = 0.6 / camRef.current.z;
        for (const ev of events.length ? events : [e.nativeEvent]) {
          const w = toWorld(screenPoint(ev));
          const n = g.points.length;
          if (Math.hypot(w.x - g.points[n - 3], w.y - g.points[n - 2]) < minGap) continue;
          g.points.push(round(w.x), round(w.y), round(ev.pointerType === 'pen' ? ev.pressure || 0.5 : 0.5));
        }
        if (frame.current === undefined) {
          frame.current = requestAnimationFrame(() => {
            frame.current = undefined;
            const current = gesture.current;
            if (current?.kind === 'draw') setDraft({ tool: current.tool, points: [...current.points] });
          });
        }
        return;
      }
      case 'erase':
        eraseAt(world, g);
        return;
      case 'shape':
        setShapeDraft(shapeFrom(g.start, world, g.shape, e.shiftKey));
        return;
      case 'move': {
        const dx = world.x - g.start.x, dy = world.y - g.start.y;
        if (!g.moved && Math.hypot(dx, dy) * camRef.current.z < 3) return;
        g.moved = true;
        setLive(itemsRef.current.map(i => {
          const o = g.originals.get(i.id);
          return o ? { ...i, x: round(o.x + dx), y: round(o.y + dy) } : i;
        }));
        return;
      }
      case 'resize': {
        const { box: b, handle, originals } = g;
        const dx = world.x - g.start.x, dy = world.y - g.start.y;
        let left = b.x, right = b.x + b.w, top = b.y, bottom = b.y + b.h;
        if (handle.includes('w')) left = Math.min(left + dx, right - 12);
        if (handle.includes('e')) right = Math.max(right + dx, left + 12);
        if (handle.includes('n')) top = Math.min(top + dy, bottom - 12);
        if (handle.includes('s')) bottom = Math.max(bottom + dy, top + 12);
        let nw = right - left, nh = bottom - top;
        const corner = handle.length === 2;
        const only = originals.size === 1 ? [...originals.values()][0] : null;
        const keepAspect = corner && !e.shiftKey && (only?.type === 'image' || only?.type === 'text' || originals.size > 1);
        if (keepAspect && b.w > 0 && b.h > 0) {
          const s = Math.max(nw / b.w, nh / b.h);
          nw = b.w * s; nh = b.h * s;
          if (handle.includes('w')) left = right - nw;
          if (handle.includes('n')) top = bottom - nh;
        }
        const sx = b.w ? nw / b.w : 1, sy = b.h ? nh / b.h : 1;
        setLive(itemsRef.current.map(i => {
          const o = originals.get(i.id);
          if (!o) return i;
          const moved = { ...o, x: round(left + (o.x - b.x) * sx), y: round(top + (o.y - b.y) * sy), w: round(Math.max(8, o.w * sx)), h: round(Math.max(o.type === 'shape' && o.kind === 'arrow' ? 0 : 8, o.h * sy)) };
          if (o.type === 'text' && corner) return { ...moved, type: 'text', fontSize: round(clamp(o.fontSize * sy, 8, 240)) } as Item;
          return moved as Item;
        }));
        return;
      }
      case 'marquee': {
        const r = rectFrom(g.start, world);
        setMarquee(r);
        const inside = itemsRef.current.filter(i => overlaps(boxOf(i), r)).map(i => i.id);
        setSelection([...new Set([...g.initial, ...inside])]);
        return;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (pointers.current.size === 0) gesture.current = null;
      return;
    }
    gesture.current = null;
    setPanning(false);
    const cancelled = e.type === 'pointercancel';
    switch (g.kind) {
      case 'draw': {
        setDraft(null);
        const stroke = !cancelled && makeStroke(g.points, g.tool, prefs.color[g.tool], prefs.size[g.tool]);
        if (stroke) commit([...itemsRef.current, stroke]);
        return;
      }
      case 'erase':
        setErasing(new Set());
        if (g.hits.size) commit(itemsRef.current.filter(i => !g.hits.has(i.id)));
        return;
      case 'shape': {
        setShapeDraft(null);
        if (cancelled) return;
        let shape = shapeFrom(g.start, toWorld(screenPoint(e)), g.shape, e.shiftKey);
        if (Math.max(shape.w, shape.h) < 8) {
          // A click: a shape of a sensible size.
          const w = g.shape === 'ellipse' ? 140 : 180, h = g.shape === 'arrow' ? 0 : g.shape === 'ellipse' ? 140 : 110;
          shape = { ...shape, x: round(g.start.x - w / 2), y: round(g.start.y - h / 2), w, h, fx: false, fy: false };
        }
        const id = newId();
        commit([...itemsRef.current, { ...shape, id }]);
        setSelection([id]);
        setTool('select');
        return;
      }
      case 'move':
      case 'resize':
        end();
        return;
      case 'marquee':
        setMarquee(null);
        return;
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (tool !== 'select' || (e.target as Element).closest('[data-ui]')) return;
    // The first click captured the pointer, so the event's target is the board itself: look up
    // what's actually under the pointer instead.
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const id = under?.closest('[data-item-id]')?.getAttribute('data-item-id');
    const item = id ? itemsRef.current.find(i => i.id === id) : undefined;
    if (item && (item.type === 'sticky' || item.type === 'text' || (item.type === 'image' && item.frame === 'polaroid'))) {
      startEditing(item.id);
      return;
    }
    if (!item) addSticky(toWorld(screenPoint(e)));
  };

  // Wheel: scroll to pan, pinch (or Ctrl + scroll) to zoom.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('[data-ui]')) return;
      e.preventDefault();
      const p = screenPoint(e);
      if (e.ctrlKey || e.metaKey) zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.01));
      else setCam(c => ({ ...c, x: c.x - (e.shiftKey ? e.deltaY : e.deltaX), y: c.y - (e.shiftKey ? 0 : e.deltaY) }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, expanded]);

  // Keyboard ----------------------------------------------------------------------------------

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editingRef.current || (e.target as Element).closest('input, select, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (key === ' ') { e.preventDefault(); if (!spaceHeld) setSpaceHeld(true); return; }
    if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && key === 'y') { e.preventDefault(); redo(); return; }
    if (mod && key === 'a') { e.preventDefault(); setTool('select'); setSelection(itemsRef.current.map(i => i.id)); return; }
    if (mod && key === 'd') { e.preventDefault(); duplicate(); return; }
    if (mod) return;
    if (key === 'delete' || key === 'backspace') { e.preventDefault(); deleteSelected(); return; }
    if (key === 'escape') {
      if (selectionRef.current.length) setSelection([]);
      else if (tool !== 'select') setTool('select');
      else if (expanded) setExpanded(false);
      return;
    }
    if (key === 'enter' && selectionRef.current.length === 1) {
      const item = itemsRef.current.find(i => i.id === selectionRef.current[0]);
      if (item && (item.type === 'sticky' || item.type === 'text')) { e.preventDefault(); startEditing(item.id); }
      return;
    }
    if (key.startsWith('arrow') && selectionRef.current.length) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0;
      const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0;
      updateSelected(i => ({ ...i, x: i.x + dx, y: i.y + dy }) as Item);
      return;
    }
    if (e.shiftKey && key === '!') { fit(); return; }
    const shortcuts: Record<string, Tool> = { v: 'select', h: 'hand', p: 'pen', b: 'marker', m: 'highlighter', e: 'eraser', n: 'sticky', t: 'text', r: 'rect', o: 'ellipse', a: 'arrow' };
    if (shortcuts[key]) { setTool(shortcuts[key]); if (shortcuts[key] !== 'select') setSelection([]); return; }
    if (key === 'i') { fileInput.current?.click(); return; }
    if (key === '=' || key === '+') { zoomBy(1.2); return; }
    if (key === '-') { zoomBy(1 / 1.2); return; }
    if (key === '0') { const r = viewport.current?.getBoundingClientRect(); if (r) zoomAt(r.width / 2, r.height / 2, 1 / camRef.current.z); }
  };

  useEffect(() => {
    const up = (e: KeyboardEvent) => { if (e.key === ' ') setSpaceHeld(false); };
    window.addEventListener('keyup', up);
    window.addEventListener('blur', () => setSpaceHeld(false));
    return () => window.removeEventListener('keyup', up);
  }, []);

  // Clipboard and drops -------------------------------------------------------------------------

  const onCopy = (e: React.ClipboardEvent) => {
    if (editingRef.current || !selectionRef.current.length) return;
    const chosen = itemsRef.current.filter(i => selectionRef.current.includes(i.id));
    e.preventDefault();
    e.clipboardData.setData('text/plain', CLIP_MARK + JSON.stringify(chosen));
  };

  const onCut = (e: React.ClipboardEvent) => {
    if (editingRef.current || !selectionRef.current.length) return;
    onCopy(e);
    deleteSelected();
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (editingRef.current) return;
    const files = [...e.clipboardData.files].filter(f => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); addPictures(files); return; }
    const textData = e.clipboardData.getData('text/plain');
    if (textData.startsWith(CLIP_MARK)) {
      e.preventDefault();
      try {
        const pasted = JSON.parse(textData.slice(CLIP_MARK.length)) as Item[];
        if (Array.isArray(pasted)) duplicate(pasted.filter(i => i && typeof i.id === 'string'), 32);
      } catch { /* not ours after all */ }
      return;
    }
    if (textData.trim()) {
      e.preventDefault();
      const at = viewCenter();
      const id = newId();
      commit([...itemsRef.current, { id, type: 'text', x: round(at.x - 140), y: round(at.y), w: 280, h: 32, text: textData.slice(0, 5000), color: prefs.color.pen, fontSize: 22, font: 'sans' }]);
      setSelection([id]);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    if (files.length) addPictures(files, toWorld(screenPoint(e)));
  };

  // Expanded view fills the window.
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    viewport.current?.focus({ preventScroll: true });
    return () => { document.body.style.overflow = previous; };
  }, [expanded]);

  // Drawing ---------------------------------------------------------------------------------

  const cursor = panning ? 'grabbing' : spaceHeld ? 'grab' : TOOL_CURSOR[tool] ?? 'default';
  const draftPath = useMemo(() => (draft ? inkPath(draft.points, draft.tool, prefs.size[draft.tool], false) : ''), [draft, prefs.size]);
  const box = selectionBox && !editingId ? {
    x: selectionBox.x * cam.z + cam.x, y: selectionBox.y * cam.z + cam.y, w: selectionBox.w * cam.z, h: selectionBox.h * cam.z,
  } : null;
  const onlyText = selectedItems.length > 0 && selectedItems.every(i => i.type === 'text');
  const handles = HANDLES.filter(h => !(onlyText && (h === 'n' || h === 's')));

  const inkTool: InkTool | null = isInk(tool) ? tool : null;
  const shapeActive = isShapeTool(tool);

  // What the selection toolbar offers depends on what's selected.
  const kinds = new Set(selectedItems.map(i => i.type));
  const allOf = (type: Item['type']) => kinds.size === 1 && kinds.has(type);
  const first = selectedItems[0];
  const highlighterOnly = selectedItems.length > 0 && selectedItems.every(i => i.type === 'stroke' && i.tool === 'highlighter');
  const inkable = selectedItems.length > 0 && selectedItems.every(i => i.type === 'text' || i.type === 'shape' || (i.type === 'stroke' && i.tool !== 'highlighter'));

  const statusText = doc.state === 'loading' ? 'Opening…' : doc.state === 'saving' ? 'Saving…' : doc.state === 'unsaved' ? 'Unsaved changes' : doc.state === 'error' ? doc.error ?? "Couldn't save" : 'Saved';

  const board = (
    <div
      className={cn(
        expanded ? 'fixed inset-0 z-[60]' : 'relative h-full min-h-[560px] overflow-hidden rounded-2xl border border-gray-200 dark:border-white/[.08]',
        className,
      )}
    >
      <div
        ref={viewport}
        tabIndex={0}
        role="application"
        aria-label="Board. Use the toolbar to add notes, drawings, shapes and pictures."
        className="absolute inset-0 select-none overflow-hidden outline-none"
        style={{
          cursor,
          touchAction: 'none',
          backgroundColor: '#fbfaf7',
          backgroundImage: cam.z > 0.3 ? 'radial-gradient(circle, #d6d3cd 1.1px, transparent 1.2px)' : undefined,
          backgroundSize: `${GRID * cam.z}px ${GRID * cam.z}px`,
          backgroundPosition: `${cam.x}px ${cam.y}px`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
        onCopy={onCopy}
        onCut={onCut}
        onPaste={onPaste}
        onDragOver={e => e.preventDefault()}
        onDrop={onDrop}
        onContextMenu={e => { if (!(e.target as Element).closest('textarea')) e.preventDefault(); }}
      >
        {/* The world: everything on the board, panned and zoomed together. */}
        <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})` }}>
          {items.map(item => (
            <ItemView
              key={item.id}
              item={item}
              editing={editingId === item.id}
              fading={erasing.has(item.id)}
              onText={onText}
              onMeasure={onMeasure}
              onDoneEditing={finishEditing}
            />
          ))}
          {draft && (
            <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1">
              <path d={draftPath} fill={prefs.color[draft.tool]} opacity={draft.tool === 'highlighter' ? 0.4 : 1} style={{ mixBlendMode: draft.tool === 'highlighter' ? 'multiply' : undefined }} />
            </svg>
          )}
          {shapeDraft && (
            <div className="pointer-events-none absolute" style={{ left: shapeDraft.x, top: shapeDraft.y }}>
              <ShapeGraphic item={shapeDraft} />
            </div>
          )}
        </div>

        {/* Selection: a box with handles, drawn at screen size so it stays crisp. */}
        {box && (
          <div className="pointer-events-none absolute" style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
            <div className="absolute -inset-1 rounded-[3px] border-[1.5px] border-primary-500" />
            {(tool === 'select') && handles.map(h => (
              <span
                key={h}
                data-handle={h}
                className="pointer-events-auto absolute h-[10px] w-[10px] rounded-[3px] border-[1.5px] border-primary-500"
                style={{
                  left: h.includes('w') ? -9 : h.includes('e') ? box.w - 1 : box.w / 2 - 5,
                  top: h.includes('n') ? -9 : h.includes('s') ? box.h - 1 : box.h / 2 - 5,
                  cursor: `${h}-resize`,
                  background: '#ffffff',
                }}
              />
            ))}
          </div>
        )}
        {marquee && (
          <div
            className="pointer-events-none absolute rounded-sm border border-primary-500/70 bg-primary-500/10"
            style={{ left: marquee.x * cam.z + cam.x, top: marquee.y * cam.z + cam.y, width: marquee.w * cam.z, height: marquee.h * cam.z }}
          />
        )}

        {doc.state !== 'loading' && items.length === 0 && !draft && !shapeDraft && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
            <div className="max-w-sm text-center text-stone-400">
              <p className="font-hand text-3xl text-stone-500">A blank board, all yours.</p>
              <p className="mt-2 text-[13px] leading-relaxed">
                Double-click to add a sticky note. Draw with the pens, highlight, add shapes, or drop pictures straight onto the board.
              </p>
            </div>
          </div>
        )}
        {doc.state === 'loading' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-stone-400">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}
      </div>

      {/* Save status and full-screen toggle */}
      <div data-ui className="absolute right-3 top-3 flex items-center gap-2" onPointerDown={e => e.stopPropagation()}>
        <div className={cn(panel, 'flex h-9 items-center gap-2 px-3 text-xs', doc.state === 'error' ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400')} role="status">
          {doc.state === 'saving' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {expanded && title && <span className="max-w-[12rem] truncate font-medium text-gray-900 dark:text-white">{title}</span>}
          <span className="max-w-[16rem] truncate">{statusText}{sharedNote && doc.state !== 'error' ? ` · ${sharedNote}` : ''}</span>
          {doc.state === 'error' && <button onClick={doc.retry} className="font-medium underline underline-offset-2">Retry</button>}
        </div>
        <button
          onClick={() => setExpanded(v => !v)}
          title={expanded ? 'Exit full screen (Esc)' : 'Full screen'}
          aria-label={expanded ? 'Exit full screen' : 'Full screen'}
          className={cn(panel, 'flex h-9 w-9 items-center justify-center text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white')}
        >
          {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </div>

      {/* Selection toolbar */}
      {box && selectedItems.length > 0 && tool === 'select' && (
        <div
          ref={el => {
            selectionBar.current = el;
            if (el && Math.abs(el.offsetWidth - barWidth) > 1) setBarWidth(el.offsetWidth);
          }}
          data-ui
          onPointerDown={e => e.stopPropagation()}
          className={cn(panel, 'absolute z-10 flex max-w-[calc(100%-24px)] items-center gap-1 overflow-x-auto p-1.5')}
          style={{
            // Centred over the selection, but always inside the board.
            left: Math.max(12, Math.min(box.x + box.w / 2 - barWidth / 2, (viewport.current?.clientWidth ?? 800) - barWidth - 12)),
            top: clamp(box.y - 58 >= 56 ? box.y - 58 : box.y + box.h + 14, 56, (viewport.current?.clientHeight ?? 600) - 130),
          }}
        >
          {allOf('sticky') && (
            <>
              {STICKY_COLORS.map(c => (
                <Swatch key={c.value} color={c.value} name={c.name} round={false} active={first?.type === 'sticky' && first.color === c.value}
                  onClick={() => { updateSelected(i => (i.type === 'sticky' ? { ...i, color: c.value } : i)); setPrefs(p => ({ ...p, sticky: c.value })); }} />
              ))}
              <Divider />
            </>
          )}
          {inkable && (
            <>
              {INK_COLORS.map(c => (
                <Swatch key={c.value} color={c.value} name={c.name}
                  active={!!first && 'color' in first && first.color === c.value}
                  onClick={() => updateSelected(i => (i.type === 'text' || i.type === 'shape' || i.type === 'stroke' ? { ...i, color: c.value } : i))} />
              ))}
              <Divider />
            </>
          )}
          {highlighterOnly && (
            <>
              {HIGHLIGHT_COLORS.map(c => (
                <Swatch key={c.value} color={c.value} name={c.name} active={first?.type === 'stroke' && first.color === c.value}
                  onClick={() => updateSelected(i => (i.type === 'stroke' ? { ...i, color: c.value } : i))} />
              ))}
              <Divider />
            </>
          )}
          {(allOf('sticky') || allOf('text')) && first && (first.type === 'sticky' || first.type === 'text') && (
            <>
              <button
                onClick={() => updateSelected(i => (i.type === 'sticky' || i.type === 'text' ? { ...i, font: i.font === 'hand' ? 'sans' : 'hand' } as Item : i))}
                title="Handwriting or print"
                className="flex h-9 shrink-0 items-center rounded-xl px-2.5 text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/[.08]"
              >
                <span className={first.font === 'hand' ? 'font-sans text-[13px] font-medium' : 'font-hand text-lg leading-none'}>{first.font === 'hand' ? 'Print' : 'Handwriting'}</span>
              </button>
              <button
                onClick={() => updateSelected(i => {
                  if (i.type === 'text') { const next = TEXT_SIZES.find(s => s > i.fontSize) ?? TEXT_SIZES[0]; return { ...i, fontSize: next }; }
                  if (i.type === 'sticky') { const cur = i.fontSize ?? 18; const next = STICKY_TEXT_SIZES.find(s => s > cur) ?? STICKY_TEXT_SIZES[0]; return { ...i, fontSize: next }; }
                  return i;
                })}
                title="Text size"
                aria-label="Change text size"
                className="flex h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/[.08]"
              >
                <Type className="h-3.5 w-3.5" /> {first.type === 'text' ? ['S', 'M', 'L', 'XL'][Math.max(0, TEXT_SIZES.indexOf(first.fontSize))] ?? '·' : ['S', 'M', 'L', 'XL'][Math.max(0, STICKY_TEXT_SIZES.indexOf(first.fontSize ?? 18))] ?? '·'}
              </button>
              {allOf('text') && first.type === 'text' && (
                <ToolButton label="Bold" active={!!first.bold} onClick={() => updateSelected(i => (i.type === 'text' ? { ...i, bold: !i.bold } : i))}>
                  <Bold className="h-4 w-4" />
                </ToolButton>
              )}
              <Divider />
            </>
          )}
          {allOf('shape') && first?.type === 'shape' && first.kind !== 'arrow' && (
            <>
              <button
                onClick={() => updateSelected(i => (i.type === 'shape' ? { ...i, fill: !i.fill } : i))}
                className="flex h-9 shrink-0 items-center rounded-xl px-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/[.08]"
              >
                {first.fill ? 'Outline' : 'Fill'}
              </button>
              <Divider />
            </>
          )}
          {allOf('image') && first?.type === 'image' && (
            <>
              <label className="sr-only" htmlFor="canvas-frame">Frame</label>
              <select
                id="canvas-frame"
                value={first.frame}
                onChange={e => updateSelected(i => {
                  if (i.type !== 'image') return i;
                  const frameValue = e.target.value as Frame;
                  // The polaroid adds a caption strip below the picture; keep the picture's shape.
                  const strip = i.w * 0.26;
                  const h = i.frame === 'polaroid' && frameValue !== 'polaroid' ? i.h - strip : i.frame !== 'polaroid' && frameValue === 'polaroid' ? i.h + strip : i.h;
                  const square = frameValue === 'circle' ? Math.min(i.w, h) : null;
                  return { ...i, frame: frameValue, w: square ?? i.w, h: round(square ?? Math.max(24, h)) };
                })}
                className="h-9 shrink-0 rounded-xl border-0 bg-transparent px-2 text-[13px] font-medium text-gray-700 hover:bg-gray-100 focus:ring-0 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-white/[.08]"
              >
                {FRAMES.map(f => <option key={f.value} value={f.value}>{f.name}</option>)}
              </select>
              <Divider />
            </>
          )}
          <ToolButton label="Bring to front" onClick={() => reorder(true)}><ArrowUpToLine className="h-4 w-4" /></ToolButton>
          <ToolButton label="Send to back" onClick={() => reorder(false)}><ArrowDownToLine className="h-4 w-4" /></ToolButton>
          <ToolButton label="Duplicate" shortcut="Ctrl+D" onClick={() => duplicate()}><Copy className="h-4 w-4" /></ToolButton>
          <ToolButton label="Delete" shortcut="Delete" onClick={deleteSelected}><Trash2 className="h-4 w-4" /></ToolButton>
        </div>
      )}

      {/* Tool options: pen colour and size, sticky colour, shape colour */}
      {(inkTool || tool === 'sticky' || shapeActive) && (
        <div data-ui onPointerDown={e => e.stopPropagation()} className={cn(panel, 'absolute bottom-[4.5rem] left-1/2 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto p-2')}>
          {inkTool && (
            <>
              {(inkTool === 'highlighter' ? HIGHLIGHT_COLORS : INK_COLORS).map(c => (
                <Swatch key={c.value} color={c.value} name={c.name} active={prefs.color[inkTool] === c.value}
                  onClick={() => setPrefs(p => ({ ...p, color: { ...p.color, [inkTool]: c.value } }))} />
              ))}
              <Divider />
              {INK_SIZES[inkTool].map((size, index) => (
                <button
                  key={size}
                  onClick={() => setPrefs(p => ({ ...p, size: { ...p.size, [inkTool]: size } }))}
                  title={['Thin', 'Medium', 'Thick'][index]}
                  aria-label={`${['Thin', 'Medium', 'Thick'][index]} ${inkTool}`}
                  aria-pressed={prefs.size[inkTool] === size}
                  className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', prefs.size[inkTool] === size ? 'bg-gray-100 dark:bg-white/[.1]' : 'hover:bg-gray-50 dark:hover:bg-white/[.05]')}
                >
                  <span className="rounded-full" style={{ width: 4 + index * 5, height: 4 + index * 5, background: prefs.color[inkTool], opacity: inkTool === 'highlighter' ? 0.6 : 1 }} />
                </button>
              ))}
            </>
          )}
          {tool === 'sticky' && STICKY_COLORS.map(c => (
            <Swatch key={c.value} color={c.value} name={c.name} round={false} active={prefs.sticky === c.value} onClick={() => setPrefs(p => ({ ...p, sticky: c.value }))} />
          ))}
          {shapeActive && (
            <>
              <ToolButton label="Rectangle" shortcut="R" active={tool === 'rect'} onClick={() => { setTool('rect'); setPrefs(p => ({ ...p, shape: 'rect' })); }}><Square className="h-4 w-4" /></ToolButton>
              <ToolButton label="Ellipse" shortcut="O" active={tool === 'ellipse'} onClick={() => { setTool('ellipse'); setPrefs(p => ({ ...p, shape: 'ellipse' })); }}><Circle className="h-4 w-4" /></ToolButton>
              <ToolButton label="Arrow" shortcut="A" active={tool === 'arrow'} onClick={() => { setTool('arrow'); setPrefs(p => ({ ...p, shape: 'arrow' })); }}><MoveUpRight className="h-4 w-4" /></ToolButton>
              <Divider />
              {INK_COLORS.map(c => (
                <Swatch key={c.value} color={c.value} name={c.name} active={prefs.color.shape === c.value} onClick={() => setPrefs(p => ({ ...p, color: { ...p.color, shape: c.value } }))} />
              ))}
            </>
          )}
        </div>
      )}

      {/* Main toolbar */}
      <div data-ui onPointerDown={e => e.stopPropagation()} className={cn(panel, 'absolute bottom-3 left-1/2 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto p-1.5 no-scrollbar')} role="toolbar" aria-label="Board tools">
        <ToolButton label="Select" shortcut="V" active={tool === 'select'} onClick={() => setTool('select')}><MousePointer2 className="h-4 w-4" /></ToolButton>
        <ToolButton label="Pan" shortcut="H or hold Space" active={tool === 'hand'} onClick={() => setTool('hand')}><Hand className="h-4 w-4" /></ToolButton>
        <Divider />
        <ToolButton label="Pen" shortcut="P" active={tool === 'pen'} onClick={() => { setTool('pen'); setSelection([]); }}><PenLine className="h-4 w-4" /></ToolButton>
        <ToolButton label="Marker" shortcut="B" active={tool === 'marker'} onClick={() => { setTool('marker'); setSelection([]); }}><Brush className="h-4 w-4" /></ToolButton>
        <ToolButton label="Highlighter" shortcut="M" active={tool === 'highlighter'} onClick={() => { setTool('highlighter'); setSelection([]); }}><Highlighter className="h-4 w-4" /></ToolButton>
        <ToolButton label="Eraser (removes ink)" shortcut="E" active={tool === 'eraser'} onClick={() => { setTool('eraser'); setSelection([]); }}><Eraser className="h-4 w-4" /></ToolButton>
        <Divider />
        <ToolButton label="Sticky note" shortcut="N" active={tool === 'sticky'} onClick={() => { setTool('sticky'); setSelection([]); }}><StickyNote className="h-4 w-4" /></ToolButton>
        <ToolButton label="Text" shortcut="T" active={tool === 'text'} onClick={() => { setTool('text'); setSelection([]); }}><Type className="h-4 w-4" /></ToolButton>
        <ToolButton label="Shapes and arrows" shortcut="R" active={shapeActive} onClick={() => { setTool(prefs.shape); setSelection([]); }}>
          {prefs.shape === 'ellipse' ? <Circle className="h-4 w-4" /> : prefs.shape === 'arrow' ? <MoveUpRight className="h-4 w-4" /> : <Square className="h-4 w-4" />}
        </ToolButton>
        <ToolButton label="Add pictures" shortcut="I" onClick={() => fileInput.current?.click()}><ImagePlus className="h-4 w-4" /></ToolButton>
        <Divider />
        <ToolButton label="Undo" shortcut="Ctrl+Z" disabled={!past.current.length} onClick={undo}><Undo2 className="h-4 w-4" /></ToolButton>
        <ToolButton label="Redo" shortcut="Ctrl+Shift+Z" disabled={!future.current.length} onClick={redo}><Redo2 className="h-4 w-4" /></ToolButton>
      </div>

      {/* Zoom */}
      <div data-ui onPointerDown={e => e.stopPropagation()} className={cn(panel, 'absolute left-3 top-3 hidden items-center gap-0.5 p-1 sm:flex')}>
        <ToolButton label="Zoom out" shortcut="−" onClick={() => zoomBy(1 / 1.2)}><Minus className="h-4 w-4" /></ToolButton>
        <button
          onClick={() => { const r = viewport.current?.getBoundingClientRect(); if (r) zoomAt(r.width / 2, r.height / 2, 1 / cam.z); }}
          title="Reset to 100% (0)"
          className="h-9 w-12 rounded-xl font-mono text-xs text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/[.08]"
        >
          {Math.round(cam.z * 100)}%
        </button>
        <ToolButton label="Zoom in" shortcut="+" onClick={() => zoomBy(1.2)}><Plus className="h-4 w-4" /></ToolButton>
        <ToolButton label="Fit everything" shortcut="Shift+1" onClick={() => fit()}><Scan className="h-4 w-4" /></ToolButton>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={e => { addPictures([...(e.target.files ?? [])]); e.target.value = ''; }}
      />
    </div>
  );

  // Full screen goes on <body>: a transformed parent would otherwise trap a fixed layer.
  return expanded ? createPortal(board, document.body) : board;
};
