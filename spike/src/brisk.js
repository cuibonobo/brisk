// Brisk core: evaluate a shot at a frame, solve a pose target, apply and diff changes.
// Pure functions with no drawing code, so it runs in Node and in the browser.

// Matrices are [a,b,c,d,e,f], as in SVG and Canvas. Angles are degrees, y points down.
export const I = [1, 0, 0, 1, 0, 0];
export const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const inv = m => {
  const d = m[0] * m[3] - m[1] * m[2];
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d,
    (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
};
export const pt = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const D = Math.PI / 180;
export const trs = (x, y, rot = 0, sx = 1, sy = 1) => {
  const c = Math.cos(rot * D), s = Math.sin(rot * D);
  return [c * sx, s * sx, -s * sy, c * sy, x, y];
};

// ---- Channels -------------------------------------------------------------
const EASE = { linear: [0, 0, 1, 1], smooth: [.4, 0, .6, 1], out: [.1, .7, .3, 1], in: [.7, 0, .9, .3] };
function bezier([x1, y1, x2, y2], x) {
  const b = (p, q, t) => 3 * p * t * (1 - t) ** 2 + 3 * q * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const t = (lo + hi) / 2; b(x1, x2, t) < x ? lo = t : hi = t; }
  return b(y1, y2, (lo + hi) / 2);
}
// A channel is a number, or a list of keys {f, v, ease}. `ease` shapes the span AFTER the key.
export function value(ch, f, dflt = 0) {
  if (ch === undefined) return dflt;
  if (typeof ch === 'number') return ch;
  if (f <= ch[0].f) return ch[0].v;
  for (let i = 0; i < ch.length - 1; i++) {
    const a = ch[i], b = ch[i + 1];
    if (f < b.f) {
      if (a.ease === 'hold') return a.v;
      const e = Array.isArray(a.ease) ? a.ease : EASE[a.ease ?? 'smooth'];
      return a.v + (b.v - a.v) * bezier(e, (f - a.f) / (b.f - a.f));
    }
  }
  return ch.at(-1).v;
}
// Exposure: [[frame, drawing id or null], ...]. Each entry holds until the next one.
export const exposed = (ex, f) => { let d = null; for (const [at, id] of ex) if (at <= f) d = id; return d; };
// "On twos" = step 2: a pose is sampled at frames 1, 3, 5...
export const stepped = (f, step = 1) => f - ((f - 1) % step);

// ---- Evaluation -----------------------------------------------------------
export function cameraMatrix(shot, f) {
  const c = shot.camera ?? {}, [w, h] = shot.size, z = value(c.zoom, f, 1);
  return [z, 0, 0, z, w / 2 - z * value(c.x, f, w / 2), h / 2 - z * value(c.y, f, h / 2)];
}
export function poseRig(layer, rig, frame) {
  const f = stepped(frame, layer.step), ch = layer.channels ?? {}, m = {};
  const root = trs(value(ch['root.x'], f), value(ch['root.y'], f), value(ch['root.rot'], f));
  for (const p of rig.parts) {               // parts are listed parents first
    const v = (k, d = 0) => value(ch[`${p.id}.${k}`], f, d);
    m[p.id] = mul(p.parent ? m[p.parent] : root,
      trs(p.at[0] + v('x'), p.at[1] + v('y'), (p.rest ?? 0) + v('rot'), v('sx', 1), v('sy', 1)));
  }
  return m;
}
// The flat, ordered list of what to draw: [{key, m, shapes|image, palette}], camera included.
export function evaluate(shot, rigs, f) {
  const cam = cameraMatrix(shot, f), out = [];
  const add = (L, extra, id) => {            // id: the layer these items belong to, for mattes and copies
    if (L.kind === 'copy') {                 // another layer drawn again with its own transform
      const c = L.channels ?? {}, m = mul(trs(value(c.x, f), value(c.y, f), value(c.rot, f), value(c.sx, f, 1), value(c.sy, f, 1)), extra);
      return add(shot.layers.find(l => l.id === L.of), m, id);
    }
    const ch = L.channels ?? {}, at = trs(value(ch.x, f), value(ch.y, f), value(ch.rot, f));
    if (L.kind === 'rig') {
      const rig = rigs[L.rig], m = poseRig(L, rig, f), g = stepped(f, L.step);
      const drawn = pid => exposed(L.exposure?.[pid] ?? [[1, rig.parts.find(q => q.id === pid).drawing]], g);
      const order = [...rig.parts].sort((a, b) => a.z - b.z), M = pid => mul(cam, mul(extra, m[pid]));
      for (const p of order) {
        const dr = drawn(p.id);
        if (!dr) continue;
        const it = { layer: id, key: `${id}/${p.id}`, m: M(p.id), drawing: dr, shapes: rig.drawings[dr], palette: rig.palette };
        // A patch hides the outlines where a limb joins its parent. It is drawn after whichever of the two is on top.
        for (const c of order) if (c.patch) {
          const pair = [c.id, c.parent].sort((a, b) => order.findIndex(q => q.id === a) - order.findIndex(q => q.id === b));
          if (pair[1] === p.id) (it.patches ??= []).push({ r: c.patch, m: M(c.id), fills: pair.map(q => ({ m: M(q), shapes: rig.drawings[drawn(q)] })) });
        }
        out.push(it);
      }
    } else {
      const dr = exposed(L.exposure ?? [[1, 'a']], f);
      if (!dr) return;
      const it = { layer: id, key: id, m: mul(cam, mul(extra, at)), drawing: dr, palette: shot.palette };
      L.kind === 'raster' ? it.image = L.drawings[dr] : it.shapes = L.drawings[dr];
      out.push(it);
    }
  };
  for (const L of shot.layers) add(L, I, L.id);
  const a = shot.fade ? Math.min(1, Math.max(0, value(shot.fade.amount, f))) : 0, [w, h] = shot.size;
  if (a > 0) out.push({ layer: 'fade', key: 'fade', m: I, drawing: 'fade', shapes: [{ d: `M0 0L${w} 0L${w} ${h}L0 ${h}Z`, fill: shot.fade.color + Math.round(a * 255).toString(16).padStart(2, '0') }] });
  return out;
}

// ---- Changes --------------------------------------------------------------
const clone = o => JSON.parse(JSON.stringify(o));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// `doc` is {shot, rigs}. A change is a list of operations of two kinds:
//   {layer, channel, frame, was, to}   one animation key
//   {file, path, was, to}              any other value; file is "shot" or a rig's path, lists of layers and parts go by id
// `was` is checked, so a stale change fails instead of clobbering work. null means absent.
export function applyChange(doc, change, back = false) {
  const d = clone(doc);
  for (const op of back ? [...change.ops].reverse() : change.ops) {
    const from = back ? op.to : op.was, to = back ? op.was : op.to;
    if (op.path) {
      let o = op.file === 'shot' ? d.shot : d.rigs[op.file];
      const step = (o, k) => Array.isArray(o) && typeof k === 'string' ? o.find(x => x.id === k) : o?.[k];
      for (const k of op.path.slice(0, -1)) if (!(o = step(o, k))) throw Error(`nothing at ${op.path.join('/')}`);
      const k = op.path.at(-1);
      if (!same(o[k], from)) throw Error(`conflict at ${op.path.join('/')}`);
      if (to === null) delete o[k]; else o[k] = clone(to);
      continue;
    }
    const L = d.shot.layers.find(l => l.id === op.layer);
    if (!L) throw Error(`no layer "${op.layer}"`);
    const keys = L.channels[op.channel] ??= [], i = keys.findIndex(k => k.f === op.frame);
    if (!same(keys[i], from)) throw Error(`conflict at ${op.layer}/${op.channel} frame ${op.frame}`);
    if (i >= 0) keys.splice(i, 1);
    if (to) { keys.push(clone(to)); keys.sort((a, b) => a.f - b.f); }
  }
  return d;
}
// Which parts look different on which frames. Everything not listed can keep its old render.
const looks = new WeakMap();
function look(shapes, palette) {             // the drawing with its colors filled in, as text
  if (!shapes) return '';
  let byPalette = looks.get(shapes); if (!byPalette) looks.set(shapes, byPalette = new Map());
  let t = byPalette.get(palette);
  if (!t) byPalette.set(palette, t = JSON.stringify(shapes.map(s => [s, palette?.[s.fill ?? s.stroke]])));
  return t;
}
export function diff(a, b) {
  const out = {}, sig = x => look(x.shapes, x.palette) + x.drawing + x.m.map(n => n.toFixed(3));
  for (let f = 1; f <= a.shot.frames; f++) {
    const A = new Map(evaluate(a.shot, a.rigs, f).map(x => [x.key, sig(x)])), B = new Map(evaluate(b.shot, b.rigs, f).map(x => [x.key, sig(x)]));
    const ch = [...new Set([...A.keys(), ...B.keys()])].filter(k => A.get(k) !== B.get(k));
    if (ch.length) out[f] = ch;
  }
  return out;
}

// ---- Pose solver ----------------------------------------------------------
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
// Two-bone solve. `target` is in frame space: where the note was drawn, as seen through the camera.
// Returns a change plus `miss`, the distance in pixels between the target and the best the rig can do.
export function solveTarget({ shot, rigs }, { layer, control, frame, point }) {
  const L = shot.layers.find(l => l.id === layer), rig = rigs[L.rig], c = rig.controls[control];
  const f = stepped(frame, L.step), [up, lo] = c.chain.map(id => rig.parts.find(p => p.id === id));
  const m = poseRig(L, rig, f), cam = cameraMatrix(shot, frame), parent = m[up.parent];
  const [px, py] = pt(inv(mul(cam, parent)), point);
  // `pad` is what sticks out past the last joint, such as a boot: the drawn target is where that should land.
  const full = Math.hypot(px - up.at[0], py - up.at[1]) || 1e-6, k = Math.max(0, full - (c.pad ?? 0)) / full;
  const dx = (px - up.at[0]) * k, dy = (py - up.at[1]) * k, a = lo.at[0], b = c.end[0];
  const d = Math.max(1e-6, Math.hypot(dx, dy));
  const bend = c.bend * Math.acos(clamp((d * d - a * a - b * b) / (2 * a * b), [-1, 1]));
  const reach = Math.atan2(dy, dx) - Math.atan2(b * Math.sin(bend), a + b * Math.cos(bend));
  const upRot = clamp(wrap(reach / D - (up.rest ?? 0)), up.limits), loRot = clamp(wrap(bend / D - (lo.rest ?? 0)), lo.limits);
  const mu = mul(parent, trs(...up.at, (up.rest ?? 0) + upRot)), ml = mul(mu, trs(...lo.at, (lo.rest ?? 0) + loRot));
  const got = pt(mul(cam, ml), c.end), want = pt(mul(cam, parent), [up.at[0] + dx, up.at[1] + dy]), r = n => Math.round(n * 10) / 10;
  const op = (id, v) => {
    const channel = `${id}.rot`, keys = L.channels[channel] ?? [], was = keys.find(k => k.f === f) ?? null;
    return { layer, channel, frame: f, was: was && clone(was), to: { ...(was ?? {}), f, v: r(v) } };
  };
  return { ops: [op(up.id, upRot), op(lo.id, loRot)], miss: r(Math.hypot(got[0] - want[0], got[1] - want[1])) };
}
