# Brisk shot format, draft 0.3

A shot is a folder of JSON files plus raster images. It is meant to be read, diffed and merged like source code.

```
shot.json          timing, camera, layers, animation
rigs/*.json        parts, drawings, palette, named controls
notes/*.json       review notes; never read by the renderer
changes/*.json     proposed edits, each linked to a note
raster/*           painted or scanned layers
```

## Conventions

- Frames are whole numbers starting at 1.
- Units are pixels at the shot's `size`. y points down. Angles are degrees, clockwise.
- Drawings are lists of shapes: `{d, fill}` or `{d, stroke, width}`, with an optional `clip` path. Shapes paint in order.
- `d` uses absolute SVG `M`, `L`, `C` and `Z` only, so any renderer can read it.
- Colors are palette names, or `#rrggbb` / `#rrggbbaa`.

## shot.json

`{format, title, fps, frames, size, palette, camera, layers}`

- `camera` has channels `x`, `y` (the point at the center of frame) and `zoom`.
- `layers` run back to front. `kind` is `vector`, `raster` or `rig`.
- `exposure` is `[[frame, drawing], ...]`. Each drawing holds until the next entry; `null` is blank. A rig has one exposure list per part.
- `step: 2` puts a rig on twos. The camera stays on ones.

**Channels** are a number, or keys `{f, v, ease}`. `ease` shapes the span after the key: `smooth` (default), `linear`, `in`, `out`, `hold`, or a cubic Bezier `[x1, y1, x2, y2]`.

## rigs/*.json

- `parts`: `{id, parent, at, rest, z, drawing, limits}`. `at` is the pivot in the parent's space, `rest` the rest angle, `z` the stacking order, `limits` the allowed rotation. Parents come before children.
- Part channels in a shot are `<part>.rot`, `.x`, `.y`, `.sx`, `.sy`, plus `root.x`, `root.y` and `root.rot`.
- `controls` describe the rig to people and models. `says` lists the words a note might use, `chain` the parts a solver may move, `end` the tip of the last part, and `bend` which way the joint folds.

## notes/*.json

`{format, id, author, frame, status, text, strokes, reading}`

- `strokes` are point lists in **frame space**: what the reviewer saw, camera included.
- `status` is `open`, `corrected` (someone moved the target) or `rejected`.
- `reading` says what the note means, as data. A person or a model writes it. `says` puts it in words, `ask` holds any open question, and `by` names who read it.

| `kind` | Fields | Example |
|---|---|---|
| `pose` | `layer, control, point`, optional `frame`, `also` | Kick the far leg out |
| `recolor` | `color, to` | Make the bus stop sign blue |
| `swap` | `layer, part, exposure`, optional new `drawings` | A quick blink here |
| `fade` | `color, from, to` | Start fade to black |

A new drawing can take its line from the note itself with `{fromStroke: 0}`. The stroke is smoothed to one curve and moved into the part's space.

### Notes on a video

`apps/review` writes the same note over a video, as `brisk-note/0.3`. Strokes are in video pixels. It adds:

- `track`: the `id` of the track the note is on.

- `range`: `[first, last]` frames the note applies to, or `null` if it applies to its own `frame` only. The drawing shows on all of them.
- `edited`: when it last changed, in milliseconds. When two files hold the same `id`, the later edit wins.
- `reading` is `null`. A video has no controls to name, so the LLM restates the note in words instead.

They are saved together as `notes.json`: `{format: "brisk-review/0.2", video: {name, bytes, frames, fps, width, height}, tracks, notes}`.

A track is `{id, name, color}`. It groups notes by subject (camera, character) or by person (producer, animator), and its color is the color of its drawings. A stroke has its own `color` only if it was drawn before tracks existed. When files are combined, tracks match by name.

The page still opens `brisk-review/0.1` files, which have no tracks. The spike still reads and writes `brisk-note/0.1`.

`spike/src/readings.js` turns a reading into a change. Whoever reads a note never edits the shot directly.

## changes/*.json

`{format, note, by, status, ops, miss, result}`

- A key: `{layer, channel, frame, was, to}`. Anything else: `{file, path, was, to}`, where `file` is `shot` or a rig's path, and items with an `id` are found by it.
- `null` means absent. `was` must match or the change is refused, which catches stale edits. Swapping `was` and `to` gives undo.
- `miss` is how far short a pose falls, in pixels. A large miss means the pose needs a new drawing.

## Added in 0.3

- Shot-level `fade`: `{color, amount}`, where `amount` is a channel from 0 to 1.
- A rig control's `pad`: how far the foot or hand sticks out past the last joint.

## Added in 0.2 (GPU path only)

- Shapes: `brush` draws a line with a texture, with `outside`, `taper`, `vary` and `seed`. `grain` and `grainSize` texture a fill. `feather` softens an edge. `blend` is `normal`, `multiply`, `screen`, `overlay`, `darken` or `additive`. `detail: true` keeps a shape out of joint patches.
- Rigs: `textures` names the images. A part's `patch` is the radius at its joint where outlines are hidden.
- Layers: `kind: "copy"` with `of` draws another layer again with its own transform. `matte` names the layer whose alpha cuts this one, `matteInvert` flips it, `hidden` keeps a layer from drawing itself, and `opacity` and `blend` apply to matted layers.

## Not covered yet

- Deformers and meshes
- Layer blurs and other compositing effects
- Audio, multiple shots, and more than one view per rig
- Color management
- Two notes that edit the same key, or the same part's exposure: the second is refused, not merged
- Recoloring one object when others share its palette color
