// Bot: fast heuristic rollout policy + determinized Monte Carlo search with successive halving.
import * as E from '../engine.js';
import * as D from '../data.js';
import * as V from '../value.js';

const { TILES, COTTON, PORT, SHIPYARD, IRON, COAL } = D;

// ---------------------------------------------------------------------------
// Hidden information
// ---------------------------------------------------------------------------
// Replace unknown cards ('U') with a random consistent assignment from the unseen pool.
// Unseen = full deck minus every card `viewer` can see (own hand + all face-up discards).
export function determinize(s, viewer, rng) {
  const d = E.clone(s);
  const pool = [...E.V(s).deck];
  const remove = (c) => { const i = pool.indexOf(c); if (i >= 0) pool.splice(i, 1); };
  d.players[viewer].hand.forEach(remove);
  for (const pl of d.players) pl.discard.forEach(remove);
  E.shuffle(pool, rng);
  const fill = (arr) => arr.map(() => pool.pop());
  for (let p = 0; p < d.players.length; p++) if (p !== viewer) d.players[p].hand = fill(d.players[p].hand);
  d.deck = fill(d.deck);
  d.underTile = fill(d.underTile);
  E.shuffle(d.dcm.pile, rng);
  d.seed = Math.floor(rng() * 2 ** 31);
  d.live = false;
  return d;
}

// ---------------------------------------------------------------------------
// Heuristic move scoring (cheap; used by rollouts and to shortlist candidates)
// ---------------------------------------------------------------------------
const roundsLeftInEra = (s) => E.roundsInEra(s) - s.round + 1;
const railRounds = (s) => D.roundsPerEra(E.V(s)).rail;
function incomeWorth(s, spaces, p) {
  // Money gained over the rest of the game from `spaces` income-track spaces.
  const lvl = E.incomeLevel(s.players[p].incomeSpace);
  const perLevel = lvl < 0 ? 1 : lvl < 10 ? 2 : lvl < 20 ? 3 : 4;
  const rounds = roundsLeftInEra(s) - 1 + (s.era === 'canal' ? railRounds(s) - 1 : 0);
  return (spaces / perLevel) * Math.max(0, rounds);
}
const MONEY_VP = 0.12; // rough VP value of £1 mid-game

// Tunable settings and on/off switches, in one place so the harness can override them per side
// (--cfg-a / --cfg-b) and phase 2 tuning can search over them. Defaults = the current bot.
export const CONFIG = {
  // 30 Nov changes (switches kept for ablation tests)
  coalDemandDiscount: true,  // discount unsellable coal/iron by the player's idle cubes
  // 30 Nov loan scoring; false = game-1 formula. Off since 1 Dec: game-1 formula +4.5 to +6 VP margin
  // over 3 x 2000 policy-mode deals (fewer loans: 4.3 vs 5.0 per game, 91.7 vs 80.0 VP in self-play).
  loanScoringV2: false,
  maxLoanOnly: true,         // only the largest allowed loan
  loanCashMax: 20,           // bot borrows only below this cash (Infinity = no limit)
  loanFloor: -6,             // bot never borrows below this income level (-10 = rulebook limit)
  noPass: true,              // drop pass while a productive move exists
  // 1 Dec item 5: a loan alone does not count as "productive", so the search weighs loan vs pass
  loanVsPass: true,
  // 1 Dec item 4: penalty per £ below cashFloor left after a move (VP-equivalent)
  // measured 1 Dec (policy mode, 2000 deals x2 seeds): 0.5/6 vs off = +0.9 and +1.2 VP margin
  cashFloor: 6, cashPenalty: 0.5,
  // 1 Dec item 6: search budget use
  minSims: 20,               // simulations per candidate per round before anything is dropped
  // Candidates per search. Wider lists let in moves the fast player ranks low. At deepBudget simulations or more:
  // deepShortlist (24 beat 12 over 200 games at 1200: 63.5%, +6.3 VP, 3 Dec). Below that: shortlistFor(budget), at
  // most 12 (wider is untested there). shortlist > 0 overrides both, whatever the budget.
  shortlist: 0, deepBudget: 1200, deepShortlist: 24,
  closeCallZ: 1.96,          // top two within this many standard errors = "close call"
  // Owner's game-2 plan (two mills, connect, sell both in one action): VP-equivalent discount on a sale
  // for each other own mill one link away from selling. 0 = off; candidate for phase 2 tuning.
  sellWait: 0,
  // Item 8a: with two actions left, search pairs of actions (this turn's plan) instead of single actions.
  // Off until the harness shows a gain. Pairs = best turnFirsts first actions x best turnSeconds continuations.
  turnSearch: false, turnFirsts: 6, turnSeconds: 3,
  // Opponent model step 2 (2 Dec): inside the bot's simulations the opponent is charged for using the bot's coal:
  // this share of what the cubes are worth to the bot (the mine's flip value, spread over its cubes). 2 players only;
  // the bot's own simulated moves are never charged. 0 = off, 1 = full value. Coal only: simulated iron use is too low already.
  oppCoalCharge: 0,
  // Canal Era: VP-equivalent added per tile developed. The fast player develops about a third as often as the search
  // does (2 Dec, tools/mine-check.mjs), so simulated iron works sit unused. 0 = off.
  developCanal: 0,
  // Position model (4 Dec): a simulation stops when this many turns have ended, counting the current one, and asks the
  // model for the final margin instead of playing the game out. 0 = off. Needs a model for the game's setup (setValueModel); 2
  // players and the 'lead' objective only (what the model was trained on), otherwise games are played out as usual.
  valueTurns: 0,
  // 5 Dec: shortlist slots filled by "play the move, then ask the position model" (one step ahead) instead of quickScore,
  // which badly underrates some plans (game 6: building your own ports to sell your own mills). The rest of the
  // shortlist stays quickScore's. 0 = off. Needs setValueModel(); same limits as valueTurns.
  modelShortlist: 0,
  // 5 Dec (owner): how strong the opponent is inside the bot's simulations. oppNoise: randomness added to the opponent's
  // fast-player scores (the bot's own simulated moves keep 1.5); lower = steadier. oppLook: the opponent's first this
  // many simulated actions are chosen by looking ahead: its oppLookWidth best moves by quickScore, each played and scored
  // by the position model from the opponent's side. 0 = off. Needs a model for the game's setup; 2 players. Untested.
  oppNoise: 1.5, oppLook: 0, oppLookWidth: 6,
};
// Position models, one per setup (they are trained on one setup's games). 2 players: the 'lead' objective (predicted
// margin). 3-4 players: the 'place' objective (predicted gap to each opponent, scored as in outcome()).
// setValueModel(model, variant): variant defaults to the model's own "variant" field, else the Alternate Map.
// setValueModel(null) removes every model.
const MODELS = {};
export function setValueModel(model, variant = (model && model.variant) || 'alt-2p') {
  if (!model) { for (const k of Object.keys(MODELS)) delete MODELS[k]; return; }
  MODELS[variant] = model;
}
export const getValueModel = (variant = 'alt-2p') => MODELS[variant] || null;
const modelFor = (s) => MODELS[s.variant || 'alt-2p'] || null;
const modelObjective = (s) => (s.players.length === 2 ? 'lead' : 'place');
// The model's value of a position for viewer, in the objective's units.
function modelValue(model, s, viewer) {
  if (s.players.length === 2) return V.predictMargin(model, s, viewer);
  let v = 0;
  for (const g of V.predictGaps(model, s, viewer)) v += PLACE_SCALE * Math.tanh(g / PLACE_SCALE);
  return v;
}
function scoreTimes(s, level) { return s.era === 'canal' && level >= 2 ? 2 : 1; }

function sellReachable(s, p, loc, extraLinks = []) {
  const dist = E.distances(s, [loc], extraLinks);
  for (const l of Object.keys(dist)) {
    if (E.M(s).tradeIcons.has(l) && s.dcm.pos < E.M(s).dcmX) return true;
    if ((s.board[l] || []).some((t) => t && t.ind === PORT && !t.flipped)) return true;
  }
  return false;
}

// Own unsold mills, not in `except`, that cannot sell now but could after one more link.
// (Owner, game 2: build two mills, connect, then sell both in one action.)
function millsOneLinkFromSale(s, p, except) {
  const links = E.M(s).links;
  let n = 0;
  for (const [loc, slot, t] of E.tiles(s)) {
    if (t.owner !== p || t.ind !== COTTON || t.flipped || except.has(loc + '|' + slot)) continue;
    if (sellReachable(s, p, loc)) continue;
    for (let i = 0; i < links.length; i++) {
      if (s.links[i] || !(s.era === 'canal' ? links[i][2] : links[i][3] !== false)) continue;
      if (sellReachable(s, p, loc, [i])) { n++; break; }
    }
  }
  return n;
}

function incomeRounds(s) { return Math.max(0, roundsLeftInEra(s) - 1 + (s.era === 'canal' ? railRounds(s) - 1 : 0)); }
function unflippedMillsNear(s, loc) {
  const dist = E.distances(s, [loc]);
  let n = 0;
  for (const [l, , t] of E.tiles(s)) if (t.ind === COTTON && !t.flipped && dist[l] !== undefined) n++;
  return n;
}
// VP-equivalent of flipping a tile of player p (VP at era end(s) + income for the rest of the game).
function flipWorth(s, ind, level, p) {
  const spec = TILES[ind][level];
  return spec.vp * scoreTimes(s, level) + incomeWorth(s, spec.income, p) * MONEY_VP;
}

// Item 4: leaving almost no cash blocks the next step of a plan (a £3 canal, coal for a build).
function cashShortfall(after) {
  return CONFIG.cashPenalty > 0 && after < CONFIG.cashFloor ? CONFIG.cashPenalty * (CONFIG.cashFloor - after) : 0;
}

export function quickScore(s, m) {
  const p = E.currentPlayer(s);
  const pl = s.players[p];
  switch (m.type) {
    case 'build': {
      const c = E.buildCost(s, p, m.loc, m.ind);
      const spec = TILES[m.ind][c.level];
      let v = -c.total * MONEY_VP;
      const fw = flipWorth(s, m.ind, c.level, p);
      if (m.ind === SHIPYARD) v += fw;
      else if (m.ind === COTTON) v += fw * (sellReachable(s, p, m.loc) ? 0.9 : 0.25);
      else if (m.ind === PORT) v += fw * Math.min(0.9, 0.25 + 0.3 * unflippedMillsNear(s, m.loc));
      else {
        const prices = m.ind === COAL ? E.M(s).coalMarket : E.M(s).ironMarket;
        const inMkt = m.ind === COAL ? s.coalMarket : s.ironMarket;
        const canSell = m.ind === IRON || E.tradeConnected(s, [m.loc]);
        let sold = 0, cash = 0;
        if (canSell) for (; sold < spec.cubes && inMkt + sold < prices.length; sold++) cash += prices[prices.length - 1 - inMkt - sold];
        v += cash * MONEY_VP;
        // Unsold cubes only flip the tile if someone needs them. Idle cubes the player already has on the
        // board (same industry, unflipped) mean less demand for more: discount accordingly.
        let idle = 0;
        for (const [, , t] of E.tiles(s)) if (t.owner === p && t.ind === m.ind && !t.flipped) idle += t.cubes;
        const demand = CONFIG.coalDemandDiscount ? 1 / (1 + idle / 3) : 1;
        v += sold === spec.cubes ? fw : fw * (canSell ? 0.55 : CONFIG.coalDemandDiscount ? 0.25 : 0.3) * demand;
      }
      if (s.board[m.loc][m.slot]) { const o = s.board[m.loc][m.slot]; if (o.owner === p) v -= o.flipped ? TILES[o.ind][o.level].vp * (s.era === 'canal' && o.level === 1 ? 0 : 1) + 0.5 : flipWorth(s, o.ind, o.level, p) * 0.6 + o.cubes * 0.4; else v += 1; }
      if (m.double) v -= 2.5;
      return v + 0.3 - cashShortfall(pl.money - c.total);
    }
    case 'sell': {
      let v = 0.5, pos = s.dcm.pos;
      for (const sale of m.sales) {
        const mill = s.board[sale.mill[0]][sale.mill[1]];
        const base = flipWorth(s, COTTON, mill.level, p);
        if (sale.port) {
          const port = s.board[sale.port[0]][sale.port[1]];
          const pw = flipWorth(s, PORT, port.level, port.owner);
          v += base + (port.owner === p ? pw : -0.5 * pw);
        } else {
          pos += 2.4;
          if (pos >= E.M(s).dcmX) { v -= 1.5; break; }
          v += base + incomeWorth(s, E.M(s).dcmTrack[Math.floor(pos)], p) * MONEY_VP;
        }
      }
      if (CONFIG.sellWait > 0) {
        const sold = new Set(m.sales.map((x) => x.mill[0] + '|' + x.mill[1]));
        v -= CONFIG.sellWait * millsOneLinkFromSale(s, p, sold);
      }
      return v;
    }
    case 'network': {
      let v = 0;
      const ext = E.M(s).external;
      const val = (l) => (ext[l] !== undefined ? ext[l] : s.board[l].filter((t) => t && t.flipped).length + 0.7 * s.board[l].filter((t) => t && !t.flipped).length + 0.25 * s.board[l].filter((t) => !t).length);
      for (const i of m.links) {
        const [a, b] = E.M(s).links[i];
        v += val(a) + val(b);
        // Bonus if the link gives one of my unflipped mills a route to market.
        for (const [l, , t] of E.tiles(s)) {
          if (t.owner !== p || t.ind !== COTTON || t.flipped) continue;
          if (!sellReachable(s, p, l)) {
            const d2 = E.distances(s, [l], [i]);
            if (Object.keys(d2).some((x) => (E.M(s).tradeIcons.has(x) && s.dcm.pos < E.M(s).dcmX) || (s.board[x] || []).some((u) => u && u.ind === PORT && !u.flipped))) v += 3;
          }
        }
      }
      const cost = s.era === 'canal' ? D.LINK_COST_CANAL : m.links.length === 2 ? D.LINK_COST_RAIL_2 : D.LINK_COST_RAIL_1;
      return v - cost * MONEY_VP - (s.era === 'rail' ? m.links.length * 0.6 : 0) - cashShortfall(pl.money - cost);
    }
    case 'develop': {
      let v = -0.8;
      for (const ind of m.inds) {
        const lv = E.lowestLevel(pl, ind);
        if (ind === SHIPYARD && lv === 0) v += 1.2;
        else if (lv === 1 && s.era === 'rail') v += 2.5;
        else if (lv === 1) v += 0.8;
        else v += 0.2;
        if (s.era === 'canal') v += CONFIG.developCanal;
      }
      const ironCost = E.planIron(s, p, m.inds.length).cost;
      return v - ironCost * MONEY_VP - (s.era === 'rail' && s.round >= 8 ? 3 : 0) - cashShortfall(pl.money - ironCost);
    }
    case 'loan': {
      // Actions are the scarce resource: cash that unlocks builds is worth more than the income it costs.
      const levels = m.amount / 10;
      if (!CONFIG.loanScoringV2) {
        const need = pl.money < 8 ? 5 : pl.money < 16 ? 2.5 : pl.money < 25 ? 0.5 : -1;
        return (m.amount - levels * incomeRounds(s) * 1.0) * MONEY_VP + need;
      }
      const v = (m.amount - levels * incomeRounds(s) * 0.5) * MONEY_VP;
      const lvlNow = E.incomeLevel(pl.incomeSpace);
      const liquidity = (pl.money < 8 ? 6 : pl.money < 15 ? 4 : pl.money < 25 ? 1.5 : -1) * (lvlNow > 0 ? 1 : 0.5);
      const late = s.era === 'rail' && s.round >= 5 ? (s.round - 4) * 0.8 : 0;
      return v + liquidity - late;
    }
    default: return -3;
  }
}

// Bot-only move filter (human move lists are never restricted). Settings in CONFIG:
// - maxLoanOnly: only the largest allowed loan (owner, game 1: "take £30");
// - loanCashMax / loanFloor: borrow only when short of cash and never below that income level
//   (self-play, 30 Nov: unlimited loans spiralled to income -10; a -3 floor trapped a broke bot at £0);
// - noPass: no passing while a productive move exists, except in the last two Rail rounds;
// - loanVsPass (1 Dec, game 2): a loan alone is not "productive", so the search compares it with
//   passing instead of being forced to borrow.
export const LOAN_FLOOR = -6, LOAN_CASH_MAX = 20; // kept for older code; CONFIG is authoritative
export function botMoves(s, moves) {
  const pl = s.players[E.currentPlayer(s)];
  const lvl = E.incomeLevel(pl.incomeSpace);
  moves = moves.filter((m) => m.type !== 'loan' || (pl.money < CONFIG.loanCashMax && lvl - m.amount / 10 >= CONFIG.loanFloor));
  let maxLoan = 0;
  for (const m of moves) if (m.type === 'loan' && m.amount > maxLoan) maxLoan = m.amount;
  const lateRail = s.era === 'rail' && s.round >= E.roundsInEra(s) - 1;
  const productiveTypes = CONFIG.loanVsPass ? ['build', 'sell', 'network'] : ['build', 'sell', 'network', 'loan'];
  const productive = moves.some((m) => productiveTypes.includes(m.type));
  return moves.filter((m) => (m.type !== 'loan' || !CONFIG.maxLoanOnly || m.amount === maxLoan) &&
    (m.type !== 'pass' || !CONFIG.noPass || !productive || lateRail));
}

// What move m gives `viewer` by using the coal on their mines: each cube is worth its share of the mine's flip value.
export function coalGift(s, m, viewer) {
  const p = E.currentPlayer(s);
  let plans = [];
  if (m.type === 'build') { const c = E.buildCost(s, p, m.loc, m.ind); if (c) plans = [c.coal]; }
  else if (m.type === 'network' && s.era === 'rail') {
    const used = { market: 0 }, placed = [];
    for (const i of m.links) { // one coal per rail link, in order, as in doNetwork
      placed.push(i);
      const plan = E.planCoal(s, p, E.M(s).links[i].slice(0, 2), 1, placed, used);
      if (!plan.ok) break;
      for (const t of plan.takes) used[t.loc + '|' + t.slot] = (used[t.loc + '|' + t.slot] || 0) + t.k;
      used.market += plan.market;
      plans.push(plan);
    }
  }
  let v = 0;
  for (const plan of plans) for (const { loc, slot, k } of plan.takes) {
    const t = s.board[loc][slot];
    if (t.owner === viewer) v += (k / TILES[COAL][t.level].cubes) * flipWorth(s, COAL, t.level, viewer);
  }
  return v;
}

// `viewer` = the player whose search is simulating (null outside a search). Only the other player is charged for coal.
export function policyMove(s, rng, noise = 1.5, viewer = null) {
  const charge = viewer !== null && CONFIG.oppCoalCharge > 0 && s.players.length === 2 && E.currentPlayer(s) !== viewer &&
    E.tiles(s).some(([, , t]) => t.owner === viewer && t.ind === COAL && t.cubes > 0) ? CONFIG.oppCoalCharge : 0;
  return E.withCoalMemo(() => {
    const moves = botMoves(s, E.legalMoves(s, { discard: 'auto', doublePair: 'auto' }));
    let best = null, bv = -Infinity;
    for (const m of moves) {
      const v = quickScore(s, m) + rng() * noise - (charge ? charge * coalGift(s, m, viewer) : 0);
      if (v > bv) { bv = v; best = m; }
    }
    return best;
  });
}

// The opponent's move inside a simulation, at the strength CONFIG.oppNoise / oppLook set. ctx.looks counts look-aheads used.
function opponentMove(s, rng, viewer, ctx) {
  const p = E.currentPlayer(s);
  const model = CONFIG.oppLook && ctx.looks < CONFIG.oppLook && s.players.length === 2 ? modelFor(s) : null;
  if (model) {
    ctx.looks++;
    const moves = E.withCoalMemo(() => botMoves(s, E.legalMoves(s, { discard: 'auto', doublePair: 'auto' }))
      .map((m) => ({ m, q: quickScore(s, m) })).sort((a, b) => b.q - a.q).slice(0, CONFIG.oppLookWidth));
    let best = moves[0].m, bv = -Infinity;
    for (const { m } of moves) {
      const c = E.clone(s);
      E.applyMove(c, m, { trust: true });
      const v = c.gameOver ? c.players[p].vp - c.players[1 - p].vp : V.predictMargin(model, c, p);
      if (v > bv) { bv = v; best = m; }
    }
    return best;
  }
  return policyMove(s, rng, CONFIG.oppNoise, viewer);
}
// Next simulated move: the bot's own with the fast player, the opponent's at the strength CONFIG sets.
export function simMove(s, rng, viewer, ctx = { looks: 0 }) {
  return viewer !== null && E.currentPlayer(s) !== viewer ? opponentMove(s, rng, viewer, ctx) : policyMove(s, rng, 1.5, viewer);
}

export function rollout(s, rng, viewer = null) {
  let guard = 0;
  const ctx = { looks: 0 };
  while (!s.gameOver && guard++ < 400) E.applyMove(s, simMove(s, rng, viewer, ctx), { trust: true });
  return s;
}

// Value of a finished game for player p: VP margin (plus a small tiebreak term).
// Value of a finished game for player p.
//  'lead' (default): VP margin over the strongest opponent;  'vp': own VP only;
//  'match' (experiment, owner, 3 Dec): minus the gap to the strongest opponent, so a tie is best and winning by 10
//  is as bad as losing by 10.
//  'place' (owner, 6 Dec: with 3-4 players, finishing as high as possible matters most): for each opponent,
//  10 * tanh(gap / 10) VP-equivalent, so beating or losing to a player counts about ±10 whatever the size, with a
//  gradient near a tie. With 2 players it is a saturating version of 'lead'.
// Small income tiebreak in the first two (the official tiebreak after VP).
export const OBJECTIVES = { lead: 'Beat the leader', vp: 'Maximise own VP', match: 'Match my score', place: 'Finish high' };
export const PLACE_SCALE = 10;
export function outcome(s, p, objective = 'lead') {
  const me = s.players[p];
  let best = null;
  for (let q = 0; q < s.players.length; q++) if (q !== p && (best === null || s.players[q].vp > s.players[best].vp)) best = q;
  const tb = 0.01 * E.incomeLevel(me.incomeSpace);
  if (objective === 'vp') return me.vp + tb;
  if (objective === 'place') {
    let v = 0;
    for (let q = 0; q < s.players.length; q++) if (q !== p) {
      const o = s.players[q], gap = me.vp - o.vp + tb - 0.01 * E.incomeLevel(o.incomeSpace);
      v += PLACE_SCALE * Math.tanh(gap / PLACE_SCALE);
    }
    return v;
  }
  const opp = s.players[best];
  if (objective === 'match') return -Math.abs(me.vp - opp.vp);
  return me.vp - opp.vp + tb - 0.01 * E.incomeLevel(opp.incomeSpace);
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
const yieldNow = () => new Promise((r) => setTimeout(r, 0));

/**
 * Choose an action for the current player (must be `viewer`).
 * opts: { budget (rollouts), shortlist, seed, onProgress(frac), async }
 */
export function searchAction(state, opts = {}) {
  const gen = searchGen(state, opts);
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}
export async function searchActionAsync(state, opts = {}) {
  const gen = searchGen(state, opts);
  let r = gen.next(), t = Date.now();
  while (!r.done) {
    if (Date.now() - t > 40) { await yieldNow(); t = Date.now(); }
    r = gen.next();
  }
  return r.value;
}

export const moveKey = (m) => JSON.stringify(m);
// Shortlist size k such that every candidate gets at least minSims simulations per halving round:
// k * ceil(log2 k) * minSims <= budget (at least 4, at most 12).
export function shortlistFor(budget, minSims = CONFIG.minSims) {
  let k = 12;
  while (k > 4 && k * Math.ceil(Math.log2(k)) * minSims > budget) k--;
  return k;
}

// Two-action candidates for the current turn (item 8a). `firsts` are scored first actions, best first.
// The first `nFirst` get up to `nSecond` continuations each, the rest (type diversity) get one. Pairs that
// reach the same position in a different order are kept once. `then` is null when the first action ends
// the turn (double build, last card).
function turnPairs(state, viewer, firsts, nFirst, nSecond, seed) {
  const base = determinize(state, viewer, E.makeRng(seed));
  const seen = new Set(), pairs = [];
  firsts.forEach((f, i) => {
    const mid = E.clone(base);
    E.applyMove(mid, f.move, { trust: true });
    if (!midTurn(mid, state, viewer)) { pairs.push({ move: f.move, then: null }); return; }
    const conts = botMoves(mid, E.legalMoves(mid, { discard: 'auto', doublePair: 'auto' }))
      .filter((m) => !m.double) // needs two actions
      .map((m) => ({ m, h: quickScore(mid, m) })).sort((a, b) => b.h - a.h);
    let kept = 0;
    for (const { m } of conts) {
      if (kept >= (i < nFirst ? nSecond : 1)) break;
      const end = E.clone(mid);
      E.applyMove(end, m, { trust: true });
      for (const pl of end.players) { pl.hand.sort(); pl.discard.sort(); }
      const key = JSON.stringify(end);
      if (seen.has(key)) continue;
      seen.add(key); kept++;
      pairs.push({ move: f.move, then: m });
    }
  });
  return pairs;
}
// Is `s` (reached from `from` by one action of `viewer`) still in the same turn?
function midTurn(s, from, viewer) {
  return !s.gameOver && s.era === from.era && s.round === from.round && s.turnIdx === from.turnIdx && s.actionsLeft === 1 && E.currentPlayer(s) === viewer;
}

// Guess the hidden cards, play `move` (and the planned second action `then`), and finish the game with the fast player.
// Returns the finished game. The same seed gives the same deal and dice for every move.
export function playOut(state, viewer, move, seed, then = null) {
  const dr = E.makeRng(seed);
  const d = determinize(state, viewer, dr);
  E.applyMove(d, move, { trust: true });
  // Planned second action, unless the first one closed the Cotton Market under a planned sale.
  if (then && midTurn(d, state, viewer) && !(then.type === 'sell' && then.sales.some((x) => x.dcm) && d.dcm.pos >= E.M(d).dcmX)) E.applyMove(d, then, { trust: true });
  return rollout(d, dr, viewer);
}

const modelUsable = (state, objective) => !!modelFor(state) && objective === modelObjective(state);
// "Play the move, then ask the model": the predicted final margin for viewer right after `move`, on one fixed guess at
// the hidden cards (the same guess for every move, so moves are compared on equal terms).
export function oneStep(state, move, viewer) {
  const d = determinize(state, viewer, E.makeRng(1));
  E.applyMove(d, move, { trust: true });
  if (d.gameOver) return state.players.length === 2 ? d.players[viewer].vp - d.players[1 - viewer].vp : outcome(d, viewer, 'place');
  return modelValue(modelFor(state), d, viewer);
}

// Value of `move` in one simulation: play the game out, or (valueTurns) a few turns and then ask the position model.
export function simulate(state, viewer, move, seed, then, objective) {
  const model = modelFor(state);
  if (!CONFIG.valueTurns || !modelUsable(state, objective)) return outcome(playOut(state, viewer, move, seed, then), viewer, objective);
  const rng = E.makeRng(seed), d = determinize(state, viewer, rng);
  let m = move;
  const ctx = { looks: 0 };
  for (let turns = 0; ;) {
    const { era, round, turnIdx } = d;
    E.applyMove(d, m, { trust: true });
    if (d.gameOver) return outcome(d, viewer, objective);
    if ((d.era !== era || d.round !== round || d.turnIdx !== turnIdx) && ++turns >= CONFIG.valueTurns) return modelValue(model, d, viewer);
    m = simMove(d, rng, viewer, ctx);
  }
}

function* searchGen(state, { budget = 1200, shortlist = null, seed = 12345, onProgress, exclude = [], objective = 'lead' } = {}) {
  if (shortlist === null) shortlist = CONFIG.shortlist || (budget >= CONFIG.deepBudget ? CONFIG.deepShortlist : shortlistFor(budget));
  const viewer = E.currentPlayer(state);
  const rng = E.makeRng(seed);
  const ex = new Set(exclude);
  let all = botMoves(state, E.legalMoves(state, { discard: 'auto', doublePair: 'auto' })).filter((m) => !ex.has(moveKey(m)));
  if (!all.length) all = E.legalMoves(state, { discard: 'auto' }).filter((m) => m.type === 'pass');
  if (all.length === 1) return { move: all[0], stats: [{ move: all[0], n: 0, mean: 0 }], close: null };

  // Shortlist by heuristic score, keeping the best move of each type for diversity.
  const scored = all.map((m) => ({ move: m, h: quickScore(state, m), n: 0, sum: 0, sumSq: 0, vals: [] }));
  scored.sort((a, b) => b.h - a.h);
  let cands = scored.slice(0, shortlist);
  if (CONFIG.modelShortlist && modelUsable(state, objective) && scored.length > shortlist) {
    const k = Math.min(CONFIG.modelShortlist, shortlist);
    cands = scored.slice(0, shortlist - k);
    for (const c of scored) c.v = cands.includes(c) ? -Infinity : oneStep(state, c.move, viewer);
    cands.push(...[...scored].sort((a, b) => b.v - a.v).slice(0, k));
  }
  for (const t of ['build', 'sell', 'network', 'loan', 'develop', 'pass']) {
    if (cands.length >= shortlist + 3) break;
    const b = scored.find((c) => c.move.type === t);
    if (b && !cands.includes(b)) cands.push(b);
  }

  // Item 8a: replace single actions by pairs for this turn. The second action is a plan, not a commitment:
  // the caller searches again after the first action (a sale may have revealed Cotton Market tiles).
  if (CONFIG.turnSearch && state.actionsLeft === 2) {
    const firsts = cands.slice(0, Math.min(CONFIG.turnFirsts, cands.length));
    for (const c of scored.slice(shortlist)) if (firsts.length < CONFIG.turnFirsts && !firsts.includes(c)) firsts.push(c);
    for (const c of cands) if (!firsts.includes(c)) firsts.push(c); // best of each type stays in
    cands = turnPairs(state, viewer, firsts, CONFIG.turnFirsts, CONFIG.turnSeconds, seed)
      .map((x) => ({ ...x, n: 0, sum: 0, sumSq: 0, vals: [] }));
    if (!cands.length) cands = scored.slice(0, shortlist);
  }

  // Successive halving with common random numbers: simulation k uses the same deal and dice for every
  // candidate, so per-simulation differences between two candidates are paired.
  let alive = [...cands];
  const rounds = Math.max(1, Math.ceil(Math.log2(alive.length)));
  const seeds = [];
  let used = 0;
  for (let r = 0; r < rounds && alive.length > 1; r++) {
    const per = Math.max(2, Math.floor((budget - used) / (alive.length * (rounds - r))));
    for (let k = 0; k < per; k++) {
      const idx = alive[0].n; // all alive candidates have the same count
      if (seeds.length <= idx) seeds.push(Math.floor(rng() * 2 ** 31));
      for (const c of alive) {
        const v = simulate(state, viewer, c.move, seeds[c.n], c.then, objective);
        c.n++; c.sum += v; c.sumSq += v * v; c.vals.push(v);
        used++;
        if (onProgress && used % 20 === 0) onProgress(Math.min(1, used / budget));
        yield;
      }
    }
    alive.sort((a, b) => b.sum / b.n - a.sum / a.n);
    alive = alive.slice(0, Math.max(1, Math.ceil(alive.length / 2)));
  }
  const ranked = cands.filter((c) => c.n > 0).sort((a, b) => (b.n - a.n) || (b.sum / b.n - a.sum / a.n));
  const best = alive[0];
  // One entry per first action (its best pair), so callers see alternatives to the move itself.
  const firstsSeen = new Set([moveKey(best.move)]);
  const shown = [best, ...ranked.filter((c) => { const k = moveKey(c.move); if (c === best || firstsSeen.has(k)) return false; firstsSeen.add(k); return true; })];
  return {
    move: best.move,
    plan: best.then || null,
    stats: shown.map((c) => ({ move: c.move, n: c.n, mean: c.sum / c.n, ...(c.then ? { then: c.then } : {}) })),
    close: closeCall(best, shown[1]),
  };
}

// One batch of simulations of one move, for searchWide: [value, own VP, strongest opponent's VP] per seed.
export function playBatch({ state, viewer, move, seeds, objective }) {
  return seeds.map((seed) => {
    const d = playOut(state, viewer, move, seed);
    return [outcome(d, viewer, objective), d.players[viewer].vp, Math.max(...d.players.filter((_, p) => p !== viewer).map((x) => x.vp))];
  });
}

/**
 * Max (experiment): every move botMoves allows is a candidate, with successive halving as in searchGen, split into
 * batches so several workers can share it. run(job) must resolve to playBatch(job). The result depends only on the
 * seed, not on how the batches are shared. Stats also carry vp: the predicted final scores [own, strongest opponent].
 */
export async function searchWide(state, { budget = 10000, objective = 'lead', seed = 12345, exclude = [], onProgress } = {}, run = async (job) => playBatch(job)) {
  const viewer = E.currentPlayer(state), rng = E.makeRng(seed), ex = new Set(exclude), CHUNK = 10;
  let all = botMoves(state, E.legalMoves(state, { discard: 'auto', doublePair: 'auto' })).filter((m) => !ex.has(moveKey(m)));
  if (!all.length) all = E.legalMoves(state, { discard: 'auto' }).filter((m) => m.type === 'pass');
  if (all.length === 1) return { move: all[0], plan: null, stats: [{ move: all[0], n: 0, mean: 0 }], close: null };
  const cands = all.map((move) => ({ move, vals: [], sum: 0, me: 0, opp: 0 }));
  const mean = (c) => c.sum / c.vals.length;
  const rounds = Math.ceil(Math.log2(cands.length)), seeds = [];
  let alive = cands, used = 0;
  for (let r = 0; r < rounds && alive.length > 1; r++) {
    const from = alive[0].vals.length, to = from + Math.max(2, Math.floor((budget - used) / (alive.length * (rounds - r))));
    while (seeds.length < to) seeds.push(Math.floor(rng() * 2 ** 31));
    await Promise.all(alive.map(async (c) => {
      const jobs = [];
      for (let k = from; k < to; k += CHUNK) {
        jobs.push(run({ state, viewer, move: c.move, seeds: seeds.slice(k, Math.min(k + CHUNK, to)), objective })
          .then((o) => { used += o.length; if (onProgress) onProgress(Math.min(1, used / budget)); return o; }));
      }
      for (const o of (await Promise.all(jobs)).flat()) { c.vals.push(o[0]); c.sum += o[0]; c.me += o[1]; c.opp += o[2]; }
    }));
    alive = [...alive].sort((a, b) => mean(b) - mean(a)).slice(0, Math.ceil(alive.length / 2));
  }
  const best = alive[0];
  const shown = [best, ...cands.filter((c) => c !== best).sort((a, b) => b.vals.length - a.vals.length || mean(b) - mean(a))];
  return {
    move: best.move, plan: null, close: closeCall(best, shown[1]),
    stats: shown.map((c) => ({ move: c.move, n: c.vals.length, mean: mean(c), vp: [c.me / c.vals.length, c.opp / c.vals.length] })),
  };
}

// Paired comparison of the chosen move with the runner-up over the simulations they share.
// close = the difference is within closeCallZ standard errors (the search can't tell them apart).
function closeCall(a, b) {
  if (!a || !b) return null;
  const n = Math.min(a.vals.length, b.vals.length);
  if (n < 2) return null;
  let sum = 0, sq = 0;
  for (let i = 0; i < n; i++) { const d = a.vals[i] - b.vals[i]; sum += d; sq += d * d; }
  const mean = sum / n, sd = Math.sqrt(Math.max(0, (sq - n * mean * mean) / (n - 1)));
  const se = sd / Math.sqrt(n);
  return { runnerUp: b.move, diff: mean, se, n, close: Math.abs(mean) < CONFIG.closeCallZ * se };
}
