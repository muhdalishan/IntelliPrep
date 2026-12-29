import type { CSSProperties } from 'react';

// The colours a student can use on a board. `value` is what is saved, and it never changes: boards
// are shared with older versions of the site. `shown` is the quieter colour it is drawn in here.

interface Colour { value: string; shown: string; name: string }

export const STICKY_COLORS: Colour[] = [
  { value: '#fef08a', shown: '#f2e6ae', name: 'Yellow' },
  { value: '#fed7aa', shown: '#f3d3b8', name: 'Orange' },
  { value: '#bfdbfe', shown: '#cddbe8', name: 'Blue' },
  { value: '#bbf7d0', shown: '#d0e1cc', name: 'Green' },
  { value: '#f5f5f4', shown: '#f7f7f7', name: 'Paper' },
];

export const INK_COLORS: Colour[] = [
  { value: '#1f2937', shown: '#282828', name: 'Black' },
  { value: '#2563eb', shown: '#3a659f', name: 'Blue' },
  { value: '#dc2626', shown: '#b23a35', name: 'Red' },
  { value: '#16a34a', shown: '#3d7a50', name: 'Green' },
  { value: '#ea580c', shown: '#c4622f', name: 'Orange' },
];

export const HIGHLIGHT_COLORS: Colour[] = [
  { value: '#fde047', shown: '#efd24a', name: 'Yellow' },
  { value: '#86efac', shown: '#94c79a', name: 'Green' },
  { value: '#93c5fd', shown: '#94bade', name: 'Blue' },
  { value: '#fdba74', shown: '#f2ab77', name: 'Orange' },
];

// No longer offered, still on saved boards.
const RETIRED: [string, string][] = [
  ['#fbcfe8', '#ead1d8'], ['#ddd6fe', '#d9d4e4'], ['#7c3aed', '#6a5a98'], ['#f9a8d4', '#dfa9bb'],
];

const SHOWN = new Map([...[...STICKY_COLORS, ...INK_COLORS, ...HIGHLIGHT_COLORS].map(c => [c.value, c.shown] as [string, string]), ...RETIRED]);

/** How a saved colour is drawn. Colours we don't know are drawn as they are. */
export const shown = (value: string) => SHOWN.get(value) ?? value;

// The board is paper in both themes, only dimmer in the dark, so ink on it reads the same for everyone.
export const PAPER = { light: { page: '#ffffff', dot: '#d9d9d9' }, dark: { page: '#dedede', dot: '#bdbdbd' } };
export const PAPER_INK = '#282828';
export const PHOTO = '#ffffff';

/** A sheet of dotted paper, for a board and for the sketch of one. */
export const paper = (theme: keyof typeof PAPER, gap: number, dot = 1.1): CSSProperties => ({
  backgroundColor: PAPER[theme].page,
  backgroundImage: `radial-gradient(circle, ${PAPER[theme].dot} ${dot}px, transparent ${dot + 0.1}px)`,
  backgroundSize: `${gap}px ${gap}px`,
});

// The site has no handwriting font of its own, so this uses the one the device has.
export const HAND_FONT = 'Caveat, "Ink Free", "Bradley Hand", Noteworthy, "Segoe Print", cursive';
