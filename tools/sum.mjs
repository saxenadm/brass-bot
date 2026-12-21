// Print a one-line summary of harness result files: node tools/sum.mjs results/x.jsonl ...
import fs from 'fs';
import { summarize } from './harness.mjs';
for (const f of process.argv.slice(2)) {
  const g = fs.readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse).filter((x) => x.deal);
  const r = summarize(g), p = (x) => (100 * x).toFixed(1);
  console.log(`${f.split('/').pop()}: ${r.deals} deals, A score ${p(r.score)}% [${p(r.scoreCI[0])}, ${p(r.scoreCI[1])}], margin ${r.margin.toFixed(2)} VP [${r.marginCI[0].toFixed(2)}, ${r.marginCI[1].toFixed(2)}], A avg ${r.aVP.toFixed(1)} VP, ${r.place !== undefined ? `place ${r.place.toFixed(2)}, ` : ''}squashed lead ${r.squash.toFixed(1)} [${r.squashCI[0].toFixed(1)}, ${r.squashCI[1].toFixed(1)}], close games ${r.closeGames}${r.closeGames ? ` (A ${p(r.closeScore)}%)` : ''}, deals changed ${g.filter((x, i) => 0).length || ''}`.replace(/, deals changed $/, ''));
}
