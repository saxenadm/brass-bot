// Check a collected self-play file: counts, duplicates, every game replayed to its saved scores, collapses.
//   node tools/check-games.mjs data/selfplay/night1.jsonl
import fs from 'node:fs';
import * as E from '../engine.js';
const rows = fs.readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean);
let bad = 0; const G = [];
for (const l of rows) { try { const g = JSON.parse(l); if (g.moves) G.push(g); } catch { bad++; } }
const av = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const vp = G.flatMap((g) => g.vp).sort((a, b) => a - b);
console.log(`${G.length} games, ${new Set(G.map((g) => g.seed)).size} different seeds, ${bad} unreadable lines`);
console.log(`VP mean ${av(vp).toFixed(1)}, range ${vp[0]}-${vp.at(-1)}, 5% ${vp[Math.floor(vp.length * 0.05)]}, median ${vp[vp.length >> 1]}; mean gap ${av(G.map((g) => Math.abs(g.vp[0] - g.vp[1]))).toFixed(1)}`);
for (const t of [20, 40, 60]) console.log(`games with a player under ${t} VP: ${G.filter((g) => Math.min(...g.vp) < t).length}`);
let ok = 0; const fails = [];
for (const g of G) {
  try {
    const s = E.newGame({ seed: g.seed, startPlayer: 0, variant: g.variant || 'alt-2p' });
    for (const m of g.moves) E.applyMove(s, m, { trust: true });
    if (s.gameOver && s.players.every((p, i) => p.vp === g.vp[i])) ok++; else fails.push(g.seed);
  } catch { fails.push(g.seed); }
}
console.log(`replayed to the saved scores: ${ok} of ${G.length}`, fails.slice(0, 10));
