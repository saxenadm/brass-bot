// Post-game review: exact replay of a recorded game, score breakdown, trends, insights,
// and the bot's reasoning at each of its decisions.
import * as E from './engine.js';
import * as D from './data.js';
import * as X from './describe.js';

function scoreParts(st) {
  return st.players.map((_, p) => {
    const linkList = [], tileList = [];
    E.M(st).links.forEach(([a, b], i) => {
      const l = st.links[i];
      if (l && l.owner === p) linkList.push({ name: X.linkName(i, st), vp: E.locationLinkValue(st, a) + E.locationLinkValue(st, b) });
    });
    for (const [loc, , t] of E.tiles(st))
      if (t.owner === p && t.flipped) tileList.push({ name: `${X.IND_NAME[t.ind]} ${X.ROMAN[t.level]} ${X.SHORT_LOC(loc)}`, vp: D.TILES[t.ind][t.level].vp });
    const sum = (a) => a.reduce((n, x) => n + x.vp, 0);
    return { links: sum(linkList), tiles: sum(tileList), linkList, tileList };
  });
}
const snap = (s) => ({
  income: s.players.map((x) => E.incomeLevel(x.incomeSpace)),
  money: s.players.map((x) => x.money),
  vp: s.players.map((x) => x.vp),
});

/**
 * Replay a recorded game. record: [{ p, move, dcm?, bot? } | { p, draw: [cards] }] in play order, starting
 * from `initial`. Draw entries (pages from 1 Dec 2026) put the bot's drawn cards into its hand.
 * Returns { state, steps, rounds, eras }.
 */
export function replayRecord(initial, record, names) {
  const s = E.clone(initial);
  const steps = [], rounds = [], eras = [];
  for (const r of record) {
    if (r.draw) { fillHand(s, r.p, r.draw); continue; }
    const p = E.currentPlayer(s);
    if (p !== r.p) throw new Error(`record out of step: expected player ${p}, got ${r.p} (${s.era} ${s.round})`);
    const opts = { trust: true, dcmTiles: r.dcm || [] };
    const era = s.era, round = s.round;
    const probe = E.clone(s);
    E.applyMove(probe, r.move, opts);
    if (probe.era !== era || probe.gameOver) {
      // Score breakdown just before era-end scoring: apply on a copy that cannot end its turn.
      const c = E.clone(s);
      c.actionsLeft = 9;
      c.players[p].hand.push('U', 'U', 'U');
      E.applyMove(c, r.move, opts);
      eras.push({ era, parts: scoreParts(c) });
    }
    const title = X.describeMove(s, r.move, names).title;
    E.applyMove(s, r.move, opts);
    steps.push({ era, round, p, title, type: r.move.type, move: r.move, dcm: r.dcm || [], bot: r.bot || null });
    if (s.round !== round || s.era !== era || s.gameOver) rounds.push({ era, round, ...snap(s) });
  }
  const rail = eras.find((e) => e.era === 'rail');
  if (rail && s.gameOver) rail.parts.forEach((pt, p) => { pt.money = Math.floor(s.players[p].money / 10); });
  return { state: s, steps, rounds, eras };
}

// Put known cards into the 'U' slots of player p's hand.
export function fillHand(s, p, cards) {
  const h = s.players[p].hand;
  let k = 0;
  for (let i = 0; i < h.length && k < cards.length; i++) if (h[i] === 'U') h[i] = cards[k++];
}

// The record with the bot's draws in it. Exports from before 1 Dec 2026 have no draw entries:
// rebuild them from the text log ("Bot drew ..."), inserting each before the bot's first move with
// unknown cards in hand.
const DRAW_IND = { Cotton: 'cotton', Coal: 'coal', Port: 'port', Iron: 'iron', Shipyard: 'shipyard' };
const DRAW_LOC = { Barrow: 'Barrow-in-Furness' };
export function recordWithDraws(exp, bot = 0) {
  if (exp.record.some((r) => r.draw)) return exp.record;
  const draws = [...(exp.log || [])].reverse().filter((l) => l.startsWith('Bot drew '))
    .map((l) => l.slice(9).split(', ').map((n) => (DRAW_IND[n] ? 'I:' + DRAW_IND[n] : 'L:' + (DRAW_LOC[n] || n))));
  const s = E.clone(exp.initial), out = [];
  for (const r of exp.record) {
    if (s.players[bot].hand.includes('U') && draws.length) { const d = draws.shift(); fillHand(s, bot, d); out.push({ p: bot, draw: d }); }
    out.push(r);
    E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Legacy exports (text log only, before move records existed): rebuild the record.
// ---------------------------------------------------------------------------
export function fromLegacyExport(exp, names = ['Bot', 'You']) {
  const idx = Object.fromEntries(names.map((n, i) => [n, i]));
  const IND = Object.fromEntries(Object.entries(X.IND_NAME).map(([k, v]) => [v, k]));
  const mp = E.M(exp.game);
  const LOC = Object.fromEntries(mp.allLocations.map((l) => [X.SHORT_LOC(l), l]));
  const linkIdx = Object.fromEntries(mp.links.map((_, i) => [X.linkName(i, exp.game), i]));
  const parsed = [...exp.log].reverse()
    .map((l) => l.match(/^(Canal|Rail) (\d+) · (\w+): (.*)$/)).filter(Boolean)
    .map((m) => ({ era: m[1].toLowerCase(), round: +m[2], p: idx[m[3]], t: m[4] }));
  parsed.forEach((a, i) => {
    const same = (b) => b && b.era === a.era && b.round === a.round && b.p === a.p;
    a.single = !same(parsed[i - 1]) && !same(parsed[i + 1]);
  });
  const initial = E.newGame({ seed: 1, startPlayer: parsed[0].p });
  initial.live = true;
  for (const pl of initial.players) pl.hand = pl.hand.map(() => 'U');
  initial.deck = initial.deck.map(() => 'U');
  initial.underTile = initial.underTile.map(() => 'U');
  const s = E.clone(initial);
  const record = [];
  let ambiguous = 0;
  for (const a of parsed) {
    const pl = s.players[a.p];
    let m, dcm = [], r;
    if ((r = a.t.match(/^Build (.+) (0|I|II|III|IV) in (.+)$/))) {
      const ind = IND[r[1]], loc = LOC[r[3]];
      const slots = E.buildSlots(s, a.p, loc, ind);
      if (!slots.length) throw new Error(`cannot rebuild: ${a.t}`);
      const dbl = a.single && !(s.era === 'canal' && s.round === 1);
      m = { type: 'build', cards: dbl ? ['U', 'U'] : ['U'], loc, slot: slots[0], ind, ...(dbl ? { double: true } : {}) };
    } else if ((r = a.t.match(/^(Canal|Rail) (.+)$/))) {
      m = { type: 'network', cards: ['U'], links: r[2].split(' and ').map((n) => linkIdx[n]) };
    } else if ((r = a.t.match(/^Develop: remove (.+) from the mat$/))) {
      m = { type: 'develop', cards: ['U'], inds: r[1].split(' and ').map((x) => IND[x.replace(/ (0|I|II|III|IV)$/, '')]) };
    } else if ((r = a.t.match(/^Sell (\d) Cotton Mills?(?: \(tiles (.+)\))?$/))) {
      dcm = r[2] ? r[2].split(', ').map(Number) : [];
      const opts = E.sellOptions(s, a.p, 500).filter((o) => o.length === +r[1] && o.filter((x) => x.dcm).length === dcm.length);
      if (!opts.length) throw new Error(`cannot rebuild: ${a.t}`);
      if (opts.length > 1) ambiguous++;
      m = { type: 'sell', cards: ['U'], sales: opts[0] };
    } else if ((r = a.t.match(/^Take a £(\d+) loan$/))) m = { type: 'loan', cards: ['U'], amount: +r[1] };
    else if (a.t === 'Pass') m = { type: 'pass', cards: ['U'] };
    else throw new Error(`cannot parse: ${a.t}`);
    // keep hands as unknowns so any card name is accepted
    pl.hand = pl.hand.map(() => 'U');
    E.applyMove(s, m, { trust: true, dcmTiles: dcm });
    record.push({ p: a.p, move: m, dcm });
  }
  const fin = exp.game;
  const verified = JSON.stringify(s.board) === JSON.stringify(fin.board) &&
    s.players.every((x, i) => x.vp === fin.players[i].vp && x.money === fin.players[i].money && x.incomeSpace === fin.players[i].incomeSpace);
  return { initial, record, verified, ambiguous };
}

// ---------------------------------------------------------------------------
// Insights
// ---------------------------------------------------------------------------
export function summarize(rv, names) {
  const n = rv.state.players.length;
  const canal = rv.eras.find((e) => e.era === 'canal');
  const rail = rv.eras.find((e) => e.era === 'rail');
  const table = names.map((name, p) => {
    const c = canal ? canal.parts[p] : { links: 0, tiles: 0, linkList: [] };
    const r = rail ? rail.parts[p] : { links: 0, tiles: 0, money: 0, linkList: [] };
    return { name, canalLinks: c.links, canalTiles: c.tiles, railLinks: r.links, railTiles: r.tiles, money: r.money || 0,
      total: rv.state.players[p].vp, canalLinkCount: c.linkList.length, railLinkCount: r.linkList.length };
  }).map((t) => ({ ...t, shortfall: t.total - (t.canalLinks + t.canalTiles + t.railLinks + t.railTiles + t.money) })); // VP lost to income shortfall
  const count = (p, type, extra = () => true) => rv.steps.filter((x) => x.p === p && x.type === type && extra(x)).length;
  const actions = names.map((_, p) => ({
    builds: count(p, 'build'), links: count(p, 'network'), sells: count(p, 'sell'), develops: count(p, 'develop'),
    loans: count(p, 'loan'), loanMoney: rv.steps.filter((x) => x.p === p && x.type === 'loan').reduce((a, x) => a + x.move.amount, 0),
    passes: count(p, 'pass'), doubles: count(p, 'build', (x) => x.move.double),
    firstSale: (rv.steps.find((x) => x.p === p && x.type === 'sell') || null),
  }));
  const railStart = rv.rounds.find((r) => r.era === 'canal' && r.round === Math.max(...rv.rounds.filter((q) => q.era === 'canal').map((q) => q.round)));
  const insights = [];
  if (rv.state.gameOver && n >= 2) {
    const order = [...table].sort((a, b) => b.total - a.total);
    const [w, r2] = order;
    const parts = [['Canal links', 'canalLinks'], ['Canal tiles', 'canalTiles'], ['Rail links', 'railLinks'], ['Rail tiles', 'railTiles'], ['Money', 'money']]
      .map(([label, k]) => ({ label, d: w[k] - r2[k] })).sort((a, b) => b.d - a.d);
    insights.push(`${w.name} beat ${r2.name} by ${w.total - r2.total}. Biggest edge: ${parts[0].label} (+${parts[0].d}).` +
      (parts.at(-1).d < 0 ? ` ${r2.name} led on ${parts.at(-1).label} (+${-parts.at(-1).d}).` : ''));
  }
  names.forEach((name, p) => {
    const a = actions[p], t = table[p];
    const bits = [`${name}: ${t.railLinkCount} of ${D.LINK_TILES_PER_PLAYER} rail links used`];
    bits.push(a.firstSale ? `first sale in ${a.firstSale.era === 'canal' ? 'Canal' : 'Rail'} round ${a.firstSale.round}` : 'no sales');
    if (railStart) bits.push(`income ${railStart.income[p]} entering the Rail Era`);
    bits.push(`${a.loans} loan${a.loans === 1 ? '' : 's'} (£${a.loanMoney}), ${a.develops} develop${a.develops === 1 ? '' : 's'}, ${a.passes} pass${a.passes === 1 ? '' : 'es'}`);
    if (rv.state.gameOver) bits.push(`£${rv.state.players[p].money} left at the end`);
    insights.push(bits.join('; ') + '.');
  });
  // Notable: links to the printed-icon edge locations
  names.forEach((name, p) => {
    const edge = rail ? rail.parts[p].linkList.filter((l) => Object.keys(E.M(rv.state).external).some((x) => l.name.includes(x))) : [];
    if (edge.length) insights.push(`${name} scored ${edge.reduce((a, l) => a + l.vp, 0)} VP from ${edge.length} rail link${edge.length > 1 ? 's' : ''} to edge locations (${edge.map((l) => l.name).join(', ')}).`);
  });
  const lastRound = rv.steps.filter((x) => rail && x.era === 'rail' && x.round === Math.max(...rv.steps.filter((y) => y.era === 'rail').map((y) => y.round)));
  if (lastRound.length) insights.push(`Final round: ${lastRound.map((x) => `${names[x.p]} — ${x.title}`).join('; ')}.`);
  return { table, actions, insights };
}

export function reportText(rv, names) {
  const sm = summarize(rv, names);
  const L = [];
  L.push('SCORE BREAKDOWN (canal links + canal tiles + rail links + rail tiles + money = total)');
  for (const t of sm.table) L.push(`  ${t.name}: ${t.canalLinks} + ${t.canalTiles} + ${t.railLinks} + ${t.railTiles} + ${t.money}${t.shortfall ? ` − ${-t.shortfall} shortfall` : ''} = ${t.total}`);
  L.push('', 'INSIGHTS');
  for (const i of sm.insights) L.push('  - ' + i);
  L.push('', 'ROUND BY ROUND (income / money / VP after each round)');
  for (const r of rv.rounds) L.push(`  ${r.era === 'canal' ? 'C' : 'R'}${r.round}`.padEnd(6) + names.map((nm, p) => `${nm} ${r.income[p]}/${r.money[p]}/${r.vp[p]}`).join('   '));
  for (const e of rv.eras) {
    L.push('', `${e.era.toUpperCase()} ERA SCORING`);
    e.parts.forEach((pt, p) => {
      L.push(`  ${names[p]} links: ${pt.linkList.map((l) => `${l.name} ${l.vp}`).join(', ') || 'none'}`);
      L.push(`  ${names[p]} tiles: ${pt.tileList.map((l) => `${l.name} ${l.vp}`).join(', ') || 'none'}`);
    });
  }
  const botSteps = rv.steps.filter((x) => x.bot);
  if (botSteps.length) {
    L.push('', "BOT DECISIONS (expected final margin from its simulations)");
    for (const x of botSteps) {
      const alts = x.bot.alts.map((a) => `${a.title} ${a.mean >= 0 ? '+' : ''}${a.mean.toFixed(1)} (${a.n})`).join('; ');
      L.push(`  ${x.era === 'canal' ? 'C' : 'R'}${x.round} ${x.title}${x.bot.flagged ? ' [after flag]' : ''} — ${alts}`);
    }
  }
  L.push('', 'MOVES');
  for (const x of rv.steps) L.push(`  ${x.era === 'canal' ? 'C' : 'R'}${x.round} ${names[x.p]}: ${x.title}${x.dcm.length ? ` (tiles ${x.dcm.join(', ')})` : ''}`);
  return L.join('\n');
}
