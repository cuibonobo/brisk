// Notes and the text an LLM reads. No DOM here, so it runs in tests, a browser or a server.
export const FORMAT = 'brisk-note/0.3', FILE = 'brisk-review/0.2', OLD_FILE = 'brisk-review/0.1';
export const COLORS = [['red', '#e0301e'], ['blue', '#2f6bff'], ['yellow', '#ffd21f'], ['green', '#1fa34a'], ['orange', '#ff8a1f'], ['purple', '#9b4dff'], ['pink', '#ff5fb0'], ['teal', '#13b5b1']];
const colorName = hex => COLORS.find(c => c[1] === hex)?.[0] ?? hex, newId = p => p + Math.random().toString(36).slice(2, 8), same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A track groups notes by subject or by person. Its color is the pen color.
export const firstTrack = () => ({ id: newId('t'), name: 'Notes', color: COLORS[0][1] });
export const freeColor = tracks => (COLORS.find(c => !tracks.some(t => t.color === c[1])) ?? COLORS[tracks.length % COLORS.length])[1];
export function newTrack(tracks) { let n = tracks.length + 1; while (tracks.some(t => same(t.name, `Track ${n}`))) n++; return { id: newId('t'), name: `Track ${n}`, color: freeColor(tracks) }; }

export const newNote = (frame, author, track) => ({ format: FORMAT, id: newId('n'), author: author || 'Reviewer', track, frame, range: null, status: 'open', text: '', strokes: [], reading: null, edited: Date.now() });
export const isEmpty = n => !n.text.trim() && !n.strokes.length;
export const byFrame = notes => [...notes].sort((a, b) => a.frame - b.frame);   // notes on one frame stay in the order they were made
export const inOrder = notes => byFrame(notes.filter(n => !isEmpty(n)));
export const spanOf = n => n.range ?? [n.frame, n.frame];
// A note, and its drawing, shows on every frame it applies to, and always on the one it was drawn on.
export const covers = (n, f) => f === n.frame || (f >= spanOf(n)[0] && f <= spanOf(n)[1]);
const overlap = (a, b) => covers(a, b.frame) || covers(b, a.frame);

// Frames are whole numbers from 1. times[f - 1] is when frame f starts, in seconds.
export function frameAt(times, t) {
  let a = 0, b = times.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (times[m] <= t + 1e-4) a = m; else b = m - 1; }
  return a + 1;
}
// Where to seek for a frame: a little after it starts, so rounding can't land on the one before.
// Not halfway through a long hold: with uneven frame rates, Chromium can pick the next frame there.
export function seekPoint(times, f) {
  const t = times[f - 1], next = times[f] ?? t + (f > 1 ? t - times[f - 2] : 0.02);
  return t + Math.min(next - t, 1 / 30) / 2;
}
export const fpsOf = times => times.length < 2 ? 0 : (times.length - 1) / (times.at(-1) - times[0]);
export const timecode = t => `${String(Math.floor(t / 60)).padStart(2, '0')}:${(Math.floor(t % 60 * 1000 + 1e-3) / 1000).toFixed(3).padStart(6, '0')}`;

// Ruler marks for a timeline `width` pixels wide: [{f, label}], with label '' on small ticks.
// Counts frames while labels would be at most two seconds apart, and time after that.
export function ruler(times, width, gap = 56, fine = 6) {
  const N = times.length, px = width / N, fps = fpsOf(times) || 24, step = [1, 2, 5, 10, 20, 50, 100].find(s => s * px >= gap), marks = new Map();
  if (step && (step <= 2 * fps || N <= 2 * fps)) {
    const small = [1, 2, 5, 10, 20, 50].find(s => step % s === 0 && s * px >= fine) ?? step;
    for (let f = small; f <= N; f += small) marks.set(f, f % step || (f - 1) * px < gap / 2 ? '' : String(f));
    marks.set(1, '1'); return { unit: 'Frames', marks: [...marks].map(([f, label]) => ({ f, label })) };
  }
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600], end = times[N - 1], perSec = width / (end + 1 / fps), big = steps.find(s => s * perSec >= gap) ?? 7200, small = steps.find(s => big % s === 0 && s * perSec >= fine) ?? big;
  const clock = t => { const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
  for (let t = 0; t <= end; t += small) marks.set(frameAt(times, t), t % big ? '' : clock(t));
  return { unit: 'Time', marks: [...marks].map(([f, label]) => ({ f, label })) };
}

// Puts items {id, a, b} on the fewest lines where none touch. `keep` maps ids to the line they were on, so nothing jumps while one is being dragged.
export function stack(items, keep, moving) {
  const lines = [], at = new Map(), fits = (l, i) => !(lines[l] ?? []).some(o => o.a < i.b && i.a < o.b);
  const order = [...items].sort((x, y) => (x.id === moving) - (y.id === moving) || x.a - y.a || y.b - x.b);
  for (const i of order) { let l = keep?.get(i.id) ?? 0; if (!fits(l, i)) { l = 0; while (!fits(l, i)) l++; } (lines[l] ??= []).push(i); at.set(i.id, l); }
  return at;
}

// Frames that show what happens around a note: across its range, or a few either side of a single frame.
export function contextFrames(note, count) {
  const [a, b] = spanOf(note), out = new Set();
  if (b > a) { const n = Math.min(7, b - a + 1); out.add(a - 2); for (let i = 0; i < n; i++) out.add(Math.round(a + (b - a) * i / (n - 1))); out.add(b + 2); }
  else for (const d of [-8, -4, -2, -1, 0, 1, 2, 4, 8]) out.add(note.frame + d);
  return [...out].filter(f => f >= 1 && f <= count).sort((x, y) => x - y);
}

// Checks a notes file and returns {tracks, notes}, or throws with a message for the person who opened it.
export function readNotes(data, video) {
  if (![FILE, OLD_FILE].includes(data?.format) || !Array.isArray(data.notes)) throw Error('That file doesn’t contain Brisk review notes.');
  const v = data.video ?? {}, damaged = () => Error('Part of that file is damaged, so no notes were added.');
  if (v.frames !== video.frames || v.width !== video.width || v.height !== video.height) throw Error(`Those notes are for ${v.name ?? 'another video'} (${v.frames} frames, ${v.width}×${v.height}), which doesn’t match this video.`);
  const num = Number.isFinite, frame = f => Number.isInteger(f) && f >= 1 && f <= video.frames, hex = c => /^#[0-9a-f]{6}$/i.test(c);
  // Files from before tracks: everything goes on one, and drawings keep the colors they had.
  const tracks = data.format === OLD_FILE ? [firstTrack()] : data.tracks;
  if (!Array.isArray(tracks) || !tracks.length || !tracks.every(t => typeof t?.id === 'string' && typeof t.name === 'string' && hex(t.color))) throw damaged();
  const notes = data.notes.map(n => {
    const track = data.format === OLD_FILE ? tracks[0].id : n?.track;
    const ok = typeof n?.id === 'string' && typeof n.text === 'string' && frame(n.frame) && tracks.some(t => t.id === track) && (n.range == null || (n.range.length === 2 && n.range.every(frame) && n.range[0] <= n.range[1]))
      && Array.isArray(n.strokes) && n.strokes.every(s => (s.color === undefined || hex(s.color)) && num(s.width) && Array.isArray(s.points) && s.points.length && s.points.every(p => num(p?.[0]) && num(p?.[1])));
    if (!ok) throw damaged();
    return { ...n, format: FORMAT, track, range: n.range ?? null, author: String(n.author ?? 'Reviewer'), edited: num(n.edited) ? n.edited : 0 };
  });
  return { tracks: tracks.map(({ id, name, color }) => ({ id, name, color })), notes };
}
// Tracks match by name. A new one gets another color if its own is taken. Same note id: the later edit wins.
export function merge(mine, theirs) {
  const tracks = [...mine.tracks], to = new Map();
  for (const t of theirs.tracks) {
    let m = tracks.find(o => same(o.name, t.name));
    if (!m) tracks.push(m = { ...t, id: tracks.some(o => o.id === t.id) ? newId('t') : t.id, color: tracks.some(o => o.color === t.color) ? freeColor(tracks) : t.color });
    to.set(t.id, m.id);
  }
  const by = new Map(mine.notes.map(n => [n.id, n]));
  for (const n of theirs.notes) if (!by.has(n.id) || by.get(n.id).edited < n.edited) by.set(n.id, { ...n, track: to.get(n.track) });
  return { tracks, notes: [...by.values()] };
}
export const toFile = ({ tracks, notes }, video) => ({ format: FILE, video, tracks, notes: inOrder(notes) });

export function describeStroke(s, { width: W, height: H }, trackColor) {
  const P = s.points, xs = P.map(p => p[0]), ys = P.map(p => p[1]), at = ([x, y]) => `(${Math.round(x / W * 100)}%, ${Math.round(y / H * 100)}%)`;
  const lo = [Math.min(...xs), Math.min(...ys)], hi = [Math.max(...xs), Math.max(...ys)], size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]);
  const color = colorName(s.color ?? trackColor), gap = Math.hypot(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]);
  let len = 0; for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  if (size < W * 0.01) return `${color} dot at ${at(P[0])}`;
  if (gap < size * 0.35 && len > size * 1.8) return `${color} closed shape from ${at(lo)} to ${at(hi)}`;
  return `${color} line drawn from ${at(P[0])} to ${at(P.at(-1))}`;
}

export const fileName = (i, n, kind) => `frames/${String(i + 1).padStart(2, '0')}_f${String(n.frame).padStart(4, '0')}_${kind}.jpg`;
export const togetherName = f => `frames/f${String(f).padStart(4, '0')}_together.jpg`;
// Frames that were drawn on while another note's drawing was showing. They get a picture with all of them on it.
export const sharedFrames = list => [...new Set(list.filter(n => n.strokes.length).map(n => n.frame))].filter(f => list.filter(n => covers(n, f) && n.strokes.length).length > 1);
export function toMarkdown({ tracks, notes }, video, times) {
  const list = inOrder(notes), shared = sharedFrames(list), trackOf = n => tracks.find(t => t.id === n.track), oneLine = t => t.replace(/\s+/g, ' ').trim(), used = tracks.filter(t => list.some(n => n.track === t.id)), out = [`# Review notes: ${video.name}`, '',
    `${list.length} note${list.length === 1 ? '' : 's'} on a video of ${video.frames} frames, ${+video.fps.toFixed(3)} fps, ${video.width}×${video.height}. Frames count from 1.`, '',
    '## How to read these', '',
    'A reviewer paused the video, drew on it and typed. Their words are the quoted lines. Each note comes with pictures:', '',
    '- **marked**: the frame with the drawing on it. Drawn lines have a thin white edge. They are the reviewer’s marks, not part of the art.',
    '- **clean**: the same frame without the drawing.',
    '- **context**: frames around the note in reading order, each labeled with its number. Use it for motion and timing.', '',
    `Positions here are rough: percentages of the picture, from the top left. Exact points for every drawing are in \`notes.json\`, under the same note id, in pixels of the original video (${video.width}×${video.height}). The pictures may be smaller than that.`, '',
    'A drawing can point at something, show a direction of movement, or show the shape the reviewer wants. Decide which from the words and the picture. A drawing was made on the frame in the note’s heading. If the note covers a range, it stays on screen for all of it, but it only lines up exactly with the art on that frame.', '',
    `Tracks: ${used.map(t => `${oneLine(t.name)} (${colorName(t.color)})`).join(', ')}. A track groups notes by subject, such as camera, or by who wrote them.`, '',
    ...(list.some((n, i) => list.some((m, j) => j > i && overlap(n, m))) ? ['Read notes that overlap together. One may answer another, such as an animator sketching an alternative to a producer’s note. If it isn’t clear which to follow, ask.', ''] : []),
    '## What to do first', '',
    'Before acting on any note, restate every one in a table so the reviewer can correct you:', '',
    '| Note | What (which character, part or thing) | Where | Frames | The change | Question |', '|---|---|---|---|---|---|', '',
    'Say what the note asks for and nothing more. Most notes ask for a change, but not all do, so decide that for each one. If a note doesn’t, write “none” under The change and say what you think it means. If it could mean two things, or you can’t tell what it points at, put that in Question instead of guessing. “Applies to” is the frame or frames the reviewer chose. If the words seem to cover more than that, ask.', '', '## Notes', ''];
  list.forEach((n, i) => {
    const [a, b] = spanOf(n);
    out.push(`### ${i + 1}. Frame ${n.frame} (${timecode(times[n.frame - 1])})`, '',
      n.text.trim() ? n.text.trim().split('\n').map(l => '> ' + l).join('\n') : '*No words, only a drawing.*', '',
      `- Track: ${oneLine(trackOf(n).name)}`, `- From: ${oneLine(n.author)}`, `- Applies to: ${n.range ? `frames ${a} to ${b} (${timecode(times[a - 1])} to ${timecode(times[b - 1])})` : `frame ${n.frame} (${timecode(times[n.frame - 1])})`}`,
      `- Drawing: ${n.strokes.length ? n.strokes.map(s => describeStroke(s, video, trackOf(n).color)).join('; ') : 'none'}`,
      `- Pictures: ${(n.strokes.length ? ['marked', 'clean', 'context'] : ['clean', 'context']).map(k => `[${k}](${fileName(i, n, k)})`).join(', ')}${n.strokes.length && shared.includes(n.frame) ? `, [all drawings on this frame together](${togetherName(n.frame)})` : ''}`);
    const others = list.flatMap((m, j) => m !== n && overlap(m, n) ? [`note ${j + 1} (${oneLine(trackOf(m).name)}, frame ${m.frame})`] : []); if (others.length) out.push(`- Overlaps with: ${others.join(', ')}`);
    out.push(`- Id: ${n.id}`, '');
  });
  return out.join('\n');
}
