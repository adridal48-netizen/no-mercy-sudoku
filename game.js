'use strict';
const $ = id => document.getElementById(id);
const STAGES = {
  hard:     { name: 'Hard',     lives: 3, hints: 3, text: 'Pairs, triples, locked candidates. 3 lives, 3 hints.' },
  extreme:  { name: 'Extreme',  lives: 3, hints: 1, text: 'X-wings, swordfish, colouring. 3 lives, 1 hint.' },
  hardcore: { name: 'Hardcore', lives: 0, hints: 0, text: 'The nastiest grids. No hints, and it won\'t tell you when you\'re wrong.' },
};
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('nms.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('nms.' + k, JSON.stringify(v)); } catch { /* private mode: just no saving */ } },
};
const row = i => (i / 9) | 0, col = i => i % 9, box = i => ((row(i) / 3) | 0) * 3 + ((col(i) / 3) | 0);
const sees = (a, b) => row(a) === row(b) || col(a) === col(b) || box(a) === box(b);
const clock = s => { const h = (s / 3600) | 0, m = ((s / 60) | 0) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };

// A seed always gives the same puzzle, so a link can carry it. Swapping digits,
// rows, columns and bands makes a new-looking grid of exactly the same difficulty.
function build(stage, seed) {
  let t = seed;
  const rnd = () => { t = (t + 0x6D2B79F5) | 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const lines = () => mix([0, 1, 2]).flatMap(b => mix([0, 1, 2]).map(x => b * 3 + x));
  const list = PUZZLES[stage], src = list[(rnd() * list.length) | 0];
  const digit = mix([1, 2, 3, 4, 5, 6, 7, 8, 9]), rows = lines(), cols = lines(), flip = rnd() < .5;
  const given = [], sol = [];
  for (let i = 0; i < 81; i++) {
    const r = rows[row(i)], c = cols[col(i)], ch = src[flip ? c * 9 + r : r * 9 + c], clue = ch <= '9';
    sol.push(digit[clue ? ch - 1 : ch.charCodeAt(0) - 97]); given.push(clue);
  }
  return { given, sol };
}

let G = null, sel = -1, noteMode = false, paused = false, last = 0;
let challenge = null;

/* ---------- start screen ---------- */
function readLink() {
  const m = /^#(hard|extreme|hardcore)-(\d{1,9})(?:-(\d{1,6}))?$/.exec(location.hash);
  challenge = m ? { stage: m[1], seed: +m[2], time: +m[3] || 0 } : null;
}
function home() {
  save(); G = null; $('game').hidden = true; $('home').hidden = false; $('modal').hidden = true;
  const best = store.get('best', {}), wins = store.get('wins', {}), s = store.get('save', null);
  $('stages').innerHTML = Object.entries(STAGES).map(([k, v]) =>
    `<button class="stage" data-stage="${k}"><b>${v.name}</b><p>${v.text}</p><small>${best[k] ? `Best ${clock(best[k])} · ${wins[k]} solved` : 'Unbeaten'}</small></button>`).join('');
  $('stages').querySelectorAll('button').forEach(b => b.onclick = () => begin(b.dataset.stage));
  $('resume').innerHTML = s ? `<button class="resume" data-stage="${s.stage}"><b>Continue ${STAGES[s.stage].name}</b><span>${clock(s.secs)}</span></button>` : '';
  if (s) $('resume').firstChild.onclick = () => play(s);
  $('challenge').hidden = !challenge;
  if (challenge) {
    $('challenge').dataset.stage = challenge.stage;
    $('challenge').innerHTML = `<p>You've been challenged: ${STAGES[challenge.stage].name}${challenge.time ? `, solved in ${clock(challenge.time)}. Beat that.` : '.'}</p><button class="btn main">Accept</button>`;
    $('challenge').lastChild.onclick = () => begin(challenge.stage, challenge.seed);
  }
}
function begin(stage, seed) {
  const go = () => {
    if (seed) { challenge = null; history.replaceState(null, '', location.pathname + location.search); }
    play({ stage, seed: seed || 1 + ((Math.random() * 999999998) | 0), vals: null, notes: null, lives: STAGES[stage].lives, hints: STAGES[stage].hints, secs: 0, undo: [] });
  };
  if (!store.get('save', null)) return go();
  modal('', 'Drop your current game?', 'You still have one running. Starting a new one throws it away.', [['Start new', go], ['Keep it', home]]);
}
function play(s) {
  const p = build(s.stage, s.seed);
  G = { ...s, ...p, vals: s.vals || p.sol.map((v, i) => p.given[i] ? v : 0), notes: s.notes || Array(81).fill(0), undo: s.undo || [] };
  sel = -1; noteMode = false; paused = false; last = Date.now();
  document.body.dataset.stage = G.stage; $('gname').textContent = STAGES[G.stage].name;
  $('home').hidden = true; $('game').hidden = false; $('modal').hidden = true;
  draw(); save();
}
function save() {
  if (!G || G.over) return;
  const { stage, seed, vals, notes, lives, hints, secs, undo } = G;
  store.set('save', { stage, seed, vals, notes, lives, hints, secs, undo: undo.slice(-60) });
}

/* ---------- board ---------- */
for (let i = 0; i < 81; i++) {
  const b = document.createElement('button');
  b.className = 'c' + (col(i) === 8 ? ' r9' : col(i) % 3 === 2 ? ' r3' : '') + (row(i) === 8 ? ' b9' : row(i) % 3 === 2 ? ' b3' : '');
  b.dataset.base = b.className; b.onclick = () => { sel = sel === i ? -1 : i; draw(); };
  $('board').append(b);
}
for (let d = 1; d < 10; d++) { const b = document.createElement('button'); b.onclick = () => put(d); $('pad').append(b); }
const cells = [...$('board').children], pads = [...$('pad').children];
const checks = () => STAGES[G.stage].lives > 0;
const wrong = i => checks() && G.vals[i] && G.vals[i] !== G.sol[i];
const fixed = i => G.given[i] || (checks() && G.vals[i] === G.sol[i]);

function draw(pop = -1) {
  const v = sel >= 0 ? G.vals[sel] : 0;
  cells.forEach((el, i) => {
    const x = G.vals[i];
    el.className = el.dataset.base + (G.given[i] ? ' given' : '') + (i === sel ? ' sel' : v && x === v ? ' same' : sel >= 0 && sees(i, sel) ? ' near' : '') + (wrong(i) ? ' wrong' : '') + (i === pop ? ' pop' : '');
    el.innerHTML = x ? `<span>${x}</span>` : G.notes[i] ? `<div class="n">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => G.notes[i] >> d & 1 ? `<span class="${d === v ? 'on' : ''}">${d}</span>` : '<span></span>').join('')}</div>` : '';
    el.setAttribute('aria-label', `Row ${row(i) + 1}, column ${col(i) + 1}, ${x || 'empty'}${wrong(i) ? ', wrong' : ''}`);
  });
  pads.forEach((b, k) => { const n = 9 - G.vals.filter(x => x === k + 1).length; b.className = n <= 0 ? 'done' : ''; b.innerHTML = `${k + 1}<small>${Math.max(0, n)}</small>`; b.setAttribute('aria-label', `${k + 1}, ${Math.max(0, n)} left`); });
  const st = STAGES[G.stage];
  $('lives').innerHTML = st.lives ? Array.from({ length: st.lives }, (_, k) => `<i class="${k < G.lives ? '' : 'gone'}"></i>`).join('') + `${G.lives} ${G.lives === 1 ? 'life' : 'lives'}` : 'No safety net';
  $('left').textContent = `${G.vals.filter(x => !x).length} to go`;
  $('time').textContent = clock(G.secs);
  $('undo').disabled = !G.undo.length; $('hint').disabled = !G.hints;
  $('hintn').textContent = st.hints ? `Hint (${G.hints})` : 'No hints';
  $('notes').setAttribute('aria-pressed', noteMode);
}
const remember = () => { G.undo.push([G.vals.slice(), G.notes.slice()]); if (G.undo.length > 200) G.undo.shift(); };
const active = () => G && !G.over && !paused && $('modal').hidden;

function put(d) {
  if (!active()) return;
  if (sel < 0) return toast('Pick a cell first');
  if (fixed(sel)) return;
  if (noteMode) { if (G.vals[sel]) return; remember(); G.notes[sel] ^= 1 << d; draw(); return save(); }
  remember();
  if (G.vals[sel] === d) { G.vals[sel] = 0; draw(); return save(); }
  setCell(sel, d);
}
function setCell(i, d) {
  G.vals[i] = d; G.notes[i] = 0;
  if (wrong(i)) {
    G.lives--; draw(i); save();
    if (!G.lives) return lose();
    return toast(G.lives === 1 ? 'Wrong. Last life.' : 'Wrong');
  }
  for (let j = 0; j < 81; j++) if (j !== i && sees(i, j)) G.notes[j] &= ~(1 << d);
  draw(i); save();
  if (G.vals.every(Boolean)) {
    if (G.vals.every((x, k) => x === G.sol[k])) return win();
    if (!checks()) return modal('', 'Not quite', 'The grid is full, but something in there is wrong. No, I won\'t say what.', [['Keep looking', resume]]);
  }
  // Only where mistakes are shown anyway: a finished line lights up
  if (checks()) [row, col, box].forEach(f => { const u = cells.filter((_, j) => f(j) === f(i)); if (u.every(el => { const k = cells.indexOf(el); return G.vals[k] === G.sol[k]; })) u.forEach(el => el.classList.add('wave')); });
}
$('undo').onclick = () => {
  if (!active() || !G.undo.length) return;
  [G.vals, G.notes] = G.undo.pop(); draw(); save();
};
$('erase').onclick = () => {
  if (!active() || sel < 0 || fixed(sel) || !(G.vals[sel] || G.notes[sel])) return;
  remember(); G.vals[sel] = 0; G.notes[sel] = 0; draw(); save();
};
$('notes').onclick = () => { if (active()) { noteMode = !noteMode; draw(); } };
$('hint').onclick = () => {
  if (!active() || !G.hints) return;
  if (sel < 0 || fixed(sel)) return toast('Pick the cell you want');
  G.hints--; remember(); setCell(sel, G.sol[sel]);
};
$('back').onclick = home;
$('pause').onclick = pause;
function pause() {
  if (!active()) return;
  tick(); paused = true; save();
  modal(clock(G.secs), 'Paused', 'The grid is hidden. No thinking for free.', [['Continue', resume], ['Restart this grid', again], ['Back to stages', home]]);
}
function resume() { $('modal').hidden = true; paused = false; last = Date.now(); }
function again() { play({ stage: G.stage, seed: G.seed, lives: STAGES[G.stage].lives, hints: STAGES[G.stage].hints, secs: 0 }); }

/* ---------- end ---------- */
function finish() { G.over = true; store.set('save', null); }
function win() {
  tick(); finish();
  const best = store.get('best', {}), wins = store.get('wins', {}), s = G.stage, record = !best[s] || G.secs < best[s];
  if (record) best[s] = G.secs;
  wins[s] = (wins[s] || 0) + 1; store.set('best', best); store.set('wins', wins);
  cells.forEach((el, i) => setTimeout(() => el.classList.add('wave'), (row(i) + col(i)) * 45));
  confetti();
  const text = { hard: 'Warm-up done. Extreme is waiting.', extreme: 'Impressive. Now try it without a safety net.', hardcore: 'No hints, no help. Respect.' }[s];
  setTimeout(() => modal(clock(G.secs), record ? 'New best time' : 'Solved', text, [['Challenge a friend', share], ['Next grid', () => begin(s)], ['Back to stages', home]]), 900);
}
function lose() {
  finish();
  setTimeout(() => modal('', 'Out of lives', 'No mercy. That was the deal.', [['Try this grid again', again], ['New grid', () => begin(G.stage)], ['Back to stages', home]]), 500);
}
async function share() {
  const url = `${location.origin}${location.pathname}#${G.stage}-${G.seed}-${G.secs}`, text = `I solved this ${STAGES[G.stage].name} sudoku in ${clock(G.secs)}. Your turn.`;
  try {
    if (navigator.share) await navigator.share({ text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); toast('Link copied'); }
  } catch (e) { if (e.name !== 'AbortError') toast('Sharing didn\'t work'); }
}
function modal(big, title, text, buttons) {
  $('mi').textContent = big; $('mt').textContent = title; $('mp').textContent = text; $('mb').innerHTML = '';
  buttons.forEach(([label, fn], k) => { const b = document.createElement('button'); b.className = 'btn' + (k ? '' : ' main'); b.textContent = label; b.onclick = fn; $('mb').append(b); });
  $('modal').hidden = false;
}
let toastT;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 1500); }
function confetti() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const c = $('fx'), x = c.getContext('2d'), k = Math.min(devicePixelRatio, 2), w = c.width = innerWidth * k, h = c.height = innerHeight * k;
  const p = Array.from({ length: 130 }, () => ({ x: w / 2, y: h * .4, a: Math.random() * 7, vx: (Math.random() - .5) * 17 * k, vy: (-Math.random() * 15 - 3) * k, s: (4 + Math.random() * 6) * k, c: ['#4fd8c4', '#ffb347', '#ff5f8a', '#b13cff', '#fff'][(Math.random() * 5) | 0] }));
  const t0 = performance.now();
  (function f(t) {
    x.clearRect(0, 0, w, h); if (t - t0 > 3500) return;
    for (const q of p) { q.x += q.vx; q.y += q.vy; q.vy += .4 * k; q.vx *= .985; q.a += .13; x.save(); x.translate(q.x, q.y); x.rotate(q.a); x.fillStyle = q.c; x.fillRect(-q.s / 2, -q.s / 4, q.s, q.s / 2); x.restore(); }
    requestAnimationFrame(f);
  })(t0);
}

/* ---------- time, keyboard, app ---------- */
function tick() {
  if (!G || G.over || paused || document.hidden) return;
  const n = ((Date.now() - last) / 1000) | 0;
  if (n > 0) { G.secs += n; last += n * 1000; $('time').textContent = clock(G.secs); if (G.secs % 5 === 0) save(); }
}
setInterval(tick, 250);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else last = Date.now(); });
addEventListener('pagehide', save);
addEventListener('hashchange', () => { readLink(); if (challenge) home(); });
addEventListener('keydown', e => {
  if (!active() || e.ctrlKey || e.metaKey) return;
  if (/^[1-9]$/.test(e.key)) put(+e.key);
  else if (e.key === 'Backspace' || e.key === 'Delete') $('erase').click();
  else if (e.key === 'n') $('notes').click();
  else if (e.key === 'u') $('undo').click();
  else if (e.key.startsWith('Arrow')) { const i = Math.max(sel, 0), r = row(i), c = col(i), k = e.key; sel = sel < 0 ? 0 : ((r + (k === 'ArrowDown') - (k === 'ArrowUp') + 9) % 9) * 9 + (c + (k === 'ArrowRight') - (k === 'ArrowLeft') + 9) % 9; draw(); e.preventDefault(); }
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
readLink(); home();
