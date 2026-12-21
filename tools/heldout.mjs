// Held-out check: what the bot chooses at the owner's flagged positions (3 seeds, Normal budget).
//   node tools/heldout.mjs new | old   (old = snapshots/bot-2026-11-30.js)
import fs from 'node:fs';
import * as E from '../engine.js';
import * as R from '../review.js';
import * as X from '../describe.js';
const which = process.argv[2];
const B = await import(which === 'old' ? '../snapshots/bot-2026-11-30.js' : '../bot.js');
const exp = JSON.parse(fs.readFileSync(new URL('../fixtures/game2-canal-export.json', import.meta.url), 'utf8'));
const s = E.clone(exp.initial); const dec = [];
for (const r of R.recordWithDraws(exp)) { if (r.draw) { R.fillHand(s, r.p, r.draw); continue; } if (r.p === 0) dec.push(E.clone(s)); E.applyMove(s, r.move, { trust: true, dcmTiles: r.dcm || [] }); }
const fb1 = JSON.parse(fs.readFileSync(new URL('../fixtures/feedback-game1-canal-r3.json', import.meta.url), 'utf8'));
const pos = [['g1 canal3 £?', fb1], ['g2 canal2 £13', dec[1]], ['g2 canal2 £1', dec[2]], ['g2 canal3 £1', dec[3]], ['g2 canal3 £31', dec[4]]];
for (const [name, st] of pos) {
  const picks = {};
  for (const seed of [1, 2, 3]) { const r = B.searchAction(st, { budget: 400, seed }); const t = X.describeMove(st, r.move, ['Bot', 'You']).title + (r.close && r.close.close ? ' (close)' : ''); picks[t] = (picks[t] || 0) + 1; }
  console.log(which, name, JSON.stringify(picks));
}
