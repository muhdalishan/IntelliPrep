// Settings: notification preferences and the calendar link, kept while the page is open.
let prefs = {
  channels_available: ['app', 'telegram', 'email', 'push', 'sms', 'whatsapp'], telegram_linked: false, email: 'ali.raza@ucp.edu.pk',
  phone: '+92 300 1234567', push_devices: 0, push_public_key: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
  weekly_email: true, weekly_email_available: true, quiet_hours_start: '22:30:00', quiet_hours_end: '07:00:00', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
};
let link = { url: null, google_url: null };
const url = 'https://intelliprep.example/api/calendar/7f3a9c2e41b84d0f9e6a5b8c1d2e3f40.ics';

module.exports = {
  routes: {
    'GET /notifications/preferences': () => prefs,
    'PATCH /notifications/preferences': ({ body }) => (prefs = { ...prefs, ...body }),
    'PUT /notifications/preferences': ({ body }) => (prefs = { ...prefs, ...body }),
    'POST /notifications/telegram/link': { url: 'about:blank' },
    'GET /calendar/link': () => link,
    'POST /calendar/link': () => (link = { url, google_url: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(url)}` }),
    'DELETE /calendar/link': () => { link = { url: null, google_url: null }; return null; },
    'DELETE /auth/account': null,
    'GET /groups': [],
    'GET /notifications/inbox': [],
    'GET /admin/access': { admin: false },
  },
};
