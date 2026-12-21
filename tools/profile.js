import * as E from '../engine.js'; import * as B from '../bot.js';
const s=E.newGame({seed:9}); const rng=E.makeRng(2); for(let i=0;i<60;i++){const d=B.determinize(s,0,rng); B.rollout(d,rng);}
