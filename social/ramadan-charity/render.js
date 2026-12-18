/* Render Zidane social designs to PNG.
   usage: node render.js <out_dir> <file.html> [file2.html ...]
   Each HTML must contain exactly one .post or .reel element. */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

(async () => {
  const [outDir, ...files] = process.argv.slice(2);
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();

  for (const file of files) {
    const abs = path.resolve(file);
    const page = await browser.newPage({
      viewport: { width: 1080, height: 1920 },
      deviceScaleFactor: 1,
    });
    const errs = [];
    page.on('pageerror', e => errs.push('JS: ' + e.message));
    page.on('requestfailed', r => errs.push('REQ: ' + r.url().split('/').pop() + ' — ' + r.failure().errorText));

    await page.goto('file://' + abs, { waitUntil: 'networkidle' });
    // fonts must be force-loaded at every weight used, then awaited
    await page.evaluate(async () => {
      for (const w of [400, 600, 700, 800, 900]) {
        try { await document.fonts.load(`${w} 100px Inter`); } catch (e) {}
      }
      await document.fonts.ready;
      await Promise.all([...document.images]
        .filter(i => !i.complete)
        .map(i => new Promise(r => { i.onload = i.onerror = r; })));
    });
    await page.waitForTimeout(350);

    const el = await page.$('.post, .reel');
    if (!el) { console.log(`✗ ${path.basename(file)} — no .post/.reel element`); await page.close(); continue; }
    const box = await el.boundingBox();
    const out = path.join(outDir, path.basename(file).replace(/\.html$/, '.png'));
    await el.screenshot({ path: out });
    const kb = Math.round(fs.statSync(out).size / 1024);
    console.log(`✓ ${path.basename(out)}  ${Math.round(box.width)}x${Math.round(box.height)}  ${kb}KB${errs.length ? '  ⚠ ' + errs.join(' | ') : ''}`);
    await page.close();
  }
  await browser.close();
})();
