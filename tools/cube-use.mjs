// Opponent model plan, step 1: do simulated opponents use the bot's coal and iron more than real ones do?
//
// At the start of every turn of a game (2 players) it simulates the rest of the game `--sims` times from the
// position the player to move ("viewer") sees, and compares what the OPPONENT then does with the viewer's coal
// and iron, up to the end of the current era, with what really happened from that same position:
//   cubes  the viewer's cubes the opponent uses        flips  the viewer's mines/works whose last cube the opponent took
//   own    the viewer's cubes the viewer uses itself
// "Real" is either a search-vs-search game (--games n) or an exported game against the owner (--export file;
// viewer = the bot only). Owner games are a check only, never a tuning target.
//
//   node tools/cube-use.mjs --games 60 [--budget 150] [--sims 40] [--seed 1] [--threads n] [--cfg '<json>'] [--out file]
//   node tools/cube-use.mjs --export fixtures/game3-export.json [--sims 400]
//   --policy 1   play the "real" games with the fast player instead of the search (should show no gap: a self-check)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import * as E from '../engine.js';
import * as B from '../bot.js';
import * as R from '../review.js';
import * as D from '../data.js';

const KEYS = ['oppCoal', 'oppIron', 'oppFlipCoal', 'oppFlipIron', 'ownCoal', 'ownIron'];
const zero = () => Object.fromEntries(KEYS.map((k) => [k, 0]));

// What move `m` does to the cubes already on the board, as [{owner, ind, used, flipped}]. Played on a copy that
// cannot end its turn, so tiles removed at the end of the era are still counted.
export function cubesUsed(s, m, dcmTiles) {
  if (m.type !== 'build' && m.type !== 'network' && m.type !== 'develop') return [];
  const c = E.clone(s);
  c.actionsLeft = 9;
  c.players[E.currentPlayer(s)].hand.push('U', 'U', 'U');
  E.applyMove(c, m, { trust: true, dcmTiles });
  const out = [];
  for (const [loc, slot, t] of E.tiles(s)) {
    if ((t.ind !== D.COAL && t.ind !== D.IRON) || !t.cubes) continue;
    const u = c.board[loc][slot];
    if (!u || u.owner !== t.owner || u.ind !== t.ind || u.level !== t.level || u.cubes >= t.cubes) continue; // overbuilt or untouched
    out.push({ loc, slot, owner: t.owner, ind: t.ind, used: t.cubes - u.cubes, flipped: u.flipped && !t.flipped });
  }
  return out;
}
export function tally(acc, viewer, p, used) {
  for (const x of used) {
    if (x.owner !== viewer) continue;
    const ind = x.ind === D.COAL ? 'Coal' : 'Iron';
    if (p === viewer) acc['own' + ind] += x.used;
    else { acc['opp' + ind] += x.used; if (x.flipped) acc['oppFlip' + ind]++; }
  }
}
export const hiddenView = (s, p) => {
  const v = E.clone(s);
  v.players.forEach((pl, q) => { if (q !== p) pl.hand = pl.hand.map(() => 'U'); });
  v.deck = v.deck.map(() => 'U');
  v.underTile = v.underTile.map(() => 'U');
  return v;
};
// Average over simulations of what happens to the viewer's cubes until the end of the current era.
function predict(view, viewer, sims, seed) {
  const acc = zero(), rng = E.makeRng(seed);
  for (let k = 0; k < sims; k++) {
    const r = E.makeRng(Math.floor(rng() * 2 ** 31));
    const d = B.determinize(view, viewer, r), era = d.era;
    let guard = 0;
    while (!d.gameOver && d.era === era && guard++ < 400) {
      const p = E.currentPlayer(d), m = B.policyMove(d, r, 1.5, viewer);
      tally(acc, viewer, p, cubesUsed(d, m));
      E.applyMove(d, m, { trust: true });
    }
  }
  for (const k of KEYS) acc[k] /= sims;
  return acc;
}
// Replays `plies` = [{state, p, move, dcm}] and returns one row per turn start: prediction and reality.
function compare(plies, viewers, sims, seed) {
  const used = plies.map((x) => cubesUsed(x.state, x.move, x.dcm)), rows = [];
  let last = null;
  plies.forEach((x, i) => {
    const turn = `${x.state.era}${x.state.round}:${x.p}`;
    if (turn === last) return;
    last = turn;
    if (!viewers.includes(x.p)) return;
    const real = zero();
    for (let j = i; j < plies.length && plies[j].state.era === x.state.era; j++) tally(real, x.p, plies[j].p, used[j]);
    rows.push({ era: x.state.era, round: x.state.round, viewer: x.p, sim: predict(hiddenView(x.state, x.p), x.p, sims, seed * 1000 + i), real });
  });
  return rows;
}

function playGame(seed, { budget, policy, sims }) {
  const s = E.newGame({ seed, startPlayer: 0 });
  const rng = E.makeRng(seed * 7919 + 13), plies = [];
  while (!s.gameOver) {
    const p = E.currentPlayer(s);
    const move = policy ? B.policyMove(s, rng) : B.searchAction(hiddenView(s, p), { budget, seed: seed * 1009 + plies.length }).move;
    plies.push({ state: E.clone(s), p, move });
    E.applyMove(s, move, { trust: true });
  }
  return { seed, vp: s.players.map((x) => x.vp), rows: compare(plies, [0, 1], sims, seed) };
}
function exportedGame(file, sims) {
  const exp = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!exp.record) throw new Error('this export has no move record (game 1): the bot\'s hand is unknown, so its positions cannot be simulated');
  const s = E.clone(exp.initial), plies = [];
  for (const r of R.recordWithDraws(exp)) {
    if (r.draw) { R.fillHand(s, r.p, r.draw); continue; }
    plies.push({ state: E.clone(s), p: r.p, move: r.move, dcm: r.dcm || [] });
    E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
  }
  return { seed: 1, vp: s.players.map((x) => x.vp), rows: compare(plies, [0], sims, 1) };
}

// One sample per game: the average over its rows of (simulated − real). Rows within a game are not independent.
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
export function report(games) {
  for (const [title, pick] of [['Canal Era, from each turn to era end', (r) => r.era === 'canal'], ['Rail Era, from each turn to era end', (r) => r.era === 'rail'],
    ['Canal Era rounds 2-4 only (early mines)', (r) => r.era === 'canal' && r.round >= 2 && r.round <= 4]]) {
    const gs = games.map((g) => g.rows.filter(pick)).filter((rows) => rows.length);
    if (!gs.length) continue;
    console.log(`\n${title} (${gs.length} games)`);
    for (const k of KEYS) {
      const sim = gs.map((rows) => mean(rows.map((r) => r.sim[k]))), real = gs.map((rows) => mean(rows.map((r) => r.real[k])));
      const diff = sim.map((x, i) => x - real[i]), m = mean(diff);
      const se = gs.length > 1 ? Math.sqrt(diff.reduce((a, x) => a + (x - m) ** 2, 0) / (gs.length - 1) / gs.length) : NaN;
      console.log(`  ${k.padEnd(12)} simulated ${mean(sim).toFixed(2).padStart(6)}  real ${mean(real).toFixed(2).padStart(6)}  difference ${(m >= 0 ? '+' : '') + m.toFixed(2)}${gs.length > 1 ? ` [${(m - 1.96 * se).toFixed(2)}, ${(m + 1.96 * se).toFixed(2)}]` : ''}`);
    }
  }
}

// Only answer this tool's own workers: mine-check.mjs imports this file inside its workers too.
if (!isMainThread && workerData?.tool === 'cube-use') {
  if (workerData.cfg) Object.assign(B.CONFIG, workerData.cfg);
  parentPort.on('message', (seed) => parentPort.postMessage(playGame(seed, workerData)));
} else if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = {};
  for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  const cfg = a.cfg ? JSON.parse(a.cfg) : null;
  for (const k of Object.keys(cfg || {})) if (!(k in B.CONFIG)) throw new Error(`unknown CONFIG key "${k}"`);
  if (a.export) {
    if (cfg) Object.assign(B.CONFIG, cfg);
    report([exportedGame(a.export, +(a.sims || 400))]);
  } else {
    const n = +(a.games || 60), seed0 = +(a.seed || 1), games = [];
    const data = { tool: 'cube-use', budget: +(a.budget || 150), policy: !!+(a.policy || 0), sims: +(a.sims || 40), cfg };
    if (a.out) fs.appendFileSync(a.out, JSON.stringify({ config: data, games: n, seed0, started: new Date().toISOString() }) + '\n');
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(n, +(a.threads || os.cpus().length)) }, () => new Promise((resolve, reject) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: data });
      const feed = () => { if (next < n) w.postMessage(seed0 + next++); else { w.terminate(); resolve(); } };
      w.on('message', (g) => { games.push(g); if (a.out) fs.appendFileSync(a.out, JSON.stringify(g) + '\n'); if (games.length % 10 === 0) console.log(`${games.length}/${n} games`); feed(); });
      w.on('error', reject);
      feed();
    })));
    report(games);
  }
}
