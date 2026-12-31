// node test/browser.mjs [chromium|firefox ...] [--shots folder]   Needs ffmpeg and `npx playwright install chromium firefox`.
import * as pw from 'playwright'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawnSync } from 'node:child_process'; import { unzipSync, strFromU8 } from 'fflate'; import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)), argv = process.argv.slice(2), si = argv.indexOf('--shots'), shots = si < 0 ? null : argv.splice(si, 2)[1], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brisk-review-'));
if (shots) fs.mkdirSync(shots, { recursive: true });
const made = spawnSync(process.execPath, [root + 'test/make-videos.mjs', tmp], { stdio: 'inherit' }); if (made.status) process.exit(1);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((q, s) => { const f = path.join(root, q.url === '/' ? 'index.html' : path.normalize(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404).end(); return; } s.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'text/plain' }); fs.createReadStream(f).pipe(s); });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const home = `http://127.0.0.1:${server.address().port}/`; let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
async function run(name) {
  const b = await pw[name].launch(), p = await b.newPage({ viewport: { width: 1320, height: 900 } }), outside = [], errors = [];
  p.on('request', r => { if (/^http/.test(r.url()) && !r.url().startsWith(home)) outside.push(r.url()); }); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await p.goto(home); if (shots) await p.screenshot({ path: `${shots}/${name}-start.png` });
  const open = async f => { await p.setInputFiles('#videofile', path.join(tmp, f)); await p.waitForFunction(f => window.brisk?.S.video?.name === f || document.getElementById('problem').textContent, f, { timeout: 20000 }); return p.evaluate(() => document.getElementById('problem').textContent); };
  for (const [file, first, n] of [['24fps.mp4', 1, 60], ['ntsc.mp4', 1, 60], ['60fps.mov', 1, 60], ['vp9.webm', 1, 60], ['uneven.mp4', 1, 60], ['trimmed.mp4', 13, 48], ['fragmented.mp4', 1, 60]]) {
    const problem = await open(file); if (problem) { check(false, `${name} ${file}: ${problem}`); continue; }
    const got = await p.evaluate(async () => {
      const { grabber } = await import('./src/video.js'), { S } = window.brisk, g = await grabber(S), out = [], order = S.times.map((_, i) => i * 37 % S.times.length + 1);
      const read = c => { const d = c.getContext('2d').getImageData(0, 90, c.width, 1).data; let v = 0; for (let i = 0; i < 8; i++) if (d[(i * 40 + 20) * 4] > 128) v |= 1 << i; return v; };
      for (const f of new Set(order)) out.push([f, read(await g.frame(f, 9999))]); g.close(); return out;
    });
    const wrong = got.filter(([f, v]) => v !== f + first - 1);
    check(got.length === n && !wrong.length, `${name} ${file}: ${got.length} of ${n} frames, ${wrong.length} wrong ${JSON.stringify(wrong.slice(0, 4))}`);
  }
  // The visible player: step, then play and pause, and compare the picture with the counter.
  await open('24fps.mp4');
  const visible = () => p.evaluate(async () => { await new Promise(r => setTimeout(r, 400)); const v = document.getElementById('vid'), c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'); x.drawImage(v, 0, 0); const d = x.getImageData(0, 90, 320, 1).data; let n = 0; for (let i = 0; i < 8; i++) if (d[(i * 40 + 20) * 4] > 128) n |= 1 << i; return [window.brisk.S.f, n]; });
  await p.keyboard.press('Shift+ArrowRight'); await p.keyboard.press('ArrowRight'); let [f, seen] = await visible(); check(f === 12 && seen === 12, `${name} stepping: counter ${f}, picture ${seen}`);
  await p.click('#play'); await p.waitForTimeout(900); await p.click('#play'); [f, seen] = await visible(); check(f !== 12 && f === seen, `${name} play then pause: counter ${f}, picture ${seen}`);
  for (const file of ['sound.mp4', '24fps.mp4']) {
    await open(file); await p.evaluate(() => window.brisk.go(50)); await p.waitForTimeout(200); await p.click('#play');
    const looped = await p.waitForFunction(() => window.brisk.S.f < 30, null, { timeout: 4000 }).then(() => true, () => false), a = await p.evaluate(() => window.brisk.S.f); await p.waitForTimeout(400); const b = await p.evaluate(() => window.brisk.S.f);
    await p.click('#play'); [f, seen] = await visible(); check(looped && b > a && f === seen, `${name} ${file} looping: counter restarts (${a}, then ${b}) and matches when paused (${f}, picture ${seen})`);
  }
  // Files whose last frames the player can't reach: the picture must still match, and the export must finish even if a nearby frame is lost.
  const pictured = () => p.evaluate(() => { const s = document.getElementById('still'), from = s.hidden ? document.getElementById('vid') : s, c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'); x.drawImage(from, 0, 0, 320, 180); const d = x.getImageData(0, 90, 320, 1).data; let n = 0; for (let i = 0; i < 8; i++) if (d[(i * 40 + 20) * 4] > 128) n |= 1 << i; return n; });
  await open('fragmented.mp4'); const tail = []; for (const f of [58, 59, 60, 30]) { await p.evaluate(f => window.brisk.go(f), f); await p.waitForTimeout(900); tail.push(await pictured()); } check(tail.join() === '58,59,60,30', `${name} the last frames show correctly on screen: ${tail}`);
  const lost = await p.evaluate(async () => { const { buildZip } = await import('./src/export.js'), { S } = window.brisk, { newNote } = await import('./src/notes.js'), missing = new Set(), n = { ...newNote(59, 'x', S.tracks[0].id), text: 'x' }; const blob = await buildZip({ tracks: S.tracks, notes: [n], video: { ...S.video, frames: 61 }, source: { ...S, times: [...S.times, 9] }, missing }).catch(e => e.message); return [blob.size > 0, [...missing]]; });
  check(lost[0] === true && lost[1].join() === '61', `${name} export survives near an unreachable end ${JSON.stringify(lost)}`);
  await open('24fps.mp4');
  // Draw, type, set a range, export.
  await p.evaluate(() => window.brisk.go(20)); await p.waitForTimeout(200); const r = await p.locator('#ink').boundingBox(), at = (x, y) => [r.x + r.width * x, r.y + r.height * y];
  await p.mouse.move(...at(.25, .5)); await p.mouse.down(); await p.mouse.move(...at(.5, .6), { steps: 8 }); await p.mouse.move(...at(.75, .5), { steps: 8 }); await p.mouse.up();
  await p.fill('#text', 'Kick the far leg out <b>more</b>'); await p.fill('#from', '19'); await p.fill('#to', '25'); await p.press('#to', 'Tab');
  const inked = f => p.evaluate(f => { window.brisk.go(f); const c = document.getElementById('ink'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v); }, f), on = []; for (const f of [18, 19, 20, 25, 26]) on.push(await inked(f));
  check(on.join() === 'false,true,true,true,false', `${name} the drawing shows for the whole range and no further: ${on}`);
  await p.evaluate(() => window.brisk.go(40)); await p.click('#new'); await p.keyboard.type('Words only here');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#export')]), zip = path.join(tmp, name + '.zip'); await dl.saveAs(zip); const z = unzipSync(fs.readFileSync(zip)), names = Object.keys(z).sort();
  check(names.join() === 'frames/01_f0020_clean.jpg,frames/01_f0020_context.jpg,frames/01_f0020_marked.jpg,frames/02_f0040_clean.jpg,frames/02_f0040_context.jpg,notes.json,notes.md', `${name} zip holds the right files`);
  const md = strFromU8(z['notes.md']), data = JSON.parse(strFromU8(z['notes.json'])), n = data.notes[0], P = n.strokes[0].points;
  check(/frames 19 to 25/.test(md) && [...md.matchAll(/\]\((frames[^)]+)\)/g)].every(m => z[m[1]]), `${name} notes.md has the range and its links work`);
  check(n.frame === 20 && n.range.join() === '19,25' && Math.abs(P[0][0] - 80) < 2 && Math.abs(P.at(-1)[0] - 240) < 3 && Math.abs(P[0][1] - 90) < 2, `${name} stroke is stored in video pixels ${JSON.stringify([n.range, P[0], P.at(-1), P.length])}`);
  if (shots) { for (const k of names.filter(k => /01_/.test(k))) fs.writeFileSync(`${shots}/${name}-${path.basename(k)}`, z[k]); fs.writeFileSync(`${shots}/${name}-notes.md`, md); await p.evaluate(() => window.brisk.go(20)); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/${name}-page.png` }); }
  await p.reload(); await open('24fps.mp4'); check(await p.locator('#list li').count() === 2, `${name} notes come back after a reload`);
  await p.click('#list li:first-child .row'); await p.click('#del'); check(await p.locator('#list li').count() === 1, `${name} deleting removes one note`);
  await p.setInputFiles('#notesfile', zip); await p.waitForFunction(() => document.querySelectorAll('#list li').length === 2, null, { timeout: 5000 }).catch(() => {}); check(await p.locator('#list li').count() === 2, `${name} an exported zip can be added back`);
  // Ranges: extend with the keyboard, cancel, scrub backward, then drag an end.
  const range = () => p.evaluate(() => { const { S } = window.brisk, n = S.notes.find(n => n.id === S.sel); return JSON.stringify([S.f, n?.frame, n?.range]); }), L = await p.locator('#marks').boundingBox(), px = f => L.x + (f - .5) / 60 * L.width;
  await p.evaluate(() => window.brisk.go(30)); await p.click('#new'); await p.keyboard.type('Hold this longer'); await p.click('#extend'); await p.keyboard.press('Shift+ArrowRight'); await p.keyboard.press('ArrowLeft');
  if (shots) await p.screenshot({ path: `${shots}/${name}-extend.png` });
  await p.keyboard.press('Enter'); check(await range() === '[30,30,[30,39]]', `${name} extending with the keyboard ${await range()}`);
  await p.click('#extend'); await p.click('#extend'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Escape'); check(await range() === '[30,30,null]', `${name} clearing, then cancelling ${await range()}`);
  await p.click('#extend'); await p.mouse.move(px(30), L.y + 35); await p.mouse.down(); await p.mouse.move(px(10), L.y + 35, { steps: 6 }); await p.mouse.up(); await p.click('#end'); check(await range() === '[30,30,[10,30]]', `${name} extending backward by scrubbing past other notes ${await range()}`);
  const g = await p.locator('.grip').last().boundingBox(); await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await p.mouse.down(); await p.mouse.move(L.x + 50 / 60 * L.width, g.y, { steps: 6 }); const peek = await visible(); const seenAt = await p.evaluate(() => window.brisk.S.peek); await p.mouse.up();
  check(await range() === '[30,30,[10,50]]' && seenAt === 50 && peek[1] === 50 && (await visible())[1] === 30, `${name} dragging an end shows its frame, then returns ${await range()} ${seenAt} ${peek[1]}`);
  // A range and its dot share a line, and a note inside the range gets another line.
  await p.evaluate(() => window.brisk.go(35)); await p.click('#new'); await p.keyboard.type('Inside'); const mid = async s => { const r = await p.locator(s).boundingBox(); return Math.round(r.y + r.height / 2); };
  const bar = '.span[title*="Hold this"]', ys = [await mid(bar), await mid('.flag[title*="Hold this"]'), await mid('.flag[title*="Inside"]')]; check(Math.abs(ys[0] - ys[1]) < 2 && ys[2] - ys[0] > 15, `${name} a dot sits on its own bar, apart from others: ${ys}`);
  if (shots) await p.screenshot({ path: `${shots}/${name}-lines.png` });
  await p.click(bar, { position: { x: 40, y: 12 } }); const ends = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), b = r('.span.sel'), g = [...document.querySelectorAll('.grip')].map(e => { const q = e.getBoundingClientRect(); return q.x + q.width / 2; }), m = r('#marks'), l = r('#line'); return [g[0] - b.left, g[1] - b.right, m.left - l.left, m.right - l.right].map(Math.round); });
  check(ends.every(v => v === 0), `${name} handles are the ends of the bar, and frames fill the timeline: ${ends}`); if (shots) await p.screenshot({ path: `${shots}/${name}-handles.png` });
  const B = await p.locator(bar).boundingBox(); await p.mouse.click(B.x + B.width * .85, B.y + B.height / 2); check(await range() === '[30,30,[10,50]]', `${name} clicking a bar opens its note ${await range()}`);
  await p.mouse.move(B.x + B.width * .85, B.y + B.height / 2); await p.mouse.down(); await p.mouse.move(px(55), L.y + 10, { steps: 4 }); await p.mouse.up(); check((await range()).startsWith('[55,'), `${name} dragging from a bar still scrubs ${await range()}`);
  // Tracks: an animator sketches over a producer's note without changing it.
  const sketch = async y => { await p.mouse.move(...at(.3, y)); await p.mouse.down(); await p.mouse.move(...at(.6, y + .1), { steps: 5 }); await p.mouse.up(); }, tell = () => p.evaluate(() => { const { S } = window.brisk; return S.notes.filter(n => n.frame === 20).map(n => S.tracks.find(t => t.id === n.track).name + n.strokes.length).join(); });
  await p.click('#addtrack'); await p.keyboard.type('Animator'); await p.keyboard.press('Enter'); await p.click('.flag[title^="Note on frame 20"]'); await sketch(.3); check(await tell() === 'Notes1,Animator1', `${name} sketching over another track starts a new note: ${await tell()}`);
  await sketch(.6); check(await tell() === 'Notes1,Animator2', `${name} the next stroke joins it: ${await tell()}`);
  await p.click('#new'); await p.keyboard.type('A long note. '.repeat(60)); check(await p.locator('.flag', { hasText: '2' }).count() === 1 && (await p.locator('#text').boundingBox()).height <= 242, `${name} shared frames show a count, and long text stays contained`);
  check(await p.evaluate(() => { const li = document.querySelector('#list .sel'); return li.scrollHeight <= li.clientHeight + 1; }), `${name} a long note doesn’t cut off its controls`);
  await p.keyboard.press('Tab'); if (shots) await p.screenshot({ path: `${shots}/${name}-tracks.png` });
  const [d2] = await Promise.all([p.waitForEvent('download'), p.click('#export')]); await d2.saveAs(zip); const z2 = unzipSync(fs.readFileSync(zip)); check(z2['frames/f0020_together.jpg'] && /Track: Animator/.test(strFromU8(z2['notes.md'])), `${name} export has tracks and the combined picture`); if (shots) fs.writeFileSync(`${shots}/${name}-together.jpg`, z2['frames/f0020_together.jpg']);
  await p.reload(); await open('24fps.mp4'); check(/Drawing on Animator/.test(await p.textContent('#pen')) && await p.locator('.label').count() === 2, `${name} tracks and the selected one survive a reload`);
  await open('trimmed.mp4'); await p.evaluate(() => { document.getElementById('notesfile').value = ''; }); await p.setInputFiles('#notesfile', zip); await p.waitForTimeout(300); check(/doesn’t match/.test(await p.textContent('#said')), `${name} notes for another video are refused: ${await p.textContent('#said')}`);
  check(!outside.length && !errors.length, `${name} no outside requests or page errors ${[...outside, ...errors].slice(0, 3)}`);
  const problem = await p.setInputFiles('#videofile', path.join(tmp, 'prores.mov')).then(() => p.waitForFunction(() => document.getElementById('problem').textContent, null, { timeout: 15000 })).then(() => p.textContent('#fix')).catch(() => ''); check(/ffmpeg -i/.test(problem), `${name} ProRes gets conversion advice`);
  if (shots) { await p.screenshot({ path: `${shots}/${name}-prores.png` }); await p.setViewportSize({ width: 390, height: 800 }); await open('24fps.mp4'); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/${name}-phone.png`, fullPage: true }); check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} fits a phone`); }
  await b.close();
}
try { await Promise.all((argv.length ? argv : ['chromium', 'firefox']).map(n => run(n).catch(e => check(false, `${n} stopped: ${e.message.slice(0, 400)}`)))); } finally { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
