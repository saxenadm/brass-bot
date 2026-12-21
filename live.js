// Simulate full live games the way the page drives the engine: hidden real deck, 'U' placeholders,
// bot draws entered by "user", opponent moves chosen with substituted cards, DCM tiles entered.
import * as E from './engine.js'; import * as B from './bot.js'; import * as D from './data.js';
const BOT=0, YOU=1;
let ok=0;
for (let g=0; g<40; g++) {
  const rng=E.makeRng(77+g);
  const truth=E.newGame({seed:300+g, startPlayer: g%2, variant: process.argv[2] || 'alt-2p'});         // the physical table
  const live=E.clone(truth); live.live=true;
  for (let q=1;q<live.players.length;q++) live.players[q].hand=live.players[q].hand.map(()=> 'U'); live.deck=live.deck.map(()=>'U'); live.underTile=live.underTile.map(()=>'U');
  let steps=0;
  try {
  while(!truth.gameOver){
    const p=E.currentPlayer(truth);
    // choose move on the truth (each side sees own hand); bot uses the live view
    let m;
    if (p===BOT) m=B.policyMove(B.determinize(live,BOT,rng),rng); else m=B.policyMove(truth,rng);
    if (p===BOT && !E.isLegal(live,m)) throw new Error('bot move illegal in live view');
    // DCM tiles actually drawn at the table
    const t2=E.clone(truth); const r=E.applyMove(truth,m,{trust:true});
    E.applyMove(live,m,{trust:false, dcmTiles:r.dcm||[]});
    // bot drew cards: copy from truth into U slots
    const lh=live.players[BOT].hand, th=[...truth.players[BOT].hand];
    for (const c of lh) if (c!=='U') th.splice(th.indexOf(c),1);
    for (let i=0;i<lh.length;i++) if(lh[i]==='U') lh[i]=th.shift();
    if (th.length) throw new Error('bot hand mismatch');
    // compare public state
    for (const k of ['era','round','turnIdx','actionsLeft','coalMarket','ironMarket'])
      if (JSON.stringify(live[k])!==JSON.stringify(truth[k])) throw new Error('diverged '+k);
    if (JSON.stringify(live.board)!==JSON.stringify(truth.board)||JSON.stringify(live.links)!==JSON.stringify(truth.links)) throw new Error('board diverged');
    for (let q=0;q<truth.players.length;q++){ const a=live.players[q], b=truth.players[q]; if(a.money!==b.money||a.vp!==b.vp||a.incomeSpace!==b.incomeSpace||a.hand.length!==b.hand.length) throw new Error('player diverged '+q); }
    if (live.dcm.pos!==truth.dcm.pos) throw new Error('dcm diverged');
    steps++;
  }
  ok++;
  } catch(e){ console.log('game',g,'step',steps,e.message); }
}
console.log(ok,'of 40 live games tracked the table exactly');
