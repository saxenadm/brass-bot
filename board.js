// Board drawing for the Alternate Map and the full map, laid out like the printed boards. No imports, so the same
// file runs in the phone page (bundled by build.js), in Node tools and in the dashboard (as a plain script).
//
//   boardSVG(state, map, { highlight, width })   SVG text: places, slots, tiles, cubes, links
//   viewOf(state, E, viewer)                     the off-map numbers (players, markets, Cotton Market, hand) as plain data
//   panelHTML(view, names)                       those numbers as an HTML table
//   moveText(move)                               a move in words
//
// `map` needs { id, locations, external, tradeIcons, links } as in data.js (tradeIcons: a Set or an array).
// Place centres are measured on the board picture (assets/pic3733950.jpg, 1200 x 1200 px).

export const LAYOUT = {
  alternate: {
    viewBox: [300, 60, 880, 900],
    xy: {
      Scotland: [605, 112], 'Barrow-in-Furness': [375, 222], Lancaster: [600, 340], Fleetwood: [455, 462],
      Blackpool: [418, 565], Preston: [603, 535], Blackburn: [765, 575], Burnley: [895, 495], Colne: [1018, 482],
      Yorkshire: [1095, 565], Bury: [893, 685], Southport: [450, 712], Wigan: [603, 742], Bolton: [735, 770],
      Liverpool: [455, 840], Warrington: [680, 898], Manchester: [862, 868],
    },
    short: { 'Barrow-in-Furness': 'Barrow', Warrington: 'Warrington & Runcorn' },
  },
  // Full map: centres measured on assets/full-board.jpg (1588 x 1588 px).
  full: {
    viewBox: [380, 70, 1150, 1440],
    xy: {
      Scotland: [790, 128], 'Barrow-in-Furness': [508, 190], Lancaster: [805, 298], Fleetwood: [610, 447],
      Blackpool: [585, 640], Preston: [810, 560], Blackburn: [1015, 625], Burnley: [1200, 490], Colne: [1355, 490],
      Yorkshire: [1440, 590], Bury: [1190, 770], Rochdale: [1415, 760], Southport: [600, 785], Wigan: [800, 825],
      Bolton: [985, 860], Liverpool: [605, 975], Oldham: [1395, 975], Manchester: [1170, 995], Birkenhead: [470, 1080],
      Warrington: [885, 1065], 'Ellesmere Port': [740, 1225], Northwich: [960, 1300], Stockport: [1310, 1230],
      Macclesfield: [1185, 1345], 'The Midlands': [1000, 1450],
    },
    short: { 'Barrow-in-Furness': 'Barrow', Warrington: 'Warrington & Runcorn' },
  },
};
export const PLAYER_COLOURS = ['#2f6fb0', '#c8641e', '#3c8c4a', '#8a4fb0'];
const IND = { cotton: 'Mill', port: 'Port', shipyard: 'Ship', iron: 'Iron', coal: 'Coal' };
const ROMAN = ['0', 'I', 'II', 'III', 'IV'];
const CELL = 40, GAP = 4;

export function esc(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function slotCorners(n, [cx, cy]) {
  const rows = Math.ceil(n / 2), out = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / 2), c = i % 2, inRow = Math.min(2, n - r * 2);
    out.push([cx - (inRow * CELL + (inRow - 1) * GAP) / 2 + c * (CELL + GAP), cy - (rows * CELL + (rows - 1) * GAP) / 2 + r * (CELL + GAP)]);
  }
  return out;
}

// highlight: a move (its location and links are outlined) or { loc, links }.
export function boardSVG(s, map, { highlight = null, width = null } = {}) {
  const L = LAYOUT[map.id];
  if (!L) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 60"><text x="10" y="35">No board drawing for the ${esc(map.id)} map yet</text></svg>`;
  const rail = s.era === 'rail', XY = L.xy, trade = new Set(map.tradeIcons);
  const hlLoc = highlight && highlight.loc, hlLinks = new Set((highlight && highlight.links) || []);
  const hlSale = new Set(highlight && highlight.sales ? highlight.sales.flatMap((x) => [x.mill && x.mill[0], x.port && x.port[0]]).filter(Boolean) : []);
  const [vx, vy, vw, vh] = L.viewBox, o = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}"${width ? ` width="${width}"` : ''} role="img" aria-label="Board" font-family="system-ui, -apple-system, sans-serif">`);
  o.push(`<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#eef1ea"/>`);
  // Links under everything. Grey = free (dashed = not buildable this era); a player's colour = built.
  map.links.forEach(([a, b, canal, railOk = true], i) => {
    const [x1, y1] = XY[a], [x2, y2] = XY[b], built = s.links[i];
    const style = built ? `stroke="${PLAYER_COLOURS[built.owner]}" stroke-width="7"`
      : `stroke="#9aa39a" stroke-width="3"${(rail ? railOk : canal) ? '' : ' stroke-dasharray="6 6" opacity="0.6"'}`;
    if (hlLinks.has(i)) o.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f2c200" stroke-width="15" opacity="0.75"/>`);
    o.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${style}/>`);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    o.push(`<circle cx="${mx}" cy="${my}" r="9" fill="#fff" stroke="#9aa39a"/><text x="${mx}" y="${my + 3.5}" font-size="10" text-anchor="middle" fill="#555">${i}</text>`);
  });
  for (const [loc, vp] of Object.entries(map.external)) {
    if (!XY[loc]) continue;
    const [x, y] = XY[loc], t = trade.has(loc);
    o.push(`<rect x="${x - 48}" y="${y - 16}" width="96" height="32" rx="6" fill="${t ? '#d9d2bf' : '#e4e4e4'}" stroke="#777"/>`);
    o.push(`<text x="${x}" y="${y - 2}" font-size="12" text-anchor="middle" font-weight="600">${esc(loc)}</text>`);
    o.push(`<text x="${x}" y="${y + 11}" font-size="9.5" text-anchor="middle" fill="#555">${t ? 'trade · ' : ''}${vp} link VP</text>`);
  }
  for (const [loc, allowed] of Object.entries(map.locations)) {
    if (!XY[loc]) continue;
    const cells = slotCorners(allowed.length, XY[loc]);
    const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
    const x0 = Math.min(...xs) - 4, y0 = Math.min(...ys) - 4, x1 = Math.max(...xs) + CELL + 4, y1 = Math.max(...ys) + CELL + 4;
    const hl = loc === hlLoc || hlSale.has(loc);
    o.push(`<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="5" fill="#fbfbf7" stroke="${hl ? '#f2c200' : '#8b8b80'}" stroke-width="${hl ? 4 : 1}"/>`);
    o.push(`<text x="${(x0 + x1) / 2}" y="${y1 + 13}" font-size="11.5" text-anchor="middle" font-weight="600">${esc(L.short[loc] || loc)}</text>`);
    cells.forEach(([x, y], k) => {
      const t = s.board[loc][k];
      if (!t) {
        const slotHl = highlight && highlight.loc === loc && highlight.slot === k;
        o.push(`<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="3" fill="${slotHl ? '#fff3b0' : '#f3f3ee'}" stroke="#c9c9c0" stroke-dasharray="3 2"/>`);
        allowed[k].forEach((ind, j) => o.push(`<text x="${x + CELL / 2}" y="${y + 16 + j * 12}" font-size="9" text-anchor="middle" fill="#9a9a90">${IND[ind]}</text>`));
        return;
      }
      const col = PLAYER_COLOURS[t.owner], ink = t.flipped ? '#fff' : col;
      o.push(`<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="3" fill="${t.flipped ? col : '#fff'}" stroke="${col}" stroke-width="2.5"/>`);
      o.push(`<text x="${x + CELL / 2}" y="${y + 15}" font-size="10.5" text-anchor="middle" font-weight="700" fill="${ink}">${IND[t.ind]}</text>`);
      o.push(`<text x="${x + CELL / 2}" y="${y + 27}" font-size="10" text-anchor="middle" fill="${ink}">${ROMAN[t.level]}</text>`);
      const cube = t.ind === 'coal' ? '#222' : '#d07a2a';
      for (let c = 0; c < (t.cubes || 0); c++) o.push(`<rect x="${x + 3 + c * 6.5}" y="${y + CELL - 9}" width="5.5" height="5.5" fill="${cube}" stroke="#fff" stroke-width="0.6"/>`);
    });
  }
  o.push('</svg>');
  return o.join('');
}

// Plain numbers for the panel beside the board. E = the engine module; viewer = whose hand to include (or null).
export function viewOf(s, E, viewer = null) {
  const m = E.M(s);
  return {
    era: s.era, round: s.round, roundsInEra: E.roundsInEra(s), toMove: E.currentPlayer(s), actionsLeft: s.actionsLeft,
    deck: s.deck.length, coalMarket: s.coalMarket, ironMarket: s.ironMarket,
    dcmPos: s.dcm.pos, dcmTrack: m.dcmTrack, dcmLeft: s.dcm.pile.length,
    players: s.players.map((pl, p) => ({
      vp: pl.vp, money: pl.money, income: E.incomeLevel(pl.incomeSpace), cards: pl.hand.length, linksLeft: pl.linksLeft,
      links: s.links.filter((l) => l && l.owner === p).length,
    })),
    viewer, hand: viewer === null ? null : [...s.players[viewer].hand].sort(),
  };
}

const cardText = (c) => c.replace('L:', '').replace('I:', 'any ').replace('Barrow-in-Furness', 'Barrow');

export function panelHTML(v, names = null) {
  names = names || v.players.map((_, p) => `Seat ${p}`);
  const rows = v.players.map((pl, p) => `<tr><td><span style="color:${PLAYER_COLOURS[p]}">■</span> ${esc(names[p])}${p === v.toMove ? ' ◀' : ''}</td><td>${pl.vp}</td><td>£${pl.money}</td><td>${pl.income}</td><td>${pl.links}</td><td>${pl.linksLeft ?? ''}</td><td>${pl.cards}</td></tr>`).join('');
  const track = [...v.dcmTrack.map((x) => (x > 0 ? `+${x}` : String(x))), 'X'].map((t, i) => (i === v.dcmPos ? `<b>[${t}]</b>` : t)).join(' ');
  const era = v.era[0].toUpperCase() + v.era.slice(1);
  return `<p style="margin:0 0 6px"><b>${era} Era, round ${v.round} of ${v.roundsInEra}</b> · ${esc(names[v.toMove])} to move, ${v.actionsLeft} action${v.actionsLeft === 1 ? '' : 's'} left · deck ${v.deck}</p>`
    + `<table style="border-collapse:collapse;font-size:13px"><tr><th></th><th>VP</th><th>Money</th><th>Income</th><th>Links</th><th>Tiles left</th><th>Cards</th></tr>${rows}</table>`
    + `<p style="margin:6px 0">Coal market ${v.coalMarket} cubes · Iron market ${v.ironMarket} cubes · Cotton Market ${track} (${v.dcmLeft} tiles left)</p>`
    + (v.hand ? `<p style="margin:6px 0"><b>${esc(names[v.viewer])}'s hand:</b> ${v.hand.map((c) => esc(cardText(c))).join(', ')}</p>` : '');
}

export function moveText(m) {
  const c = (m.cards || []).map(cardText).join(', '), card = c ? ` · ${c}` : '';
  switch (m.type) {
    case 'build': return `Build ${IND[m.ind]} in ${m.loc} (slot ${m.slot})${m.double ? ', double' : ''}${card}`;
    case 'network': return `Link${m.links.length > 1 ? 's' : ''} ${m.links.join(' + ')}${card}`;
    case 'develop': return `Develop ${m.inds.map((i) => IND[i]).join(' + ')}${card}`;
    case 'sell': return `Sell ${m.sales.map((x) => `${x.mill[0]} → ${x.dcm ? 'Cotton Market' : x.port[0]}`).join('; ')}${card}`;
    case 'loan': return `Loan £${m.amount}${card}`;
    default: return `Pass${card}`;
  }
}
