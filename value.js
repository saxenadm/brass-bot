// Position model: describe a position as numbers, and predict from them how the game will end for `viewer`.
// 2 players: one opponent ('opp.'). 3-4 players (6 Dec): every opponent, strongest (most VP now) first ('opp1.',
// 'opp2.', ...), and the targets are the change in the final gap to each of them (TARGETS_N). One model per setup. Uses only what `viewer` can see: never the other hand, the deck or the order of the
// Cotton Market tiles. Training: tools/position-data.mjs and tools/position-train.mjs.
import * as E from './engine.js';
import * as D from './data.js';

// What the model predicts, from now to the end of the game. `me` = viewer. The final margin is gain + the current VP gap.
export const TARGETS = ['gain', 'vpMe', 'vpOpp', 'incomeMe', 'incomeOpp', 'railLinksMe', 'railLinksOpp',
  'canalLinkVpMe', 'canalLinkVpOpp', 'canalTileVpMe', 'canalTileVpOpp', 'railLinkVpMe', 'railLinkVpOpp', 'railTileVpMe', 'railTileVpOpp'];

// 3-4 players: for each opponent k (strongest first), the change in the final VP gap me - opp k; then VP gains.
export function targetNames(n) {
  if (n === 2) return TARGETS;
  const o = Array.from({ length: n - 1 }, (_, k) => k + 1);
  return [...o.map((k) => `gain${k}`), 'vpMe', ...o.map((k) => `vpOpp${k}`)];
}
// The viewer's opponents, strongest (most VP now) first; ties in seat order after the viewer.
export function opponents(s, viewer) {
  const n = s.players.length, o = [];
  for (let k = 1; k < n; k++) o.push((viewer + k) % n);
  return o.sort((a, b) => s.players[b].vp - s.players[a].vp || (a - viewer + n) % n - (b - viewer + n) % n);
}
const oppPrefix = (n, k) => (n === 2 ? 'opp' : `opp${k + 1}`);

const ERA_TIMES = (s, t) => (s.era === 'canal' && t.level >= 2 ? 2 : 1); // a level II+ tile scores in both eras

function canSell(s, loc) {
  const dist = E.distances(s, [loc]);
  for (const l in dist) {
    if (E.M(s).tradeIcons.has(l) && s.dcm.pos < E.M(s).dcmX) return true;
    for (const t of s.board[l] || []) if (t && t.ind === D.PORT && (!t.flipped || s.dcm.pos < E.M(s).dcmX)) return true;
  }
  return false;
}

function playerInputs(s, p, put) {
  const pl = s.players[p], ext = E.M(s).external, net = E.network(s, p);
  put('money', pl.money / 20); put('poor', Math.min(pl.money, 10) / 10);
  put('income', E.incomeLevel(pl.incomeSpace) / 10); put('vp', pl.vp / 50); put('spent', pl.spent / 20);
  let links = 0, linkNow = 0, linkLater = 0;
  E.M(s).links.forEach(([a, b], i) => {
    if (!s.links[i] || s.links[i].owner !== p) return;
    links++;
    for (const l of [a, b]) {
      linkNow += E.locationLinkValue(s, l);
      if (ext[l] === undefined) for (const t of s.board[l]) if (t && !t.flipped) linkLater++;
    }
  });
  put('links', links / 7); put('linkNow', linkNow / 20); put('linkLater', linkLater / 10);
  let flippedVp = 0, keptVp = 0, waitingIncome = 0, tiles = 0;
  const vp = { sellable: 0, stuck: 0, port: 0, coal: 0, iron: 0 }, n = { sellable: 0, stuck: 0, port: 0 }, cubes = { coal: 0, iron: 0 };
  for (const [loc, , t] of E.tiles(s)) {
    if (t.owner !== p) continue;
    const spec = D.TILES[t.ind][t.level], v = spec.vp * ERA_TIMES(s, t);
    tiles++;
    if (t.flipped) { flippedVp += v; if (t.level >= 2) keptVp += spec.vp; continue; }
    waitingIncome += spec.income;
    const k = t.ind === D.COTTON ? (canSell(s, loc) ? 'sellable' : 'stuck') : t.ind;
    vp[k] += v;
    if (k in n) n[k]++;
    if (k in cubes) cubes[k] += t.cubes;
  }
  put('tiles', tiles / 10); put('flippedVp', flippedVp / 30); put('keptVp', keptVp / 20); put('waitingIncome', waitingIncome / 10);
  for (const k in vp) put('waitingVp.' + k, vp[k] / 10);
  for (const k in n) put('waiting.' + k, n[k] / 2);
  for (const k in cubes) put('cubes.' + k, cubes[k] / 5);
  for (const ind of D.INDUSTRIES) {
    const lv = E.lowestLevel(pl, ind);
    let left = 0;
    for (const l in pl.mat[ind]) left += pl.mat[ind][l];
    put('nextLevel.' + ind, (lv === null ? D.MAX_LEVEL[ind] + 1 : lv) / 4); put('left.' + ind, left / 6);
  }
  let open = 0;
  for (const l of net) if (s.board[l]) for (const t of s.board[l]) if (!t) open++;
  put('network', net.size / 10); put('openInNetwork', open / 10);
  return net;
}

function collect(s, viewer, put) {
  const opps = opponents(s, viewer), n = s.players.length, map = E.M(s), turn = E.currentPlayer(s), rounds = D.roundsPerEra(E.V(s));
  const left = rounds[s.era] - s.round + 1, rail = s.era === 'rail' ? 1 : 0, me = s.players[viewer];
  put('rail', rail); put('roundsLeftEra', left / 10); put('roundsLeft', (left + (rail ? 0 : rounds.rail)) / 20);
  put('canalLeft', rail ? 0 : left / 10); put('loans', E.loansAllowed(s) ? 1 : 0);
  put('myActions', turn === viewer ? s.actionsLeft / 2 : 0);
  opps.forEach((o, k) => put(oppPrefix(n, k) + 'Actions', turn === o ? s.actionsLeft / 2 : 0));
  put('myTurnToCome', s.turnOrder.indexOf(viewer) > s.turnIdx ? 1 : 0);
  opps.forEach((o, k) => put(oppPrefix(n, k) + 'TurnToCome', s.turnOrder.indexOf(o) > s.turnIdx ? 1 : 0));
  put('coalMarket', s.coalMarket / map.coalMarket.length); put('ironMarket', s.ironMarket / map.ironMarket.length);
  put('dcmPos', s.dcm.pos / map.dcmX); put('dcmClosed', s.dcm.pos >= map.dcmX ? 1 : 0);
  put('dcmPileMean', s.dcm.pile.length ? -s.dcm.pile.reduce((a, b) => a + b, 0) / s.dcm.pile.length / 4 : 0); // which tiles are left is public, their order is not
  const open = {}, openAt = {};
  for (const ind of D.INDUSTRIES) open[ind] = 0;
  for (const loc in map.locations) {
    openAt[loc] = 0;
    map.locations[loc].forEach((a, i) => { if (!s.board[loc][i]) { openAt[loc]++; for (const ind of a) open[ind]++; } });
  }
  for (const ind of D.INDUSTRIES) put('open.' + ind, open[ind] / 8);
  let free = 0;
  map.links.forEach((l, i) => { if (!s.links[i] && (rail ? l[3] !== false : l[2])) free++; });
  put('freeLinks', free / 24);
  const net = playerInputs(s, viewer, (k, v) => put('me.' + k, v));
  opps.forEach((o, j) => playerInputs(s, o, (k, v) => put(oppPrefix(n, j) + '.' + k, v)));
  const inds = {}; let locOpen = 0, locNet = 0;
  for (const ind of D.INDUSTRIES) inds[ind] = 0;
  for (const c of me.hand) {
    if (c.startsWith('I:')) inds[c.slice(2)]++;
    else if (c.startsWith('L:')) { const l = c.slice(2); if (openAt[l]) locOpen++; if (net.has(l)) locNet++; }
  }
  put('hand', me.hand.length / 8); put('hand.locOpen', locOpen / 4); put('hand.locNetwork', locNet / 4);
  for (const ind of D.INDUSTRIES) put('hand.' + ind, inds[ind] / 2);
}

export function inputNames(s) { const out = []; collect(s, 0, (k) => out.push(k)); return out; }
export function inputs(s, viewer, out = []) { let i = 0; collect(s, viewer, (k, v) => { out[i++] = v; }); return out; }

// model: { mean, sd (inputs), tMean, tSd (targets), layers: [{ n, m, w (n*m, row per output), b }] }; ReLU between layers.
export function forward(model, x) {
  let a = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) a[i] = Math.max(-6, Math.min(6, (x[i] - model.mean[i]) / model.sd[i]));
  model.layers.forEach(({ n, m, w, b }, k) => {
    const o = new Float64Array(m), last = k === model.layers.length - 1;
    for (let j = 0; j < m; j++) {
      let v = b[j];
      for (let i = 0, r = j * n; i < n; i++) v += w[r + i] * a[i];
      o[j] = last || v > 0 ? v : 0;
    }
    a = o;
  });
  return a.map((v, j) => v * model.tSd[j] + model.tMean[j]);
}
// Predicted final VP margin for `viewer` (2 players).
export function predictMargin(model, s, viewer) {
  return s.players[viewer].vp - s.players[1 - viewer].vp + forward(model, inputs(s, viewer))[0];
}
// Predicted final VP gap to each opponent, strongest now first (any number of players).
export function predictGaps(model, s, viewer) {
  const out = forward(model, inputs(s, viewer)), me = s.players[viewer].vp;
  return opponents(s, viewer).map((o, k) => me - s.players[o].vp + out[k]);
}
