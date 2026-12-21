// Bot: fast heuristic rollout policy + determinized Monte Carlo search with successive halving.
// Snapshot of bot.js on 2026-11-30 (before the 1 December items), kept for harness comparisons.
import * as E from '../engine.js';
import * as D from '../data.js';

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
function scoreTimes(s, level) { return s.era === 'canal' && level >= 2 ? 2 : 1; }

function sellReachable(s, p, loc) {
  const dist = E.distances(s, [loc]);
  for (const l of Object.keys(dist)) {
    if (E.M(s).tradeIcons.has(l) && s.dcm.pos < E.M(s).dcmX) return true;
    if ((s.board[l] || []).some((t) => t && t.ind === PORT && !t.flipped)) return true;
  }
  return false;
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
        const demand = 1 / (1 + idle / 3);
        v += sold === spec.cubes ? fw : fw * (canSell ? 0.55 : 0.25) * demand;
      }
      if (s.board[m.loc][m.slot]) { const o = s.board[m.loc][m.slot]; if (o.owner === p) v -= o.flipped ? TILES[o.ind][o.level].vp * (s.era === 'canal' && o.level === 1 ? 0 : 1) + 0.5 : flipWorth(s, o.ind, o.level, p) * 0.6 + o.cubes * 0.4; else v += 1; }
      if (m.double) v -= 2.5;
      if (s.era === 'canal' && c.level === 1 && m.ind !== SHIPYARD) v -= 0; // still scores once
      return v + 0.3;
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
      return v - cost * MONEY_VP - (s.era === 'rail' ? m.links.length * 0.6 : 0);
    }
    case 'develop': {
      let v = -0.8;
      for (const ind of m.inds) {
        const lv = E.lowestLevel(pl, ind);
        if (ind === SHIPYARD && lv === 0) v += 1.2;
        else if (lv === 1 && s.era === 'rail') v += 2.5;
        else if (lv === 1) v += 0.8;
        else v += 0.2;
      }
      return v - E.planIron(s, p, m.inds.length).cost * MONEY_VP - (s.era === 'rail' && s.round >= 8 ? 3 : 0);
    }
    case 'loan': {
      // Actions are the scarce resource: cash that unlocks builds is worth more than the income it costs.
      const levels = m.amount / 10;
      const v = (m.amount - levels * incomeRounds(s) * 0.5) * MONEY_VP;
      const lvlNow = E.incomeLevel(pl.incomeSpace);
      const liquidity = (pl.money < 8 ? 6 : pl.money < 15 ? 4 : pl.money < 25 ? 1.5 : -1) * (lvlNow > 0 ? 1 : 0.5);
      const late = s.era === 'rail' && s.round >= 5 ? (s.round - 4) * 0.8 : 0;
      return v + liquidity - late;
    }
    default: return -3;
  }
}

// Expert play rules the bot follows (owner feedback, game 1), refined in self-play:
// - loans are always the largest allowed amount (normally £30) ...
// - ... but only when short of cash (< LOAN_CASH_MAX) and never below income LOAN_FLOOR
//   (both found necessary in self-play: unlimited loans spiralled to income -10; a -3 floor trapped
//   a broke bot at £0 for the rest of the game);
// - never pass while a build, sale, link or loan is available, except in the last two Rail rounds
//   (develop vs pass is left to the search: forcing develop made a broke bot strip its own mat).
export const LOAN_FLOOR = -6, LOAN_CASH_MAX = 20;
export function botMoves(s, moves) {
  const pl = s.players[E.currentPlayer(s)];
  const lvl = E.incomeLevel(pl.incomeSpace);
  moves = moves.filter((m) => m.type !== 'loan' || (pl.money < LOAN_CASH_MAX && lvl - m.amount / 10 >= LOAN_FLOOR));
  let maxLoan = 0;
  for (const m of moves) if (m.type === 'loan' && m.amount > maxLoan) maxLoan = m.amount;
  const lateRail = s.era === 'rail' && s.round >= E.roundsInEra(s) - 1;
  const productive = moves.some((m) => m.type === 'build' || m.type === 'sell' || m.type === 'network' || m.type === 'loan');
  return moves.filter((m) => (m.type !== 'loan' || m.amount === maxLoan) && (m.type !== 'pass' || !productive || lateRail));
}

export function policyMove(s, rng, noise = 1.5) {
  return E.withCoalMemo(() => {
    const moves = botMoves(s, E.legalMoves(s, { discard: 'auto', doublePair: 'auto' }));
    let best = null, bv = -Infinity;
    for (const m of moves) {
      const v = quickScore(s, m) + rng() * noise;
      if (v > bv) { bv = v; best = m; }
    }
    return best;
  });
}

export function rollout(s, rng) {
  let guard = 0;
  while (!s.gameOver && guard++ < 400) E.applyMove(s, policyMove(s, rng), { trust: true });
  return s;
}

// Value of a finished game for player p: VP margin (plus a small tiebreak term).
// Value of a finished game for player p.
//  'lead' (default): VP margin over the strongest opponent;  'vp': own VP only.
// Small income tiebreak in both (the official tiebreak after VP).
export const OBJECTIVES = { lead: 'Beat the leader', vp: 'Maximise own VP' };
export function outcome(s, p, objective = 'lead') {
  const me = s.players[p];
  let best = null;
  for (let q = 0; q < s.players.length; q++) if (q !== p && (best === null || s.players[q].vp > s.players[best].vp)) best = q;
  const tb = 0.01 * E.incomeLevel(me.incomeSpace);
  if (objective === 'vp') return me.vp + tb;
  const opp = s.players[best];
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
function* searchGen(state, { budget = 1200, shortlist = null, seed = 12345, onProgress, exclude = [], objective = 'lead' } = {}) {
  if (shortlist === null) shortlist = Math.max(4, Math.min(12, Math.floor(budget / 30)));
  const viewer = E.currentPlayer(state);
  const rng = E.makeRng(seed);
  const ex = new Set(exclude);
  let all = botMoves(state, E.legalMoves(state, { discard: 'auto', doublePair: 'auto' })).filter((m) => !ex.has(moveKey(m)));
  if (!all.length) all = E.legalMoves(state, { discard: 'auto' }).filter((m) => m.type === 'pass');
  if (all.length === 1) return { move: all[0], stats: [{ move: all[0], n: 0, mean: 0 }] };

  // Shortlist by heuristic score, keeping the best move of each type for diversity.
  const scored = all.map((m) => ({ move: m, h: quickScore(state, m), n: 0, sum: 0, sumSq: 0 }));
  scored.sort((a, b) => b.h - a.h);
  const cands = scored.slice(0, shortlist);
  // Keep the best move of each type so no kind of action goes untested (up to a cap).
  for (const t of ['build', 'sell', 'network', 'loan', 'develop']) {
    if (cands.length >= shortlist + 3) break;
    const b = scored.find((c) => c.move.type === t);
    if (b && !cands.includes(b)) cands.push(b);
  }
  if (!cands.some((c) => c.move.type === 'pass')) { const p = scored.find((c) => c.move.type === 'pass'); if (p && cands.length < 3) cands.push(p); }

  // Successive halving over the rollout budget. Common random numbers across candidates.
  let alive = [...cands];
  const rounds = Math.max(1, Math.ceil(Math.log2(alive.length)));
  let used = 0;
  for (let r = 0; r < rounds && alive.length > 1; r++) {
    const per = Math.max(2, Math.floor(budget / (alive.length * rounds)));
    for (let k = 0; k < per; k++) {
      const detSeed = Math.floor(rng() * 2 ** 31);
      for (const c of alive) {
        const dr = E.makeRng(detSeed);
        const d = determinize(state, viewer, dr);
        E.applyMove(d, c.move, { trust: true });
        rollout(d, dr);
        const v = outcome(d, viewer, objective);
        c.n++; c.sum += v; c.sumSq += v * v;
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
  return {
    move: best.move,
    stats: ranked.map((c) => ({ move: c.move, n: c.n, mean: c.sum / c.n })),
  };
}
