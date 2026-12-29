// Turns a line into a textured ribbon mesh: the vector path stays editable, the texture gives it tooth.
export function parse(d) {                   // absolute M, L, C, Z
  return [...d.matchAll(/([MLCZ])([^MLCZ]*)/g)].map(([, op, a]) => [op, op === 'Z' ? [] : a.trim().split(/[\s,]+/).map(Number)]);
}
export function flatten(d, n = 14) {         // -> [{pts, closed}]
  const out = []; let cur, x, y;
  for (const [op, a] of parse(d)) {
    if (op === 'M') { out.push(cur = { pts: [a], closed: false }); [x, y] = a; }
    else if (op === 'L') { cur.pts.push(a); [x, y] = a; }
    else if (op === 'C') {
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; cur.pts.push([0, 1].map(k => u ** 3 * [x, y][k] + 3 * u * u * t * a[k] + 3 * u * t * t * a[2 + k] + t ** 3 * a[4 + k])); }
      [x, y] = a.slice(4);
    } else cur.closed = true;
  }
  return out;
}
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const wobble = (s, seed) => { const i = Math.floor(s), t = s - i, e = t * t * (3 - 2 * t); return hash(i + seed) * (1 - e) + hash(i + 1 + seed) * e; };

// shape: {d, width, outside, taper, vary, seed}. `outside` puts the line around a closed shape instead of centered on it.
export function ribbon(shape, texLength = 256, step = 5) {
  const xy = [], uv = [], idx = [];
  for (const { pts, closed } of flatten(shape.d)) {
    const P = pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-3);
    if (closed && Math.hypot(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]) > 1e-3) P.push(P[0]);
    const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const len = S.at(-1), N = Math.max(2, Math.round(len / step)), Q = []; let j = 1;
    for (let i = 0; i <= N; i++) { const s = len * i / N; while (j < P.length - 1 && S[j] < s) j++; const t = (s - S[j - 1]) / (S[j] - S[j - 1]); Q.push([0, 1].map(k => P[j - 1][k] + (P[j][k] - P[j - 1][k]) * t)); }
    let area = 0; for (let i = 0; i < N; i++) area += Q[i][0] * Q[i + 1][1] - Q[i + 1][0] * Q[i][1];
    const side = area > 0 ? 1 : -1, reps = closed ? Math.max(1, Math.round(len / texLength)) : len / texLength, base = xy.length / 2, waves = Math.max(1, Math.round(len / 70));
    for (let i = 0; i <= N; i++) {
      const a = closed ? Q[(i - 1 + N) % N] : Q[Math.max(0, i - 1)], b = closed ? Q[(i + 1) % N || (i === N ? 1 : 0)] : Q[Math.min(N, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l * side, ny = -(b[0] - a[0]) / l * side, t = i / N;
      const w = shape.width * (1 - (shape.vary ?? .35) * wobble((closed ? t % 1 : t) * waves, shape.seed ?? 0)) * (shape.taper ? Math.min(1, .25 + 4 * Math.min(t, 1 - t)) : 1);
      const [o, k] = shape.outside ? [w, -w * .35] : [w / 2, -w / 2];
      xy.push(Q[i][0] + nx * o, Q[i][1] + ny * o, Q[i][0] + nx * k, Q[i][1] + ny * k); uv.push(t * reps, 0, t * reps, 1);
      if (i < N) { const v = base + i * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    }
  }
  return { xy, uv, idx };
}
