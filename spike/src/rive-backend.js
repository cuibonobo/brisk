// Fallback for browsers without WebGL2: Rive's Canvas2D build, with a simplified look (plain outlines, no grain,
// soft edges, mattes or reflections). src/gpu-backend.js is the real one.
// It uses the Canvas2D build, because the published WebGL2 build does not expose paths or paints
// (checked in 2.61.0). A GPU backend needs the same two methods: load() and draw().
import { mul, inv } from './brisk.js';
const URL_ = 'https://cdn.jsdelivr.net/npm/@rive-app/canvas-advanced-single@2.60.0/canvas_advanced_single.mjs';

export async function createBackend(canvas) {
  const rive = await (await import(URL_)).default({ locateFile: f => f });
  const ctx = canvas.getContext('2d'), r = new rive.CanvasRenderer(canvas), paths = new Map(), paints = new Map(), images = new Map();
  const argb = c => { const h = c.slice(1); return (parseInt(h.slice(6) || 'ff', 16) << 24 | parseInt(h.slice(0, 6), 16)) >>> 0; };

  function path(d) {                         // absolute M, L, C and Z only
    let p = paths.get(d);
    if (p) return p;
    p = rive.renderFactory.makeRenderPath();
    for (const [, op, args] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
      const n = args.trim().split(/[\s,]+/).map(Number);
      op === 'M' ? p.moveTo(...n) : op === 'L' ? p.lineTo(...n) : op === 'C' ? p.cubicTo(...n) : p.close();
    }
    paths.set(d, p);
    return p;
  }
  function paint(color, width) {
    const k = color + '|' + (width ?? '');
    let q = paints.get(k);
    if (q) return q;
    q = rive.renderFactory.makeRenderPaint();
    q.color(argb(color)); q.blendMode(rive.BlendMode.srcOver);
    if (width) { q.style(rive.RenderPaintStyle.stroke); q.thickness(width); q.cap(rive.StrokeCap.round); q.join(rive.StrokeJoin.round); }
    else q.style(rive.RenderPaintStyle.fill);
    paints.set(k, q);
    return q;
  }
  const begin = () => r.beginFrame(false);      // registers the renderer; without it, draws never appear
  const flush = () => { r.flush(); rive.resolveAnimationFrame(); };   // draws are queued until resolved
  const circle = r => `M${r} 0C${r} ${r * .5523} ${r * .5523} ${r} 0 ${r}C${-r * .5523} ${r} ${-r} ${r * .5523} ${-r} 0C${-r} ${-r * .5523} ${-r * .5523} ${-r} 0 ${-r}C${r * .5523} ${-r} ${r} ${-r * .5523} ${r} 0Z`;
  function shapes(list, palette) {
    for (const s of list) if (!s.feather) {
      const c = s.fill ?? s.stroke, q = paint(palette?.[c] ?? c, s.stroke && s.width * (s.outside ? 1.7 : s.brush ? .8 : 1));
      if (s.clip) { r.save(); r.clipPath(path(s.clip)); }
      r.drawPath(path(s.d), q);
      if (s.clip) r.restore();
    }
  }
  return {
    name: 'canvas',
    async load(shot, rigs, base) {
      for (const L of shot.layers) if (L.kind === 'raster') for (const d of Object.values(L.drawings)) {
        const im = new Image(); im.src = base + d.src; await im.decode(); images.set(d.src, im);
      }
    },
    draw(shot, all) {
      const t0 = performance.now(), skip = new Set(shot.layers.filter(l => l.hidden || l.matte).map(l => l.id)), list = all.filter(it => !skip.has(it.layer));
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); begin();
      for (const it of list) {
        if (it.image) {                      // raster and vector layers interleave in stacking order
          flush(); ctx.save(); ctx.setTransform(...it.m);
          ctx.drawImage(images.get(it.image.src), ...it.image.at, ...it.image.size); ctx.restore(); begin();
          continue;
        }
        r.save(); r.transform(...it.m); shapes(it.shapes, it.palette); r.restore();
        for (const p of it.patches ?? []) for (const g of p.fills) {
          r.save(); r.transform(...p.m); r.clipPath(path(circle(p.r))); r.transform(...mul(inv(p.m), g.m));
          shapes(g.shapes.filter(s => s.fill && !s.detail), it.palette); r.restore();
        }
      }
      flush();
      return [0, performance.now() - t0];
    },
  };
}
