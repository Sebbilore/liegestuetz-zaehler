#!/usr/bin/env node
/* Tunes the counter parameters from uploaded set logs.
   usage: node tools/tune.js <logs-dir> <out params.json>
   Only sets with a confirmed true count (set.ta) are used. This is parameter fitting (a few numbers per setting),
   not training of the pose model. A group is accepted only with >= MIN_SETS sets and a clear leave-one-out improvement. */
const fs = require('fs'), path = require('path');
const { oneEuro, createCounter, DEFAULT_K } = require(path.join(__dirname, '..', 'counter.js'));
const MIN_SETS = 5, MIN_GAIN = 0.25, MIN_ABS = 2;
const BASE_DEPTH = { s: 0.25, f: 0.33, p: 0.7, b: 0.14, m: 0.5 };
const SPACE = {
  depth: [0.12, 0.9, 0.02], rise: [0.15, 0.8, 0.05], minRise: [0.03, 0.15, 0.01],
  tempo: [0, 0.9, 0.1], fast: [0, 0.5, 0.05], minCut: [2, 20, 1], beta: [0.5, 6, 0.5],
};
const defaults = g => ({ depth: BASE_DEPTH[g[0]], rise: DEFAULT_K.rise, minRise: DEFAULT_K.minRise, tempo: DEFAULT_K.tempo, fast: DEFAULT_K.fast, minCut: 8, beta: 2 });

function count(trace, p) {
  const c = createCounter(p.depth, { rise: p.rise, minRise: p.minRise, tempo: p.tempo, fast: p.fast });
  const f = oneEuro(p.minCut, p.beta, 3), reps = [], end = trace.length ? trace[trace.length - 1][0] / 1000 : 0;
  for (const [ms, x] of trace) { const t = ms / 1000, e = c.update(f(x / 1000, t), t); if (e === 'rep') reps.push(t); }
  return reps.filter(t => t <= end - 1.5).length; // reps right before pressing Stop are dropped, as in the app
}
const err = (sets, p) => sets.reduce((a, s) => a + Math.abs(count(s.trace, p) - s.ta), 0);

function fit(sets, start) {
  let best = { ...start }, bestE = err(sets, best);
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (const k of Object.keys(SPACE)) {
      const [lo, hi, st] = SPACE[k];
      for (let v = lo; v <= hi + 1e-9; v += st) {
        const cand = { ...best, [k]: +v.toFixed(3) }, e = err(sets, cand);
        // ties go to the value closest to the default (keeps the model simple and avoids drifting)
        if (e < bestE || (e === bestE && Math.abs(cand[k] - start[k]) < Math.abs(best[k] - start[k]))) { if (e < bestE) moved = true; best = cand; bestE = e; }
      }
    }
    if (!moved) break;
  }
  return best;
}

function loadSets(dir) {
  const out = [];
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), s = j.set;
      if (!s || !Array.isArray(j.trace) || j.trace.length < 20 || !Number.isFinite(+s.ta) || s.ta < 0) continue;
      out.push({ key: (s.m === 'f' || s.m === 'floor' ? 'f' : ['p', 'b', 'm'].includes(s.m) ? s.m : 's') + '-' + (s.c === 'n' ? 'n' : s.c === 'e' || s.c === 'environment' ? 'e' : 'u'), ta: +s.ta, trace: j.trace, id: s.id });
    } catch (e) {}
  }
  return out;
}

function main() {
  const [dir, outFile] = process.argv.slice(2);
  if (!dir) { console.error('usage: tune.js <logs-dir> [out.json]'); process.exit(1); }
  const all = loadSets(dir), groups = {};
  for (const k of [...new Set(all.map(s => s.key))]) {
    const sets = all.filter(s => s.key === k), d = defaults(k), before = err(sets, d);
    const g = { n: sets.length, params: d, before, after: before, accepted: false };
    if (sets.length >= MIN_SETS) {
      const full = fit(sets, d); g.params = full; g.after = err(sets, full);
      // leave-one-out: tune on all but one set, judge on the left-out one
      let cvBase = 0, cvTuned = 0;
      sets.forEach((s, i) => { const rest = sets.filter((_, j) => j !== i), p = fit(rest, d); cvBase += err([s], d); cvTuned += err([s], p); });
      g.cvBefore = cvBase; g.cvAfter = cvTuned;
      g.accepted = cvBase - cvTuned >= MIN_ABS && cvTuned <= cvBase * (1 - MIN_GAIN);
      if (!g.accepted) g.params = d;
    }
    groups[k] = g;
    console.log(k, JSON.stringify({ n: g.n, before: g.before, after: g.after, cvBefore: g.cvBefore, cvAfter: g.cvAfter, accepted: g.accepted }));
  }
  const res = { v: 1, updated: new Date().toISOString(), groups };
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(res, null, 1));
}
main();
