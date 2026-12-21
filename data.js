// Static game data for Brass: Lancashire, community 2-player variant (Alternate Map).
// Rules authority: Roxley rulebook v2018.11 + community 2-player setup
// (40-card cog deck, reduced Distant Cotton Market tiles, £25 start).
// All values read from photos of the user's copy and confirmed by the user.

export const COTTON = 'cotton', PORT = 'port', SHIPYARD = 'shipyard', IRON = 'iron', COAL = 'coal';
export const INDUSTRIES = [COTTON, PORT, SHIPYARD, IRON, COAL];

export const ANY = 'any', CANAL_ONLY = 'canal', RAIL_ONLY = 'rail', NEVER = 'never';

// level -> { cost, coal, iron, vp, income (track spaces), cubes produced, count, era }
const t = (cost, coal, iron, vp, income, cubes, count, era) => ({ cost, coal, iron, vp, income, cubes, count, era });
export const TILES = {
  [COTTON]: { 1: t(12, 0, 0, 5, 5, 0, 3, CANAL_ONLY), 2: t(14, 1, 0, 5, 4, 0, 3, ANY), 3: t(16, 1, 1, 9, 3, 0, 3, ANY), 4: t(18, 1, 1, 12, 2, 0, 3, ANY) },
  [PORT]: { 1: t(6, 0, 0, 2, 3, 0, 2, CANAL_ONLY), 2: t(7, 0, 0, 4, 3, 0, 2, ANY), 3: t(8, 0, 0, 6, 4, 0, 2, ANY), 4: t(9, 0, 0, 9, 4, 0, 2, ANY) },
  [SHIPYARD]: { 0: t(0, 0, 0, 0, 0, 0, 2, NEVER), 1: t(16, 1, 1, 10, 2, 0, 2, CANAL_ONLY), 2: t(25, 1, 1, 18, 1, 0, 2, RAIL_ONLY) },
  [IRON]: { 1: t(5, 1, 0, 3, 3, 4, 1, CANAL_ONLY), 2: t(7, 1, 0, 5, 3, 4, 1, ANY), 3: t(9, 1, 0, 7, 2, 5, 1, ANY), 4: t(12, 1, 0, 9, 1, 6, 1, ANY) },
  [COAL]: { 1: t(5, 0, 0, 1, 4, 2, 1, CANAL_ONLY), 2: t(7, 0, 0, 2, 7, 3, 2, ANY), 3: t(8, 0, 1, 3, 6, 4, 2, ANY), 4: t(10, 0, 1, 4, 5, 5, 2, ANY) },
};
export const MIN_LEVEL = { [COTTON]: 1, [PORT]: 1, [SHIPYARD]: 0, [IRON]: 1, [COAL]: 1 };
export const MAX_LEVEL = { [COTTON]: 4, [PORT]: 4, [SHIPYARD]: 2, [IRON]: 4, [COAL]: 4 };

// Building spaces: each is the list of industries it accepts.
export const LOCATIONS = {
  'Barrow-in-Furness': [[SHIPYARD], [IRON]],
  'Lancaster': [[PORT], [COTTON, PORT]],
  'Fleetwood': [[PORT]],
  'Preston': [[COTTON, PORT], [IRON], [PORT]],
  'Blackburn': [[COTTON, COAL], [COTTON, COAL], [IRON]],
  'Burnley': [[COTTON, COAL], [COTTON, COAL]],
  'Colne': [[COTTON], [COTTON]],
  'Bury': [[COTTON, COAL], [COTTON, COAL]],
  'Wigan': [[COAL], [COAL]],
  'Bolton': [[COTTON, COAL], [COTTON, COAL], [IRON]],
  'Manchester': [[COTTON, COAL], [COTTON, COAL], [COTTON, COAL], [IRON]],
  'Warrington': [[PORT], [COTTON, COAL]],
  'Liverpool': [[PORT], [PORT], [SHIPYARD], [PORT]],
};
// Off-map locations: no building spaces; value = printed link-VP icons.
export const EXTERNAL = { Scotland: 2, Yorkshire: 2, Blackpool: 2, Southport: 2 };
export const ALL_LOCATIONS = [...Object.keys(LOCATIONS), ...Object.keys(EXTERNAL)];
// Printed market trade icons (port tiles on the board also count).
export const TRADE_ICONS = new Set(['Scotland', 'Yorkshire']);

// [a, b, canalAllowed]; every line allows rail.
export const LINKS = [
  ['Scotland', 'Lancaster', true], ['Lancaster', 'Preston', true], ['Fleetwood', 'Preston', true],
  ['Preston', 'Wigan', true], ['Wigan', 'Liverpool', true], ['Wigan', 'Warrington', true],
  ['Wigan', 'Blackburn', true], ['Blackburn', 'Burnley', true], ['Burnley', 'Colne', true],
  ['Colne', 'Yorkshire', true], ['Bolton', 'Bury', true], ['Bolton', 'Manchester', true],
  ['Bury', 'Manchester', true], ['Warrington', 'Manchester', true],
  ['Barrow-in-Furness', 'Lancaster', false], ['Blackpool', 'Preston', false], ['Preston', 'Southport', false],
  ['Preston', 'Blackburn', false], ['Southport', 'Liverpool', false], ['Southport', 'Wigan', false],
  ['Wigan', 'Bolton', false], ['Blackburn', 'Bolton', false], ['Burnley', 'Bury', false],
  ['Liverpool', 'Warrington', false],
];
export const LINK_COST_CANAL = 3, LINK_COST_RAIL_1 = 5, LINK_COST_RAIL_2 = 15;
export const LINK_TILES_PER_PLAYER = 14;

// Markets: spaces cheapest first. Cubes always occupy the most expensive spaces.
export const COAL_MARKET = [2, 2, 3, 3, 4, 4];
export const IRON_MARKET = [2, 2, 3, 3, 4, 4];
export const EMPTY_MARKET_PRICE = 5;

// Distant Cotton Market track, top to bottom: income bonus; index 8 is X.
export const DCM_TRACK = [3, 3, 2, 2, 1, 1, 0, 0];
export const DCM_X = DCM_TRACK.length;
export const DCM_TILES = [-4, -3, -3, -2, -2, -2, -2, -1];

// Cog deck (40 cards).
export const LOCATION_CARDS = {
  Burnley: 2, Colne: 2, 'Barrow-in-Furness': 2, Fleetwood: 1, Lancaster: 2, Blackburn: 2,
  Liverpool: 3, Warrington: 2, Preston: 2, Bolton: 2, Wigan: 1, Bury: 1, Manchester: 3,
};
export const INDUSTRY_CARDS = { [IRON]: 2, [COAL]: 4, [PORT]: 3, [SHIPYARD]: 1, [COTTON]: 5 };

function deckFrom(locs, inds) {
  const d = [];
  for (const [l, n] of Object.entries(locs)) for (let i = 0; i < n; i++) d.push('L:' + l);
  for (const [k, n] of Object.entries(inds)) for (let i = 0; i < n; i++) d.push('I:' + k);
  return d;
}

// ---------------------------------------------------------------------------
// Maps and variants
// ---------------------------------------------------------------------------
function makeMap(m) {
  m.allLocations = [...Object.keys(m.locations), ...Object.keys(m.external)];
  m.locIdx = Object.fromEntries(m.allLocations.map((l, i) => [l, i]));
  m.dcmX = m.dcmTrack.length;
  return m;
}
export const MAPS = {
  alternate: makeMap({
    id: 'alternate', locations: LOCATIONS, external: EXTERNAL, tradeIcons: TRADE_ICONS, links: LINKS,
    coalMarket: COAL_MARKET, ironMarket: IRON_MARKET, dcmTrack: DCM_TRACK,
  }),
  // Full Map (3-4 players), read from the Roxley rulebook's setup spread (pages 4-5).
  // Confirmed by the owner 2026-11-30 (checklist in the research doc; item 26 corrected: Scotland–Lancaster is rail only).
  full: makeMap({
    id: 'full',
    locations: {
      'Barrow-in-Furness': [[SHIPYARD], [IRON]],
      'Lancaster': [[PORT], [COTTON, PORT]],
      'Fleetwood': [[PORT]],
      'Preston': [[COTTON, PORT], [IRON], [PORT]],
      'Blackburn': [[COTTON, COAL], [COTTON, COAL], [IRON]],
      'Burnley': [[COTTON, COAL], [COTTON, COAL]],
      'Colne': [[COTTON], [COTTON]],
      'Bury': [[COTTON, COAL], [COTTON, COAL]],
      'Rochdale': [[COTTON, COAL], [COTTON, COAL], [IRON]],
      'Oldham': [[COTTON, COAL], [COTTON, COAL]],
      'Wigan': [[COAL], [COAL]],
      'Bolton': [[COTTON, COAL], [COTTON, COAL], [IRON]],
      'Manchester': [[COTTON, COAL], [COTTON, COAL], [COTTON, COAL], [IRON]],
      'Stockport': [[COTTON], [COTTON]],
      'Macclesfield': [[COTTON], [COTTON]],
      'Warrington': [[PORT], [COTTON, COAL]],
      'Liverpool': [[PORT], [PORT], [SHIPYARD], [PORT]],
      'Birkenhead': [[SHIPYARD]],
      'Ellesmere Port': [[PORT]],
    },
    external: { Scotland: 2, Yorkshire: 2, Blackpool: 2, Southport: 2, Northwich: 2, 'The Midlands': 2 },
    tradeIcons: new Set(['Scotland', 'Yorkshire', 'The Midlands']),
    // [a, b, canalAllowed, railAllowed = true]
    links: [
      ['Barrow-in-Furness', 'Lancaster', false], ['Scotland', 'Lancaster', false], ['Lancaster', 'Preston', true],
      ['Fleetwood', 'Preston', true], ['Blackpool', 'Preston', false], ['Preston', 'Southport', false],
      ['Preston', 'Wigan', true], ['Preston', 'Blackburn', false], ['Southport', 'Wigan', false],
      ['Southport', 'Liverpool', false], ['Wigan', 'Liverpool', true], ['Wigan', 'Blackburn', true],
      ['Wigan', 'Bolton', false], ['Wigan', 'Warrington', true], ['Blackburn', 'Burnley', true],
      ['Blackburn', 'Bolton', false], ['Burnley', 'Colne', true], ['Colne', 'Yorkshire', true],
      ['Burnley', 'Bury', false], ['Bolton', 'Bury', true], ['Bolton', 'Manchester', true],
      ['Bury', 'Manchester', true], ['Bury', 'Rochdale', false], ['Rochdale', 'Yorkshire', true],
      ['Rochdale', 'Oldham', true], ['Oldham', 'Manchester', true], ['Manchester', 'Stockport', true],
      ['Stockport', 'Macclesfield', true], ['Macclesfield', 'The Midlands', true], ['Northwich', 'The Midlands', true],
      ['Ellesmere Port', 'Northwich', true], ['Ellesmere Port', 'Birkenhead', false], ['Liverpool', 'Ellesmere Port', true, false],
      ['Ellesmere Port', 'Warrington', true], ['Liverpool', 'Warrington', false], ['Warrington', 'Manchester', true],
    ],
    coalMarket: [1, 1, 2, 2, 3, 3, 4, 4], ironMarket: [1, 1, 2, 2, 3, 3, 4, 4], dcmTrack: [3, 3, 2, 2, 1, 1, 0, 0],
  }),
};

// A variant fixes the map, player count, deck, money and Distant Cotton Market tiles.
// Rounds per era follow from the deck: Canal = 1 + ((cards - n) / n - 1) / 2, Rail = cards / n / 2.
export const VARIANTS = {
  'alt-2p': {
    id: 'alt-2p', label: '2 players · Alternate Map (community variant)', map: 'alternate', players: 2, startMoney: 25,
    deck: deckFrom(LOCATION_CARDS, INDUSTRY_CARDS), dcmTiles: DCM_TILES,
  },
  // Roxley's own 2-player game: Full Map, £30, 40 cards (player aid 2-player column: no blue or teal
  // location cards and no Cotton Mill cards; those locations can still be built in), and the
  // Roxley 2-player Distant Cotton Market tiles (ROXLEY_DCM[2], set below).
  'full-2p': {
    id: 'full-2p', label: '2 players · Full Map (Roxley rules)', map: 'full', players: 2, startMoney: 30,
    deck: deckFrom({ Birkenhead: 2, 'Ellesmere Port': 1, Liverpool: 3, Warrington: 2, Preston: 3, Bolton: 2, Wigan: 2,
      Bury: 1, Manchester: 4, Oldham: 2, Rochdale: 2, Stockport: 2, Macclesfield: 2 },
    { [IRON]: 3, [COAL]: 3, [PORT]: 3, [SHIPYARD]: 3 }),
    dcmTiles: null, // set below from ROXLEY_DCM
  },
  'full-3p': {
    id: 'full-3p', label: '3 players · Full Map', map: 'full', players: 3, startMoney: 30,
    deck: deckFrom({ 'Barrow-in-Furness': 2, Fleetwood: 1, Lancaster: 2, Blackburn: 2, Birkenhead: 2, 'Ellesmere Port': 1, Liverpool: 3, Warrington: 2,
      Preston: 3, Bolton: 2, Wigan: 2, Bury: 1, Manchester: 4, Oldham: 2, Rochdale: 2, Stockport: 2, Macclesfield: 2 },
    { [IRON]: 3, [COAL]: 4, [PORT]: 4, [SHIPYARD]: 3, [COTTON]: 5 }),
    dcmTiles: null, // set below from ROXLEY_DCM
  },
  'full-4p': {
    id: 'full-4p', label: '4 players · Full Map', map: 'full', players: 4, startMoney: 30,
    deck: deckFrom({ Burnley: 2, Colne: 2, 'Barrow-in-Furness': 2, Fleetwood: 1, Lancaster: 3, Blackburn: 2, Birkenhead: 2, 'Ellesmere Port': 1, Liverpool: 4, Warrington: 2,
      Preston: 3, Bolton: 2, Wigan: 2, Bury: 1, Manchester: 4, Oldham: 2, Rochdale: 2, Stockport: 2, Macclesfield: 2 },
    { [IRON]: 3, [COAL]: 4, [PORT]: 5, [SHIPYARD]: 3, [COTTON]: 8 }),
    dcmTiles: null, // set below from ROXLEY_DCM
  },
  // Engine-test variants only (not real game setups): Alternate Map with padded decks of the real 3p/4p sizes.
  'test-3p': {
    id: 'test-3p', label: 'TEST 3 players (Alternate Map, padded deck)', map: 'alternate', players: 3, startMoney: 30, test: true,
    deck: deckFrom({ ...LOCATION_CARDS, Preston: 3, Manchester: 4, Liverpool: 4, Bolton: 3, Wigan: 2, Bury: 2, Lancaster: 3, Blackburn: 3, Colne: 3, Burnley: 3, Fleetwood: 2 }, { ...INDUSTRY_CARDS, coal: 5, port: 4, iron: 3 }),
    dcmTiles: [-4, -3, -3, -3, -2, -2, -2, -2, -1, -1, 0, 0],
  },
  'test-4p': {
    id: 'test-4p', label: 'TEST 4 players (Alternate Map, padded deck)', map: 'alternate', players: 4, startMoney: 30, test: true,
    deck: deckFrom({ ...LOCATION_CARDS, Preston: 4, Manchester: 5, Liverpool: 5, Bolton: 4, Wigan: 3, Bury: 3, Lancaster: 3, Blackburn: 3, Colne: 2, Burnley: 2, Fleetwood: 1, Warrington: 3 }, { ...INDUSTRY_CARDS, coal: 6, port: 5, iron: 3, cotton: 8, shipyard: 2 }),
    dcmTiles: [-4, -3, -3, -3, -2, -2, -2, -2, -1, -1, 0, 0],
  },
};
// Roxley Distant Cotton Market tiles by player count (owner, 2026-11-30).
// Note: the community 2-player variant (alt-2p) uses a different 8 (DCM_TILES, per the rulebook's variant section).
export const ROXLEY_DCM = {
  2: [-1, -2, -2, -2, -3, -3, -3, -4],
  3: [-1, -2, -2, -2, -3, -3, -3, -4, 0, -2],
  4: [-1, -2, -2, -2, -3, -3, -3, -4, 0, -2, 0, -1],
};
VARIANTS['full-2p'].dcmTiles = ROXLEY_DCM[2];
VARIANTS['full-3p'].dcmTiles = ROXLEY_DCM[3];
VARIANTS['full-4p'].dcmTiles = ROXLEY_DCM[4];
const ALL_DCM = ROXLEY_DCM[4];
for (const n of [3, 4]) VARIANTS[`test-full-${n}p`] = { ...VARIANTS[`full-${n}p`], id: `test-full-${n}p`, label: `TEST ${n} players · Full Map (all 12 market tiles)`, dcmTiles: ALL_DCM, test: true };

export function roundsPerEra(variant) {
  const n = variant.players, c = variant.deck.length;
  return { canal: 1 + ((c - n) / n - 1) / 2, rail: c / n / 2 };
}
export const fullDeck = (variantId = 'alt-2p') => [...VARIANTS[variantId].deck];

export const START_MONEY = 25;
export const START_INCOME_SPACE = 10;
export const HAND_SIZE = 8;
export const ROUNDS_PER_ERA = 10;
export const CARDS_UNDER_TILE_CANAL = 2; // unused during the Canal Era
export const CARDS_UNDER_TILE_RAIL = 4;  // after these remain, last loan round

for (const v of Object.values(VARIANTS)) {
  const r = roundsPerEra(v);
  if (!Number.isInteger(r.canal) || !Number.isInteger(r.rail)) throw new Error(`variant ${v.id}: deck of ${v.deck.length} does not divide into whole rounds`);
}
if (fullDeck().length !== 40) throw new Error('deck size');
if (LINKS.length !== 24) throw new Error('links');
