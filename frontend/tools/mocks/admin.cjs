// Students in every state (one out of budget, one paused), and a fortnight of spending in dollars.
const { at } = require('./base.cjs');
const date = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// Nothing for the first days: spending is only counted since budgets moved to dollars.
const days = scale => [0, 0, 0, 0, .64, .72, .81, .56, .43, .004, 0, 1.36, 1.94, 1.21].map((usd, i) => ({ day: date(i - 13), cost_usd: usd * scale, requests: Math.ceil(usd * scale * 90) }));
const features = scale => [['live', 4.12, 38, 4980], ['chat', 1.5, 412, 0], ['documents', .88, 61, 0], ['quizzes', .57, 74, 0], ['summaries', .31, 40, 0], ['exams', .22, 9, 0], ['voice', .08, 23, 0], ['other', .004, 3, 0]]
  .map(([feature, usd, requests, seconds]) => ({ feature, cost_usd: usd * scale, requests: Math.ceil(requests * scale), seconds: Math.round(seconds * scale) }));
const student = (id, name, email, today, month, more = {}) => ({ id, name, email, avatar_url: null, joined: at(-20), subjects: 4, used_today_usd: today, used_week_usd: month * .6, used_month_usd: month, live_seconds_month: 0, daily_usd: .5, custom_daily: false, bonus_usd: 0, paused: false, admin: false, owner: false, last_used: date(today ? 0 : -6), blocked_at: null, block_reason: '', ...more });
let students = [
  student('u2', 'Sara Ahmed', 'sara.ahmed@ucp.edu.pk', .5, 2.84, { live_seconds_month: 1980 }),
  student('u7', 'Usman Ghani', 'usman.ghani@ucp.edu.pk', .5, 1.37, { bonus_usd: 1.25, live_seconds_month: 840 }),
  student('u1', 'Ali Raza', 'ali.raza@ucp.edu.pk', .14, 2.14, { admin: true, owner: true, live_seconds_month: 2120 }),
  student('u3', 'Hamza Tariq', 'hamza.tariq@ucp.edu.pk', .066, 1.02, { daily_usd: 2, custom_daily: true }),
  student('u4', 'Ayesha Siddiqui-Rahman Chaudhry', 'ayesha.siddiqui.rahman.chaudhry@student.ucp.edu.pk', .004, .31, { live_seconds_month: 40 }),
  student('u5', 'Bilal Khan', 'bilal.khan@ucp.edu.pk', 0, .004, { paused: true }),
  student('u6', 'Zainab Noor', 'zainab.noor@ucp.edu.pk', 0, 0, { admin: true }),
];
students.push(student('u8', 'Fahad Iqbal', 'fahad.iqbal@ucp.edu.pk', 0, .12, { blocked_at: at(-3), block_reason: 'Spam in study groups' }));
let daily = .5;
const log = [
  { id: 7, at: at(0), admin: 'Ali Raza', student: 'Fahad Iqbal', action: 'blocked', detail: { reason: 'Spam in study groups' } },
  { id: 6, at: at(0), admin: 'Ali Raza', student: 'Usman Ghani', action: 'bonus', detail: { usd: 1.25 } },
  { id: 5, at: at(-1), admin: 'Ali Raza', student: 'Hamza Tariq', action: 'daily', detail: { before_usd: .5, after_usd: 2 } },
  { id: 4, at: at(-1), admin: 'Ali Raza', student: null, action: 'default', detail: { before_usd: .3, after_usd: .5 } },
  { id: 3, at: at(-2), admin: 'Ali Raza', student: 'Bilal Khan', action: 'paused', detail: {} },
  { id: 2, at: at(-9), admin: 'Zainab Noor', student: 'Sara Ahmed', action: 'bonus', detail: { credits: -150 } },
  { id: 1, at: at(-12), admin: 'Ali Raza', student: null, action: 'default', detail: { before: 200, after: 300 } },
];
const find = id => students.find(s => s.id === id);
const change = (id, patch) => { students = students.map(s => (s.id === id ? { ...s, ...patch } : s)); return find(id); };
const ORDER = { usage: (a, b) => b.used_today_usd - a.used_today_usd, month: (a, b) => b.used_month_usd - a.used_month_usd, name: (a, b) => a.name.localeCompare(b.name), newest: () => 0 };
module.exports = { routes: {
  'GET /admin/access': { admin: true },
  'GET /admin/overview': () => ({ students: students.length, new_this_week: 2, active_today: 5, paused: students.filter(s => s.paused).length, blocked: students.filter(s => s.blocked_at).length, cost_today_usd: 1.21, cost_month_usd: 7.684, requests_today: 109, default_daily_usd: daily, days: days(1), features: features(1) }),
  'GET /admin/log': log,
  'GET /admin/students': ({ url }) => {
    const q = url.searchParams.get('search').toLowerCase(), show = url.searchParams.get('show');
    const found = students.filter(s => `${s.name} ${s.email}`.toLowerCase().includes(q) && (show === 'all' || (show === 'paused' ? s.paused : show === 'blocked' ? Boolean(s.blocked_at) : show === 'admins' ? s.admin : s.custom_daily || s.bonus_usd > 0))).sort(ORDER[url.searchParams.get('sort')]);
    return { total: found.length, page: 1, pages: 1, students: found };
  },
  'GET /admin/students/*': ({ params }) => { const s = find(params[0]), scale = s.used_month_usd / 7.684; return { student: s, days: days(scale).map((d, i) => (i === 13 ? { ...d, cost_usd: s.used_today_usd } : d)), features: features(scale).map(f => (f.feature === 'live' ? { ...f, seconds: s.live_seconds_month } : f)), log: log.filter(l => l.student === s.name) }; },
  'PATCH /admin/students/*': ({ params, body }) => change(params[0], body.use_default ? { daily_usd: daily, custom_daily: false } : body.daily_usd != null ? { daily_usd: body.daily_usd, custom_daily: true } : { paused: body.paused }),
  'POST /admin/students/*/bonus': ({ params, body }) => change(params[0], { bonus_usd: Math.max(0, find(params[0]).bonus_usd + body.usd) }),
  'PUT /admin/students/*/role': ({ params, body }) => change(params[0], { admin: body.admin }),
  'PUT /admin/students/*/block': ({ params, body }) => change(params[0], { blocked_at: body.blocked ? at(0) : null, block_reason: body.reason }),
  'DELETE /admin/students/*': ({ params }) => { students = students.filter(s => s.id !== params[0]); return null; },
  'PUT /admin/settings': ({ body }) => { daily = body.daily_usd; return body; },
} };
