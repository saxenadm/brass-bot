// How repeatable is the search's choice? The ceiling for fitting quickScore to it (scoring fit, 10 Dec).
// Replays saved self-play games, takes main-seat decisions from held-back seeds (seed % 10 in 0-1) and runs the search
// again with a different random seed, with the settings the games were played with. Reports how often the second run
// picks the saved move, and how often quickScore's top move is the saved move.
//   node tools/search-repeat.mjs --games data/selfplay/full2p-night2.jsonl --positions 150
import fs from 'node:fs';
import * as E from '../engine.js';
import * as B from '../bot.js';
import { hiddenView } from './cube-use.mjs';
const a = {};
for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const lines = fs.readFileSync(a.games, 'utf8').split('\n').filter(Boolean);
const st = JSON.parse(JSON.parse(lines[0]).settings);
if (st.model) B.setValueModel(JSON.parse(fs.readFileSync(st.model, 'utf8')));
Object.assign(B.CONFIG, st.cfg || {});
const want = +(a.positions || 150), rng = E.makeRng(+(a.seed || 5));
let n = 0, same = 0, quick = 0;
for (const line of lines.slice(1)) {
  if (n >= want) break;
  const g = JSON.parse(line);
  if (![0, 1].includes(g.seed % 10)) continue;
  const s = E.newGame({ seed: g.seed, startPlayer: 0, variant: g.variant || 'alt-2p' });
  const ex = new Set(g.explored);
  for (let ply = 0; ply < g.moves.length && n < want; ply++) {
    const p = E.currentPlayer(s);
    if (g.other !== p && !ex.has(ply) && g.est[ply] && rng() < 0.08) {
      const view = hiddenView(s, p), key = B.moveKey(g.moves[ply]);
      const r = B.searchAction(view, { budget: st.budget, seed: 777 + ply + g.seed, objective: s.players.length > 2 ? 'place' : 'lead' });
      const top = E.withCoalMemo(() => B.botMoves(view, E.legalMoves(view, { discard: 'auto', doublePair: 'auto' })).map((m) => [B.quickScore(view, m), m]).sort((x, y) => y[0] - x[0])[0][1]);
      n++; if (B.moveKey(r.move) === key) same++; if (B.moveKey(top) === key) quick++;
    }
    E.applyMove(s, g.moves[ply], { trust: true });
  }
}
console.log(`${st.variant || 'alt-2p'}, ${n} positions: search run again picks the saved move ${(100 * same / n).toFixed(1)}%; quickScore's top move is it ${(100 * quick / n).toFixed(1)}%`);
