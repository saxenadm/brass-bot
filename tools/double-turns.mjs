// How often does a player get a double turn (last in a round, first in the next) in heuristic self-play,
// and do double turns go with winning?
import * as E from '../engine.js';
import * as B from '../bot.js';
let games = 0, doubles = 0, winnerMoreDoubles = 0, loserMore = 0, equal = 0, planned = 0, chances = 0;
for (let g = 0; g < 400; g++) {
  const s = E.newGame({ seed: 7000 + g, startPlayer: g % 2 }); const rng = E.makeRng(g);
  const d = [0, 0]; let prevOrder = [...s.turnOrder], key = `${s.era}${s.round}`;
  while (!s.gameOver) {
    E.applyMove(s, B.policyMove(s, rng), { trust: true });
    const k = `${s.era}${s.round}`;
    if (k !== key && !s.gameOver) {
      const last = prevOrder[prevOrder.length - 1];
      if (s.round > 1) { chances++; if (s.turnOrder[0] === last) { d[last]++; doubles++; } }
      prevOrder = [...s.turnOrder]; key = k;
    }
  }
  games++;
  const w = s.players[0].vp > s.players[1].vp ? 0 : s.players[1].vp > s.players[0].vp ? 1 : -1;
  if (w < 0 || d[0] === d[1]) equal++; else if (d[w] > d[1 - w]) winnerMoreDoubles++; else loserMore++;
}
console.log({ games, roundChanges: chances, doubleTurns: doubles, rate: (doubles / chances).toFixed(2), winnerHadMore: winnerMoreDoubles, loserHadMore: loserMore, equalOrTie: equal });
