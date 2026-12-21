// Human-readable descriptions of moves and state, for the live-game page.
import * as E from './engine.js';
import * as D from './data.js';

export const IND_NAME = { cotton: 'Cotton Mill', port: 'Port', shipyard: 'Shipyard', iron: 'Iron Works', coal: 'Coal Mine' };
export const ROMAN = ['0', 'I', 'II', 'III', 'IV'];
// Possessive of a seat name: 'You' -> 'your'.
export const poss = (n) => (n === 'You' ? 'your' : `${n}'s`);
export const SHORT_LOC = (l) => (l === 'Barrow-in-Furness' ? 'Barrow' : l);
export function cardName(c) {
  if (c === 'U') return 'unknown card';
  return c.startsWith('L:') ? SHORT_LOC(c.slice(2)) : IND_NAME[c.slice(2)] + ' card';
}
// s: a game state (for its map); defaults to the Alternate Map.
export const linkName = (i, s = {}) => { const l = E.M(s).links[i]; return `${SHORT_LOC(l[0])}–${SHORT_LOC(l[1])}`; };

function whose(p, viewer, names) { return names[p]; }

function coalText(s, plan, p, names, from) {
  const out = [];
  if (!plan || (!plan.takes.length && !plan.market)) return out;
  const dist = E.distances(s, from);
  for (const t of plan.takes) {
    const tile = s.board[t.loc][t.slot];
    out.push(`${t.k} coal free from ${poss(names[tile.owner])} ${SHORT_LOC(t.loc)} Coal Mine (${dist[t.loc]} link${dist[t.loc] === 1 ? '' : 's'} away)`);
  }
  if (plan.market) out.push(`${plan.market} coal from the market for £${plan.cost}`);
  return out;
}
function ironText(s, plan, names) {
  const out = [];
  if (!plan || (!plan.takes.length && !plan.market)) return out;
  for (const t of plan.takes) out.push(`${t.k} iron free from ${poss(names[s.board[t.loc][t.slot].owner])} ${SHORT_LOC(t.loc)} Iron Works`);
  if (plan.market) out.push(`${plan.market} iron from the market for £${plan.cost}`);
  return out;
}

/** Returns { title, lines[] } describing move m for the current player, before it is applied. */
export function describeMove(s, m, names = ['Bot', 'You']) {
  const p = E.currentPlayer(s);
  const pl = s.players[p];
  const cards = m.double ? `double action — discard ${m.cards.map(cardName).join(' + ')}` : `discard ${cardName(m.cards[0])}`;
  const lines = [];
  switch (m.type) {
    case 'build': {
      const c = E.buildCost(s, p, m.loc, m.ind);
      const old = s.board[m.loc][m.slot];
      const spec = D.TILES[m.ind][c.level];
      const title = `Build ${IND_NAME[m.ind]} ${ROMAN[c.level]} in ${SHORT_LOC(m.loc)}`;
      lines.push(cards[0].toUpperCase() + cards.slice(1));
      const spaces = E.M(s).locations[m.loc];
      lines.push(`Space: ${spaces[m.slot].map((i) => IND_NAME[i]).join('/')}${spaces.filter((a) => a.includes(m.ind)).length > 1 ? ` (space ${m.slot + 1} of ${SHORT_LOC(m.loc)})` : ''}`);
      if (old) lines.push(`Overbuilds ${poss(names[old.owner])} ${IND_NAME[old.ind]} ${ROMAN[old.level]}${old.cubes ? ` (its ${old.cubes} cubes are lost)` : ''}`);
      const why = m.double ? 'double action allows any location'
        : m.cards[0].startsWith('L:') ? 'location card'
          : E.hasPresence(s, p) ? `${SHORT_LOC(m.loc)} is in ${poss(names[p])} network` : `${names[p]} has nothing on the board yet, so an industry card can build anywhere`;
      lines.push(`Allowed because: ${why}`);
      lines.push(`Cost: £${c.total} total (tile £${spec.cost}${c.coal.cost ? ` + coal £${c.coal.cost}` : ''}${c.iron.cost ? ` + iron £${c.iron.cost}` : ''})`);
      const coal = m.coal ? E.planCoal(s, p, [m.loc], spec.coal, [], null, m.coal) : c.coal; // the player's choice of equally close mines
      lines.push(...coalText(s, coal.ok === false ? c.coal : coal, p, names, [m.loc]), ...ironText(s, c.iron, names));
      if (m.ind === 'shipyard') lines.push(`Flips immediately: income +${spec.income} spaces`);
      if (m.ind === 'iron' || (m.ind === 'coal' && E.tradeConnected(s, [m.loc]))) {
        const prices = m.ind === 'coal' ? E.M(s).coalMarket : E.M(s).ironMarket;
        let n = m.ind === 'coal' ? s.coalMarket : s.ironMarket, k = 0, cash = 0;
        while (k < spec.cubes && n < prices.length) { cash += prices[prices.length - 1 - n]; n++; k++; }
        if (k) lines.push(`Sells ${k} ${m.ind} to the market for £${cash}${k === spec.cubes ? ' and flips' : ''}`);
        else lines.push(`Market full: all ${spec.cubes} cubes stay on the tile`);
      } else if (m.ind === 'coal') lines.push(`Not connected to a trade icon: ${spec.cubes} cubes stay on the tile`);
      return { title, lines };
    }
    case 'network': {
      // Two rail links are built in the listed order (the second may use coal reached through the first): say so.
      const title = (s.era === 'canal' ? 'Canal ' : 'Rail ') + m.links.map((i) => linkName(i, s)).join(m.links.length === 2 ? ', then ' : ' and ');
      lines.push(cards[0].toUpperCase() + cards.slice(1));
      if (s.era === 'canal') lines.push(`Cost: £${D.LINK_COST_CANAL}`);
      else {
        // replay coal sourcing sequentially
        const tmp = E.clone(s);
        let coalCost = 0;
        const src = [];
        for (const [k, i] of m.links.entries()) {
          tmp.links[i] = { owner: p, kind: 'rail' };
          let plan = E.planCoal(tmp, p, E.M(s).links[i].slice(0, 2), 1, [], null, m.coal ? [m.coal[k]] : null);
          if (plan.ok === false) plan = E.planCoal(tmp, p, E.M(s).links[i].slice(0, 2), 1);
          coalCost += plan.cost;
          src.push(...coalText(tmp, plan, p, names, E.M(s).links[i].slice(0, 2)).map((x) => `${linkName(i, s)}: ${x}`));
          for (const t of plan.takes) tmp.board[t.loc][t.slot].cubes -= t.k;
          tmp.coalMarket -= plan.market;
        }
        const base = m.links.length === 2 ? D.LINK_COST_RAIL_2 : D.LINK_COST_RAIL_1;
        lines.push(`Cost: £${base + coalCost} total (rail £${base}${coalCost ? ` + coal £${coalCost}` : ''})`);
        lines.push(...src);
      }
      const net = E.network(s, p);
      const [a, b] = E.M(s).links[m.links[0]];
      lines.push(`Allowed because: ${net.has(a) ? SHORT_LOC(a) : SHORT_LOC(b)} is in ${poss(names[p])} network`);
      return { title, lines };
    }
    case 'develop': {
      const tmpPl = structuredClone(pl);
      const parts = m.inds.map((ind) => { const l = E.lowestLevel(tmpPl, ind); tmpPl.mat[ind][l]--; return `${IND_NAME[ind]} ${ROMAN[l]}`; });
      lines.push(cards[0].toUpperCase() + cards.slice(1));
      const plan = E.planIron(s, p, m.inds.length);
      lines.push(...ironText(s, plan, names));
      if (plan.cost) lines.push(`Cost: £${plan.cost}`);
      return { title: `Develop: remove ${parts.join(' and ')} from the mat`, lines };
    }
    case 'sell': {
      lines.push(cards[0].toUpperCase() + cards.slice(1));
      for (const sale of m.sales) {
        const mill = s.board[sale.mill[0]][sale.mill[1]];
        const what = `Cotton Mill ${ROMAN[mill.level]} in ${SHORT_LOC(sale.mill[0])}`;
        if (sale.port) {
          const port = s.board[sale.port[0]][sale.port[1]];
          lines.push(`${what} → ${poss(names[port.owner])} Port ${ROMAN[port.level]} in ${SHORT_LOC(sale.port[0])} (flips both)`);
        } else lines.push(`${what} → Distant Cotton Market (draw a tile)`);
      }
      const n = m.sales.length;
      return { title: `Sell ${n} Cotton Mill${n > 1 ? 's' : ''}`, lines };
    }
    case 'loan': {
      const lvl = E.incomeLevel(pl.incomeSpace);
      lines.push(cards[0].toUpperCase() + cards.slice(1));
      lines.push(`Income level ${lvl} → ${lvl - m.amount / 10} (marker to space ${E.topSpaceOfLevel(lvl - m.amount / 10)})`);
      return { title: `Take a £${m.amount} loan`, lines };
    }
    default:
      return { title: 'Pass', lines: [cards[0].toUpperCase() + cards.slice(1)] };
  }
}

export function moveLabel(s, m, names) { return describeMove(s, m, names).title; }
