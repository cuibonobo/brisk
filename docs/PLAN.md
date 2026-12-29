# Starting plan

## The idea

**Notes come first, and they work on anything.** A note is a frame, some words and some strokes. It can sit on a video or on a Brisk shot. On a video, an LLM reads it and explains what to change. On a Brisk shot, it can also become an exact edit.

We start with video because our collaborators asked for it: their shots are due now, and video is what they have. Their notes also tell us which fixes the format must handle first.

**On a Brisk shot,** review notes on 2D animation should change only what they are about. The scene file is the source of truth. A note is read into a small piece of data, ordinary code turns that into an edit, and a person approves it. The background, camera and other frames stay untouched because nothing edited them.

**First users:** our collaborators, reviewing video of the shots they are working on today. Later, animators and directors with rigged (cut-out) shots.

**Not the goal yet:** replacing Harmony. We start with review, which studios can try without changing how they work.

## What the spike proved

| Question | Answer |
|---|---|
| Can Rive draw our own format? | Yes, through a small C++ binding of ours. Its published web package can't |
| Does it look good enough? | Yes: textured outlines, grain, hidden joints and soft mattes, all from vectors |
| Is it fast enough? | 120 to 140 fps at 1080p on a GeForce 2070 SUPER, Firefox, 144 Hz. One character, one machine |
| Can a note change only its target? | Yes. Six notes, checked on sampled frames |
| Are notes just poses? | No. Of five test notes, one was a pose. The others were a color, a blink, a mouth change and a fade |

**Not proven**

- That an LLM can act on notes exported from a video. Nobody has tried it on a real shot yet.
- That a model can read notes reliably. Claude read five in a chat, and nobody has scored the readings.
- That a real production shot fits the format. Our only shot was made for the spike.
- Speed on Macs, weak laptops, at 4K or with crowds.

## Decisions

| Area | Choice | Why |
|---|---|---|
| First platform | **Web app** | Friends open a link. No installers or security warnings |
| Desktop | **Electron**, from the same code | Same browser engine on every system, so frames look alike |
| Renderer | **Rive**, behind our own interface | Proven in the spike, MIT licensed, replaceable |
| Language | **TypeScript**, built with Vite | The spike's core is small plain JavaScript and ports easily |
| UI | React or Svelte, whichever you know better | Nothing here depends on it |
| Tests | Vitest for the core, Playwright for pixels | The spike's pixel check caught real bugs |
| Model | Any provider, behind one function | It returns a reading and never edits the shot |

**Why not Tauri?** It is smaller, but on Linux it draws through WebKitGTK. [Its docs](https://v2.tauri.app/develop/debug/linux-graphics/) warn of blank windows and rendering problems, most often on NVIDIA. That is our development machine, and drawing is the whole product.

## Rules worth keeping

1. **Readings, not edits.** A person or model writes what a note means. Our code makes the change.
2. **Every edit records what it replaced.** That gives undo and catches conflicts.
3. **Notes are never baked in.** They are a separate layer.
4. **The core has no drawing code.** It runs in tests, a browser or a server.
5. **Only one package knows about Rive.**
6. **When a rig can't do it, say so.** That is the handoff to a new drawing.
7. **Videos under review stay on the reviewer's computer.** The review page can't contact other servers. People choose what to export and where to send it.

## Layout

```
packages/core      format, evaluation, edits, solver, readings   (from spike/src/brisk.js, readings.js)
packages/render    Rive binding, brushes, frame export           (from spike/src/gpu-*.js, brush.js, spike/gpu)
apps/review        notes on a video; plain JavaScript, no build step (exists now)
apps/web           the review player for Brisk shots; takes over apps/review's notes and drawing
apps/desktop       Electron shell around apps/web
shots/             sample shots, also used as test data
spike/             the prototype, frozen; delete once everything has moved
```

## Milestones

Each one ends with something to show friends.

### 1. Notes on a video
`apps/review`: open a video, step through exact frames, draw and type notes, give them a frame range, sort them into named tracks, and export a zip an LLM can read. The export asks the LLM to restate every note before acting, so the reviewer can correct it.

**Built:** all of the above, tested in Chromium and Firefox. **Not built:** bringing the LLM's restatement back into the page.

**Done when:** a collaborator has reviewed a real shot with it, and the LLM's restatement was right often enough that they'd use it again.

### 2. Close the loop on video
Decide this from what collaborators do with the export. Likely pieces: show the LLM's reading beside each note to approve or correct, and compare a new version of the video with the old one, flagging changes outside the noted frames and area.

**Done when:** a note goes from drawn to fixed to checked without leaving the tools they already use.

*The rest waits until people are using milestone 1. Let their notes set the order.*

### 3. Foundation for the format
Set up the workspace, port the core to TypeScript, and run its tests on every push. Validate files against a schema, and give the format a version with migrations.

**Done when:** the new code renders the sample shot the same as the spike, and a push updates a shared link.

### 4. Review player for Brisk shots
Open a shot, scrub, draw and type notes, mark them done, and compare before and after. Save and open one `.zip` per shot, since Firefox and Safari can't open folders directly.

**Done when:** a friend can review a shot and send notes back without your help.

### 5. Desktop app
The same player in Electron, with real folders, files that reload when they change, and offline use. Build for Windows, macOS and Linux on GitHub.

**Done when:** a friend on each system has installed it and opened a shot.

### 6. A real shot
Import one rigged Harmony shot: drawings, timing, pegs, pivots and drawing swaps. Flatten what we can't represent to images, and list what was flattened.

**Done when:** an animator agrees the imported shot matches the original.

### 7. Notes become edits
Send the frame, strokes, text and the rig's control names. Get back a reading or a question. The person approves, corrects or rejects it.

**Done when:** it beats a target you set in advance on at least 50 real notes it hasn't seen. Score right target, right frame and right kind of change separately.

### 8. Posing
Drag rig controls, edit keys, then pose the rig from a rough drawing.

**Later:** deformers, layer effects, audio, multiple shots, clean-up of rough drawings, turnarounds.

## Biggest risks

| Risk | Test it early by |
|---|---|
| What happens after the LLM reads the notes is unclear | Asking each collaborator who acts on them: an animator, a video generator, or an agent in their software |
| Real rigs don't fit the format | Getting one Harmony shot before milestone 3 and listing every feature it uses |
| Deformers are needed sooner than planned | Asking friends how many of their rigs depend on them |
| Models misread messy notes | Collecting real notes from the first review session on |
| Slow on artists' machines | Asking each friend to press **Measure speed** and send the result |
| Studio art can't go to an outside model | Keeping note reading optional, and asking studios what they allow |
| Scope | Refusing format work until milestone 1 is in use, and drawing tools until milestone 8 |

## Sharing with friends

**Now:** send people https://cuibonobo.github.io/brisk/. The page is public, but the videos people open in it aren't uploaded. Ask them to press **Export for an LLM** and, if they're allowed to share it, send you the zip. It contains stills from their shot.

The shot prototype isn't published. Run it locally (see the README).

**Desktop builds:** Electron's docs say [macOS and Windows both block unsigned apps](https://www.electronjs.org/docs/latest/tutorial/code-signing) until the user clicks through several steps. Fine for a few friends with instructions. For more people, budget for Apple's yearly developer membership and Windows signing. Linux doesn't need it.

**Ask them:**
1. Show me the last note you got that was annoying to fix. Could you draw it on the video?
2. What happens after the LLM reads it? Who or what makes the change?
3. Which fixes would you trust, and which would you redo by hand?
4. What would stop you using this on a real shot?
5. What do your rigs use that this one doesn't?

## First tasks

1. Try `apps/review` on one real video from a collaborator, and give the zip to the LLM they use.
2. Share the review page link.
3. Collect real notes and the LLM's restatements. Record which it got right.
4. Ask what happens after the LLM reads the notes, and shape the export to suit.
5. Pick milestone 2's first piece from what they say.

**When format work starts again (milestone 3 on):**

1. Get speed results from an Apple silicon Mac and the weakest laptop you can find.
2. Ask for one real Harmony shot you're allowed to use, and 20 real notes.
3. Set up the workspace, tests and automatic checks.
4. Port `brisk.js` and `readings.js` to TypeScript, with tests for undo, conflicts and the solver.
5. Write the schema and the first migration.
6. Port the renderer package and turn the spike's pixel check into a test.
7. Build the player shell: open, scrub, play.
8. Add drawn notes, saving and loading.
9. Report the textured-fill smear to Rive (see [RIVE.md](RIVE.md)).

## Known shortcuts in the spike

- `recolor` changes a palette color everywhere it is used, not one object.
- Two notes on the same key, or the same part's drawing swaps, conflict instead of merging.
- The solver handles two-bone limbs only.
- Limbs, outlines and the joint-hiding circle are tuned to one character.
- Everything a frame needs is rebuilt each time. Unchanged layers could be cached.

## Yours to decide

- **Trademark check for "Brisk".** A quick search found no animation or review tool with this name, but it is a common word already used by other products. Search trademarks, domains and package names before going public.
- **License, and public or private.** An open format needs at least a public spec. The app can be decided separately.
- **Who it's for first:** small studios, freelancers or your own productions. That sets which importer and which notes matter most.
