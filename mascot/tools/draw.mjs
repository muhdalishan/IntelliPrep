// Draws every pose of the IntelliPrep owl from one skeleton. Run: node tools/draw.mjs
// The body is the logo (192 x 216) placed at 64,72. One colour (currentColor); orange only in the eyes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const n = v => +v.toFixed(1);
const ARM = 24;

/** An eye: a circle of radius 38 cut by a straight lid. lid: -1 wide open .. 1 shut. slope in degrees. */
const eye = (cx, side, { lid = -0.72, slope = 7 }) => {
  const cy = 100, r = 38, a = side * slope * Math.PI / 180, h = lid * r, half = Math.sqrt(Math.max(1, r * r - h * h));
  const mx = cx - Math.sin(a) * h, my = cy + Math.cos(a) * h;
  const x1 = mx - Math.cos(a) * half, y1 = my - Math.sin(a) * half, x2 = mx + Math.cos(a) * half, y2 = my + Math.sin(a) * half;
  return `M${n(x1)} ${n(y1)}A${r} ${r} 0 ${h < 0 ? 1 : 0} 0 ${n(x2)} ${n(y2)}Z`;
};
/** A shut eye: a band that hangs like a lash line. */
const shut = cx => `M${cx - 34} 100A34 34 0 0 0 ${cx + 34} 100H${cx + 23}A23 23 0 0 1 ${cx - 23} 100Z`;

/** A raised hand at x,y: a simple mitten. angle is where it points (0 = up). thumb: 1 right, -1 left. */
const hand = (x, y, angle, thumb = 1) => {
  const to = (deg, len) => { const t = (angle + deg) * Math.PI / 180; return `${n(x + Math.sin(t) * len)} ${n(y - Math.cos(t) * len)}`; };
  return `<path stroke-width="36" d="M${to(0, 6)}L${to(0, 21)}"/><path stroke-width="15" d="M${to(0, 2)}L${to(74 * thumb, 26)}"/>`;
};

const REST_L = 'M62 214C42 226 36 250 41 274', REST_R = 'M256 214C278 226 284 250 279 274';

const UP_R = 'M250 212C292 204 304 160 300 112', UP_L = 'M62 212C28 204 16 160 20 112';
const POSES = {
  // l, r: the arms; hl, hr: an open hand at the end of one
  idle: { l: REST_L, r: REST_R },
  hello: { l: REST_L, r: UP_R, hr: [299, 104, 8, -1], look: [4, -3], lid: -0.76, slope: 4, tilt: -3 },
  talking: { l: REST_L, r: 'M250 214C274 228 288 218 292 196', hr: [293, 188, 18, -1], beak: 'open', look: [-4, 0] },
  listening: { l: REST_L, r: 'M250 208C296 204 302 160 284 134', hr: [280, 128, -34, 1], tilt: -7, look: [8, -2], lid: -0.74, slope: 8 },
  thinking: { l: REST_L, r: 'M250 210C304 196 304 122 262 104', look: [9, -11], lid: -0.7, slope: 10, tilt: 3 },
  celebrating: { l: UP_L, r: UP_R, hl: [21, 104, -8, 1], hr: [299, 104, 8, -1], beak: 'open', look: [0, -4], lid: -0.95, slope: 0, up: 8 },
  pointing: { l: 'M62 208C52 211 44 208 34 204', point: true, r: REST_R, look: [-11, 0], lid: -0.76 },
  reading: { book: true, look: [0, 10], lid: -0.42, slope: 5 },
  asleep: { l: REST_L, r: REST_R, shut: true, tilt: 5, down: 6 },
  oops: { l: 'M62 214C44 226 32 216 28 196', r: 'M250 214C276 226 288 216 292 196', hl: [27, 188, -20, 1], hr: [293, 188, 20, -1], slope: -17, look: [0, 3], lid: -0.52 },
};

const draw = (name, p) => {
  const eyes = p.shut ? shut(50) + shut(142) : eye(50, 1, p) + eye(142, -1, p);
  const beak = p.beak === 'open' ? 'M96 122L114 146L96 154L78 146ZM80 154L96 161L112 154L96 182Z' : 'M96 124L114 151L96 178L78 151Z';
  const [dx, dy] = p.look ?? [0, 0];
  const pupil = p.shut ? '' : [50, 142].map(cx => `<circle cx="${cx + dx}" cy="${106 + dy}" r="19"/><circle cx="${cx + dx * 1.25}" cy="${106 + dy * 1.25}" r="8.5" fill="#191919"/>`).join('');
  const dyBody = (p.down ?? 0) - (p.up ?? 0);
  const turn = p.tilt ? ` rotate(${p.tilt} 96 216)` : '';
  const head = `translate(64 ${72 + dyBody})${turn}`;
  const arm = (cls, d, h) => d ? `<g class="${cls}"><path d="${d}"/>${h ? hand(...h) : ''}</g>` : '';
  const cut = p.front ? `<path d="${p.front}" fill="none" stroke="#000" stroke-width="${ARM + 20}" stroke-linecap="round"/>` : p.book ? '<path d="M160 246L92 226V304L160 324L228 304V226Z" stroke="#000" stroke-width="22" stroke-linejoin="round"/>' : '';
  const mask = cut ? `<mask id="cut-${name}" maskUnits="userSpaceOnUse" x="0" y="0" width="320" height="360"><path fill="#fff" d="M0 0H320V360H0Z"/>${cut}</mask>` : '';
  const book = p.book ? '<g class="owl-prop" fill="currentColor"><path d="M92 226L154 244V324L92 306ZM228 226L166 244V324L228 306Z"/></g><g class="owl-arms" fill="none" stroke="currentColor" stroke-width="24" stroke-linecap="round"><path d="M66 210C34 224 34 266 76 270M254 210C286 224 286 266 244 270"/></g>' : '';
  const finger = p.point ? '<path stroke-width="15" d="M34 204L-2 193"/><path stroke-width="13" d="M34 202L35 182"/>' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 44 360 312">${mask}
<g class="owl-arms" fill="none" stroke="currentColor" stroke-width="${ARM}" stroke-linecap="round" stroke-linejoin="round">${arm('owl-arm-l', p.l, p.hl)}${finger}${arm('owl-arm-r', p.r, p.hr)}</g>
<path class="owl-legs" fill="none" stroke="currentColor" stroke-width="20" d="M126 270V344H104M194 270V344H216"/>
<g${mask ? ` mask="url(#cut-${name})"` : ''}><g class="owl-body" transform="${head}"><path fill="currentColor" fill-rule="evenodd" d="M0 0L96 48L192 0V120A96 96 0 0 1 96 216H0Z${eyes}${beak}"/>${pupil ? `<g class="owl-pupils" fill="#FE946A">${pupil}</g>` : ''}</g></g>
${p.front ? `<path class="owl-arm-front" fill="none" stroke="currentColor" stroke-width="${ARM}" stroke-linecap="round" d="${p.front}"/>` : ''}${book}</svg>
`;
};

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'owl');
mkdirSync(out, { recursive: true });
for (const [name, pose] of Object.entries(POSES)) writeFileSync(join(out, `${name}.svg`), draw(name, pose).replace(/\n(?=.)/g, ''));
