import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, clamp, Item, Point, unionRect } from './model';

// Where the student is looking: pan and zoom, like a map.

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;

/** Below this width the board's tools fold into two rows. */
const NARROW = 640;
/** Room the tools take at the top of the board. */
export const toolsHeight = (width: number) => (width < NARROW ? 124 : 80);

export const useCamera = (expanded: boolean) => {
  const [cam, setCam] = useState<Camera>({ x: 0, y: 0, z: 1 });
  const camRef = useRef(cam);
  camRef.current = cam;
  const viewport = useRef<HTMLDivElement>(null);

  const screenPoint = (e: { clientX: number; clientY: number }): Point => {
    const r = viewport.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };
  const toWorld = (p: Point, c: Camera = camRef.current): Point => ({ x: (p.x - c.x) / c.z, y: (p.y - c.y) / c.z });
  const middle = (): Point => {
    const r = viewport.current?.getBoundingClientRect();
    return { x: (r?.width ?? 800) / 2, y: (r?.height ?? 600) / 2 };
  };
  const viewCenter = () => toWorld(middle());

  const zoomAt = useCallback((sx: number, sy: number, factor: number) => {
    setCam(c => {
      const z = clamp(c.z * factor, MIN_ZOOM, MAX_ZOOM);
      const wx = (sx - c.x) / c.z, wy = (sy - c.y) / c.z;
      return { x: sx - wx * z, y: sy - wy * z, z };
    });
  }, []);
  const zoomBy = (factor: number) => { const m = middle(); zoomAt(m.x, m.y, factor); };
  const zoomReset = () => zoomBy(1 / camRef.current.z);

  const fit = useCallback((list: Item[]) => {
    const r = viewport.current?.getBoundingClientRect();
    if (!r) return;
    const b = unionRect(list.map(i => ({ x: i.x, y: i.y, w: i.w, h: i.h })));
    if (!b) { setCam({ x: r.width / 2 - 400, y: r.height / 2 - 300, z: 1 }); return; }
    const top = toolsHeight(r.width), bottom = 72, side = r.width < NARROW ? 24 : 60;
    const z = clamp(Math.min((r.width - side * 2) / Math.max(b.w, 1), (r.height - top - bottom) / Math.max(b.h, 1), 1), MIN_ZOOM, MAX_ZOOM);
    setCam({ x: r.width / 2 - (b.x + b.w / 2) * z, y: (top + r.height - bottom) / 2 - (b.y + b.h / 2) * z, z });
  }, []);

  // Wheel: scroll to pan, pinch (or Ctrl + scroll) to zoom.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = screenPoint(e);
      if (e.ctrlKey || e.metaKey) zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.01));
      else setCam(c => ({ ...c, x: c.x - (e.shiftKey ? e.deltaY : e.deltaX), y: c.y - (e.shiftKey ? 0 : e.deltaY) }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, expanded]);

  return { cam, camRef, setCam, viewport, screenPoint, toWorld, viewCenter, zoomAt, zoomBy, zoomReset, fit };
};

export type BoardCamera = ReturnType<typeof useCamera>;
