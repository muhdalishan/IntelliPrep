// A clickable mockup of IntelliPrep in the Tube design. All names and numbers are examples.
const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const SUBJECTS = [
  { name: 'Data Structures', teacher: 'Dr. Sana Iqbal', quiz: '8/10', days: 12, date: '7 Jan', done: 11, topics: 'Arrays,Strings,Linked lists,Stacks,Queues,Recursion,Trees,Search trees,Heaps,Sorting,Searching,Hash tables,AVL rotations,Graphs,Shortest paths,Tries'.split(',') },
  { name: 'Calculus II', teacher: 'Dr. Bilal Ahmed', quiz: '7/10', days: 19, date: '14 Jan', done: 9, topics: 'Limits,Continuity,Derivatives,Chain rule,Max and min,Integrals,Substitution,Areas,Volumes,Integration by parts,Partial fractions,Sequences,Series,Polar curves'.split(',') },
  { name: 'Operating Systems', teacher: 'Ms. Hira Shah', quiz: '5/10', days: 26, date: '21 Jan', done: 5, topics: 'Processes,Threads,System calls,Scheduling,Interrupts,Page replacement,Deadlock,Semaphores,Paging,Segmentation,Virtual memory,File systems,Disk scheduling,Security,Virtual machines'.split(',') },
  { name: 'Discrete Maths', teacher: 'Dr. Omar Farooq', quiz: '6/10', days: 33, date: '28 Jan', done: 3, topics: 'Logic,Sets,Proofs,Relations,Functions,Counting,Permutations,Probability,Graphs,Trees,Recurrences,Number theory'.split(',') },
];
const PAGES = { dashboard: 'Dashboard', planner: 'Planner', progress: 'My progress', groups: 'Study groups' };
const PARTS = ['Overview', 'Notes', 'Flashcards', 'Practice', 'Exam predictions', 'Plan'];

// The menu's own icons, built only from circles and pills like everything else.
const pill = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}"/>`, ball = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const SOLID = {
  nova: pill(2, 9, 3.6, 6) + pill(7.5, 4, 3.6, 16) + pill(13, 7, 3.6, 10) + pill(18.5, 10, 3.6, 4),
};
const STROKE = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/>', plus: '<path d="M12 5v14M5 12h14"/>', arrow: '<path d="M4 12h16M14 6l6 6-6 6"/>',
  file: '<path d="M7 3h7l4 4v14H7zM14 3v4h4"/>', more: '<path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4"/>', camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3"/>',
  out: '<path d="M10 4H5v16h5M10 12h10M16 8l4 4-4 4"/>', moon: '<path d="M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v1M12 20v1M3 12h1M20 12h1M6 6l.5.5M17.5 17.500l.5.5M18 6l-.5.5M6.5 17.5 6 18"/>',
};
// Menu icons, from the app's own set (lucide)
const LINE = {
  dashboard: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  planner: '<path d="M8 2v4M16 2v4M3 10h18"/><rect width="18" height="18" x="3" y="4" rx="2"/>',
  progress: '<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>',
  groups: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3.128a4 4 0 0 1 0 7.744M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',
  settings: '<path d="M14 17H5M19 7h-9"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
};
const line = n => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LINE[n]}</svg>`;
const icon = (n, s = 20) => SOLID[n] ? `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${SOLID[n]}</svg>` : `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${STROKE[n]}</svg>`;
$$('[data-g]').forEach(e => { e.innerHTML = icon(e.dataset.g); });
// Logo: one line draws a graduation cap, and its tassel makes a p (logos/cap-1.svg, logos/word-1.svg)
const BRAND = `<svg aria-hidden="true" viewBox="0 -2 256 242" fill="none" stroke="currentColor" stroke-width="24"><path d="M12 240V66L120 12L228 66L120 120L60 90V132A60 60 0 0 0 180 132V90"/></svg><svg aria-hidden="true" viewBox="-0.5 -56 867 192"><path fill="none" stroke="currentColor" stroke-width="13" stroke-miterlimit="4" d="M6 -6V86M6 -56V-44M46 -6V86M46 40A40 40 0 0 1 126 40V86M170 -35V40A40 40 0 0 0 210 80M148 0H210M228 40H308A40 40 0 1 0 292 72M340 -56V40A40 40 0 0 0 380 80M398 -56V40A40 40 0 0 0 438 80M458 -6V86M458 -56V-44M498 -6V136M498 40A40 40 0 0 1 578 40A40 40 0 0 1 498 40M610 -6V86M610 40A40 40 0 0 1 650 0M668 40H748A40 40 0 1 0 732 72M780 -6V136M780 40A40 40 0 0 1 860 40A40 40 0 0 1 780 40"/></svg>`;
$$('[data-brand]').forEach(e => { e.innerHTML = BRAND; if (e.tagName === 'SPAN') { e.setAttribute('role', 'img'); e.setAttribute('aria-label', 'IntelliPrep'); } });

// Menu
const SHORT = { dashboard: 'Home', planner: 'Planner', progress: 'Progress', groups: 'Groups', settings: 'Settings' };
const phone = matchMedia('(max-width:900px)');
$('.side').innerHTML = `<a class="brand" href="#dashboard" aria-label="IntelliPrep">${BRAND}</a>
<nav class="stops" aria-label="Main">${Object.entries({ ...PAGES, settings: 'Settings' }).map(([k, t]) => `<a class="stop" href="#${k}" data-go="${k}">${line(k)}<span>${t}</span></a>`).join('')}</nav>
<div class="lbl"><span>Subjects</span><button type="button" aria-label="Add a subject" title="Add a subject">${icon('plus', 18)}</button></div>
<div class="subs">${SUBJECTS.map((s, i) => `<button class="sub" type="button" aria-expanded="false" data-sub="${i}" aria-label="${s.name}, ${s.days} days left, ${s.done} of ${s.topics.length} topics learned"><span>${s.name}</span><em>${s.days} days</em><i style="--v:${Math.round(s.done / s.topics.length * 100)}%"></i></button><div class="parts" hidden>${PARTS.map(p => `<a href="#${p === 'Practice' ? 'practice' : 'dashboard'}">${p}</a>`).join('')}</div>`).join('')}</div>
<div class="ai" title="Resets at midnight"><span>AI left today</span><span>72%</span></div>
<div class="who"><button type="button" aria-expanded="false" id="me"><span class="face">A</span><span class="myname">Ali Khan</span>${icon('more', 18)}</button><div class="pop" hidden><button type="button" id="flip"></button><a href="#landing">${icon('out')}Sign out</a></div></div>`;
const labels = () => $$('.stop').forEach(a => { a.lastChild.textContent = phone.matches ? SHORT[a.dataset.go] : { ...PAGES, settings: 'Settings' }[a.dataset.go]; });
labels(); phone.addEventListener('change', labels);
$$('.sub').forEach(b => { b.onclick = () => { const open = b.getAttribute('aria-expanded') !== 'true'; $$('.sub').forEach(x => { x.setAttribute('aria-expanded', x === b && open); x.nextElementSibling.hidden = !(x === b && open); }); if (open) say(+b.dataset.sub); }; });
const pop = open => { $('.pop').hidden = !open; $('#me').setAttribute('aria-expanded', open); };
$('#me').onclick = e => { e.stopPropagation(); pop($('.pop').hidden); };
document.addEventListener('click', () => pop(false)); document.addEventListener('keydown', e => { if (e.key === 'Escape') pop(false); });

// The tube: one bubble per topic, folded into rows on phones, ending at the exam date.
function tube(svg, s, w, rows, live) {
  const g = w > 600 ? 150 : 112, t = w > 600 ? 92 : 72, R = g / 2, l = R + t / 2, r = w - l, n = s.topics.length;
  let d = `M${t / 2} ${t / 2}`, y = t / 2;
  for (let i = 0; i < rows; i++) { const end = i === rows - 1, right = i % 2 === 0; d += `H${right ? (end ? w - t / 2 : r) : (end ? t / 2 : l)}`; if (!end) { y += g; d += `A${R} ${R} 0 0 ${right ? 1 : 0} ${right ? r : l} ${y}`; } }
  svg.setAttribute('viewBox', `0 0 ${w} ${y + t / 2}`); svg.innerHTML = `<path d="${d}" stroke-width="${t}"/>`;
  const path = svg.firstChild, all = path.getTotalLength();
  svg.innerHTML += Array.from({ length: n + 1 }, (_, i) => {
    const { x, y: v } = path.getPointAtLength(all * i / n), [day, month] = s.date.split(' ');
    if (i === n) return `<circle cx="${x}" cy="${v}" r="${t * .42}" fill="#fff"/><text x="${x}" y="${v - 1}" font-size="${t * .29}">${day}</text><text x="${x}" y="${v + t * .21}" font-size="${t * .22}">${month}</text>`;
    const st = i < s.done ? 'learned' : i === s.done ? 'up' : 'ahead';
    return `<g class="dot ${st}" data-t="${i}" ${live ? `tabindex="0" role="button" aria-label="${s.topics[i]}, ${SAY[st]}"` : ''}>${st === 'up' ? `<circle class="halo" cx="${x}" cy="${v}" r="${t * .62}"/>` : ''}<circle class="v" cx="${x}" cy="${v}" r="${t * (st === 'up' ? .46 : .31)}"/></g>`;
  }).join('');
}
const SAY = { learned: 'learned', up: 'up next', ahead: 'not started' };
const say = (i, t = SUBJECTS[i].done) => { const s = SUBJECTS[i]; $('#t').textContent = s.topics[t]; $('#p').textContent = t === s.done ? `Up next in ${s.name}` : `${s.name}, ${t < s.done ? 'learned' : 'not started'}`; };

// Dashboard
const go = icon('arrow', 17);
$('.map').innerHTML = SUBJECTS.map(s => `<article class="subj" data-name="${s.name}"><div><h3>${s.name}</h3><small>${s.teacher}</small></div><div class="meta"><span>${s.quiz} <small>last quiz</small></span><span>${s.days} days <small>left</small></span><div class="acts"><a href="#dashboard">Notes</a><a href="#dashboard">Flashcards</a><a href="#practice">Quiz</a></div></div><svg class="tube"></svg></article>`).join('');
$('#todo').innerHTML = [['Data Structures paper in 12 days', 'A timed practice exam is the closest thing to the real one', 'Practice exam'], ['18 flashcards due today', 'Review them before they slip', 'Review'], ['7 weak topics to go over', 'From questions you got wrong or flagged', 'Go over'], ['Finish the scheduling worksheet', 'Reminder, Sat 18:00, Operating Systems', 'Open plan']].map(([a, b, c]) => `<li><a href="${c === 'Open plan' ? '#planner' : '#practice'}"><span><h3>${a}</h3><small>${b}</small></span><em>${c}${go}</em></a></li>`).join('');
const STAGES = [['To study', 6, 'none'], ['Learning', 4, 'var(--here)'], ['Practiced', 5, 'var(--mid)'], ['Mastered', 8, 'var(--done)']];
$('.stages').innerHTML = STAGES.map(([, n, c]) => `<i style="flex:${n};background:${c}">${n}</i>`).join('');
$('.key').innerHTML = STAGES.map(([t, n, c]) => `<li><i style="background:${c}"></i>${t}<b>${n}</b></li>`).join('');
$('.figs').innerHTML = [[4, 'Day streak'], [18, 'Cards due today'], [64, 'Cards mastered'], [7, 'Weak topics'], [9, 'Quizzes taken']].map(([n, t]) => `<div><dt>${t}</dt><dd>${n}</dd></div>`).join('');
$('#likely').innerHTML = [['Hash table load factor', 82, 0], ['Integration by parts', 74, 1], ['Page replacement', 68, 2], ['Equivalence relations', 61, 3]].map(([t, n, i]) => `<li><p>${t}<span>${n}%</span></p><i style="--v:${n}%"></i><small>${SUBJECTS[i].name}</small></li>`).join('');
$('#notes').innerHTML = [['Lecture 9 Hash tables.pdf', 1], ['Integration worksheet.pdf', 1], ['OS week 6 slides.pdf', 0], ['Discrete maths notes.pdf', 1]].map(([n, ok]) => `<li><a href="#dashboard">${icon('file')}<span class="f">${n}</span><small>${ok ? 'Ready' : 'Reading'}</small></a></li>`).join('');
$('#find').oninput = e => $$('.subj').forEach(x => { x.hidden = !x.dataset.name.toLowerCase().includes(e.target.value.trim().toLowerCase()); });
const small = matchMedia('(max-width:900px)');
function drawTubes() {
  $$('.map .tube').forEach((v, i) => { tube(v, SUBJECTS[i], small.matches ? 380 : 1560, small.matches ? 3 : 1, true); v.querySelectorAll('.dot').forEach(d => { d.onmouseenter = d.onfocus = d.onclick = () => say(i, +d.dataset.t); }); v.onmouseleave = () => say(i); });
  tube($('#land'), SUBJECTS[0], small.matches ? 380 : 1240, small.matches ? 3 : 2);
}
drawTubes(); small.onchange = drawTubes; say(0);

// Settings
const JUMP = [['profile', 'Profile'], ['goal', 'Study goal'], ['look', 'Appearance'], ['nova', 'Nova'], ['alerts', 'Notifications'], ['cal', 'Calendar'], ['account', 'Account and data']];
$('.jump').innerHTML = JUMP.map(([k, t]) => `<a href="#settings" data-j="${k}">${t}</a>`).join('');
let held = 0;
const mark = k => $$('.jump a').forEach(a => { const on = a.dataset.j === k; if (on !== a.classList.contains('on')) { a.classList.toggle('on', on); if (on) $('.jump').scrollTo({ left: a.offsetLeft - 60, behavior: 'smooth' }); } });
$$('.jump a').forEach(a => { a.onclick = e => { e.preventDefault(); held = Date.now() + 900; mark(a.dataset.j); $(`#s-${a.dataset.j}`).scrollIntoView(); }; });
const spy = () => { if (Date.now() < held || !$('.set').classList.contains('on')) return; let now = 'profile'; JUMP.forEach(([k]) => { if ($(`#s-${k}`).getBoundingClientRect().top < 180) now = k; }); if (innerHeight + scrollY > document.documentElement.scrollHeight - 4 && scrollY > 0) now = 'account'; mark(now); };
addEventListener('scroll', spy, { passive: true });
$$('.sw').forEach(b => { b.onclick = () => { b.setAttribute('aria-checked', b.getAttribute('aria-checked') !== 'true'); if (b.id === 'wake') $('.hey').classList.toggle('asleep', b.getAttribute('aria-checked') !== 'true'); }; });
document.addEventListener('click', e => { const b = e.target.closest('[data-done]'); if (!b || b.disabled) return; b.dataset.was ??= b.textContent; b.textContent = b.dataset.done; if (/^Save/.test(b.dataset.was) || b.id === 'pwb') setTimeout(() => { b.textContent = b.dataset.was; }, 1800); });
$('.me').onsubmit = e => { e.preventDefault(); const n = $('#name').value.trim() || 'Student'; $('.myname').textContent = n; $$('.face').forEach(f => { f.textContent = n[0].toUpperCase(); }); if (!$('.photo span').style.backgroundImage) $('.photo span').textContent = n[0].toUpperCase(); };
$('.photo input').onchange = e => { const f = e.target.files[0]; if (f) { $('.photo span').style.backgroundImage = `url(${URL.createObjectURL(f)})`; $('.photo span').textContent = ''; } };
$('.goal').innerHTML = [1, 2, 3, 4, 5, 6, 7].map(n => `<button type="button" aria-label="${n} days a week">${n}</button>`).join('');
const goal = n => { $('#goal-t').textContent = `${n} day${n === 1 ? '' : 's'} a week`; $$('.goal button').forEach((b, i) => { b.classList.toggle('in', i < n); b.setAttribute('aria-pressed', i === n - 1); }); };
$$('.goal button').forEach((b, i) => { b.onclick = () => goal(i + 1); }); goal(5);
const shot = (g, p, t, side, line, done, here, hollow) => `<svg viewBox="0 0 320 180" aria-hidden="true"><rect width="320" height="180" fill="${g}"/><rect width="72" height="180" fill="${side}"/><rect x="7" y="34" width="58" height="14" rx="4" fill="#fff" opacity=".14"/>${[14, 39, 55, 69, 83, 110, 128, 146].map((y, i) => `<rect x="13" y="${y}" width="${[34, 28, 22, 30, 24, 46, 46, 46][i]}" height="${i > 4 ? 2 : 4}" rx="1" fill="${done}" opacity="${i < 2 ? 1 : .55}"/>`).join("")}<rect x="88" y="14" width="222" height="34" rx="17" fill="${t}"/><circle cx="106" cy="31" r="11" fill="${here}"/><rect x="88" y="58" width="222" height="112" rx="18" fill="${p}"/>${[86, 128].map((y, k) => `<rect x="102" y="${y - 12}" width="60" height="6" rx="3" fill="${line}"/><rect x="102" y="${y}" width="194" height="18" rx="9" fill="${t}"/>${Array.from({ length: 9 }, (_, i) => `<circle cx="${112 + i * 21.8}" cy="${y + 9}" r="${i === 6 - k * 3 ? 8 : 5}" fill="${i < 6 - k * 3 ? done : i === 6 - k * 3 ? here : hollow}"/>`).join('')}`).join('')}</svg>`;
$('.themes').innerHTML = `<button type="button" data-theme-is="light">${shot('#EFEFEF', '#FFFFFF', '#282828', '#202020', '#202020', '#E6E6E6', '#FE946A', '#7A7A7A')}<span>Light</span></button><button type="button" data-theme-is="dark">${shot('#191919', '#202020', '#2E2E2E', '#202020', '#F2F2F2', '#E6E6E6', '#FE946A', '#7A7A7A')}<span>Dark</span></button>`;
function theme(t) { document.documentElement.dataset.theme = t; try { localStorage.setItem('tube-theme', t); } catch { /* private window */ } $$('[data-theme-is]').forEach(b => b.setAttribute('aria-pressed', b.dataset.themeIs === t)); $('#flip').innerHTML = t === 'dark' ? `${icon('sun')}Light theme` : `${icon('moon')}Dark theme`; }
$$('[data-theme-is]').forEach(b => { b.onclick = () => theme(b.dataset.themeIs); }); $('#flip').onclick = () => theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
let kept; try { kept = localStorage.getItem('tube-theme'); } catch { /* private window */ } theme(kept === 'light' ? 'light' : 'dark');
$('.wave').innerHTML = [28, 56, 40, 88, 48, 68, 24].map(h => `<i style="--h:${h}px"></i>`).join('');
$('#nova').oninput = e => { e.target.value = e.target.value.replace(/[^a-zA-Z ]/g, ''); $('#hey').textContent = e.target.value.trim() || 'Nova'; };
$('.day').innerHTML = '<i></i>'.repeat(24);
const quiet = () => { const [a, b] = [$('#q1').value, $('#q2').value].map(v => v ? +v.slice(0, 2) : null); $$('.day i').forEach((d, h) => d.classList.toggle('q', a !== null && b !== null && (a <= b ? h >= a && h < b : h >= a || h < b))); $('.day').setAttribute('aria-label', `Quiet from ${$('#q1').value} to ${$('#q2').value}`); };
$('#q1').oninput = $('#q2').oninput = quiet; quiet();
$('#pw').oninput = e => { $('#pwb').disabled = e.target.value.length < 8; };
function calendar(on) {
  $('#cal').innerHTML = on ? `<div class="link"><button class="btn" type="button">Add to Google Calendar</button><button class="soft" type="button" data-done="Copied">Copy link</button></div><p class="url">https://intelliprep.example/calendar/your-private-link.ics</p><p>Anyone with this link can see your exam dates, classes and reminders. For Apple Calendar or Outlook, copy it and subscribe from URL.</p><div class="link" style="margin-top:18px"><button class="soft" type="button">Replace link</button><button class="soft danger" type="button" id="caloff">Turn off</button></div>` : `<div class="row"><div><h3>Calendar link</h3><p>Works with Google Calendar, Apple Calendar and Outlook, and updates by itself</p></div><button class="btn" type="button" id="calon">Make my link</button></div>`;
  $(on ? '#caloff' : '#calon').onclick = () => calendar(!on);
}
calendar(false);

// Practice
$('.opts').innerHTML = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'].map(o => `<button class="opt" type="button"><i>${o}</i></button>`).join('');
$$('.opt').forEach((o, i) => { o.onclick = () => { if ($('.quiz').classList.contains('done')) return; $('.quiz').classList.add('done'); $$('.opt')[0].classList.add('right'); if (i) o.classList.add('wrong'); $('.verdict').textContent = i ? 'Not this one. It is O(1)' : 'Correct'; }; });

// Screens
function show() {
  const all = ['landing', 'practice', ...Object.keys(PAGES), 'settings'], h = location.hash.slice(1), now = all.includes(h) ? h : 'dashboard';
  $$('[data-screen]').forEach(s => s.classList.toggle('on', s.dataset.screen.split(' ').includes(now)));
  $$('[data-go]').forEach(a => { a.classList.toggle('on', a.dataset.go === now); a.toggleAttribute('aria-current', a.dataset.go === now); });
  $('#soon').textContent = PAGES[now] || ''; if (now === 'practice') { $('.quiz').classList.remove('done'); $('.verdict').textContent = ''; $$('.opt').forEach(o => o.classList.remove('right', 'wrong')); }
  scrollTo({ top: 0, behavior: 'instant' }); spy();
}
addEventListener('hashchange', show); small.addEventListener('change', show); show();
