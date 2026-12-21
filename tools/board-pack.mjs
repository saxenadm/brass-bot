// Pack saved games for the dashboard's game viewer: every position of each chosen game, with the off-map numbers,
// the move played and the position model's predicted final margin (seat 0's view) next to the real one.
// Also writes the dashboard's copy of board.js (a plain script that sets window.BrassBoard).
//
//   node tools/board-pack.mjs --games data/selfplay/night2.jsonl --pick 12 [--also data/selfplay/night1.jsonl --also-pick 8]
//                             [--model models/position1.json] [--out results/dashboard]
// Games are picked evenly through each file. Writes <out>/games.json ({rows, meta}), <out>/board_map.json, <out>/board.js.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../engine.js';
import * as V from '../value.js';
import * as G from '../board.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const a = {};
for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const out = path.join(ROOT, a.out || 'results/dashboard');
const model = JSON.parse(fs.readFileSync(path.join(ROOT, a.model || 'models/position1.json')));
const CODE = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
const meta = (inputs) => [{ label: 'board-pack.mjs', value: CODE, type: 'code', lang: 'javascript' }, { label: 'Input', value: inputs.join(', ') }, { label: 'Made', value: new Date().toISOString() }];

function pick(file, n) {
  const games = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n').filter((l) => l.startsWith('{"seed"')).map((l) => JSON.parse(l));
  const step = games.length / Math.min(n, games.length);
  return Array.from({ length: Math.min(n, games.length) }, (_, k) => games[Math.floor(k * step)]).map((g) => ({ g, file: path.basename(file, '.jsonl') }));
}
const chosen = [...pick(a.games, +(a.pick || 12)), ...(a.also ? pick(a.also, +(a['also-pick'] || 8)) : [])];
const rows = [];
for (const { g, file } of chosen) {
  const opp = g.other === undefined ? (file === 'night2' ? 'model bot vs itself' : 'current bot vs itself') : `seat ${1 - g.other} model bot, seat ${g.other} current bot`;
  const label = `${file} · seed ${g.seed} · ${opp} · ${g.vp[0]}–${g.vp[1]}`;
  const s = E.newGame({ seed: g.seed, startPlayer: 0 });
  for (let i = 0; i <= g.moves.length; i++) {
    const m = g.moves[i] || null, mover = s.gameOver ? null : E.currentPlayer(s);
    rows.push({
      game: label, seed: g.seed, i, mover, move: m ? G.moveText(m) : 'Game over', explored: (g.explored || []).includes(i) ? 'yes' : 'no',
      move_json: JSON.stringify(m), state: JSON.stringify({ era: s.era, board: s.board, links: s.links }), view: JSON.stringify(G.viewOf(s, E, mover)),
      predicted: s.gameOver ? g.vp[0] - g.vp[1] : +V.predictMargin(model, s, 0).toFixed(1), final: g.vp[0] - g.vp[1],
    });
    if (m) E.applyMove(s, m, { trust: true });
  }
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'games.json'), JSON.stringify({ rows, meta: meta([a.games, a.also].filter(Boolean)) }));
const M = E.M(E.newGame({ seed: 1, startPlayer: 0 }));
fs.writeFileSync(path.join(out, 'board_map.json'), JSON.stringify({ rows: [{ map: JSON.stringify({ id: M.id, locations: M.locations, external: M.external, tradeIcons: [...M.tradeIcons], links: M.links }) }], meta: meta(['data.js']) }));
const src = fs.readFileSync(path.join(ROOT, 'board.js'), 'utf8').replace(/^export /gm, '');
fs.writeFileSync(path.join(out, 'board.js'), `(() => {\n${src}\nwindow.BrassBoard = { LAYOUT, PLAYER_COLOURS, esc, boardSVG, panelHTML, moveText };\n})();\n`);
console.log(`${chosen.length} games, ${rows.length} positions, ${(fs.statSync(path.join(out, 'games.json')).size / 1e6).toFixed(1)} MB`);
