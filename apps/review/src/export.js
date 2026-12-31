// Builds the zip: notes.md to read first, notes.json with exact data, and stills for each note.
import { zip, unzip, strToU8, strFromU8 } from '../vendor/fflate.mjs';
import { grabber } from './video.js';
import { inOrder, covers, contextFrames, toFile, toMarkdown, fileName, togetherName, sharedFrames } from './notes.js';

export function drawStrokes(x, strokes, scale, trackColor) {
  x.save(); x.scale(scale, scale); x.lineCap = x.lineJoin = 'round';
  for (const s of strokes) {
    const P = s.points, path = new Path2D(); path.moveTo(...P[0]);
    for (let i = 1; i < P.length - 1; i++) path.quadraticCurveTo(...P[i], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2);
    path.lineTo(...P.at(-1));   // a single tap becomes a round dot
    x.strokeStyle = '#ffffff'; x.lineWidth = s.width * 1.6; x.stroke(path); x.strokeStyle = s.color ?? trackColor; x.lineWidth = s.width; x.stroke(path);
  }
  x.restore();
}
const jpg = async c => new Uint8Array(await (await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('A still could not be saved.')), 'image/jpeg', 0.92))).arrayBuffer());

async function contextSheet(grab, note, count, missing) {
  const frames = [], shots = [];
  // These only show what's around the note, so one that won't load is left out rather than stopping the export.
  for (const f of contextFrames(note, count)) try { shots.push(await grab.frame(f, 512)); frames.push(f); } catch { missing.add(f); }
  const { width: w, height: h } = shots[0], cols = Math.min(3, shots.length), gap = 8, bar = 30, c = document.createElement('canvas');
  c.width = cols * (w + gap) + gap; c.height = Math.ceil(shots.length / cols) * (h + bar + gap) + gap;
  const x = c.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, c.width, c.height); x.font = '600 20px system-ui, sans-serif'; x.textBaseline = 'middle';
  shots.forEach((s, i) => {
    const X = gap + i % cols * (w + gap), Y = gap + Math.floor(i / cols) * (h + bar + gap), here = frames[i] === note.frame;
    x.fillStyle = here ? '#ffd21f' : '#fff'; x.fillText(`Frame ${frames[i]}${here ? ' (note)' : ''}`, X + 4, Y + bar / 2, w - 8); x.drawImage(s, X, Y + bar);
  });
  return c;
}
export async function buildZip({ tracks, notes, video, source, missing = new Set(), onProgress = () => {} }) {
  const list = inOrder(notes), colorOf = n => tracks.find(t => t.id === n.track).color, files = { 'notes.md': strToU8(toMarkdown({ tracks, notes }, video, source.times)), 'notes.json': strToU8(JSON.stringify(toFile({ tracks, notes }, video), null, 1)) }, grab = await grabber(source);
  try {
    for (const [i, n] of list.entries()) {
      onProgress(i + 1, list.length);
      const c = await grab.frame(n.frame, 1920); files[fileName(i, n, 'clean')] = await jpg(c);
      if (n.strokes.length) { drawStrokes(c.getContext('2d'), n.strokes, c.width / video.width, colorOf(n)); files[fileName(i, n, 'marked')] = await jpg(c); }
      files[fileName(i, n, 'context')] = await jpg(await contextSheet(grab, n, video.frames, missing));
    }
    for (const f of sharedFrames(list)) {
      const c = await grab.frame(f, 1920); for (const n of list) if (covers(n, f)) drawStrokes(c.getContext('2d'), n.strokes, c.width / video.width, colorOf(n));
      files[togetherName(f)] = await jpg(c);
    }
  } finally { grab.close(); }
  return new Blob([await new Promise((ok, no) => zip(files, { level: 0 }, (e, d) => e ? no(e) : ok(d)))], { type: 'application/zip' });
}
// Accepts a notes.json or a whole exported zip.
export async function openNotesFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()); let text;
  try {
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
      const got = await new Promise((ok, no) => unzip(bytes, { filter: f => f.name.endsWith('notes.json') && f.originalSize < 5e7 }, (e, d) => e ? no(e) : ok(d)));
      text = strFromU8(Object.values(got)[0]);
    } else text = strFromU8(bytes);
    return JSON.parse(text);
  } catch { throw Error('That file doesn’t contain Brisk review notes.'); }
}
