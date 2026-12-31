import { frameTimes, load, seek, leadOf, decoder } from './video.js';
import { buildZip, drawStrokes, openNotesFile } from './export.js';
import { smooth } from './smooth.js';
import { COLORS, firstTrack, newTrack, newNote, isEmpty, byFrame, inOrder, covers, stack, ruler, spanOf, frameAt, fpsOf, timecode, readNotes, merge, toFile } from './notes.js';

const $ = id => document.getElementById(id), vid = $('vid'), ink = $('ink');
// sel: the open note. track: where new notes and drawings go. extending: the note whose range follows the playhead. peek: a frame shown while dragging a range end.
const S = { video: null, times: [], url: null, f: 1, tracks: [], notes: [], sel: null, track: null, hidden: new Set(), extending: null, peek: null };
let cur = null, seeking = false, wanted = null, opening = 0, exporting = false, listed = '', editing = null, scrub = null;
const lines = new Map();   // track id: which line of the track each note is on
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } } };
const say = t => { $('said').textContent = t; };
const key = () => `brisk-review:${S.video.name}:${S.video.bytes}`;
const sel = () => S.notes.find(n => n.id === S.sel), trackOf = n => S.tracks.find(t => t.id === n.track), active = () => S.tracks.find(t => t.id === S.track);
const me = () => $('author').value.trim();

// ---- video
async function open(file) {
  const turn = ++opening; vid.pause(); $('problem').textContent = ''; $('fix').hidden = true; let times, start, lead, url;
  try {
    ({ times, start } = await frameTimes(file).catch(() => { throw Error('This file couldn’t be read as a video.'); }));
    if (!times.length) throw Error('This video has no frames.');
    if (turn !== opening) return;
    url = URL.createObjectURL(file); await load(vid, url);
    if (!vid.videoWidth) throw Error('This browser can’t play that video.');
    lead = await leadOf(url, start);
  } catch (e) {
    if (url) URL.revokeObjectURL(url);
    if (turn !== opening) return;
    S.video = null; show(); $('problem').textContent = `${e.message} Converting it to MP4 usually helps. With ffmpeg:`;
    $('fix').textContent = `ffmpeg -i ${JSON.stringify(file.name)} -fps_mode passthrough -c:v libx264 -crf 14 -pix_fmt yuv420p -c:a aac review.mp4`; $('fix').hidden = false; return;
  }
  if (turn !== opening) { URL.revokeObjectURL(url); return; }
  if (S.url) URL.revokeObjectURL(S.url);
  direct?.close(); direct = decoder(file, times, start); $('still').hidden = true;
  Object.assign(S, { file, url, times, start, lead, f: 1, tracks: [firstTrack()], notes: [], sel: null, extending: null, peek: null, video: { name: file.name, bytes: file.size, frames: times.length, fps: fpsOf(times), width: vid.videoWidth, height: vid.videoHeight } });
  S.hidden.clear(); editing = null; cur = scrub = null;
  try { const old = store.get(key()); if (old) Object.assign(S, readNotes(JSON.parse(old), S.video)); } catch { /* unreadable saved notes: start fresh */ }
  const was = store.get(key() + ':track'); S.track = (S.tracks.find(t => t.id === was) ?? S.tracks[0]).id;
  say(S.notes.length ? 'Your earlier notes on this video are back.' : ''); show(); go(1);
}
function show() {
  const v = S.video, on = !!v; for (const id of ['vid', 'ink', 'controls', 'out', 'new']) $(id).hidden = !on; $('drop').hidden = on;
  $('title').textContent = v?.name ?? 'Brisk review';
  if (!on) { $('info').textContent = ''; $('parked').append($('edit')); $('list').replaceChildren(); listed = ''; $('none').hidden = false; return; }
  $('info').textContent = `${v.frames} frames, ${+v.fps.toFixed(3)} fps, ${v.width}×${v.height}`;
  $('stage').style.aspectRatio = `${v.width}/${v.height}`; $('stage').style.width = `min(100%, ${74 * v.width / v.height}vh)`;
  $('line').ariaValueMax = v.frames; for (const id of ['from', 'to']) $(id).max = v.frames;
}
// Scrubbing asks for frames faster than a video can seek, so only the latest request waits.
let direct = null;
async function picture(f) {
  wanted = f; $('still').hidden = true; if (seeking) return; seeking = true; let w = f;
  try { while (wanted) { w = wanted; wanted = null; await seek(vid, S.times, w, S.lead); } } catch { /* a new file was opened */ } finally { seeking = false; }
  if (vid.requestVideoFrameCallback) check(w);
}
// If the player is still on another frame shortly after a seek, cover it with the right one, decoded from the file.
async function check(f) {
  const from = direct, moved = () => wanted || seeking || !vid.paused || from !== direct || (S.peek ?? S.f) !== f;
  for (let i = 0; i < 20; i++) { if (moved() || (last !== null && frameAt(S.times, last - S.lead) === f)) return; await new Promise(r => setTimeout(r, 20)); }
  const c = await from.frame(f); if (!c || moved()) return;
  const s = $('still'); s.width = c.width; s.height = c.height; s.getContext('2d').drawImage(c, 0, 0); s.hidden = false;
}
const clamp = f => Math.max(1, Math.min(S.video.frames, Math.round(f)));
// settle: false while the playhead is still moving, so notes don't open and close as it passes them.
function go(f, settle = true) {
  if (!S.video) return;
  if (!vid.paused) vid.pause();
  S.f = clamp(f); reach();
  if (settle && !S.extending && sel()?.frame !== S.f) { const here = inOrder(S.notes).filter(n => n.frame === S.f); S.sel = (here.find(n => n.track === S.track) ?? here[0])?.id ?? null; }
  all(); picture(S.f);
}
function stop() { if (!vid.paused) go(frameAt(S.times, shown())); }
// Firefox doesn't start frame times over when a video loops, so past the end only the player's own clock is right.
let last = null; const shown = () => last === null || last >= vid.duration ? vid.currentTime - S.lead : last - S.lead;
function tick() { if (vid.paused) return; const f = frameAt(S.times, shown()); if (f !== S.f) { S.f = f; reach(); if (S.extending) all(); else frame(); } }
if (vid.requestVideoFrameCallback) { const each = (_, m) => { last = m.mediaTime; tick(); vid.requestVideoFrameCallback(each); }; vid.requestVideoFrameCallback(each); }
else { const each = () => { tick(); requestAnimationFrame(each); }; each(); }
vid.onplay = () => { $('still').hidden = true; $('play').textContent = 'Pause'; }; vid.onpause = () => { $('play').textContent = 'Play'; };
const toggle = () => vid.paused ? vid.play().catch(() => say('This browser wouldn’t start playback.')) : stop();

// ---- notes
function add() { endExtend(); const n = newNote(S.f, me(), S.track); S.notes.push(n); S.sel = n.id; return n; }
function save(n) {
  if (n) n.edited = Date.now();
  store.set(key() + ':track', S.track);
  if (!store.set(key(), JSON.stringify(toFile(S, S.video)))) say('This browser won’t save notes. Export before you close the page.');
}
function openNote(n) { endExtend(); S.sel = n.id; go(n.frame); }
// The range follows the playhead from the note's own frame until it's ended.
function reach() { const n = S.extending && sel(); if (n) n.range = S.f === n.frame ? null : [Math.min(n.frame, S.f), Math.max(n.frame, S.f)]; }
function endExtend(keep = true) {
  if (!S.extending) return; const n = sel(); S.extending = null; if (!vid.paused) vid.pause();
  if (!keep) n.range = null; save(n); go(n.frame);
}

// ---- drawing the page
const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const dot = color => { const d = make('span', { className: 'dot' }); d.style.background = color; return d; };
const PATHS = { arrow: 'M6 3l5 5-5 5', edit: 'M4 14l-1 3 3-1L16 6l-2-2zM12 6l2 2', eye: 'M1.500 9S4.500 4 9 4s7.500 5 7.500 5-3 5-7.500 5S1.500 9 1.500 9zM9 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', shut: 'M1.500 9S4.500 4 9 4s7.500 5 7.500 5-3 5-7.500 5S1.500 9 1.500 9zM3 16L15 2' };
function icon(name) { const N = 'http://www.w3.org/2000/svg', s = document.createElementNS(N, 'svg'), p = document.createElementNS(N, 'path'); s.setAttribute('viewBox', name === 'arrow' ? '0 0 16 16' : '0 0 18 18'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PATHS[name]); s.append(p); return s; }
const pct = f => f / S.video.frames * 100 + '%';
const dark = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return r * .3 + g * .59 + b * .11 < 140; };

function frame() {
  const v = S.video; if (!v) return; const f = S.peek ?? S.f;
  $('count').textContent = `${f} / ${v.frames}  ${timecode(S.times[f - 1])}`;
  $('head').style.setProperty('--at', (f - 1) / v.frames); $('head').style.setProperty('--wide', 1 / v.frames); $('line').ariaValueNow = f;
  const r = ink.getBoundingClientRect(), d = devicePixelRatio || 1, w = Math.round(r.width * d), h = Math.round(r.height * d); if (ink.width !== w || ink.height !== h) { ink.width = w; ink.height = h; }
  const x = ink.getContext('2d'); x.clearRect(0, 0, w, h);
  for (const n of S.notes) if (covers(n, f) && !S.hidden.has(n.track)) drawStrokes(x, n.strokes, w / v.width, trackOf(n).color);
  if (cur) drawStrokes(x, [cur], w / v.width, active().color);
}
let ruled = '';
function rule() {
  const w = $('marks').clientWidth, mark = S.url + w; if (mark === ruled || !w) return; ruled = mark; const { unit, marks } = ruler(S.times, w); $('unit').textContent = unit;
  $('ruler').replaceChildren(...marks.map(({ f, label }) => {
    const e = make('i', { className: label ? 'major' : '' }), x = (f - .5) / S.video.frames * w; e.style.left = x + 'px';
    if (label) { const t = make('span', { textContent: label }); const half = label.length * 3.5 + 2; if (x < half) t.className = 'first'; else if (x > w - half) t.className = 'last'; e.append(t); } return e;
  }));
}
function timeline() {
  $('labels').replaceChildren(...S.tracks.map(t => {
    const off = S.hidden.has(t.id), row = make('div', { className: 'label' + (t.id === S.track ? ' on' : '') });
    const pick = make('button', { className: 'pick', title: `Put new notes on ${t.name}`, onclick: () => useTrack(t.id) }, dot(t.color), make('span', { textContent: t.name })); pick.setAttribute('aria-pressed', t.id === S.track);
    row.append(pick, make('button', { className: off ? 'off' : '', title: `${off ? 'Show' : 'Hide'} drawings on ${t.name}`, ariaLabel: `${off ? 'Show' : 'Hide'} drawings on ${t.name}`, onclick: () => { off ? S.hidden.delete(t.id) : S.hidden.add(t.id); all(); } }, icon(off ? 'shut' : 'eye')),
      make('button', { title: `Edit ${t.name}`, ariaLabel: `Edit ${t.name}`, onclick: () => editTrack(editing === t.id ? null : t.id) }, icon('edit')));
    return row;
  }));
  // Each range has its own line with its dot on it. Notes on one frame without a range share a dot.
  const width = $('marks').clientWidth || 1, moving = S.extending ?? scrub?.note?.id, X = f => f / S.video.frames * width, DOT = 11, LINE = 24, inside = x => Math.max(DOT, Math.min(width - DOT, x));   // dots stay whole at the edges
  rule();
  $('marks').replaceChildren(...S.tracks.map((t, i) => {
    const lane = make('div', { className: 'lane' }), items = new Map();
    for (const n of S.notes) if (n.track === t.id && (!isEmpty(n) || n.id === S.sel)) {
      // The note being extended keeps its own dot even while its range is empty.
      const id = n.range || n.id === moving ? n.id : `f${n.frame}`, [from, to] = spanOf(n), mid = inside(X(n.frame - .5)), it = items.get(id) ?? { id, notes: [], a: Math.min(mid - DOT, n.range ? X(from - 1) : mid), b: Math.max(mid + DOT, n.range ? X(to) : mid) }; it.notes.push(n); items.set(id, it);
    }
    const at = stack([...items.values()], moving ? lines.get(t.id) : null, moving); lines.set(t.id, at);
    const rows = Math.max(1, ...[...at.values()].map(l => l + 1)), h = Math.max(40, rows * LINE + 10); lane.style.height = $('labels').children[i].style.height = h + 'px';
    for (const { id, notes } of items.values()) {
      const n = notes.find(n => n.id === S.sel) ?? notes[0], on = n.id === S.sel, top = (h - rows * LINE) / 2 + at.get(id) * LINE + 'px', words = n.text.trim().split('\n')[0].slice(0, 80) || 'Drawing only';
      const put = (cls, left) => { const e = make('div', { className: cls + (on ? ' sel' : '') }); e.style.left = left; e.style.top = top; e.dataset.note = n.id; lane.append(e); return e; };
      if (n.range) {
        const [from, to] = n.range, e = put('span', pct(from - 1)); e.style.width = pct(to - from + 1); e.style.color = t.color; e.title = `Frames ${from}–${to}: ${words}`;
        if (on && !S.extending) { put('grip', pct(from - 1)).dataset.end = 0; put('grip', pct(to)).dataset.end = 1; }
      }
      const e = put('flag', inside(X(n.frame - .5)) + 'px'); e.style.background = t.color; e.style.color = dark(t.color) ? '#fff' : '#1d2b33';
      if (notes.length > 1) { e.textContent = notes.length; e.title = `${notes.length} notes on frame ${n.frame}. Click to go through them.`; } else e.title = `Note on frame ${n.frame}: ${words}`;
    }
    return lane;
  }));
}
const frames = n => { const [a, b] = spanOf(n); return b > a ? `${a}–${b}` : `${a}`; };
// The open note's text lives in one form that moves into its row. The list is rebuilt only when it must be, so typing keeps its place.
function list() {
  const rows = byFrame(S.notes.filter(n => !isEmpty(n) || n.id === S.sel)), mark = JSON.stringify([S.sel, rows.map(n => [n.id, n.frame, n.id === S.sel ? '' : n.text, trackOf(n).color, trackOf(n).name])]);
  $('none').hidden = rows.length > 0;
  if (mark !== listed) {
    listed = mark; const at = document.activeElement, inside = $('edit').contains(at); $('parked').append($('edit'));   // waits here while no note is open
    $('list').replaceChildren(...rows.map(n => {
      const on = n.id === S.sel, b = make('button', { type: 'button', className: 'row', onclick: () => { if (on) { endExtend(); S.sel = null; all(); } else openNote(n); } }, dot(trackOf(n).color), make('span', { className: 'fr' }), make('span', { className: 'txt', textContent: on ? '' : n.text.trim().split('\n')[0] || 'Drawing only' }), icon('arrow'));
      b.setAttribute('aria-expanded', on); b.title = trackOf(n).name; const li = make('li', { className: on ? 'sel' : '' }, b); li.dataset.note = n.id; if (on) li.append($('edit')); return li;
    }));
    if (inside && sel()) at.focus(); $('list').querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  }
  for (const li of $('list').children) { const n = S.notes.find(m => m.id === li.dataset.note); li.querySelector('.fr').textContent = (n.id === S.sel ? n.range ? 'Frames ' : 'Frame ' : '') + frames(n); }
}
const grow = () => { const t = $('text'); t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
function all(keepRange) {
  if (!S.video) return;
  if (S.notes.some(n => isEmpty(n) && n.id !== S.sel)) S.notes = S.notes.filter(n => !isEmpty(n) || n.id === S.sel);
  frame(); timeline(); list(); const n = sel(), t = active();
  $('pen').replaceChildren(dot(t.color), `Drawing on ${t.name}`); $('new').textContent = `New note on frame ${S.f}`; $('new').disabled = !!S.extending;
  $('export').disabled = !inOrder(S.notes).length || exporting; $('undo').disabled = !n?.strokes.length || n.track !== S.track;
  $('extending').hidden = !S.extending; if (S.extending) $('reach').textContent = n.range ? `This note covers frames ${n.range[0]} to ${n.range[1]}` : 'Move to the other end of the range';
  const tr = S.tracks.find(t => t.id === editing); $('trackedit').hidden = !tr;
  if (tr) {
    if (document.activeElement !== $('trackname')) $('trackname').value = tr.name;
    for (const b of $('swatches').children) b.setAttribute('aria-pressed', b.value === tr.color);
    const used = S.notes.some(n => n.track === tr.id); $('deltrack').disabled = used || S.tracks.length < 2; $('deltrack').title = used ? 'Move or delete its notes first' : '';
  }
  if (!n) return;
  if ($('text').value !== n.text) $('text').value = n.text; grow();
  if (!keepRange && !['from', 'to'].includes(document.activeElement.id)) { $('from').value = n.range?.[0] ?? ''; $('to').value = n.range?.[1] ?? ''; }
  $('extend').textContent = n.range ? 'Clear range' : 'Extend to…'; for (const id of ['extend', 'from', 'to']) $(id).disabled = !!S.extending;
  $('by').textContent = n.author === (me() || 'Reviewer') ? '' : `From ${n.author}`; $('moveto').hidden = S.tracks.length < 2;
  $('track').replaceChildren(...S.tracks.map(t => make('option', { value: t.id, textContent: t.name, selected: t.id === n.track })));
  $('elsewhere').textContent = n.track === S.track ? '' : `If you draw now, it starts a new note on ${t.name}.`;
}

// ---- the open note
$('new').onclick = () => { stop(); add(); all(); $('text').focus(); };
$('text').onfocus = () => { if (!vid.paused && !S.extending) { vid.pause(); go(sel().frame); } };
$('text').oninput = () => { const n = sel(); if (!n) return; n.text = $('text').value; save(n); all(); };
$('edit').onsubmit = e => e.preventDefault();
// An empty side of the range means the note's own frame.
$('from').onchange = $('to').onchange = () => {
  const n = sel(); if (!n) return; const at = id => { const v = parseInt($(id).value, 10); return Number.isNaN(v) ? null : clamp(v); };
  const a = at('from'), b = at('to'); n.range = a === null && b === null ? null : [a ?? Math.min(n.frame, b), b ?? Math.max(n.frame, a)].sort((x, y) => x - y);
  save(n); all(true);   // focus is between boxes here, so leave them alone
};
// Filled in once the reviewer leaves both boxes, so a number never changes under their cursor.
$('from').onblur = $('to').onblur = () => setTimeout(() => { if (S.video && !['from', 'to'].includes(document.activeElement.id)) all(); });
$('extend').onclick = () => { const n = sel(); stop(); if (n.range) { n.range = null; save(n); all(); } else { S.extending = n.id; all(); $('line').focus(); } };
$('end').onclick = () => endExtend(); $('cancel').onclick = () => endExtend(false);
$('track').onchange = () => { const n = sel(); n.track = $('track').value; save(n); all(); };
$('del').onclick = () => { S.extending = null; S.notes = S.notes.filter(n => n.id !== S.sel); S.sel = null; save(); go(S.f); };
const undo = () => { const n = sel(); if (n?.strokes.length && n.track === S.track) { n.strokes.pop(); save(n); all(); } }; $('undo').onclick = undo;

// ---- tracks
function useTrack(id) {
  S.track = id; store.set(key() + ':track', id);
  if (!S.extending && sel()?.track !== id) { const n = inOrder(S.notes).find(n => n.frame === S.f && n.track === id); if (n) S.sel = n.id; } all();
}
function editTrack(id) { editing = id; all(); if (id) { $('trackname').value = S.tracks.find(t => t.id === id).name; $('trackname').focus(); $('trackname').select(); } }
$('addtrack').onclick = () => { const t = newTrack(S.tracks); S.tracks.push(t); useTrack(t.id); save(); editTrack(t.id); };
$('trackname').oninput = () => { const v = $('trackname').value.trim(); if (v) { S.tracks.find(t => t.id === editing).name = v; save(); all(); } };
$('trackedit').onsubmit = e => { e.preventDefault(); $('trackname').blur(); editTrack(null); };
$('deltrack').onclick = () => { S.tracks = S.tracks.filter(t => t.id !== editing); editing = null; S.track = active()?.id ?? S.tracks[0].id; save(); all(); };
$('swatches').append(...COLORS.map(([name, c]) => make('button', { type: 'button', value: c, title: name, ariaLabel: name, onclick: () => { S.tracks.find(t => t.id === editing).color = c; save(); all(); } }, dot(c))));

// ---- drawing on the picture
const at = e => { const r = ink.getBoundingClientRect(), v = S.video; return [(e.clientX - r.left) / r.width * v.width, (e.clientY - r.top) / r.height * v.height].map(n => +n.toFixed(1)); };
ink.onpointerdown = e => {
  if (e.button || cur || S.extending) return; stop(); S.hidden.delete(S.track); ink.setPointerCapture(e.pointerId);
  cur = { width: +(Math.max(S.video.width, S.video.height) * 0.005).toFixed(1), points: [at(e)] }; cur.raw = cur.points; frame();
};
ink.onpointermove = e => {
  if (!cur) return; const unit = S.video.width / ink.getBoundingClientRect().width, more = e.getCoalescedEvents?.() ?? [];
  for (const m of more.length ? more : [e]) { const p = at(m), q = cur.raw.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) > unit / 2) cur.raw.push(p); }
  cur.points = smooth(cur.raw, unit); frame();   // smoothed as it's drawn, so the line doesn't change when the pen lifts
};
// A drawing joins the open note only if that note is on the selected track. Otherwise it starts its own, so sketching over someone's note leaves theirs alone.
ink.onpointerup = ink.onpointercancel = () => { if (!cur) return; const { raw, ...s } = cur, o = sel(), n = o && o.frame === S.f && o.track === S.track ? o : add(); cur = null; n.strokes.push(s); save(n); all(); };

// ---- timeline
const line = $('line'), under = e => { const r = $('marks').getBoundingClientRect(); return (e.clientX - r.left) / r.width * S.video.frames; };
line.onpointerdown = e => {
  if (e.button) return; const n = S.notes.find(n => n.id === e.target.dataset.note), end = e.target.dataset.end; stop();
  if (n && end !== undefined) { scrub = { note: n, end: +end, off: under(e) - (+end ? n.range[1] : n.range[0] - 1) }; line.setPointerCapture(e.pointerId); return; }
  if (n && !S.extending && e.target.classList.contains('flag')) {   // a dot with several notes steps through them
    const here = n.range ? [n] : inOrder(S.notes).filter(m => m.track === n.track && m.frame === n.frame && !m.range), i = here.findIndex(m => m.id === S.sel); openNote(here[(i + 1) % here.length] ?? n); return;
  }
  if (n && !S.extending) { scrub = { bar: n, x: e.clientX }; line.setPointerCapture(e.pointerId); return; }   // a click opens the note, a drag scrubs
  scrub = {}; line.setPointerCapture(e.pointerId); go(Math.floor(under(e)) + 1, false);
};
line.onpointermove = e => {
  if (!scrub || (scrub.bar && Math.abs(e.clientX - scrub.x) < 4)) return; if (!scrub.note) { scrub = {}; go(Math.floor(under(e)) + 1, false); return; }
  const r = scrub.note.range; if (!r) return;
  const u = under(e) - scrub.off; r[scrub.end] = scrub.end ? Math.max(r[0], clamp(u)) : Math.min(r[1], clamp(u + 1)); S.peek = r[scrub.end]; picture(S.peek); all();
};
line.onpointerup = line.onpointercancel = () => { if (!scrub) return; const { note, bar } = scrub; scrub = null; S.peek = null; if (bar) { openNote(bar); return; } if (note) save(note); go(S.f); };
$('play').onclick = toggle; $('prev').onclick = () => { stop(); go(S.f - 1); }; $('next').onclick = () => { stop(); go(S.f + 1); };
addEventListener('keydown', e => {
  if (!S.video || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (S.extending && (e.key === 'Escape' || (e.key === 'Enter' && e.target.id !== 'cancel'))) { e.preventDefault(); endExtend(e.key === 'Enter'); return; }
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (step) { e.preventDefault(); stop(); go(S.f + step * (e.shiftKey ? 10 : 1)); } else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); }
  else if (e.key.toLowerCase() === 'n' && !S.extending) { e.preventDefault(); $('new').click(); }
});
addEventListener('resize', () => all(true));

// ---- files
const pick = id => { $(id).value = ''; $(id).click(); };
$('choose').onclick = $('other').onclick = () => pick('videofile'); $('import').onclick = () => pick('notesfile');
$('videofile').onchange = e => e.target.files[0] && open(e.target.files[0]); $('notesfile').onchange = e => e.target.files[0] && addNotes(e.target.files[0]);
async function addNotes(file) {
  try { const got = readNotes(await openNotesFile(file), S.video); endExtend(); Object.assign(S, merge(S, got)); save(); go(S.f); say(`Added notes from ${file.name}.`); } catch (e) { say(e.message); }
}
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) S.video && /\.(json|zip)$/i.test(f.name) ? addNotes(f) : open(f); });
$('author').value = store.get('brisk-review:author') ?? ''; $('author').onchange = () => {
  store.set('brisk-review:author', me());
  if (me() && S.video) { for (const n of S.notes) if (n.author === 'Reviewer') n.author = me(); save(); all(); }   // notes written before the name was
};
$('export').onclick = async () => {
  endExtend(); exporting = true; all(); const { video, file, url, times, start, lead } = S, missing = new Set(), { tracks, notes } = structuredClone({ tracks: S.tracks, notes: S.notes });
  try {
    const blob = await buildZip({ tracks, notes, video, source: { file, url, times, start, lead }, missing, onProgress: (i, n) => say(`Saving note ${i} of ${n}…`) }), a = make('a', { href: URL.createObjectURL(blob), download: video.name.replace(/\.[^.]+$/, '') + '-notes.zip' });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); say('Exported. Give the LLM the zip, or unzip it and start with notes.md.' + (missing.size ? ` Frame${missing.size > 1 ? 's' : ''} ${[...missing].join(', ')} wouldn’t load, so ${missing.size > 1 ? 'they’re' : 'it’s'} left out of the nearby-frames pictures.` : ''));
  } catch (e) { say(`The export failed: ${e.message}`); } finally { exporting = false; all(); }
};
window.brisk = { S, go, open };   // for tests and the console
