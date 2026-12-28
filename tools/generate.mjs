// Generates puzzles.js.  Usage: node tools/generate.mjs [seconds] [per stage]
//               Checking:       node tools/generate.mjs --verify
// Every puzzle is minimal (no clue can be removed) and has exactly one solution.
// The stage is decided by which human techniques are needed:
//   hard     - singles are not enough: locked candidates, pairs, triples, quads
//   extreme  - also needs fish, XY/XYZ-wings or colouring
//   hardcore - all of the above get stuck; the ones needing the most search are kept
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../puzzles.js', import.meta.url));
const ALL = 511;
const bits = m => { let c = 0; while (m) { m &= m - 1; c++; } return c; };
const POP = Array.from({ length: 512 }, (_, i) => bits(i));
const R = i => (i / 9) | 0, C = i => i % 9, B = i => ((R(i) / 3) | 0) * 3 + ((C(i) / 3) | 0);
const UNITS = [];
for (let u = 0; u < 9; u++) UNITS.push([...Array(81).keys()].filter(i => R(i) === u));
for (let u = 0; u < 9; u++) UNITS.push([...Array(81).keys()].filter(i => C(i) === u));
for (let u = 0; u < 9; u++) UNITS.push([...Array(81).keys()].filter(i => B(i) === u));
const sees = (a, b) => a !== b && (R(a) === R(b) || C(a) === C(b) || B(a) === B(b));
const PEERS = Array.from({ length: 81 }, (_, i) => [...Array(81).keys()].filter(j => sees(i, j)));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
function* combos(a, n, s = 0, cur = []) {
  if (cur.length === n) { yield cur; return; }
  for (let i = s; i < a.length; i++) yield* combos(a, n, i + 1, [...cur, a[i]]);
}

// Counts solutions up to `limit`; the first one found is kept in solve.first
function solve(grid, limit) {
  const g = grid.slice(), r = Array(9).fill(0), c = Array(9).fill(0), b = Array(9).fill(0);
  for (let i = 0; i < 81; i++) if (g[i]) { const m = 1 << (g[i] - 1); r[R(i)] |= m; c[C(i)] |= m; b[B(i)] |= m; }
  let n = 0; solve.first = null;
  (function go() {
    let best = -1, bm = 0, bc = 10;
    for (let i = 0; i < 81; i++) if (!g[i]) {
      const m = ALL & ~(r[R(i)] | c[C(i)] | b[B(i)]), k = POP[m];
      if (k < bc) { best = i; bm = m; bc = k; if (k < 2) break; }
    }
    if (best < 0) { n++; solve.first ??= g.slice(); return; }
    const ds = []; for (let d = 0; d < 9; d++) if (bm >> d & 1) ds.push(d);
    if (limit === 1) shuffle(ds);
    for (const d of ds) {
      const m = 1 << d, x = R(best), y = C(best), z = B(best);
      g[best] = d + 1; r[x] |= m; c[y] |= m; b[z] |= m;
      go();
      g[best] = 0; r[x] ^= m; c[y] ^= m; b[z] ^= m;
      if (n >= limit) return;
    }
  })();
  return n;
}

const place = (s, i, d) => { s.g[i] = d + 1; s.c[i] = 0; for (const p of PEERS[i]) s.c[p] &= ~(1 << d); };
const start = grid => { const s = { g: Array(81).fill(0), c: Array(81).fill(ALL) }; grid.forEach((v, i) => v && place(s, i, v - 1)); return s; };
const drop = (s, i, m) => (s.c[i] & m) ? (s.c[i] &= ~m, true) : false;

function singles(s) {
  let any = false;
  for (let i = 0; i < 81; i++) if (!s.g[i] && POP[s.c[i]] === 1) { place(s, i, Math.log2(s.c[i])); any = true; }
  for (const u of UNITS) for (let d = 0; d < 9; d++) {
    let at = -1, n = 0; for (const i of u) if (s.c[i] >> d & 1) { at = i; n++; }
    if (n === 1) { place(s, at, d); any = true; }
  }
  return any;
}
function subsets(s) {
  let hit = false;
  for (const u of UNITS) for (let d = 0; d < 9; d++) {          // locked candidates
    const at = u.filter(i => s.c[i] >> d & 1); if (at.length < 2 || at.length > 3) continue;
    for (const v of UNITS) if (v !== u && at.every(i => v.includes(i)))
      for (const i of v) if (!at.includes(i)) hit = drop(s, i, 1 << d) || hit;
  }
  if (hit) return true;
  for (const u of UNITS) {                                      // naked sets; the leftovers are the hidden sets
    const open = u.filter(i => !s.g[i]);
    for (let n = 2; n < open.length; n++) for (const k of combos(open, n)) {
      const m = k.reduce((a, i) => a | s.c[i], 0); if (POP[m] !== n) continue;
      for (const i of open) if (!k.includes(i)) hit = drop(s, i, m) || hit;
      if (hit) return true;
    }
  }
  return false;
}
function advanced(s) {
  let hit = false;
  for (let d = 0; d < 9; d++) for (const [A, Bs] of [[R, C], [C, R]]) {   // X-wing, swordfish, jellyfish
    const lines = Array(9).fill(0); for (let i = 0; i < 81; i++) if (s.c[i] >> d & 1) lines[A(i)] |= 1 << Bs(i);
    for (let n = 2; n < 5; n++) for (const k of combos([...Array(9).keys()].filter(l => lines[l] && POP[lines[l]] <= n), n)) {
      const m = k.reduce((a, l) => a | lines[l], 0); if (POP[m] !== n) continue;
      for (let i = 0; i < 81; i++) if (!k.includes(A(i)) && m >> Bs(i) & 1) hit = drop(s, i, 1 << d) || hit;
      if (hit) return true;
    }
  }
  for (let p = 0; p < 81; p++) if (POP[s.c[p]] === 2 || POP[s.c[p]] === 3) {   // XY-wing, XYZ-wing
    const w = PEERS[p].filter(i => POP[s.c[i]] === 2);
    for (const [a, b] of combos(w, 2)) {
      const z = s.c[a] & s.c[b]; if (POP[z] !== 1) continue;
      const u = s.c[a] | s.c[b]; if (POP[u] !== 3 || (POP[s.c[p]] === 2 ? s.c[p] !== (u & ~z) : s.c[p] !== u)) continue;
      for (const i of PEERS[a]) if (i !== p && sees(i, b) && (POP[s.c[p]] === 2 || sees(i, p))) hit = drop(s, i, z) || hit;
      if (hit) return true;
    }
  }
  for (let d = 0; d < 9; d++) {                                 // simple colouring
    const link = new Map();
    for (const u of UNITS) { const at = u.filter(i => s.c[i] >> d & 1); if (at.length === 2) for (const [x, y] of [at, [at[1], at[0]]]) link.set(x, [...(link.get(x) || []), y]); }
    const done = new Set();
    for (const root of link.keys()) if (!done.has(root)) {
      const col = [[root], []], q = [[root, 0]]; done.add(root);
      while (q.length) { const [x, k] = q.pop(); for (const y of link.get(x)) if (!done.has(y)) { done.add(y); col[1 - k].push(y); q.push([y, 1 - k]); } }
      for (const k of col) if (k.some(a => k.some(b => sees(a, b)))) for (const i of k) hit = drop(s, i, 1 << d) || hit;
      if (hit) return true;
      for (let i = 0; i < 81; i++) if (s.c[i] >> d & 1 && !col[0].includes(i) && !col[1].includes(i) && col.every(k => k.some(a => sees(a, i)))) hit = drop(s, i, 1 << d) || hit;
      if (hit) return true;
    }
  }
  return false;
}
// -> [stage 0..3, how much of the hard stuff it takes]
function rate(grid) {
  const s = start(grid); let sub = 0, adv = 0;
  for (;;) {
    if (s.g.every(Boolean)) return [adv ? 2 : sub ? 1 : 0, adv ? adv : sub];
    if (singles(s)) continue;
    if (subsets(s)) { sub++; continue; }
    if (advanced(s)) { adv++; continue; }
    return [3, search(grid)];
  }
}
// Average number of guesses a solver using only singles has to make
function search(grid) {
  let n = 0;
  const go = s => {
    while (singles(s));
    let best = -1, bc = 10;
    for (let i = 0; i < 81; i++) if (!s.g[i]) { const k = POP[s.c[i]]; if (!k) return false; if (k < bc || (k === bc && Math.random() < .3)) { bc = k; best = i; } }
    if (best < 0) return UNITS.every(u => new Set(u.map(i => s.g[i])).size === 9);
    for (const d of shuffle([...Array(9).keys()].filter(d => s.c[best] >> d & 1))) {
      n++; const t = { g: s.g.slice(), c: s.c.slice() }; place(t, best, d); if (go(t)) return true;
    }
    return false;
  };
  for (let k = 0; k < 20; k++) go(start(grid));
  return n / 20;
}
function make() {
  solve(Array(81).fill(0), 1); const full = solve.first, g = full.slice();
  for (const i of shuffle([...Array(81).keys()])) { const v = g[i]; g[i] = 0; if (solve(g, 2) !== 1) g[i] = v; }
  return [g, full];
}
// One string per puzzle: a digit is a clue, a letter is an empty cell (a=1 ... i=9)
const pack = (g, full) => g.map((v, i) => v || 'abcdefghi'[full[i] - 1]).join('');

if (!isMainThread) {
  const found = [[], [], []], end = Date.now() + workerData * 1000; let made = 0;
  while (Date.now() < end) { const [g, f] = make(); made++; const [t, n] = rate(g); if (t) found[t - 1].push([n, pack(g, f)]); }
  parentPort.postMessage({ found, made });
} else if (process.argv[2] === '--verify') {
  const P = JSON.parse(readFileSync(OUT, 'utf8').replace(/^[^{]*/, '').replace(/;\s*$/, ''));
  let bad = 0;
  ['hard', 'extreme', 'hardcore'].forEach((name, t) => {
    let clues = 0;
    for (const p of P[name]) {
      const g = [...p].map(c => +c || 0), f = [...p].map(c => +c || 'abcdefghi'.indexOf(c) + 1);
      clues += g.filter(Boolean).length;
      if (p.length !== 81 || solve(g, 2) !== 1 || solve.first.join() !== f.join() || rate(g)[0] !== t + 1) bad++;
    }
    console.log(name, P[name].length, 'puzzles,', new Set(P[name]).size, 'different, average clues', (clues / P[name].length).toFixed(1));
  });
  console.log(bad ? `${bad} BAD` : 'all have one solution and the right stage'); process.exit(bad ? 1 : 0);
} else {
  const secs = +process.argv[2] || 60, keep = +process.argv[3] || 150, n = Math.max(1, cpus().length - 4);
  const res = await Promise.all(Array.from({ length: n }, () => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: secs }).on('message', ok).on('error', no))));
  const out = {};
  ['hard', 'extreme', 'hardcore'].forEach((name, t) => {
    const l = res.flatMap(r => r.found[t]).sort((a, b) => b[0] - a[0]);
    out[name] = l.slice(0, keep).map(x => x[1]);
    console.log(name, 'found', l.length, 'kept', out[name].length, 'score', l[0]?.[0], '..', l[Math.min(keep, l.length) - 1]?.[0]);
  });
  console.log('puzzles made', res.reduce((a, r) => a + r.made, 0));
  writeFileSync(OUT, 'window.PUZZLES = ' + JSON.stringify(out, null, 0).replaceAll(',"', ',\n"') + ';\n');
}
