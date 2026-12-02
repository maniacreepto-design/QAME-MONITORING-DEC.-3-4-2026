/* Automated wording for Form 4 and Form 5.
   Everything here is rule-based and runs in the browser from the Form 1 results (no outside service, no AI call):
   the same data always gives the same text, and every number can be traced to the Form 1 averages.
   The admin can still edit any generated field; edited fields are never overwritten (see `put` in app.js). */
(function (root) {
'use strict';
const f2 = v => Number(v).toFixed(2);
const has = v => v !== '' && v != null && !isNaN(v);
const describe = v => !has(v) ? '' : v >= 3.5 ? 'Strongly Agree' : v >= 2.5 ? 'Agree' : v >= 1.5 ? 'Disagree' : 'Strongly Disagree';
const rating = v => `${f2(v)} (${describe(v)})`;
const mean = a => { a = a.filter(has).map(Number); return a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length * 100) / 100 : null; };
const list = a => a.length < 2 ? a.join('') : a.length === 2 ? a.join(' and ') : a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const clip = (t, n) => { t = String(t).replace(/\s+/g, ' ').trim(); if (t.length <= n) return t; let c = t.slice(0, n - 1); const i = c.lastIndexOf(' '); if (i > n * 0.6) c = c.slice(0, i); return c.replace(/[\s,;:.-]+$/, '') + '…'; };

const AREA = { s1: 'Program Management, Objectives and Content', s2: 'Training Venue', s3: 'Food/Meals', s4: 'Program Management Team/Administrative Arrangements', s5: 'Session', s6: 'Facilitator/Resource Speaker' };
const PROVIDER = { s1: 'Program Management Team/Program Owner', s2: 'Learning Service Provider (venue)', s3: 'Learning Service Provider (catering/meals)', s4: 'Program Management Team (Secretariat)', s5: 'Program Management Team/Resource Speaker', s6: 'Resource Speaker/Facilitator' };
const ACTION = {
  s1: 'Review the program design and schedule with the Program Management Team and adjust objectives, content or timing for the next run.',
  s2: 'Coordinate with the venue/Learning Service Provider to correct the facility concern (space, ventilation, sound, comfort rooms, internet) before the next session.',
  s3: 'Coordinate with the caterer/Learning Service Provider to correct the meal concern (quality, quantity, special dietary needs, menu compliance).',
  s4: 'Brief the secretariat/PMT on the concern and improve registration, materials and instructions.',
  s5: 'Review the session design (topic fit, time allotment, activities, materials) with the Program Management Team.',
  s6: 'Give feedback to the resource speaker/facilitator and agree on improvements before the next session.'
};
const POLICY = {
  s1: 'Require a written program design with clear objectives, schedule and time allotments, approved before implementation.',
  s2: 'Include minimum venue standards (space, ventilation, sound, comfort rooms and a reliable internet connection) in the requirements for Learning Service Providers.',
  s3: 'Include menu compliance and special dietary needs in the catering requirements and monitor them daily.',
  s4: 'Set standard operating procedures for registration, distribution of materials and participant instructions.',
  s5: 'Require a session guide (objectives, activities, materials, time) from each resource speaker before the training.',
  s6: 'Orient resource speakers on adult-learning methods and gender-sensitive, socially inclusive facilitation before the training.'
};
// Words in a participant comment that tie it to a topic (English and common Filipino terms).
const THEMES = [
  ['Venue and facilities', /venue|room|aircon|air-?con|cold|hot\b|init|lamig|noise|noisy|sound|ingay|comfort room|toilet|\bcr\b|space|seat|chair|ventilat|light|parking/i, 's2'],
  ['Internet connection', /internet|wi-?fi|signal|connection|online|bandwidth/i, 's2'],
  ['Food and meals', /food|meal|lunch|snack|dinner|breakfast|menu|rice|drink|coffee|water|pagkain|tanghalian|merienda/i, 's3'],
  ['Time and schedule', /time|schedule|late|delay|rush|short|long|extend|too fast|oras|break/i, 's1'],
  ['Materials and handouts', /material|handout|module|slide|copy|print|kit/i, 's5'],
  ['Registration and secretariat', /registration|secretariat|pmt|staff|instruction|queue|attendance|certificate|accommodation|hotel/i, 's4'],
  ['Resource speakers/facilitators', /speaker|facilitator|resource|discussant|presenter|trainer|lecture|talk/i, 's6'],
  ['Session content and activities', /topic|session|activity|activities|workshop|content|hands-?on|learn|practice|example/i, 's5']
];
const CONCERN = /not |no |hindi|poor|bad|weak|slow|late|delay|short|lack|problem|issue|difficult|hard|cold|hot|noisy|ingay|rush|too |kulang|mahina|limited|insufficient|unclear|confus|\bsana\b/i;
const SUGGEST = /suggest|recommend|should|please|sana|improve|more\b|longer|extend|provide|add\b|need|better|increase|reduce|avoid|consider/i;

/* ---------- helpers over the aggregates ---------- */
function ctxOf(c) {
  const days = Object.keys(c.agg.days || {}).map(Number).sort((a, b) => a - b), A = c.agg;
  const itemText = k => { const [s, i] = k.split('_'); const sec = c.schema.find(x => x.id === s); return sec ? sec.items[+i - 1].replace(/\.$/, '') : k; };
  return { days, A, O: A.overall || {}, itemText, spk: A.speakers || {}, nDays: days.length };
}
const secItems = (S, s, items) => Object.keys(items || {}).filter(k => k.indexOf(s + '_') === 0 && has(items[k]));
function extremes(items, keys) {
  const k = keys.filter(x => has(items[x])).sort((a, b) => items[b] - items[a]);
  return { hi: k[0], lo: k[k.length - 1] };
}
function themesOf(comments) {
  const t = {}; comments.forEach(c => THEMES.forEach(([name, re]) => { if (re.test(c)) t[name] = (t[name] || 0) + 1; }));
  return Object.keys(t).map(n => [n, t[n]]).sort((a, b) => b[1] - a[1]);
}
const allComments = X => X.days.reduce((a, d) => a.concat(((X.A.days[d] || {}).comments || [])), []);
function reasonsFor(comments, sec, speakerName) {
  const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = speakerName ? new RegExp(speakerName.split(/\s+/).filter(w => w.replace(/\W/g, '').length > 3).map(esc).join('|') || 'speaker', 'i') : THEMES.filter(t => t[2] === sec).map(t => t[1]);
  const hit = comments.filter(c => (Array.isArray(re) ? re.some(r => r.test(c)) : re.test(c)) && (CONCERN.test(c) || SUGGEST.test(c)));
  return hit.slice(0, 2).map(c => `“${clip(c, 140)}”`);
}

/* ---------- critical incidents (indicators rated below Agree) ---------- */
function incidents(c, X) {
  const out = [], LOW = 2.5;
  X.days.forEach(d => {
    const a = X.A.days[d], n = a.n, comments = a.comments || [];
    const groups = {};                                                // key -> {sec, speaker, items:[{k,v,low}]}
    ['s1', 's2', 's3', 's4'].forEach(s => secItems(X, s, a.items).forEach(k => { if (a.items[k] < LOW) (groups[s] = groups[s] || { sec: s, items: [] }).items.push({ k, v: a.items[k], low: (a.low || {})[k] || 0 }); }));
    const sp = X.spk[d] || [];
    if (sp.length) sp.forEach(p => ['s5', 's6'].forEach(s => secItems(X, s, p.items).forEach(k => { if (p.items[k] < LOW) { const g = (groups[s + '#' + p.no] = groups[s + '#' + p.no] || { sec: s, speaker: p.name, n: p.n, items: [] }); g.items.push({ k, v: p.items[k], low: (p.low || {})[k] || 0 }); } })));
    else ['s5', 's6'].forEach(s => secItems(X, s, a.items).forEach(k => { if (a.items[k] < LOW) (groups[s] = groups[s] || { sec: s, items: [] }).items.push({ k, v: a.items[k], low: (a.low || {})[k] || 0 }); }));
    Object.keys(groups).forEach(key => {
      const g = groups[key]; g.items.sort((x, y) => x.v - y.v); const w = g.items[0], nn = g.n || n;
      const where = g.sec === 's2' ? 'Training venue' : g.sec === 's3' ? 'Meal service' : g.sec === 's5' ? `Session${g.speaker ? ' of ' + g.speaker : ''}` : g.sec === 's6' ? `Delivery by ${g.speaker || 'the facilitator/resource speaker'}` : g.sec === 's4' ? 'Registration/secretariat area' : 'Program implementation';
      const why = reasonsFor(comments, g.sec, g.sec === 's6' ? g.speaker : null);
      out.push({
        id: `a:${d}:${g.sec}:${g.speaker || ''}`, day: d, sec: g.sec, speaker: g.speaker || '', worst: w.v,
        incident: [`What: ${g.items.length > 3 ? g.items.slice(0, 3).map(i => `“${X.itemText(i.k)}” was rated ${rating(i.v)}`).join('; ') + `; and ${plural(g.items.length - 3, 'other indicator')} in the same area also below Agree` : list(g.items.map(i => `“${X.itemText(i.k)}” was rated ${rating(i.v)}`))}.`, `When: Day ${d}.`, `Where: ${where}.`,
          `Who: ${w.low ? `${w.low} of ${plural(nn, 'participant')} (${Math.round(w.low / nn * 100)}%) rated the lowest-rated indicator below Agree` : `the average of ${plural(nn, 'participant')} fell below Agree`}.`,
          `Why: ${why.length ? 'Participants commented: ' + why.join(' ') : 'No participant comment explains this rating; the onsite monitor should validate the cause.'}`,
          'How: Reported through the Daily Online Monitoring and Evaluation Form (Form 1).'].join('\n'),
        provider: PROVIDER[g.sec] + (g.speaker ? ': ' + g.speaker : ''),
        action: 'To be confirmed by the Program Management. Recommended: ' + ACTION[g.sec],
        status: 'Open: for action by the Program Management'
      });
    });
  });
  return out;
}

/* ---------- Form 4 ---------- */
function ranked(X) {
  // overall item means -> weakest and strongest items; area means
  const it = X.O.items || {}, keys = Object.keys(it).filter(k => has(it[k])).sort((a, b) => it[a] - it[b]);
  const areas = ['s1', 's2', 's3', 's4', 's5', 's6'].filter(s => has(X.O[s])).sort((a, b) => X.O[a] - X.O[b]);
  return { it, keys, areas };
}
function sessionDay(c, X, d) {
  const a = X.A.days[d], sp = X.spk[d] || [], parts = [];
  parts.push(`On Day ${d}, ${plural(a.n, 'participant')} rated the session ${rating(a.session)} and the facilitators/resource speakers ${rating(a.facilitator)}.`);
  const named = sp.filter(p => p.name);
  if (named.length > 1) {
    parts.push('By speaker: ' + named.map(p => `${p.name} (session ${has(p.session) ? f2(p.session) : '—'}, facilitation ${has(p.facilitator) ? f2(p.facilitator) : '—'})`).join('; ') + '.');
    const best = named.slice().sort((x, y) => mean([y.session, y.facilitator]) - mean([x.session, x.facilitator]))[0], low = named.slice().sort((x, y) => mean([x.session, x.facilitator]) - mean([y.session, y.facilitator]))[0];
    if (best !== low && mean([best.session, best.facilitator]) !== mean([low.session, low.facilitator])) parts.push(`${best.name} obtained the highest combined rating and ${low.name} the lowest.`);
  }
  const { hi, lo } = extremes(a.items, ['s5', 's6'].reduce((k, s) => k.concat(secItems(X, s, a.items)), []));
  if (hi && lo && a.items[hi] !== a.items[lo]) parts.push(`The highest-rated indicator was “${clip(X.itemText(hi), 90)}” (${f2(a.items[hi])}) and the lowest was “${clip(X.itemText(lo), 90)}” (${f2(a.items[lo])}).`);
  const prev = X.A.days[d - 1];
  if (prev && has(prev.session) && has(a.session)) { const df = Math.round((a.session - prev.session) * 100) / 100; parts.push(df === 0 ? `The session rating is the same as Day ${d - 1}.` : `The session rating is ${df > 0 ? 'higher' : 'lower'} than Day ${d - 1} by ${f2(Math.abs(df))}.`); }
  return parts.join(' ');
}
function opsDay(c, X, d) {
  const a = X.A.days[d], secs = ['s1', 's2', 's3', 's4'].filter(s => has(a[s]));
  const parts = [`Daily operations on Day ${d} were rated ${rating(a.ops)}.`];
  if (secs.length) {
    const s = secs.slice().sort((x, y) => a[y] - a[x]), hi = s[0], lo = s[s.length - 1];
    parts.push(`${AREA[hi]} was rated highest (${f2(a[hi])})` + (a[hi] !== a[lo] ? ` and ${AREA[lo]} lowest (${f2(a[lo])}).` : '.'));
    const ks = secs.reduce((k, x) => k.concat(secItems(X, x, a.items)), []).sort((x, y) => a.items[x] - a.items[y]);
    if (ks.length && a.items[ks[0]] < 3) parts.push(`The weakest indicator was “${clip(X.itemText(ks[0]), 100)}” (${f2(a.items[ks[0]])}).`);
  }
  return parts.join(' ');
}
function findings(c, X, which) {
  const r = ranked(X), O = X.O, p = [];
  if (!X.days.length) return '';
  if (which === 'session') {
    p.push(`Across ${plural(X.nDays, 'day')} and ${plural(O.n, 'response')}, the session was rated ${rating(O.session)} and the facilitators/resource speakers ${rating(O.facilitator)}.`);
    const dd = X.days.filter(d => has(X.A.days[d].session)).sort((a, b) => X.A.days[b].session - X.A.days[a].session);
    if (dd.length > 1) p.push(`Day ${dd[0]} had the highest session rating (${f2(X.A.days[dd[0]].session)}) and Day ${dd[dd.length - 1]} the lowest (${f2(X.A.days[dd[dd.length - 1]].session)}).`);
    const sp = [].concat.apply([], X.days.map(d => (X.spk[d] || []).filter(s => s.name).map(s => ({ d, name: s.name, v: mean([s.session, s.facilitator]) })))).filter(s => has(s.v)).sort((a, b) => b.v - a.v);
    if (sp.length > 1) p.push(`Among resource speakers, ${sp[0].name} (Day ${sp[0].d}) had the highest combined rating (${f2(sp[0].v)}) and ${sp[sp.length - 1].name} (Day ${sp[sp.length - 1].d}) the lowest (${f2(sp[sp.length - 1].v)}).`);
    const lowS = r.keys.filter(k => /^s[56]_/.test(k) && r.it[k] < 3);
    p.push(lowS.length ? `Indicators below 3.00: ${list(lowS.slice(0, 3).map(k => `“${clip(X.itemText(k), 80)}” (${f2(r.it[k])})`))}.` : 'All session and facilitation indicators were rated 3.00 (Agree) or higher.');
  } else if (which === 'ops') {
    p.push(`Daily operations were rated ${rating(O.ops)} overall.`);
    const ar = r.areas.filter(s => /^s[1-4]$/.test(s));
    if (ar.length) p.push(`${AREA[ar[ar.length - 1]]} was the strongest area (${f2(O[ar[ar.length - 1]])}) and ${AREA[ar[0]]} the weakest (${f2(O[ar[0]])}).`);
    const lowO = r.keys.filter(k => /^s[1-4]_/.test(k) && r.it[k] < 3);
    p.push(lowO.length ? `Indicators below 3.00: ${list(lowO.slice(0, 3).map(k => `“${clip(X.itemText(k), 80)}” (${f2(r.it[k])})`))}.` : 'No operations indicator was rated below 3.00 (Agree).');
  }
  return p.join(' ');
}
function recs(c, X, inc) {
  const r = ranked(X), future = [], policy = [], seen = {}, covered = {};
  inc.slice().sort((a, b) => a.worst - b.worst).slice(0, 4).forEach(i => {
    const who = i.speaker ? ` (${i.speaker})` : '', key = i.sec + (i.speaker || '');
    if (covered[key]) return; covered[key] = 1; covered[i.sec] = covered[i.sec] || !i.speaker;
    future.push(`Day ${i.day}, ${AREA[i.sec]}${who}: lowest indicator rated ${f2(i.worst)}. ${ACTION[i.sec]}`);
  });
  r.keys.filter(k => r.it[k] < 3 && !covered[k.split('_')[0]]).slice(0, 3).forEach(k => future.push(`Improve “${clip(X.itemText(k), 110)}” (rated ${f2(r.it[k])}). ${ACTION[k.split('_')[0]]}`));
  themesOf(allComments(X)).slice(0, 2).forEach(([n, cnt]) => future.push(`Review the feedback on ${n.toLowerCase()} raised in ${plural(cnt, 'comment')}.`));
  inc.forEach(i => { if (!seen[i.sec]) { seen[i.sec] = 1; policy.push(POLICY[i.sec]); } });
  r.areas.filter(s => X.O[s] < 3 && !seen[s]).forEach(s => { seen[s] = 1; policy.push(POLICY[s]); });
  const num = a => a.map((t, i) => `${i + 1}. ${t}`).join('\n');
  return {
    future: future.length ? num(future) : 'Sustain the current practices. No indicator was rated below 3.00 (Agree) and no concern was raised in the comments.',
    policy: policy.length ? num(policy) : 'No policy action is recommended at this time. Continue to apply the existing guidelines for the conduct of training programs.',
    short: future.slice(0, 3)
  };
}
function commentSummary(X) {
  const cm = allComments(X);
  if (!cm.length) return 'No comments or suggestions were submitted by the participants.';
  const th = themesOf(cm), sug = cm.filter(x => SUGGEST.test(x)).slice(0, 3);
  const p = [`${plural(cm.length, 'comment')} ${cm.length === 1 ? 'was' : 'were'} received.`];
  if (th.length) p.push('Most mentioned: ' + th.slice(0, 4).map(([n, k]) => `${n} (${k})`).join(', ') + '.');
  if (sug.length) p.push('Sample suggestions: ' + sug.map(s => `“${clip(s, 150)}”`).join(' '));
  return p.join(' ');
}
function learning(c, X) {
  const it = X.O.items || {}, out = [];
  ['s5_9', 's5_1', 's5_3'].forEach(k => { if (has(it[k])) out.push(`“${X.itemText(k)}” (${f2(it[k])}, ${describe(it[k])})`); });
  const learned = allComments(X).filter(x => /learn|natutunan|natuto|insight|realiz/i.test(x)).slice(0, 2), p = [];
  if (out.length) p.push('Learning is indicated by the ratings of ' + list(out) + '.');
  if (learned.length) p.push('Participants noted: ' + learned.map(s => `“${clip(s, 160)}”`).join(' '));
  return p.join(' ');
}
function postAnalysis(c, X, P, inc) {
  const O = X.O, r = ranked(X), p = [];
  const ov = has(P && P.overall) ? P.overall : O.mean;
  if (!has(ov)) return '';
  p.push(`The program obtained an overall post-program rating of ${rating(ov)} from ${plural(O.n, 'response')} over ${plural(X.nDays, 'training day')}.`);
  if (r.areas.length > 1) p.push(`${AREA[r.areas[r.areas.length - 1]]} was rated highest (${f2(X.O[r.areas[r.areas.length - 1]])}) and ${AREA[r.areas[0]]} lowest (${f2(X.O[r.areas[0]])}).`);
  p.push(inc.length ? `${plural(inc.length, 'critical incident')} (an indicator rated below Agree, 2.50) ${inc.length === 1 ? 'is' : 'are'} listed in item 3.` : 'No indicator fell below Agree (2.50).');
  return p.join(' ');
}

/* ---------- public API ---------- */
// c = { agg, schema, d4 (current Form 4 doc, used for the post-program overall) }
function build4(c) {
  const X = ctxOf(c), inc = incidents(c, X), R = recs(c, X, inc), res = { sessionRows: {}, opsRows: {} };
  X.days.forEach(d => { res.sessionRows[d] = sessionDay(c, X, d); res.opsRows[d] = opsDay(c, X, d); });
  res.sessionFindings = findings(c, X, 'session'); res.opsFindings = findings(c, X, 'ops');
  res.incidents = inc.length ? inc : (X.days.length ? [{ id: 'a:none', incident: 'None. No indicator was rated below Agree (2.50) on any training day.', provider: 'Not applicable', action: 'Not applicable', status: 'Not applicable' }] : []);
  res.incFindings = !X.days.length ? '' : inc.length
    ? `${plural(inc.length, 'critical incident')} identified (an indicator rated below Agree, 2.50): ${list(inc.map(i => `Day ${i.day} ${AREA[i.sec].toLowerCase()}${i.speaker ? ' (' + i.speaker + ')' : ''}`))}. These should be addressed by the Training Program Provider/Management and re-checked in the next evaluation.`
    : 'No critical incident was identified. All indicators were rated Agree (2.50) or higher on every training day.';
  res.postComments = commentSummary(X); res.postLearning = learning(c, X); res.postAnalysis = postAnalysis(c, X, (c.d4 || {}).post, inc);
  res.recFuture = R.future; res.recPolicy = R.policy; res.incidentsRaw = inc;
  return res;
}
function build5(c) {
  const X = ctxOf(c), inc = incidents(c, X), R = recs(c, X, inc), r = ranked(X), d5 = c.d5 || {}, p = [];
  if (!X.days.length) return { analysis: '', recs: '' };
  const ov = has(d5.overall) ? d5.overall : null;
  if (has(ov)) p.push(`The program obtained an overall result of ${rating(ov)}.`);
  if (has(d5.daily)) p.push(`The daily online evaluation result was ${rating(d5.daily)}${has(d5.eop) ? ` and the end-of-program evaluation result was ${rating(d5.eop)}` : ''}.`);
  p.push(`The results are based on ${plural(X.O.n, 'response')} over ${plural(X.nDays, 'training day')}.`);
  if (r.areas.length > 1) p.push(`${AREA[r.areas[r.areas.length - 1]]} was the strongest area (${f2(X.O[r.areas[r.areas.length - 1]])}) and ${AREA[r.areas[0]]} the area needing most attention (${f2(X.O[r.areas[0]])}).`);
  p.push(inc.length ? `${plural(inc.length, 'critical incident')} (indicator rated below Agree) ${inc.length === 1 ? 'was' : 'were'} identified and should be addressed by the Training Program Provider/Management.` : 'No critical incident was identified.');
  const rs = R.short.length ? 'Address the following before the next implementation:\n' + R.short.map((t, i) => `${i + 1}. ${t}`).join('\n') + '\nSustain the strong points of the program.' : 'Sustain the current practices and strong points of the program. No improvement area was identified from the evaluation.';
  return { analysis: p.join(' '), recs: rs };
}

const API = { describe, build4, build5, themesOf };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.QAME_AUTO = API;
})(typeof window !== 'undefined' ? window : globalThis);
