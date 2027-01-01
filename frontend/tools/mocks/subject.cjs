// One subject with everything in it. SUBJECT picks the case: full (default), new (no notes yet),
// unmapped (notes but no topics), stale (a note newer than the topics), slow (AI answers never arrive), aifail (AI is down), long.
const dashboard = require('./dashboard.cjs');
const { at } = require('./base.cjs');
const mode = process.env.SUBJECT || 'full';
const OS = '0a5f1c1e-0001-4000-8000-000000000001';
const bare = mode === 'new' || mode === 'unmapped';
const down = { __status: 503, json: { detail: 'The AI service is busy, try again in a minute' } };
const ai = answer => (mode === 'aifail' ? down : mode === 'slow' ? new Promise(done => setTimeout(() => done(answer), 60000)) : answer);

const question = (id, text, options, correct_index, explanation, topic) => ({ id, question: text, options, correct_index, explanation, topic });
const QUESTIONS = [
  question('q1', 'Which condition is broken by making every process ask for its resources in the same order?', ['Mutual exclusion', 'Hold and wait', 'No preemption', 'Circular wait'], 3, 'With one global order, a process can never wait for a resource held by a process that is waiting for it.', 'Deadlocks'),
  question('q2', "What does the Banker's algorithm check before granting a request?", ['That the system stays in a safe state', 'That the process has the highest priority', 'That no other process holds the resource', 'That the request is smaller than the last one'], 0, 'It grants a request only if some order still lets every process finish.', "Banker's algorithm"),
  question('q3', 'A resource allocation graph with one instance of each resource has a cycle. What follows?', ['Nothing, cycles are harmless', 'There may be a deadlock', 'There is a deadlock', 'The system is in a safe state'], 2, 'With single instances a cycle is both necessary and sufficient.', 'Resource allocation graphs'),
  question('q4', 'Which is a way to recover from a deadlock?', ['Add more memory', 'Terminate one of the processes', 'Raise the time quantum', 'Use a larger page size'], 1, 'Ending a process releases what it holds and breaks the cycle.', 'Deadlocks'),
  question('q5', 'Spinlocks make sense when the wait is expected to be', ['Long', 'Shorter than a context switch', 'Unbounded', 'Interrupted by I/O'], 1, 'Spinning wastes CPU, so it only pays off when it costs less than switching twice.', 'Semaphores'),
];
const quiz = { id: 'qz1', subject_id: OS, title: 'Deadlocks', created_at: at(-1), questions: QUESTIONS.map((q, position) => ({ id: q.id, position, question: q.question, options: q.options, topic: q.topic })), focused_on: ['Deadlocks'] };
let quizzes = bare ? [] : [
  { id: 'qz1', title: 'Deadlocks', question_count: 5, created_at: at(-1), attempts: 2, best_score: 4, last_score: 3 },
  { id: 'qz2', title: 'Round robin and priority scheduling', question_count: 5, created_at: at(-3), attempts: 1, best_score: 5, last_score: 5 },
  { id: 'qz3', title: 'Lecture 5-6 Scheduling.pdf', question_count: 5, created_at: at(-6), attempts: 0, best_score: null, last_score: null },
  { id: 'qz4', title: 'Mock exam: Operating Systems', question_count: 10, created_at: at(-2), attempts: 1, best_score: 7, last_score: 7 },
  { id: 'qz5', title: 'Mock exam: Deadlocks and semaphores', question_count: 5, created_at: at(-5), attempts: 0, best_score: null, last_score: null },
];
let weak = bare ? [] : [
  { id: 'w1', subject_id: OS, topic: 'Deadlocks', origin: 'quiz', note: 'Go back over the four conditions, and which one resource ordering breaks', misses: 4, last_missed_at: at(-1) },
  { id: 'w2', subject_id: OS, topic: 'Critical sections', origin: 'exam', note: 'The answer is “Progress”: a process outside its critical section must not block the others', misses: 2, last_missed_at: at(-3) },
  { id: 'w3', subject_id: OS, topic: mode === 'long' ? 'Difference between the reader-preference and writer-preference solutions to the readers-writers problem using counting semaphores' : 'What is the difference between a binary and a counting semaphore?', origin: 'flashcard', note: null, misses: 1, last_missed_at: at(-5) },
];
const documents = mode === 'new' ? [] : ['Lecture 1-4 Processes.pdf', 'Lecture 5-6 Scheduling.pdf', 'Deadlocks handout.pdf'].map((filename, i) => ({ id: `d${i + 1}`, subject_id: OS, filename, format: 'pdf', status: 'completed', failure_reason: null, page_count: 24, empty_pages: [], chunk_count: 60, created_at: at(-9 + i), owned: true }));
const decks = bare ? [] : [
  { id: 'k1', subject_id: OS, title: 'Deadlocks', card_count: 8, due_count: 5, mastered_count: 2, created_at: at(-2) },
  { id: 'k2', subject_id: OS, title: 'Process states and threads', card_count: 16, due_count: 13, mastered_count: 9, created_at: at(-8) },
];
const CARDS = [
  ['What four conditions must all hold for a deadlock?', 'Mutual exclusion, hold and wait, no preemption, and circular wait'],
  ['What is a safe state?', 'One where some order lets every process finish'],
  ['How does resource ordering prevent deadlock?', 'It makes circular wait impossible'],
  ['What does an aging policy fix?', 'Starvation of low priority processes'],
];
const SUMMARY = `A deadlock is a set of processes that each wait for something another one holds, so none can continue.

# The four conditions
Mutual exclusion, hold and wait, no preemption and circular wait. All four must hold at once [Deadlocks handout.pdf, p. 2].

# Prevention
- Break one condition
- Asking for resources in one fixed order breaks circular wait and is the usual choice in real systems [Deadlocks handout.pdf, p. 4].

# Avoidance
The Banker's algorithm grants a request only if the system stays in a safe state, where some order still lets every process finish.`;
const summaries = bare ? [] : [
  { id: 's1', subject_id: OS, title: 'Deadlocks handout.pdf', content: SUMMARY, source_document_ids: ['d3'], cites_pages: true, created_at: at(-1) },
  { id: 's2', subject_id: OS, title: 'Round robin', content: 'Each process runs for one time quantum, then goes to the back of the queue.', source_document_ids: [], cites_pages: false, created_at: at(-4) },
];
let tasks = bare ? [] : [['Redo the 2023 deadlock question', 'todo'], ['Read chapter 7 on paging', 'todo'], ["Banker's algorithm by hand", 'learning'], ['Semaphore exercises', 'practiced'], ['Process states', 'mastered']].map(([title, status], i) => ({ id: `t${i}`, subject_id: OS, title, status, created_by: 'u-ali' }));

// stale: a note was added after the topics were read.
let stale = mode === 'stale';
let maps = [{ id: 'm1', title: 'Deadlocks', topic: 'Deadlocks', document_ids: ['d3'], created_at: at(-2), chapters: [{ name: 'Deadlock basics', topics: [{ name: 'Deadlocks', subtopics: ['Four conditions', 'Circular wait'] }, { name: 'Resource graphs', subtopics: [] }] }, { name: 'Handling deadlocks', topics: [{ name: "Banker's algorithm", subtopics: ['Safe state'] }, { name: 'Recovery', subtopics: [] }] }] }];
const routes = { ...dashboard.routes };
const masteryOf = routes['GET /mastery/overview'];
if (mode === 'stale') routes['GET /mastery/overview'] = async request => ({ subjects: (await masteryOf(request)).subjects.map(m => (m.subject_id === OS && stale ? { ...m, outline_stale: true, sources: m.sources.map((s, i) => ({ ...s, in_map: i === 0 })) } : m)) });
if (bare) routes['GET /mastery/overview'] = async request => ({ subjects: (await masteryOf(request)).subjects.map(m => ({ ...m, readiness: 0, chapters: [], pathway: [], sources: [], has_notes: mode === 'unmapped', has_outline: false })) });

module.exports = {
  QUESTIONS,
  routes: {
    ...routes,
    'PATCH /workspace/subjects/*': ({ params, body }) => ({ id: params[0], ...body }),
    'GET /mastery/*/maps': () => maps,
    'POST /mastery/*/maps': ({ body }) => { const made = { ...maps[0], id: `m${maps.length + 1}`, title: body.topic ?? 'Deadlocks handout.pdf', topic: body.topic, document_ids: body.document_ids, created_at: at(0) }; maps = [made, ...maps]; return made; },
    'DELETE /mastery/maps/*': ({ params }) => { maps = maps.filter(m => m.id !== params[0]); return null; },
    'POST /mastery/*/outline': () => { stale = false; return new Promise(done => setTimeout(() => done({ chapters: [] }), 900)); },
    'GET /groups': [{ id: 'g1', name: 'CS finals', role: 'member', members: [] }],
    'GET /documents': documents,
    'POST /documents': documents[0] ?? null,
    'POST /documents/extract': { filename: 'Week 9 Paging.pdf', page_count: 18, empty_pages: [], chunk_count: 30, text: 'Paging splits memory into fixed size frames.' },
    'GET /documents/*/text': { text: 'A deadlock needs four conditions at once.' },
    'DELETE /documents/*': null,
    'GET /flashcards/decks': decks,
    'POST /flashcards/decks': ({ body }) => ({ ...body, id: 'k9', card_count: body.cards.length, due_count: body.cards.length, mastered_count: 0, created_at: at(0) }),
    'GET /flashcards/decks/*/cards': CARDS.map(([front, back], i) => ({ id: `c${i}`, front, back, mastered: i < 1 })),
    'GET /flashcards/due': { today: at(0).slice(0, 10), due_total: bare ? 0 : 18, cards: bare ? [] : CARDS.map(([front, back], i) => ({ id: `c${i}`, deck_id: 'k1', front, back, repetitions: i, interval_days: i })), streak_days: 6, reviewed_today: false },
    'POST /flashcards/*/review': { next_review: at(3).slice(0, 10), interval_days: 3, streak_days: 6 },
    'POST /flashcards/generate': () => ai({ cards: CARDS.map(([front, back]) => ({ front, back })) }),
    'GET /quiz/quizzes': () => quizzes,
    'GET /quiz/quizzes/*': quiz,
    'POST /quiz/quizzes': ({ body }) => { const id = `made${quizzes.length}`; quizzes = [{ id, title: body.title, question_count: body.count, created_at: new Date().toISOString(), attempts: 0, best_score: null, last_score: null }, ...quizzes]; return ai({ ...quiz, id, title: body.title }); },
    'DELETE /quiz/quizzes/*': ({ params }) => { quizzes = quizzes.filter(q => q.id !== params[0]); return null; },
    'POST /quiz/quizzes/*/attempts': ({ body }) => {
      const results = QUESTIONS.map(q => { const chosen_index = body.answers.find(a => a.question_id === q.id)?.chosen_index ?? null; return { question_id: q.id, chosen_index, correct_index: q.correct_index, is_correct: chosen_index === q.correct_index, explanation: q.explanation, topic: q.topic }; });
      return { score: results.filter(r => r.is_correct).length, total: results.length, results, new_weak_topics: ["Banker's algorithm"], fixed_topics: [] };
    },
    'POST /adaptive-exam/next': ({ body }) => { const q = QUESTIONS[body.history.length % QUESTIONS.length]; return ai({ level: 'medium', focus_topic: null, token: q.id, question: { question: q.question, options: q.options, topic: q.topic } }); },
    'POST /adaptive-exam/answer': ({ body }) => { const q = QUESTIONS.find(x => x.id === body.token); return { correct: body.chosen_index === q.correct_index, correct_index: q.correct_index, explanation: q.explanation, topic: q.topic, level: 'medium', fixed: false }; },
    'POST /adaptive-exam/summary': ({ body }) => ({ score: body.history.filter(h => h.correct).length, total: body.history.length, final_level: 'medium', highest_level: 'hard', topics: [{ topic: 'Deadlocks', correct: 1, total: 2 }] }),
    'POST /quiz/generate': () => ai({ questions: QUESTIONS }),
    'GET /quiz/weak-topics': () => weak,
    'POST /quiz/weak-topics': ({ body }) => { const made = { id: `w${weak.length + 1}`, misses: 1, last_missed_at: at(0), ...body }; weak = [made, ...weak]; return made; },
    'DELETE /quiz/weak-topics/*': ({ params }) => { weak = weak.filter(w => w.id !== params[0]); return null; },
    'POST /summary/generate': () => ai({ summary: SUMMARY, sources: [{ document_id: 'd3', filename: 'Deadlocks handout.pdf', page_start: 2, page_end: 4 }] }),
    'POST /summary/documents': () => ai({ ...summaries[0], id: 's9' }),
    'GET /summary/saved': summaries,
    'POST /summary/saved': ({ body }) => ({ id: 's9', source_document_ids: [], cites_pages: false, created_at: at(0), ...body }),
    'DELETE /summary/saved/*': null,
    'GET /exam-guess/papers': bare ? [] : [2022, 2023, 2024].map((year, i) => ({ id: `p${i}`, exam: 'final', year, filename: `OS final ${year}.pdf`, status: 'completed', failure_reason: null, question_count: 8, created_at: at(-7) })),
    'GET /exam-guess/predictions': { papers: bare ? 0 : 3, ready: !bare, papers_needed: bare ? 2 : 0, topics: bare ? [] : [['Deadlocks', .86, 1], ['Paging', .78, 1], ['CPU scheduling', .64, .67]].map(([topic_name, confidence, frequency], i) => ({ rank: i + 1, topic_name, confidence, frequency, years: [2022, 2023, 2024].slice(0, Math.round(frequency * 3)), example_questions: [{ text: `Explain ${topic_name.toLowerCase()} with an example.`, year: 2024, marks: 10 }] })) },
    'POST /exam-guess/guess': () => ai({
      predictions: [
        { topic: 'Deadlock avoidance', probability: 'High', reason: 'Your notes give it two lectures and a worked Banker\'s table, which is how it is usually examined', estimatedWeight: '20%' },
        { topic: 'Page replacement', probability: 'High', reason: 'Three algorithms compared on one reference string', estimatedWeight: '15%' },
        { topic: 'Disk scheduling', probability: 'Medium', reason: 'One worked example, often a short numerical question', estimatedWeight: '10%' },
      ],
      sampleQuestions: [
        { question: 'Given the allocation and maximum tables below, decide whether the system is in a safe state and show a safe sequence.', format: 'Problem solving', suggestedStructure: '1. Work out the need table\n2. Find a process whose need fits what is available\n3. Release its resources and repeat\n4. State the sequence' },
        { question: 'Compare FIFO, LRU and optimal page replacement for the string 7 0 1 2 0 3 0 4 with three frames.', format: 'Long answer', suggestedStructure: 'Draw one table per algorithm, count the faults, then say why LRU comes closest to optimal' },
      ],
      strategicAdvice: "Do two Banker's tables by hand, then one page replacement table a day. Leave definitions for the last evening.",
    }),
    'GET /workspace/tasks': () => tasks,
    'GET /workspace/subjects/*/tasks': () => tasks,
    'POST /workspace/subjects/*/tasks': ({ params, body }) => { const made = { id: `t${tasks.length}`, subject_id: params[0], created_by: 'u-ali', ...body }; tasks = [...tasks, made]; return made; },
    'PATCH /workspace/tasks/*': ({ params, body }) => { tasks = tasks.map(t => (t.id === params[0] ? { ...t, ...body } : t)); return tasks.find(t => t.id === params[0]); },
    'DELETE /workspace/tasks/*': ({ params }) => { tasks = tasks.filter(t => t.id !== params[0]); return null; },
    'GET /workspace/boards': [{ id: 'b1', title: 'Chapter 1', item_count: 0, mine: true, updated_at: at(-1), preview: [] }],
    'POST /rag/query': () => ai({ answer: 'A deadlock needs four conditions at once: mutual exclusion, hold and wait, no preemption and circular wait [1].', in_notes: true, citations: [{ number: 1, document_id: 'd3', filename: 'Deadlocks handout.pdf', page_start: 2, page_end: 2, excerpt: 'All four conditions must hold simultaneously' }], follow_ups: ['How does ordering prevent it?'] }),
    'GET /videos': [],
  },
};
