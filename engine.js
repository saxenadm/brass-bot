// Rules engine for Brass: Lancashire, community 2-player variant.
// State is a plain JSON-compatible object so it can be cloned and serialised.
import * as D from './data.js';

const { COTTON, PORT, SHIPYARD, IRON, COAL, TILES } = D;
// Map and variant of a state (older saved states default to the 2-player community variant).
export const M = (s) => D.MAPS[s.map || 'alternate'];
export const V = (s) => D.VARIANTS[s.variant || 'alt-2p'];
export const numPlayers = (s) => s.players.length;

// ---------------------------------------------------------------------------
// RNG
// ---------------------------------------------------------------------------
export function makeRng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------------------------------------------------------------------------
// Income track
// ---------------------------------------------------------------------------
export const MAX_SPACE = 99;
export function incomeLevel(space) {
  if (space <= 10) return space - 10;
  if (space <= 30) return 1 + Math.floor((space - 11) / 2);
  if (space <= 60) return 11 + Math.floor((space - 31) / 3);
  return Math.min(30, 21 + Math.floor((space - 61) / 4));
}
export function topSpaceOfLevel(level) {
  if (level <= 0) return level + 10;
  if (level <= 10) return 10 + 2 * level;
  if (level <= 20) return 30 + 3 * (level - 10);
  return Math.min(MAX_SPACE, 60 + 4 * (level - 20));
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------
function newMat() {
  const mat = {};
  for (const ind of D.INDUSTRIES) {
    mat[ind] = {};
    for (const [lvl, s] of Object.entries(TILES[ind])) mat[ind][lvl] = s.count;
  }
  return mat;
}

/**
 * opts: variant ('alt-2p' default), seed, startPlayer (that player first, others in seat order)
 * or turnOrder (explicit list of player indices).
 */
export function newGame({ seed = 1, startPlayer = null, turnOrder = null, variant = 'alt-2p' } = {}) {
  const v = D.VARIANTS[variant];
  if (!v) throw new Error(`unknown variant ${variant}`);
  const map = D.MAPS[v.map];
  if (!map) throw new Error(`map "${v.map}" is not available yet`);
  if (!v.dcmTiles) throw new Error(`Distant Cotton Market tiles for ${v.label} are not confirmed yet`);
  const n = v.players;
  const rng = makeRng(seed);
  const deck = shuffle([...v.deck], rng); // deck[deck.length-1] is the top card
  const underTile = deck.splice(0, n);     // Canal Era: 1 card per player beneath the Deck tile, unused
  const players = [];
  for (let p = 0; p < n; p++) {
    players.push({
      money: v.startMoney, incomeSpace: D.START_INCOME_SPACE, vp: 0, spent: 0,
      hand: deck.splice(deck.length - D.HAND_SIZE, D.HAND_SIZE), discard: [],
      mat: newMat(), linksLeft: D.LINK_TILES_PER_PLAYER,
    });
  }
  const board = {};
  for (const [loc, slots] of Object.entries(map.locations)) board[loc] = slots.map(() => null);
  const seats = [...Array(n).keys()];
  const order = turnOrder ? [...turnOrder]
    : startPlayer === null ? shuffle(seats, rng)
      : [...seats.slice(startPlayer), ...seats.slice(0, startPlayer)];
  return {
    variant, map: v.map, era: 'canal', round: 1, turnOrder: order, turnIdx: 0, actionsLeft: 1, gameOver: false,
    players, board, links: map.links.map(() => null),
    coalMarket: map.coalMarket.length, ironMarket: map.ironMarket.length,
    dcm: { pos: 0, pile: shuffle([...v.dcmTiles], rng), discards: [] },
    deck, underTile, deckAtRoundStart: deck.length, seed: Math.floor(rng() * 2 ** 31),
  };
}
export function roundsInEra(s) { return D.roundsPerEra(V(s))[s.era]; }
// Loans: always allowed in the Canal Era. In the Rail Era the Deck tile has 2 cards per player beneath it;
// the round that draws those last cards is the last loan round (2p: rounds 1-6, 3p: 1-5, 4p: 1-4).
export function loansAllowed(s) {
  if (s.era === 'canal') return true;
  if (s.deckAtRoundStart === undefined) return s.round <= roundsInEra(s) - 4; // states saved before this field
  return s.deckAtRoundStart >= 2 * s.players.length;
}

export const clone = (s) => structuredClone(s);
export const currentPlayer = (s) => s.turnOrder[s.turnIdx];
function rngFor(s) { const r = makeRng(s.seed); s.seed = (s.seed * 1103515245 + 12345) & 0x7fffffff; return r; }

// ---------------------------------------------------------------------------
// Board queries
// ---------------------------------------------------------------------------
function adjacency(s, extraLinks = []) {
  const adj = {};
  const m = M(s);
  for (const l of m.allLocations) adj[l] = [];
  m.links.forEach(([a, b], i) => {
    if (s.links[i] || extraLinks.includes(i)) { adj[a].push(b); adj[b].push(a); }
  });
  return adj;
}
// BFS distance (in links) from any of `from` over built links. Cached by link layout.
const DIST_CACHES = {};
export function distances(s, from, extraLinks = []) {
  const map = M(s);
  const DIST_CACHE = DIST_CACHES[map.id] || (DIST_CACHES[map.id] = new Map());
  const LOC_IDX = map.locIdx;
  let mask = 0;
  for (let i = 0; i < s.links.length; i++) if (s.links[i]) mask += 2 ** i; // < 2^53 for up to 52 links
  for (const i of extraLinks) if (!s.links[i]) mask += 2 ** i;
  let fk = 0;
  for (const f of from) fk = fk * 64 + LOC_IDX[f] + 1;
  const key = `${mask}|${fk}`;
  if (from.length > 4) throw new Error('distances: too many sources');
  const hit = DIST_CACHE.get(key);
  if (hit) return hit;
  const adj = adjacency(s, extraLinks);
  const dist = {};
  const q = [];
  for (const f of from) { if (dist[f] === undefined) { dist[f] = 0; q.push(f); } }
  while (q.length) {
    const x = q.shift();
    for (const y of adj[x]) if (dist[y] === undefined) { dist[y] = dist[x] + 1; q.push(y); }
  }
  if (DIST_CACHE.size > 20000) DIST_CACHE.clear();
  DIST_CACHE.set(key, dist);
  return dist;
}
// Tile list cache, keyed by board object; invalidated whenever a tile is placed/removed (setTile).
const TILE_CACHE = new WeakMap();
export function tiles(s) {
  let list = TILE_CACHE.get(s.board);
  if (list) return list;
  list = [];
  for (const loc in s.board) {
    const slots = s.board[loc];
    for (let i = 0; i < slots.length; i++) if (slots[i]) list.push([loc, i, slots[i]]);
  }
  TILE_CACHE.set(s.board, list);
  return list;
}
export function setTile(s, loc, slot, t) {
  s.board[loc][slot] = t;
  TILE_CACHE.delete(s.board);
}
function locHasPortTile(s, loc) { return (s.board[loc] || []).some((t) => t && t.ind === PORT); }
function isTradeLoc(s, loc) { return M(s).tradeIcons.has(loc) || locHasPortTile(s, loc); }
export function tradeConnected(s, from, extraLinks = []) {
  const dist = distances(s, from, extraLinks);
  return Object.keys(dist).some((l) => isTradeLoc(s, l));
}
export function hasPresence(s, p) {
  for (const [, , t] of tiles(s)) if (t.owner === p) return true;
  return s.links.some((l) => l && l.owner === p);
}
export function network(s, p) {
  const net = new Set();
  for (const [loc, , t] of tiles(s)) if (t.owner === p) net.add(loc);
  M(s).links.forEach(([a, b], i) => { if (s.links[i] && s.links[i].owner === p) { net.add(a); net.add(b); } });
  return net;
}
function cubesOnBoard(s, ind) {
  let n = ind === COAL ? s.coalMarket : s.ironMarket;
  for (const [, , t] of tiles(s)) if (t.ind === ind) n += t.cubes;
  return n;
}

// ---------------------------------------------------------------------------
// Markets
// ---------------------------------------------------------------------------
const marketPrices = (s, ind) => (ind === COAL ? M(s).coalMarket : M(s).ironMarket);
function marketBuyCost(count, n, prices) {
  let cost = 0;
  for (let k = 0; k < n; k++) {
    const idx = prices.length - count + k; // cheapest occupied space
    cost += idx < prices.length ? prices[idx] : D.EMPTY_MARKET_PRICE;
  }
  return cost;
}

// Plan to consume `n` coal for a build at `from` (array of locations).
// Free coal from the closest connected unflipped mines; tie -> prefer own mine.
export function planCoal(s, p, from, n, extraLinks = [], used = null, picks = null) {
  if (n === 0) return { ok: true, takes: [], market: 0, cost: 0 };
  const dist = distances(s, from, extraLinks);
  const mines = [];
  for (const [loc, slot, t] of tiles(s)) {
    const cubes = t.cubes - (used ? used[loc + '|' + slot] || 0 : 0);
    if (t.ind === COAL && !t.flipped && cubes > 0 && dist[loc] !== undefined)
      mines.push({ loc, slot, d: dist[loc], own: t.owner === p ? 0 : 1, cubes });
  }
  mines.sort((a, b) => a.d - b.d || a.own - b.own);
  const takes = [];
  let need = n;
  if (picks) {
    // The player's choice among equally close mines, one 'loc|slot' (or null = default) per cube.
    for (let c = 0; need > 0; c++) {
      const left = mines.filter((m) => m.cubes > 0);
      if (!left.length) break;
      let m = left[0];
      if (picks[c]) { m = left.find((x) => x.d === left[0].d && `${x.loc}|${x.slot}` === picks[c]); if (!m) return { ok: false }; }
      const t = takes.find((x) => x.loc === m.loc && x.slot === m.slot);
      if (t) t.k++; else takes.push({ loc: m.loc, slot: m.slot, k: 1 });
      m.cubes--; need--;
    }
  } else for (const m of mines) {
    if (!need) break;
    const k = Math.min(need, m.cubes);
    takes.push({ loc: m.loc, slot: m.slot, k });
    need -= k;
  }
  if (!need) return { ok: true, takes, market: 0, cost: 0 };
  if (!Object.keys(dist).some((l) => isTradeLoc(s, l))) return { ok: false };
  const mkt = Math.max(0, s.coalMarket - (used ? used.market || 0 : 0));
  return { ok: true, takes, market: need, cost: marketBuyCost(mkt, need, M(s).coalMarket) };
}
// Where each coal cube of a build or rail move comes from, one step per cube: the equally close mines it may come from
// (options, as 'loc|slot'; empty = the market) and the one taken (picks[k] if allowed, else the default). Coal must come
// from the closest connected mine; between equally close mines the player chooses (move.coal holds the choice).
export function coalSteps(s, move, picks = move.coal || []) {
  const p = currentPlayer(s), steps = [], used = { market: 0 }, placed = [];
  const step = (from, extra) => {
    const dist = distances(s, from, extra), mines = [];
    for (const [loc, slot, t] of tiles(s)) {
      const cubes = t.cubes - (used[loc + '|' + slot] || 0);
      if (t.ind === COAL && !t.flipped && cubes > 0 && dist[loc] !== undefined) mines.push({ key: `${loc}|${slot}`, loc, owner: t.owner, cubes, d: dist[loc], own: t.owner === p ? 0 : 1 });
    }
    mines.sort((a, b) => a.d - b.d || a.own - b.own);
    const options = mines.filter((m) => m.d === (mines[0] && mines[0].d));
    const k = steps.length, want = picks[k] && options.find((m) => m.key === picks[k]);
    const pick = want || options[0] || null;
    if (pick) used[pick.key] = (used[pick.key] || 0) + 1; else used.market++;
    steps.push({ options, pick: pick ? pick.key : null, valid: !picks[k] || !!want });
  };
  if (move.type === 'build') {
    const n = TILES[move.ind][lowestLevel(s.players[p], move.ind)].coal;
    for (let c = 0; c < n; c++) step([move.loc], []);
  } else if (move.type === 'network' && s.era === 'rail') {
    for (const i of move.links) { placed.push(i); step(M(s).links[i].slice(0, 2), placed); }
  }
  return steps;
}
// Iron needs no connection. Any unflipped Iron Works; prefer own, then most cubes.
export function planIron(s, p, n) {
  if (n === 0) return { ok: true, takes: [], market: 0, cost: 0 };
  const works = [];
  for (const [loc, slot, t] of tiles(s))
    if (t.ind === IRON && !t.flipped && t.cubes > 0) works.push({ loc, slot, own: t.owner === p ? 0 : 1, cubes: t.cubes });
  works.sort((a, b) => a.own - b.own || b.cubes - a.cubes);
  const takes = [];
  let need = n;
  for (const w of works) {
    if (!need) break;
    const k = Math.min(need, w.cubes);
    takes.push({ loc: w.loc, slot: w.slot, k });
    need -= k;
  }
  return { ok: true, takes, market: need, cost: need ? marketBuyCost(s.ironMarket, need, M(s).ironMarket) : 0 };
}
function flip(s, t) {
  if (t.flipped) return;
  t.flipped = true;
  const pl = s.players[t.owner];
  pl.incomeSpace = Math.min(MAX_SPACE, pl.incomeSpace + TILES[t.ind][t.level].income);
}
function executePlan(s, plan, ind) {
  for (const { loc, slot, k } of plan.takes) {
    const t = s.board[loc][slot];
    t.cubes -= k;
    if (t.cubes === 0) flip(s, t);
  }
  if (ind === COAL) s.coalMarket = Math.max(0, s.coalMarket - plan.market);
  else s.ironMarket = Math.max(0, s.ironMarket - plan.market);
}
function sellCubesToMarket(s, t) {
  const prices = marketPrices(s, t.ind);
  const key = t.ind === COAL ? 'coalMarket' : 'ironMarket';
  let income = 0;
  while (t.cubes > 0 && s[key] < prices.length) {
    income += prices[prices.length - 1 - s[key]]; // most expensive empty space
    s[key]++;
    t.cubes--;
  }
  s.players[t.owner].money += income;
  if (t.cubes === 0) flip(s, t);
  return income;
}

// ---------------------------------------------------------------------------
// Mat helpers
// ---------------------------------------------------------------------------
export function lowestLevel(pl, ind) {
  for (let l = D.MIN_LEVEL[ind]; l <= D.MAX_LEVEL[ind]; l++) if (pl.mat[ind][l] > 0) return l;
  return null;
}
function eraAllows(era, rule) {
  if (rule === D.NEVER) return false;
  if (rule === D.CANAL_ONLY) return era === 'canal';
  if (rule === D.RAIL_ONLY) return era === 'rail';
  return true;
}

// Slots where player p may place their next `ind` tile at `loc` (ignores card & cost).
export function buildSlots(s, p, loc, ind) {
  const slots = s.board[loc];
  if (!slots) return [];
  const pl = s.players[p];
  const level = lowestLevel(pl, ind);
  if (level === null || !eraAllows(s.era, TILES[ind][level].era)) return [];
  const spec = M(s).locations[loc];
  const mineHere = slots.some((t) => t && t.owner === p);
  const res = [];
  if (!(s.era === 'canal' && mineHere)) {
    const single = spec.findIndex((a, i) => !slots[i] && a.length === 1 && a[0] === ind);
    const mixed = spec.findIndex((a, i) => !slots[i] && a.length > 1 && a.includes(ind));
    if (single >= 0) res.push(single);
    else if (mixed >= 0) res.push(mixed);
  }
  slots.forEach((t, i) => {
    if (!t || t.ind !== ind || t.level >= level) return;
    if (t.owner === p) res.push(i);
    else if ((ind === COAL || ind === IRON) && cubesOnBoard(s, ind) === 0 && !(s.era === 'canal' && mineHere)) res.push(i);
  });
  return res;
}

// Full cost check for a build. Returns null if impossible.
let COAL_MEMO = null; // per-legalMoves memo of coal plans by location
export function buildCost(s, p, loc, ind) {
  const level = lowestLevel(s.players[p], ind);
  const spec = TILES[ind][level];
  let coal;
  if (COAL_MEMO && spec.coal === 1) {
    coal = COAL_MEMO.get(loc);
    if (!coal) { coal = planCoal(s, p, [loc], 1); COAL_MEMO.set(loc, coal); }
  } else coal = planCoal(s, p, [loc], spec.coal);
  if (!coal.ok) return null;
  const iron = planIron(s, p, spec.iron);
  const total = spec.cost + coal.cost + iron.cost;
  if (total > s.players[p].money) return null;
  return { total, coal, iron, level };
}

// ---------------------------------------------------------------------------
// Legal moves
// ---------------------------------------------------------------------------
const cardLoc = (c) => (c.startsWith('L:') ? c.slice(2) : null);
const cardInd = (c) => (c.startsWith('I:') ? c.slice(2) : null);
const uniq = (a) => [...new Set(a)];

function buildMovesFor(s, p, cards, loc, ind, out, seen) {
  for (const slot of buildSlots(s, p, loc, ind)) {
    const key = `${loc}|${slot}|${ind}|${cards.join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (buildCost(s, p, loc, ind)) out.push({ type: 'build', cards, loc, slot, ind });
  }
}

// Where a rail move's coal comes from, as a canonical string (each cube's mine, then the market count); null if impossible.
export function railCoalSources(s, p, links) {
  const used = { market: 0 }, placed = [], src = [];
  for (const i of links) {
    placed.push(i);
    const plan = planCoal(s, p, M(s).links[i].slice(0, 2), 1, placed, used);
    if (!plan.ok) return null;
    for (const t of plan.takes) { used[t.loc + '|' + t.slot] = (used[t.loc + '|' + t.slot] || 0) + t.k; src.push(t.loc + '|' + t.slot); }
    used.market += plan.market;
  }
  return src.sort().join(',') + '/' + used.market;
}

export function railCoalOk(s, p, links) {
  // Each rail link consumes 1 coal, connected after placement. Evaluate sequentially without mutating.
  const used = { market: 0 };
  let cost = 0;
  const placed = [];
  for (const i of links) {
    placed.push(i);
    const plan = planCoal(s, p, M(s).links[i].slice(0, 2), 1, placed, used);
    if (!plan.ok) return null;
    cost += plan.cost;
    for (const t of plan.takes) used[t.loc + '|' + t.slot] = (used[t.loc + '|' + t.slot] || 0) + t.k;
    used.market += plan.market;
  }
  return cost;
}

/**
 * opts.discard(state, p, hand) -> card to use for non-build actions (default: every distinct card).
 */
export function withCoalMemo(fn) {
  if (COAL_MEMO) return fn();
  COAL_MEMO = new Map();
  try { return fn(); } finally { COAL_MEMO = null; }
}
export function legalMoves(s, opts = {}) {
  if (s.gameOver) return [];
  return withCoalMemo(() => legalMovesInner(s, opts));
}
function legalMovesInner(s, opts) {
  const p = currentPlayer(s);
  const pl = s.players[p];
  const hand = pl.hand;
  const moves = [];
  const distinct = uniq(hand);
  const net = network(s, p);
  const presence = hasPresence(s, p);
  const seen = new Set();

  // Build with a single card
  for (const c of distinct) {
    const l = cardLoc(c);
    if (l) { if (s.board[l]) for (const ind of D.INDUSTRIES) buildMovesFor(s, p, [c], l, ind, moves, seen); continue; }
    const ind = cardInd(c);
    if (c === 'U') continue;
    for (const loc of Object.keys(M(s).locations))
      if (!presence || net.has(loc)) buildMovesFor(s, p, [c], loc, ind, moves, seen);
  }
  // 'auto' card choice: discard the card(s) that enable the fewest builds.
  let ranked = null;
  if (opts.discard === 'auto' || opts.doublePair === 'auto') {
    const use = {};
    for (const c of distinct) use[c] = 0;
    for (const m of moves) use[m.cards[0]]++;
    ranked = [...hand].sort((a, b) => use[a] - use[b] || (a < b ? 1 : -1));
  }
  const anyCards = opts.discard === 'auto' ? [ranked[0]] : opts.discard ? [opts.discard(s, p, hand)] : distinct;
  // Double-action build: any 2 cards as any location card.
  if (s.actionsLeft === 2 && hand.length >= 2) {
    const pair = opts.doublePair === 'auto' ? [ranked[0], ranked[1]] : opts.doublePair ? opts.doublePair(s, p, hand) : [hand[0], hand[1]];
    const covered = opts.allDoubles ? new Set() : new Set(moves.map((m) => `${m.loc}|${m.slot}|${m.ind}`));
    for (const loc of Object.keys(M(s).locations))
      for (const ind of D.INDUSTRIES)
        for (const slot of buildSlots(s, p, loc, ind)) {
          if (covered.has(`${loc}|${slot}|${ind}`)) continue;
          if (buildCost(s, p, loc, ind)) moves.push({ type: 'build', cards: pair, loc, slot, ind, double: true });
        }
  }

  for (const card of anyCards) {
    // Network
    if (pl.linksLeft > 0) {
      const adjOk = (i, extra = new Set()) => { const [a, b] = M(s).links[i]; return net.has(a) || net.has(b) || extra.has(a) || extra.has(b); };
      if (s.era === 'canal') {
        if (pl.money >= D.LINK_COST_CANAL)
          M(s).links.forEach(([, , canal], i) => { if (canal && !s.links[i] && adjOk(i)) moves.push({ type: 'network', cards: [card], links: [i] }); });
      } else {
        const singles = [];
        M(s).links.forEach((l, i) => {
          if (s.links[i] || l[3] === false || !adjOk(i)) return;
          const c = railCoalOk(s, p, [i]);
          if (c !== null && pl.money >= D.LINK_COST_RAIL_1 + c) { moves.push({ type: 'network', cards: [card], links: [i] }); }
          if (c !== null) singles.push(i);
        });
        if (pl.linksLeft >= 2 && pl.money >= D.LINK_COST_RAIL_2) {
          for (const i of singles) {
            const extra = new Set(M(s).links[i].slice(0, 2));
            M(s).links.forEach((l2, j) => {
              if (j === i || s.links[j] || l2[3] === false || !adjOk(j, extra)) return;
              // The same pair in the other order, already listed, unless the order changes where the coal comes from
              // (game 9: Preston–Blackburn first lets Preston–Southport use the same mine).
              if (adjOk(j) && j < i && singles.includes(j) && railCoalSources(s, p, [i, j]) === railCoalSources(s, p, [j, i])) return;
              const c = railCoalOk(s, p, [i, j]);
              if (c !== null && pl.money >= D.LINK_COST_RAIL_2 + c) moves.push({ type: 'network', cards: [card], links: [i, j] });
            });
          }
        }
      }
    }
    // Develop
    const devInds = D.INDUSTRIES.filter((ind) => lowestLevel(pl, ind) !== null);
    for (let a = 0; a < devInds.length; a++) {
      const iron1 = planIron(s, p, 1);
      if (iron1.cost <= pl.money) moves.push({ type: 'develop', cards: [card], inds: [devInds[a]] });
      for (let b = a; b < devInds.length; b++) {
        if (a === b) { const lv = lowestLevel(pl, devInds[a]); const left = Object.entries(pl.mat[devInds[a]]).reduce((n, [l, c]) => n + (+l >= lv ? c : 0), 0); if (left < 2) continue; }
        if (planIron(s, p, 2).cost <= pl.money) moves.push({ type: 'develop', cards: [card], inds: [devInds[a], devInds[b]] });
      }
    }
    // Sell
    for (const sales of sellOptions(s, p, opts.sellCap)) moves.push({ type: 'sell', cards: [card], sales });
    // Loan
    const lvl = incomeLevel(pl.incomeSpace);
    const loansOk = loansAllowed(s);
    if (loansOk) for (const amt of [10, 20, 30]) if (lvl - amt / 10 >= -10) moves.push({ type: 'loan', cards: [card], amount: amt });
    // Pass
    moves.push({ type: 'pass', cards: [card] });
  }
  return moves;
}

// Each own unflipped mill (board order) with where it could sell: connected unflipped ports, then the distant market.
export function sellChoices(s, p) {
  const mills = [];
  for (const [loc, slot, t] of tiles(s)) if (t.owner === p && t.ind === COTTON && !t.flipped) mills.push({ loc, slot });
  if (!mills.length) return { mills, choices: [] };
  const ports = [];
  for (const [loc, slot, t] of tiles(s)) if (t.ind === PORT && !t.flipped) ports.push({ loc, slot });
  const choices = mills.map((m) => {
    const dist = distances(s, [m.loc]);
    const opts = ports.filter((pt) => dist[pt.loc] !== undefined).map((pt) => ({ port: [pt.loc, pt.slot] }));
    if (s.dcm.pos < M(s).dcmX && Object.keys(dist).some((l) => isTradeLoc(s, l))) opts.push({ dcm: true });
    return opts;
  });
  return { mills, choices };
}

// Enumerate sell plans: each own unflipped mill -> skip | a connected unflipped port | 'dcm'. Sales to ports come first,
// then the distant market, each in board order. The cap only guards against a runaway list: until 5 December it was 64,
// which hid every four-mill sale in game 6 (647 plans there; 32 of 44,799 self-play positions had more than 64).
// Positions with 64 plans or fewer list exactly what they did before.
export const SELL_CAP = 4096;
export function sellOptions(s, p, cap = SELL_CAP) {
  const { mills, choices } = sellChoices(s, p);
  if (!mills.length) return [];
  const res = [];
  const rec = (i, acc, usedPorts) => {
    if (res.length >= cap) return;
    if (i === mills.length) {
      if (acc.length) res.push([...acc.filter((x) => x.port), ...acc.filter((x) => x.dcm)]);
      return;
    }
    rec(i + 1, acc, usedPorts);
    for (const o of choices[i]) {
      if (o.port && usedPorts.has(o.port.join('|'))) continue;
      const entry = { mill: [mills[i].loc, mills[i].slot], ...o };
      if (o.port) { usedPorts.add(o.port.join('|')); rec(i + 1, [...acc, entry], usedPorts); usedPorts.delete(o.port.join('|')); }
      else rec(i + 1, [...acc, entry], usedPorts);
    }
  };
  rec(0, [], new Set());
  return res;
}

// ---------------------------------------------------------------------------
// Apply moves
// ---------------------------------------------------------------------------
export class IllegalMove extends Error {}

function takeCards(pl, cards) {
  for (const c of cards) {
    let i = pl.hand.indexOf(c);
    if (i < 0) i = pl.hand.indexOf('U'); // unknown opponent hand in live games
    if (i < 0) throw new IllegalMove(`card ${c} not in hand`);
    pl.hand.splice(i, 1);
    pl.discard.push(c);
  }
}

/**
 * Apply a move in place. opts.dcmTiles: list of tile values actually drawn (live games).
 * Validates legality against legalMoves unless opts.trust.
 */
export function applyMove(s, move, opts = {}) {
  const p = currentPlayer(s);
  const pl = s.players[p];
  if (!opts.trust && !isLegal(s, move)) throw new IllegalMove(`illegal move: ${JSON.stringify(move)}`);
  takeCards(pl, move.cards);
  const result = {};
  switch (move.type) {
    case 'build': doBuild(s, p, move); break;
    case 'network': doNetwork(s, p, move); break;
    case 'develop': doDevelop(s, p, move); break;
    case 'sell': result.dcm = doSell(s, p, move, opts.dcmTiles); break;
    case 'loan': {
      const lvl = incomeLevel(pl.incomeSpace) - move.amount / 10;
      pl.incomeSpace = topSpaceOfLevel(lvl);
      pl.money += move.amount;
      break;
    }
    case 'pass': break;
    default: throw new IllegalMove('unknown move type');
  }
  s.actionsLeft -= move.double ? 2 : 1;
  if (s.actionsLeft <= 0 || pl.hand.length === 0) endTurn(s, opts);
  return result;
}

// The coal choice is checked separately (coalSteps): legalMoves lists each move once, with the default coal.
const moveKey = ({ coal, ...m }) => JSON.stringify({ ...m, cards: [...m.cards].sort(), ...(m.links ? { links: [...m.links].sort((a, b) => a - b) } : {}) });
export function isLegal(s, move) {
  const pl = s.players[currentPlayer(s)];
  // Opponent's hand may be unknown ('U'): check against the move with cards substituted.
  const handCopy = [...pl.hand];
  for (const c of move.cards) {
    let i = handCopy.indexOf(c);
    if (i < 0) i = handCopy.indexOf('U');
    if (i < 0) return false;
    handCopy.splice(i, 1);
  }
  const s2 = { ...s, players: s.players.map((x, i) => (i === currentPlayer(s) ? { ...x, hand: [...move.cards, ...handCopy] } : x)) };
  const pair = move.double ? () => move.cards : undefined;
  const nonBuild = move.type !== 'build';
  const legal = legalMoves(s2, { discard: nonBuild ? () => move.cards[0] : undefined, doublePair: pair, allDoubles: true, sellCap: Infinity });
  const k = moveKey(move);
  if (move.coal && !coalSteps(s, move).every((x) => x.valid)) return false;
  return legal.some((m) => moveKey(m) === k);
}

function doBuild(s, p, m) {
  const pl = s.players[p];
  const c = buildCost(s, p, m.loc, m.ind);
  const spec = TILES[m.ind][c.level];
  if (m.coal) c.coal = planCoal(s, p, [m.loc], spec.coal, [], null, m.coal); // same cost: only equally close mines differ
  pl.money -= c.total;
  pl.spent += c.total;
  executePlan(s, c.coal, COAL);
  executePlan(s, c.iron, IRON);
  pl.mat[m.ind][c.level]--;
  const tile = { owner: p, ind: m.ind, level: c.level, flipped: false, cubes: spec.cubes };
  setTile(s, m.loc, m.slot, tile); // overbuilt tile (if any) is removed from the game
  if (m.ind === SHIPYARD) flip(s, tile);
  if (m.ind === IRON) sellCubesToMarket(s, tile);
  if (m.ind === COAL && tradeConnected(s, [m.loc])) sellCubesToMarket(s, tile);
}

function doNetwork(s, p, m) {
  const pl = s.players[p];
  if (s.era === 'canal') {
    s.links[m.links[0]] = { owner: p, kind: 'canal' };
    pl.money -= D.LINK_COST_CANAL; pl.spent += D.LINK_COST_CANAL; pl.linksLeft--;
    return;
  }
  const base = m.links.length === 2 ? D.LINK_COST_RAIL_2 : D.LINK_COST_RAIL_1;
  let total = base;
  m.links.forEach((i, k) => {
    s.links[i] = { owner: p, kind: 'rail' };
    const plan = planCoal(s, p, M(s).links[i].slice(0, 2), 1, [], null, m.coal ? [m.coal[k]] : null);
    total += plan.cost;
    executePlan(s, plan, COAL);
    pl.linksLeft--;
  });
  pl.money -= total; pl.spent += total;
}

function doDevelop(s, p, m) {
  const pl = s.players[p];
  for (const ind of m.inds) {
    const plan = planIron(s, p, 1);
    pl.money -= plan.cost; pl.spent += plan.cost;
    executePlan(s, plan, IRON);
    pl.mat[ind][lowestLevel(pl, ind)]--;
  }
}

function doSell(s, p, m, dcmTiles) {
  const drawn = [];
  for (const sale of m.sales) {
    const mill = s.board[sale.mill[0]][sale.mill[1]];
    if (sale.port) {
      flip(s, s.board[sale.port[0]][sale.port[1]]);
      flip(s, mill);
    } else {
      if (s.dcm.pos >= M(s).dcmX) break;
      let v;
      if (dcmTiles && dcmTiles.length > drawn.length) {
        v = dcmTiles[drawn.length];
        const i = s.dcm.pile.indexOf(v);
        if (i >= 0) s.dcm.pile.splice(i, 1);
      } else {
        if (!s.dcm.pile.length) throw new Error('DCM pile empty');
        v = s.dcm.pile.pop();
      }
      drawn.push(v);
      s.dcm.discards.push(v);
      s.dcm.pos = Math.min(M(s).dcmX, s.dcm.pos - v);
      if (s.dcm.pos >= M(s).dcmX) break; // action ends; mill not flipped
      const pl = s.players[p];
      pl.incomeSpace = Math.min(MAX_SPACE, pl.incomeSpace + M(s).dcmTrack[s.dcm.pos]);
      flip(s, mill);
    }
  }
  return drawn;
}

// ---------------------------------------------------------------------------
// Turn / round / era flow
// ---------------------------------------------------------------------------
function endTurn(s, opts) {
  const p = currentPlayer(s);
  const pl = s.players[p];
  while (pl.hand.length < D.HAND_SIZE && s.deck.length) pl.hand.push(s.deck.pop());
  s.turnIdx++;
  if (s.turnIdx >= s.players.length) endRound(s, opts);
  else s.actionsLeft = s.era === 'canal' && s.round === 1 ? 1 : 2;
}

function endRound(s) {
  // Turn order: least spent first; ties keep previous relative order (stable sort).
  s.turnOrder = [...s.turnOrder].sort((a, b) => s.players[a].spent - s.players[b].spent);
  const finalRound = s.players.every((pl) => pl.hand.length === 0) && s.deck.length === 0;
  for (const pl of s.players) pl.spent = 0;
  if (!(finalRound && s.era === 'rail')) for (let p = 0; p < s.players.length; p++) collectIncome(s, p);
  if (finalRound) endEra(s);
  else { s.round++; s.turnIdx = 0; s.actionsLeft = 2; s.deckAtRoundStart = s.deck.length; }
}

function collectIncome(s, p) {
  const pl = s.players[p];
  const lvl = incomeLevel(pl.incomeSpace);
  if (lvl >= 0 || pl.money >= -lvl) { pl.money += lvl; return; }
  // Shortfall: sell own tiles (unflipped & cheapest first) for half cost, rounded down.
  const owned = tiles(s).filter(([, , t]) => t.owner === p)
    .sort((a, b) => (a[2].flipped - b[2].flipped) || (TILES[a[2].ind][a[2].level].cost - TILES[b[2].ind][b[2].level].cost));
  for (const [loc, slot, t] of owned) {
    if (pl.money >= -lvl) break;
    pl.money += Math.floor(TILES[t.ind][t.level].cost / 2);
    setTile(s, loc, slot, null);
  }
  const short = -lvl - pl.money;
  if (short > 0) { pl.money = 0; pl.vp = Math.max(0, pl.vp - short); }
  else pl.money += lvl;
}

export function locationLinkValue(s, loc) {
  const ext = M(s).external[loc];
  if (ext !== undefined) return ext;
  return s.board[loc].filter((t) => t && t.flipped).length;
}

function endEra(s) {
  // 1. Links  2. Flipped industries
  M(s).links.forEach(([a, b], i) => {
    const l = s.links[i];
    if (l) s.players[l.owner].vp += locationLinkValue(s, a) + locationLinkValue(s, b);
  });
  for (const [, , t] of tiles(s)) if (t.flipped) s.players[t.owner].vp += TILES[t.ind][t.level].vp;
  s.links = M(s).links.map(() => null);
  for (const pl of s.players) pl.linksLeft = D.LINK_TILES_PER_PLAYER;

  if (s.era === 'rail') {
    for (const pl of s.players) pl.vp += Math.floor(pl.money / 10);
    s.gameOver = true;
    return;
  }
  // Canal -> Rail maintenance
  for (const loc of Object.keys(s.board)) s.board[loc] = s.board[loc].map((t) => (t && t.level === 1 ? null : t));
  TILE_CACHE.delete(s.board);
  const rng = rngFor(s);
  s.dcm = { pos: 0, pile: shuffle([...V(s).dcmTiles], rng), discards: [] };
  const deck = [...s.underTile, ...s.deck];
  for (const pl of s.players) { deck.push(...pl.discard); pl.discard = []; }
  s.deck = s.live ? deck.map(() => 'U') : shuffle(deck, rng); // live game: real order unknown
  s.underTile = [];
  for (const pl of s.players) pl.hand = s.deck.splice(s.deck.length - D.HAND_SIZE, D.HAND_SIZE);
  s.era = 'rail'; s.round = 1; s.turnIdx = 0; s.actionsLeft = 2; s.deckAtRoundStart = s.deck.length;
}

// Final ranking key: VP, then income level, then money.
export function scoreKey(s, p) {
  const pl = s.players[p];
  return [pl.vp, incomeLevel(pl.incomeSpace), pl.money];
}
