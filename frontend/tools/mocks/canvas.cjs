// Boards and the mind map. CANVAS picks the case: full (default), failed (boards and map don't load),
// offline (saving fails), conflict (a classmate saved first), none (no boards), slow, unmapped, mapping, nonotes, stale, long.
// Uses the subject page's mocks: --mocks subject,canvas
const { MASTERY, at } = require('./base.cjs');
const OS = '0a5f1c1e-0001-4000-8000-000000000001';
const mode = process.env.CANVAS || 'full';
const down = { __status: 503, json: { detail: 'The server took too long to answer' } };
const never = () => new Promise(done => setTimeout(() => done({}), 60000));

const wave = (x, y, length) => Array.from({ length }, (_, i) => [x + i * 6, Math.round(y + Math.sin(i / 5) * 8), .5]).flat();
const note = (id, x, y, text, color, more) => ({ id, type: 'sticky', x, y, w: 200, h: 200, text, color, font: 'hand', fontSize: 18, ...more });
const photo = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#eee"/><g fill="none" stroke="#333" stroke-width="4"><circle cx="80" cy="70" r="28"/><circle cx="240" cy="70" r="28"/><rect x="60" y="150" width="44" height="44"/><rect x="220" y="150" width="44" height="44"/><path d="M80 98V150M104 172H220M240 150V98M214 80L100 154"/></g></svg>')}`;
const deadlocks = [
  { id: 't1', type: 'text', x: 80, y: 40, w: 420, h: 42, text: 'Deadlocks', color: '#1f2937', fontSize: 32, font: 'sans', bold: true },
  note('n1', 80, 120, 'Mutual exclusion\n\nOnly one process can use the resource at a time', '#fef08a'),
  note('n2', 310, 120, 'Hold and wait\n\nHolds one, asks for another', '#fbcfe8'),
  note('n3', 540, 120, 'No preemption\n\nNobody can take it away', '#bfdbfe', { font: 'sans' }),
  note('n4', 770, 120, 'Circular wait\n\nBreak this one with resource ordering', '#bbf7d0'),
  { id: 's1', type: 'stroke', tool: 'highlighter', color: '#fde047', size: 26, points: wave(13, 20, 30), x: 770, y: 230, w: 200, h: 40, pw: 200, ph: 40 },
  { id: 'p1', type: 'image', x: 120, y: 380, w: 260, h: 262, src: photo, frame: 'polaroid', caption: 'Allocation graph' },
  { id: 'a1', type: 'shape', kind: 'arrow', x: 420, y: 480, w: 150, h: 40, color: '#dc2626', size: 3, fy: true },
  { id: 'r1', type: 'shape', kind: 'rect', x: 600, y: 400, w: 340, h: 150, color: '#7c3aed', size: 3, fill: true },
  { id: 't2', type: 'text', x: 624, y: 424, w: 300, h: 90, text: "Banker's algorithm: grant only if some order still lets everyone finish", color: '#2563eb', fontSize: 22, font: 'sans' },
  { id: 's2', type: 'stroke', tool: 'pen', color: '#1f2937', size: 4, points: wave(4, 14, 50), x: 620, y: 580, w: 304, h: 28, pw: 304, ph: 28 },
];
const board = (id, title, items, days, mine = true) => ({ id, subject_id: OS, title, items, version: 3, mine, updated_at: at(-days) });
let boards = mode === 'none' ? [] : [
  board('b1', 'Chapter 7: Deadlocks', deadlocks, 0),
  board('b2', 'Chapter 5: Scheduling', [note('m1', 0, 0, 'Round robin: short quantum, more switching', '#fed7aa'), note('m2', 230, 40, 'SJF needs the future', '#ddd6fe'), { id: 'm3', type: 'image', x: 480, y: 0, w: 240, h: 240, src: photo, frame: 'circle' }], 2, false),
  board('b3', mode === 'long' ? 'Everything about page replacement, thrashing and working sets' : 'Chapter 8: Paging', [], 6),
];
const summary = ({ items, version, ...b }) => ({ ...b, item_count: items.length, preview: items.map(i => (i.type === 'image' ? { ...i, src: '' } : i)) });
const find = id => boards.find(b => b.id === id);
let conflicts = mode === 'conflict' ? 1 : 0;

const os = { ...MASTERY[0], subject_id: OS };
if (mode === 'unmapped' || mode === 'mapping') Object.assign(os, { chapters: [], has_outline: false });
if (mode === 'nonotes') Object.assign(os, { chapters: [], has_outline: false, has_notes: false, sources: [] });
if (mode === 'stale') os.outline_stale = true;
if (mode === 'stale') os.sources = [...os.sources, { id: 'd3', filename: 'Lecture 9 Virtual memory and page replacement algorithms.pdf', in_map: false }];
if (mode === 'long') os.chapters = os.chapters.map(c => ({ ...c, name: `${c.name} and everything around it in the second half`, topics: c.topics.map(t => ({ ...t, topic: `${t.topic} compared with every other approach in the textbook` })) }));

module.exports = {
  routes: {
    'GET /mastery/overview': () => (mode === 'slow' ? never() : mode === 'failed' ? down : { subjects: [os, ...MASTERY.slice(1)] }),
    'POST /mastery/*/outline': () => (mode === 'mapping' || mode === 'stale' ? never() : mode === 'unmapped' ? down : { chapters: [] }),
    'GET /workspace/boards': () => (mode === 'slow' ? never() : mode === 'failed' ? down : boards.map(summary)),
    'POST /workspace/boards': ({ body }) => { const made = board(`b${boards.length + 1}`, body.title, [], 0); boards = [...boards, made]; return made; },
    'GET /workspace/boards/*': ({ params }) => (mode === 'offline' ? down : find(params[0])),
    'GET /workspace/boards/*/version': ({ params }) => ({ version: find(params[0])?.version, waiting_notes: 0 }),
    'PATCH /workspace/boards/*': ({ params, body }) => { console.log('renamed', params[0], body.title); Object.assign(find(params[0]), body); return find(params[0]); },
    'DELETE /workspace/boards/*': ({ params }) => { console.log('deleted', params[0]); boards = boards.filter(b => b.id !== params[0]); return null; },
    'PUT /workspace/boards/*': ({ params, body }) => {
      const b = find(params[0]);
      if (conflicts) {
        conflicts--;
        Object.assign(b, { items: [...b.items, note('theirs', 1000, 120, 'Zain: ask about this in the lab', '#fed7aa')], version: b.version + 1 });
        console.log('conflict');
        return { saved: false, canvas: b };
      }
      Object.assign(b, { items: body.items, version: b.version + 1 });
      console.log('saved', params[0], body.items.length, 'items on version', body.base_version, [...new Set(body.items.map(i => i.color).filter(Boolean))].join(' '));
      return { saved: true, canvas: b };
    },
  },
};
