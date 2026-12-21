// For python/check_port.py: replay games and print fingerprints of every position and its legal moves, so the Python
// engine can be compared step by step. Saved games (--games file), or random games of any variant (--random n --variant id).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import * as E from '../engine.js';
import * as D from '../data.js';
const a = {};
for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const canon = (v) => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v));
const sha = (v) => createHash('sha1').update(canon(v)).digest('hex').slice(0, 10);
function trace(head, s, next) {
  const states = [], legal = [], auto = [], moves = [];
  for (let i = 0; !s.gameOver; i++) {
    const all = E.legalMoves(s), m = next(s, i, all);
    states.push(sha(s)); legal.push(sha(all)); auto.push(sha(E.legalMoves(s, { discard: 'auto', doublePair: 'auto' }))); moves.push(m);
    E.applyMove(s, m, { trust: true });
  }
  states.push(sha(s));
  fs.writeSync(1, JSON.stringify({ ...head, moves, states, legal, auto }) + '\n');
}
if (a.data) {
  const maps = Object.fromEntries(['alternate', 'full'].map((k) => [k, { ...D.MAPS[k], tradeIcons: [...D.MAPS[k].tradeIcons].sort(), links: D.MAPS[k].links.map(([x, y, c, r = true]) => [x, y, c, r]) }]));
  const variants = Object.fromEntries(['alt-2p', 'full-2p', 'full-3p', 'full-4p'].map((k) => [k, { ...D.VARIANTS[k], rounds: D.roundsPerEra(D.VARIANTS[k]) }]));
  console.log(JSON.stringify({ tiles: D.TILES, maps, variants }));
} else if (a.games) {
  const G = fs.readFileSync(a.games, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((g) => g.moves);
  for (const g of G.slice(0, +(a.limit || 1e9))) trace({ seed: g.seed, variant: 'alt-2p', start: 0 }, E.newGame({ seed: g.seed, startPlayer: 0 }), (s, i) => g.moves[i]);
} else {
  for (let seed = 1; seed <= +a.random; seed++) {
    const rng = E.makeRng(seed + 5);
    // Random moves, but a random type first: otherwise nearly all are links or builds.
    trace({ seed, variant: a.variant, start: null }, E.newGame({ seed, variant: a.variant }), (s, i, all) => {
      const types = [...new Set(all.map((m) => m.type))].filter((t) => t !== 'pass' || all.every((m) => m.type === 'pass')), t = types[Math.floor(rng() * types.length)], of = all.filter((m) => m.type === t);
      return of[Math.floor(rng() * of.length)];
    });
  }
}
