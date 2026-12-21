// Review a game exported from the page.  node tools/review-cli.mjs <export.json>
// Works with new exports (initial state + move record) and old ones (text log only).
import fs from 'node:fs';
import * as R from '../review.js';

const exp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const names = exp.names || ['Bot', 'You'];
let initial = exp.initial, record = exp.record;
if (!record) {
  const lg = R.fromLegacyExport(exp, names);
  if (!lg.verified) console.error('WARNING: rebuilt game does not match the exported final state');
  if (lg.ambiguous) console.error(`note: ${lg.ambiguous} sale(s) had more than one possible port/mill pairing; the first was used`);
  initial = lg.initial; record = lg.record;
}
const rv = R.replayRecord(initial, record, names);
console.log(R.reportText(rv, names));
