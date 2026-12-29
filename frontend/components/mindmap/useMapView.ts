import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MapLayout, MapNode, NODE_H } from './tree';

// Moving around the map: drag to move, scroll or pinch to zoom, and a first look that fits.

const PAD = 40;
/** Room for the buttons along the top. */
const TOP = 88;
/** Smaller than this and the names can't be read, so the first look shows part of the map instead. */
const READABLE = 0.72;

export const useMapView = (shape: MapLayout | null, tree: MapNode | null, selected: string | null, onTapEmpty: () => void) => {
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; x: number; y: number } | null>(null);
  const fitted = useRef<MapNode | null>(null);
  const touched = useRef(false); // the student moved or zoomed the map themself

  const fit = useCallback((whole = false) => {
    if (!shape || !box.current) return;
    const { clientWidth: w, clientHeight: h } = box.current;
    const all = Math.min((w - PAD * 2) / shape.width, (h - TOP - PAD) / shape.height);
    const k = Math.min(1.15, Math.max(whole ? 0.25 : READABLE, all));
    const wide = shape.width * k, tall = shape.height * k;
    // Too wide to show it all: let the subject's name slide off the left before any topic does.
    const chapters = shape.placed.find(p => p.node.kind === 'chapter')?.x ?? 0;
    setView({
      k,
      x: wide <= w - PAD ? (w - wide) / 2 : Math.max(20 - chapters * k, Math.min(20, w - 20 - wide)),
      y: Math.max(TOP, TOP + (h - TOP - PAD - tall) / 2),
    });
  }, [shape]);

  // A new map starts fitted, before it is first painted.
  useLayoutEffect(() => {
    if (shape && tree && fitted.current !== tree && box.current) {
      fitted.current = tree;
      touched.current = false;
      fit();
    }
  }, [shape, tree, fit]);

  // Refit when a branch opens or the box changes size, unless they moved the map themself.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => { if (!touched.current) fit(); });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fit]);

  // The chosen part's details open over the map: slide it out from under them.
  useLayoutEffect(() => {
    const part = shape?.placed.find(p => p.node.id === selected);
    const panel = box.current?.querySelector('section');
    if (!part || !panel || !box.current) return;
    const area = box.current.getBoundingClientRect(), over = panel.getBoundingClientRect();
    const right = over.right - area.left + 24, bottom = over.bottom - area.top + 24;
    const beside = area.width - right > 200;
    setView(v => {
      const x = part.x * v.k + v.x, y = part.y * v.k + v.y;
      const covered = x < right && y < bottom && y + NODE_H * v.k > over.top - area.top;
      if (!covered && (beside || (x >= 0 && x < area.width - 80))) return v;
      touched.current = true;
      return beside ? { ...v, x: v.x + right - x } : { ...v, x: v.x + 20 - x, y: covered ? v.y + bottom - y : v.y };
    });
  }, [selected, shape]);

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    touched.current = true;
    setView(v => {
      const px = cx ?? (box.current?.clientWidth ?? 0) / 2;
      const py = cy ?? (box.current?.clientHeight ?? 0) / 2;
      const k = Math.min(2.5, Math.max(0.25, v.k * factor));
      return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
    });
  }, []);

  // Wheel zooms around the pointer (a non-passive listener, so the page doesn't scroll).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, shape]);

  const spread = () => {
    const [a, b] = [...fingers.current.values()];
    const rect = box.current?.getBoundingClientRect();
    return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2 - (rect?.left ?? 0), y: (a.y + b.y) / 2 - (rect?.top ?? 0) };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.current.size === 2) { drag.current = null; pinch.current = spread(); return; }
    }
    if ((e.target as Element).closest('[data-node]')) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
    setDragging(true);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && fingers.current.size === 2) {
      const from = pinch.current, to = spread();
      pinch.current = to;
      zoomAt(to.dist / from.dist, from.x, from.y);
      setView(v => ({ ...v, x: v.x + to.x - from.x, y: v.y + to.y - from.y }));
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) { d.moved = true; touched.current = true; }
    setView(v => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
  };
  const letGo = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    pinch.current = null;
    drag.current = null;
    setDragging(false);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (drag.current && !drag.current.moved) onTapEmpty();
    letGo(e);
  };

  return {
    box, view, dragging, zoomAt,
    showAll: () => { touched.current = false; fit(true); },
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: letGo },
  };
};
