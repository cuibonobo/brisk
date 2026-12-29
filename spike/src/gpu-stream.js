// Writes the command stream that gpu/brisk_gpu.cpp reads. Same code for the browser and the native tests.
import { parse, ribbon } from './brush.js';
import { mul, inv } from './brisk.js';
const BLEND = { normal: 3, additive: 12, screen: 14, overlay: 15, darken: 16, multiply: 24 };
const K = .5523, circle = r => `M${r} 0C${r} ${r * K} ${r * K} ${r} 0 ${r}C${-r * K} ${r} ${-r} ${r * K} ${-r} 0C${-r} ${-r * K} ${-r * K} ${-r} 0 ${-r}C${r * K} ${-r} ${r} ${-r * K} ${r} 0Z`;

export class GpuStream {
  constructor() { this.words = new Uint32Array(1 << 16); this.f = new Float32Array(this.words.buffer); this.n = 0; this.ids = 0; this.paths = new Map(); this.meshes = new WeakMap(); this.meshByText = new Map(); this.images = new Map(); this.canvases = new Map(); this.stats = { draws: 0 }; }
  need(k) { if (this.n + k > this.words.length) { const w = new Uint32Array(Math.max(this.words.length * 2, this.n + k)); w.set(this.words); this.words = w; this.f = new Float32Array(w.buffer); } }
  u(...a) { this.need(a.length); for (const v of a) this.words[this.n++] = v; return this; }
  fl(...a) { this.need(a.length); for (const v of a) this.f[this.n++] = v; return this; }
  many(a, float) { this.need(a.length); for (let i = 0; i < a.length; i++) float ? this.f[this.n + i] = a[i] : this.words[this.n + i] = a[i]; this.n += a.length; }
  take() { const w = this.words.slice(0, this.n); this.n = 0; return w; }

  // Resources must be written between passes, so a frame is prepared fully before it is drawn.
  path(d, soft = false) {                    // feathered shapes need the clockwise fill rule
    const key = (soft ? '~' : '') + d; let id = this.paths.get(key); if (id) return id;
    this.paths.set(key, id = ++this.ids); const v = [], p = [];
    for (const [op, a] of parse(d)) {
      const c = 'MLCZ'.indexOf(op), size = [2, 2, 6][c];
      if (c === 3) v.push(3); else for (let i = 0; i < a.length; i += size) { v.push(c); p.push(...a.slice(i, i + size)); }
    }
    this.u(1, id, soft ? 2 : 0, v.length, p.length / 2); this.many(v); this.many(p, true);
    return id;
  }
  image(name, w, h, rgba) { const id = ++this.ids; this.images.set(name, { id, w, h }); this.u(2, id, w, h); this.many(new Uint32Array(rgba.buffer, rgba.byteOffset, w * h)); }
  mesh(shape) {
    let id = this.meshes.get(shape); if (id) return id;
    const key = JSON.stringify(shape);       // edited shots are copies, so equal lines share one mesh
    if ((id = this.meshByText.get(key))) { this.meshes.set(shape, id); return id; }
    this.meshes.set(shape, id = ++this.ids); this.meshByText.set(key, id); const m = ribbon(shape);
    this.u(3, id, m.xy.length / 2, m.idx.length); this.many(m.xy, true); this.many(m.uv, true); this.many(m.idx);
    return id;
  }
  canvas(name, w, h) { let id = this.canvases.get(name); if (!id) { this.canvases.set(name, id = ++this.ids); this.u(4, id, w, h); } return id; }

  prepare(list) {
    for (const it of list) for (const set of [it.shapes, ...(it.patches ?? []).flatMap(p => p.fills.map(f => f.shapes))]) for (const s of set ?? []) { s.brush ? this.mesh(s) : this.path(s.d, !!s.feather); if (s.clip) this.path(s.clip); }
    for (const it of list) for (const p of it.patches ?? []) this.path(circle(p.r));
  }
  shapes(list, palette, keep = () => true) {
    const argb = c => { const h = (palette?.[c] ?? c).slice(1); return (parseInt(h.slice(6) || 'ff', 16) << 24 | parseInt(h.slice(0, 6), 16)) >>> 0; };
    for (const s of list) if (keep(s)) {
      this.stats.draws++;
      if (s.clip) this.u(11, 14, this.path(s.clip));
      const blend = BLEND[s.blend ?? 'normal'];
      if (s.brush) this.u(17, this.mesh(s), this.images.get(s.brush).id, argb(s.stroke), blend);
      else {
        const g = s.grain && this.images.get(s.grain), k = s.grainSize ?? 512;
        this.u(15, this.path(s.d, !!s.feather), s.fill ? 0 : 1).fl(s.width ?? 0).u(argb(s.fill ?? s.stroke), blend).fl(s.feather ?? 0).u(g ? g.id : 0).fl(k, 0, 0, k, 0, 0);   // the texture is a unit square, scaled to k pixels
      }
      if (s.clip) this.u(12);
    }
  }
  items(list) {
    for (const it of list) {
      this.u(11, 13).fl(...it.m);
      if (it.image) { const g = this.images.get(it.image.src), [x, y] = it.image.at, [w, h] = it.image.size; this.u(13).fl(w / g.w, 0, 0, h / g.h, x, y).u(16, 0, g.id).fl(1).u(3); this.stats.draws++; }
      else this.shapes(it.shapes, it.palette);
      this.u(12);
      for (const p of it.patches ?? []) {     // clip to the joint, then redraw both fills over the inner outlines
        this.u(11, 13).fl(...p.m).u(14, this.path(circle(p.r)));
        for (const g of p.fills) { this.u(11, 13).fl(...mul(inv(p.m), g.m)); this.shapes(g.shapes, it.palette, s => s.fill && !s.detail); this.u(12); }
        this.u(12);
      }
    }
  }
  // Draws one frame. Layers with a matte go through offscreen canvases first.
  frame(shot, list, clear = 0) {
    const [w, h] = shot.size, L = new Map(shot.layers.map(l => [l.id, l])), of = id => list.filter(x => x.layer === id);
    this.stats.draws = 0; this.prepare(list);
    const soft = shot.layers.filter(l => l.matte && !l.hidden && of(l.id).length);
    for (const l of soft) for (const s of ['a', 'm', 'o']) this.canvas(l.id + s, w, h);
    for (const l of soft) {
      this.u(10, this.canvases.get(l.id + 'a'), 0); this.items(of(l.id)); this.u(18);
      this.u(10, this.canvases.get(l.id + 'm'), 0); this.items(of(l.matte)); this.u(18);
      this.u(20, this.canvases.get(l.id + 'o'), this.canvases.get(l.id + 'a'), this.canvases.get(l.id + 'm'), l.matteInvert ? 1 : 0);
    }
    this.u(10, 0, clear >>> 0);
    let last;
    for (const it of list) {
      const l = L.get(it.layer);
      if (l?.hidden) continue;
      if (l?.matte) { if (last !== it.layer) this.u(16, 1, this.canvases.get(l.id + 'o')).fl(l.opacity ?? 1).u(BLEND[l.blend ?? 'normal']); }
      else this.items([it]);
      last = it.layer;
    }
    this.u(18);
    for (const it of list) if (it.temp) for (const s of it.shapes) { const id = this.paths.get(s.d); if (id) { this.u(5, 0, id); this.paths.delete(s.d); } }   // strokes being dragged
    return this.take();
  }
}
