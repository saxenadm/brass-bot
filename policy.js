// Learned move scorer (roadmap item 6, owner 19 Dec): inputs for scoring each move the bot could make.
// A move is described by the position-model inputs before it (value.js, from the mover's view), how those inputs
// change when the move is played, and quickScore's parts. The position after the move is played on one fixed
// determinization (as bot.oneStep does), so unseen cards drawn at the end of a turn are random but the same for
// every move compared.
import * as D from './data.js';
import * as E from './engine.js';
import * as V from './value.js';
import * as B from './bot.js';

// before: the inputs now; deltas[i]: sparse [index, change] pairs for moves[i].
export function moveInputs(state, moves, viewer, seed = 1, bot = B) {
  const d = bot.determinize(state, viewer, E.makeRng(seed));
  const before = V.inputs(d, viewer);
  const deltas = moves.map((m) => {
    const a = E.clone(d);
    E.applyMove(a, m, { trust: true });
    const x = V.inputs(a, viewer), out = [];
    for (let i = 0; i < x.length; i++) { const c = x[i] - before[i]; if (Math.abs(c) > 1e-7) out.push([i, c]); }
    return out;
  });
  return { before, deltas };
}

// Features of each move, in the order tools/policy-train.py uses: before inputs, their change, quickScore's parts,
// quickScore, quickScore minus the best of these moves, then (codes = true) the move codes.
export function moveFeatures(state, moves, viewer, seed = 1, codes = false, bot = B) {
  const { before, deltas } = moveInputs(state, moves, viewer, seed, bot);
  const N = before.length, parts = bot.QUICK_PARTS, col = Object.fromEntries(parts.map((p, i) => [p, i]));
  const rows = moves.map((m, k) => {
    const f = {}, h = bot.quickScore(state, m, f), q = 2 * N + parts.length;
    const x = new Float64Array(q + 2 + (codes ? codeNames(state).names.length : 0));
    x.set(before, 0);
    for (const [i, c] of deltas[k]) x[N + i] = c;
    for (const p in f) x[2 * N + col[p]] = f[p];
    x[q] = h;
    if (codes) for (const [i, v] of moveCodes(state, m)) x[q + 2 + i] = v;
    return x;
  });
  const q = 2 * N + parts.length, best = Math.max(...rows.map((x) => x[q]));
  for (const x of rows) x[q + 1] = x[q] - best;
  return rows;
}

// The move scorer's score for each move (higher = more likely the search's choice). model: a policy-train.py export.
// bot: the bot module whose quickScore weights apply (the harness loads one copy per side).
export function scoreMoves(model, state, moves, viewer = E.currentPlayer(state), seed = 1, bot = B) {
  if (model.variant !== (state.variant || 'alt-2p')) throw new Error(`move scorer is for ${model.variant}`);
  const codes = model.inputs.some((n) => n.startsWith('code.'));
  return E.withCoalMemo(() => moveFeatures(state, moves, viewer, seed, codes, bot)).map((x) => V.forward(model, x)[0]);
}

// What a move is, as sparse [index, value] codes (19 Dec): its type, place, industry, tile level, links, the industries it
// develops, where it sells, its loan and the card it uses. One vocabulary per setup (map and deck), from codeNames.
const VOCAB = new Map();
export function codeNames(s) {
  const key = s.variant || 'alt-2p';
  if (!VOCAB.has(key)) {
    const map = E.M(s), locs = [...new Set([...Object.keys(map.locations), ...map.links.flatMap(([x, y]) => [x, y])])].sort();
    const cards = [...new Set(E.V(s).deck)].sort();
    const names = ['type.build', 'type.network', 'type.develop', 'type.sell', 'type.loan', 'type.pass',
      'build.level', 'build.double', 'network.links', 'develop.tiles', 'sell.sales', 'sell.dcm', 'loan.amount',
      ...D.INDUSTRIES.map((i) => 'build.' + i), ...D.INDUSTRIES.map((i) => 'develop.' + i),
      ...locs.map((l) => 'at.' + l), ...locs.flatMap((l) => D.INDUSTRIES.map((i) => `build.${l}.${i}`)),
      ...map.links.map((_, i) => 'link.' + i), ...locs.map((l) => 'sellFrom.' + l), ...locs.map((l) => 'sellTo.' + l),
      ...cards.map((c) => 'card.' + c)];
    VOCAB.set(key, { names, col: Object.fromEntries(names.map((n, i) => [n, i])) });
  }
  return VOCAB.get(key);
}
export function moveCodes(s, m) {
  const { col } = codeNames(s), out = new Map(), add = (k, v = 1) => { const i = col[k]; if (i !== undefined) out.set(i, (out.get(i) || 0) + v); };
  add('type.' + m.type);
  for (const c of m.cards || []) add('card.' + c);
  if (m.type === 'build') {
    const lv = E.lowestLevel(s.players[E.currentPlayer(s)], m.ind);
    add('build.' + m.ind); add('at.' + m.loc); add(`build.${m.loc}.${m.ind}`); add('build.level', (lv || 0) / 4);
    if (m.double) add('build.double');
  } else if (m.type === 'network') {
    const links = E.M(s).links;
    for (const i of m.links) { add('link.' + i); add('at.' + links[i][0], 0.5); add('at.' + links[i][1], 0.5); }
    add('network.links', m.links.length);
  } else if (m.type === 'develop') {
    for (const i of m.inds) add('develop.' + i);
    add('develop.tiles', m.inds.length);
  } else if (m.type === 'sell') {
    for (const x of m.sales) {
      add('sellFrom.' + x.mill[0]);
      if (x.dcm) add('sell.dcm'); else add('sellTo.' + x.port[0]);
    }
    add('sell.sales', m.sales.length);
  } else if (m.type === 'loan') add('loan.amount', m.amount / 30);
  return [...out.entries()].sort((x, y) => x[0] - y[0]);
}

// For bot.setMoveScorer: scores as logits (the training softmax's units).
export const scorer = (model, bot = B) => (state, moves, viewer) => scoreMoves(model, state, moves, viewer, 1, bot);
