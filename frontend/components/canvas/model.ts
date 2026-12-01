import { getStroke } from 'perfect-freehand';

// The board's items, all in "world" coordinates (pixels at 100% zoom). Items are drawn in list
// order, so the last one is on top. Every item has a box (x, y, w, h); ink keeps its points
// relative to the box it was drawn in (pw × ph) and stretches with the box when resized.

export type FontStyle = 'sans' | 'hand';
export type Frame = 'none' | 'rounded' | 'polaroid' | 'tape' | 'circle';
export type InkTool = 'pen' | 'marker' | 'highlighter';
export type ShapeKind = 'rect' | 'ellipse' | 'arrow';

interface Box {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StickyItem extends Box { type: 'sticky'; text: string; color: string; font?: FontStyle; fontSize?: number }
export interface TextItem extends Box { type: 'text'; text: string; color: string; font?: FontStyle; fontSize: number; bold?: boolean }
export interface ImageItem extends Box { type: 'image'; src: string; frame: Frame; caption?: string }
export interface StrokeItem extends Box { type: 'stroke'; tool: InkTool; color: string; size: number; points: number[]; pw: number; ph: number }
export interface ShapeItem extends Box { type: 'shape'; kind: ShapeKind; color: string; fill?: boolean; size: number; fx?: boolean; fy?: boolean }

export type Item = StickyItem | TextItem | ImageItem | StrokeItem | ShapeItem;

export type Tool =
  | 'select' | 'hand'
  | 'pen' | 'marker' | 'highlighter' | 'eraser'
  | 'sticky' | 'text'
  | 'rect' | 'ellipse' | 'arrow';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Camera { x: number; y: number; z: number }

// Palettes ------------------------------------------------------------------------------------

export const STICKY_COLORS = [
  { value: '#fef08a', name: 'Yellow' },
  { value: '#fed7aa', name: 'Orange' },
  { value: '#fbcfe8', name: 'Pink' },
  { value: '#ddd6fe', name: 'Violet' },
  { value: '#bfdbfe', name: 'Blue' },
  { value: '#bbf7d0', name: 'Green' },
  { value: '#f5f5f4', name: 'Paper' },
];

export const INK_COLORS = [
  { value: '#1f2937', name: 'Black' },
  { value: '#2563eb', name: 'Blue' },
  { value: '#dc2626', name: 'Red' },
  { value: '#16a34a', name: 'Green' },
  { value: '#7c3aed', name: 'Purple' },
  { value: '#ea580c', name: 'Orange' },
];

export const HIGHLIGHT_COLORS = [
  { value: '#fde047', name: 'Yellow' },
  { value: '#86efac', name: 'Green' },
  { value: '#f9a8d4', name: 'Pink' },
  { value: '#93c5fd', name: 'Blue' },
  { value: '#fdba74', name: 'Orange' },
];

export const INK_SIZES: Record<InkTool, number[]> = {
  pen: [2, 4, 7],
  marker: [8, 13, 20],
  highlighter: [16, 26, 38],
};

export const TEXT_SIZES = [16, 22, 32, 48];
export const STICKY_TEXT_SIZES = [15, 18, 24, 32];

export const FRAMES: { value: Frame; name: string }[] = [
  { value: 'none', name: 'No frame' },
  { value: 'rounded', name: 'Rounded' },
  { value: 'polaroid', name: 'Polaroid' },
  { value: 'tape', name: 'Taped' },
  { value: 'circle', name: 'Circle' },
];

// Helpers ---------------------------------------------------------------------------------------

export const newId = () =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`).slice(0, 36);

export const round = (n: number) => Math.round(n * 10) / 10;

export const unionRect = (rects: Rect[]): Rect | null => {
  if (!rects.length) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const r of rects) {
    x1 = Math.min(x1, r.x); y1 = Math.min(y1, r.y);
    x2 = Math.max(x2, r.x + r.w); y2 = Math.max(y2, r.y + r.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
};

export const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** A rectangle from two corner points, whichever way it was dragged. */
export const rectFrom = (a: { x: number; y: number }, b: { x: number; y: number }): Rect => ({
  x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y),
});

// Ink -----------------------------------------------------------------------------------------

const strokeOptions = (tool: InkTool, size: number, simulatePressure: boolean) => {
  if (tool === 'highlighter') return { size, thinning: 0, smoothing: 0.7, streamline: 0.65, simulatePressure: false };
  if (tool === 'marker') return { size, thinning: 0.15, smoothing: 0.6, streamline: 0.55, simulatePressure };
  return { size, thinning: 0.6, smoothing: 0.5, streamline: 0.5, simulatePressure };
};

const mid = (a: number, b: number) => (a + b) / 2;

/** The outline of a freehand stroke as an SVG path (filled, not stroked). */
export const inkPath = (points: number[], tool: InkTool, size: number, last = true): string => {
  const input: [number, number, number][] = [];
  let pressured = false;
  for (let i = 0; i + 2 < points.length + 1; i += 3) {
    input.push([points[i], points[i + 1], points[i + 2] ?? 0.5]);
    if (points[i + 2] !== 0.5) pressured = true;
  }
  if (!input.length) return '';
  const outline = getStroke(input, { ...strokeOptions(tool, size, !pressured), last });
  if (outline.length < 4) {
    // A dot: a small circle where the pen touched.
    const [x, y] = input[0];
    const r = size / 2;
    return `M${x - r},${y} a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 ${-r * 2},0`;
  }
  let a = outline[0], b = outline[1];
  const c = outline[2];
  let d = `M${a[0].toFixed(1)},${a[1].toFixed(1)} Q${b[0].toFixed(1)},${b[1].toFixed(1)} ${mid(b[0], c[0]).toFixed(1)},${mid(b[1], c[1]).toFixed(1)} T`;
  for (let i = 2; i < outline.length - 1; i++) {
    a = outline[i]; b = outline[i + 1];
    d += `${mid(a[0], b[0]).toFixed(1)},${mid(a[1], b[1]).toFixed(1)} `;
  }
  return `${d}Z`;
};

/** Turns raw world points [x, y, pressure, …] into a stroke item boxed around them. */
export const makeStroke = (raw: number[], tool: InkTool, color: string, size: number): StrokeItem | null => {
  if (raw.length < 3) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let i = 0; i < raw.length; i += 3) {
    x1 = Math.min(x1, raw[i]); y1 = Math.min(y1, raw[i + 1]);
    x2 = Math.max(x2, raw[i]); y2 = Math.max(y2, raw[i + 1]);
  }
  const pad = size;
  const x = x1 - pad, y = y1 - pad;
  const w = x2 - x1 + pad * 2, h = y2 - y1 + pad * 2;
  const points: number[] = [];
  for (let i = 0; i < raw.length; i += 3) points.push(round(raw[i] - x), round(raw[i + 1] - y), round(raw[i + 2]));
  return { id: newId(), type: 'stroke', tool, color, size, points, x: round(x), y: round(y), w: round(w), h: round(h), pw: round(w), ph: round(h) };
};

const segmentDistance = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

/** Whether the eraser (a circle at world point p) touches a stroke's ink. */
export const strokeHit = (s: StrokeItem, px: number, py: number, radius: number) => {
  if (px < s.x - radius || py < s.y - radius || px > s.x + s.w + radius || py > s.y + s.h + radius) return false;
  const sx = s.w / s.pw, sy = s.h / s.ph;
  const reach = radius + (s.size * Math.min(sx, sy)) / 2;
  const n = s.points.length;
  if (n <= 3) return Math.hypot(px - (s.x + s.points[0] * sx), py - (s.y + s.points[1] * sy)) <= reach;
  for (let i = 0; i + 5 < n; i += 3) {
    const d = segmentDistance(px, py, s.x + s.points[i] * sx, s.y + s.points[i + 1] * sy, s.x + s.points[i + 3] * sx, s.y + s.points[i + 4] * sy);
    if (d <= reach) return true;
  }
  return false;
};

// Pictures --------------------------------------------------------------------------------------

const MAX_SIDE = 1600;
const MAX_BYTES = 1_200_000;

const readAsDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** Shrinks a picture for the board (longest side 1600px). Keeps transparency for PNGs. */
export const preparePicture = async (file: Blob): Promise<{ src: string; width: number; height: number }> => {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That file isn't a picture we can open."));
      el.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error("Couldn't read that picture.");
    ctx.drawImage(img, 0, 0, width, height);
    let src = file.type === 'image/png' ? canvas.toDataURL('image/png') : '';
    if (!src || src.length > MAX_BYTES) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      src = canvas.toDataURL('image/jpeg', 0.85);
      if (src.length > MAX_BYTES) src = canvas.toDataURL('image/jpeg', 0.7);
    }
    if (src.length > MAX_BYTES * 1.5) throw new Error('That picture is too large for the board.');
    return { src, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
};

export { readAsDataUrl };

// Old board notes -------------------------------------------------------------------------------

const NOTE_HEX: Record<string, string> = {
  'bg-yellow-200': '#fef08a', 'bg-orange-200': '#fed7aa', 'bg-pink-200': '#fbcfe8', 'bg-violet-200': '#ddd6fe',
  'bg-blue-200': '#bfdbfe', 'bg-green-200': '#bbf7d0', 'bg-stone-100': '#f5f5f4',
};

/** A sticky note from the old board (or one Nova added) as a canvas sticky. */
export const fromOldNote = (note: { id: string; x: number; y: number; content: string; color: string; w?: number; h?: number }): StickyItem => ({
  id: note.id.slice(0, 64), type: 'sticky', x: note.x, y: note.y, w: note.w ?? 200, h: note.h ?? 200,
  text: note.content, color: NOTE_HEX[note.color] ?? note.color ?? '#fef08a',
});

/** Merges a newer board from the server with this browser's unsaved changes. */
export const mergeBoards = (base: Item[], local: Item[], server: Item[]): Item[] => {
  const baseById = new Map(base.map(i => [i.id, JSON.stringify(i)]));
  const localIds = new Set(local.map(i => i.id));
  const deletedHere = new Set(base.filter(i => !localIds.has(i.id)).map(i => i.id));
  const changedHere = new Map(local.filter(i => baseById.get(i.id) !== JSON.stringify(i)).map(i => [i.id, i]));
  const merged = server.filter(i => !deletedHere.has(i.id)).map(i => changedHere.get(i.id) ?? i);
  const present = new Set(merged.map(i => i.id));
  for (const item of changedHere.values()) if (!present.has(item.id)) merged.push(item);
  return merged;
};
