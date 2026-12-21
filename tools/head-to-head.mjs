// New bot (export) vs original v1 bot (/home/claude/brass), paired seeds with swapped seats.
import * as E from '../engine.js';
import * as Bnew from '../bot.js';
import * as Bold from '../baseline/bot.js';
const [from, to] = process.argv.slice(2).map(Number);
for (let k = from; k < to; k++) {
  for (const newSeat of [0, 1]) {
    const s = E.newGame({ seed: 2000 + k, startPlayer: 0 });
    const rng = E.makeRng(3000 + k);
    while (!s.gameOver) {
      const p = E.currentPlayer(s);
      const view = E.clone(s);
      view.players[1 - p].hand = view.players[1 - p].hand.map(() => 'U');
      view.deck = view.deck.map(() => 'U'); view.underTile = view.underTile.map(() => 'U');
      const bot = p === newSeat ? Bnew : Bold;
      const m = bot.searchAction(Bnew.determinize(view, p, rng), { budget: 150, seed: k * 7919 + s.round * 31 + s.turnIdx }).move;
      E.applyMove(s, m, { trust: true });
    }
    console.log(JSON.stringify({ deal: k, newSeat, newVP: s.players[newSeat].vp, oldVP: s.players[1 - newSeat].vp }));
  }
}
