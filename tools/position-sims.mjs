// Fair test of the position model: fresh simulations (--sims each, so little noise) against the model, at the same
// positions, before the mover acts. Positions: random moves of saved search games; held-back games (seed % 10 < 2) for
// the test, others (--cal) to correct the simulations' bias. One JSON line per position.
//   node tools/position-sims.mjs --games data/selfplay/night1.jsonl --model data/model/position1.json --out results/2026-12-04/position1-sims.jsonl
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import * as E from '../engine.js';
import * as B from '../bot.js';
import * as V from '../value.js';
import { hiddenView } from './cube-use.mjs';

function evaluate({ g, i, test }, model, sims) {
  const s = E.newGame({ seed: g.seed, startPlayer: 0 });
  for (let k = 0; k < i; k++) E.applyMove(s, g.moves[k], { trust: true });
  const p = E.currentPlayer(s), view = hiddenView(s, p), rng = E.makeRng(g.seed * 131 + i);
  let sum = 0, sq = 0;
  const t0 = performance.now();
  for (let k = 0; k < sims; k++) { const d = B.rollout(B.determinize(view, p, rng), rng, p), v = d.players[p].vp - d.players[1 - p].vp; sum += v; sq += v * v; }
  const t1 = performance.now();
  let m; for (let k = 0; k < 20; k++) m = V.predictMargin(model, view, p);
  return { seed: g.seed, i, test, rail: +(s.era === 'rail'), round: s.round, real: g.vp[p] - g.vp[1 - p], sim: sum / sims, sd: Math.sqrt(Math.max(0, sq / sims - (sum / sims) ** 2)), model: m, est: g.est[i], msSim: (t1 - t0) / sims, msModel: (performance.now() - t1) / 20 };
}

if (!isMainThread) {
  const model = JSON.parse(fs.readFileSync(workerData.model));
  parentPort.on('message', (j) => parentPort.postMessage(evaluate(j, model, workerData.sims)));
} else {
  const a = {};
  for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  const G = fs.readFileSync(a.games, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((g) => g.moves);
  const rng = E.makeRng(+(a.seed || 99)), jobs = [];
  const pick = (from, n, test) => { for (let k = 0; k < n; k++) { const g = from[Math.floor(rng() * from.length)]; jobs.push({ g, i: Math.floor(rng() * g.moves.length), test }); } };
  pick(G.filter((g) => g.seed % 10 < 2), +(a.test || 2000), 1); pick(G.filter((g) => g.seed % 10 > 2), +(a.cal || 1000), 0);
  const out = fs.createWriteStream(a.out); let at = 0, n = 0; const t0 = Date.now();
  await Promise.all(Array.from({ length: +(a.threads || os.cpus().length) }, () => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { model: a.model, sims: +(a.sims || 200) } });
    const feed = () => { if (at < jobs.length) w.postMessage(jobs[at++]); else { w.terminate(); resolve(); } };
    w.on('message', (r) => { out.write(JSON.stringify(r) + '\n'); if (++n % 500 === 0) console.log(`${n} positions, ${((Date.now() - t0) / 1000).toFixed(0)} s`); feed(); });
    w.on('error', reject);
    feed();
  })));
  out.end(); console.log('DONE', n);
}
