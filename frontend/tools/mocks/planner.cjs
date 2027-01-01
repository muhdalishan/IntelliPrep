// The planner and My progress. PLAN picks the student: full (default), new (no subjects), empty (no
// tasks, nothing tested), failed, savefails, slow, long, unmapped (notes whose chapters aren't mapped yet).
const { SUBJECTS, MASTERY, at } = require('./base.cjs');
const mode = process.env.PLAN || 'full';

// The app only treats UUIDs as account subjects.
const uuid = id => ({ 's-os': '0a5f1c1e-0001-4000-8000-000000000001', 's-db': '0a5f1c1e-0002-4000-8000-000000000002', 's-la': '0a5f1c1e-0003-4000-8000-000000000003', 's-se': '0a5f1c1e-0004-4000-8000-000000000004' })[id];
const failed = { __status: 503, json: { detail: 'The database is unavailable' } };
const answer = value => mode === 'failed' ? failed : mode === 'slow' ? new Promise(done => setTimeout(done, 20000, value)) : value;

let subjects = mode === 'new' ? [] : SUBJECTS.map(s => ({ ...s, id: uuid(s.id) }));
let mastery = mode === 'new' ? [] : MASTERY.map(m => ({ ...m, subject_id: uuid(m.subject_id), profile: { ...m.profile, summary: `You've answered ${m.profile.answered} questions and got 72% right. ${m.profile.summary}` } }));
const blank = m => ({ ...m, readiness: 0, counts: { strong: 0, good: 0, shaky: 0, weak: 0, untested: 0 }, chapters: [], pathway: [], profile: { ...m.profile, answered: 0, accuracy: 0, accuracy_this_week: null, accuracy_last_week: null, fixed: [], summary: 'No answers yet. Take a quiz to see where you stand.' } });
if (mode === 'empty') mastery = mastery.map((m, i) => i ? { ...m, readiness: 0, counts: { strong: 0, good: 0, shaky: 0, weak: 0, untested: m.chapters.flatMap(c => c.topics).length }, chapters: m.chapters.map(c => ({ ...c, status: 'untested', score: 0, tested: 0, topics: c.topics.map(t => ({ ...t, status: 'untested', attempts: 0, correct: 0, last_seen: null, fixed: false })) })), pathway: [{ kind: 'try', title: `Try ${m.chapters[0].name}`, reason: 'Not tested yet', topic: null, chapter: m.chapters[0].name }], profile: blank(m).profile } : { ...blank(m), has_notes: false, has_outline: false });
if (mode === 'unmapped') mastery = mastery.map((m, i) => i ? { ...m, outline_stale: true } : { ...blank(m), has_outline: false });
if (mode === 'long') {
  const name = 'Distributed Operating Systems and Advanced Concurrent Programming Laboratory';
  subjects = subjects.concat(['Probability and Statistics for Computer Science', 'Technical and Business Writing', 'Computer Networks'].map((n, i) => ({ ...subjects[1], id: `0a5f1c1e-001${i}-4000-8000-000000000001`, name: n }))).map((s, i) => i ? s : { ...s, name });
  mastery = mastery.map((m, i) => i ? m : { ...m, name, readiness: 1, chapters: m.chapters.map((c, k) => k ? c : { ...c, name: 'Two-phase commit, three-phase commit and what happens when the coordinator fails', topics: Array.from({ length: 24 }, (_, n) => ({ ...c.topics[n % 3], topic: `${n + 1}. ${n % 2 ? 'Lamport clocks' : 'Causal ordering of messages across unreliable partially synchronous networks'}`, status: ['weak', 'strong', 'shaky'][n % 3] })) }) });
}

const [os, db, la, se] = subjects.map(s => s.id);
const [exam, homework] = [{ name: 'Exam', color: 'orange' }, { name: 'Homework', color: 'blue' }];
const TAGS = { 0: [exam], 2: [exam, { name: 'Past papers', color: 'violet' }], 3: [homework], 6: [homework], 8: [exam] };
let tasks = ['new', 'empty'].includes(mode) ? [] : [
  [os, 'Redo the banker’s algorithm by hand', 'todo'], [os, 'Summarise page replacement', 'todo'], [db, 'Practise BCNF on past paper questions', 'todo'], [la, 'Eigenvalue worksheet, questions 1 to 8', 'todo'], [se, 'Draw the sequence diagram for checkout', 'todo'],
  [os, 'Deadlock conditions with one example each', 'learning'], [db, 'Write five joins without looking', 'learning'], [la, 'Determinants of 3 by 3 matrices', 'learning'],
  [os, 'Round robin Gantt charts', 'practiced'], [db, 'ER diagram for the library case', 'practiced'],
  [os, 'Process states', 'mastered'], [os, 'Threads and processes', 'mastered'], [db, 'Primary and foreign keys', 'mastered'],
].map(([subject_id, title, status], i) => ({ id: `t${i}`, subject_id, title, status, tags: TAGS[i] ?? [], created_by: 'u-ali' }));
if (mode === 'long') tasks[0].title = 'Read the whole of chapter 14 again, then explain two-phase locking, deadlock_detection_with_wait_for_graphs_and_timeouts and recovery in your own words before Thursday’s lab';

const boards = [
  { id: 'b1', subject_id: null, title: 'Exam week', item_count: 2, mine: true, updated_at: at(-1), preview: [{ id: 'i1', type: 'sticky', x: 100, y: 100, w: 200, h: 200, text: 'OS first, then DB', color: '#fef08a', font: 'hand', fontSize: 18 }, { id: 'i2', type: 'sticky', x: 340, y: 130, w: 200, h: 200, text: 'Past papers 2022 to 2024', color: '#fef08a', font: 'hand', fontSize: 18 }] },
  { id: 'b2', subject_id: null, title: 'Chapter 1', item_count: 0, mine: true, updated_at: at(-4), preview: [] },
];

module.exports = {
  routes: {
    'GET /workspace/subjects': () => answer(subjects),
    'GET /mastery/overview': () => answer({ subjects: mastery }),
    'POST /mastery/*/outline': async ({ params }) => {
      if (mode === 'savefails') return failed;
      await new Promise(done => setTimeout(done, mode === 'unmapped' ? 4000 : 800));
      mastery = mastery.map(m => m.subject_id === params[0] ? { ...m, has_outline: true, outline_stale: false } : m);
      return { chapters: [] };
    },
    'GET /workspace/tasks': () => answer(tasks),
    'POST /workspace/subjects/*/tasks': ({ params, body }) => {
      if (mode === 'savefails') return failed;
      const made = { id: `n${tasks.length}`, subject_id: params[0], created_by: 'u-ali', ...body };
      tasks = [...tasks, made];
      return made;
    },
    'PATCH /workspace/tasks/*': ({ params, body }) => {
      if (mode === 'savefails') return failed;
      console.log('saved', params[0], JSON.stringify(body));
      tasks = tasks.map(t => t.id === params[0] ? { ...t, ...body } : t);
      return tasks.find(t => t.id === params[0]);
    },
    'DELETE /workspace/tasks/*': ({ params }) => { console.log('deleted', params[0]); tasks = tasks.filter(t => t.id !== params[0]); return null; },
    'GET /workspace/boards': () => answer(boards),
    'GET /workspace/boards/*': ({ params }) => ({ ...boards.find(b => b.id === params[0]), items: boards.find(b => b.id === params[0])?.preview ?? [], version: 1 }),
    'GET /groups': [],
    'GET /notifications/inbox': [],
    'GET /admin/access': { admin: false },
  },
};
