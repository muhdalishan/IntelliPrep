// The dashboard and a subject's reminders. DASH picks the student: full (default), new, failed, slow, long, noreminders, remindersdown.
const base = require('./base.cjs');
const { SUBJECTS, MASTERY, day, at } = base;
const mode = process.env.DASH || 'full';

// The app only treats UUIDs as account subjects.
const UUID = { 's-os': '0a5f1c1e-0001-4000-8000-000000000001', 's-db': '0a5f1c1e-0002-4000-8000-000000000002', 's-la': '0a5f1c1e-0003-4000-8000-000000000003', 's-se': '0a5f1c1e-0004-4000-8000-000000000004' };
let subjects = SUBJECTS.map(s => ({ ...s, id: UUID[s.id] }));
let mastery = MASTERY.map(m => ({ ...m, subject_id: UUID[m.subject_id] }));
let data = base.routes['GET /dashboard'];
const ids = list => list.map(x => ({ ...x, subject_id: UUID[x.subject_id] }));
data = { ...data, cards_due_by_subject: ids(data.cards_due_by_subject), weak_topics_by_subject: ids(data.weak_topics_by_subject) };
const failed = { __status: 503, json: { detail: 'The database is unavailable' } };

if (mode === 'new') {
  subjects = []; mastery = [];
  data = { subjects: 0, next_exam: null, cards_due_today: 0, streak_days: 0, reviewed_today: false, tasks: { todo: 0, learning: 0, practiced: 0, mastered: 0 }, top_predictions: [], recent_documents: [], upcoming_reminders: [], weak_topics: 0, recent_quiz_scores: [], cards_due_by_subject: [], weak_topics_by_subject: [], cards_learned: 0, quizzes_taken: 0 };
}
if (mode === 'long') {
  const name = 'Introduction to Distributed Systems, Cloud Computing and Fault-Tolerant Network Architectures';
  const many = MASTERY[0].chapters.flatMap(c => [1, 2, 3].map(n => ({ ...c, name: `${c.name} ${n}`, topics: c.topics.map(t => ({ ...t, topic: `${t.topic} ${n}` })) })));
  subjects = [
    { ...subjects[0], name, instructor: 'Professor Muhammad Abdurrahman Siddiqui', exam_date: day(1) },
    { ...subjects[1], exam_date: null },
    { ...subjects[2], exam_date: day(-3) },
    { ...subjects[3], owned: true, exam_date: day(30), instructor: null },
  ];
  mastery = [{ ...mastery[0], name, chapters: many, pathway: [{ ...mastery[0].pathway[0], topic: 'Deadlocks 1' }] }, { ...mastery[1], chapters: [], pathway: [] }, mastery[2]];
  data = { ...data, tasks: { todo: 0, learning: 0, practiced: 0, mastered: 0 }, top_predictions: [], recent_quiz_scores: [], recent_documents: [{ ...data.recent_documents[0], filename: 'Week 11 - Consensus, Raft and Paxos (annotated final version).pdf', status: 'failed' }] };
}

let reminders = ['new', 'noreminders'].includes(mode) ? [] : [
  { id: 'r1', message: 'Revise deadlocks', due_at: at(1), channel: 'app', source: 'manual', status: 'pending', attempts: 0, last_error: null },
  { id: 'r2', message: 'Finish the scheduling worksheet before the lab', due_at: at(2, 9), channel: 'telegram', source: 'nova', status: 'pending', attempts: 1, last_error: 'Telegram took too long to answer' },
  { id: 'r3', message: 'Read chapter 7 on paging', due_at: at(-1), channel: 'email', source: 'manual', status: 'sent', attempts: 1, last_error: null },
  { id: 'r4', message: 'Lab report due', due_at: at(-2), channel: 'telegram', source: 'manual', status: 'failed', attempts: 3, last_error: 'Telegram is not connected' },
];
const slow = answer => (mode === 'slow' ? new Promise(done => setTimeout(() => done(answer), 60000)) : answer);

module.exports = {
  routes: {
    'GET /workspace/subjects': () => (mode === 'failed' ? failed : slow(subjects)),
    'POST /workspace/subjects': ({ body }) => ({ id: '0a5f1c1e-0009-4000-8000-000000000009', owned: true, shared_in: [], ...body }),
    'DELETE /workspace/subjects/*': null,
    'GET /mastery/overview': ({ url }) => slow({ subjects: mastery.filter(m => [null, m.subject_id].includes(url.searchParams.get('subject_id'))) }),
    'GET /dashboard': () => (mode === 'failed' ? failed : slow(data)),
    'GET /notifications/inbox': [],
    'GET /notifications/preferences': { channels_available: ['app', 'telegram', 'email'], telegram_linked: true, email: 'ali@example.com', phone: null, push_devices: 0, push_public_key: null, weekly_email: false, weekly_email_available: true, quiet_hours_start: null, quiet_hours_end: null, timezone: 'Asia/Karachi' },
    'GET /notifications/reminders': () => (['failed', 'remindersdown'].includes(mode) ? failed : reminders),
    'POST /notifications/reminders': ({ body }) => { const made = { id: `r${reminders.length + 1}`, status: 'pending', attempts: 0, last_error: null, ...body }; reminders = [...reminders, made]; return made; },
    'DELETE /notifications/reminders/*': ({ params }) => { reminders = reminders.filter(r => r.id !== params[0]); return null; },
  },
};
