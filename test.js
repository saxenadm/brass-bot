// Targeted rule tests. Run: node test.js
import assert from 'node:assert/strict';
import * as E from './engine.js';
import * as D from './data.js';
import * as V from './value.js';

let passed = 0;
// Tests built from the owner's own games skip themselves when fixtures/ is absent (the public repository leaves the
// owner's game records out).
class Skip extends Error {}
let skipped = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { if (e instanceof Skip) { skipped++; return; } console.error(`FAIL ${name}: ${e.message}`); process.exitCode = 1; } };
const fixtureText = (f) => { const u = new URL('./fixtures/' + f, import.meta.url); if (!fs.existsSync(u)) throw new Skip(f); return fs.readFileSync(u, 'utf8'); };
const fixture = (f) => JSON.parse(fixtureText(f));

// A fresh game where player 0 moves first, with a chosen hand.
function game(hand0 = ['I:cotton', 'I:coal', 'L:Manchester', 'L:Wigan', 'I:port', 'L:Preston', 'I:iron', 'L:Liverpool']) {
  const s = E.newGame({ seed: 7, startPlayer: 0 });
  s.players[0].hand = [...hand0];
  return s;
}
const place = (s, loc, slot, owner, ind, level, extra = {}) => {
  E.setTile(s, loc, slot, { owner, ind, level, flipped: false, cubes: D.TILES[ind][level].cubes, ...extra });
};
const linkIdx = (a, b) => D.LINKS.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));
const has = (moves, pred) => moves.some(pred);

test('income track mapping', () => {
  assert.equal(E.incomeLevel(10), 0);
  assert.equal(E.incomeLevel(0), -10);
  assert.equal(E.incomeLevel(11), 1); assert.equal(E.incomeLevel(12), 1); assert.equal(E.incomeLevel(13), 2);
  assert.equal(E.incomeLevel(30), 10); assert.equal(E.incomeLevel(31), 11); assert.equal(E.incomeLevel(60), 20);
  assert.equal(E.incomeLevel(61), 21); assert.equal(E.incomeLevel(99), 30);
  for (let l = -10; l <= 30; l++) assert.equal(E.incomeLevel(E.topSpaceOfLevel(l)), l);
});

test('loan moves marker to top of level k lower', () => {
  const s = game();
  s.players[0].incomeSpace = 15; // level 3
  E.applyMove(s, { type: 'loan', cards: ['I:cotton'], amount: 20 });
  assert.equal(s.players[0].incomeSpace, E.topSpaceOfLevel(1));
  assert.equal(s.players[0].money, 45);
});

test('first canal round: one action each', () => {
  const s = game();
  E.applyMove(s, { type: 'pass', cards: ['I:cotton'] });
  assert.equal(E.currentPlayer(s), 1);
  assert.equal(s.players[0].hand.length, 8);
});

test('coal market: building a coal mine away from trade sells nothing', () => {
  const s = game();
  s.coalMarket = 2;
  E.applyMove(s, { type: 'build', cards: ['L:Wigan'], loc: 'Wigan', slot: 0, ind: 'coal' });
  const t = s.board.Wigan[0];
  assert.equal(t.cubes, 2);
  assert.equal(s.coalMarket, 2);
});

test('coal market: mine connected to a port sells most expensive spaces first', () => {
  const s = game();
  s.coalMarket = 2; // spaces £4,£4 filled; empty: £3,£3,£2,£2
  place(s, 'Liverpool', 0, 1, 'port', 1);
  s.links[linkIdx('Wigan', 'Liverpool')] = { owner: 1, kind: 'canal' };
  E.applyMove(s, { type: 'build', cards: ['L:Wigan'], loc: 'Wigan', slot: 0, ind: 'coal' });
  assert.equal(s.coalMarket, 4);
  assert.equal(s.players[0].money, 25 - 5 + 3 + 3);
  assert.ok(s.board.Wigan[0].flipped);
  assert.equal(E.incomeLevel(s.players[0].incomeSpace), 2); // +4 spaces from level 0
});

test('cotton II needs coal: unconnected and no market access -> illegal', () => {
  const s = game();
  s.players[0].mat.cotton[1] = 0; // next mill is level II
  const ms = E.legalMoves(s);
  assert.ok(!has(ms, (m) => m.type === 'build' && m.ind === 'cotton'));
});

test('cotton II buys market coal via a port in the same location (Lancaster)', () => {
  const s = game(['L:Lancaster', 'I:coal', 'I:coal', 'I:coal', 'I:coal', 'I:coal', 'I:coal', 'I:coal']);
  s.players[0].mat.cotton[1] = 0;
  place(s, 'Lancaster', 0, 1, 'port', 1);
  const ms = E.legalMoves(s);
  assert.ok(has(ms, (m) => m.type === 'build' && m.ind === 'cotton' && m.loc === 'Lancaster' && m.slot === 1));
  E.applyMove(s, { type: 'build', cards: ['L:Lancaster'], loc: 'Lancaster', slot: 1, ind: 'cotton' });
  assert.equal(s.players[0].money, 25 - 14 - 2);
  assert.equal(s.coalMarket, 5);
});

test('canal era: max one own tile per location', () => {
  const s = game();
  place(s, 'Manchester', 0, 0, 'cotton', 1);
  const ms = E.legalMoves(s);
  assert.ok(!has(ms, (m) => m.type === 'build' && m.loc === 'Manchester' && m.slot !== 0));
});

test('single-icon space must be used before a mixed one (Lancaster port)', () => {
  const s = game(['L:Lancaster', 'I:coal', 'I:coal', 'I:coal', 'I:coal', 'I:coal', 'I:coal', 'I:coal']);
  const ms = E.legalMoves(s).filter((m) => m.type === 'build' && m.ind === 'port' && m.loc === 'Lancaster');
  assert.deepEqual(ms.map((m) => m.slot), [0]);
});

test('industry card: network only once you have presence', () => {
  const s = game(['I:cotton', 'I:cotton', 'I:cotton', 'I:cotton', 'I:cotton', 'I:cotton', 'I:cotton', 'I:cotton']);
  let ms = E.legalMoves(s).filter((m) => m.type === 'build');
  assert.ok(ms.length > 5); // anywhere with a cotton space
  place(s, 'Colne', 0, 0, 'cotton', 1);
  s.players[0].mat.cotton[1] = 2;
  ms = E.legalMoves(s).filter((m) => m.type === 'build' && !m.double);
  assert.ok(ms.every((m) => m.loc === 'Colne'));
});

test('shipyard 0 cannot be built; shipyard I canal only; shipyard II rail only', () => {
  const s = game(['L:Liverpool', 'L:Liverpool', 'L:Liverpool', 'L:Liverpool', 'L:Liverpool', 'L:Liverpool', 'L:Liverpool', 'L:Liverpool']);
  s.players[0].money = 100;
  assert.equal(E.buildSlots(s, 0, 'Liverpool', 'shipyard').length, 0);
  s.players[0].mat.shipyard[0] = 0;
  assert.equal(E.buildSlots(s, 0, 'Liverpool', 'shipyard').length, 1);
  s.players[0].mat.shipyard[1] = 0;
  assert.equal(E.buildSlots(s, 0, 'Liverpool', 'shipyard').length, 0);
  s.era = 'rail';
  assert.equal(E.buildSlots(s, 0, 'Liverpool', 'shipyard').length, 1);
});

test('rail era: level I tiles cannot be built', () => {
  const s = game();
  s.era = 'rail';
  assert.equal(E.buildSlots(s, 0, 'Wigan', 'coal').length, 0);
  s.players[0].mat.coal[1] = 0;
  assert.equal(E.buildSlots(s, 0, 'Wigan', 'coal').length, 1);
});

test('overbuild opponent coal mine only when no coal anywhere', () => {
  const s = game();
  s.era = 'rail';
  s.players[0].mat.coal[1] = 0;
  place(s, 'Wigan', 0, 1, 'coal', 1, { cubes: 1 });
  place(s, 'Wigan', 1, 1, 'coal', 1, { cubes: 1 });
  assert.deepEqual(E.buildSlots(s, 0, 'Wigan', 'coal'), []);
  s.board.Wigan[0].cubes = 0; s.board.Wigan[0].flipped = true;
  s.board.Wigan[1].cubes = 0; s.board.Wigan[1].flipped = true;
  assert.deepEqual(E.buildSlots(s, 0, 'Wigan', 'coal'), []); // market still has coal
  s.coalMarket = 0;
  assert.deepEqual(E.buildSlots(s, 0, 'Wigan', 'coal'), [0, 1]);
});

test('sell to Distant Cotton Market: income from track, ends at X', () => {
  const s = game();
  place(s, 'Colne', 0, 0, 'cotton', 1);
  place(s, 'Colne', 1, 0, 'cotton', 1);
  s.links[linkIdx('Colne', 'Yorkshire')] = { owner: 0, kind: 'canal' };
  const sales = [{ mill: ['Colne', 0], dcm: true }, { mill: ['Colne', 1], dcm: true }];
  const r = E.applyMove(s, { type: 'sell', cards: ['I:cotton'], sales }, { trust: true, dcmTiles: [-2, -4] });
  // -2: pos 2 (+2) & flip (+5);  -4: pos 6 -> +0, flip (+5)
  assert.deepEqual(r.dcm, [-2, -4]);
  assert.equal(s.dcm.pos, 6);
  assert.equal(s.players[0].incomeSpace, 10 + 2 + 5 + 0 + 5);
  assert.ok(s.board.Colne[0].flipped && s.board.Colne[1].flipped);
});

test('DCM reaching X ends the sale without flipping', () => {
  const s = game();
  place(s, 'Colne', 0, 0, 'cotton', 1);
  s.links[linkIdx('Colne', 'Yorkshire')] = { owner: 0, kind: 'canal' };
  s.dcm.pos = 6;
  E.applyMove(s, { type: 'sell', cards: ['I:cotton'], sales: [{ mill: ['Colne', 0], dcm: true }] }, { trust: true, dcmTiles: [-3] });
  assert.equal(s.dcm.pos, D.DCM_X);
  assert.ok(!s.board.Colne[0].flipped);
  assert.equal(s.players[0].incomeSpace, 10);
});

test('selling to an opponent port flips it and raises their income', () => {
  const s = game();
  place(s, 'Preston', 0, 0, 'cotton', 1);
  place(s, 'Preston', 2, 1, 'port', 1);
  const ms = E.legalMoves(s).filter((m) => m.type === 'sell');
  assert.ok(ms.length >= 1);
  E.applyMove(s, { type: 'sell', cards: ['I:cotton'], sales: [{ mill: ['Preston', 0], port: ['Preston', 2] }] });
  assert.ok(s.board.Preston[2].flipped);
  assert.equal(s.players[1].incomeSpace, 13);
  assert.equal(s.players[0].incomeSpace, 15);
});

test('rail link needs coal connected after placement', () => {
  const s = game();
  s.era = 'rail'; s.actionsLeft = 2;
  s.coalMarket = 0;
  place(s, 'Colne', 0, 0, 'cotton', 2);
  let ms = E.legalMoves(s).filter((m) => m.type === 'network');
  // Colne–Yorkshire reaches a trade icon -> market coal at £5. Colne–Burnley has no coal source.
  assert.ok(has(ms, (m) => m.links.length === 1 && m.links[0] === linkIdx('Colne', 'Yorkshire')));
  assert.ok(!has(ms, (m) => m.links.length === 1 && m.links[0] === linkIdx('Burnley', 'Colne')));
  place(s, 'Burnley', 0, 1, 'coal', 2, { cubes: 3 });
  ms = E.legalMoves(s).filter((m) => m.type === 'network');
  assert.ok(has(ms, (m) => m.links.length === 1 && m.links[0] === linkIdx('Burnley', 'Colne')));
});

test('turn order: least spent goes first, ties keep order', () => {
  const s = game();
  s.round = 2; s.actionsLeft = 2;
  s.players[0].spent = 10; s.players[1].spent = 3;
  E.applyMove(s, { type: 'pass', cards: ['I:cotton'] });
  E.applyMove(s, { type: 'pass', cards: ['I:coal'] });
  s.players[1].hand = ['I:port', 'I:port'];
  s.players[1].spent = 3;
  E.applyMove(s, { type: 'pass', cards: ['I:port'] });
  E.applyMove(s, { type: 'pass', cards: ['I:port'] });
  assert.deepEqual(s.turnOrder, [1, 0]);
});

test('rail loans stop when the Deck tile is passed: 2p rounds 1-6, 3p 1-5, 4p 1-4', () => {
  for (const [variant, lastLoanRound] of [['alt-2p', 6], ['test-3p', 5], ['test-4p', 4]]) {
    const s = E.newGame({ seed: 11, variant });
    const rng = E.makeRng(3);
    let last = 0;
    while (!s.gameOver) {
      if (s.era === 'rail' && E.loansAllowed(s)) last = Math.max(last, s.round);
      const ms = E.legalMoves(s, { discard: 'auto' });
      E.applyMove(s, ms[Math.floor(rng() * ms.length)], { trust: true });
    }
    assert.equal(last, lastLoanRound, variant);
  }
});

test('end of canal era: link scoring, level 1 removed, fresh hands', () => {
  const s = game();
  place(s, 'Colne', 0, 0, 'cotton', 1, { flipped: true });
  place(s, 'Colne', 1, 1, 'cotton', 2, { flipped: true });
  s.links[linkIdx('Colne', 'Yorkshire')] = { owner: 0, kind: 'canal' };
  // fast-forward to the last action of the era
  s.deck = []; s.round = 10; s.actionsLeft = 2; s.turnIdx = 1; s.turnOrder = [1, 0];
  s.players[1].hand = []; s.players[0].hand = ['I:cotton', 'I:coal'];
  s.players[0].discard = []; s.players[1].discard = D.fullDeck().slice(0, 38 - s.underTile.length);
  E.applyMove(s, { type: 'pass', cards: ['I:cotton'] });
  E.applyMove(s, { type: 'pass', cards: ['I:coal'] });
  // link: Colne (2 flipped) + Yorkshire (2) = 4; tiles: 5 for p0, 5 for p1
  assert.equal(s.players[0].vp, 4 + 5);
  assert.equal(s.players[1].vp, 5);
  assert.equal(s.era, 'rail');
  assert.equal(s.board.Colne[0], null);
  assert.ok(s.board.Colne[1]);
  assert.ok(s.players.every((pl) => pl.hand.length === 8));
  assert.equal(s.deck.length, 24);
});

test('14 link tiles per player: none left -> no network; 1 left -> no double rail', () => {
  const s = game();
  place(s, 'Preston', 0, 0, 'cotton', 1);
  s.players[0].linksLeft = 0;
  assert.ok(!has(E.legalMoves(s), (m) => m.type === 'network'));
  s.era = 'rail'; s.actionsLeft = 2; s.players[0].money = 100;
  place(s, 'Preston', 2, 0, 'port', 2); // gives market coal access
  s.players[0].linksLeft = 1;
  const ms = E.legalMoves(s).filter((m) => m.type === 'network');
  assert.ok(ms.length > 0 && ms.every((m) => m.links.length === 1));
  s.players[0].linksLeft = 2;
  assert.ok(has(E.legalMoves(s), (m) => m.type === 'network' && m.links.length === 2));
});

test('links reset to 14 at the start of the Rail Era', () => {
  const s = game();
  s.players[0].linksLeft = 3; s.players[1].linksLeft = 9;
  s.deck = []; s.round = 10; s.actionsLeft = 2; s.turnIdx = 1; s.turnOrder = [1, 0];
  s.players[1].hand = []; s.players[0].hand = ['I:cotton', 'I:coal'];
  s.players[0].discard = []; s.players[1].discard = D.fullDeck().slice(0, 38 - s.underTile.length);
  E.applyMove(s, { type: 'pass', cards: ['I:cotton'] });
  E.applyMove(s, { type: 'pass', cards: ['I:coal'] });
  assert.equal(s.era, 'rail');
  assert.deepEqual(s.players.map((p) => p.linksLeft), [14, 14]);
});

test('overbuild opponent iron works only when no iron on board or market', () => {
  const s = game();
  s.players[0].money = 100;
  s.players[0].mat.iron[1] = 0; // next is Iron Works II
  place(s, 'Bolton', 2, 1, 'iron', 1, { cubes: 0, flipped: true });
  assert.deepEqual(E.buildSlots(s, 0, 'Bolton', 'iron'), []); // iron market still has cubes
  s.ironMarket = 0;
  assert.deepEqual(E.buildSlots(s, 0, 'Bolton', 'iron'), [2]);
  place(s, 'Manchester', 3, 0, 'iron', 2, { cubes: 1 }); // any iron anywhere blocks it again
  assert.deepEqual(E.buildSlots(s, 0, 'Bolton', 'iron'), []);
});

test('cannot overbuild opponent cotton mills or ports', () => {
  const s = game();
  s.players[0].mat.cotton[1] = 0;
  place(s, 'Colne', 0, 1, 'cotton', 1);
  place(s, 'Colne', 1, 1, 'cotton', 1);
  assert.deepEqual(E.buildSlots(s, 0, 'Colne', 'cotton'), []);
});

test('shipyard flips as soon as it is built: income and VP, no sale needed', () => {
  const s = game(['L:Liverpool', 'I:coal', 'I:coal', 'I:coal', 'I:coal', 'I:coal', 'I:coal', 'I:coal']);
  s.players[0].mat.shipyard[0] = 0;
  place(s, 'Liverpool', 0, 1, 'port', 1); // market access for coal
  E.applyMove(s, { type: 'build', cards: ['L:Liverpool'], loc: 'Liverpool', slot: 2, ind: 'shipyard' });
  const t = s.board.Liverpool[2];
  assert.ok(t.flipped);
  assert.equal(s.players[0].incomeSpace, 10 + 2);
  assert.equal(s.players[0].money, 25 - 16 - 2 - 2); // tile + market coal £2 + market iron £2
});

// ---- Bot behaviour (owner feedback) ----
import * as B from './bot.js';
import * as SNAP from './snapshots/bot-2026-12-10.js'; // quickScore before the 10 Dec split into parts
import fs from 'node:fs';
const FB1 = 'feedback-game1-canal-r3.json';

test('game 1, canal round 3 (owner flag): only the £30 loan is offered; pass stays available for the search to weigh', () => {
  const fb1 = fixture(FB1);
  const ms = B.botMoves(fb1, E.legalMoves(fb1, { discard: 'auto' }));
  assert.deepEqual(ms.filter((m) => m.type === 'loan').map((m) => m.amount), [30]);
  assert.ok(!ms.some((m) => ['build', 'sell', 'network'].includes(m.type)));
  assert.ok(ms.some((m) => m.type === 'pass')); // item 5: loan vs pass is the search's call
  for (const seed of [1, 2, 3]) {
    const r = B.searchAction(fb1, { budget: 60, seed });
    assert.ok(!(r.move.type === 'loan' && r.move.amount !== 30));
  }
});

test('no-pass rule: late Rail always allows pass; a loan alone no longer forbids it (item 5)', () => {
  const s = game();
  s.era = 'rail'; s.round = 9; s.actionsLeft = 2;
  assert.ok(B.botMoves(s, E.legalMoves(s)).some((m) => m.type === 'pass'));
  s.round = 6; s.players[0].money = 0;
  const legal = E.legalMoves(s, { discard: 'auto' });
  const productive = legal.some((m) => ['build', 'sell', 'network'].includes(m.type));
  const old = B.CONFIG.loanVsPass;
  try {
    B.CONFIG.loanVsPass = false;
    assert.ok(!B.botMoves(s, legal).some((m) => m.type === 'pass')); // old rule: the loan forbids passing
    B.CONFIG.loanVsPass = true;
    assert.equal(B.botMoves(s, legal).some((m) => m.type === 'pass'), !productive);
  } finally { B.CONFIG.loanVsPass = old; }
});

test('bot loans: £30 when short of cash; floor at income -6; none while holding £20+', () => {
  const s = game();
  const loans = () => B.botMoves(s, E.legalMoves(s, { discard: 'auto' })).filter((m) => m.type === 'loan').map((m) => m.amount);
  s.players[0].money = 5;
  s.players[0].incomeSpace = E.topSpaceOfLevel(0);
  assert.deepEqual(loans(), [30]);
  s.players[0].incomeSpace = E.topSpaceOfLevel(-3);
  assert.deepEqual(loans(), [30]); // can still escape a hole
  s.players[0].incomeSpace = E.topSpaceOfLevel(-4);
  assert.deepEqual(loans(), [20]);
  s.players[0].incomeSpace = E.topSpaceOfLevel(-6);
  assert.deepEqual(loans(), []);
  s.players[0].incomeSpace = E.topSpaceOfLevel(0); s.players[0].money = 23;
  assert.deepEqual(loans(), []);
});

// ---- Game review ----
import * as R from './review.js';
test('review: recorded live game replays exactly and scores add up', () => {
  for (let g = 0; g < 6; g++) {
    const rng = E.makeRng(50 + g);
    const truth = E.newGame({ seed: 900 + g, startPlayer: g % 2 });
    const initial = E.clone(truth); initial.live = true;
    initial.players[1].hand = initial.players[1].hand.map(() => 'U');
    initial.deck = initial.deck.map(() => 'U'); initial.underTile = initial.underTile.map(() => 'U');
    const record = [];
    while (!truth.gameOver) {
      const p = E.currentPlayer(truth);
      const m = B.policyMove(truth, rng);
      const r = E.applyMove(truth, m, { trust: true });
      record.push({ p, move: m, dcm: r.dcm || [], ...(p === 0 ? { bot: { alts: [{ title: 'x', n: 1, mean: 0 }] } } : {}) });
    }
    const rv = R.replayRecord(initial, record, ['Bot', 'You']);
    assert.deepEqual(rv.state.board, truth.board);
    assert.deepEqual(rv.state.players.map((x) => x.vp), truth.players.map((x) => x.vp));
    const sm = R.summarize(rv, ['Bot', 'You']);
    for (const [p, row] of sm.table.entries()) {
      assert.equal(row.canalLinks + row.canalTiles + row.railLinks + row.railTiles + row.money + row.shortfall, truth.players[p].vp, `breakdown adds up (game ${g}, p${p})`);
      assert.ok(row.shortfall <= 0);
    }
    assert.equal(rv.rounds.length, 20);
  }
});

test('review: legacy text-log export of game 1 rebuilds to the exported final state', () => {
  const exp = fixture('game1-export.json');
  const lg = R.fromLegacyExport(exp);
  assert.ok(lg.verified);
  const sm = R.summarize(R.replayRecord(lg.initial, lg.record, ['Bot', 'You']), ['Bot', 'You']);
  assert.deepEqual(sm.table.map((t) => [t.canalLinks, t.canalTiles, t.railLinks, t.railTiles, t.total]), [[9, 28, 62, 67, 166], [14, 23, 31, 81, 149]]);
});

test('Full Map: canal-only line is never offered as rail; 3p/4p decks give 9/8 rounds', () => {
  const s = E.newGame({ seed: 3, variant: 'test-full-4p' });
  const i = E.M(s).links.findIndex((l) => l[3] === false);
  s.era = 'rail'; s.actionsLeft = 2; s.players[0].money = 100;
  E.setTile(s, 'Liverpool', 0, { owner: s.turnOrder[0], ind: 'port', level: 2, flipped: false, cubes: 0 });
  const ms = E.legalMoves(s, { discard: 'auto' }).filter((m) => m.type === 'network');
  assert.ok(ms.length > 0 && !ms.some((m) => m.links.includes(i)));
  assert.deepEqual(D.roundsPerEra(D.VARIANTS['full-3p']), { canal: 9, rail: 9 });
  assert.deepEqual(D.roundsPerEra(D.VARIANTS['full-4p']), { canal: 8, rail: 8 });
  for (const [v, n] of [['full-2p', 8], ['full-3p', 10], ['full-4p', 12]]) assert.equal(E.newGame({ seed: 1, variant: v }).dcm.pile.length, n);
  assert.deepEqual([...D.VARIANTS['full-2p'].dcmTiles].sort(), [-1, -2, -2, -2, -3, -3, -3, -4].sort());
});

test('bot objectives: lead vs own VP', () => {
  const s = E.newGame({ seed: 1, variant: 'test-3p' });
  s.players[0].vp = 100; s.players[1].vp = 120; s.players[2].vp = 90;
  assert.ok(Math.abs(B.outcome(s, 0, 'lead') - (100 - 120)) < 0.5);
  assert.ok(Math.abs(B.outcome(s, 0, 'vp') - 100) < 0.5);
  assert.equal(B.outcome(s, 0, 'match'), -20);
  assert.equal(B.outcome(s, 1, 'match'), -20); // 20 ahead is as bad as 20 behind
});

test('Roxley 2-player variant: Full Map, £30, 40 cards, 10 rounds, no Cotton Mill cards', () => {
  const v = D.VARIANTS['full-2p'];
  assert.equal(v.deck.length, 40);
  assert.deepEqual(D.roundsPerEra(v), { canal: 10, rail: 10 });
  assert.ok(!v.deck.includes('I:cotton') && !v.deck.some((c) => ['L:Burnley', 'L:Colne', 'L:Lancaster', 'L:Blackburn', 'L:Fleetwood', 'L:Barrow-in-Furness'].includes(c)));
  const s = E.newGame({ seed: 2, variant: 'full-2p' });
  assert.equal(s.map, 'full');
  assert.ok(s.players.every((p) => p.money === 30));
  // Removed-card locations can still be built in: with nothing on the board an industry card builds anywhere
  s.players[s.turnOrder[0]].hand = ['I:coal', ...s.players[s.turnOrder[0]].hand.slice(1)];
  assert.ok(E.legalMoves(s).some((m) => m.type === 'build' && m.loc === 'Burnley'));
});

// ---- Test harness statistics ----
const H = await import('./tools/harness.mjs');
test('harness: paired mirror games give zero difference; SPRT separates clear cases', () => {
  const games = [];
  for (let d = 0; d < 50; d++) { games.push({ deal: d, seatA: 0, n: 2, vp: [100, 90], margin: 10, score: 1 }); games.push({ deal: d, seatA: 1, n: 2, vp: [100, 90], margin: -10, score: 0 }); }
  const r = H.summarize(games);
  assert.equal(r.deals, 50); assert.equal(r.score, 0.5); assert.equal(r.margin, 0);
  const strong = Array.from({ length: 200 }, (_, i) => (i % 10 < 7 ? 1 : i % 10 < 8 ? 0.5 : 0));
  assert.match(H.sprt(strong, 0, 10).result, /H1/);
  const weak = Array.from({ length: 400 }, (_, i) => (i % 2 ? 0.55 : 0.45) - 0.02);
  assert.match(H.sprt(weak, 0, 10).result, /H0/);
});


test('record draw entries: rebuilt from the log for old exports, replay fills the bot hand (item 7)', () => {
  const exp = fixture('game2-canal-export.json');
  const rec = R.recordWithDraws(exp);
  const draws = rec.filter((r) => r.draw);
  assert.ok(draws.length >= 3);
  assert.equal(rec.length - draws.length, exp.record.length);
  assert.equal(R.recordWithDraws({ ...exp, record: rec }), rec); // already has draws: unchanged
  // Every bot decision is made with a fully known hand.
  const s = E.clone(exp.initial);
  for (const r of rec) {
    if (r.draw) { R.fillHand(s, r.p, r.draw); continue; }
    if (r.p === 0) assert.ok(!s.players[0].hand.includes('U'), `${s.era} ${s.round}`);
    E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
  }
  const a = R.replayRecord(exp.initial, rec, ['Bot', 'You']).state, b = R.replayRecord(exp.initial, exp.record, ['Bot', 'You']).state;
  assert.deepEqual(a.board, b.board);
  assert.ok(!a.players[0].hand.includes('U') || a.players[0].hand.every((c) => c === 'U' || c));
});

test('game 4 (online, 2 Dec): every move is legal and the replay ends exactly as on the site, 149-123', () => {
  const exp = fixture('game4-online.json');
  const s = E.clone(exp.initial);
  let moves = 0;
  for (const r of exp.record) {
    if (r.draw) { R.fillHand(s, r.p, r.draw); continue; }
    assert.equal(E.currentPlayer(s), r.p);
    if (r.p === 0) assert.ok(!s.players[0].hand.includes('U')); // the bot always knew its hand
    assert.ok(E.isLegal(s, r.move), `${s.era} ${s.round}: ${JSON.stringify(r.move)}`);
    E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
    moves++;
  }
  assert.equal(moves, 76);
  assert.ok(s.gameOver);
  assert.deepEqual(s.players.map((x) => x.vp), [149, 123]); // BoardGameArena's final score
  assert.deepEqual(s, exp.game);
  const t = R.summarize(R.replayRecord(exp.initial, exp.record, exp.names), exp.names).table;
  assert.deepEqual(t.map((x) => [x.canalLinks, x.canalTiles, x.railLinks, x.railTiles, x.money, x.shortfall]), [[8, 25, 63, 52, 1, 0], [13, 18, 18, 70, 4, 0]]);
});

test('game 5 (online, 3 Dec): every move is legal and the replay ends exactly as on the site, 131-158', () => {
  const exp = fixture('game5-online.json');
  const s = E.clone(exp.initial);
  let moves = 0;
  for (const r of exp.record) {
    if (r.draw) { R.fillHand(s, r.p, r.draw); continue; }
    assert.equal(E.currentPlayer(s), r.p);
    if (r.p === 0) assert.ok(!s.players[0].hand.includes('U')); // the bot always knew its hand
    assert.ok(E.isLegal(s, r.move), `${s.era} ${s.round}: ${JSON.stringify(r.move)}`);
    E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
    moves++;
  }
  assert.equal(moves, 78);
  assert.ok(s.gameOver);
  assert.deepEqual(s.players.map((x) => x.vp), [131, 158]); // BoardGameArena's final score
  assert.deepEqual(s, exp.game);
  const t = R.summarize(R.replayRecord(exp.initial, exp.record, exp.names), exp.names).table;
  assert.deepEqual(t.map((x) => [x.canalLinks, x.canalTiles, x.railLinks, x.railTiles, x.money, x.shortfall]), [[6, 28, 26, 71, 0, 0], [11, 17, 44, 86, 0, 0]]);
});

test('game 9 (6 Dec): a double rail link is listed in both orders when the order changes where the coal comes from', () => {
  const s = fixture('game9-feedback.json')[0].state;
  const ms = E.legalMoves(s, { discard: () => 'L:Barrow-in-Furness' }).filter((m) => m.type === 'network' && m.links.length === 2 && m.links.includes(16) && m.links.includes(17));
  assert.deepEqual(ms.map((m) => m.links), [[16, 17], [17, 16]]);
  const after = (links) => { const c = E.clone(s); E.applyMove(c, { ...ms[0], links }, { trust: true }); return [c.players[0].money, c.board.Blackburn[0].flipped]; };
  assert.deepEqual(after([16, 17]), [24, false]); // Preston–Southport first: market coal, £2
  assert.deepEqual(after([17, 16]), [26, true]);  // Preston–Blackburn first: both cubes from Blackburn, which flips
  assert.ok(E.isLegal(s, { ...ms[0], links: [17, 16] }));
});

test('game 8 (5 Dec): the player chooses between equally close coal mines; with your choices the bot ends £4 richer', () => {
  const exp = JSON.parse(fixtureText('game8.json').split('\n')[0]);
  const keys = (st) => st.options.map((o) => o.key).join('/');
  const play = (picks) => {
    const s = E.clone(exp.initial), done = new Set();
    for (const r of exp.record) {
      if (r.draw) { R.fillHand(s, r.p, r.draw); continue; }
      let m = r.move;
      const pick = r.p === 1 && m.type === 'network' && s.era === 'rail' && !done.has(s.round) && picks[s.round]; // your first link move of the round
      if (pick) done.add(s.round);
      if (pick && s.round === 1) {
        const steps = E.coalSteps(s, m);
        assert.deepEqual(steps.map(keys), ['Bolton|0/Manchester|0', 'Manchester|0/Warrington|1']);
        assert.ok(!E.isLegal(s, { ...m, coal: ['Warrington|1', null] })); // Warrington is not next to Bolton–Manchester
      }
      if (pick) { m = { ...m, coal: pick }; assert.ok(E.isLegal(s, m)); }
      E.applyMove(s, m, { trust: true, dcmTiles: r.dcm || [] });
    }
    return s;
  };
  const page = play({}), real = play({ 1: ['Manchester|0', 'Manchester|0'], 4: [null, 'Warrington|1'] });
  assert.deepEqual(page.players.map((x) => x.money), [12, 4]);
  assert.deepEqual(real.players.map((x) => x.money), [16, 4]);
  assert.deepEqual(real.players.map((x) => x.vp), [123, 132]);
});

test('game 6 (5 Dec): the four-mill sale the page did not offer is legal and listed, and gives 126-174', () => {
  // Rail round 9: four unflipped mills. The sell list stopped at 64 plans (of 647), hiding every four-mill sale.
  const exp = fixture('game6-export.json');
  const rec = R.recordWithDraws(exp), s = E.clone(exp.initial);
  let k = 0;
  for (; k < rec.length; k++) {
    const r = rec[k];
    if (r.draw) { R.fillHand(s, r.p, r.draw); continue; }
    if (r.move.type === 'sell' && r.p === 1 && s.era === 'rail' && s.round === 9) break;
    E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
  }
  const sale = { type: 'sell', cards: rec[k].move.cards, sales: [{ mill: ['Lancaster', 1], port: ['Lancaster', 0] }, { mill: ['Colne', 0], port: ['Warrington', 0] }, { mill: ['Colne', 1], port: ['Liverpool', 0] }, { mill: ['Manchester', 0], dcm: true }] };
  assert.equal(E.sellOptions(s, 1).length, 647);
  assert.ok(E.isLegal(s, sale));
  assert.ok(E.sellOptions(s, 1).some((x) => JSON.stringify(x) === JSON.stringify(sale.sales))); // your hand is unknown to the page, so check the sale list
  E.applyMove(s, sale, { dcmTiles: [-2] });
  for (const r of rec.slice(k + 1)) {
    if (r.draw) { R.fillHand(s, r.p, r.draw); continue; }
    assert.ok(E.isLegal(s, r.move), `${s.era} ${s.round}: ${JSON.stringify(r.move)}`);
    E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
  }
  assert.ok(s.gameOver);
  assert.deepEqual(s.players.map((x) => x.vp), [126, 174]); // the Lancaster Cotton Mill III adds 9 for You, 2 link VP for the bot
});

test('search: shortlist fits the budget and a close-call measure is returned (item 6)', () => {
  const fb1 = fixture(FB1);
  assert.equal(B.shortlistFor(150), 4);
  assert.equal(B.shortlistFor(1200), 12);
  for (const b of [60, 150, 400, 1200]) { const k = B.shortlistFor(b); assert.ok(k === 4 || k * Math.ceil(Math.log2(k)) * B.CONFIG.minSims <= b); }
  const r = B.searchAction(fb1, { budget: 80, seed: 3 });
  assert.ok(r.close === null || (typeof r.close.diff === 'number' && r.close.n >= 2 && typeof r.close.close === 'boolean'));
});

test('turn search (item 8a): plans a legal pair, one stats entry per first action, single-action search when one action is left', () => {
  const old = B.CONFIG.turnSearch;
  try {
    B.CONFIG.turnSearch = true;
    const s = E.newGame({ seed: 5, variant: 'alt-2p', startPlayer: 0 });
    const rng = E.makeRng(5);
    let planned = 0;
    for (let i = 0; i < 24; i++) {
      const before = JSON.stringify(s);
      const r = B.searchAction(s, { budget: 30, seed: i });
      assert.equal(JSON.stringify(s), before); // the search never changes the position
      assert.ok(E.isLegal(s, r.move));
      const keys = r.stats.map((x) => B.moveKey(x.move));
      assert.equal(new Set(keys).size, keys.length);
      assert.equal(keys[0], B.moveKey(r.move));
      if (s.actionsLeft < 2) assert.ok(!r.plan);
      E.applyMove(s, r.move);
      if (r.plan) { planned++; if (r.move.type !== 'sell') assert.ok(E.isLegal(s, r.plan)); }
      if (s.actionsLeft === 1) E.applyMove(s, B.policyMove(s, rng), { trust: true });
    }
    assert.ok(planned > 5);
  } finally { B.CONFIG.turnSearch = old; }
});

test('opponent model: coal charge matches the cubes really taken and applies to the simulated opponent only', () => {
  const old = B.CONFIG.oppCoalCharge;
  let gifts = 0, changed = 0;
  try {
    for (let seed = 1; seed <= 12; seed++) {
      const s = E.newGame({ seed, variant: 'alt-2p', startPlayer: 0 });
      const rng = E.makeRng(seed);
      while (!s.gameOver) {
        const p = E.currentPlayer(s), v = 1 - p;
        for (const m of E.legalMoves(s, { discard: 'auto', doublePair: 'auto' }).slice(0, 25)) {
          const c = E.clone(s);
          c.actionsLeft = 9; c.players[p].hand.push('U', 'U', 'U');
          E.applyMove(c, m, { trust: true });
          let taken = 0;
          for (const [loc, slot, t] of E.tiles(s)) if (t.owner === v && t.ind === 'coal' && t.cubes) {
            const u = c.board[loc][slot];
            if (u && u.owner === v && u.ind === 'coal') taken += t.cubes - u.cubes;
          }
          const g = B.coalGift(s, m, v);
          assert.equal(g > 0, taken > 0, JSON.stringify(m));
          if (g > 0) gifts++;
        }
        const pick = (viewer, share) => { B.CONFIG.oppCoalCharge = share; return B.moveKey(B.policyMove(s, E.makeRng(seed), 1.5, viewer)); };
        const base = pick(null, 0);
        assert.equal(pick(v, 0), base);   // switched off: no effect
        assert.equal(pick(null, 1), base); // outside a search: no effect
        assert.equal(pick(p, 1), base);   // the bot's own simulated moves: no effect
        if (pick(v, 1) !== base) changed++;
        B.CONFIG.oppCoalCharge = 0;
        E.applyMove(s, B.policyMove(s, rng), { trust: true });
      }
    }
  } finally { B.CONFIG.oppCoalCharge = old; }
  assert.ok(gifts > 20 && changed > 5, `${gifts} gifts, ${changed} changed choices`);
});

test('search: CONFIG.shortlist widens the candidate list; 0 keeps the old size', () => {
  const s = E.newGame({ seed: 5, startPlayer: 0 });
  const opts = { budget: 60, seed: 9 };
  const base = B.searchAction(E.clone(s), opts);
  assert.equal(B.CONFIG.shortlist, 0);
  assert.ok(base.stats.length <= B.shortlistFor(60) + 3);
  try {
    B.CONFIG.shortlist = 24;
    const wide = B.searchAction(E.clone(s), opts);
    assert.ok(wide.stats.length >= 24 && wide.stats.length <= 27);
    assert.deepEqual(wide.stats, B.searchAction(E.clone(s), { ...opts, shortlist: 24 }).stats);
  } finally { B.CONFIG.shortlist = 0; }
});

test('search: 24 candidates from deepBudget simulations up (Deep), shortlistFor below it', () => {
  const s = E.newGame({ seed: 5, startPlayer: 0 });
  assert.deepEqual([B.CONFIG.deepBudget, B.CONFIG.deepShortlist], [1200, 24]);
  const count = (budget, opts = {}) => B.searchAction(E.clone(s), { budget, seed: 9, ...opts }).stats.length;
  assert.ok(count(400) <= B.shortlistFor(400) + 3);
  try {
    B.CONFIG.deepBudget = 60; // same rule, cheaper to run
    assert.ok(count(60) >= 24);
    assert.ok(count(59) <= B.shortlistFor(59) + 3);
    assert.ok(count(60, { shortlist: 12 }) <= 15);
  } finally { B.CONFIG.deepBudget = 1200; }
});

const wideState = E.newGame({ seed: 5, startPlayer: 0 }), wideBefore = JSON.stringify(wideState);
const wideOpts = { budget: 300, seed: 4, objective: 'match' };
const wide = await B.searchWide(wideState, wideOpts);
const wideShuffled = await B.searchWide(wideState, wideOpts, async (job) => { await new Promise((r) => setTimeout(r, Math.random() * 5)); return B.playBatch(job); });
test('searchWide (Max): tries every allowed move, predicts both scores, same answer however the work is shared', () => {
  assert.equal(JSON.stringify(wideState), wideBefore);
  assert.ok(E.isLegal(wideState, wide.move));
  assert.equal(wide.stats.length, B.botMoves(wideState, E.legalMoves(wideState, { discard: 'auto', doublePair: 'auto' })).length);
  assert.equal(B.moveKey(wide.stats[0].move), B.moveKey(wide.move));
  for (const x of wide.stats) { assert.ok(x.mean <= 0 && x.n >= 2); assert.ok(-x.mean >= Math.abs(x.vp[0] - x.vp[1]) - 1e-9); }
  assert.deepEqual(wideShuffled, wide);
});

test('position model inputs: same length everywhere, finite, and blind to hidden cards', () => {
  const s = E.newGame({ seed: 11, startPlayer: 0 }), rng = E.makeRng(3), n = V.inputNames(s).length;
  assert.equal(new Set(V.inputNames(s)).size, n);
  while (!s.gameOver) {
    for (const v of [0, 1]) {
      const x = V.inputs(s, v), h = E.clone(s);
      assert.equal(x.length, n); assert.ok(x.every(Number.isFinite));
      h.players[1 - v].hand = h.players[1 - v].hand.map(() => 'U'); h.deck = h.deck.map(() => 'U'); h.underTile = h.underTile.map(() => 'U'); h.dcm.pile.reverse();
      assert.deepEqual(V.inputs(h, v).map((q) => +q.toFixed(9)), x.map((q) => +q.toFixed(9)));
    }
    E.applyMove(s, B.policyMove(s, rng), { trust: true });
  }
});
test('valueTurns: the search stops early and asks the model, and is unchanged without one', () => {
  const s = E.newGame({ seed: 5, startPlayer: 0 }), n = V.inputNames(s).length, key = (o) => JSON.stringify(B.searchAction(s, { budget: 40, ...o }).stats);
  const before = key(), one = { mean: Array(n).fill(0), sd: Array(n).fill(1), tMean: [7], tSd: [1], layers: [{ n, m: 1, w: Array(n).fill(0), b: [0] }] };
  B.CONFIG.valueTurns = 2;
  assert.equal(key(), before);
  B.setValueModel(one);
  assert.ok(B.searchAction(s, { budget: 40 }).stats.every((x) => Math.abs(x.mean - 7) < 1e-9)); // nobody scores in two turns, so always the model's 7
  B.CONFIG.valueTurns = 0; B.setValueModel(null);
  assert.equal(key(), before);
});
test('modelShortlist: the model\'s best one-step move joins the shortlist; nothing changes without a model', () => {
  const s = E.newGame({ seed: 77, startPlayer: 0 }), rng = E.makeRng(1);
  for (let i = 0; i < 30; i++) E.applyMove(s, B.policyMove(s, rng), { trust: true });
  const key = (o) => JSON.stringify(B.searchAction(s, { budget: 120, seed: 3, ...o }).stats.map((x) => x.move));
  const before = key();
  B.CONFIG.modelShortlist = 3;
  assert.equal(key(), before); // no model loaded
  const n = V.inputNames(s).length, w = Array(n).fill(0); w[V.inputNames(s).indexOf('me.money')] = 1;
  B.setValueModel({ mean: Array(n).fill(0), sd: Array(n).fill(1), tMean: [0], tSd: [1], layers: [{ n, m: 1, w, b: [0] }] }); // values money
  const all = B.botMoves(s, E.legalMoves(s, { discard: 'auto', doublePair: 'auto' }));
  const p = E.currentPlayer(s), top = Math.max(...all.map((m) => B.oneStep(s, m, p)));
  assert.ok(B.searchAction(s, { budget: 120, seed: 3 }).stats.some((x) => B.oneStep(s, x.move, p) === top));
  B.CONFIG.modelShortlist = 0; B.setValueModel(null);
  assert.equal(key(), before);
});
test('opponent strength: defaults match the fast player; oppLook picks the model\'s best of the top quickScore moves', () => {
  const s = E.newGame({ seed: 91, startPlayer: 0 }), rng = E.makeRng(2);
  for (let i = 0; i < 24; i++) E.applyMove(s, B.policyMove(s, rng), { trust: true });
  const opp = E.currentPlayer(s), viewer = 1 - opp, k = (m) => B.moveKey(m);
  assert.equal(k(B.simMove(s, E.makeRng(5), viewer)), k(B.policyMove(s, E.makeRng(5), 1.5, viewer)));
  B.CONFIG.oppLook = 2;
  assert.equal(k(B.simMove(s, E.makeRng(5), viewer)), k(B.policyMove(s, E.makeRng(5), 1.5, viewer))); // no model loaded
  const n = V.inputNames(s).length, w = Array(n).fill(0); w[V.inputNames(s).indexOf('me.money')] = 1;
  B.setValueModel({ mean: Array(n).fill(0), sd: Array(n).fill(1), tMean: [0], tSd: [1], layers: [{ n, m: 1, w, b: [0] }] }); // values money
  const top = B.botMoves(s, E.legalMoves(s, { discard: 'auto', doublePair: 'auto' })).map((m) => ({ m, q: B.quickScore(s, m) }))
    .sort((a, b) => b.q - a.q).slice(0, B.CONFIG.oppLookWidth).map(({ m }) => { const c = E.clone(s); E.applyMove(c, m, { trust: true }); return V.predictMargin(B.getValueModel(), c, opp); });
  const ctx = { looks: 0 }, pick = B.simMove(s, E.makeRng(5), viewer, ctx), c = E.clone(s);
  E.applyMove(c, pick, { trust: true });
  assert.equal(V.predictMargin(B.getValueModel(), c, opp), Math.max(...top));
  assert.equal(ctx.looks, 1);
  ctx.looks = 2; // look-aheads used up: back to the fast player
  assert.equal(k(B.simMove(s, E.makeRng(5), viewer, ctx)), k(B.policyMove(s, E.makeRng(5), 1.5, viewer)));
  B.CONFIG.oppLook = 0; B.setValueModel(null);
});
test('position models are per setup; the place objective counts each opponent beaten', () => {
  const alt = E.newGame({ seed: 5, startPlayer: 0 }), full = E.newGame({ seed: 5, startPlayer: 0, variant: 'full-2p' });
  const n = V.inputNames(alt).length, w = Array(n).fill(0); w[V.inputNames(alt).indexOf('me.money')] = 1;
  const model = { mean: Array(n).fill(0), sd: Array(n).fill(1), tMean: [0], tSd: [1], layers: [{ n, m: 1, w, b: [0] }] };
  B.setValueModel({ ...model, variant: 'full-2p' });
  assert.equal(B.getValueModel('alt-2p'), null);
  assert.ok(B.getValueModel('full-2p'));
  const m = B.botMoves(full, E.legalMoves(full, { discard: 'auto', doublePair: 'auto' }))[0];
  assert.ok(Number.isFinite(B.oneStep(full, m, 0)));
  B.setValueModel(null);
  assert.equal(B.getValueModel('full-2p'), null);
  const g = E.newGame({ seed: 5, startPlayer: 0, variant: 'full-4p' });
  g.players.forEach((pl, i) => { pl.vp = [100, 80, 120, 100][i]; pl.incomeSpace = 10; });
  const v = B.outcome(g, 0, 'place'), t = (x) => 10 * Math.tanh(x / 10);
  assert.ok(Math.abs(v - (t(20) + t(-20) + 0)) < 1e-9);
  g.players[3].vp = 99;
  assert.ok(B.outcome(g, 0, 'place') > v);
  // A 3-player model: one gap per opponent, strongest first; used by the search only with the place objective.
  const s3 = E.newGame({ seed: 5, startPlayer: 0, variant: 'full-3p' }), n3 = V.inputNames(s3).length;
  assert.equal(n3, 132);
  B.setValueModel({ variant: 'full-3p', mean: Array(n3).fill(0), sd: Array(n3).fill(1), tMean: [0, 0, 0, 0, 0], tSd: [1, 1, 1, 1, 1], layers: [{ n: n3, m: 5, w: Array(n3 * 5).fill(0), b: [5, -5, 0, 0, 0] }] });
  s3.players.forEach((pl, i) => { pl.vp = [30, 40, 20][i]; });
  assert.deepEqual(V.predictGaps(B.getValueModel('full-3p'), s3, 0), [-10 + 5, 10 - 5]); // leader (seat 1) first
  B.setValueModel(null);
});
test('position model forward pass', () => {
  const m = { mean: [1, 0], sd: [2, 1], tMean: [10], tSd: [3], layers: [{ n: 2, m: 2, w: [1, 0, 0, -1], b: [0, 0] }, { n: 2, m: 1, w: [2, 5], b: [1] }] };
  assert.equal(V.forward(m, [5, 4])[0], 25); // hidden = [2, relu(-4) = 0]; 2 * 2 + 1 = 5; 5 * 3 + 10
});

test('quickScore parts: defaults give the 10 Dec scores on every setup; weights by part, era and setup', () => {
  const O = SNAP;
  for (const variant of ['alt-2p', 'full-2p', 'full-3p', 'full-4p']) {
    const s = E.newGame({ seed: 31, variant, startPlayer: 0 }), rng = E.makeRng(4);
    for (let i = 0; !s.gameOver && i < 400; i++) {
      if (i % 7 === 0) E.withCoalMemo(() => { for (const m of E.legalMoves(s, { discard: 'auto', doublePair: 'auto' })) {
        const f = {}, v = B.quickScore(s, m, f);
        assert.ok(Math.abs(v - O.quickScore(s, m)) < 1e-9, `${variant} ${JSON.stringify(m)}`);
        assert.ok(Object.keys(f).every((k) => B.QUICK_PARTS.includes(k)));
      } });
      E.applyMove(s, B.policyMove(s, rng), { trust: true });
    }
  }
  const s = E.newGame({ seed: 3, startPlayer: 0 });
  const pass = { type: 'pass', cards: [s.players[0].hand[0]] };
  assert.equal(B.quickScore(s, pass), -3);
  B.CONFIG.quickWeights = { 'r.pass': -9 };
  assert.equal(B.quickScore(s, pass), -3); // canal: the rail weight does not apply
  B.CONFIG.quickWeights = { 'c.pass': -7 };
  assert.equal(B.quickScore(s, pass), -7);
  B.CONFIG.quickWeights = null;
  B.setQuickWeights({ pass: -5 }, 'full-2p');
  assert.equal(B.quickScore(s, pass), -3); // another setup's table
  assert.equal(B.quickScore(E.newGame({ seed: 3, startPlayer: 0, variant: 'full-2p' }), pass), -5);
  B.setQuickWeights(null, 'full-2p');
  assert.throws(() => B.setQuickWeights({ 'no.such.part': 1 }, 'alt-2p'));
});

test('Gumbel root search (19 Dec): off = usual search; on with a scorer = a legal move from the drawn moves', () => {
  const s = E.newGame({ seed: 11, startPlayer: 0 });
  const rng = E.makeRng(5);
  for (let i = 0; i < 6; i++) E.applyMove(s, B.policyMove(s, rng), { trust: true });
  const plain = B.searchAction(s, { budget: 60, seed: 3 });
  B.setMoveScorer((st, ms) => ms.map((m) => (m.type === 'build' ? 1 : 0)), 'alt-2p');
  assert.deepEqual(B.searchAction(s, { budget: 60, seed: 3 }).move, plain.move); // gumbel 0: scorer unused
  B.CONFIG.gumbel = 4;
  const r = B.searchAction(s, { budget: 60, seed: 3 });
  assert.ok(E.isLegal(s, r.move));
  assert.ok(r.stats.length <= 4);
  B.CONFIG.gumbel = 0;
  B.setMoveScorer(null);
});

test('Scorer shortlist (21 Dec): the scorer picks which moves are compared', () => {
  const s = E.newGame({ seed: 11, startPlayer: 0 });
  const rng = E.makeRng(5);
  for (let i = 0; i < 6; i++) E.applyMove(s, B.policyMove(s, rng), { trust: true });
  const plain = B.searchAction(s, { budget: 60, seed: 3 });
  B.CONFIG.scorerShortlist = 1;
  assert.deepEqual(B.searchAction(s, { budget: 60, seed: 3 }).move, plain.move); // no scorer: quickScore's shortlist
  B.setMoveScorer((st, ms) => ms.map((m) => (m.type === 'loan' ? 1 : 0)), 'alt-2p');
  const r = B.searchAction(s, { budget: 60, seed: 3 });
  assert.ok(E.isLegal(s, r.move));
  assert.ok(r.stats.some((c) => c.move.type === 'loan'));
  B.CONFIG.scorerShortlist = 0;
  B.setMoveScorer(null);
});

console.log(`${passed} tests passed${skipped ? `, ${skipped} skipped (fixtures/ absent)` : ''}`);
