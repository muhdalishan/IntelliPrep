import React from 'react';
import type { Theme } from '../../services/theme';

// A small drawing of the dashboard. It has to show a theme that may not be the one switched on, so it
// carries that theme's colour values itself (the same ones as in styles/index.css).
const COLOURS: Record<Theme, Record<string, string>> = {
  'light': { '--ground': '239 239 239', '--panel': '255 255 255', '--ink': '32 32 32', '--tube': '40 40 40' },
  'dark': { '--ground': '25 25 25', '--panel': '32 32 32', '--ink': '242 242 242', '--tube': '46 46 46' },
};

const MENU = [[14, 34], [39, 28], [55, 22], [69, 30], [83, 24], [110, 46], [128, 46], [146, 46]];
const SUBJECTS = [{ y: 86, next: 6 }, { y: 128, next: 3 }];

export const ThemePreview: React.FC<{ theme: Theme }> = ({ theme }) => (
  <svg viewBox="0 0 320 180" className="block w-full rounded-card" style={COLOURS[theme] as React.CSSProperties} aria-hidden="true">
    <rect width="320" height="180" className="fill-ground" />
    <rect width="72" height="180" className="fill-side" />
    <rect x="7" y="34" width="58" height="14" rx="4" className="fill-rail" />
    {MENU.map(([y, width], i) => <rect key={y} x="13" y={y} width={width} height={i > 4 ? 2 : 4} rx="1" className="fill-done" opacity={i < 2 ? 1 : .55} />)}
    <rect x="88" y="14" width="222" height="34" rx="17" className="fill-tube" />
    <circle cx="106" cy="31" r="11" className="fill-here" />
    <rect x="88" y="58" width="222" height="112" rx="18" className="fill-panel" />
    {SUBJECTS.map(({ y, next }) => (
      <g key={y}>
        <rect x="102" y={y - 12} width="60" height="6" rx="3" className="fill-ink" />
        <rect x="102" y={y} width="194" height="18" rx="9" className="fill-tube" />
        {Array.from({ length: 9 }, (_, i) => (
          <circle key={i} cx={112 + i * 21.8} cy={y + 9} r={i === next ? 8 : 5} className={i < next ? 'fill-done' : i === next ? 'fill-here' : 'fill-hollow'} />
        ))}
      </g>
    ))}
  </svg>
);
