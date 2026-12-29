// Eight students in every state, and a fortnight of AI use.
const { at } = require('./base.cjs');
const date = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const days = scale => [410, 380, 120, 90, 640, 720, 810, 560, 430, 210, 0, 760, 940, 613].map((n, i) => ({ day: date(i - 13), credits: Math.round(n * scale), requests: Math.round(n * scale / 6) }));
const student = (id, name, email, used_today, more = {}) => ({ id, name, email, avatar_url: null, joined: at(-20), subjects: 4, used_today, used_week: used_today * 4 + 31, daily_credits: 300, custom_daily: false, bonus_credits: 0, paused: false, admin: false, owner: false, ...more });
let students = [
  student('u1', 'Ali Raza', 'ali.raza@ucp.edu.pk', 212, { admin: true, owner: true }),
  student('u2', 'Sara Ahmed', 'sara.ahmed@ucp.edu.pk', 300, { bonus_credits: 150 }),
  student('u3', 'Hamza Tariq', 'hamza.tariq@ucp.edu.pk', 64, { daily_credits: 800, custom_daily: true }),
  student('u4', 'Ayesha Siddiqui-Rahman Chaudhry', 'ayesha.siddiqui.rahman.chaudhry@student.ucp.edu.pk', 37),
  student('u5', 'Bilal Khan', 'bilal.khan@ucp.edu.pk', 0, { paused: true }),
  student('u6', 'Zainab Noor', 'zainab.noor@ucp.edu.pk', 0, { admin: true }),
];
const log = [
  { id: 4, at: at(0), admin: 'Ali Raza', student: 'Sara Ahmed', action: 'bonus', detail: { credits: 150 } },
  { id: 3, at: at(-1), admin: 'Ali Raza', student: 'Bilal Khan', action: 'paused', detail: {} },
  { id: 2, at: at(-2), admin: 'Zainab Noor', student: 'Hamza Tariq', action: 'daily', detail: { before: 300, after: 800 } },
  { id: 1, at: at(-6), admin: 'Ali Raza', student: null, action: 'default', detail: { before: 200, after: 300 } },
];
const change = (id, patch) => { students = students.map(s => (s.id === id ? { ...s, ...patch } : s)); return students.find(s => s.id === id); };
module.exports = { routes: {
  'GET /admin/access': { admin: true },
  'GET /admin/overview': { students: 6, new_this_week: 2, active_today: 4, credits_today: 613, requests_today: 102, paused: 1, default_daily_credits: 300, days: days(1) },
  'GET /admin/log': log,
  'GET /admin/students': ({ url }) => {
    const q = url.searchParams.get('search').toLowerCase(), show = url.searchParams.get('show');
    const found = students.filter(s => `${s.name} ${s.email}`.toLowerCase().includes(q) && (show === 'all' || (show === 'paused' ? s.paused : show === 'admins' ? s.admin : s.custom_daily || s.bonus_credits)));
    return { total: found.length, page: 1, pages: 1, students: found };
  },
  'GET /admin/students/*': ({ params }) => ({ student: students.find(s => s.id === params[0]), days: days(.3), log: log.filter(l => l.student === students.find(s => s.id === params[0]).name) }),
  'PATCH /admin/students/*': ({ params, body }) => change(params[0], body.use_default ? { daily_credits: 300, custom_daily: false } : body.daily_credits != null ? { daily_credits: body.daily_credits, custom_daily: true } : { paused: body.paused }),
  'POST /admin/students/*/bonus': ({ params, body }) => change(params[0], { bonus_credits: students.find(s => s.id === params[0]).bonus_credits + body.credits }),
  'PUT /admin/students/*/role': ({ params, body }) => change(params[0], { admin: body.admin }),
  'PUT /admin/settings': ({ body }) => body,
} };
