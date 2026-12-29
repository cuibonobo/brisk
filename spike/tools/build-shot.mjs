// Writes the sample shot. The JSON files it writes are the format; this script is only a convenience.
import fs from 'node:fs';
const dir = new URL('../shots/arm-flail/', import.meta.url);
const w = (p, o) => fs.writeFileSync(new URL(p, dir), JSON.stringify(o, null, 1).replace(/\[\s+([^\[\]{}]*?)\s+\]/g, (_, s) => '[' + s.replace(/\s*\n\s*/g, ' ') + ']').replace(/\{\s+([^\[\]{}]*?)\s+\}/g, (_, s) => '{ ' + s.replace(/\s*\n\s*/g, ' ') + ' }') + '\n');
const n = v => Math.round(v * 10) / 10;
const K = .5523;
const ell = (x, y, rx, ry = rx) => `M${n(x + rx)} ${y}C${n(x + rx)} ${n(y + ry * K)} ${n(x + rx * K)} ${n(y + ry)} ${x} ${n(y + ry)}C${n(x - rx * K)} ${n(y + ry)} ${n(x - rx)} ${n(y + ry * K)} ${n(x - rx)} ${y}C${n(x - rx)} ${n(y - ry * K)} ${n(x - rx * K)} ${n(y - ry)} ${x} ${n(y - ry)}C${n(x + rx * K)} ${n(y - ry)} ${n(x + rx)} ${n(y - ry * K)} ${n(x + rx)} ${y}Z`;
// tapered limb along +x: radius r0 at the pivot, r1 at the end
const limb = (l, r0, r1) => { const a = r0 * 1.33, b = r1 * 1.33; return `M0 ${-r0}L${l} ${-r1}C${n(l + b)} ${-r1} ${n(l + b)} ${r1} ${l} ${r1}L0 ${r0}C${n(-a)} ${r0} ${n(-a)} ${-r0} 0 ${-r0}Z`; };
const rect = (x, y, W, H) => `M${x} ${y}L${x + W} ${y}L${x + W} ${y + H}L${x} ${y + H}Z`;
const fill = (d, f, more) => ({ d, fill: f, ...more }), line = (d, stroke, width) => ({ d, stroke, width });

// --- rig -------------------------------------------------------------------
const arm = (s, z, coat, at, hand) => [
  { id: `upper_arm_${s}`, parent: 'torso', at, rest: 82, z, drawing: `upper_arm_${coat}`, limits: [-215, 100] },
  { id: `forearm_${s}`, parent: `upper_arm_${s}`, at: [118, 0], z: z + 1, drawing: `forearm_${coat}`, limits: [-150, 0] },
  { id: `hand_${s}`, parent: `forearm_${s}`, at: [112, 0], z: z - 1, drawing: hand, limits: [-80, 80] }];
const leg = (s, z, c, at) => [
  { id: `thigh_${s}`, parent: 'pelvis', at, rest: 90, z, drawing: `thigh_${c}`, limits: [-110, 60] },
  { id: `shin_${s}`, parent: `thigh_${s}`, at: [92, 0], z: z - 1, drawing: `shin_${c}`, limits: [0, 140] },
  { id: `boot_${s}`, parent: `shin_${s}`, at: [84, 0], rest: -90, z: z + 1, drawing: `boot_${c}`, limits: [-60, 60] }];
const boot = (c, d) => [fill('M-31 -34L27 -34L29 8C52 8 72 18 72 40L-33 40Z', c), fill('M-35 34L74 34L74 46L-35 46Z', d)];
const palm = 'M-6 -15C10 -22 30 -20 36 -8C40 4 34 18 18 19C6 20 -4 16 -6 15Z';
const splay = 'M-6 -15C2 -20 6 -24 10 -36C13 -45 25 -42 23 -32L21 -20L42 -37C50 -43 58 -34 51 -27L37 -11L63 -13C73 -13 73 0 63 1L39 3L55 14C62 20 55 30 47 25L26 15C16 20 4 18 -6 15Z';
w('rigs/pip.json', {
  format: 'brisk-rig/0.1', name: 'Pip', view: '3/4 right',
  palette: { coat: '#f5b82e', coatShade: '#d4932a', coatDeep: '#b57720', skin: '#f3c7a0', skinShade: '#d79f78', hair: '#5b2f2a', ink: '#2b2530', white: '#fffaf0', mouth: '#8c2f39', tongue: '#e8706a', boot: '#d9422e', bootShade: '#a92f25', sole: '#5c1f22', trouser: '#34506b', trouserShade: '#263c52' },
  parts: [
    { id: 'pelvis', parent: null, at: [0, 0], z: 0, drawing: null },
    ...leg('b', 2, 'shade', [-34, 20]), ...leg('f', 6, 'main', [34, 20]),
    { id: 'torso', parent: 'pelvis', at: [0, 0], z: 10, drawing: 'torso', limits: [-35, 35] },
    { id: 'head', parent: 'torso', at: [6, -216], z: 12, drawing: 'head', limits: [-40, 40] },
    { id: 'eyes', parent: 'head', at: [0, 0], z: 12.5, drawing: 'eyes_open' },
    { id: 'mouth', parent: 'head', at: [36, -44], z: 13, drawing: 'mouth_shut' },
    ...arm('b', -5, 'shade', [-58, -178], 'hand_relaxed_shade'), ...arm('f', 20, 'main', [58, -178], 'hand_relaxed')],
  controls: {
    front_wrist: { label: 'Front wrist', says: ['arm', 'front arm', 'hand', 'wrist', 'reach'], kind: 'two-bone', chain: ['upper_arm_f', 'forearm_f'], end: [112, 0], bend: -1 },
    back_wrist: { label: 'Back wrist', says: ['back arm', 'other arm'], kind: 'two-bone', chain: ['upper_arm_b', 'forearm_b'], end: [112, 0], bend: -1 },
    back_foot: { label: 'Far foot', says: ['far leg', 'back leg', 'other leg', 'kick'], kind: 'two-bone', chain: ['thigh_b', 'shin_b'], end: [84, 0], pad: 40, bend: 1 },
    front_foot: { label: 'Near foot', says: ['near leg', 'front leg'], kind: 'two-bone', chain: ['thigh_f', 'shin_f'], end: [84, 0], pad: 40, bend: 1 } },
  drawings: {
    torso: [fill('M-62 -212C-30 -232 38 -232 64 -210C78 -196 80 -150 84 -96C88 -40 98 18 112 62C60 82 -50 84 -106 62C-94 14 -88 -40 -84 -96C-80 -150 -80 -198 -62 -212Z', 'coat'),
      fill('M-62 -212C-30 -232 -28 -222 -36 -150C-44 -70 -52 10 -58 76C-76 73 -94 68 -106 62C-94 14 -88 -40 -84 -96C-80 -150 -80 -198 -62 -212Z', 'coatShade'),
      line('M26 -206C32 -120 38 -20 46 74', 'coatShade', 6), ...[-150, -88, -26].map(y => fill(ell(n(50 + (y + 150) * .05), y, 8), 'coatDeep')),
      fill('M58 -8L92 -14L97 8L62 14Z', 'coatShade')],
    head: [fill('M-86 -72C-90 -140 -40 -176 10 -174C62 -172 98 -134 96 -78C94 -26 60 14 6 16C-48 16 -82 -20 -86 -72Z', 'coat'),
      fill('M-86 -72C-90 -140 -40 -176 10 -174C-34 -160 -56 -124 -54 -72C-52 -26 -32 4 6 16C-48 16 -82 -20 -86 -72Z', 'coatShade'),
      fill(ell(24, -72, 64, 74), 'skin'),
      fill('M-40 -78C-38 -124 -8 -148 26 -146C58 -146 82 -124 87 -90C70 -102 56 -108 46 -122C34 -104 4 -92 -14 -92C-18 -78 -28 -70 -40 -78Z', 'hair', { clip: ell(24, -72, 64, 74) }),
      line('M40 -66C50 -62 50 -54 41 -53', 'skinShade', 5)],
    eyes_open: [fill(ell(14, -72, 7, 11), 'ink'), fill(ell(62, -72, 7, 11), 'ink'), fill(ell(16, -76, 2.4), 'white'), fill(ell(64, -76, 2.4), 'white')],
    mouth_shut: [line('M-14 8C-6 14 10 14 18 6', 'ink', 5)],
    mouth_shout: [fill('M-22 0C-8 -8 18 -8 28 -2C30 22 18 38 2 38C-14 38 -24 20 -22 0Z', 'mouth'), fill(ell(4, 34, 18, 12), 'tongue', { clip: 'M-22 0C-8 -8 18 -8 28 -2C30 22 18 38 2 38C-14 38 -24 20 -22 0Z' })],
    upper_arm_main: [fill(limb(118, 33, 28), 'coat')], forearm_main: [fill(limb(104, 28, 31), 'coat'), fill('M96 -31L112 -32C117 -12 117 12 112 32L96 31Z', 'coatDeep')],
    upper_arm_shade: [fill(limb(118, 33, 28), 'coatShade')], forearm_shade: [fill(limb(104, 28, 31), 'coatShade'), fill('M96 -31L112 -32C117 -12 117 12 112 32L96 31Z', 'coatDeep')],
    hand_relaxed: [fill(palm, 'skin')], hand_relaxed_shade: [fill(palm, 'skinShade')], hand_splay: [fill(splay, 'skin')], hand_splay_shade: [fill(splay, 'skinShade')],
    thigh_main: [fill(limb(92, 30, 25), 'trouser')], shin_main: [fill(limb(84, 25, 23), 'trouser')], boot_main: boot('boot', 'sole'),
    thigh_shade: [fill(limb(92, 30, 25), 'trouserShade')], shin_shade: [fill(limb(84, 25, 23), 'trouserShade')], boot_shade: boot('bootShade', 'sole') },
});

// --- shot ------------------------------------------------------------------
const k = (...a) => a.map(([f, v, ease]) => ease ? { f, v, ease } : { f, v });
const house = (x, W, top, c, wn, roof) => [fill(rect(x, top, W, 940 - top), c), ...(roof ? [fill(`M${x - 24} ${top}L${x + W / 2} ${top - 120}L${x + W + 24} ${top}Z`, 'roof')] : [fill(rect(x - 12, top - 22, W + 24, 26), 'roof')]),
  ...[0, 1, 2].flatMap(r => [.16, .6].map((c2, i) => fill(rect(n(x + W * c2), top + 60 + r * 160, n(W * .24), 92), (r + i + x) % 3 ? 'pane' : wn)))];
const drops = (seed, N) => { let s = seed; const R = () => (s = s * 16807 % 2147483647) / 2147483647; let d = ''; for (let i = 0; i < N; i++) { const x = Math.round(R() * 2100 - 60), y = Math.round(R() * 1080), l = 34 + R() * 34; d += `M${x} ${y}L${n(x - l * .22)} ${n(y + l)}`; } return [line(d, 'rain', 3)]; };
const drop = (x, y, a, l) => `M${x} ${y}C${x - a} ${n(y - l * .5)} ${x - a * .3} ${n(y - l)} ${x} ${n(y - l * 1.2)}C${n(x + a * .8)} ${n(y - l * .8)} ${n(x + a)} ${n(y - l * .3)} ${x} ${y}Z`;
w('shot.json', {
  format: 'brisk/0.1', title: 'Arm flail', fps: 24, frames: 48, size: [1920, 1080],
  palette: { sky: '#9cc4c4', far: '#86b0b3', wallA: '#c98f78', wallB: '#7c9c9a', wallC: '#d8b38c', roof: '#4c5a66', pane: '#5f7f88', lit: '#ffe08a', path: '#5b7680', kerb: '#9fb0ae', road: '#435965', puddle: '#8fb9bd', post: '#2f3d48', sign: '#d9422e', white: '#fffaf0', rain: '#d9eceb99', splash: '#e6f4f2' },
  camera: { x: k([1, 960], [48, 1000]), y: k([1, 540], [48, 560]), zoom: k([1, 1], [48, 1.12]) },
  layers: [
    { id: 'sky', kind: 'vector', drawings: { a: [fill(rect(-200, -200, 2320, 1480), 'sky')] } },
    { id: 'clouds', kind: 'raster', channels: { x: k([1, 0, 'linear'], [48, 46]) }, drawings: { a: { src: 'raster/clouds.png', size: [2100, 520], at: [-120, -60] } } },
    { id: 'street', kind: 'vector', drawings: { a: [
      fill('M-200 640L100 520L260 600L520 470L800 610L1100 500L1400 620L1660 480L2120 640L2120 960L-200 960Z', 'far'),
      ...house(-60, 330, 300, 'wallB', 'lit', true), ...house(290, 300, 420, 'wallC', 'lit'), ...house(1290, 320, 380, 'wallA', 'lit', true), ...house(1625, 380, 300, 'wallB', 'lit'),
      fill(rect(-200, 880, 2320, 130), 'path'), fill(rect(-200, 1000, 2320, 22), 'kerb'), fill(rect(-200, 1022, 2320, 260), 'road'), fill(ell(900, 958, 250, 24), 'puddle'),
      fill(rect(431, 330, 18, 610), 'post'), fill(ell(440, 300, 74), 'sign'), fill('M398 272L482 272C488 272 490 276 490 282L490 322L390 322L390 282C390 276 392 272 398 272Z', 'white'), fill(rect(400, 282, 80, 20), 'sign'), fill(ell(410, 326, 9), 'white'), fill(ell(470, 326, 9), 'white')] } },
    { id: 'pip', kind: 'rig', rig: 'rigs/pip.json', step: 2,
      channels: {
        'root.x': k([1, 860], [11, 838, 'out'], [17, 882], [25, 874], [48, 874]), 'root.y': k([1, 712], [11, 734, 'out'], [17, 700], [25, 712]),
        'thigh_f.rot': k([1, -4], [11, -30, 'out'], [17, 4], [25, -4]), 'shin_f.rot': k([1, 6], [11, 52, 'out'], [17, 0], [25, 6]), 'boot_f.rot': k([1, -2], [11, -22, 'out'], [17, -4], [25, -2]),
        'thigh_b.rot': k([1, 4], [11, -22, 'out'], [17, 14], [25, 6]), 'shin_b.rot': k([1, 4], [11, 48, 'out'], [17, 8], [25, 4]), 'boot_b.rot': k([1, -8], [11, -26, 'out'], [17, -22], [25, -10]),
        'torso.rot': k([1, 0], [11, -9, 'out'], [17, 9], [25, 4], [37, 5]), 'head.rot': k([1, 2], [11, 9, 'out'], [17, -9], [25, -3], [37, -5]),
        'upper_arm_f.rot': k([1, 2], [11, 34, 'out'], [17, -44], [25, -40], [37, -43]), 'forearm_f.rot': k([1, -14], [11, -72, 'out'], [17, -78], [25, -88], [37, -84]), 'hand_f.rot': k([1, 8], [11, 20, 'out'], [17, -14], [25, 4]),
        'upper_arm_b.rot': k([1, 12], [11, 30, 'out'], [17, 58], [25, 40], [37, 43]), 'forearm_b.rot': k([1, -16], [11, -40, 'out'], [17, -24], [25, -34]) },
      exposure: { mouth: [[1, 'mouth_shut'], [15, 'mouth_shout']], hand_f: [[1, 'hand_relaxed'], [15, 'hand_splay']], hand_b: [[1, 'hand_relaxed_shade'], [15, 'hand_splay_shade']] } },
    { id: 'splash', kind: 'vector', exposure: [[1, null], [17, 'a'], [19, 'b'], [21, 'c'], [23, 'd'], [25, null]], drawings: {
      a: [fill(drop(770, 946, 16, 34) + drop(1016, 946, -16, 40), 'splash')],
      b: [fill(drop(748, 930, 18, 66) + drop(790, 944, 12, 46) + drop(1040, 926, -20, 74) + drop(996, 946, -12, 40), 'splash')],
      c: [fill(ell(722, 868, 9, 13) + ell(756, 892, 7, 10) + ell(1066, 858, 10, 14) + ell(1028, 890, 7, 10), 'splash')],
      d: [fill(ell(706, 902, 7, 9) + ell(1084, 896, 8, 10), 'splash')] } },
    { id: 'rain', kind: 'vector', exposure: Array.from({ length: 24 }, (_, i) => [i * 2 + 1, 'abc'[i % 3]]), drawings: { a: drops(11, 46), b: drops(97, 46), c: drops(503, 46) } }],
});
w('notes/n1.json', {
  format: 'brisk-note/0.1', id: 'n1', author: 'Director', frame: 17, status: 'open', text: 'The arm should flail out to here.',
  strokes: [{ color: 'red', width: 9, points: [[1146, 566], [1172, 540], [1188, 508], [1193, 476], [1184, 447], [1160, 424]] },
    { color: 'red', width: 9, points: [[1188, 420], [1154, 419], [1166, 452]] },
    { color: 'red', width: 7, points: [[1118, 384], [1136, 372], [1156, 378], [1164, 396], [1156, 416], [1136, 424], [1118, 414], [1112, 396], [1122, 380]] }],
  target: { layer: 'pip', control: 'front_wrist', frame: 17, point: [1138, 398] },
});
