import React, { useMemo, useRef, useState } from 'react';
import {
  Camera, clamp, inkPath, InkTool, Item, makeStroke, newId, overlaps, Point, Rect, rectFrom, round, ShapeItem, ShapeKind, strokeHit, Tool,
} from './model';
import { isInk, isShapeTool, Prefs } from './prefs';
import { BoardEditor } from './useBoardEditor';
import { BoardCamera, MAX_ZOOM, MIN_ZOOM } from './useCamera';

// What a finger, pen or mouse does on the board, for the tool in hand.

export const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type Handle = typeof HANDLES[number];

type Gesture =
  | { kind: 'pan'; start: Point; cam: Camera }
  | { kind: 'pinch'; dist: number; mid: Point; cam: Camera }
  | { kind: 'draw'; tool: InkTool; points: number[] }
  | { kind: 'erase'; hits: Set<string> }
  | { kind: 'shape'; shape: ShapeKind; start: Point }
  | { kind: 'move'; start: Point; originals: Map<string, Point>; moved: boolean }
  | { kind: 'resize'; handle: Handle; start: Point; box: Rect; originals: Map<string, Item> }
  | { kind: 'marquee'; start: Point; initial: string[] };

export const useGestures = ({ camera, editor, tool, setTool, prefs, spaceHeld }: {
  camera: BoardCamera; editor: BoardEditor; tool: Tool; setTool: (tool: Tool) => void; prefs: Prefs; spaceHeld: boolean;
}) => {
  const { camRef, setCam, viewport, screenPoint, toWorld } = camera;
  const { itemsRef, selectionRef, setSelection, selectionBox, boxOf, editingRef, setLive, commit, begin, end, startEditing, finishEditing, addSticky, addText } = editor;

  const [draft, setDraft] = useState<{ tool: InkTool; points: number[] } | null>(null);
  const [shapeDraft, setShapeDraft] = useState<ShapeItem | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [erasing, setErasing] = useState<Set<string>>(new Set());
  const [panning, setPanning] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const frame = useRef<number | undefined>(undefined);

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
    if (tool !== 'select') return;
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

  const draftPath = useMemo(() => (draft ? inkPath(draft.points, draft.tool, prefs.size[draft.tool], false) : ''), [draft, prefs.size]);

  return { draft, draftPath, shapeDraft, marquee, erasing, panning, onPointerDown, onPointerMove, onPointerUp, onDoubleClick };
};
