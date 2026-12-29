// Study groups: /groups and /groups/g-os. GROUPS=empty (no groups), failed (nothing loads), many (long names,
// more groups), new (an open group without messages) or nomeet (meetings not set up) shows those states.
const { SUBJECTS, day, at } = require('./base.cjs');
const mode = process.env.GROUPS ?? '';
const fail = { __status: 503, json: { detail: 'The server is busy. Try again in a minute.' } };
const minutes = (iso, n) => new Date(new Date(iso).getTime() + n * 6e4).toISOString();
const LONG = 'BSCS 7th semester Operating Systems and Computer Architecture revision, section B';

const person = (user_id, full_name, role = 'member') => ({ user_id, full_name, avatar_url: null, role, joined_at: at(-20) });
const MEMBERS = [person('u-ali', 'Ali Raza', 'lead'), person('u-sara', 'Sara Khan'), person('u-hamza', 'Hamza Tariq'), person('u-zain', 'Zainab Muhammad Abdul Rehman Siddiqui'), person('u-bilal', 'Bilal Ahmed')];

const list = [
  { id: 'g-os', name: mode === 'many' ? LONG : 'OS finals, section B', invite_code: '7F3A9C21', role: 'lead', member_count: 5, subject_count: 2 },
  { id: 'g-db', name: 'Database project', invite_code: '1B77E0D4', role: 'member', member_count: 3, subject_count: 1 },
  { id: 'g-la', name: 'Linear Algebra with Sir Kamran', invite_code: '90CC12AF', role: 'member', member_count: 12, subject_count: 0 },
  ...(mode === 'many' ? ['Software Engineering viva', 'Calculus II retake', 'Data Structures lab group', 'Final year project ideas', 'Networks', 'Discrete Maths', 'Compiler Construction', 'Artificial Intelligence, morning batch'].map((name, i) => ({ id: `g-${i}`, name, invite_code: 'AAAA1111', role: 'member', member_count: i + 1, subject_count: i % 3 })) : []),
];
const shared = (id, name, exam_date, by, by_name) => ({ id, name, exam_date, shared_by: by, shared_by_name: by_name });
let subjects = [shared('s-os', 'Operating Systems', day(9), 'u-ali', 'Ali Raza'), shared('s-se', 'Software Engineering', null, 'u-sara', 'Sara Khan')];
let members = MEMBERS;
const detail = id => { const g = list.find(x => x.id === id) ?? list[0]; return { id: g.id, name: g.name, invite_code: g.invite_code, role: g.role, members, subjects }; };

const QUIZ = { kind: 'quiz', title: 'Deadlocks and the Banker\'s algorithm', subject: 'Operating Systems', questions: [
  { question: 'Which condition is broken by making every process ask for all its resources at once?', options: ['Mutual exclusion', 'Hold and wait', 'No preemption', 'Circular wait'], correct_index: 1, explanation: 'A process that gets everything at the start never holds one resource while waiting for another.', topic: 'Deadlocks' },
  { question: 'With a good hash function, how long does looking up a page in an inverted page table take on average?', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], correct_index: 0, explanation: 'Hashing goes straight to the entry, whatever the number of frames.', topic: 'Paging' },
  { question: 'What does it mean for a system to be in a safe state?', options: ['No process is waiting', 'There is an order in which every process can finish', 'All resources are free', 'Deadlock has been detected and removed'], correct_index: 1, explanation: 'A safe sequence lets each process get its maximum need, finish and give everything back.', topic: 'Banker\'s algorithm' },
] };
const DECK = { kind: 'deck', title: 'Scheduling terms', subject: 'Operating Systems', cards: [{ front: 'What is the convoy effect?', back: 'Short processes wait behind one long process under first come, first served, so the average waiting time grows' }, { front: 'Define turnaround time', back: 'The time from when a process arrives to when it finishes' }, { front: 'What does a very long time slice turn round robin into?', back: 'First come, first served' }] };
const SUMMARY = { kind: 'summary', title: 'Paging and segmentation', subject: 'Operating Systems', cites_pages: true, content: '# Paging\nMemory is split into fixed frames and each process into pages of the same size (p. 12).\n- No external fragmentation\n- The last page of a process is often part empty\n\n# Segmentation\nMemory is split by meaning: code, stack and data, each with its own length (p. 19).\n- Easy to share and protect\n- Leaves holes between segments' };
const file = (id, filename, content_type, size_bytes, more = {}) => ({ id, filename, content_type, size_bytes, ...more });
const d1 = at(-1, 20), d0 = at(0, 9);
const message = (id, user_id, body, created_at, more = {}) => ({ id, user_id, author: MEMBERS.find(m => m.user_id === user_id).full_name, body, created_at, attachments: [], resource: null, reply_to: null, reactions: [], ...more });
let messages = mode === 'new' ? [] : [
  message(1, 'u-sara', 'Sir said deadlocks and paging will both be in the paper', d1),
  message(2, 'u-sara', 'I made a quiz from his handout', minutes(d1, 1), { resource: QUIZ, reactions: [{ emoji: '🙏', user_ids: ['u-ali', 'u-hamza', 'u-bilal'] }] }),
  message(3, 'u-ali', 'Got 2 of 3. The safe state one is tricky, here is how I think about it: if there is any order in which everyone can finish, the state is safe', minutes(d1, 14)),
  message(4, 'u-ali', 'Slides from Monday', minutes(d1, 15), { attachments: [file('f-pdf', 'Lecture 9 - Deadlock avoidance and the Bankers algorithm.pdf', 'application/pdf', 2_480_000)] }),
  message(5, 'u-hamza', '', minutes(d1, 31), { attachments: [file('f-voice', 'Voice note 20.31.webm', 'audio/webm', 184_000, { transcript: 'Can someone explain why the Banker\'s algorithm needs the maximum need up front? I keep mixing it up with detection.', transcript_status: 'done' })] }),
  message(6, 'u-zain', 'It has to pretend to grant the request first, so it needs to know the worst case', d0, { reply_to: { id: 5, author: 'Hamza Tariq', excerpt: 'Voice note 20.31.webm' }, reactions: [{ emoji: '✅', user_ids: ['u-hamza'] }] }),
  message(7, 'u-zain', '', minutes(d0, 1), { attachments: [file('f-img', 'Whiteboard.jpg', 'image/jpeg', 640_000)] }),
  message(8, 'u-ali', 'That makes sense now', minutes(d0, 9), { reply_to: { id: 6, author: 'Zainab Muhammad Abdul Rehman Siddiqui', excerpt: 'It has to pretend to grant the request first, so it needs to know the worst case' } }),
  message(9, 'u-ali', '', minutes(d0, 10), { resource: DECK }),
  message(10, 'u-bilal', 'Library at 4? https://example.edu/library/rooms/booking?floor=2&room=study-pod-7&date=2026-12-27', minutes(d0, 25)),
];
let next = 11;
const mine = (body, more) => { const m = message(next++, 'u-ali', body, new Date().toISOString(), more); messages = [...messages, m]; return m; };
const shareables = mode === 'new' ? [] : [
  { kind: 'quiz', id: 'x1', title: QUIZ.title, subject_name: 'Operating Systems', detail: '3 questions', created_at: at(-1) },
  { kind: 'document', id: 'x2', title: 'Deadlocks handout.pdf', subject_name: 'Operating Systems', detail: '14 pages', created_at: at(-2) },
  { kind: 'deck', id: 'x3', title: 'SQL joins with worked examples from the 2023 and 2024 past papers', subject_name: 'Database Systems', detail: '22 cards', created_at: at(-4) },
  { kind: 'summary', id: 'x4', title: 'Eigenvalues', subject_name: 'Linear Algebra', detail: 'Summary', created_at: at(-6) },
];
const or = value => (mode === 'failed' ? fail : value);

module.exports = { SUMMARY, routes: {
  'GET /groups': () => or(mode === 'empty' ? [] : list),
  'POST /groups': ({ body }) => { list.push({ id: 'g-new', name: body.name, invite_code: 'C0FFEE12', role: 'lead', member_count: 1, subject_count: 0 }); return detail('g-new'); },
  'POST /groups/join': ({ body }) => (body.invite_code === '1B77E0D4' ? detail('g-db') : { __status: 404, json: { detail: 'No group has that code. Check it with whoever invited you.' } }),
  'GET /groups/meeting/status': { enabled: mode !== 'nomeet' },
  'GET /groups/*': ({ params }) => or(detail(params[0])),
  'GET /groups/*/messages': ({ url }) => messages.filter(m => m.id > Number(url.searchParams.get('after') ?? 0)),
  'POST /groups/*/messages': ({ body }) => mine(body.body, body.reply_to ? { reply_to: { id: body.reply_to, author: 'Sara Khan', excerpt: messages.find(m => m.id === body.reply_to)?.body ?? '' } } : {}),
  'POST /groups/*/messages/files': () => mine('', { attachments: [file('f-up', 'notes.txt', 'text/plain', 1200)] }),
  'POST /groups/*/messages/share': ({ body }) => mine(body.comment, { resource: body.kind === 'summary' ? SUMMARY : body.kind === 'deck' ? DECK : QUIZ }),
  'POST /groups/*/messages/*/reactions': ({ body }) => [{ emoji: body.emoji, user_ids: ['u-ali'] }],
  'POST /groups/*/messages/*/save': ({ body }) => ({ kind: 'quiz', id: 'n1', subject_id: body.subject_id, title: 'Copy' }),
  'DELETE /groups/*/messages/*': ({ params }) => { messages = messages.filter(m => m.id !== Number(params[1])); return null; },
  'GET /groups/*/files/*': fail,
  'GET /groups/*/shareables': shareables,
  'POST /groups/*/subjects': ({ params, body }) => { const s = SUBJECTS.find(x => x.id === body.subject_id); subjects = [...subjects, shared(s.id, s.name, s.exam_date, 'u-ali', 'Ali Raza')]; return detail(params[0]); },
  'DELETE /groups/*/subjects/*': ({ params }) => { subjects = subjects.filter(s => s.id !== params[1]); return detail(params[0]); },
  'DELETE /groups/*/members/*': ({ params }) => { members = members.filter(m => m.user_id !== params[1]); return detail(params[0]); },
  'POST /groups/*/leave': null,
} };
