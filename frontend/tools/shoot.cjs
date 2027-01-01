#!/usr/bin/env node
// Screenshots of the app with made-up data (no backend, no AI credits).
//   node tools/shoot.cjs <out-folder> <name> <path, without the first slash; "/" for the landing page> [--mocks a,b] [--sizes desktop,laptop,phone] [--themes dark,light] [--do file.cjs] [--full]
// --mocks: extra files in tools/mocks (base is always loaded). --do: a module exporting async page => {}, run before the shot.
// Prints page errors, unmocked API calls, sideways overflow, and controls without a name.
const fs = require('fs'), path = require('path');
const { chromium } = require('@playwright/test');
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const [out, name, page0] = args;
// Git Bash turns a lone "/" into its own folder, so "home" also means the landing page.
const route = page0 && (page0 === 'home' ? '/' : '/' + page0.replace(/^\/+/, ''));
if (!page0) { console.error('usage: node tools/shoot.cjs <out-folder> <name> <path> [options]'); process.exit(1); }
const SIZES = { desktop: [1440, 900], laptop: [1100, 760], phone: [390, 844], wide: [1920, 1080] };
const routes = Object.assign({}, ...['base', ...(opt('mocks', '') || '').split(',').filter(Boolean)].map(m => require(path.resolve(__dirname, 'mocks', `${m}.cjs`)).routes));
const table = Object.entries(routes).map(([key, answer]) => { const [method, p] = key.split(' '); return { method, re: new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '([^/]+)') + '$'), stars: (p.match(/\*/g) || []).length, answer }; }).sort((a, b) => a.stars - b.stars);

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  const jobs = opt('sizes', 'desktop,phone').split(',').flatMap(size => opt('themes', 'dark,light').split(',').map(theme => ({ size, theme })));
  const problems = new Set();
  await Promise.all(jobs.map(async ({ size, theme }) => {
    const [width, height] = SIZES[size];
    const page = await (await browser.newContext({ viewport: { width, height }, hasTouch: size === 'phone' })).newPage();
    const tag = `${size}/${theme}`;
    page.on('pageerror', e => problems.add(`${tag} page error: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|WebSocket/.test(m.text())) problems.add(`${tag} console: ${m.text().slice(0, 300)}`); });
    await page.addInitScript(([t, signedOut]) => { localStorage.setItem('theme_choice', t); localStorage.setItem('userName', 'Ali Raza'); if (!signedOut) localStorage.setItem('isAuthenticated', 'true'); }, [theme, args.includes('--signed-out')]);
    await page.route(u => u.pathname.startsWith('/api/'), async r => {
      const req = r.request(), url = new URL(req.url()), p = url.pathname.slice(4);
      for (const row of table) {
        const m = row.method === req.method() && p.match(row.re);
        if (!m) continue;
        let body = null; try { body = req.postDataJSON(); } catch { /* a form */ }
        const answer = typeof row.answer === 'function' ? await row.answer({ url, body, params: m.slice(1) }) : row.answer;
        if (answer === undefined || answer === null) return r.fulfill({ status: 204 });
        return typeof answer === 'string' ? r.fulfill({ status: 200, contentType: 'application/x-ndjson', body: answer }) : r.fulfill({ status: answer.__status ?? 200, json: answer.__status ? answer.json : answer });
      }
      problems.add(`not mocked: ${req.method()} ${p}`);
      return r.fulfill({ status: 404, json: { detail: 'Not mocked' } });
    });
    await page.goto(`${process.env.SITE ?? 'http://localhost:3001'}${route}`);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    if (opt('do')) await require(path.resolve(opt('do')))(page, { size, theme }).catch(e => problems.add(`${tag} --do failed: ${e.message.slice(0, 400)}`));
    await page.waitForTimeout(500);
    const found = await page.evaluate(() => {
      const list = [];
      const wide = document.documentElement.scrollWidth - innerWidth; if (wide > 0) list.push(`page overflows sideways by ${wide}px`);
      const main = document.querySelector('main'); if (main && main.scrollWidth - main.clientWidth > 1) list.push(`main overflows sideways by ${main.scrollWidth - main.clientWidth}px`);
      for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]):not([type=file]), select, textarea')) {
        if (!el.offsetParent) continue;
        const named = el.getAttribute('aria-label') || el.title || el.textContent.trim() || el.placeholder || el.labels?.length || el.getAttribute('aria-labelledby') || el.querySelector('img[alt]:not([alt=""])');
        if (!named) list.push(`no name: ${el.outerHTML.slice(0, 120)}`);
      }
      return list;
    });
    found.forEach(f => problems.add(`${tag} ${f}`));
    if (args.includes('--full')) { const h = await page.evaluate(() => { const m = document.querySelector('main'); return m ? m.scrollHeight + (innerHeight - m.clientHeight) : document.documentElement.scrollHeight; }); await page.setViewportSize({ width, height: Math.min(6000, Math.max(height, h)) }); await page.waitForTimeout(250); }
    await page.screenshot({ path: path.join(out, `${name}-${size}-${theme}.png`) });
  }));
  await browser.close();
  console.log(problems.size ? [...problems].join('\n') : 'clean');
})();
