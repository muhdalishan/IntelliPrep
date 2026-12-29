import { useEffect, useState } from 'react';
import { INK_SIZES, InkTool, ShapeKind, Tool } from './model';
import { HIGHLIGHT_COLORS, INK_COLORS, STICKY_COLORS } from './palette';

// The pens, colours and shape a student used last, kept in this browser.

export interface Prefs {
  color: Record<InkTool | 'shape', string>;
  size: Record<InkTool, number>;
  sticky: string;
  shape: ShapeKind;
}

const KEY = 'ip_canvas_prefs';
const DEFAULTS: Prefs = {
  color: { pen: INK_COLORS[0].value, marker: INK_COLORS[1].value, highlighter: HIGHLIGHT_COLORS[0].value, shape: INK_COLORS[0].value },
  size: { pen: INK_SIZES.pen[1], marker: INK_SIZES.marker[1], highlighter: INK_SIZES.highlighter[1] },
  sticky: STICKY_COLORS[0].value,
  shape: 'rect',
};

const load = (): Prefs => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    return saved ? { ...DEFAULTS, ...saved, color: { ...DEFAULTS.color, ...saved.color }, size: { ...DEFAULTS.size, ...saved.size } } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
};

export const usePrefs = () => {
  const [prefs, setPrefs] = useState<Prefs>(load);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* storage blocked */ }
  }, [prefs]);
  return [prefs, setPrefs] as const;
};

export type SetPrefs = ReturnType<typeof usePrefs>[1];

export const isInk = (t: Tool): t is InkTool => t === 'pen' || t === 'marker' || t === 'highlighter';
export const isShapeTool = (t: Tool): t is ShapeKind => t === 'rect' || t === 'ellipse' || t === 'arrow';
