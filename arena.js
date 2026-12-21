// Pit agents against each other. node arena.js <games> <budget>
import * as E from './engine.js';
import * as B from './bot.js';

const games = +(process.argv[2] || 10), budget = +(process.argv[3] || 300);
const agents = {
  search: (s, rng, g) => B.searchAction(B.determinize(s, E.currentPlayer(s), rng), { budget, seed: g * 7919 + s.round }).move,
  policy: (s, rng) => B.policyMove(s, rng),
};
const [A, Bn] = (process.argv[4] || 'search,policy').split(',');
let winsA = 0, margin = 0; const t0 = Date.now(); const vps = [];
for (let g = 0; g < games; g++) {
  const off = +(process.argv[5] || 0);
  const s = E.newGame({ seed: 500 + g + off });
  const rng = E.makeRng(900 + g + off);
  const seatA = g % 2; // alternate seats
  while (!s.gameOver) {
    const p = E.currentPlayer(s);
    // Each agent sees a hidden-info view: opponent hand/deck as unknown.
    const view = E.clone(s);
    for (let q = 0; q < 2; q++) if (q !== p) view.players[q].hand = view.players[q].hand.map(() => 'U');
    view.deck = view.deck.map(() => 'U'); view.underTile = view.underTile.map(() => 'U');
    const m = (p === seatA ? agents[A] : agents[Bn])(view, rng, g);
    E.applyMove(s, m, { trust: true });
  }
  const d = s.players[seatA].vp - s.players[1 - seatA].vp;
  if (d > 0) winsA++;
  margin += d; vps.push(s.players[seatA].vp, s.players[1 - seatA].vp);
  process.stdout.write(`g${g}: ${A} ${s.players[seatA].vp} - ${s.players[1 - seatA].vp} ${Bn}\n`);
}
console.log(`${A} won ${winsA}/${games}, avg margin ${(margin / games).toFixed(1)}, avg VP ${(vps.reduce((a, b) => a + b) / vps.length).toFixed(1)}, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
