// Training rows for fitting quickScore's weights to the search's choices (scoring fit, step 2; owner, 10 Dec).
// Replays saved self-play games (tools/collect-games.mjs) and, at every move the search chose (not an explored move,
// not a forced one), scores each move the bot could make (botMoves of legalMoves, as the search lists them) part by
// part with quickScore(s, m, feats). Also marks the moves the search actually compared: its shortlist under the
// weights the games were played with (top k by quickScore plus the best move of each type, as in searchGen).
//
//   node tools/quick-data.mjs --games data/selfplay/full2p-night2.jsonl[,more.jsonl] --out data/quick/full2p [--every 1] [--max-games n]
//
// Writes <out>.json (parts, settings, one entry per decision) and flat arrays, one row per candidate move:
//   <out>.cand.u8   bit 0 = the search's choice, bit 1 = in the search's shortlist
//   <out>.h.f32     quickScore with the weights the games were played with
//   <out>.fptr.i32  start of each candidate's parts in fcol / fval (length = candidates + 1)
//   <out>.fcol.i16, <out>.fval.f32   sparse part values (index into parts)
//   with --after 1 (learned move scorer, 19 Dec; policy.js): <out>.xb.f32 position-model inputs before each decision
//   (decisions x inputs), and per candidate the sparse change in those inputs after the move:
//   <out>.dptr.i32 (length = candidates + 1), <out>.dcol.i16, <out>.dval.f32.
//   with --codes 1 (19 Dec): what each move is (policy.moveCodes): <out>.cptr.i32, <out>.ccol.i16, <out>.cval.f32;
//   --codes-only 1 writes only those three files (and <out>.codes.json), aligned with an earlier export of the same games.
//   Soft labels (21 Dec): for games that saved the search's candidates (collect-games 'alts'), <out>.am.f32 = the
//   search's mean for each candidate it compared (NaN if not compared) and <out>.an.f32 = its simulations (0 if not
//   compared); bit 1 of cand.u8 is then the real compared set rather than the reconstructed shortlist.
// Decision entry: [seed, ply, era (0 canal, 1 rail), mover seat, other-seat flag, first candidate, candidates, round].
// Seeds with seed % 10 in 0-1 are the held-back games: tools/quick-fit.py keeps them out of the fit.
import fs from 'node:fs';
import path from 'node:path';
import * as E from '../engine.js';
import * as B from '../bot.js';
import * as V from '../value.js';
import * as P from '../policy.js';
import { hiddenView } from './cube-use.mjs';

const a = {};
for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
if (!a.games || !a.out) { console.error('usage: --games a.jsonl[,b.jsonl] --out data/quick/name [--every n] [--max-games n]'); process.exit(1); }
const codesOnly = a['codes-only'] === '1', codes = codesOnly || a.codes === '1', after = !codesOnly && a.after === '1', every = +(a.every || 1), maxGames = +(a['max-games'] || Infinity);

// Growable typed arrays: plain arrays of this size (up to ~10^8 values) run out of Node's heap.
class Buf {
  constructor(T) { this.T = T; this.a = new T(1 << 16); this.length = 0; }
  push(x) { if (this.length === this.a.length) { const b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.length++] = x; }
  bytes() { return Buffer.from(this.a.buffer, 0, this.length * this.T.BYTES_PER_ELEMENT); }
}
const parts = B.QUICK_PARTS, col = Object.fromEntries(parts.map((p, i) => [p, i]));
const decisions = [], cand = new Buf(Uint8Array), hs = new Buf(Float32Array), fptr = new Buf(Int32Array), fcol = new Buf(Int16Array), fval = new Buf(Float32Array);
fptr.push(0);
const xb = new Buf(Float32Array), dptr = new Buf(Int32Array), dcol = new Buf(Int16Array), dval = new Buf(Float32Array);
dptr.push(0);
const am = new Buf(Float32Array), an = new Buf(Float32Array);
let withAlts = 0, altMisses = 0;
const cptr = new Buf(Int32Array), ccol = new Buf(Int16Array), cval = new Buf(Float32Array);
cptr.push(0);
let codeNames = null;
let nInputs = 0, inputNames = null;
let games = 0, misses = 0, forced = 0, explored = 0;
const shortlistSize = (budget) => (budget >= B.CONFIG.deepBudget ? B.CONFIG.deepShortlist : B.shortlistFor(budget));
const sources = [];

for (const file of a.games.split(',')) {
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  const settings = JSON.parse(JSON.parse(lines[0]).settings);
  sources.push({ file: path.basename(file), settings });
  if (settings.cfg && Object.keys(settings.cfg).some((k) => k !== 'valueTurns')) throw new Error(`${file}: cfg ${JSON.stringify(settings.cfg)} changes the bot; not supported`);
  let n = 0;
  for (const line of lines.slice(1)) {
    if (n >= maxGames) break;
    const g = JSON.parse(line);
    if (!g.moves) continue;
    n++; games++;
    const s = E.newGame({ seed: g.seed, startPlayer: 0, variant: g.variant || 'alt-2p' });
    const ex = new Set(g.explored || []);
    g.moves.forEach((mv, ply) => {
      const p = E.currentPlayer(s);
      if (ex.has(ply)) explored++;
      else if (!g.est || g.est[ply] === null) forced++;
      else if (ply % every === 0) {
        const isOther = g.other === p;
        const budget = isOther && settings.other && settings.other.budget ? settings.other.budget : settings.budget;
        E.withCoalMemo(() => {
          const all = B.botMoves(s, E.legalMoves(s, { discard: 'auto', doublePair: 'auto' }));
          if (all.length < 2) return;
          const want = B.moveKey(mv);
          const rows = all.map((m) => { const f = {}; const h = codesOnly ? 0 : B.quickScore(s, m, f); return { m, f, h, key: B.moveKey(m) }; });
          const chosen = rows.findIndex((r) => r.key === want);
          if (chosen < 0) { misses++; return; }
          // The search's shortlist (searchGen): top k by quickScore, then the best move of each type.
          const k = shortlistSize(budget);
          const order = rows.map((r, i) => i).sort((x, y) => rows[y].h - rows[x].h);
          const inList = new Set(order.slice(0, k));
          for (const t of ['build', 'sell', 'network', 'loan', 'develop', 'pass']) {
            if (inList.size >= k + 3) break;
            const b = order.find((i) => rows[i].m.type === t);
            if (b !== undefined) inList.add(b);
          }
          // The candidates the search really compared, with its mean and simulations (index into the view's move list).
          const al = g.alts && g.alts[ply];
          const stat = new Map();
          if (al) {
            const vkeys = B.botMoves(hiddenView(s, p), E.legalMoves(hiddenView(s, p), { discard: 'auto', doublePair: 'auto' })).map((x) => B.moveKey(x));
            const byKey = new Map(rows.map((r, i) => [r.key, i]));
            for (const [vi, mean, sims] of al) { const i = byKey.get(vkeys[vi]); if (i === undefined) altMisses++; else stat.set(i, [mean, sims]); }
            if (stat.size) { withAlts++; inList.clear(); for (const i of stat.keys()) inList.add(i); }
          }
          if (codes) {
            if (!codeNames) codeNames = P.codeNames(s).names;
            for (const r of rows) { for (const [i, v] of P.moveCodes(s, r.m)) { ccol.push(i); cval.push(v); } cptr.push(ccol.length); }
          }
          if (after) {
            const { before, deltas } = P.moveInputs(s, rows.map((r) => r.m), p, g.seed * 1000 + ply);
            if (!inputNames) { inputNames = V.inputNames(s); nInputs = before.length; }
            for (const x of before) xb.push(x);
            for (const dl of deltas) { for (const [i, c] of dl) { dcol.push(i); dval.push(c); } dptr.push(dcol.length); }
          }
          decisions.push([g.seed, ply, s.era === 'canal' ? 0 : 1, p, isOther ? 1 : 0, cand.length, rows.length, s.round]);
          rows.forEach((r, i) => {
            cand.push((i === chosen ? 1 : 0) | (inList.has(i) ? 2 : 0));
            hs.push(r.h);
            const st = stat.get(i); am.push(st ? st[0] : NaN); an.push(st ? st[1] : 0);
            for (const [name, x] of Object.entries(r.f)) if (x !== 0) { fcol.push(col[name]); fval.push(x); }
            fptr.push(fcol.length);
          });
        });
      }
      E.applyMove(s, mv, { trust: true });
    });
    if (games % 100 === 0) console.log(`${games} games, ${decisions.length} decisions, ${cand.length} candidates`);
  }
}

fs.mkdirSync(path.dirname(a.out), { recursive: true });
const variant = sources[0].settings.variant || 'alt-2p';
if (sources.some((x) => (x.settings.variant || 'alt-2p') !== variant)) throw new Error('files from different setups');
if (codes) {
  fs.writeFileSync(a.out + '.cptr.i32', cptr.bytes());
  fs.writeFileSync(a.out + '.ccol.i16', ccol.bytes());
  fs.writeFileSync(a.out + '.cval.f32', cval.bytes());
  fs.writeFileSync(a.out + '.codes.json', JSON.stringify({ codeNames, decisions: decisions.length, candidates: cand.length }));
}
if (codesOnly) { console.log(`${variant}: codes for ${decisions.length} decisions, ${cand.length} candidates`); process.exit(0); }
fs.writeFileSync(a.out + '.json', JSON.stringify({ tool: 'quick-data', variant, parts, sources, games, misses, forced, explored,
  defaults: B.QUICK_DEFAULTS, cashPenalty: B.CONFIG.cashPenalty, inputNames, withAlts, decisions }));
if (after) {
  fs.writeFileSync(a.out + '.xb.f32', xb.bytes());
  fs.writeFileSync(a.out + '.dptr.i32', dptr.bytes());
  fs.writeFileSync(a.out + '.dcol.i16', dcol.bytes());
  fs.writeFileSync(a.out + '.dval.f32', dval.bytes());
}
fs.writeFileSync(a.out + '.cand.u8', cand.bytes());
fs.writeFileSync(a.out + '.am.f32', am.bytes());
fs.writeFileSync(a.out + '.an.f32', an.bytes());
fs.writeFileSync(a.out + '.h.f32', hs.bytes());
fs.writeFileSync(a.out + '.fptr.i32', fptr.bytes());
fs.writeFileSync(a.out + '.fcol.i16', fcol.bytes());
fs.writeFileSync(a.out + '.fval.f32', fval.bytes());
console.log(`${variant}: ${games} games, ${decisions.length} decisions, ${cand.length} candidates, ${fcol.length} part values; ` +
  `skipped ${explored} explored and ${forced} forced moves; search's move not among the bot's moves: ${misses}; ` +
  `decisions with the search's candidates: ${withAlts}, candidates not found: ${altMisses}`);
