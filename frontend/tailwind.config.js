// Colours are named for what they mean, and each has a light and a dark value in styles/index.css.
const c = name => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './*.{ts,tsx}', './{components,pages,hooks,services}/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Gabarito Variable"', 'system-ui', 'sans-serif'] },
      colors: {
        ground: c('ground'), panel: c('panel'), ink: c('ink'), muted: c('muted'), line: c('line'), field: c('field'),
        tube: c('tube'), hollow: c('hollow'), soft: c('soft'), on: c('on'), done: c('done'), here: c('here'), mid: c('mid'),
        side: c('side'), rail: c('rail'), btn: c('btn'), btntext: c('btntext'), danger: c('danger'),
        // Orange dark enough to read as text or a thin ring, and a pale fill that shows on both the page and a panel.
        hereink: c('hereink'), wash: 'rgb(var(--hollow) / .12)',
      },
      borderRadius: { panel: '16px', card: '12px', item: '8px' },
      transitionTimingFunction: { settle: 'cubic-bezier(.22,1,.36,1)' },
    },
  },
};
