// Paired-game test harness: is bot A stronger than bot B?
//
// Every deal (a seed) is played once per seat rotation, so each bot plays the same cards from every
// seat and card luck cancels out. 2 players: A in seat 0 then seat 1. 3-4 players: A in each seat in
// turn, B in all other seats. Games run in parallel on worker threads; every game is appended to a
// JSON-lines file; the summary reports score, VP margin with a 95% interval, an Elo estimate and,
// optionally, a sequential probability ratio test (SPRT) that stops as soon as the answer is clear.
//
//   node tools/harness.mjs --a bot.js --b baseline/bot.js [options]
//
// Options
//   --a, --b <path>         bot modules (relative to the project root), each exporting policyMove,
//                           searchAction and determinize
//   --mode policy|search    policy: the fast heuristic player only (default); search: the full bot
//   --mode-a, --mode-b      set the mode per side (e.g. search vs policy, as a sanity check)
//   --unpaired 1            give each seating its own random numbers (for A/A false-alarm checks)
//   --budget <n>            simulations per decision in search mode (default 150); --budget-a/--budget-b
//   --objective lead|vp|place  search objective (default lead); --objective-a/--objective-b per side
//   --cfg-a, --cfg-b <json> override the bot's CONFIG for that side, e.g. --cfg-b '{"cashPenalty":0}'
//   --model-a, --model-b    position model file for that side (use with valueTurns in --cfg-a / --cfg-b)
//   --policy-a, --policy-b  learned move scorer for that side (tools/policy-train.py; use with gumbel in --cfg-a / --cfg-b)
//   --variant <id>          alt-2p (default), full-2p, full-3p, full-4p
//   --deals <n>             maximum number of deals (default 200)
//   --seed <n>              first deal seed (default 1)
//   --threads <n>           worker threads (default: all cores)
//   --sprt <elo0,elo1>      stop early when the SPRT decides between these Elo bounds (e.g. 0,10)
//   --alpha, --beta         SPRT error rates (default 0.05 each)
//   --out <file>            results file (default results/<timestamp>.jsonl)
//
// Notes
// - "Score" counts a win as 1, a tie on VP as 0.5. With 3-4 players, A's game counts as a win only
//   if A beats every B seat; margin = A's VP minus the best other player's VP. With 3-4 players the report also
//   gives A's average finishing place (1 = first, ties share places).
// - Each bot sees only its own hand: everyone else's hand and the deck are hidden ('U') for searches.
// - Use --sprt to DECIDE (accept/reject a change) and a fixed --deals run to ESTIMATE how big a difference is:
//   a run stopped early by the SPRT stops when one side looks good or bad, so its final estimate is biased.
// - Games with a search side also save their moves, so they can be replayed as training data:
//   E.newGame({ seed: deal, variant, startPlayer: 0 }), then applyMove for each move.
// - Speed (2 cores, this machine): policy vs policy ~100 games/s; search (budget 60) vs policy ~20 s/game;
//   search vs search at budget 150 is several minutes per game, so search tests are overnight jobs.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------------
// Worker: plays one game per task
// ---------------------------------------------------------------------------
if (!isMainThread) {
  const E = await import(pathToFileURL(path.join(ROOT, 'engine.js')));
  const cfg = workerData;
  // ?side= makes A and B separate module instances even for the same file, so each can have its own CONFIG.
  const bots = {
    A: await import(pathToFileURL(path.join(ROOT, cfg.a)).href + '?side=A'),
    B: await import(pathToFileURL(path.join(ROOT, cfg.b)).href + '?side=B'),
  };
  for (const [k, over] of [['A', cfg.cfgA], ['B', cfg.cfgB]]) {
    if (!over) continue;
    if (!bots[k].CONFIG) throw new Error(`bot ${k} has no CONFIG to override`);
    for (const key of Object.keys(over)) if (!(key in bots[k].CONFIG)) throw new Error(`bot ${k}: unknown CONFIG key "${key}"`);
    Object.assign(bots[k].CONFIG, over);
  }
  for (const [k, file] of [['A', cfg.modelA], ['B', cfg.modelB]]) if (file) bots[k].setValueModel(JSON.parse(fs.readFileSync(path.join(ROOT, file))));
  if (cfg.policyA || cfg.policyB) {
    const P = await import(pathToFileURL(path.join(ROOT, 'policy.js')));
    for (const [k, file] of [['A', cfg.policyA], ['B', cfg.policyB]]) {
      if (!file) continue;
      const pm = JSON.parse(fs.readFileSync(path.join(ROOT, file)));
      bots[k].setMoveScorer(P.scorer(pm, bots[k]), pm.variant);
    }
  }
  for (const [k, m] of Object.entries(bots)) {
    if (m.SUPPORTS && !m.SUPPORTS.includes(cfg.variant)) throw new Error(`bot ${k} (${cfg[k.toLowerCase()]}) does not support variant ${cfg.variant}`);
  }
  const hiddenView = (s, p) => {
    const v = E.clone(s);
    v.players.forEach((pl, q) => { if (q !== p) pl.hand = pl.hand.map(() => 'U'); });
    v.deck = v.deck.map(() => 'U');
    v.underTile = v.underTile.map(() => 'U');
    return v;
  };
  parentPort.on('message', ({ deal, seatA }) => {
    const t0 = Date.now();
    const s = E.newGame({ seed: deal, variant: cfg.variant, startPlayer: 0 });
    const n = s.players.length;
    const who = (p) => (p === seatA ? 'A' : 'B');
    const rng = E.makeRng(deal * 7919 + 13 + (cfg.unpaired ? seatA * 104729 : 0)); // same stream for every seating of a deal unless unpaired
    let decisions = 0;
    const keepMoves = cfg.modeA === 'search' || cfg.modeB === 'search', moves = [];
    while (!s.gameOver) {
      const p = E.currentPlayer(s);
      const side = who(p);
      const bot = bots[side];
      let m;
      if ((side === 'A' ? cfg.modeA : cfg.modeB) === 'search') {
        const budget = side === 'A' ? cfg.budgetA : cfg.budgetB;
        const objective = (side === 'A' ? cfg.objectiveA : cfg.objectiveB) || cfg.objective;
        m = bot.searchAction(hiddenView(s, p), { budget, objective, seed: deal * 1009 + decisions + (cfg.unpaired ? seatA * 7 : 0) }).move;
      } else {
        m = bot.policyMove(s, rng);
      }
      decisions++;
      if (keepMoves) moves.push(m);
      E.applyMove(s, m, { trust: true });
    }
    const vp = s.players.map((x) => x.vp);
    const best = Math.max(...vp.filter((_, q) => q !== seatA));
    const score = vp[seatA] > best ? 1 : vp[seatA] === best ? 0.5 : 0;
    // Finishing place (1 = first); a tie on VP shares the places.
    const place = 1 + vp.filter((v, q) => q !== seatA && v > vp[seatA]).length + 0.5 * vp.filter((v, q) => q !== seatA && v === vp[seatA]).length;
    parentPort.postMessage({ deal, seatA, n, vp, margin: vp[seatA] - best, score, place, ms: Date.now() - t0, ...(keepMoves ? { moves } : {}) });
  });
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const variance = (a) => { const m = mean(a); return a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1); };
const eloToScore = (elo) => 1 / (1 + 10 ** (-elo / 400));
const scoreToElo = (sc) => (sc <= 0 ? -Infinity : sc >= 1 ? Infinity : -400 * Math.log10(1 / sc - 1));

// Per-deal averages are the independent samples (the seatings of one deal share its cards).
export function summarize(games) {
  const byDeal = new Map();
  for (const g of games) { if (!byDeal.has(g.deal)) byDeal.set(g.deal, []); byDeal.get(g.deal).push(g); }
  const complete = [...byDeal.values()].filter((gs) => gs.length === gs[0].n);
  const dealScore = complete.map((gs) => mean(gs.map((g) => g.score)));
  const dealMargin = complete.map((gs) => mean(gs.map((g) => g.margin)));
  const dealPlace = complete.every((gs) => gs.every((g) => g.place !== undefined)) ? complete.map((gs) => mean(gs.map((g) => g.place))) : null;
  const N = complete.length;
  if (!N) return { deals: 0 };
  const sc = mean(dealScore), m = mean(dealMargin);
  const seScore = Math.sqrt(variance(dealScore) / N), seMargin = Math.sqrt(variance(dealMargin) / N);
  return {
    deals: N, games: N * complete[0][0].n,
    score: sc, scoreCI: [sc - 1.96 * seScore, sc + 1.96 * seScore],
    elo: scoreToElo(sc), eloCI: [scoreToElo(Math.max(1e-6, sc - 1.96 * seScore)), scoreToElo(Math.min(1 - 1e-6, sc + 1.96 * seScore))],
    margin: m, marginCI: [m - 1.96 * seMargin, m + 1.96 * seMargin],
    aVP: mean(games.map((g) => g.vp[g.seatA])),
    ...(dealPlace ? { place: mean(dealPlace), placeCI: [mean(dealPlace) - 1.96 * Math.sqrt(variance(dealPlace) / N), mean(dealPlace) + 1.96 * Math.sqrt(variance(dealPlace) / N)] } : {}),
    // 21 Dec, from AlphaBurgundy (tabletopzero.com): raw VP margin rewards blowouts. Squashed lead = 100 / (1 + e^(-margin /
    // SQUASH)) counts a close win almost as much as a big one (50 = level); close games = |margin| <= CLOSE VP.
    ...(() => {
      const dealSq = complete.map((gs) => mean(gs.map((g) => 100 / (1 + Math.exp(-g.margin / SQUASH)))));
      const close = games.filter((g) => Math.abs(g.margin) <= CLOSE), q = mean(dealSq), se = Math.sqrt(variance(dealSq) / N);
      return { squash: q, squashCI: [q - 1.96 * se, q + 1.96 * se], closeGames: close.length, closeScore: close.length ? mean(close.map((g) => g.score)) : null };
    })(),
    dealScore, dealMargin,
  };
}
export const SQUASH = 10, CLOSE = 10;

// GSPRT with a normal approximation on per-deal scores (as used for paired/pentanomial engine testing).
// In multi-player games the "Elo" is relative to the expected share of wins (1/n for equal bots).
export function sprt(dealScore, elo0, elo1, alpha = 0.05, beta = 0.05, n = 2) {
  const N = dealScore.length;
  if (N < 10) return { llr: 0, lower: Math.log(beta / (1 - alpha)), upper: Math.log((1 - beta) / alpha), result: 'continue' };
  const base = 1 / n; // expected score when equal
  const toScore = (elo) => (n === 2 ? eloToScore(elo) : base * 2 * eloToScore(elo));
  const s0 = toScore(elo0), s1 = toScore(elo1);
  const m = mean(dealScore), v = Math.max(1e-9, variance(dealScore));
  const llr = (N * (s1 - s0) * (2 * m - s0 - s1)) / (2 * v);
  const lower = Math.log(beta / (1 - alpha)), upper = Math.log((1 - beta) / alpha);
  return { llr, lower, upper, result: llr >= upper ? 'H1 accepted (A is stronger)' : llr <= lower ? 'H0 accepted (no gain)' : 'continue' };
}

// ---------------------------------------------------------------------------
// Main: schedule deals, collect results, report
// ---------------------------------------------------------------------------
if (isMainThread && process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = {};
  for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  const cfg = {
    a: args.a || 'bot.js', b: args.b || 'baseline/bot.js',
    modeA: args['mode-a'] || args.mode || 'policy', modeB: args['mode-b'] || args.mode || 'policy', unpaired: !!+(args.unpaired || 0),
    variant: args.variant || 'alt-2p', objective: args.objective || 'lead', objectiveA: args['objective-a'] || null, objectiveB: args['objective-b'] || null,
    cfgA: args['cfg-a'] ? JSON.parse(args['cfg-a']) : null, cfgB: args['cfg-b'] ? JSON.parse(args['cfg-b']) : null,
    modelA: args['model-a'] || null, modelB: args['model-b'] || null,
    policyA: args['policy-a'] || null, policyB: args['policy-b'] || null,
    budgetA: +(args['budget-a'] || args.budget || 150), budgetB: +(args['budget-b'] || args.budget || 150),
  };
  const deals = +(args.deals || 200), seed0 = +(args.seed || 1);
  const threads = +(args.threads || os.cpus().length);
  const [elo0, elo1] = args.sprt ? args.sprt.split(',').map(Number) : [null, null];
  const alpha = +(args.alpha || 0.05), beta = +(args.beta || 0.05);
  const out = args.out || path.join(ROOT, 'results', `${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // --resume 1: continue a stopped run in the same --out file (same settings required); games already there are kept.
  const done = [];
  if (+(args.resume || 0) && fs.existsSync(out)) {
    const lines = fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const head = lines[0];
    if (!head || JSON.stringify(head.config) !== JSON.stringify(cfg) || head.deals !== deals || head.seed0 !== seed0) {
      console.error('--resume: the file was written with other settings; refusing.'); process.exit(1);
    }
    done.push(...lines.slice(1).filter((g) => g.deal !== undefined));
    console.log(`resuming: ${done.length} games already in ${path.relative(process.cwd(), out)}`);
  } else {
    fs.appendFileSync(out, JSON.stringify({ config: cfg, deals, seed0, sprt: args.sprt || null, started: new Date().toISOString() }) + '\n');
  }

  const { VARIANTS } = await import(pathToFileURL(path.join(ROOT, 'data.js')));
  const n = VARIANTS[cfg.variant].players;
  const queue = [];
  const have = new Set(done.map((g) => `${g.deal}/${g.seatA}`));
  for (let d = 0; d < deals; d++) for (let seat = 0; seat < n; seat++) if (!have.has(`${seed0 + d}/${seat}`)) queue.push({ deal: seed0 + d, seatA: seat });
  const games = [...done];
  let stopped = null, inFlight = 0;
  const t0 = Date.now();
  const report = (final) => {
    const r = summarize(games);
    if (!r.deals) return;
    const f = (x) => (x >= 0 ? '+' : '') + x.toFixed(1);
    let line = `${r.deals} deals (${r.games} games): A score ${(100 * r.score).toFixed(1)}% [${(100 * r.scoreCI[0]).toFixed(1)}, ${(100 * r.scoreCI[1]).toFixed(1)}]` +
      `${n === 2 ? `, Elo ${f(r.elo)} [${f(r.eloCI[0])}, ${f(r.eloCI[1])}]` : ` (equal = ${(100 / n).toFixed(1)}%)`}` +
      `, margin ${f(r.margin)} VP [${f(r.marginCI[0])}, ${f(r.marginCI[1])}], A avg ${r.aVP.toFixed(0)} VP` +
      (n > 2 && r.place !== undefined ? `, A place ${r.place.toFixed(2)} [${r.placeCI[0].toFixed(2)}, ${r.placeCI[1].toFixed(2)}] (equal = ${((n + 1) / 2).toFixed(1)})` : '') +
      `, squashed lead ${r.squash.toFixed(1)} [${r.squashCI[0].toFixed(1)}, ${r.squashCI[1].toFixed(1)}] ${n === 2 ? "(equal = 50)" : "(vs the best other player)"}` +
      (r.closeGames ? `, close games (within ${CLOSE} VP) ${r.closeGames}: A score ${(100 * r.closeScore).toFixed(1)}%` : '');
    if (elo0 !== null) { const t = sprt(r.dealScore, elo0, elo1, alpha, beta, n); line += `, SPRT LLR ${t.llr.toFixed(2)} (${t.lower.toFixed(2)}, ${t.upper.toFixed(2)}) ${t.result}`; }
    console.log((final ? 'FINAL ' : '') + line + `  [${((Date.now() - t0) / 1000).toFixed(0)}s]`);
    return r;
  };
  await new Promise((resolve) => {
    const workers = [];
    const feed = (w) => {
      if (stopped || !queue.length) { if (!inFlight) resolve(); return; }
      inFlight++;
      w.postMessage(queue.shift());
    };
    let lastDealsReported = 0;
    for (let i = 0; i < Math.min(threads, queue.length); i++) {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: cfg });
      w.on('message', (g) => {
        inFlight--;
        games.push(g);
        fs.appendFileSync(out, JSON.stringify(g) + '\n');
        const r = summarize(games);
        if (r.deals && r.deals !== lastDealsReported && r.deals % Math.max(1, Math.round(10 / n * 2)) === 0) {
          lastDealsReported = r.deals; report(false);
          if (elo0 !== null && sprt(r.dealScore, elo0, elo1, alpha, beta, n).result !== 'continue') stopped = 'sprt';
        }
        feed(w);
      });
      w.on('error', (e) => { console.error('worker error:', e.message); process.exit(1); });
      workers.push(w);
      feed(w);
    }
    // resolve when the queue is drained and nothing is in flight
    const timer = setInterval(() => { if ((stopped || !queue.length) && !inFlight) { clearInterval(timer); workers.forEach((w) => w.terminate()); resolve(); } }, 200);
  });
  const r = report(true);
  if (stopped) console.log('Stopped early: the SPRT reached a decision.');
  console.log(`Results: ${path.relative(process.cwd(), out)}`);
  process.exit(0);
}
