// Turn order in an exported game: who went first each round, and double turns
// (a player acting last in one round and first in the next).
//   node tools/turn-order-report.mjs <export.json>
import fs from 'node:fs';
import * as E from '../engine.js';
const exp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const names = exp.names || ['Bot', 'You'];
const s = E.clone(exp.initial);
const rounds = [];
let cur = null;
for (const r of exp.record) {
  if (r.draw) continue;
  const key = `${s.era === 'canal' ? 'C' : 'R'}${s.round}`;
  if (!cur || cur.key !== key) { cur = { key, order: [...s.turnOrder], spent: null }; rounds.push(cur); }
  E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] });
  cur.spent = s.players.map((p) => p.spent);
}
const doubles = names.map(() => []);
for (let i = 1; i < rounds.length; i++) {
  const last = rounds[i - 1].order.at(-1);
  if (rounds[i].order[0] === last && rounds[i].key !== 'R1') doubles[last].push(`${rounds[i - 1].key}→${rounds[i].key}`);
  if (rounds[i].key === 'R1' && rounds[i].order[0] === last) doubles[last].push(`${rounds[i - 1].key}→R1`);
}
console.log('First player by round:', rounds.map((r) => `${r.key} ${names[r.order[0]]}`).join(', '));
names.forEach((n, p) => console.log(`${n}: ${doubles[p].length} double turns (${doubles[p].join(', ')})`));
