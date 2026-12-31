// Exact frames from a video file. The file's own timestamps say when each frame starts, so nothing guesses the frame rate.
import { Input, ALL_FORMATS, BlobSource, EncodedPacketSink, CanvasSink } from '../vendor/mediabunny.min.mjs';
import { seekPoint, frameAt } from './notes.js';

// Returns when each frame starts, counted from the first one, and `start`, the first one's time in the file.
export async function frameTimes(file) {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryVideoTrack(); if (!track) throw Error('no video track');
    const seen = [];
    for await (const p of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) seen.push([p.timestamp, p.duration]);
    // Packets come in decoding order, and an edit list can hide some at the start.
    const all = seen.filter(([t, d]) => t >= -1e-6 || t + d > 1e-3).map(([t]) => Math.max(0, t)).sort((a, b) => a - b), start = all[0] ?? 0;
    return { times: all.map(t => t - start), start };
  } finally { input.dispose?.(); }
}

// Decodes frames straight from the file, for the ones a player won't show. Some files hold frames past the end the player sees.
// Slower than the player, and needs WebCodecs, so it's the second choice. Resolves to null if it can't.
export function decoder(file, times, start) {
  let input, sink; const begin = async () => { input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) }); const track = await input.getPrimaryVideoTrack(); return await track.canDecode() ? new CanvasSink(track) : null; };
  return {
    async frame(f) { try { sink ??= begin(); const got = await (await sink)?.getCanvas(start + times[f - 1] + 1e-4); return got && frameAt(times, got.timestamp - start) === f ? got.canvas : null; } catch { return null; } },
    close() { input?.dispose?.(); },
  };
}

const once = (el, good) => new Promise((ok, no) => {
  const done = f => () => { el.removeEventListener(good, yes); el.removeEventListener('error', bad); f(); };
  const yes = done(ok), bad = done(() => no(Error('This browser can’t play that video.')));
  el.addEventListener(good, yes); el.addEventListener('error', bad);
});
export async function load(el, url) { const ready = once(el, 'loadeddata'); el.src = url; el.load(); await ready; }
// `lead` is the player's own time for frame 1. See leadOf.
export async function seek(el, times, f, lead) { const done = once(el, 'seeked'); el.currentTime = lead + seekPoint(times, f); await done; }

// When a file's first frame isn't at zero, Chromium keeps the gap and Firefox closes it. Guessing wrong shows the wrong frame everywhere, so ask the player.
export async function leadOf(url, start) {
  if (start < 1e-3) return 0;
  const el = document.createElement('video'); el.muted = true; el.preload = 'auto'; if (!el.requestVideoFrameCallback) return start;
  try {
    let first = null; const each = (_, m) => { first = m.mediaTime; }; el.requestVideoFrameCallback(each); await load(el, url);
    const done = once(el, 'seeked'); el.currentTime = 1e-3; await done; for (let i = 0; i < 100 && first === null; i++) await new Promise(r => setTimeout(r, 10));
    return first === null || Math.abs(first - start) < Math.abs(first) ? start : 0;
  } finally { el.removeAttribute('src'); el.load(); }
}

// A second, hidden player for grabbing stills, so exporting doesn't move what the reviewer sees.
// Chromium can say a seek is done while the old picture is still up, so wait until it names the frame it is showing.
export async function grabber({ url, times, file, start, lead }) {
  const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.preload = 'auto';
  const direct = decoder(file, times, start); let showing = 0, open = true; const canTell = !!el.requestVideoFrameCallback;
  if (canTell) { const each = (_, m) => { showing = frameAt(times, m.mediaTime - lead); if (open) el.requestVideoFrameCallback(each); }; el.requestVideoFrameCallback(each); }
  await load(el, url);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // Returns what to copy the frame from: the player, or a canvas decoded from the file.
  async function goTo(f) {
    for (let go = 0; go < 3; go++) {
      if (go) await seek(el, times, f > 1 ? 1 : times.length, lead);   // step away, so the frame is shown afresh
      await seek(el, times, f, lead);
      if (!canTell) { await wait(150); return el; }
      // Browsers stop showing frames in background tabs, so that time doesn't count.
      for (let spent = 0; spent < 1000; document.hidden || (spent += 5)) { if (showing === f) return el; await wait(5); }
      const c = await direct.frame(f); if (c) return c;
    }
    throw Error(`Frame ${f} wouldn’t load.`);
  }
  return {
    async frame(f, maxSide) {
      const from = await goTo(f);
      const k = Math.min(1, maxSide / Math.max(el.videoWidth, el.videoHeight)), c = document.createElement('canvas');
      c.width = Math.round(el.videoWidth * k); c.height = Math.round(el.videoHeight * k);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(from, 0, 0, c.width, c.height); return c;
    },
    close() { open = false; direct.close(); el.removeAttribute('src'); el.load(); },
  };
}
