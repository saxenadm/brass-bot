// Re-test a bot decision from an exported game with many paired simulations.
//   node tools/eval-position.mjs <export.json>                 list the bot's decisions
//   node tools/eval-position.mjs <export.json> <i> <N> "<move title part>" "<another>" ...
// Prints mean final margin per move and the paired difference with a 95% range.
// The bot's card draws come from the record (pages from 1 Dec 2026) or are rebuilt from the text log.
import fs from 'node:fs';
import * as E from '../engine.js';
import * as B from '../bot.js';
import * as X from '../describe.js';
import * as R from '../review.js';

const argv = process.argv.slice(2);
const ci = argv.indexOf('--cfg'); // --cfg '<json>' overrides the bot's CONFIG
if (ci >= 0) { const c = JSON.parse(argv.splice(ci, 2)[1]); for (const k of Object.keys(c)) if (!(k in B.CONFIG)) throw new Error(`unknown CONFIG key "${k}"`); Object.assign(B.CONFIG, c); }
const [file, idxArg, nArg, ...patterns] = argv;
const exp = JSON.parse(fs.readFileSync(file, 'utf8'));
const names = exp.names || ['Bot', 'You'];
const s = E.clone(exp.initial);
const decisions = [];
for (const r of R.recordWithDraws(exp)) {
  if (r.draw) { R.fillHand(s, r.p, r.draw); continue; }
  if (r.p === 0) decisions.push({ state: E.clone(s), title: X.describeMove(s, r.move, names).title, bot: r.bot });
  E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
}
if (idxArg === undefined) {
  decisions.forEach((d, i) => console.log(i, `${d.state.era} ${d.state.round}`, `£${d.state.players[0].money}`, d.title));
  process.exit(0);
}
const { state } = decisions[+idxArg];
const N = +nArg || 300;
const all = E.legalMoves(state, { discard: 'auto', doublePair: 'auto' });
// An exact title wins over a partial match.
const moves = patterns.map((p) => { const m = all.find((mv) => X.describeMove(state, mv, names).title === p) || all.find((mv) => X.describeMove(state, mv, names).title.includes(p)); if (!m) throw new Error(`no legal move matching "${p}"`); return m; });
const res = moves.map(() => []);
const rng = E.makeRng(99);
for (let k = 0; k < N; k++) {
  const seed = Math.floor(rng() * 2 ** 31);
  moves.forEach((m, i) => { const r = E.makeRng(seed); const d = B.determinize(state, 0, r); E.applyMove(d, m, { trust: true }); B.rollout(d, r, 0); res[i].push(B.outcome(d, 0, 'lead')); });
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
moves.forEach((m, i) => console.log(X.describeMove(state, m, names).title.padEnd(48), 'mean', mean(res[i]).toFixed(1).padStart(6), ' sd', sd(res[i]).toFixed(1)));
for (let i = 1; i < moves.length; i++) { const diff = res[0].map((v, k) => v - res[i][k]); console.log(`[0] minus [${i}]: ${mean(diff).toFixed(1)} ± ${(1.96 * sd(diff) / Math.sqrt(N)).toFixed(1)} VP (95%)`); }
