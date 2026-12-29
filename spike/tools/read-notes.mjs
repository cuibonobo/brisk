// Writes shots/ink-test/notes from the notes drawn in the player, plus a reading for each.
// The readings were written by Claude from the note text, the strokes and the frames. They are proposals, not facts.
import fs from 'node:fs';
const src = JSON.parse(fs.readFileSync(process.argv[2])).notes, out = new URL('../shots/ink-test/notes/', import.meta.url), by = 'claude';
const ink = (width, seed, more) => ({ stroke: 'ink', width, brush: 'pencil', seed, ...more }), open = (d, seed, tongue) => [
  { d, ...ink(9, seed, { outside: true }) }, { d, fill: 'mouth', grain: 'paper' }, ...(tongue ? [{ d: 'M20 30C20 35 13 39 4 39C-5 39 -12 35 -12 30C-12 25 -5 21 4 21C13 21 20 25 20 30Z', fill: 'tongue', clip: d, grain: 'paper', detail: true }] : [])];
const readings = {
  17: { kind: 'pose', layer: 'pip', control: 'front_wrist', point: [1138, 398], says: 'Move the front wrist to the circle on frame 17.' },
  1: { kind: 'recolor', color: 'sign', to: '#2f6db5', says: 'Change the sign’s red to blue for the whole shot. The bus on it stays white.', ask: 'Which blue? I picked one that suits the scene.' },
  10: { kind: 'swap', layer: 'pip', part: 'eyes', exposure: [[9, 'eyes_shut'], [13, 'eyes_open']], drawings: { eyes_shut: [{ fromStroke: 0, ...ink(9, 41, { taper: true }) }, { fromStroke: 1, ...ink(9, 58, { taper: true }) }] },
    says: 'Close the eyes on frames 9 to 12, using your two strokes as the closed lids.', ask: 'Is four frames quick enough?' },
  20: { kind: 'pose', layer: 'pip', control: 'back_foot', point: [642, 860], also: { 'boot_b.rot': 0 }, says: 'Kick the far foot out to the arrowhead on frame 19, then settle by 25.', ask: 'Pip is on twos, so frame 20 shows the pose from 19.' },
  32: { kind: 'swap', layer: 'pip', part: 'mouth', exposure: [[27, 'mouth_closing_1'], [29, 'mouth_closing_2'], [31, 'mouth_smile']],
    drawings: { mouth_closing_1: open('M-25 0C-9 -3 20 -3 32 1C30 19 18 31 3 31C-13 31 -25 17 -25 0Z', 71, true), mouth_closing_2: open('M-28 -2C-10 6 20 8 35 4C28 18 18 26 3 26C-12 26 -23 15 -28 -2Z', 83), mouth_smile: [{ fromStroke: 0, ...ink(9, 97, { taper: true }) }] },
    says: 'Land on your smile at frame 31, with two new in-between mouths on 27 and 29.', ask: 'Should the change end around 32, as I read it, or start there?' },
  40: { kind: 'fade', color: '#000000', from: 40, to: 48, says: 'Fade the whole picture to black from 40, fully black on 48.', ask: 'Should it reach black by the last frame, or run into the next shot?' },
};
const known = new Set(Object.keys(readings).map(Number)); let i = 2;
for (const n of src) {
  if (!known.has(n.frame)) continue;
  const { target, ...rest } = n, id = n.id ?? `n${i++}`;
  fs.writeFileSync(new URL(`${id}.json`, out), JSON.stringify({ ...rest, id, author: n.author ?? 'You', reading: { by, ...readings[n.frame] } }, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n');
}
