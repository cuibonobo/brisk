// node gpu/make-stream.mjs <shot> <out> <frames, comma separated or a-b> [clear=argb hex] [copies=N] [fixed=change]
import fs from 'node:fs'; import path from 'node:path';
import { evaluate, applyChange } from '../src/brisk.js'; import { GpuStream } from '../src/gpu-stream.js';
const [dir, out, spec, ...rest] = process.argv.slice(2), opt = Object.fromEntries(rest.map(r => r.split('='))), rd = p => JSON.parse(fs.readFileSync(path.join(dir, p)));
let shot = rd('shot.json'), rigs = {}; const S = new GpuStream(), textures = {};
for (const l of shot.layers) if (l.kind === 'rig') { rigs[l.rig] = rd(l.rig); Object.assign(textures, rigs[l.rig].textures); }
if (opt.fixed) for (const id of opt.fixed.split(',')) ({ shot, rigs } = applyChange({ shot, rigs }, rd(`changes/${id}.json`)));
if (opt.only) shot.layers = shot.layers.filter(l => opt.only.split(',').includes(l.id));
const raw = src => { const b = fs.readFileSync(path.join(dir, src + '.rgba')); return [b.readUInt32LE(0), b.readUInt32LE(4), new Uint8Array(b.buffer.slice(b.byteOffset + 8, b.byteOffset + b.length))]; };
for (const [n, t] of Object.entries(textures)) S.image(n, ...raw(t.src));
for (const l of shot.layers) if (l.kind === 'raster') for (const d of Object.values(l.drawings)) S.image(d.src, ...raw(d.src));
if (opt.copies) { const L = shot.layers.find(l => l.id === 'pip'); for (let i = 0; i < +opt.copies; i++) shot.layers.push({ id: 'c' + i, kind: 'copy', of: 'pip', channels: { x: -800 + (i * 137) % 1700, y: -350 + (i * 61) % 380 } }); }
const frames = spec.split(',').flatMap(s => { const [a, b] = s.split('-').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; });
const fd = fs.openSync(out, 'w'); let ms = 0;
for (const f of frames) { const t = performance.now(), w = S.frame(shot, evaluate(shot, rigs, f), parseInt(opt.clear ?? '0', 16)); ms += performance.now() - t; fs.writeSync(fd, new Uint32Array([w.length])); fs.writeSync(fd, w); }
console.log(`${frames.length} frames, ${S.stats.draws} draws in the last, ${(ms / frames.length).toFixed(2)} ms each to evaluate and encode`);
