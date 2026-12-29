// A reading is what a note means, in a few words of data. A person or a model writes it into note.reading.
// compile() turns a reading into exact operations, so whoever reads the note never edits the shot directly.
import { solveTarget, poseRig, cameraMatrix, mul, inv, pt, stepped } from './brisk.js';

// Cleans up a rough stroke: one smooth cubic through it, by least squares, in the space of matrix `m`.
export function cleanLine(points, m) {
  const P = points.map(p => pt(m, p)), n = P.length - 1, S = [0];
  for (let i = 1; i <= n; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const [a, d] = [P[0], P[n]]; let A = 1e-6, B = 0, C = 1e-6; const X = [0, 0], Y = [0, 0];
  for (let i = 0; i <= n; i++) {
    const t = S[i] / (S[n] || 1), u = 1 - t, p = 3 * u * u * t, q = 3 * u * t * t;
    A += p * p; B += p * q; C += q * q;
    for (const k of [0, 1]) { const r = P[i][k] - u ** 3 * a[k] - t ** 3 * d[k]; X[k] += p * r; Y[k] += q * r; }
  }
  const det = A * C - B * B, f = v => +v.toFixed(1), b = [0, 1].map(k => (C * X[k] - B * Y[k]) / det), c = [0, 1].map(k => (A * Y[k] - B * X[k]) / det);
  return n < 3 || Math.abs(det) < 1e-4 ? `M${a.map(f).join(' ')}L${d.map(f).join(' ')}` : `M${a.map(f).join(' ')}C${[...b, ...c, ...d].map(f).join(' ')}`;
}

const kinds = {
  // A limb should reach a point. `also` sets other keys on the same frame.
  pose(doc, note, r) {
    const { ops, miss } = solveTarget(doc, { frame: note.frame, ...r }), L = doc.shot.layers.find(l => l.id === r.layer), f = stepped(r.frame ?? note.frame, L.step);
    for (const [channel, v] of Object.entries(r.also ?? {})) { const was = L.channels[channel]?.find(k => k.f === f) ?? null; ops.push({ layer: r.layer, channel, frame: f, was, to: { ...(was ?? {}), f, v } }); }
    return { ops, miss };
  },
  // A named color changes everywhere it is used in the shot.
  recolor: (doc, note, r) => ({ ops: [{ file: 'shot', path: ['palette', r.color], was: doc.shot.palette[r.color] ?? null, to: r.to }] }),
  // A part shows other drawings from given frames. A drawing's shape can come from the note itself: {fromStroke: 0, ...style}.
  swap(doc, note, r) {
    const L = doc.shot.layers.find(l => l.id === r.layer), rig = doc.rigs[L.rig], ops = [];
    const toPart = inv(mul(cameraMatrix(doc.shot, note.frame), poseRig(L, rig, note.frame)[r.part]));
    for (const [id, shapes] of Object.entries(r.drawings ?? {})) ops.push({ file: L.rig, path: ['drawings', id], was: rig.drawings[id] ?? null,
      to: shapes.map(({ fromStroke, ...s }) => fromStroke === undefined ? s : { d: cleanLine(note.strokes[fromStroke].points, toPart), ...s }) });
    const was = L.exposure?.[r.part] ?? null, base = was ?? [[1, rig.parts.find(p => p.id === r.part).drawing]], at = new Set(r.exposure.map(e => e[0]));
    ops.push({ file: 'shot', path: ['layers', r.layer, 'exposure', r.part], was, to: [...base.filter(e => !at.has(e[0])), ...r.exposure].sort((a, b) => a[0] - b[0]) });
    return { ops };
  },
  // The whole picture fades to a color.
  fade: (doc, note, r) => ({ ops: [{ file: 'shot', path: ['fade'], was: doc.shot.fade ?? null, to: { color: r.color, amount: [{ f: r.from, v: 0, ease: 'linear' }, { f: r.to, v: 1 }] } }] }),
};
export function compile(doc, note) {
  const r = note.reading;
  if (!kinds[r?.kind]) throw Error(`note ${note.id} has no reading this version understands`);
  const { ops, miss = 0 } = kinds[r.kind](doc, note, r);
  return { format: 'brisk-change/0.3', note: note.id, by: `reading:${r.by}`, status: 'proposed', ops, miss };
}
