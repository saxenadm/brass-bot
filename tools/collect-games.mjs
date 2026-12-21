// Collect self-play games for the position model (2 players, search against itself). Every game is replayable from its
// seed and moves, so the model's inputs can be changed later without playing again.
//
// One JSON line per game: { seed, vp, moves, est, explored, ms }
//   est       for each move, the search's own forecast [mean margin for the mover, simulations], or null. The bar to beat.
//   explored  indices of moves chosen by the fast player instead of the search (--explore, default 5% of moves), so the
//             data also covers positions the search would not enter by itself.
//   alts      (19 Dec) for each searched move, every candidate the search compared: [index in the bot's move list,
//             mean, simulations], index into B.botMoves(E.legalMoves(view, {discard: 'auto', doublePair: 'auto'})) in
//             that order; null for explored and forced moves. Training targets for the learned move scorer.
// Seeds start at 1,000,001, away from those of the strength tests. Running it again with the same --out skips finished
// games. It stops starting games after --hours.
//
//   node tools/collect-games.mjs --out data/selfplay/night1.jsonl [--games 2000] [--hours 10] [--budget 150]
//                                [--explore 0.05] [--seed 1000001] [--threads n] [--cfg '<json>']
//                                [--variant full-2p] [--model models/position1.json] [--other '{"budget":150,"cfg":{"valueTurns":0}}'] [--other-share 0.5]
// --model: position model for the search (with valueTurns in --cfg). --other: in a share of the games (--other-share), one
// seat, alternating, plays with these settings instead, so the data is not only the bot against itself. The line of
// each game says which seat that was ("other").
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as E from '../engine.js';
import * as B from '../bot.js';
import { hiddenView } from './cube-use.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export function playGame(seed, { budget, explore, cfg = null, other = null, otherShare = 0, variant = 'alt-2p' }) {
  const t0 = Date.now(), s = E.newGame({ seed, startPlayer: 0, variant }), rng = E.makeRng(seed * 7919 + 13);
  const oseat = other && E.makeRng(seed * 31 + 7)() < otherShare ? seed % s.players.length : null, base = { ...B.CONFIG, ...(cfg || {}) };
  const moves = [], est = [], explored = [], alts = [];
  while (!s.gameOver) {
    const view = hiddenView(s, E.currentPlayer(s));
    let m, e = null, al = null;
    if (rng() < explore) { m = B.policyMove(view, rng); explored.push(moves.length); }
    else {
      const o = E.currentPlayer(s) === oseat;
      Object.assign(B.CONFIG, base, o ? other.cfg || {} : {});
      // 3-4 players: aim for the highest finishing place (owner, 6 Dec); 2 players: beat the other player.
      const r = B.searchAction(view, { budget: o && other.budget ? other.budget : budget, seed: (seed * 1009 + moves.length) % 2 ** 31, objective: s.players.length > 2 ? 'place' : 'lead' });
      m = r.move;
      if (r.stats[0].n) {
        e = [+r.stats[0].mean.toFixed(2), r.stats[0].n];
        const idx = new Map(E.withCoalMemo(() => B.botMoves(view, E.legalMoves(view, { discard: 'auto', doublePair: 'auto' }))).map((x, i) => [B.moveKey(x), i]));
        al = r.stats.filter((c) => c.n && idx.has(B.moveKey(c.move))).map((c) => [idx.get(B.moveKey(c.move)), +c.mean.toFixed(2), c.n]);
      }
    }
    moves.push(m); est.push(e); alts.push(al);
    E.applyMove(s, m, { trust: true });
  }
  return { seed, ...(variant !== 'alt-2p' ? { variant } : {}), vp: s.players.map((x) => x.vp), moves, est, alts, explored, ms: Date.now() - t0, ...(oseat !== null ? { other: oseat } : {}) };
}

if (!isMainThread && workerData.tool === 'collect-games') {
  if (workerData.cfg) Object.assign(B.CONFIG, workerData.cfg);
  if (workerData.model) B.setValueModel(JSON.parse(fs.readFileSync(path.join(HERE, '..', workerData.model))));
  parentPort.on('message', (seed) => parentPort.postMessage(playGame(seed, workerData)));
} else if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = {};
  for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  if (!a.out) throw new Error('--out <file> is required');
  const cfg = a.cfg ? JSON.parse(a.cfg) : null;
  for (const k of Object.keys(cfg || {})) if (!(k in B.CONFIG)) throw new Error(`unknown CONFIG key "${k}"`);
  const other = a.other ? JSON.parse(a.other) : null;
  for (const k of Object.keys(other?.cfg || {})) if (!(k in B.CONFIG)) throw new Error(`unknown CONFIG key "${k}"`);
  const files = ['engine.js', 'data.js', 'bot.js', 'value.js', ...(a.model ? [a.model] : [])];
  const code = createHash('sha1').update(files.map((f) => fs.readFileSync(path.join(HERE, '..', f))).join('')).digest('hex').slice(0, 12);
  const data = { tool: 'collect-games', ...(a.variant && a.variant !== 'alt-2p' ? { variant: a.variant } : {}), budget: +(a.budget || 150), explore: +(a.explore ?? 0.05), cfg, model: a.model || null, other, otherShare: other ? +(a['other-share'] ?? 0.5) : 0 };
  const settings = JSON.stringify({ ...data, code });
  const done = new Set();
  fs.mkdirSync(path.dirname(a.out), { recursive: true });
  if (fs.existsSync(a.out)) {
    const text = fs.readFileSync(a.out, 'utf8');
    for (const l of text.split('\n')) {
      let g; try { g = JSON.parse(l); } catch { continue; } // blank, or cut off by a crash
      if (g.settings && g.settings !== settings) throw new Error(`${a.out} was made with other settings or code; use a new file`);
      if (g.moves) done.add(g.seed);
    }
    if (text && !text.endsWith('\n')) fs.appendFileSync(a.out, '\n');
  }
  fs.appendFileSync(a.out, JSON.stringify({ settings, started: new Date().toISOString() }) + '\n');
  const first = +(a.seed || 1000001), queue = Array.from({ length: +(a.games || 2000) }, (_, i) => first + i).filter((x) => !done.has(x));
  const t0 = Date.now(), until = t0 + +(a.hours || 10) * 3600e3;
  let n = 0;
  console.log(`${done.size} games already there, up to ${queue.length} to play`);
  await Promise.all(Array.from({ length: Math.min(queue.length, +(a.threads || os.cpus().length)) }, () => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: data });
    const feed = () => { if (queue.length && Date.now() < until) w.postMessage(queue.shift()); else { w.terminate(); resolve(); } };
    w.on('message', (g) => {
      fs.appendFileSync(a.out, JSON.stringify(g) + '\n');
      if (++n % 20 === 0) console.log(`${done.size + n} games, ${(n / ((Date.now() - t0) / 3600e3)).toFixed(0)} an hour`);
      feed();
    });
    w.on('error', reject);
    feed();
  })));
  console.log(`DONE ${done.size + n} games  ${new Date().toISOString()}`);
}
