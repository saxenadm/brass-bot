// Scoring fit (10 Dec): how often does "play the move, then ask the position model" (bot.oneStep) pick the move the
// search chose, compared with quickScore's top move? Held-back seeds (seed % 10 in 0-1), main seat, searched moves.
//   node tools/onestep-agree.mjs --games data/selfplay/full2p-night2.jsonl --model models/full2p-position2.json [--positions 400]
import fs from 'node:fs';
import * as E from '../engine.js';
import * as B from '../bot.js';
import { hiddenView } from './cube-use.mjs';
const a = {};
for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
B.setValueModel(JSON.parse(fs.readFileSync(a.model, 'utf8')));
const lines = fs.readFileSync(a.games, 'utf8').split('\n').filter(Boolean);
const want = +(a.positions || 400), rng = E.makeRng(3);
let n = 0, q = 0, o = 0, oTop4 = 0, both = 0, t = Date.now();
for (const line of lines.slice(1)) {
  if (n >= want) break;
  const g = JSON.parse(line);
  if (![0, 1].includes(g.seed % 10)) continue;
  const s = E.newGame({ seed: g.seed, startPlayer: 0, variant: g.variant || 'alt-2p' }), ex = new Set(g.explored);
  for (let ply = 0; ply < g.moves.length && n < want; ply++) {
    const p = E.currentPlayer(s);
    if (g.other !== p && !ex.has(ply) && g.est[ply] && rng() < 0.15) {
      const v = hiddenView(s, p), key = B.moveKey(g.moves[ply]);
      const ms = E.withCoalMemo(() => B.botMoves(v, E.legalMoves(v, { discard: 'auto', doublePair: 'auto' })));
      if (ms.length > 1) {
        const qs = ms.map((m) => [B.quickScore(v, m), B.moveKey(m)]).sort((x, y) => y[0] - x[0]);
        const os = ms.map((m) => [B.oneStep(v, m, p), B.moveKey(m)]).sort((x, y) => y[0] - x[0]);
        n++; if (qs[0][1] === key) q++; if (os[0][1] === key) o++;
        if (os.slice(0, 4).some((x) => x[1] === key)) oTop4++;
        // a blend: model's best among quickScore's top 12
        const top12 = new Set(qs.slice(0, 12).map((x) => x[1]));
        if (os.find((x) => top12.has(x[1]))[1] === key) both++;
      }
    }
    E.applyMove(s, g.moves[ply], { trust: true });
  }
}
const pc = (x) => (100 * x / n).toFixed(1) + '%';
console.log(`${n} positions: quickScore top = search ${pc(q)}; model one step top = search ${pc(o)} (in its top 4 ${pc(oTop4)}); ` +
  `model's best of quickScore's top 12 = search ${pc(both)}  [${((Date.now() - t) / 1000).toFixed(0)}s]`);
