// Drive the page in headless Chrome through several rounds of a live game.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto('file://' + __dirname + '/../dist/index.html');
  await page.screenshot({ path: __dirname + '/../shots/1-setup.png', fullPage: true });
  // setup
  await page.click('[data-act=order][data-p="0"]');
  const pick = async (n) => {
    for (let k = 0; k < n; k++) {
      const btns = await page.$$('[data-act=pick]:not([disabled])');
      await btns[(k * 5) % btns.length].click();
    }
  };
  await pick(8);
  await page.click('[data-act=start]');
  const steps = +(process.argv[2] || 14);
  let botMoves = 0, youMoves = 0;
  for (let i = 0; i < steps; i++) {
    await page.waitForTimeout(50);
    if (await page.$('[data-act=setdraw]')) {
      const n = await page.$$eval('[data-act=pick]', () => 0);
      const need = await page.evaluate(() => { const t = document.querySelector('.ticket h3').textContent; return 0; });
      // pick until Save enabled
      for (let k = 0; k < 8 && await page.$('[data-act=setdraw][disabled]'); k++) {
        const btns = await page.$$('[data-act=pick]:not([disabled])');
        await btns[(i * 3 + k * 7) % btns.length].click();
      }
      await page.click('[data-act=setdraw]');
      continue;
    }
    if (await page.$('[data-act=think]')) {
      await page.click('[data-act=budget][data-b=Fast]');
      await page.click('[data-act=think]');
      await page.waitForSelector('[data-act=botplay]', { timeout: 120000 });
      if (botMoves === 0) await page.screenshot({ path: __dirname + '/../shots/2-botmove.png', fullPage: true });
      // enter DCM tiles if needed
      for (let k = 0; k < 4 && await page.$('[data-act=botplay][disabled]'); k++) await page.click('[data-act=dcm]');
      const title = await page.textContent('.ticket.bot h2');
      console.log('BOT:', title);
      await page.click('[data-act=botplay]');
      botMoves++;
      continue;
    }
    if (await page.$('[data-act=ycard]')) {
      // try cards until there is a non-pass build/sell/network option
      const cards = await page.$$('[data-act=ycard]:not([disabled])');
      let done = false;
      for (let c = 0; c < cards.length && !done; c++) {
        const cs = await page.$$('[data-act=ycard]:not([disabled])');
        await cs[(c + i) % cs.length].click();
        for (const t of ['sell', 'build', 'network', 'develop']) {
          await page.click(`[data-act=ytype][data-t=${t}]`);
          const opt = await page.$('[data-act=ysel]');
          if (opt) {
            await opt.click();
            for (let k = 0; k < 4 && await page.$('[data-act=yplay][disabled]'); k++) await page.click('[data-act=dcm]');
            if (youMoves === 0) await page.screenshot({ path: __dirname + '/../shots/3-yourmove.png', fullPage: true });
            const title = await page.textContent('.opt.on b');
            await page.click('[data-act=yplay]');
            console.log('YOU:', title);
            youMoves++; done = true; break;
          }
        }
      }
      if (!done) { await page.click('[data-act=ytype][data-t=pass]'); await page.click('[data-act=ysel]'); await page.click('[data-act=yplay]'); console.log('YOU: pass'); }
      continue;
    }
    console.log('unknown state'); break;
  }
  await page.screenshot({ path: __dirname + '/../shots/4-later.png', fullPage: true });
  // undo + board check open
  await page.click('summary:has-text("Board check")');
  await page.screenshot({ path: __dirname + '/../shots/5-board.png', fullPage: true });
  const hdr = await page.textContent('#hdr');
  const rec = await page.evaluate(() => JSON.parse(localStorage.getItem('brass-bot-v1')).record || []);
  const closeNotes = await page.$$eval('.note b', (bs) => bs.filter((b) => b.textContent === 'Close call.').length);
  console.log({ hdr, botMoves, youMoves, drawEntries: rec.filter((r) => r.draw).length, moveEntries: rec.filter((r) => r.move).length, closeNotesNow: closeNotes, errors });
  await browser.close();
})();
