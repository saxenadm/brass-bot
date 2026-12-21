// Opponent model plan, step 1b: are the bot's coal mines and iron works overrated by its simulations?
//
// For every Coal Mine / Iron Works a search bot builds that still has cubes on it afterwards, simulate `--sims` times
// from the position right after the build (as the builder sees it) to the end of the era, and compare with the game:
//   flip   chance that the tile flips before the era ends      opp / own   its cubes used by the opponent / the builder
// Games are search vs search (both at --budget). With --policy 1 the fast player plays them, which should show no gap
// (self-check). Moves are saved in --out, and `--from file` re-analyses saved games without playing them again.
//
//   node tools/mine-check.mjs --games 80 [--budget 150] [--sims 200] [--seed 1001] [--threads n] [--cfg '<json>'] [--out file]
//   node tools/mine-check.mjs --from file [--sims 200] [--cfg '<json>']
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import * as E from '../engine.js';
import * as B from '../bot.js';
import * as D from '../data.js';
import { cubesUsed, hiddenView } from './cube-use.mjs';

function play(seed, { budget, policy }) {
  const s = E.newGame({ seed, startPlayer: 0 }), rng = E.makeRng(seed * 7919 + 13), moves = [];
  while (!s.gameOver) {
    const p = E.currentPlayer(s);
    const m = policy ? B.policyMove(s, rng) : B.searchAction(hiddenView(s, p), { budget, seed: seed * 1009 + moves.length }).move;
    moves.push(m);
    E.applyMove(s, m, { trust: true });
  }
  return { moves, vp: s.players.map((x) => x.vp) };
}
// Follow one tile from state s until the era ends; next(s) gives each move.
function follow(s, tile, next) {
  const res = { flip: 0, opp: 0, own: 0 }, era = s.era;
  let guard = 0;
  while (!s.gameOver && s.era === era && guard++ < 400) {
    const p = E.currentPlayer(s), m = next(s);
    for (const x of cubesUsed(s, m)) if (x.loc === tile.loc && x.slot === tile.slot && x.owner === tile.owner) {
      res[p === tile.owner ? 'own' : 'opp'] += x.used;
      if (x.flipped) res.flip = 1;
    }
    E.applyMove(s, m, { trust: true });
  }
  return res;
}
function analyse(seed, moves, sims) {
  const s = E.newGame({ seed, startPlayer: 0 }), rows = [];
  moves.forEach((m, i) => {
    const p = E.currentPlayer(s), era = s.era, round = s.round;
    E.applyMove(s, m, { trust: true });
    if (m.type !== 'build' || (m.ind !== D.COAL && m.ind !== D.IRON) || s.era !== era || s.gameOver) return;
    const t = s.board[m.loc][m.slot];
    if (!t || t.flipped || !t.cubes) return; // sold out to the market at once: nothing to predict
    const tile = { loc: m.loc, slot: m.slot, owner: p };
    let j = i + 1;
    const real = follow(E.clone(s), tile, () => moves[j++]);
    const view = hiddenView(s, p), rng = E.makeRng(seed * 1000 + i), sim = { flip: 0, opp: 0, own: 0 };
    for (let k = 0; k < sims; k++) {
      const r = E.makeRng(Math.floor(rng() * 2 ** 31));
      const x = follow(B.determinize(view, p, r), tile, (d) => B.policyMove(d, r, 1.5, p));
      for (const key in sim) sim[key] += x[key] / sims;
    }
    rows.push({ ind: m.ind === D.COAL ? 'coal' : 'iron', era, round, level: t.level, cubes: t.cubes, sim, real });
  });
  return rows;
}

const sum = (a) => a.reduce((x, y) => x + y, 0);
// Mean difference per tile; the interval treats each game as one sample (tiles of a game share its luck).
export function report(games) {
  const groups = [['Coal Mines, Canal Era', (r) => r.ind === 'coal' && r.era === 'canal'], ['  of which built in rounds 1-4', (r) => r.ind === 'coal' && r.era === 'canal' && r.round <= 4],
    ['Coal Mines, Rail Era', (r) => r.ind === 'coal' && r.era === 'rail'], ['Iron Works, Canal Era', (r) => r.ind === 'iron' && r.era === 'canal'], ['Iron Works, Rail Era', (r) => r.ind === 'iron' && r.era === 'rail']];
  for (const [title, pick] of groups) {
    const gs = games.map((g) => g.rows.filter(pick)).filter((x) => x.length), n = sum(gs.map((g) => g.length));
    if (!n) continue;
    console.log(`\n${title}: ${n} tiles in ${gs.length} games`);
    for (const k of ['flip', 'opp', 'own']) {
      const d = sum(gs.flat().map((r) => r.sim[k] - r.real[k])) / n;
      const se = Math.sqrt(sum(gs.map((g) => sum(g.map((r) => r.sim[k] - r.real[k] - d)) ** 2)) * gs.length / Math.max(1, gs.length - 1)) / n;
      console.log(`  ${k.padEnd(5)} simulated ${(sum(gs.flat().map((r) => r.sim[k])) / n).toFixed(2)}  real ${(sum(gs.flat().map((r) => r.real[k])) / n).toFixed(2)}  difference ${d >= 0 ? '+' : ''}${d.toFixed(2)} [${(d - 1.96 * se).toFixed(2)}, ${(d + 1.96 * se).toFixed(2)}]`);
    }
  }
}

if (!isMainThread) {
  if (workerData.cfg) Object.assign(B.CONFIG, workerData.cfg);
  parentPort.on('message', ({ seed, saved }) => {
    const g = saved || play(seed, workerData);
    parentPort.postMessage({ seed, vp: g.vp, moves: g.moves, rows: analyse(seed, g.moves, workerData.sims) });
  });
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = {};
  for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  const cfg = a.cfg ? JSON.parse(a.cfg) : null;
  for (const k of Object.keys(cfg || {})) if (!(k in B.CONFIG)) throw new Error(`unknown CONFIG key "${k}"`);
  const data = { budget: +(a.budget || 150), policy: !!+(a.policy || 0), sims: +(a.sims || 200), cfg };
  const tasks = a.from
    ? fs.readFileSync(a.from, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((g) => g.moves).map((g) => ({ seed: g.seed, saved: { moves: g.moves, vp: g.vp } }))
    : Array.from({ length: +(a.games || 80) }, (_, i) => ({ seed: +(a.seed || 1001) + i }));
  if (a.out) fs.appendFileSync(a.out, JSON.stringify({ config: data, from: a.from || null, games: tasks.length, started: new Date().toISOString() }) + '\n');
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
