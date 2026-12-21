// Search bot (seat rotates) vs policy players in 3p/4p Full Map games.
import * as E from '../engine.js';
import * as B from '../bot.js';
const [variant, games, budget] = [process.argv[2], +process.argv[3], +process.argv[4]];
let wins = 0; const res = [];
for (let g = 0; g < games; g++) {
  const s = E.newGame({ seed: 7000 + g, variant }); const rng = E.makeRng(g); const seat = g % s.players.length;
  while (!s.gameOver) {
    const p = E.currentPlayer(s);
    let m;
    if (p === seat) {
      const view = E.clone(s);
      view.players.forEach((pl, q) => { if (q !== p) pl.hand = pl.hand.map(() => 'U'); });
      view.deck = view.deck.map(() => 'U'); view.underTile = view.underTile.map(() => 'U');
      m = B.searchAction(view, { budget, seed: g * 31 + s.round }).move;
    } else m = B.policyMove(s, rng);
    E.applyMove(s, m, { trust: true });
  }
  const vps = s.players.map((x) => x.vp); const best = Math.max(...vps.filter((_, i) => i !== seat));
  if (vps[seat] > best) wins++;
  res.push(`bot ${vps[seat]} vs others ${vps.filter((_, i) => i !== seat).join('/')}`);
  console.log(variant, `g${g}:`, res.at(-1));
}
console.log(variant, `bot won ${wins}/${games}`);
