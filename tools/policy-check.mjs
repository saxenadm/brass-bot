// Learned move scorer: check that policy.js rebuilds exactly the features tools/quick-data.mjs saved (--after 1), and
// that its scores pick the same moves as the training script's. Replays the first decisions of the saved games.
//   node tools/policy-check.mjs --data data/policy/full3p --games data/selfplay/full3p-night1.jsonl --model data/policy/full3p-policy1.json [--decisions 200]
import fs from 'node:fs';
import * as E from '../engine.js';
import * as B from '../bot.js';
import * as V from '../value.js';
import * as P from '../policy.js';

const a = {};
for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const meta = JSON.parse(fs.readFileSync(a.data + '.json', 'utf8'));
const rd = (ext, T) => { const b = fs.readFileSync(a.data + ext); return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); };
const xb = rd('.xb.f32', Float32Array), dptr = rd('.dptr.i32', Int32Array), dcol = rd('.dcol.i16', Int16Array), dval = rd('.dval.f32', Float32Array);
const fptr = rd('.fptr.i32', Int32Array), fcol = rd('.fcol.i16', Int16Array), fval = rd('.fval.f32', Float32Array), hs = rd('.h.f32', Float32Array);
const codes = fs.existsSync(a.data + '.cptr.i32');
const cptr = codes && rd('.cptr.i32', Int32Array), ccol = codes && rd('.ccol.i16', Int16Array), cval = codes && rd('.cval.f32', Float32Array);
const model = a.model ? JSON.parse(fs.readFileSync(a.model, 'utf8')) : null;
const N = meta.inputNames.length, Pn = meta.parts.length, want = +(a.decisions || 200);
const byKey = new Map(meta.decisions.map((d, i) => [`${d[0]}|${d[1]}`, i]));

let checked = 0, worst = 0, sameTop = 0;
for (const line of fs.readFileSync(a.games, 'utf8').split('\n').filter(Boolean).slice(1)) {
  if (checked >= want) break;
  const g = JSON.parse(line);
  const s = E.newGame({ seed: g.seed, startPlayer: 0, variant: g.variant || 'alt-2p' });
  for (let ply = 0; ply < g.moves.length && checked < want; ply++) {
    const di = byKey.get(`${g.seed}|${ply}`);
    if (di !== undefined) {
      const [, , , p, , first, n] = meta.decisions[di];
      const moves = E.withCoalMemo(() => B.botMoves(s, E.legalMoves(s, { discard: 'auto', doublePair: 'auto' })));
      if (moves.length !== n) throw new Error(`seed ${g.seed} ply ${ply}: ${moves.length} moves, saved ${n}`);
      const rows = E.withCoalMemo(() => P.moveFeatures(s, moves, p, g.seed * 1000 + ply, codes));
      let best = -Infinity;
      for (let k = 0; k < n; k++) best = Math.max(best, hs[first + k]);
      rows.forEach((x, k) => {
        const c = first + k, ref = new Float64Array(x.length);
        for (let i = 0; i < N; i++) ref[i] = xb[di * N + i];
        for (let j = dptr[c]; j < dptr[c + 1]; j++) ref[N + dcol[j]] = dval[j];
        for (let j = fptr[c]; j < fptr[c + 1]; j++) ref[2 * N + fcol[j]] = fval[j];
        const q = 2 * N + Pn;
        ref[q] = hs[c]; ref[q + 1] = hs[c] - best;
        if (codes) for (let j = cptr[c]; j < cptr[c + 1]; j++) ref[q + 2 + ccol[j]] = cval[j];
        for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(x[i] - ref[i]) / (1 + Math.abs(ref[i])));
      });
      if (model) {
        if (model.inputs.length !== rows[0].length) throw new Error(`model has ${model.inputs.length} inputs, rows ${rows[0].length}`);
        const js = rows.map((x) => V.forward(model, x)[0]);
        const sc = P.scoreMoves(model, s, moves, p, g.seed * 1000 + ply);
        if (js.indexOf(Math.max(...js)) === sc.indexOf(Math.max(...sc))) sameTop++;
      }
      checked++;
    }
    E.applyMove(s, g.moves[ply], { trust: true });
  }
}
console.log(`${checked} decisions: largest relative feature difference ${worst.toExponential(2)} (float32 rounding is ~1e-7)` +
  (model ? `; scoreMoves agrees with the rebuilt rows on the top move in ${sameTop}/${checked}` : ''));
if (worst > 1e-5) process.exit(1);
