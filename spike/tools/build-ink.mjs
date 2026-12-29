// Derives the hard test shot from arm-flail: ink outlines, pencil texture, grain, joint patches, a soft matte.
import fs from 'node:fs';
const src = new URL('../shots/arm-flail/', import.meta.url), out = new URL('../shots/ink-test/', import.meta.url), rd = p => JSON.parse(fs.readFileSync(new URL(p, src)));
for (const d of ['rigs', 'raster']) fs.mkdirSync(new URL(d, out), { recursive: true });
const w = (p, o) => fs.writeFileSync(new URL(p, out), JSON.stringify(o, null, 1) + '\n');
const rig = rd('rigs/pip.json'), shot = rd('shot.json'); let seed = 1;
const line = (d, width, more) => ({ d, stroke: 'ink', width, brush: 'pencil', seed: seed++ * 17, ...more });
for (const [id, S] of Object.entries(rig.drawings)) {
  const o = S.map((s, i) => s.stroke ? { ...s, brush: 'pencil', width: s.width * 1.5, taper: true, seed: seed++ * 17 } : { ...s, grain: 'paper', ...(i ? { detail: true } : {}) });
  rig.drawings[id] = /mouth_shut|eyes/.test(id) ? o : [...(id.startsWith('boot') ? S.map(s => line(s.d, 9, { outside: true })) : [line(S[0].d, 9, { outside: true })]), ...o];
  if (id === 'head') rig.drawings[id].splice(4, 0, line(S[2].d, 6, { outside: true }));
}
rig.name = 'Pip, inked'; for (const p of rig.parts) { if (p.id.startsWith('forearm')) p.patch = 37; if (p.id.startsWith('shin')) p.patch = 34; }
rig.textures = { pencil: { src: 'raster/pencil.png' }, paper: { src: 'raster/paper.png' } };
w('rigs/pip-ink.json', rig);
shot.title = 'Ink test'; shot.palette = { ...shot.palette, shadow: '#2b3f55' };
const L = shot.layers, pip = L.findIndex(l => l.id === 'pip'); L[pip].rig = 'rigs/pip-ink.json';
const ell = (x, y, a, b) => { const k = .5523; return `M${x + a} ${y}C${x + a} ${y + b * k} ${x + a * k} ${y + b} ${x} ${y + b}C${x - a * k} ${y + b} ${x - a} ${y + b * k} ${x - a} ${y}C${x - a} ${y - b * k} ${x - a * k} ${y - b} ${x} ${y - b}C${x + a * k} ${y - b} ${x + a} ${y - b * k} ${x + a} ${y}Z`; };
L.splice(pip, 0,
  { id: 'puddle_matte', kind: 'vector', hidden: true, drawings: { a: [{ d: ell(900, 958, 232, 17), fill: '#ffffff', feather: 12 }] } },
  { id: 'reflection', kind: 'copy', of: 'pip', matte: 'puddle_matte', opacity: .6, channels: { y: 1890, sy: -1 } },
  { id: 'shadow', kind: 'vector', drawings: { a: [{ d: ell(900, 946, 120, 9), fill: 'shadow', feather: 22, blend: 'multiply' }] } });
for (const s of L.find(l => l.id === 'street').drawings.a) if (s.fill) s.grain = 'paper';
w('shot.json', shot); fs.copyFileSync(new URL('raster/clouds.png', src), new URL('raster/clouds.png', out));
