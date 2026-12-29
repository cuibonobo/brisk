// node tools/check.mjs [screenshot folder]   Renders the player and checks that notes change only what they claim to.
// Needs: npm i, Chrome, gpu/brisk_gpu.js, and a static server on :8123.
import { chromium } from 'playwright'; import fs from 'node:fs';
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async (noGpu, opt) => { const p = await b.newPage({ viewport: { width: 1320, height: 900 }, ...opt }); p.on('pageerror', e => console.log('page error:', e.message)); p.on('console', m => /error/i.test(m.type()) && console.log('console:', m.text().slice(0, 200)));
  await p.route('https://cdn.jsdelivr.net/npm/@rive-app/**', r => r.fulfill({ contentType: 'text/javascript', path: 'node_modules/@rive-app/canvas-advanced-single/canvas_advanced_single.mjs' }));
  await p.route('https://fonts.googleapis.com/**', r => r.abort()); if (noGpu) await p.route('**/brisk_gpu.js', r => r.abort());
  await p.goto('http://127.0.0.1:8123/'); await p.waitForFunction('window.brisk', null, { timeout: 90000 }); return p; };
const p = await open(); console.log(await p.textContent('#engine')); let bad = 0; const d = process.argv[2]; if (d) fs.mkdirSync(d, { recursive: true });
if (d) await p.screenshot({ path: d + '/page.png', fullPage: true });
for (const id of ['n1', 'n2', 'n3', 'n4', 'n5', 'n6']) {
  const r = await p.evaluate(id => {
    const { S, solve, D, draw } = brisk, c = Object.assign(document.createElement('canvas'), { width: 960, height: 540 }), x = c.getContext('2d', { willReadFrequently: true }), pic = document.getElementById('pic'), hits = []; let box = [1e4, 1e4, 0, 0];
    for (const n of ['n1', 'n2', 'n3', 'n4', 'n5', 'n6']) S.off[n] = n !== id; solve();
    const said = Object.keys(D()).map(Number), grab = v => { S.view = v; draw([]); x.drawImage(pic, 0, 0, 960, 540); return new Uint32Array(x.getImageData(0, 0, 960, 540).data.buffer); };
    const near = [...new Set([1, 8, 9, 12, 13, 17, 19, 20, 24, 25, 26, 27, 31, 40, 41, 48, ...[said[0] - 1, said.at(-1) + 1].filter(f => f > 0 && f < 49)])];
    for (const f of near) { S.f = f; const a = grab('orig').slice(), b = grab('fixed'); let h = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { h++; const X = i % 960, Y = i / 960 | 0; box = [Math.min(box[0], X), Math.min(box[1], Y), Math.max(box[2], X), Math.max(box[3], Y)]; } if (h) hits.push(f); }
    return { ok: JSON.stringify(hits.sort((a, b) => a - b)) === JSON.stringify(near.filter(f => said.includes(f)).sort((a, b) => a - b)), n: near.length, box: box.map(v => v * 2) };
  }, id); bad += !r.ok; console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${id}: pixels change only on the predicted frames (${r.n} sampled), inside x ${r.box[0]}-${r.box[2]}, y ${r.box[1]}-${r.box[3]}`);
}
if (d) {
  await p.evaluate(() => { const { S, solve, all } = brisk; S.off = {}; S.view = 'fixed'; S.notes = false; solve(); all(); });
  for (const f of [1, 10, 17, 19, 21, 27, 29, 32, 44]) { await p.evaluate(f => { brisk.S.f = f; brisk.draw([]); document.getElementById('pic').toBlob; }, f); fs.writeFileSync(`${d}/f${f}.jpg`, Buffer.from((await p.evaluate(() => document.getElementById('pic').toDataURL('image/jpeg', .92))).split(',')[1], 'base64')); }
  await p.evaluate(() => { brisk.S.notes = true; brisk.S.f = 19; brisk.all(); }); await p.locator('#stage').scrollIntoViewIfNeeded(); const r = await p.locator('#stage').boundingBox(), at = (x, y) => [r.x + x / 1920 * r.width, r.y + y / 1080 * r.height];
  await p.mouse.move(...at(642, 860)); await p.mouse.down(); await p.mouse.move(...at(480, 640), { steps: 3 }); await p.mouse.up(); await p.screenshot({ path: d + '/drag.png', fullPage: true });
  await p.click('#speed'); await p.waitForFunction("/second/.test(document.getElementById('fps').textContent)", null, { timeout: 200000 }); console.log('here, without a GPU:', await p.textContent('#fps'));
  await p.setViewportSize({ width: 380, height: 800 }); await p.emulateMedia({ colorScheme: 'dark' }); await p.screenshot({ path: d + '/phone.png', fullPage: true }); console.log('phone overflow:', await p.evaluate('document.documentElement.scrollWidth-innerWidth'));
  const q = await open(true); console.log(await q.textContent('#engine')); await q.screenshot({ path: d + '/fallback.png' });
}
await b.close(); process.exit(bad ? 1 : 0);
