/* Print layouts that reproduce the DepEd RV-QAME Word forms (TOOL-01, TOOL-04, TOOL-05) on A4.
   Pages are built by script (not left to the browser) so every page gets the header table, page 1 gets the
   logo footer, and "Page X of N" is real. Nothing here uses innerHTML: all data is inserted as text. */
(() => {
'use strict';
const QP = window.QAME_PRINT = { provider: null };
const AU = () => window.QAME_AUTO || { describe: () => '' };

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;                  // CSSOM, not an inline attribute: the page's Content-Security-Policy forbids inline styles
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  kids.flat(9).forEach(c => { if (c == null || c === false) return; e.append(c instanceof Node ? c : document.createTextNode(String(c))); });
  return e;
}
['assets/header-banner.png', 'assets/footer.png'].forEach(s => { const i = new Image(); i.src = s; });   // preload so the first print has them

const PX = 96 / 25.4;                                   // CSS px per mm
const PAGE_H = 296.5, TOP = 12.45, GAP = 6, BOTTOM = 27.9;
const FORMS = {
  1: { code: ['RV-QAME', 'TOOL-01'], title: ['Daily Online Monitoring and Evaluation Form'], banner: 32 },
  4: { code: ['RV-QAME', 'TOOL-04'], title: ['Monitoring and Evaluation Analysis Form', '(Daily M&E and End-of-Program Evaluation)'], banner: 34.5 },
  5: { code: ['RV-QAME', 'TOOL-05'], title: ['Overall Monitoring & Evaluation Results Form'], banner: 38.2 }
};
const INSTR_MONITOR = 'This monitoring tool will be accomplished by the onsite monitor/s. This will form part of the QAME reports to be submitted to the program owner/PMT a week after the conduct of the training program.';
const INSTR_PARTICIPANT = 'This monitoring tool will be accomplished by the participants in a training program and will be submitted online to the concerned office/program management team.';
const PRIVACY = 'All the data to be generated will be treated with utmost confidentiality and shall be governed by Republic Act 10173, otherwise known as the Data Privacy Act of 2012.';

/* ---------- page header / footer ---------- */
function header(f) {
  const F = FORMS[f], num = h('b', {}, '1'), tot = h('b', {}, '1');
  const el = h('table', { class: 'ph' },
    h('colgroup', {}, h('col', { style: 'width:21.7%' }), h('col', { style: 'width:63.7%' }), h('col', { style: 'width:14.6%' })),
    h('tbody', {},
      h('tr', { class: 'banner', style: `height:${F.banner}mm` }, h('td', { colspan: 2 }, h('img', { src: 'assets/header-banner.png', alt: '', style: `height:${F.banner - 1.5}mm` })),
        h('td', { class: 'code' }, h('b', {}, F.code[0]), h('br'), h('b', {}, F.code[1]))),
      h('tr', { class: 'ttl' }, h('td', { class: 'c' }, h('b', {}, 'TITLE')), h('td', { class: 'c' }, F.title.map((t, i) => [i ? h('br') : null, h('b', {}, t)])), h('td', { class: 'c' }, 'Page ', num, ' of ', tot))));
  return { el, num, tot };
}

/* ---------- pagination ---------- */
// block = Element | Element[]  (kept together)   or   { lead:[Element], head:[<tr>], rows:[<tr>], widths:[css], cls }  (table that may split across pages)
function layout(f, blocks) {
  const root = h('div', { id: 'printRoot' }), pages = [];
  document.body.append(root);
  const newPage = () => {
    const hd = header(f), bi = h('div', { class: 'pbi' }), pg = h('section', { class: 'pg' }, hd.el, bi);
    root.append(pg); const used = TOP * PX + hd.el.offsetHeight + GAP * PX + BOTTOM * PX;
    bi.style.height = Math.max(100, PAGE_H * PX - used) + 'px'; bi.style.marginTop = GAP + 'mm';
    const P = { pg, bi, hd }; pages.push(P); return P;
  };
  const fits = P => P.bi.scrollHeight <= P.bi.clientHeight + 1;
  let P = newPage();
  const tableOf = b => h('table', { class: 'dt ' + (b.cls || '') }, h('colgroup', {}, (b.widths || []).map(w => h('col', { style: 'width:' + w }))), h('thead', {}, (b.head || []).map(e => e.cloneNode(true))), h('tbody'));
  blocks.forEach(b => {
    if (!b) return;
    if (b instanceof Node || Array.isArray(b)) {                                 // atomic group
      const els = [].concat(b); els.forEach(e => P.bi.append(e));
      if (!fits(P) && P.bi.children.length > els.length) { els.forEach(e => e.remove()); P = newPage(); els.forEach(e => P.bi.append(e)); }
      return;
    }
    let t = null, tb = null;
    const start = withLead => { t = tableOf(b); tb = t.tBodies[0]; if (withLead) (b.lead || []).forEach(e => P.bi.append(e)); P.bi.append(t); };
    const undoStart = () => { (b.lead || []).forEach(e => e.remove()); t.remove(); };
    start(true);
    b.rows.forEach(r => {
      tb.append(r);
      if (fits(P)) return;
      if (P.bi.children.length === 1 + (b.lead || []).length && tb.rows.length === 1) return;   // one oversized row on an empty page: let it run
      tb.removeChild(r);
      const none = !tb.rows.length;                                              // nothing of this table fit: move the heading and table together
      if (none) undoStart();
      P = newPage(); start(none); tb.append(r);
    });
  });
  pages.forEach((p, i) => {
    p.hd.num.textContent = String(i + 1); p.hd.tot.textContent = String(pages.length);
    if (i === 0) p.pg.append(h('img', { class: 'pf', src: 'assets/footer.png', alt: '' }));
  });
  return root;
}

/* ---------- small builders ---------- */
const td = (c, attrs) => h('td', attrs, c);
const th = (c, attrs) => h('th', attrs, c);
const tr = (...cells) => h('tr', {}, cells);
const para = (...k) => h('p', {}, k);
const bpara = (b, t, c) => h('p', { class: c || '' }, h('b', {}, b), ' ', t);
const rate = v => (v === '' || v == null || isNaN(v)) ? '' : [Number(v).toFixed(2), h('br'), h('small', {}, AU().describe(Number(v)))];
const lines = (t, min) => h('div', { class: 'ruled', style: `min-height:${(min || 4) * 1.45}em` }, t || '');
const note = () => h('p', { class: 'tag' }, 'QAD/smn/mpp');
const q = (n, t) => h('p', { class: 'q' }, h('span', {}, n + '.'), h('span', {}, t));
const box = (label, text, tall) => h('table', { class: 'dt box' + (tall ? ' tall' : '') }, h('tbody', {}, tr(td([label ? h('div', {}, label) : null, text ? h('div', { class: 'tx' }, text) : null]))));

function infoTable(H, L) {
  const row = (lab, val) => tr(td(lab), td(val, { colspan: 3 }));
  return h('table', { class: 'dt info' }, h('colgroup', {}, h('col', { style: 'width:28%' }), h('col', { style: 'width:22%' }), h('col', { style: 'width:23%' }), h('col', { style: 'width:27%' })),
    h('tbody', {}, row(L('hl_title', 'Title of Training Program'), H.title), row(L('hl_dateVenue', 'Date and Venue'), H.dateVenue), row(L('hl_provider', 'Learning Service Provider/Division'), H.provider), row(L('hl_areas', 'Learning Areas'), H.areas),
      h('tr', {}, td(L('hl_part', 'No. & Description of Participants'), { rowspan: 2 }), td(L('hl_teaching', 'Teaching'), { class: 'c' }), td(L('hl_nonTeaching', 'Non-Teaching'), { class: 'c' }), td(L('hl_related', 'Teaching Related'), { class: 'c' })),
      tr(td(H.teaching, { class: 'c' }), td(H.nonTeaching, { class: 'c' }), td(H.related, { class: 'c' }))));
}
function signBlock(l1, n1, r1, l2, n2, r2) {
  const cell = (l, n, r) => h('div', {}, h('p', { class: 'sl' }, l), h('p', { class: 'sn' }, n || ''), h('p', { class: 'sr' }, r));
  return h('div', { class: 'sign' }, cell(l1, n1, r1), cell(l2, n2, r2));
}

/* ---------- FORM 4 ---------- */
function form4(d) {
  const L = (k, def) => (d.labels && d.labels[k]) ?? def, P = d.post || {}, B = [];
  B.push([bpara('Instructions:', INSTR_MONITOR, 'j'), bpara('Data Privacy Statement:', PRIVACY, 'j')]);
  B.push(infoTable(d.header || {}, L));
  const hd = (...cs) => [tr(cs.map(c => th(c, { class: 'c' })))];
  B.push({ lead: [q(1, L('q1', 'What is the general evaluation of the session and facilitation?'))], widths: ['8%', '14%', '14%', '26%', '38%'],
    head: hd(L('c_day', 'Day'), L('c_sess', 'Overall Rating for the Session'), L('c_fac', 'Overall Rating for Facilitators'), L('c_com', 'Summary of Comments and Suggestions'), L('c_ana', 'Analysis')),
    rows: (d.sessionRows || []).map(r => tr(td(r.day, { class: 'c' }), td(rate(r.sess)), td(rate(r.fac)), td(r.comments, { class: 'tx' }), td(r.analysis, { class: 'tx' }))) });
  B.push(box(L('l_f1', 'Major Observations/Findings:'), d.sessionFindings));
  B.push({ lead: [q(2, L('q2', 'What is the general rating of the training program’s daily operations?'))], widths: ['15%', '15%', '37%', '33%'],
    head: hd(L('o_day', 'Day'), L('o_rate', 'Overall Rating'), L('o_com', 'Summary of Significant Comments and Suggestions'), L('o_ana', 'Analysis')),
    rows: (d.opsRows || []).map(r => tr(td(r.day, { class: 'c' }), td(rate(r.rating)), td(r.comments, { class: 'tx' }), td(r.analysis, { class: 'tx' }))) });
  B.push(box(L('l_f2', 'Major Observations/Findings:'), d.opsFindings));
  B.push({ lead: [q(3, L('q3', 'Are there critical incidents that should be addressed by the Training Program Provider/Management?'))], widths: ['29%', '22%', '22%', '27%'],
    head: hd(L('i_inc', 'Critical Incident/s Based on STAR (5Ws & H)'), L('i_prov', 'Training Provider'), L('i_act', 'Action Taken by the Program Management'), L('i_st', 'Status')),
    rows: (d.incidents || []).map(r => tr(td(r.incident, { class: 'tx' }), td(r.provider, { class: 'tx' }), td(r.action, { class: 'tx' }), td(r.status, { class: 'tx' }))) });
  B.push(box(L('l_f3', 'Major Observations/Findings:'), d.incFindings));
  B.push({ lead: [q(4, L('q4', 'What is the general post-program evaluation rating of the entire program?'))], widths: ['20%', '20%', '20%', '20%', '20%'], cls: 'sm',
    head: hd(L('p_pm', 'Program Management, Objectives and Content'), L('p_acc', 'Accommodation'), L('p_ven', 'Training Venue'), L('p_food', 'Food/Meals'), L('p_pmt', 'Program Management Team/Administrative Arrangements')),
    rows: (P.rows || []).map(r => tr(td(rate(r.pm), { class: 'c' }), td(rate(r.acc), { class: 'c' }), td(rate(r.venue), { class: 'c' }), td(rate(r.food), { class: 'c' }), td(rate(r.pmt), { class: 'c' }))) });
  B.push({ widths: ['15%', '35%', '28%', '22%'], head: hd(L('l_ov', 'Overall Rating'), L('l_pc', 'Summary of Comments and Suggestions Based on Participants Feedback'), L('l_sl', 'Significant Learning'), L('l_an', 'Analysis')),
    rows: [tr(td(rate(P.overall), { class: 'c' }), td(P.comments, { class: 'tx' }), td(P.learning, { class: 'tx' }), td(P.analysis, { class: 'tx' }))] });
  B.push([q(5, L('q5', 'Recommendations for future training program improvements:')), box('', d.recFuture, true)]);
  B.push([q(6, L('q6', 'Recommendations for Policy Action:')), box('', d.recPolicy, true)]);
  B.push([signBlock(L('l_sb', 'Submitted by:'), d.submittedBy, 'QAME Monitor', L('l_nb', 'Noted:'), d.notedBy, d.notedRole || 'School Head/PSDS/Chief ES'), note()]);
  return B;
}

/* ---------- FORM 5 ---------- */
function form5(d) {
  const L = (k, def) => (d.labels && d.labels[k]) ?? def, B = [];
  B.push([bpara('Instructions:', INSTR_MONITOR, 'j'), bpara('Data Privacy Statement:', PRIVACY, 'j')]);
  B.push(infoTable(d.header || {}, L));
  B.push(h('table', { class: 'dt res' }, h('colgroup', {}, h('col', { style: 'width:26%' }), h('col', { style: 'width:30%' }), h('col', { style: 'width:44%' })),
    h('tbody', {}, tr(td(L('r1', 'Result of Daily Online Evaluation'), { class: 'c' }), td(L('r2', 'Result of End-of-Program Evaluation'), { class: 'c' }), td(L('r3', 'Overall Result'), { class: 'c' })),
      tr(td(rate(d.daily), { class: 'c' }), td(rate(d.eop), { class: 'c' }), td(rate(d.overall), { class: 'c' })))));
  B.push([para(L('l_a', 'Analysis:')), lines(d.analysis, 4)]);
  B.push([para(L('l_r', 'Recommendations:')), lines(d.recs, 5)]);
  B.push([signBlock(L('l_pb', 'Prepared by:'), d.preparedBy, 'Name of QAME Monitor', L('l_n', 'Noted:'), d.notedBy, 'Chief ES'), note()]);
  return B;
}

/* ---------- FORM 1 (participant form; filled in if the participant has answered) ---------- */
function form1(o) {
  const SCHEMA = o.schema, SC = [4, 3, 2, 1], P = o.profile || {}, R = o.ratings || {}, B = [];
  const mean = a => { a = a.filter(x => x != null && !isNaN(x)).map(Number); return a.length ? (a.reduce((s, x) => s + x, 0) / a.length).toFixed(2) : ''; };
  B.push([bpara('Instructions:', INSTR_PARTICIPANT, 'j'), bpara('Data Privacy Statement:', PRIVACY, 'j'), h('p', {}, h('b', {}, 'Demographic Profile'))]);
  const row = (l, v) => tr(td(l), td(v, { colspan: 3 }));
  B.push(h('table', { class: 'dt info' }, h('colgroup', {}, h('col', { style: 'width:28%' }), h('col', { style: 'width:22%' }), h('col', { style: 'width:23%' }), h('col', { style: 'width:27%' })),
    h('tbody', {}, row('Name', P.name), row('Email', P.email), row('Sex', P.sex), row('Position:', P.position), row('Office/Division:', P.office),
      tr(td('Description of Participant', { rowspan: 2 }), ...o.types.map(t => td(t, { class: 'c' }))), tr(...o.types.map(t => td(P.type === t ? '✓' : '', { class: 'c' }))))));
  B.push([bpara('Evaluation Direction:', 'Rate the program using the rating scale below. Check the column of your response for each indicator.', 'j')]);
  const scale = () => h('p', { class: 'scale' }, 'Scale:   (4) Strongly Agree    (3) Agree      (2) Disagree         (1) Strongly Disagree');
  const W = ['70%', '7.5%', '7.5%', '7.5%', '7.5%'];
  const blockRows = (s, prefix, title, withHead) => {
    const rows = [];
    if (title) rows.push(tr(td(h('b', {}, title), { colspan: 5 })));
    s.items.forEach((t, i) => { const v = R[prefix + s.id + '_' + (i + 1)]; rows.push(tr(td(['•    ', t], { class: 'bl' }), SC.map(n => td(v == n ? '✓' : '', { class: 'c' })))); });
    const avg = mean(s.items.map((_, i) => R[prefix + s.id + '_' + (i + 1)]));
    rows.push(tr(td(avg ? 'Average: ' + avg : 'Average', { class: 'c', colspan: 1 }), td('', {}), td('', {}), td('', {}), td('', {})));
    return rows;
  };
  const ind = h('tr', {}, th('INDICATORS', { class: 'c' }), SC.map(n => th(n, { class: 'c' })));
  const shared = SCHEMA.filter(s => !s.per);
  B.push({ widths: W, cls: 'ind', head: [tr(td(['Scale:   (4) Strongly Agree    (3) Agree      (2) Disagree         (1) Strongly Disagree'], { colspan: 5 })), ind],
    rows: shared.flatMap(s => blockRows(s, '', s.title)) });
  const per = SCHEMA.filter(s => s.per);
  B.push([h('p', { class: 'sp' }, h('b', {}, per[0].group)), scale()]);
  o.speakers.forEach((name, k) => {
    if (name) B.push(h('p', { class: 'sp2' }, h('b', {}, `Speaker ${k + 1}: ${name}`)));
    per.forEach(s => B.push({ widths: W, cls: 'ind', head: [tr(th(s.title, { class: 'l' }), SC.map(n => th(n, { class: 'c' })))], rows: blockRows(s, 'sp' + (k + 1) + '_', null) }));
  });
  B.push([para('Comments/Suggestions:'), lines(o.comments, 5), note()]);
  return B;
}

/* ---------- build / teardown ---------- */
function build(spec) {
  teardown();
  const blocks = spec.kind === 4 ? form4(spec.data) : spec.kind === 5 ? form5(spec.data) : form1(spec.data);
  const root = layout(spec.kind, blocks); document.body.classList.add('qprint'); return root;
}
function teardown() { const r = document.getElementById('printRoot'); if (r) r.remove(); document.body.classList.remove('qprint'); }
QP.build = build; QP.teardown = teardown;
addEventListener('beforeprint', () => { const s = QP.provider && QP.provider(); if (s) build(s); });
addEventListener('afterprint', teardown);
})();
