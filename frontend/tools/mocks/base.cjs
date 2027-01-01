// Made-up student data for screenshots. Keys are "METHOD /path" with * for one path part; a value is
// the JSON answer, or a function ({url, body, params}) that returns it. More specific files win.
const day = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const at = (n, h = 17) => { const d = new Date(Date.now() + n * 864e5); d.setHours(h, 0, 0, 0); return d.toISOString(); };

const subject = (id, name, instructor, credits, exam, owned = true) => ({ id, name, instructor, credits, exam_date: exam, color: null, owned, shared_in: owned ? [] : ['CS finals'], schedule: [{ day: 'Monday', time: '09:30', room: 'B-204', type: 'Lecture' }, { day: 'Wednesday', time: '11:00', room: 'Lab 3', type: 'Lab' }] });
const SUBJECTS = [
  subject('s-os', 'Operating Systems', 'Dr Farooq', 3, day(9)),
  subject('s-db', 'Database Systems', 'Dr Ayesha', 4, day(14)),
  subject('s-la', 'Linear Algebra', 'Sir Kamran', 3, day(23)),
  subject('s-se', 'Software Engineering', 'Dr Nadia', 3, null, false),
];

const topic = (name, status, attempts = 6) => ({ topic: name, status, score: { strong: .95, good: .8, shaky: .55, weak: .25, untested: 0 }[status], attempts: status === 'untested' ? 0 : attempts, correct: status === 'untested' ? 0 : Math.round(attempts * { strong: .95, good: .8, shaky: .55, weak: .25 }[status]), streak: status === 'strong' ? 4 : 1, trend: status === 'weak' ? 'slipping' : status === 'good' ? 'improving' : 'steady', last_seen: status === 'untested' ? null : at(-2), fixed: name === 'Threads', subtopics: ['Definition', 'Worked example', 'Common mistakes'] });
const mastery = (id, name, readiness, chapters) => {
  const topics = chapters.flatMap(c => c[1]);
  const count = s => topics.filter(t => t.status === s).length;
  const weak = topics.find(t => t.status === 'weak') ?? topics.find(t => t.status === 'shaky') ?? topics.find(t => t.status === 'untested');
  const chapterOf = t => chapters.find(c => c[1].includes(t))[0];
  return {
    subject_id: id, name, color: null, readiness,
    counts: { strong: count('strong'), good: count('good'), shaky: count('shaky'), weak: count('weak'), untested: count('untested') },
    chapters: chapters.map(([cname, list]) => ({ name: cname, status: list[0].status, score: .6, tested: list.filter(t => t.attempts).length, total: list.length, topics: list })),
    pathway: weak ? [
      { kind: 'fix', title: `Fix ${weak.topic}`, reason: 'You got 2 of the last 6 right', topic: weak.topic, chapter: chapterOf(weak) },
      ...topics.filter(t => t.status === 'untested').slice(0, 2).map(t => ({ kind: 'try', title: `Try ${t.topic}`, reason: 'Not tested yet', topic: t.topic, chapter: chapterOf(t) })),
      ...topics.filter(t => t.status === 'shaky').slice(0, 1).map(t => ({ kind: 'strengthen', title: `Strengthen ${t.topic}`, reason: 'Right about half the time', topic: t.topic, chapter: chapterOf(t) })),
    ] : [],
    profile: { answered: 84, accuracy: .72, accuracy_this_week: .78, accuracy_last_week: .69, strongest: topics[0]?.topic ?? null, weakest: weak?.topic ?? null, fixed: ['Threads'], summary: `You are solid on ${topics[0]?.topic ?? 'the basics'}. ${weak?.topic ?? ''} needs the next session.` },
    has_notes: true, has_outline: true, outline_stale: false, outline_updated_at: at(-3),
    sources: [{ id: 'd1', filename: 'Lecture 1-4.pdf', in_map: true }, { id: 'd2', filename: 'Deadlocks handout.pdf', in_map: true }],
  };
};
const MASTERY = [
  mastery('s-os', 'Operating Systems', .62, [
    ['Processes', [topic('Process states', 'strong'), topic('Threads', 'strong'), topic('Context switching', 'good')]],
    ['Scheduling', [topic('Round robin', 'good'), topic('Priority scheduling', 'good')]],
    ['Concurrency', [topic('Semaphores', 'good'), topic('Deadlocks', 'weak'), topic('Critical sections', 'shaky')]],
    ['Memory', [topic('Paging', 'untested'), topic('Segmentation', 'untested'), topic('Page replacement', 'untested')]],
    ['Storage', [topic('File systems', 'untested'), topic('Disk scheduling', 'untested')]],
  ]),
  mastery('s-db', 'Database Systems', .41, [
    ['Design', [topic('ER diagrams', 'strong'), topic('Relational model', 'good'), topic('Normalisation', 'shaky')]],
    ['SQL', [topic('Joins', 'good'), topic('Subqueries', 'untested'), topic('Indexes', 'untested')]],
    ['Transactions', [topic('ACID', 'untested'), topic('Locking', 'untested'), topic('Recovery', 'untested')]],
  ]),
  mastery('s-la', 'Linear Algebra', .18, [
    ['Matrices', [topic('Row reduction', 'good'), topic('Determinants', 'weak'), topic('Inverses', 'untested')]],
    ['Spaces', [topic('Basis', 'untested'), topic('Eigenvalues', 'untested')]],
  ]),
];

module.exports = {
  SUBJECTS, MASTERY, day, at,
  routes: {
    'GET /auth/me': { id: 'u-ali', email: 'ali@example.com', full_name: 'Ali Raza', avatar_url: null, study_goal_days: 5 },
    'PATCH /auth/me': ({ body }) => ({ id: 'u-ali', email: 'ali@example.com', full_name: 'Ali Raza', avatar_url: null, study_goal_days: 5, ...body }),
    'GET /auth/dev-session': { current: { key: 'ali', name: 'Ali Raza' }, students: [{ key: 'ali', name: 'Ali Raza' }, { key: 'sara', name: 'Sara Khan' }, { key: 'hamza', name: 'Hamza Tariq' }] },
    'GET /admin/access': { admin: false },
    'GET /auth/ai-allowance': { used_usd: .14, budget_usd: .5, bonus_usd: 0, left: .72, paused: false },
    'GET /workspace/subjects': SUBJECTS,
    'GET /mastery/overview': ({ url }) => ({ subjects: MASTERY.filter(m => !url.searchParams.get('subject_id') || m.subject_id === url.searchParams.get('subject_id')) }),
    'GET /dashboard': {
      subjects: 4, next_exam: { subject_id: 's-os', subject_name: 'Operating Systems', exam_date: day(9), days_left: 9 },
      cards_due_today: 18, streak_days: 6, reviewed_today: false, tasks: { todo: 5, learning: 3, practiced: 4, mastered: 7 },
      top_predictions: [{ subject_name: 'Operating Systems', topic_name: 'Deadlocks', confidence: .86 }, { subject_name: 'Operating Systems', topic_name: 'Paging', confidence: .78 }, { subject_name: 'Database Systems', topic_name: 'Normalisation', confidence: .74 }],
      recent_documents: [{ id: 'd2', subject_id: 's-os', filename: 'Deadlocks handout.pdf', status: 'completed', created_at: at(-1) }, { id: 'd3', subject_id: 's-db', filename: 'Normal forms.pdf', status: 'processing', created_at: at(0, 9) }],
      upcoming_reminders: [{ id: 'r1', message: 'Revise deadlocks', due_at: at(1), channel: 'app', subject_name: 'Operating Systems' }],
      weak_topics: 3, cards_due_by_subject: [{ subject_id: 's-db', count: 12 }, { subject_id: 's-os', count: 6 }], weak_topics_by_subject: [{ subject_id: 's-os', count: 3 }], cards_learned: 11, quizzes_taken: 8,
      recent_quiz_scores: [{ quiz_title: 'Semaphores', subject_name: 'Operating Systems', score: 4, total: 5, submitted_at: at(-1) }, { quiz_title: 'Joins', subject_name: 'Database Systems', score: 3, total: 5, submitted_at: at(-3) }],
    },
    'GET /videos/status': { enabled: true },
  },
};
