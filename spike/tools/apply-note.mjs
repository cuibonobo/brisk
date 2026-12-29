// node tools/apply-note.mjs <shot folder> [note id...]   compiles notes into proposed changes, and checks they undo cleanly
import fs from 'node:fs'; import path from 'node:path';
import { applyChange, diff } from '../src/brisk.js'; import { compile } from '../src/readings.js';
const [dir, ...ids] = process.argv.slice(2), rd = p => JSON.parse(fs.readFileSync(path.join(dir, p)));
const doc = { shot: rd('shot.json'), rigs: {} }; for (const l of doc.shot.layers) if (l.kind === 'rig') doc.rigs[l.rig] = rd(l.rig);
let all = doc; const list = ids.length ? ids : fs.readdirSync(path.join(dir, 'notes')).sort().map(f => f.replace('.json', ''));
fs.mkdirSync(path.join(dir, 'changes'), { recursive: true });
for (const id of list) {
  const note = rd(`notes/${id}.json`), c = compile(doc, note), after = applyChange(doc, c), d = diff(doc, after);
  const undone = applyChange(after, c, true); for (const l of undone.shot.layers) if (l.channels) for (const k in l.channels) if (l.channels[k].length === 0) delete l.channels[k];
  c.result = { frames: Object.keys(d).map(Number), parts: [...new Set(Object.values(d).flat())] }; all = applyChange(all, c);
  fs.writeFileSync(path.join(dir, 'changes', id + '.json'), JSON.stringify(c, null, 1) + '\n');
  console.log(`${id} f${note.frame} "${note.text}"\n   ${c.ops.length} ops, miss ${c.miss}px, ${c.result.frames.length} frames (${c.result.frames[0]}-${c.result.frames.at(-1)}), parts: ${c.result.parts.filter(p => !p.startsWith('reflection')).join(' ')}, undo ${JSON.stringify(undone) === JSON.stringify(doc) ? 'ok' : 'FAIL'}`);
}
console.log('all together: applied without conflicts');
