import test from 'node:test'; import assert from 'node:assert/strict';
import * as N from '../src/notes.js'; import { smooth } from '../src/smooth.js';
const times = Array.from({ length: 48 }, (_, i) => i / 24), video = { name: 'a.mp4', frames: 48, fps: 24, width: 1920, height: 1080 };
const T = { id: 't1', name: 'Notes', color: '#e0301e' }, note = o => ({ ...N.newNote(20, 'Jo', 't1'), text: 'Kick', ...o }), doc = (...notes) => ({ tracks: [T], notes });
test('frame lookup is exact at, between and past frame starts', () => { times.forEach((t, i) => { assert.equal(N.frameAt(times, t), i + 1); assert.equal(N.frameAt(times, N.seekPoint(times, i + 1)), i + 1); }); assert.equal(N.frameAt(times, 99), 48); assert.equal(N.frameAt([0], 0), 1); });
test('context frames stay inside the video', () => { assert.deepEqual(N.contextFrames(note({ frame: 1 }), 48), [1, 2, 3, 5, 9]); assert.deepEqual(N.contextFrames(note({ range: [47, 48] }), 48), [45, 47, 48]); assert.ok(N.contextFrames(note({ range: [1, 48] }), 48).length <= 9); });
test('notes survive a round trip', () => { const n = note({ range: [19, 25], strokes: [{ width: 9, points: [[1, 2], [3, 4]] }] }); assert.deepEqual(N.readNotes(JSON.parse(JSON.stringify(N.toFile(doc(n), video))), video), doc(n)); });
test('wrong or damaged files are refused', () => {
  assert.throws(() => N.readNotes({}, video), /doesn’t contain/); assert.throws(() => N.readNotes(N.toFile(doc(note()), { ...video, frames: 9 }), video), /doesn’t match/);
  for (const bad of [{ frame: 0 }, { frame: 99 }, { range: [5, 2] }, { track: 'gone' }, { strokes: [{ color: 'red', width: 1, points: [[0, 0]] }] }, { strokes: [{ color: '#ffffff', width: 1, points: [[0, 'x']] }] }]) assert.throws(() => N.readNotes({ format: N.FILE, video, tracks: [T], notes: [note(bad)] }, video), /damaged/);
});
test('merging keeps the later edit', () => { const a = note({ id: 'x', edited: 1 }), b = { ...a, text: 'New', edited: 2 }; assert.equal(N.merge(doc(a), doc(b)).notes[0].text, 'New'); assert.equal(N.merge(doc(b), doc(a)).notes[0].text, 'New'); assert.equal(N.merge(doc(a), doc(note({ id: 'y' }))).notes.length, 2); });
test('merging matches tracks by name, and keeps different ones apart', () => {
  const same = N.merge(doc(note({ id: 'a' })), { tracks: [{ ...T, id: 'z', name: ' notes' }], notes: [note({ id: 'b', track: 'z' })] }); assert.equal(same.tracks.length, 1); assert.ok(same.notes.every(n => n.track === 't1'));
  const apart = N.merge(doc(note({ id: 'a' })), { tracks: [{ ...T, name: 'Animator' }], notes: [note({ id: 'b' })] }); assert.equal(apart.tracks.length, 2); assert.notEqual(apart.tracks[0].id, apart.tracks[1].id); assert.notEqual(apart.tracks[0].color, apart.tracks[1].color); assert.equal(apart.notes[1].track, apart.tracks[1].id);
});
test('files from before tracks still open, with their colors', () => {
  const { track, ...old } = note({ strokes: [{ color: '#2f6bff', width: 9, points: [[1, 2]] }] }), got = N.readNotes({ format: N.OLD_FILE, video, notes: [old] }, video);
  assert.equal(got.tracks[0].name, 'Notes'); assert.equal(got.notes[0].track, got.tracks[0].id); assert.equal(got.notes[0].strokes[0].color, '#2f6bff');
});
test('markdown links notes that share a frame', () => {
  const s = [{ width: 9, points: [[1, 1], [900, 900]] }], A = { id: 't2', name: 'Animator', color: '#2f6bff' }, md = N.toMarkdown({ tracks: [T, A], notes: [note({ strokes: s }), note({ track: 't2', strokes: s })] }, video, times);
  assert.match(md, /Tracks: Notes \(red\), Animator \(blue\)/); assert.match(md, /Overlaps with: note 2 \(Animator, frame 20\)/); assert.match(md, /blue line/); assert.match(md, /f0020_together/);
});
test('strokes are described by shape and direction', () => {
  const s = points => N.describeStroke({ width: 9, points }, video, T.color), ring = Array.from({ length: 30 }, (_, i) => [960 + 100 * Math.cos(i / 29 * 6.28), 540 + 100 * Math.sin(i / 29 * 6.28)]);
  assert.equal(s([[192, 108], [960, 540]]), 'red line drawn from (10%, 10%) to (50%, 50%)'); assert.match(s(ring), /closed shape/); assert.match(s([[5, 5]]), /dot/);
});
test('a sketch made inside another note’s range is tied to it', () => {
  const s = [{ width: 9, points: [[1, 1], [900, 900]] }], a = note({ range: [19, 25], strokes: s }), b = note({ frame: 22, strokes: s }), c = note({ frame: 40, strokes: s });
  assert.deepEqual(N.sharedFrames([a, b, c]), [22]); assert.ok(N.covers(a, 25) && !N.covers(a, 26) && N.covers(note({ range: [30, 32] }), 20));
  const md = N.toMarkdown(doc(a, b, c), video, times); assert.match(md, /Overlaps with: note 1/); assert.match(md, /Overlaps with: note 2/); assert.doesNotMatch(md, /note 3/);
});
test('timeline notes stack only where they touch, and hold still during a drag', () => {
  const i = (id, a, b) => ({ id, a, b }), at = N.stack([i('dot', 2, 3), i('bar', 0, 5), i('far', 8, 9), i('other', 4, 10)]);
  assert.deepEqual([at.get('bar'), at.get('dot'), at.get('other'), at.get('far')], [0, 1, 1, 0]);
  const held = N.stack([i('dot', 2, 3), i('bar', 6, 7)], new Map([['bar', 0], ['dot', 1]]), 'bar'); assert.deepEqual([held.get('dot'), held.get('bar')], [1, 0]);
});
test('the ruler counts frames on short clips and time on long ones', () => {
  const at = n => Array.from({ length: n }, (_, i) => i / 24), labels = r => r.marks.filter(m => m.label).map(m => m.label);
  const short = N.ruler(at(31), 700); assert.equal(short.unit, 'Frames'); assert.deepEqual(labels(short), ['1', '5', '10', '15', '20', '25', '30']); assert.equal(short.marks.length, 31);
  const mid = N.ruler(at(24 * 60), 700); assert.equal(mid.unit, 'Time'); assert.deepEqual(labels(mid).slice(0, 3), ['0:00', '0:05', '0:10']); assert.equal(mid.marks.find(m => m.label === '0:05').f, 121);
  assert.ok(labels(N.ruler(at(24 * 5400), 700)).includes('1:00:00')); for (const n of [1, 2, 200, 530, 24 * 5400]) for (const w of [200, 1100]) { const r = N.ruler(at(n), w); assert.ok(r.marks.length <= w / 5 && r.marks.every(m => m.f >= 1 && m.f <= n)); }
});
test('markdown quotes every line the reviewer wrote', () => { const md = N.toMarkdown(doc(note({ text: 'One\n# Two' })), video, times); assert.match(md, /> One\n> # Two/); assert.match(md, /Frame 20 \(00:00\.791\)/); assert.doesNotMatch(md, /marked\]/); assert.match(md, /`notes\.json`.*\(1920×1080\)/); assert.match(md, /Applies to: frame 20 \(00:00\.791\)/); assert.match(N.toMarkdown(doc(note({ range: [19, 25] })), video, times), /Applies to: frames 19 to 25/); });

// ---- smoothing. `drawn` follows the same curve the page draws through a stroke's points.
const drawn = P => { const out = [P[0]]; let a = P[0]; for (let i = 1; i < P.length - 1; i++) { const c = P[i], b = [(c[0] + P[i + 1][0]) / 2, (c[1] + P[i + 1][1]) / 2]; for (let t = .1; t < 1.01; t += .1) out.push([0, 1].map(k => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t * t * b[k])); a = b; } const z = P.at(-1); for (let t = .02; t < 1.01; t += .02) out.push([a[0] + (z[0] - a[0]) * t, a[1] + (z[1] - a[1]) * t]); return out; };
const near = (p, L) => Math.min(...L.map(q => Math.hypot(p[0] - q[0], p[1] - q[1]))), shake = (P, amp) => P.map(([x, y], i) => [x + amp * Math.sin(i * .9) + amp * .5 * Math.sin(i * 2.3 + 1), y + amp * Math.cos(i * .75 + 2) + amp * .5 * Math.sin(i * 2.9)]);
const oval = (n, a, b, k = 1) => Array.from({ length: n }, (_, i) => [300 + a * k * Math.cos(i / n * 6.3), 200 + b * k * Math.sin(i / n * 6.3)]), avg = (P, L) => P.reduce((s, p) => s + near(p, L), 0) / P.length;
test('a shaky oval comes out steadier, true to shape, and with far fewer points', () => {
  const ideal = oval(2000, 70, 30), raw = shake(oval(120, 70, 30), 1.6), out = smooth(raw), line = drawn(out);
  assert.ok(avg(line, ideal) < avg(raw, ideal) * .5, `${avg(line, ideal)} against ${avg(raw, ideal)}`); assert.ok(Math.max(...line.map(p => near(p, ideal))) < 3); assert.ok(out.length < raw.length / 3, `${out.length} points`);
});
test('smoothing depends on screen size, not video size', () => { const raw = shake(oval(120, 70, 30), 1.6), big = smooth(raw.map(p => p.map(v => v * 4)), 4), small = smooth(raw); assert.ok(Math.abs(big.length - small.length) <= 2); });
test('corners stay sharp, ends stay put', () => {
  const leg = (a, b) => Array.from({ length: 40 }, (_, i) => [a[0] + (b[0] - a[0]) * i / 40, a[1] + (b[1] - a[1]) * i / 40]), raw = shake([...leg([0, 0], [100, 80]), ...leg([100, 80], [30, 140]), [30, 140]], .7), out = smooth(raw);
  assert.ok(near(raw[40], drawn(out)) < 1.5, `corner is off by ${near(raw[40], drawn(out))}`); for (const [p, q] of [[out[0], raw[0]], [out.at(-1), raw.at(-1)]]) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < .2);
});
test('small loopy handwriting stays legible', () => { const raw = Array.from({ length: 400 }, (_, i) => [i * .45 + 9 * Math.cos(i * .2), 50 + 11 * Math.sin(i * .2)]), line = drawn(smooth(raw)); assert.ok(Math.max(...raw.map(p => near(p, line))) < 2.5, `${Math.max(...raw.map(p => near(p, line)))}`); });
test('dots and tiny marks survive', () => { assert.deepEqual(smooth([[5, 5]]), [[5, 5]]); assert.deepEqual(smooth([[5, 5], [6, 5]]), [[5, 5], [6, 5]]); assert.equal(smooth([[5, 5], [6, 5], [7, 6]]).length, 2); });
