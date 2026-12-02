(() => {
'use strict';
const CFG = window.QAME_CONFIG || {};
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);

/* ---------- tiny DOM helper (text only: never innerHTML with data) ---------- */
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  kids.flat().forEach(c => { if (c == null || c === false) return; e.append(c instanceof Node ? c : document.createTextNode(c)); });
  return e;
}
function toast(msg, bad) {
  const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, msg);
  document.body.append(t); setTimeout(() => t.remove(), 4500);
}
function ask(title, body, ok) {
  return new Promise(res => {
    const d = h('dialog', {}, h('h2', {}, title), h('p', {}, body),
      h('div', { class: 'row end' },
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { d.close(); res(false); } }, 'Go back'),
        h('button', { class: 'btn', type: 'button', onclick: () => { res(true); d.close(); } }, ok)));
    d.addEventListener('close', () => { res(false); d.remove(); });
    document.body.append(d); d.showModal();
  });
}
async function api(action, body = {}) {
  if (!CFG.API_URL || CFG.API_URL.includes('PASTE_')) throw new Error('API_URL is not set. Create config.js from config.example.js.');
  const token = sessionStorage.getItem('qame_tok');
  const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token, ...body }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error);
  return j.data;
}

/* ---------- scoring ---------- */
const mean = a => { a = a.filter(x => x !== '' && x != null && !isNaN(x)).map(Number); return a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length * 100) / 100 : null; };
// Descriptor bands: edit here if your office uses different cut-offs.
const describe = v => v === '' || v == null ? '' : v >= 3.5 ? 'Strongly Agree' : v >= 2.5 ? 'Agree' : v >= 1.5 ? 'Disagree' : 'Strongly Disagree';
const SCALE = [[4, 'Strongly Agree'], [3, 'Agree'], [2, 'Disagree'], [1, 'Strongly Disagree']];
const TYPES = ['Teaching', 'Non-Teaching', 'Teaching Related'];
const SCHEMA = [
  { id: 's1', title: 'I. Program Management, Objectives and Content', items: [
    'The training program was delivered as planned.', 'The training program was managed efficiently.', 'The training program was well-structured.',
    'The program objectives were clearly presented.', 'The program and session objectives were attained.', 'The time allotted for the activities were sufficient.',
    'The program content was appropriate and beneficial to participants’ roles and responsibilities.'] },
  { id: 's2', title: 'II. Training Venue', items: [
    'The venue is well-lighted and well-ventilated', 'The venue has adequate soundproofing.', 'The venue has sufficient space for program activities.',
    'The venue has sanitary and hygienic conditions with adequate comfort rooms.', 'The venue has a strong and reliable internet connection working during the program.'] },
  { id: 's3', title: 'III. Food/Meals', items: [
    'The meals were nutritious, well-prepared and tasty.', 'The meals considered the needs of participants with special dietary requirements.',
    'The meals were sufficient in quantity.', 'The meals were based on the menu/purchase order.'] },
  { id: 's4', title: 'IV. Program Management Team/Administrative Arrangements', items: [
    'The registration process was organized and systematic.', 'Relevant information/materials were available and accessible.',
    'The members of the secretariat/PMT were efficient, responsible, courteous and responsive to the needs of the participants.',
    'Socially inclusive, gender-sensitive, and non-discriminatory stereotypical language was always used.', 'The instructions given throughout the program were clear and easy to follow.'] },
  { id: 's5', per: true, group: 'Evaluation of Session and Resource Speakers', title: 'Session', items: [
    'The topic was relevant to our work', 'The session was well-planned', 'The objectives of the session were achieved.', 'The time allotment for the topic was adequate.',
    'The activities were appropriate for adult learners.', 'Time to start and to end was observed.', 'The learning materials were adequate and relevant.',
    'The support materials were adequate.', 'The participants were able to demonstrate their learning.'] },
  { id: 's6', per: true, title: 'Facilitator/Resource Speaker', items: [
    'The facilitator/resource speaker exhibited full grasp of the topic.', 'The facilitator/resource speaker was sensitive to the participants’ mood.',
    'The facilitator/resource speaker deepened learning by processing activities and asking stimulating questions.', 'The facilitator/resource speaker maintained positive learning environment.',
    'The facilitator/resource speaker used non-discriminatory, gender sensitive and socially inclusive language throughout the session.', 'The facilitator/resource speaker expressed ideas clearly',
    'The facilitator/resource speaker used appropriate training aids.', 'The facilitator/resource speaker observed appropriate attire.',
    'The facilitator/resource speaker was able to firm up attainment of objectives of the session.'] }
];

/* ---------- routing ---------- */
// Only the exact admin address opens the admin page; every other address (including none) opens the participant form.
const isAdminRoute = () => /^#\/admin\/?$/.test(location.hash);
async function route() {
  const root = $('#app');
  root.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  const admin = isAdminRoute();
  try { admin ? await adminView(root) : await form1View(root); }
  catch (e) {
    root.replaceChildren(h('section', { class: 'card err' },
      h('h2', {}, admin ? 'The admin page could not be loaded' : 'The form could not be loaded'),
      h('p', {}, admin ? e.message : 'Please check your internet connection and try again.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: route }, 'Try again'),
        admin && h('a', { class: 'btn ghost', href: '#/' }, 'Go to the participant form'))));
  }
  root.focus({ preventScroll: true });
}
// NOTE: the first route() call is at the very bottom of this file, after every `const`/`let` below has been initialised.

/* =====================================================================
   FORM 1 : participant rating survey (locked after submission)
   ===================================================================== */
async function form1View(root) {
  const cfg = await api('config');
  root.replaceChildren(h('section', { class: 'card hero' },
    h('p', { class: 'code' }, 'RV-QAME TOOL-01'),
    h('h1', {}, 'Daily Online Monitoring and Evaluation Form'),
    cfg.title && h('p', { class: 'prog' }, cfg.title + (cfg.dateVenue ? ' — ' + cfg.dateVenue : '')),
    h('p', {}, 'Rate the program using the scale below. All items are required; the progress bar shows how many you have answered.'),
    h('div', { class: 'notice' }, h('strong', {}, 'Data Privacy Statement. '),
      'All the data to be generated will be treated with utmost confidentiality and shall be governed by Republic Act 10173, otherwise known as the Data Privacy Act of 2012.')));
  if (!cfg.open) { root.append(h('section', { class: 'card' }, h('h2', {}, 'Evaluation is not open'), h('p', {}, 'The program team has not opened this evaluation yet. Please check back later.'))); return; }

  const sel = h('select', { id: 'day', 'aria-label': 'Training day' }, Array.from({ length: cfg.days }, (_, i) => h('option', { value: i + 1 }, 'Day ' + (i + 1))));
  const body = h('div');
  root.append(h('section', { class: 'card' }, h('label', { class: 'fld', for: 'day' }, h('span', {}, 'Which training day are you evaluating?'), sel)), body);
  const lockKey = () => `qame_lock_${cfg.id}_${sel.value}`;
  function draw() {
    const lock = localStorage.getItem(lockKey());
    body.replaceChildren(lock ? locked(JSON.parse(lock), +sel.value) : build(+sel.value));
  }
  sel.addEventListener('change', draw);

  function locked(l, day) {
    return h('section', { class: 'card seal' }, h('h2', {}, 'Submitted and locked'),
      h('p', {}, `Your Day ${day} evaluation has been recorded. It can no longer be edited or resubmitted.`),
      l.ref && h('p', {}, 'Reference no.: ', h('code', {}, l.ref)), l.at && h('p', { class: 'muted' }, 'Recorded ' + l.at),
      l.hash && h('p', { class: 'muted' }, 'Integrity code: ', h('code', {}, l.hash.slice(0, 16))));
  }

  function build(day) {
    const ratings = {}, fieldsets = [];
    const f = h('form', { autocomplete: 'on' });
    const fld = (label, input) => h('label', { class: 'fld' }, h('span', {}, label), input);
    const submit = h('button', { class: 'btn', type: 'submit' }, 'Submit and lock');
    // Speakers are entered by the admin (Program settings). If none are set for this day, one unnamed block is shown.
    const named = (((cfg.speakers || {})[day]) || []).filter(Boolean);
    const speakers = named.length ? named : [''];
    const total = SCHEMA.reduce((n, s) => n + s.items.length * (s.per ? speakers.length : 1), 0);
    const bar = h('progress', { class: 'pbar', max: total, 'aria-label': 'Survey progress' });
    bar.value = 0;
    const barTxt = h('span', { class: 'pbarTxt', 'aria-live': 'polite' }, `0 of ${total} answered`);
    const refresh = () => { const n = Object.keys(ratings).length; bar.value = n; barTxt.textContent = n >= total ? `All ${total} answered. You can submit now.` : `${n} of ${total} answered`; };
    function addBlock(s, prefix, title) {
      const avg = h('output', {}, '—');
      const card = h('section', { class: 'card' }, h('h2', {}, title));
      const upd = () => { const v = mean(s.items.map((_, i) => ratings[prefix + s.id + '_' + (i + 1)])); avg.textContent = v == null ? '—' : v.toFixed(2); };
      s.items.forEach((t, i) => {
        const key = prefix + s.id + '_' + (i + 1);
        const fs = h('fieldset', { class: 'ind' }, h('legend', {}, t),
          h('div', { class: 'opts' },
            SCALE.map(([v, l]) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: key, value: v, onchange: () => { ratings[key] = v; fs.classList.remove('missing'); upd(); refresh(); } }), h('span', { class: 'n' }, v), h('span', { class: 't' }, l)))));
        fieldsets.push({ key, el: fs }); card.append(fs);
      });
      card.append(h('p', { class: 'avg' }, 'Average: ', avg));
      f.append(card);
    }

    f.append(h('section', { class: 'card' }, h('h2', {}, 'Demographic profile'),
      fld('Name', h('input', { name: 'name', required: true, maxlength: 120, autocomplete: 'name' })),
      fld('Email', h('input', { name: 'email', type: 'email', required: true, maxlength: 120, autocomplete: 'email' })),
      fld('Sex', h('select', { name: 'sex', required: true }, h('option', { value: '' }, 'Choose'), ['Male', 'Female', 'Prefer not to say'].map(x => h('option', { value: x }, x)))),
      fld('Position', h('input', { name: 'position', required: true, maxlength: 120 })),
      fld('Office/Division', h('input', { name: 'office', required: true, maxlength: 160 })),
      h('fieldset', { class: 'fld' }, h('legend', {}, 'Description of participant'),
        h('div', { class: 'chips' }, TYPES.map((t, i) => h('label', { class: 'chip' }, h('input', { type: 'radio', name: 'type', value: t, required: i === 0 }), h('span', {}, t)))))));

    f.append(h('section', { class: 'card legend' }, h('strong', {}, 'Scale: '), SCALE.map(([n, l]) => h('span', {}, `(${n}) ${l}`)),
      h('div', { class: 'pbarRow' }, bar, barTxt)));
    SCHEMA.filter(s => !s.per).forEach(s => addBlock(s, '', s.title));
    const perSchema = SCHEMA.filter(s => s.per);
    f.append(h('h2', { class: 'grp' }, perSchema[0].group));
    speakers.forEach((name, k) => {
      if (name) f.append(h('h3', { class: 'spk' }, `Speaker ${k + 1} of ${speakers.length}: ${name}`));
      perSchema.forEach(s => addBlock(s, 'sp' + (k + 1) + '_', name ? `${s.title} — ${name}` : s.title));
    });

    f.append(h('section', { class: 'card' }, h('h2', {}, 'Comments/Suggestions'), h('textarea', { name: 'comments', rows: 5, maxlength: 2000, 'aria-label': 'Comments and suggestions' })));
    f.append(h('input', { name: 'website', class: 'hp', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' }));
    f.append(h('section', { class: 'card' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'consent', required: true }), h('span', {}, 'I have read the Data Privacy Statement and consent to the collection and processing of my information for QAME monitoring.')),
      h('p', { class: 'muted' }, 'Submissions are final. Once submitted, this evaluation is locked and cannot be edited or resubmitted.'), submit));

    f.addEventListener('submit', async e => {
      e.preventDefault();
      const open = fieldsets.filter(x => ratings[x.key] == null);
      if (open.length) {
        open.forEach(x => x.el.classList.add('missing'));
        open[0].el.scrollIntoView({ block: 'center' });
        return toast(`Please answer every item: ${open.length} left.`, true);
      }
      if (!await ask('Submit and lock?', `After you submit, your Day ${day} evaluation cannot be edited or resubmitted.`, 'Submit and lock')) return;
      submit.disabled = true;
      const fd = new FormData(f);
      // Shared sections go in `flat`; each speaker's Session/Facilitator ratings stay separate.
      const flat = {}, perSpeaker = speakers.map(name => ({ name, ratings: {} }));
      Object.entries(ratings).forEach(([k, v]) => { const m = /^sp(\d+)_(.+)$/.exec(k); if (m) perSpeaker[m[1] - 1].ratings[m[2]] = v; else flat[k] = v; });
      try {
        const res = await api('submit', { day, consent: fd.get('consent') === 'on', website: fd.get('website'), ratings: flat, speakers: perSpeaker, comments: fd.get('comments'),
          profile: { name: fd.get('name'), email: fd.get('email'), sex: fd.get('sex'), position: fd.get('position'), office: fd.get('office'), type: fd.get('type') } });
        localStorage.setItem(lockKey(), JSON.stringify(res)); draw(); scrollTo(0, 0);
      } catch (err) {
        if (/^LOCKED/.test(err.message)) { localStorage.setItem(lockKey(), JSON.stringify({ ref: '', at: '', hash: '' })); draw(); }
        else { toast(err.message, true); submit.disabled = false; }
      }
    });
    return f;
  }
  draw();
}

/* =====================================================================
   ADMIN PORTAL (token issued by the Apps Script backend; no secrets here)
   ===================================================================== */
function loginView(root) {
  const pw = h('input', { type: 'password', required: true, autocomplete: 'current-password', 'aria-label': 'Admin password' });
  const msg = h('p', { class: 'err-text', role: 'alert' });
  root.replaceChildren(h('form', { class: 'card narrow', onsubmit: async e => {
    e.preventDefault(); msg.textContent = '';
    try { const r = await api('login', { password: pw.value }); sessionStorage.setItem('qame_tok', r.token); route(); }
    catch (err) { msg.textContent = err.message; pw.value = ''; }
  } }, h('h1', {}, 'Admin sign-in'), h('p', { class: 'muted' }, 'Forms 4 and 5 are restricted to the QAME administrator. The password is verified by the server, never in this page.'),
    h('label', { class: 'fld' }, h('span', {}, 'Password'), pw), msg, h('button', { class: 'btn', type: 'submit' }, 'Sign in')));
}

const S = { tab: 'f4', edit: false };
let root, redraw;

const norm = (def, saved) => { const o = Object.assign(def, saved || {}); o.header = Object.assign(def.header, (saved || {}).header); o.labels ||= {}; o.ov ||= {}; return o; };
const newHeader = () => ({ title: '', dateVenue: '', provider: '', areas: '', teaching: '', nonTeaching: '', related: '' });
const def4 = () => ({ labels: {}, ov: {}, header: newHeader(), sessionRows: [], sessionFindings: '', opsRows: [], opsFindings: '',
  incidents: [{ id: uid(), incident: '', provider: '', action: '', status: '' }], incFindings: '',
  post: { rows: [{ id: uid(), label: 'Online evaluation mean (auto)', pm: '', acc: '', venue: '', food: '', pmt: '' }], overall: '', comments: '', learning: '', analysis: '' },
  recFuture: '', recPolicy: '', submittedBy: '', notedBy: '', notedRole: 'School Head/PSDS/Chief ES' });
const def5 = () => ({ labels: {}, ov: {}, header: newHeader(), daily: '', eop: '', overall: '', analysis: '', recs: '', preparedBy: '', notedBy: '' });

async function adminView(r) {
  root = r;
  if (!sessionStorage.getItem('qame_tok')) return loginView(root);
  try {
    [S.cfg, S.agg, S.d4, S.d5] = [await api('config'), await api('aggregates'), await api('getDoc', { form: 4 }), await api('getDoc', { form: 5 })];
  } catch (e) { if (/^AUTH/.test(e.message)) { sessionStorage.removeItem('qame_tok'); return loginView(root); } throw e; }
  S.d4 = norm(def4(), S.d4); S.d5 = norm(def5(), S.d5);
  if (!S.d4.post.rows) S.d4.post.rows = def4().post.rows;
  try { pull4(); pull5(); } catch (e) { console.error(e); }                       // fill from Form 1 on every visit; edited cells are never overwritten
  if (window.QAME_PRINT) window.QAME_PRINT.provider = () => S.tab === 'f4' ? printSpec(4) : S.tab === 'f5' ? printSpec(5) : null;
  redraw = () => { const y = scrollY; root.replaceChildren(shell()); scrollTo(0, y); };
  redraw();
}

function shell() {
  const tab = (id, t) => h('button', { type: 'button', class: 'tab', 'aria-selected': S.tab === id, onclick: () => { S.tab = id; redraw(); } }, t);
  return h('div', { class: 'admin' },
    h('div', { class: 'tabs' }, tab('f4', 'Form 4'), tab('f5', 'Form 5'), tab('resp', 'Responses'), tab('set', 'Program and integrity'),
      h('button', { type: 'button', class: 'link', onclick: async () => { try { await api('logout'); } catch (_) {} sessionStorage.removeItem('qame_tok'); route(); } }, 'Sign out')),
    S.tab === 'f4' ? f4() : S.tab === 'f5' ? f5() : S.tab === 'resp' ? responses() : settings());
}

/* ----- Form 1 responses: admin can review and remove submissions ----- */
function responses() {
  const list = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  async function load() {
    try {
      const d = await api('listResponses');
      const rows = Array.isArray(d) ? d : (d && d.rows) || [];
      if (!rows.length) return list.replaceChildren(h('p', { class: 'muted' }, 'No responses yet.'));
      list.replaceChildren(h('div', { class: 'scroll' }, h('table', { class: 'grid resp' },
        h('thead', {}, h('tr', {}, ['Reference no.', 'Day', 'Participant', 'Submitted', ''].map(x => h('th', {}, x)))),
        h('tbody', {}, rows.map(r => h('tr', {}, h('td', {}, h('code', {}, r.ref)), h('td', {}, r.day), h('td', {}, r.name || ''), h('td', {}, r.at || ''),
          h('td', {}, h('button', { type: 'button', class: 'btn ghost sm', 'aria-label': `Remove response ${r.ref}`, onclick: () => remove(r) }, 'Remove'))))))));
    } catch (e) { list.replaceChildren(h('p', { class: 'err-text' }, e.message)); }
  }
  async function remove(r) {
    if (!await ask('Remove this response?', `Response ${r.ref} (Day ${r.day}) will be removed from the results. This cannot be undone.`, 'Remove')) return;
    try { await api('deleteResponse', { ref: r.ref }); S.agg = await api('aggregates'); toast('Response removed.'); load(); }
    catch (e) { toast(e.message, true); }
  }
  load();
  return h('section', { class: 'card' }, h('h2', {}, 'Form 1 responses'),
    h('p', { class: 'muted' }, 'Submitted participant evaluations. Removing one deletes it from the results; the participant’s own device will still show it as submitted.'), list);
}

/* ----- printing (layouts live in print.js and copy the DepEd Word forms) ----- */
function printSpec(n) { return n === 4 ? { kind: 4, data: S.d4 } : { kind: 5, data: S.d5 }; }
function doPrint(spec) {
  if (!window.QAME_PRINT) return print();
  try { window.QAME_PRINT.build(spec); } catch (e) { console.error(e); toast('Could not prepare the print layout: ' + e.message, true); return; }
  setTimeout(() => print(), 80);
}
function blankForm1(day) {
  const names = (((S.cfg.speakers || {})[day]) || []).filter(Boolean);
  doPrint({ kind: 1, data: { schema: SCHEMA, types: TYPES, profile: {}, ratings: {}, speakers: names.length ? names : [''], comments: '' } });
}

/* ----- editable-field helpers ----- */
const lab = (d, key, def) => S.edit
  ? h('input', { class: 'lbl', value: d.labels[key] ?? def, 'aria-label': 'Edit label', oninput: e => d.labels[key] = e.target.value })
  : h('span', {}, d.labels[key] ?? def);
function txt(obj, f, o = {}) {
  const e = h(o.area ? 'textarea' : 'input', { value: obj[f] ?? '', rows: o.area ? 4 : null, class: o.d && o.d.ov[o.key] ? 'ov' : '' });
  e.addEventListener('input', () => { obj[f] = e.value; if (o.d) { o.d.ov[o.key] = true; e.classList.add('ov'); } });
  return e;
}
function num(d, obj, f, key) {
  const dsc = h('small', { class: 'dsc' }, describe(obj[f]));
  const i = h('input', { type: 'number', step: '0.01', min: '1', max: '4', class: 'num' + (d.ov[key] ? ' ov' : ''), value: obj[f] ?? '' });
  i.addEventListener('input', () => { obj[f] = i.value === '' ? '' : +i.value; d.ov[key] = true; i.classList.add('ov'); dsc.textContent = describe(obj[f]); });
  return h('div', { class: 'numcell' }, i, dsc);
}
const area = (d, obj, f, key, def) => h('div', { class: 'fld' }, lab(d, key, def), txt(obj, f, { area: true }));
const q = (d, key, def) => h('h3', {}, lab(d, key, def));
function grid(d, list, cols, mk) {
  return h('div', {},
    h('div', { class: 'scroll' }, h('table', { class: 'grid' },
      h('thead', {}, h('tr', {}, cols.map(c => h('th', {}, lab(d, c[0], c[1]))), h('th', {}))),
      h('tbody', {}, list.map((r, i) => h('tr', {}, cols.map(c => h('td', {}, c[2](r))),
        h('td', {}, h('button', { type: 'button', class: 'x', 'aria-label': 'Remove row', onclick: () => { list.splice(i, 1); redraw(); } }, '×'))))))),
    h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { list.push(mk()); redraw(); } }, 'Add row'));
}
function header(d) {
  const H = d.header, t = (k, l) => h('div', { class: 'fld' }, lab(d, 'hl_' + k, l), txt(H, k, { d, key: 'h.' + k }));
  return h('section', { class: 'sheet' }, t('title', 'Title of Training Program'), t('dateVenue', 'Date and Venue'), t('provider', 'Learning Service Provider/Division'), t('areas', 'Learning Areas'),
    h('div', { class: 'fld' }, lab(d, 'hl_part', 'No. & Description of Participants'),
      h('div', { class: 'three' }, [['teaching', 'Teaching'], ['nonTeaching', 'Non-Teaching'], ['related', 'Teaching Related']].map(([k, l]) => h('div', {}, h('small', {}, lab(d, 'hl_' + k, l)), txt(H, k, { d, key: 'h.' + k }))))));
}
function actions(n) {
  const d = n === 4 ? S.d4 : S.d5, pull = n === 4 ? pull4 : pull5;
  return h('div', { class: 'actions' },
    h('button', { class: 'btn ghost', type: 'button', onclick: async () => { try { S.agg = await api('aggregates'); pull(); redraw(); toast('Pulled latest Form 1 results. Your overrides were kept.'); } catch (e) { toast(e.message, true); } } }, 'Pull from Form 1'),
    h('button', { class: 'btn ghost', type: 'button', onclick: () => { d.ov = {}; d.auto = {}; S.force = true; try { pull(); } finally { S.force = false; } redraw(); toast('Restored the automated values.'); } }, 'Reset overrides'),
    h('button', { class: 'btn ghost', type: 'button', 'aria-pressed': S.edit, onclick: () => { S.edit = !S.edit; redraw(); } }, S.edit ? 'Done editing labels' : 'Edit labels'),
    h('button', { class: 'btn ghost', type: 'button', onclick: () => doPrint(printSpec(n)) }, 'Print / PDF'),
    h('button', { class: 'btn', type: 'button', onclick: async () => { try { await api('saveDoc', { form: n, doc: d }); toast(`Form ${n} saved to Google Sheets.`); } catch (e) { toast(e.message, true); } } }, 'Save'));
}
const sign = (d, obj, f, key, role) => h('div', { class: 'sign' }, txt(obj, f), h('small', {}, role));
const docTitle = (code, t, sub) => h('div', { class: 'doctitle' }, h('p', { class: 'code' }, code), h('h1', {}, t), sub && h('p', {}, sub));
const notice = (instr) => h('p', { class: 'notice' }, h('strong', {}, 'Instructions: '), instr, ' ', h('strong', {}, 'Data Privacy Statement: '), 'All the data to be generated will be treated with utmost confidentiality and shall be governed by Republic Act 10173, otherwise known as the Data Privacy Act of 2012.');
const INSTR = 'This monitoring tool will be accomplished by the onsite monitor/s. This will form part of the QAME reports to be submitted to the program owner/PMT a week after the conduct of the training program.';

/* ----- auto-fill from Form 1 (never overwrites a cell the admin edited) ----- */
function put(d, obj, f, key, v) { if (v != null && v !== '' && !d.ov[key]) obj[f] = v; }
// Automated wording: written only into an empty field, or one that still holds the text we generated last time.
// Anything the admin typed or changed is kept (we remember a short fingerprint of what we wrote, not the text).
const fp = t => { let x = 5381; for (const ch of String(t)) x = ((x << 5) + x + ch.codePointAt(0)) | 0; return x + ':' + String(t).length; };
function putT(d, obj, f, key, v) {
  if (v == null || v === '') return;
  d.auto ||= {};
  if (S.force || !obj[f] || fp(obj[f]) === d.auto[key]) { obj[f] = v; d.auto[key] = fp(v); }
}
const AUTO = () => window.QAME_AUTO;
function pullHeader(d) {
  const c = S.cfg, b = S.agg.byType || {};
  put(d, d.header, 'title', 'h.title', c.title); put(d, d.header, 'dateVenue', 'h.dateVenue', c.dateVenue);
  put(d, d.header, 'provider', 'h.provider', c.provider); put(d, d.header, 'areas', 'h.areas', c.areas);
  put(d, d.header, 'teaching', 'h.teaching', b['Teaching']); put(d, d.header, 'nonTeaching', 'h.nonTeaching', b['Non-Teaching']); put(d, d.header, 'related', 'h.related', b['Teaching Related']);
}
function pull4() {
  const d = S.d4, A = S.agg; pullHeader(d);
  for (let day = 1; day <= S.cfg.days; day++) {
    const a = (A.days || {})[day] || {};
    let r = d.sessionRows.find(x => +x.day === day);
    if (!r) d.sessionRows.push(r = { id: uid(), day, sess: '', fac: '', comments: '', analysis: '' });
    put(d, r, 'sess', r.id + 's', a.session); put(d, r, 'fac', r.id + 'f', a.facilitator);
    if (!r.comments && a.comments && a.comments.length) r.comments = a.comments.join(' | ').slice(0, 1500);
    let o = d.opsRows.find(x => +x.day === day);
    if (!o) d.opsRows.push(o = { id: uid(), day, rating: '', comments: '', analysis: '' });
    put(d, o, 'rating', o.id + 'r', a.ops);
  }
  d.sessionRows.sort((a, b) => a.day - b.day); d.opsRows.sort((a, b) => a.day - b.day);
  const r0 = d.post.rows[0], O = A.overall || {};
  put(d, r0, 'pm', r0.id + 'pm', O.s1); put(d, r0, 'venue', r0.id + 'v', O.s2); put(d, r0, 'food', r0.id + 'fd', O.s3); put(d, r0, 'pmt', r0.id + 'pt', O.s4);
  put(d, d.post, 'overall', 'post.overall', mean([r0.pm, r0.acc, r0.venue, r0.food, r0.pmt]));
  autoFill4(d, A);
}
function autoFill4(d, A) {
  if (!AUTO() || !A.days || !Object.keys(A.days).length) return;
  const g = AUTO().build4({ agg: A, schema: SCHEMA, d4: d });
  d.sessionRows.forEach(r => putT(d, r, 'analysis', r.id + '.an', g.sessionRows[r.day]));
  d.opsRows.forEach(o => putT(d, o, 'analysis', o.id + '.an', g.opsRows[o.day]));
  putT(d, d, 'sessionFindings', 'sessionFindings', g.sessionFindings); putT(d, d, 'opsFindings', 'opsFindings', g.opsFindings); putT(d, d, 'incFindings', 'incFindings', g.incFindings);
  // Critical incidents: one row per incident, keyed by day/area/speaker so a re-pull updates it instead of duplicating it. Rows added by hand are kept.
  const F = ['incident', 'provider', 'action', 'status'], byId = {}; d.incidents.forEach(r => { byId[r.id] = r; });
  const next = g.incidents.map(i => { const r = byId[i.id] || { id: i.id, auto: true, incident: '', provider: '', action: '', status: '' }; delete byId[i.id]; F.forEach(f => putT(d, r, f, r.id + '.' + f, i[f])); return r; });
  const kept = Object.keys(byId).map(k => byId[k]).filter(r => F.some(f => String(r[f] || '').trim()) && (!r.auto || F.some(f => r[f] && fp(r[f]) !== (d.auto || {})[r.id + '.' + f])));
  d.incidents = kept.concat(next); if (!d.incidents.length) d.incidents = [{ id: uid(), incident: '', provider: '', action: '', status: '' }];
  putT(d, d.post, 'comments', 'post.comments', g.postComments); putT(d, d.post, 'learning', 'post.learning', g.postLearning); putT(d, d.post, 'analysis', 'post.analysis', g.postAnalysis);
  putT(d, d, 'recFuture', 'recFuture', g.recFuture); putT(d, d, 'recPolicy', 'recPolicy', g.recPolicy);
}
function pull5() {
  const d = S.d5; pullHeader(d);
  put(d, d, 'daily', 'daily', (S.agg.overall || {}).mean);
  put(d, d, 'eop', 'eop', S.d4.post.overall);
  put(d, d, 'overall', 'overall', mean([d.daily, d.eop]));
  if (AUTO() && S.agg.days && Object.keys(S.agg.days).length) { const g = AUTO().build5({ agg: S.agg, schema: SCHEMA, d5: d }); putT(d, d, 'analysis', 'analysis', g.analysis); putT(d, d, 'recs', 'recs', g.recs); }
}

/* ----- FORM 4 ----- */
function f4() {
  const d = S.d4, P = d.post;
  const dayIn = r => { const i = h('input', { type: 'number', min: 1, class: 'day', value: r.day, 'aria-label': 'Day' }); i.addEventListener('input', () => r.day = +i.value); return i; };
  const ta = (r, f) => txt(r, f, { area: true });
  return h('article', { class: 'doc' }, docTitle('RV-QAME TOOL-04', 'Monitoring and Evaluation Analysis Form', '(Daily M&E and End-of-Program Evaluation)'), notice(INSTR), header(d),
    q(d, 'q1', 'What is the general evaluation of the session and facilitation?'),
    grid(d, d.sessionRows, [['c_day', 'Day', dayIn], ['c_sess', 'Overall Rating for the Session', r => num(d, r, 'sess', r.id + 's')], ['c_fac', 'Overall Rating for Facilitators', r => num(d, r, 'fac', r.id + 'f')],
      ['c_com', 'Summary of Comments and Suggestions', r => ta(r, 'comments')], ['c_ana', 'Analysis', r => ta(r, 'analysis')]], () => ({ id: uid(), day: d.sessionRows.length + 1, sess: '', fac: '', comments: '', analysis: '' })),
    area(d, d, 'sessionFindings', 'l_f1', 'Major Observations/Findings:'),
    q(d, 'q2', 'What is the general rating of the training program’s daily operations?'),
    grid(d, d.opsRows, [['o_day', 'Day', dayIn], ['o_rate', 'Overall Rating', r => num(d, r, 'rating', r.id + 'r')], ['o_com', 'Summary of Significant Comments and Suggestions', r => ta(r, 'comments')], ['o_ana', 'Analysis', r => ta(r, 'analysis')]],
      () => ({ id: uid(), day: d.opsRows.length + 1, rating: '', comments: '', analysis: '' })),
    area(d, d, 'opsFindings', 'l_f2', 'Major Observations/Findings:'),
    q(d, 'q3', 'Are there critical incidents that should be addressed by the Training Program Provider/Management?'),
    grid(d, d.incidents, [['i_inc', 'Critical Incident/s Based on STAR (5Ws & H)', r => ta(r, 'incident')], ['i_prov', 'Training Provider', r => ta(r, 'provider')], ['i_act', 'Action Taken by the Program Management', r => ta(r, 'action')], ['i_st', 'Status', r => ta(r, 'status')]],
      () => ({ id: uid(), incident: '', provider: '', action: '', status: '' })),
    area(d, d, 'incFindings', 'l_f3', 'Major Observations/Findings:'),
    q(d, 'q4', 'What is the general post-program evaluation rating of the entire program?'),
    grid(d, P.rows, [['p_row', 'Source', r => txt(r, 'label')], ['p_pm', 'Program Management, Objectives and Content', r => num(d, r, 'pm', r.id + 'pm')], ['p_acc', 'Accommodation', r => num(d, r, 'acc', r.id + 'a')],
      ['p_ven', 'Training Venue', r => num(d, r, 'venue', r.id + 'v')], ['p_food', 'Food/Meals', r => num(d, r, 'food', r.id + 'fd')], ['p_pmt', 'Program Management Team/Administrative Arrangements', r => num(d, r, 'pmt', r.id + 'pt')]],
      () => ({ id: uid(), label: '', pm: '', acc: '', venue: '', food: '', pmt: '' })),
    h('div', { class: 'fld' }, lab(d, 'l_ov', 'Overall Rating'), num(d, P, 'overall', 'post.overall')),
    area(d, P, 'comments', 'l_pc', 'Summary of Comments and Suggestions Based on Participants Feedback'), area(d, P, 'learning', 'l_sl', 'Significant Learning'), area(d, P, 'analysis', 'l_an', 'Analysis'),
    q(d, 'q5', 'Recommendations for future training program improvements:'), txt(d, 'recFuture', { area: true }),
    q(d, 'q6', 'Recommendations for Policy Action:'), txt(d, 'recPolicy', { area: true }),
    h('div', { class: 'signs' }, h('div', {}, h('p', {}, lab(d, 'l_sb', 'Submitted by:')), sign(d, d, 'submittedBy', '', 'QAME Monitor')),
      h('div', {}, h('p', {}, lab(d, 'l_nb', 'Noted:')), sign(d, d, 'notedBy', '', ''), txt(d, 'notedRole'))),
    actions(4));
}

/* ----- FORM 5 ----- */
function f5() {
  const d = S.d5;
  return h('article', { class: 'doc' }, docTitle('RV-QAME TOOL-05', 'Overall Monitoring & Evaluation Results Form'), notice(INSTR), header(d),
    h('div', { class: 'scroll' }, h('table', { class: 'grid results' }, h('thead', {}, h('tr', {}, h('th', {}, lab(d, 'r1', 'Result of Daily Online Evaluation')), h('th', {}, lab(d, 'r2', 'Result of End-of-Program Evaluation')), h('th', {}, lab(d, 'r3', 'Overall Result')))),
      h('tbody', {}, h('tr', {}, h('td', {}, num(d, d, 'daily', 'daily')), h('td', {}, num(d, d, 'eop', 'eop')), h('td', {}, num(d, d, 'overall', 'overall')))))),
    area(d, d, 'analysis', 'l_a', 'Analysis:'), area(d, d, 'recs', 'l_r', 'Recommendations:'),
    h('div', { class: 'signs' }, h('div', {}, h('p', {}, lab(d, 'l_pb', 'Prepared by:')), sign(d, d, 'preparedBy', '', 'Name of QAME Monitor')), h('div', {}, h('p', {}, lab(d, 'l_n', 'Noted:')), sign(d, d, 'notedBy', '', 'Chief ES'))),
    actions(5));
}

/* ----- program settings and integrity ----- */
function settings() {
  const c = S.cfg, out = h('pre', { class: 'out' }), A = S.agg;
  const t = (k, l, type = 'text') => h('label', { class: 'fld' }, h('span', {}, l), h('input', { type, value: c[k] ?? '', oninput: e => c[k] = type === 'number' ? +e.target.value : e.target.value }));
  // Facilitators/resource speakers per training day. Only the admin can edit these; participants just see them.
  c.speakers ||= {};
  const spk = h('div');
  const drawSpk = () => {
    const days = Math.max(1, Math.min(14, +c.days || 1));
    spk.replaceChildren(...Array.from({ length: days }, (_, i) => {
      const day = i + 1, arr = c.speakers[day] ||= [];
      while (arr.length < 2) arr.push('');
      return h('fieldset', { class: 'fld' }, h('legend', {}, `Day ${day}: facilitators/resource speakers (2 or more)`),
        arr.map((name, j) => h('div', { class: 'spkrow' },
          h('input', { value: name, maxlength: 120, placeholder: `Speaker ${j + 1} full name`, 'aria-label': `Day ${day} speaker ${j + 1} name`, oninput: e => { arr[j] = e.target.value; } }),
          h('button', { type: 'button', class: 'x', 'aria-label': `Remove day ${day} speaker ${j + 1}`, onclick: () => { arr.splice(j, 1); drawSpk(); } }, '×'))),
        h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { arr.push(''); drawSpk(); } }, 'Add speaker'));
    }));
  };
  drawSpk();
  const daysFld = t('days', 'Number of training days', 'number');
  daysFld.querySelector('input').addEventListener('input', drawSpk);
  const save = async () => {
    const days = Math.max(1, Math.min(14, +c.days || 1)), clean = {};
    for (let d = 1; d <= days; d++) clean[d] = (c.speakers[d] || []).map(x => String(x).trim()).filter(Boolean).slice(0, 12);
    S.cfg = await api('saveSettings', { settings: { ...c, speakers: clean } });
    if (S.cfg.speakers === undefined) toast('Saved, but the server did not keep the speaker names. The Apps Script backend needs the speakers update.', true);
    else toast('Settings saved.');
  };
  return h('section', { class: 'card' }, h('h2', {}, 'Program settings'),
    h('p', { class: 'muted' }, `Form 1 responses for this program: ${A.n || 0}. Changing the Program ID starts a separate set of responses.`),
    t('id', 'Program ID (letters, numbers, dashes)'), t('title', 'Title of Training Program'), t('dateVenue', 'Date and Venue'), t('provider', 'Learning Service Provider/Division'), t('areas', 'Learning Areas'), daysFld,
    h('h3', {}, 'Facilitators/Resource Speakers'),
    h('p', { class: 'muted' }, 'Only the admin can add or change these names. Each speaker gets their own Session and Facilitator ratings on the participant form. Blank names are ignored.'),
    spk,
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!c.open, onchange: e => c.open = e.target.checked }), h('span', {}, 'Accept Form 1 submissions')),
    h('h3', {}, 'Print a blank Form 1'),
    h('div', { class: 'row' }, Array.from({ length: Math.max(1, Math.min(14, +c.days || 1)) }, (_, i) => h('button', { class: 'btn ghost sm', type: 'button', onclick: () => blankForm1(i + 1) }, `Day ${i + 1}`))),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: async () => { try { await save(); } catch (e) { toast(e.message, true); } } }, 'Save settings'),
      h('button', { class: 'btn ghost', type: 'button', onclick: async () => { try { const v = await api('verify'); out.textContent = v.intact ? `Intact: ${v.rows} responses verified, no tampering detected.` : `ALERT: ${v.flagged.length} record(s) fail verification: ${v.flagged.join(', ')}${v.tailMismatch ? ' (latest records missing or altered)' : ''}`; } catch (e) { toast(e.message, true); } } }, 'Verify Form 1 integrity')), out);
}

/* ---------- start (must stay last: everything above is now initialised) ---------- */
addEventListener('hashchange', route);
route();
})();
