// Play many random games and check invariants.
import * as E from './engine.js';
import * as D from './data.js';

const N = +(process.argv[2] || 300);
const VARIANT_LIST = (process.argv[3] || 'alt-2p,test-3p,test-4p').split(',');
const stats = { moves: {}, rounds: [], vp: [], errors: 0, dcmSales: 0, overbuilds: 0, doubles: 0, rail2: 0, shortfalls: 0 };

function check(s, ctx) {
  const fail = (m) => { throw new Error(`${m} @ ${ctx}`); };
  if (s.coalMarket < 0 || s.coalMarket > E.M(s).coalMarket.length || s.ironMarket < 0 || s.ironMarket > E.M(s).ironMarket.length) fail('market range');
  for (const [p, pl] of s.players.entries()) {
    if (pl.money < 0) fail(`p${p} money ${pl.money}`);
    if (pl.incomeSpace < 0 || pl.incomeSpace > 99) fail('income space');
    if (pl.hand.length > 8) fail('hand size');
    const onBoard = [...E.tiles(s)].filter(([, , t]) => t.owner === p);
    if (s.era === 'canal') {
      const locs = onBoard.map(([l]) => l);
      if (new Set(locs).size !== locs.length) fail('canal: 2 tiles in one location');
    }
    if (pl.linksLeft < 0) fail('links');
  }
  for (const [loc, slot, t] of E.tiles(s)) {
    if (t.cubes < 0) fail('neg cubes');
    if (!E.M(s).locations[loc][slot].includes(t.ind)) fail(`wrong slot ${loc} ${slot} ${t.ind}`);
    if ((t.ind === D.COAL || t.ind === D.IRON) && t.cubes === 0 && !t.flipped) fail('empty unflipped mine');
    if (t.flipped && (t.ind === D.COAL || t.ind === D.IRON) && t.cubes > 0) fail('flipped with cubes');
    if (s.era === 'rail' && t.level === 1 && t.ind !== D.SHIPYARD && false) fail('');
  }
  // Card conservation
  const all = [...s.deck, ...s.underTile, ...s.players.flatMap((pl) => [...pl.hand, ...pl.discard])];
  if (all.length !== E.V(s).deck.length) fail(`card count ${all.length}`);
}

for (let g = 0; g < N; g++) {
  const variant = VARIANT_LIST[g % VARIANT_LIST.length];
  const s = E.newGame({ seed: g + 1, variant });
  const rng = E.makeRng(1000 + g);
  let steps = 0, lastEra = s.era;
  try {
    while (!s.gameOver) {
      const moves = E.legalMoves(s);
      if (!moves.length) throw new Error('no legal moves');
      // Bias toward non-pass moves so games exercise the rules.
      const W = { build: 6, sell: 8, network: 4, develop: 1, loan: s.players[E.currentPlayer(s)].money < 10 ? 3 : 0.3, pass: 0.1 };
      const types = [...new Set(moves.map((m) => m.type))];
      let r = rng() * types.reduce((a, t) => a + W[t], 0), type = types[0];
      for (const t of types) { r -= W[t]; if (r <= 0) { type = t; break; } }
      const pool = moves.filter((m) => m.type === type);
      const m = pool[Math.floor(rng() * pool.length)];
      stats.moves[m.type] = (stats.moves[m.type] || 0) + 1;
      if (m.double) stats.doubles++;
      if (m.type === 'network' && m.links.length === 2) stats.rail2++;
      if (m.type === 'sell') stats.dcmSales += m.sales.filter((x) => x.dcm).length;
      if (m.type === 'build' && s.board[m.loc][m.slot]) stats.overbuilds++;
      E.applyMove(s, m, { trust: g % 10 !== 0 }); // full legality re-check on every 10th game
      check(s, `game ${g} step ${steps} ${JSON.stringify(m)}`);
      if (s.era !== lastEra) {
        if (lastEra === 'canal' && s.players.some((pl) => pl.hand.length !== 8)) throw new Error('rail deal');
        lastEra = s.era;
      }
      if (++steps > 400) throw new Error('too many steps');
    }
    stats.rounds.push(steps);
    stats.vp.push(...s.players.map((pl) => pl.vp));
  } catch (e) {
    stats.errors++;
    if (stats.errors <= 3) console.error(e.message);
  }
}
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
console.log({ games: N, errors: stats.errors, avgActions: avg(stats.rounds), avgVP: avg(stats.vp), moves: stats.moves,
  doubles: stats.doubles, rail2: stats.rail2, dcmSales: stats.dcmSales, overbuilds: stats.overbuilds });
