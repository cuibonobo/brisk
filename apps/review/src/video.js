// Exact frames from a video file. The file's own timestamps say when each frame starts, so nothing guesses the frame rate.
import { Input, ALL_FORMATS, BlobSource, EncodedPacketSink } from '../vendor/mediabunny.min.mjs';
import { seekPoint, frameAt } from './notes.js';

export async function frameTimes(file) {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryVideoTrack(); if (!track) throw Error('no video track');
    const seen = [];
    for await (const p of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) seen.push([p.timestamp, p.duration]);
    // Packets come in decoding order, and an edit list can hide some at the start.
    return seen.filter(([t, d]) => t >= -1e-6 || t + d > 1e-3).map(([t]) => Math.max(0, t)).sort((a, b) => a - b);
  } finally { input.dispose?.(); }
}

const once = (el, good) => new Promise((ok, no) => {
  const done = f => () => { el.removeEventListener(good, yes); el.removeEventListener('error', bad); f(); };
  const yes = done(ok), bad = done(() => no(Error('This browser can’t play that video.')));
  el.addEventListener(good, yes); el.addEventListener('error', bad);
});
export async function load(el, url) { const ready = once(el, 'loadeddata'); el.src = url; el.load(); await ready; }
export async function seek(el, times, f) { const done = once(el, 'seeked'); el.currentTime = seekPoint(times, f); await done; }

// A second, hidden player for grabbing stills, so exporting doesn't move what the reviewer sees.
// Chromium can say a seek is done while the old picture is still up, so wait until it names the frame it is showing.
export async function grabber(url, times) {
  const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.preload = 'auto';
  let showing = 0, open = true; const canTell = !!el.requestVideoFrameCallback;
  if (canTell) { const each = (_, m) => { showing = frameAt(times, m.mediaTime); if (open) el.requestVideoFrameCallback(each); }; el.requestVideoFrameCallback(each); }
  await load(el, url);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function goTo(f) {
    for (let go = 0; go < 3; go++) {
      if (go) await seek(el, times, f > 1 ? 1 : times.length);   // step away, so the frame is shown afresh
      await seek(el, times, f);
      if (!canTell) { await wait(150); return; }
      // Browsers stop showing frames in background tabs, so that time doesn't count.
      for (let spent = 0; spent < 1500; document.hidden || (spent += 5)) { if (showing === f) return; await wait(5); }
    }
    throw Error(`Frame ${f} wouldn’t load.`);
  }
  return {
    async frame(f, maxSide) {
      await goTo(f);
      const k = Math.min(1, maxSide / Math.max(el.videoWidth, el.videoHeight)), c = document.createElement('canvas');
      c.width = Math.round(el.videoWidth * k); c.height = Math.round(el.videoHeight * k);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(el, 0, 0, c.width, c.height); return c;
    },
    close() { open = false; el.removeAttribute('src'); el.load(); },
  };
}
