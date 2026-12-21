// Bundle the ES modules into one classic script (namespaces D, E, B, X) and inline it into the page.
import fs from 'node:fs';

const files = [['D', 'data.js'], ['E', 'engine.js'], ['V', 'value.js'], ['G', 'board.js'], ['B', 'bot.js'], ['P', 'policy.js'], ['X', 'describe.js'], ['R', 'review.js']];
const aliasOf = { './data.js': 'D', './engine.js': 'E', './value.js': 'V', './board.js': 'G', './bot.js': 'B', './describe.js': 'X', './review.js': 'R' };

function wrap(ns, src) {
  const names = new Set();
  const lines = src.split('\n').map((line) => {
    const imp = line.match(/^import \* as (\w+) from '(.+)';$/);
    if (imp) return imp[1] === aliasOf[imp[2]] ? '' : `const ${imp[1]} = ${aliasOf[imp[2]]};`;
    if (/^import /.test(line)) throw new Error(`unsupported import in ${ns}: ${line}`);
    let m;
    if ((m = line.match(/^export (?:async )?function\*? ?(\w+)/))) names.add(m[1]);
    else if ((m = line.match(/^export class (\w+)/))) names.add(m[1]);
    else if (/^export (const|let) /.test(line)) {
      // collect declared names on this line: `A = ..., B = ...` (top-level only, literals)
      const decl = line.replace(/^export (const|let) /, '');
      const head = decl.split(/=>|[({\[]/)[0];
      for (const mm of (decl.startsWith('{') ? [] : head.matchAll(/(\w+)\s*=(?![=>])/g))) names.add(mm[1]);
      const more = [...decl.matchAll(/,\s*(\w+)\s*=(?![=>])/g)].map((x) => x[1]);
      if (/^\w+ = ['\d]/.test(decl)) more.forEach((n) => names.add(n));
    }
    return line.replace(/^export /, '');
  });
  return `const ${ns} = (() => {\n${lines.join('\n')}\nreturn { ${[...names].join(', ')} };\n})();\n`;
}

let bundle = '"use strict";\n';
for (const [ns, f] of files) bundle += wrap(ns, fs.readFileSync(f, 'utf8'));
// Position models for the page's Model preset, one per setup (7 Dec, owner: no longer waiting for the exam games).
// They are used only when CONFIG.valueTurns > 0, which the page sets for Model alone: every other preset is unchanged.
const PAGE_MODELS = [['models/position2.json', 'alt-2p'], ['models/full2p-position2.json', 'full-2p'], ['models/full3p-position2.json', 'full-3p'], ['models/full4p-position2.json', 'full-4p']];
// Without the weights (the public repository leaves models/ out; retrain them with tools/position-train.py) the page is
// built without the Model preset for that setup.
for (const [f, variant] of PAGE_MODELS.filter(([f]) => fs.existsSync(f) || (console.warn(`no ${f}: page built without it`), false))) bundle += `B.setValueModel(${JSON.stringify(JSON.parse(fs.readFileSync(f, 'utf8')))}, ${JSON.stringify(variant)});\n`;
// Move scorers for the Model preset (owner, 21 Dec: 3 players, where it beat Model without it: place 1.79 vs 2.0).
// Used only when CONFIG.scorerShortlist is on, which the page sets for Model alone.
const PAGE_SCORERS = [['models/policy/full3p-policy3.json', 'full-3p']];
for (const [f, variant] of PAGE_SCORERS.filter(([f]) => fs.existsSync(f) || (console.warn(`no ${f}: page built without it`), false))) bundle += `B.setMoveScorer(P.scorer(${JSON.stringify(JSON.parse(fs.readFileSync(f, 'utf8')))}), ${JSON.stringify(variant)});\n`;
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/core.js', bundle);
const page = fs.readFileSync('page.html', 'utf8').replace('/*CORE*/', () => bundle.replace(/<\/script/g, '<\\/script'));
fs.writeFileSync('dist/index.html', page);
console.log('bundle', bundle.length, 'bytes; page', page.length, 'bytes');
