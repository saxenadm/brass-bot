// Turn games into training rows for the position model (value.js): inputs, what happened afterwards, and the search's
// forecast where there is one. One row = one position just before an action, seen by one player.
//
//   node tools/position-data.mjs --games data/selfplay/night1.jsonl --out data/model/search     every position, both players
//   node tools/position-data.mjs --fast 40000 --per 8 --out data/model/fast                     fast-player games, 8 random rows each
//   --variant full-2p: fast-player games on another setup (saved games carry their own). With 3-4 players the targets
//   are the change in the final gap to each opponent (value.js targetNames).
//
// Writes <out>.x.f32, <out>.y.f32, <out>.meta.f64 (seed, move index, viewer, mover?, est, sims, rail?, round, VP gap now)
// and <out>.json. Fast games use seeds from 50,000,001.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../engine.js';
import * as B from '../bot.js';
import * as D from '../data.js';
import * as V from '../value.js';

export const META = ['seed', 'move', 'viewer', 'mover', 'est', 'sims', 'rail', 'round', 'gap'];

// VP from links and tiles for each player if the era ended now.
function parts(s) {
  const out = s.players.map(() => ({ links: 0, tiles: 0, count: 0 }));
  E.M(s).links.forEach(([a, b], i) => {
    const l = s.links[i];
    if (l) { out[l.owner].links += E.locationLinkValue(s, a) + E.locationLinkValue(s, b); out[l.owner].count++; }
  });
  for (const [, , t] of E.tiles(s)) if (t.flipped) out[t.owner].tiles += D.TILES[t.ind][t.level].vp;
  return out;
}

// Play or replay one game. next(s, i) gives move i. keep(i) = viewers to record before move i.
export function gameRows(seed, next, keep, est = null, variant = 'alt-2p') {
  const s = E.newGame({ seed, startPlayer: 0, variant }), rows = [], era = {}, income = s.players.map(() => 0);
  for (let i = 0; !s.gameOver; i++) {
    const p = E.currentPlayer(s);
    for (const viewer of keep(i)) {
      const e = viewer === p && est && est[i];
      rows.push({
        x: V.inputs(s, viewer), viewer, vp: s.players.map((q) => q.vp), income: [...income], rail: s.era === 'rail',
        meta: [seed, i, viewer, +(viewer === p), e ? e[0] : NaN, e ? e[1] : 0, +(s.era === 'rail'), s.round, s.players[viewer].vp - s.players[V.opponents(s, viewer)[0]].vp],
        opps: V.opponents(s, viewer),
      });
    }
    const m = next(s, i), wasEra = s.era, wasRound = s.round;
    let c = null;
    if (s.round === E.roundsInEra(s) && s.turnIdx === s.players.length - 1) { // may end the era: score a copy that cannot end its turn
      c = E.clone(s); c.actionsLeft = 9; c.players[p].hand.push('U', 'U', 'U');
    }
    // The real move first: the copy draws the same Cotton Market tiles because its pile is the same.
    E.applyMove(s, m, { trust: true });
    if (s.era !== wasEra || s.gameOver) { E.applyMove(c, m, { trust: true }); era[wasEra] = parts(c); }
    if (!s.gameOver && (s.round !== wasRound || s.era !== wasEra)) s.players.forEach((q, k) => { income[k] += E.incomeLevel(q.incomeSpace); });
  }
  const end = s.players.map((q) => q.vp);
  if (s.players.length > 2) { // 3-4 players: change in the final gap to each opponent (strongest then first), then VP gains
    for (const r of rows) {
      const a = r.viewer, gap = (o, vp) => vp[a] - vp[o];
      r.y = [...r.opps.map((o) => gap(o, end) - gap(o, r.vp)), end[a] - r.vp[a], ...r.opps.map((o) => end[o] - r.vp[o])];
    }
    return { rows, vp: end };
  }
  for (const r of rows) {
    const a = r.viewer, b = 1 - a, both = (f) => [f(a), f(b)];
    r.y = [end[a] - end[b] - (r.vp[a] - r.vp[b]), ...both((q) => end[q] - r.vp[q]), ...both((q) => income[q] - r.income[q]),
      ...both((q) => era.rail[q].count), ...both((q) => (r.rail ? 0 : era.canal[q].links)), ...both((q) => (r.rail ? 0 : era.canal[q].tiles)),
      ...both((q) => era.rail[q].links), ...both((q) => era.rail[q].tiles)];
  }
  return { rows, vp: end };
}

export function fastGame(seed, per, variant = 'alt-2p') {
  const rng = E.makeRng(seed * 31 + 7), pick = new Map();
  // About 75 actions a game: choose the rows in advance, each from one random player's side.
  // 3-4 players: more actions a game (about 38 per player), rows from any player's side.
  const np = D.VARIANTS[variant].players, len = np === 2 ? 76 : 38 * np;
  for (let k = 0; k < per; k++) pick.set(Math.floor(rng() * len), [np === 2 ? (rng() < 0.5 ? 0 : 1) : Math.floor(rng() * np)]);
  return gameRows(seed, (s) => B.policyMove(s, rng), (i) => pick.get(i) || [], null, variant);
}
export function savedGame(g) {
  const r = gameRows(g.seed, (s, i) => g.moves[i], () => g.vp.map((_, q) => q), g.est, g.variant);
  if (r.vp.some((v, p) => v !== g.vp[p])) throw new Error(`seed ${g.seed} does not replay to its saved scores`);
  return r;
}

if (!isMainThread && workerData.tool === 'position-data') {
  parentPort.on('message', (jobs) => {
    const rows = jobs.flatMap((j) => (j.moves ? savedGame(j) : fastGame(j.seed, j.per, j.variant)).rows);
    parentPort.postMessage({ x: Float32Array.from(rows.flatMap((r) => r.x)), y: Float32Array.from(rows.flatMap((r) => r.y)), meta: Float64Array.from(rows.flatMap((r) => r.meta)), n: rows.length, games: jobs.length });
  });
} else if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = {};
  for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  const jobs = a.games
    ? fs.readFileSync(a.games, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((g) => g.moves).map(({ seed, moves, est, vp, variant }) => ({ seed, moves, est, vp, variant }))
    : Array.from({ length: +a.fast }, (_, i) => ({ seed: 50000001 + i, per: +(a.per || 8), variant: a.variant || 'alt-2p' }));
  fs.mkdirSync(path.dirname(a.out), { recursive: true });
  const f = Object.fromEntries(['x.f32', 'y.f32', 'meta.f64'].map((k) => [k[0], fs.openSync(`${a.out}.${k}`, 'w')]));
  const t0 = Date.now(); let rows = 0, games = 0, at = 0;
  await Promise.all(Array.from({ length: +(a.threads || os.cpus().length) }, () => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { tool: 'position-data' } });
    const feed = () => { if (at >= jobs.length) { w.terminate(); resolve(); } else { w.postMessage(jobs.slice(at, at + 20)); at += 20; } };
    w.on('message', (r) => {
      for (const k of ['x', 'y', 'meta']) fs.writeSync(f[k[0]], Buffer.from(r[k].buffer, r[k].byteOffset, r[k].byteLength));
      rows += r.n;
      if ((games += r.games) % 5000 < r.games) console.log(`${games} games, ${rows} rows, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      feed();
    });
    w.on('error', reject);
    feed();
  })));
  const variant = jobs[0] && jobs[0].variant || a.variant || 'alt-2p', g0 = E.newGame({ seed: 1, variant });
  const names = V.inputNames(g0);
  fs.writeFileSync(a.out + '.json', JSON.stringify({ variant, rows, games, inputs: names, targets: V.targetNames(g0.players.length), meta: META, from: a.games || `fast player, ${a.per || 8} rows a game` }));
  console.log(`DONE ${games} games, ${rows} rows, ${names.length} inputs, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
