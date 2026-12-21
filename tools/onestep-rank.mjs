// Rank moves by "play it, then ask the position model" (one step ahead) and by the hand-set quickScore, for the moves
// a game record actually made. Analysis only: no training. Usage:
//   node tools/onestep-rank.mjs fixtures/game6-export.json [seat] [model]
import fs from 'node:fs';
const E = await import('../engine.js'), R = await import('../review.js'), B = await import('../bot.js'), V = await import('../value.js'), X = await import('../describe.js');
const [file, seatArg = '1', modelFile = 'models/position2.json'] = process.argv.slice(2);
const seat = +seatArg, M = JSON.parse(fs.readFileSync(modelFile)), x = JSON.parse(fs.readFileSync(file));
const key = (m) => JSON.stringify({ ...m, cards: undefined, double: undefined });
export function oneStep(s, m, p) { const t = E.clone(s); E.applyMove(t, m, { trust: true }); return t.gameOver ? t.players[p].vp - t.players[1 - p].vp : V.predictMargin(M, t, p); }
const rec = R.recordWithDraws(x), s = E.clone(x.initial);
const rows = [];
for (const r of rec) {
  if (r.draw) { R.fillHand(s, r.p, r.draw); continue; }
  if (r.p === seat) {
    const seen = new Set(), ms = B.botMoves(s, E.legalMoves(s)).filter((m) => { const k = key(m); if (seen.has(k)) return false; seen.add(k); return true; });
    const q = ms.map((m) => B.quickScore(s, m)), v = ms.map((m) => oneStep(s, m, seat));
    const i = ms.findIndex((m) => key(m) === key(r.move));
    const rank = (arr) => (i < 0 ? null : 1 + arr.filter((z) => z > arr[i]).length);
    const best = v.indexOf(Math.max(...v));
    rows.push({ when: s.era[0] + s.round, move: X.describeMove(s, r.move, x.names).title, n: ms.length, quick: rank(q), model: rank(v), modelTop: X.describeMove(s, ms[best], x.names).title });
  }
  E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
}
for (const o of rows) console.log(`${o.when.padEnd(4)} ${o.move.padEnd(48)} of ${String(o.n).padStart(3)}: quickScore rank ${String(o.quick ?? '-').padStart(3)}, model rank ${String(o.model ?? '-').padStart(3)} | model's top: ${o.modelTop}`);
const ok = rows.filter((o) => o.quick);
const top = (f, k) => ok.filter((o) => o[f] <= k).length;
console.log(`\n${ok.length} moves found in the list. In the top 12: quickScore ${top('quick', 12)}, model ${top('model', 12)}. Top 1: quickScore ${top('quick', 1)}, model ${top('model', 1)}.`);
