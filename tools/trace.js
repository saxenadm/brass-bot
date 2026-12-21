import * as E from '../engine.js'; import * as B from '../bot.js';
const s=E.newGame({seed:+process.argv[2]||3}); const rng=E.makeRng(1);
while(!s.gameOver){ const p=E.currentPlayer(s); const m=B.policyMove(s,rng);
 const pl=s.players[p]; let d=m.type;
 if(m.type==='build') d+=` ${m.ind}${E.lowestLevel(pl,m.ind)} @${m.loc}${s.board[m.loc][m.slot]?'(over)':''}${m.double?' DBL':''}`;
 if(m.type==='sell') d+=' '+m.sales.map(x=>x.dcm?'dcm':'port').join(',');
 if(m.type==='network') d+=' '+m.links.map(i=>E.NUM_PLAYERS&&i).join(',');
 if(m.type==='loan') d+=' '+m.amount; if(m.type==='develop') d+=' '+m.inds.join(',');
 if(p===0) console.log(s.era[0]+s.round, `£${pl.money} inc${E.incomeLevel(pl.incomeSpace)} vp${pl.vp}`, d);
 E.applyMove(s,m,{trust:true}); }
console.log(s.players.map(p=>[p.vp,p.money,E.incomeLevel(p.incomeSpace)]));
