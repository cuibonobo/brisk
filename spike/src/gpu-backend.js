// Browser side of the GPU path: loads gpu/brisk_gpu.js and submits the same stream the native tests use.
import { GpuStream } from './gpu-stream.js';
export async function createGpuBackend(selector, w, h, samples = 0) {
  const m = await (await import('../gpu/brisk_gpu.js')).default(), S = new GpuStream();
  if (!m.ccall('pb_context', 'number', ['string'], [selector]) || !m._pb_init(samples)) throw Error('WebGL2 is not available');
  m._pb_screen(w, h, 0, 0);
  let ptr = 0, room = 0;
  const submit = words => {
    if (words.length > room) { m._free(ptr); ptr = m._malloc((room = words.length * 2) * 4); }
    m.HEAPU32.set(words, ptr >> 2);
    const bad = m._pb_submit(ptr, words.length);
    if (bad) throw Error(`command stream error at word ${bad - 1}`);
  };
  return {
    async load(shot, rigs, base) {
      const want = new Map();
      for (const r of Object.values(rigs)) for (const [n, t] of Object.entries(r.textures ?? {})) want.set(n, t.src);
      for (const l of shot.layers) if (l.kind === 'raster') for (const d of Object.values(l.drawings)) want.set(d.src, d.src);
      for (const [name, src] of want) {
        const im = new Image(); im.src = base + src; await im.decode();
        const c = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }), x = c.getContext('2d'); x.drawImage(im, 0, 0);
        const p = x.getImageData(0, 0, c.width, c.height).data;         // straight alpha; the renderer wants premultiplied
        for (let i = 0; i < p.length; i += 4) for (let k = 0; k < 3; k++) p[i + k] = Math.round(p[i + k] * p[i + 3] / 255);
        S.image(name, c.width, c.height, p);
      }
    },
    name: 'gpu',
    draw(shot, list) {                       // returns milliseconds spent writing the frame and handing it to Rive
      const a = performance.now(), w = S.frame(shot, list), b = performance.now(); submit(w);
      return [b - a, performance.now() - b];
    },
  };
}
