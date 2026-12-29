// The study tools inside a subject. The subject has a real-looking id, so the app treats it as saved
// to the account: open /subject/0a5f1c1e-0001-4000-8000-000000000001?tab=...
// TOOLS=empty, failed, few (first papers only), many or done (cards due), or next (the adaptive exam's second
// question fails) shows those states.
const { SUBJECTS, MASTERY, day, at } = require('./base.cjs');
const OS = '0a5f1c1e-0001-4000-8000-000000000001';
const mode = process.env.TOOLS ?? '';
const empty = mode === 'empty';
const fail = { __status: 503, json: { detail: 'The server is busy. Try again in a minute.' } };
const or = data => (mode === 'failed' ? fail : empty ? [] : data);

const CARDS = [
  ['What four conditions must all hold for a deadlock to occur?', 'Mutual exclusion, hold and wait, no preemption and circular wait'],
  ['What does a semaphore\'s wait() do when its value is 0?', 'It blocks the process and puts it in the semaphore\'s queue until another process calls signal()'],
  ['Explain how the Banker\'s algorithm decides whether to grant a request', 'It pretends to grant the request, then looks for an order in which every process could still get its maximum need and finish. If such an order exists the state is safe and the request is granted. If not, the process waits, even though the resources are free right now.'],
  ['Define thrashing', 'The system spends more time swapping pages than running processes'],
  ['Which page replacement algorithm suffers from Belady\'s anomaly?', 'FIFO'],
  ['What is a critical section?', 'The part of a program that uses shared data, where only one process may be at a time'],
].map(([front, back], i) => ({ id: `c${i + 1}`, deck_id: 'k1', front, back, repetitions: i % 3, interval_days: i }));
let due = mode === 'many' ? [...CARDS, ...CARDS, ...CARDS].map((c, i) => ({ ...c, id: `c${i}` })) : [...CARDS];

const QUESTIONS = [
  { question: 'Which condition is broken by making every process ask for all its resources at once?', options: ['Mutual exclusion', 'Hold and wait', 'No preemption', 'Circular wait'], topic: 'Deadlocks', correct: 1, explanation: 'A process that gets everything at the start never holds one resource while waiting for another.' },
  { question: 'Two processes each hold one lock and wait for the other. What is the simplest rule that would have prevented it?', options: ['Always take the locks in the same order in every process', 'Give the older process a longer time slice so that it finishes its work first', 'Use a counting semaphore with an initial value of two in place of both locks', 'Turn interrupts off'], topic: 'Deadlocks', correct: 0, explanation: 'A fixed order makes a circular wait impossible.' },
  { question: 'With a good hash function, how long does looking up a page in an inverted page table take on average?', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], topic: 'Paging', correct: 0, explanation: 'Hashing goes straight to the entry, whatever the number of frames.' },
  { question: 'What does round robin become when the time slice is very long?', options: ['Shortest job first', 'First come, first served', 'Priority scheduling', 'Multilevel queue'], topic: 'Round robin', correct: 1, explanation: 'Every process finishes inside its first slice, so they run in the order they arrived.' },
  { question: 'Which value does a binary semaphore start with when it protects a critical section?', options: ['0', '1', 'The number of processes', 'The number of critical sections'], topic: 'Semaphores', correct: 1, explanation: 'One process may enter before anyone has to wait.' },
].map((q, i) => ({ id: `q${i + 1}`, position: i, ...q }));
const quiz = { id: 'z1', subject_id: OS, title: 'Deadlocks and semaphores', created_at: at(-1), focused_on: ['Deadlocks', 'Paging'], questions: QUESTIONS.map(({ correct, explanation, ...q }) => q) };
const LEVELS = ['easy', 'medium', 'hard', 'very_hard'];
const levelAfter = history => LEVELS[Math.max(0, Math.min(3, 1 + history.reduce((n, h) => n + (h.correct ? .5 : -.5), 0) | 0))];

const DOCUMENTS = [
  { id: 'd1', filename: 'Lecture 1-4, processes and threads.pdf', format: 'pdf', status: 'completed', failure_reason: null, page_count: 48, empty_pages: [], chunk_count: 61, owned: true },
  { id: 'd2', filename: 'Deadlocks handout.pdf', format: 'pdf', status: 'completed', failure_reason: null, page_count: 6, empty_pages: [], chunk_count: 9, owned: false },
  { id: 'd3', filename: 'Week 11 - Virtual memory, page replacement and thrashing (annotated final version).pptx', format: 'pptx', status: 'processing', failure_reason: null, page_count: null, empty_pages: [], chunk_count: 0, owned: true },
  { id: 'd4', filename: 'IMG_2231 scan.pdf', format: 'pdf', status: 'failed', failure_reason: 'No text could be read from this file', page_count: 2, empty_pages: [1, 2], chunk_count: 0, owned: true },
].map(d => ({ subject_id: OS, created_at: at(-2), ...d }));

const PAPERS = [
  { id: 'p1', exam: 'final', year: 2025, filename: 'OS Final Fall 2025.pdf', status: 'completed', failure_reason: null, question_count: 12 },
  { id: 'p2', exam: 'mid', year: 2024, filename: 'cs-330-midterm-2024-with-marking-scheme-section-b.pdf', status: 'completed', failure_reason: null, question_count: 8 },
  { id: 'p3', exam: 'final', year: 2023, filename: 'Final 2023.pdf', status: 'completed', failure_reason: null, question_count: 11 },
  { id: 'p4', exam: 'final', year: 2022, filename: 'scan0004.pdf', status: 'failed', failure_reason: 'The scan is too blurry to read', question_count: 0 },
].map(p => ({ created_at: at(-3), ...p }));
const papers = mode === 'few' ? [PAPERS[0], { ...PAPERS[1], status: 'processing', question_count: 0 }] : PAPERS;
const asked = [
  { text: 'State the four conditions for deadlock and explain how each can be prevented.', year: 2025, marks: 10 },
  { text: 'Apply the Banker\'s algorithm to the table below and say whether the state is safe.', year: 2023, marks: 12 },
];
const TOPICS = [['Deadlocks', .86, 1], ['Page replacement', .78, .67], ['CPU scheduling algorithms and their average waiting times', .61, .67], ['File allocation methods', .34, .33]]
  .map(([topic_name, confidence, frequency], i) => ({ rank: i + 1, topic_name, confidence, frequency, years: i < 2 ? [2023, 2025, 2024] : [2023, 2024], example_questions: i === 3 ? [] : asked.slice(0, i ? 1 : 2) }));

const answered = MASTERY.find(m => m.subject_id === 's-os');

module.exports = {
  OS,
  routes: {
    'GET /workspace/subjects': [{ ...SUBJECTS[0], id: OS }, ...SUBJECTS.slice(1)],
    'GET /mastery/overview': { subjects: [{ ...answered, subject_id: OS }] },
    'GET /mastery/outline': null,
    'GET /flashcards/decks': () => or([
      { id: 'k1', subject_id: OS, title: 'Deadlocks and semaphores', card_count: 12, due_count: due.length, mastered_count: 4, created_at: at(-1) },
      { id: 'k2', subject_id: OS, title: 'Week 11 - Virtual memory, page replacement algorithms and thrashing', card_count: 20, due_count: 0, mastered_count: 20, created_at: at(-6) },
    ]),
    'GET /flashcards/due': () => (mode === 'failed' ? fail : { today: day(0), due_total: empty || mode === 'done' ? 0 : due.length, cards: empty || mode === 'done' ? [] : due, streak_days: empty ? 0 : 6, reviewed_today: false }),
    'GET /flashcards/decks/*/cards': CARDS.map(c => ({ ...c, mastered: false })),
    'POST /flashcards/*/review': ({ body }) => ({ next_review: day(3), interval_days: { again: 1, hard: 2, good: 4, easy: 9 }[body.rating], streak_days: 6 }),
    'DELETE /flashcards/decks/*': null,
    'GET /quiz/quizzes': () => or([
      { id: 'z1', title: 'Deadlocks and semaphores', question_count: 5, created_at: at(-1), attempts: 2, best_score: 4, last_score: 3 },
      { id: 'z2', title: 'Everything from lectures 1 to 4, including context switching and threads', question_count: 5, created_at: at(-4), attempts: 0, best_score: null, last_score: null },
    ]),
    'GET /quiz/quizzes/*': quiz,
    'POST /quiz/quizzes': quiz,
    'DELETE /quiz/quizzes/*': null,
    'POST /quiz/quizzes/*/attempts': ({ body }) => {
      const results = QUESTIONS.map((q, i) => ({ question_id: q.id, chosen_index: body.answers[i].chosen_index, correct_index: q.correct, is_correct: body.answers[i].chosen_index === q.correct, explanation: q.explanation, topic: q.topic }));
      const missed = [...new Set(results.filter(r => !r.is_correct).map(r => r.topic))];
      return { score: results.filter(r => r.is_correct).length, total: 5, results, new_weak_topics: missed.slice(0, 1), fixed_topics: missed.includes('Semaphores') ? [] : ['Semaphores'] };
    },
    'GET /quiz/weak-topics': or([{ id: 'w1', subject_id: OS, topic: 'Deadlocks', origin: 'quiz', note: 'Mixed up hold and wait with circular wait', misses: 4, last_missed_at: at(-1) }]),
    'POST /quiz/weak-topics': ({ body }) => ({ id: 'w9', misses: 1, last_missed_at: at(0), ...body }),
    'POST /adaptive-exam/next': async ({ body }) => {
      const n = body.history.length, q = QUESTIONS[n % 5];
      if (mode === 'next' && n === 1) return fail;
      return { level: levelAfter(body.history), focus_topic: n % 3 ? null : 'Deadlocks', question: { question: q.question, options: q.options, topic: q.topic }, token: `${n}` };
    },
    'POST /adaptive-exam/answer': ({ body }) => {
      const q = QUESTIONS[body.token % 5];
      return { correct: body.chosen_index === q.correct, correct_index: q.correct, explanation: q.explanation, topic: q.topic, level: 'medium', fixed: false };
    },
    'POST /adaptive-exam/summary': ({ body }) => {
      const topics = [...new Set(body.history.map(h => h.topic))].map(topic => { const of = body.history.filter(h => h.topic === topic); return { topic, correct: of.filter(h => h.correct).length, total: of.length }; });
      return { score: body.history.filter(h => h.correct).length, total: body.history.length, final_level: 'medium', highest_level: 'hard', topics: topics.sort((a, b) => a.correct / a.total - b.correct / b.total) };
    },
    'GET /summary/saved': or([
      { id: 's1', subject_id: OS, title: 'Deadlocks handout', content: 'A deadlock needs four conditions at once.', source_document_ids: ['d2'], cites_pages: true, created_at: at(-1) },
      { id: 's2', subject_id: OS, title: 'Virtual memory, page replacement algorithms and why thrashing happens', content: 'Paging lets a process use more memory than there is.', source_document_ids: [], cites_pages: false, created_at: at(-5) },
    ]),
    'DELETE /summary/saved/*': null,
    'GET /documents': or(DOCUMENTS),
    'GET /documents/*/text': { text: 'A deadlock needs four conditions at once.' },
    'DELETE /documents/*': null,
    'POST /rag/query': ({ body }) => (/weather/.test(body.question)
      ? { answer: 'Your notes don\'t cover this.', in_notes: false, citations: [], follow_ups: [] }
      : { answer: 'A deadlock needs four conditions at the same time: mutual exclusion, hold and wait, no preemption, and circular wait [1].\n\nBreak any one of them and it can\'t happen. The usual choice is circular wait, by always taking locks in the same order [2].', in_notes: true,
        citations: [
          { number: 1, document_id: 'd2', filename: 'Deadlocks handout.pdf', page_start: 2, page_end: 2, excerpt: 'Deadlock can arise if four conditions hold simultaneously', subject_name: 'Operating Systems' },
          { number: 2, document_id: 'd1', filename: 'Lecture 1-4, processes and threads.pdf', page_start: 31, page_end: 33, excerpt: 'Impose a total ordering of all resource types', subject_name: 'Operating Systems' },
        ], follow_ups: ['What is circular wait?', 'How does the Banker\'s algorithm avoid deadlock?', 'Is a livelock the same thing?'] }),
    'GET /exam-guess/papers': or(papers),
    'GET /exam-guess/predictions': mode === 'failed' ? fail : { papers: empty ? 0 : mode === 'few' ? 1 : 3, ready: !empty && mode !== 'few', papers_needed: empty ? 3 : mode === 'few' ? 2 : 0, topics: empty || mode === 'few' ? [] : TOPICS },
    'GET /exam-guess/predictions/*': ({ params }) => ({ topic: TOPICS[params[0] - 1], questions: [...asked, { text: 'Draw a resource allocation graph with a cycle but no deadlock, and explain why.', year: 2024, marks: null }] }),
    'POST /exam-guess/papers': { ...PAPERS[0], id: 'p9', year: 2021, status: 'processing', question_count: 0 },
    'DELETE /exam-guess/papers/*': null,
    'GET /workspace/subjects/*/tasks': or([
      { id: 't1', subject_id: OS, title: 'Revise: Page replacement', status: 'todo' },
      { id: 't2', subject_id: OS, title: 'Finish the scheduling worksheet before the Wednesday lab', status: 'todo' },
      { id: 't3', subject_id: OS, title: 'Deadlock past questions', status: 'learning' },
      { id: 't4', subject_id: OS, title: 'Process states', status: 'mastered' },
      { id: 't5', subject_id: OS, title: 'Threads', status: 'mastered' },
    ]),
    'POST /workspace/subjects/*/tasks': ({ body }) => ({ id: 't9', subject_id: OS, ...body }),
    'PATCH /workspace/tasks/*': ({ body, params }) => ({ id: params[0], subject_id: OS, title: 'Task', status: 'todo', ...body }),
    'DELETE /workspace/tasks/*': null,
    'GET /workspace/subjects/*/notes': [],
    'GET /groups': [],
    'GET /notifications/inbox': [],
    'GET /videos': [
      { id: 'v1', title: 'Deadlock in operating systems, explained with two trains', channel: 'Neso Academy', thumbnail: '', url: 'https://www.youtube.com/watch?v=v1' },
      { id: 'v2', title: 'Banker\'s algorithm worked example', channel: 'Gate Smashers', thumbnail: '', url: 'https://www.youtube.com/watch?v=v2' },
    ],
    'POST /multimodal/explain': {
      title: 'RC charging circuit', kind: 'diagram', summary: 'A resistor and a capacitor in series with a battery. The capacitor charges quickly at first, then ever more slowly.',
      steps: ['The switch closes and current flows through the resistor into the capacitor.', 'As charge builds up, the capacitor\'s voltage rises and pushes back against the battery, so less current flows.', 'After about five time constants the capacitor is full and the current is almost zero.'],
      equations: [{ latex: 'V_C(t) = V_0\\left(1 - e^{-t/RC}\\right)', meaning: 'Voltage across the capacitor at time t' }, { latex: '\\tau = RC', meaning: 'The time constant' }],
      key_terms: ['Time constant', 'Capacitance', 'Exponential decay'],
    },
  },
};
