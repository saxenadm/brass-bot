// Opponent model plan, before step 4: are the bot's simulations too optimistic about money, above all after a loan?
//
// At chosen points of a 2-player game, the rest of the game is simulated `--sims` times as the player concerned
// ("viewer") sees it, and compared with what really happened from the same point:
//   earned   £ of income collected in later rounds (negative = paid)   incRail  income level entering the Rail Era
//   loans / passes / links   the viewer's later loans, passes and rail links   low  later moves leaving the viewer under £6
//   vp / opp / margin        final scores
// Points: right after a loan (by era); at the viewer's first move of the Rail Era; and, as the baseline, right after a
// move other than a loan when a loan was possible with under £20 in hand (every 3rd). Any simulation is off by some
// amount, so the question is whether the gap after loans is larger than the baseline gap.
// "Real" is a saved search-vs-search game (--from, as written by mine-check.mjs) or an exported game against the owner
// (--export; viewer = the bot; a check only, never a tuning target). --policy n plays n games with the fast player
// instead: self-check, every gap should be about 0.
//
//   node tools/money-check.mjs --from results/2026-12-02/mine-check-search.jsonl [--sims 200] [--threads n] [--cfg '<json>'] [--out file]
//   node tools/money-check.mjs --export fixtures/game5-online.json [--sims 400]
//   node tools/money-check.mjs --policy 80 [--seed 5001]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import * as E from '../engine.js';
import * as B from '../bot.js';
import * as R from '../review.js';
import { hiddenView } from './cube-use.mjs';

const KEYS = ['earned', 'incRail', 'loans', 'passes', 'links', 'low', 'vp', 'opp', 'margin'];
const zero = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
const level = (s, p) => E.incomeLevel(s.players[p].incomeSpace);

// Adds up what happens to `viewer`. before(s) gives what is needed from the state before a move.
function tracker(viewer) {
  const acc = zero();
  return {
    acc,
    before: (s) => ({ era: s.era, round: s.round, p: E.currentPlayer(s) }),
    after(b, m, s) {
      if (b.p === viewer) {
        if (m.type === 'loan') acc.loans++;
        if (m.type === 'pass') acc.passes++;
        if (m.type === 'network' && b.era === 'rail') acc.links += m.links.length;
        if (s.round === b.round && s.era === b.era && s.players[viewer].money < 6) acc.low++; // not after income is paid
      }
      if (s.gameOver) return;
      if (s.round !== b.round || s.era !== b.era) acc.earned += level(s, viewer);
      if (s.era !== b.era) acc.incRail = level(s, viewer);
    },
    end(s) { acc.vp = s.players[viewer].vp; acc.opp = s.players[1 - viewer].vp; acc.margin = acc.vp - acc.opp; return acc; },
  };
}
function simulate(state, viewer, sims, seed) {
  const view = hiddenView(state, viewer), rng = E.makeRng(seed), mean = zero();
  for (let k = 0; k < sims; k++) {
    const r = E.makeRng(Math.floor(rng() * 2 ** 31)), d = B.determinize(view, viewer, r), t = tracker(viewer);
    let guard = 0;
    while (!d.gameOver && guard++ < 400) {
      const b = t.before(d), m = B.policyMove(d, r, 1.5, viewer);
      E.applyMove(d, m, { trust: true });
      t.after(b, m, d);
    }
    const x = t.end(d);
    for (const q of KEYS) mean[q] += x[q] / sims;
  }
  return mean;
}
// steps: [{ s: state before the move, m: move }], last: final state
function analyse(steps, last, sims, seed, viewers) {
  const stateAt = (i) => (i < steps.length ? steps[i].s : last), points = [], seenRail = new Set();
  let n = 0;
  steps.forEach(({ s, m }, i) => {
    const p = E.currentPlayer(s);
    if (!viewers.includes(p)) return;
    if (s.era === 'rail' && !seenRail.has(p)) { seenRail.add(p); points.push({ kind: 'railStart', i, p }); }
    if (m.type === 'loan') points.push({ kind: s.era === 'canal' ? 'loanCanal' : 'loanRail', i: i + 1, p });
    else if (s.players[p].money < 20 && E.loansAllowed(s) && level(s, p) - 3 >= B.CONFIG.loanFloor && n++ % 3 === 0) points.push({ kind: s.era === 'canal' ? 'otherCanal' : 'otherRail', i: i + 1, p });
  });
  return points.filter((x) => !stateAt(x.i).gameOver).map(({ kind, i, p }) => {
    const t = tracker(p), s0 = stateAt(i);
    for (let j = i; j < steps.length; j++) t.after(t.before(steps[j].s), steps[j].m, stateAt(j + 1));
    return { kind, p, era: s0.era, round: s0.round, money: s0.players[p].money, income: level(s0, p), sim: simulate(s0, p, sims, seed * 1000 + i), real: t.end(last) };
  });
}
function selfPlay(seed, moves) {
  const s = E.newGame({ seed, startPlayer: 0 }), rng = E.makeRng(seed * 7919 + 13), steps = [];
  while (!s.gameOver) {
    const m = moves ? moves[steps.length] : B.policyMove(s, rng);
    steps.push({ s: E.clone(s), m });
    E.applyMove(s, m, { trust: true });
  }
  return { steps, last: s };
}
function exported(file) {
  const exp = JSON.parse(fs.readFileSync(file, 'utf8')), s = E.clone(exp.initial), steps = [];
  for (const r of exp.record) {
    if (r.draw) { R.fillHand(s, r.p, r.draw); continue; }
    steps.push({ s: E.clone(s), m: r.move });
    E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
  }
  return { steps, last: s };
}

const sum = (a) => a.reduce((x, y) => x + y, 0);
const KINDS = [['loanCanal', 'After a Canal Era loan'], ['otherCanal', 'After another Canal move, loan possible (baseline)'], ['loanRail', 'After a Rail Era loan'],
  ['otherRail', 'After another Rail move, loan possible (baseline)'], ['railStart', 'First move of the Rail Era']];
// Mean gap per point; the interval treats each game as one sample.
export function report(games) {
  for (const [kind, title] of KINDS) {
    const gs = games.map((g) => g.rows.filter((r) => r.kind === kind)).filter((x) => x.length), all = gs.flat(), n = all.length;
    if (!n) continue;
    console.log(`\n${title}: ${n} points in ${gs.length} games`);
    for (const k of KEYS) {
      if (k === 'incRail' && !kind.endsWith('Canal')) continue;
      const d = sum(all.map((r) => r.sim[k] - r.real[k])) / n;
      const se = Math.sqrt(sum(gs.map((g) => sum(g.map((r) => r.sim[k] - r.real[k] - d)) ** 2)) * gs.length / Math.max(1, gs.length - 1)) / n;
      console.log(`  ${k.padEnd(8)} simulated ${(sum(all.map((r) => r.sim[k])) / n).toFixed(1).padStart(6)}  real ${(sum(all.map((r) => r.real[k])) / n).toFixed(1).padStart(6)}  difference ${d >= 0 ? '+' : ''}${d.toFixed(1)}${gs.length > 1 ? ` [${(d - 1.96 * se).toFixed(1)}, ${(d + 1.96 * se).toFixed(1)}]` : ''}`);
    }
  }
}

if (!isMainThread && workerData.tool === 'money-check') {
  if (workerData.cfg) Object.assign(B.CONFIG, workerData.cfg);
  parentPort.on('message', ({ seed, moves }) => {
    const { steps, last } = selfPlay(seed, moves);
    parentPort.postMessage({ seed, vp: last.players.map((x) => x.vp), rows: analyse(steps, last, workerData.sims, seed, [0, 1]) });
  });
} else if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = {};
  for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  const cfg = a.cfg ? JSON.parse(a.cfg) : null;
  for (const k of Object.keys(cfg || {})) if (!(k in B.CONFIG)) throw new Error(`unknown CONFIG key "${k}"`);
  if (a.export) {
    Object.assign(B.CONFIG, cfg || {});
    const { steps, last } = exported(a.export), rows = analyse(steps, last, +(a.sims || 400), 1, [0]);
    report([{ rows }]);
    console.log('\nPoint by point (simulated / real):');
    for (const r of rows) console.log(`  ${r.kind.padEnd(10)} ${r.era} ${String(r.round).padStart(2)}  £${String(r.money).padStart(2)} income ${String(r.income).padStart(2)} | earned ${r.sim.earned.toFixed(0)} / ${r.real.earned} | links ${r.sim.links.toFixed(1)} / ${r.real.links} | loans ${r.sim.loans.toFixed(1)} / ${r.real.loans} | margin ${r.sim.margin.toFixed(0)} / ${r.real.margin}`);
  } else {
    const data = { tool: 'money-check', sims: +(a.sims || 200), cfg };
    const tasks = a.from
      ? fs.readFileSync(a.from, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((g) => g.moves).map((g) => ({ seed: g.seed, moves: g.moves }))
      : Array.from({ length: +(a.policy || 80) }, (_, i) => ({ seed: +(a.seed || 5001) + i, moves: null }));
    if (a.out) fs.appendFileSync(a.out, JSON.stringify({ config: data, from: a.from || 'policy', games: tasks.length, started: new Date().toISOString() }) + '\n');
    const total = tasks.length, games = [];
    await Promise.all(Array.from({ length: Math.min(total, +(a.threads || os.cpus().length)) }, () => new Promise((resolve, reject) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: data });
      const feed = () => { if (tasks.length) w.postMessage(tasks.shift()); else { w.terminate(); resolve(); } };
      w.on('message', (g) => { games.push(g); if (a.out) fs.appendFileSync(a.out, JSON.stringify(g) + '\n'); if (games.length % 10 === 0) console.log(`${games.length}/${total} games`); feed(); });
      w.on('error', reject);
      feed();
    })));
    report(games);
  }
}
