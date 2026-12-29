// Steadies a hand-drawn line. Takes the raw pointer path and returns fewer points in the same form. No DOM.
// `unit` is how many video pixels one screen pixel covers, because hands shake in screen space whatever the video's size.
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function resample(P, step) {
  const out = [P[0]]; let need = step;
  for (let i = 1; i < P.length; i++) { let a = P[i - 1], d = dist(a, P[i]); while (d >= need) { const t = need / d; a = [a[0] + (P[i][0] - a[0]) * t, a[1] + (P[i][1] - a[1]) * t]; out.push(a); d -= need; need = step; } need -= d; }
  if (dist(out.at(-1), P.at(-1)) > step / 4) out.push(P.at(-1)); else if (out.length > 1) out[out.length - 1] = P.at(-1); return out;
}
// Averages each point with its neighbours. Mirroring past the ends keeps the ends exactly in place.
function blur(P, sigma) {
  const n = P.length - 1, r = Math.min(Math.ceil(sigma * 3), n); if (r < 1) return P;
  const w = Array.from({ length: r + 1 }, (_, i) => Math.exp(-i * i / (2 * sigma * sigma))), at = (i, k) => i < 0 ? 2 * P[0][k] - P[-i][k] : i > n ? 2 * P[n][k] - P[2 * n - i][k] : P[i][k];
  return P.map((p, i) => [0, 1].map(k => { let s = p[k], t = 1; for (let j = 1; j <= r; j++) { s += w[j] * (at(i - j, k) + at(i + j, k)); t += 2 * w[j]; } return s / t; }));
}
// A plain blur shrinks curves. Adding back a blur of what it removed restores the shape but not the shake.
function steady(P, sigma) { const a = blur(P, sigma), b = blur(P.map((p, i) => [p[0] - a[i][0], p[1] - a[i][1]]), sigma); return a.map((p, i) => [p[0] + b[i][0], p[1] + b[i][1]]); }

function corners(P, reach) {
  const turn = P.map((p, i) => { const a = P[i - reach], b = P[i + reach]; if (!a || !b) return 0; const d = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); });
  return turn.flatMap((t, i) => t > 1.2 && turn.slice(Math.max(0, i - reach), i).every(u => u < t) && turn.slice(i + 1, i + reach + 1).every(u => u <= t) ? [i] : []);
}
// Drops points the line doesn't need (Ramer-Douglas-Peucker).
function thin(P, tolerance) {
  const keep = new Set([0, P.length - 1]), todo = [[0, P.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(), [ax, ay] = P[a], dx = P[b][0] - ax, dy = P[b][1] - ay, L = dx * dx + dy * dy; let far = tolerance, at = -1;
    for (let i = a + 1; i < b; i++) { const t = L ? Math.max(0, Math.min(1, ((P[i][0] - ax) * dx + (P[i][1] - ay) * dy) / L)) : 0, d = Math.hypot(P[i][0] - ax - t * dx, P[i][1] - ay - t * dy); if (d > far) { far = d; at = i; } }
    if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return P.filter((_, i) => keep.has(i));
}

export function smooth(raw, unit = 1) {
  const round = P => P.map(p => p.map(v => +v.toFixed(1))); if (raw.length < 3) return round(raw);
  const step = 1.5 * unit, P = resample(raw, step); if (P.length < 6) return round([raw[0], raw.at(-1)]);
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]), size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), length = step * (P.length - 1);
  // Big simple shapes get the most help. Small ones, and long tangled ones like handwriting, get less so they stay legible.
  const sigma = Math.min(9, 0.08 * size / unit / Math.max(1, length / (3 * size))) / 1.5, cuts = [0, ...corners(blur(P, 1.5), 7), P.length - 1], out = [];
  for (let i = 1; i < cuts.length; i++) out.push(...thin(steady(P.slice(cuts[i - 1], cuts[i] + 1), sigma), 0.35 * unit));   // both sides keep the corner's point, and a doubled point draws as a sharp corner
  return round(out);
}
