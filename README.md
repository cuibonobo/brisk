# Brisk

**Draw and write review notes on a video, and export them in a form an LLM can read.**

![A frame of animation with a producer's note in red and an animator's sketch in blue. Below it is a timeline with a track for each person.](docs/images/review.jpg)

Open a shot, stop on a frame, and draw. Brisk exports the notes with pictures and exact frame numbers, so an LLM can tell what each note is about without watching the video.

**The video never leaves your computer.** Brisk runs in your browser, has no server or account, and can't contact other sites. You choose what to export and who gets it.

## Try it

Open **https://cuibonobo.github.io/brisk/** and drop in a video. Or run it yourself, with nothing to install but Python:

```
git clone https://github.com/cuibonobo/brisk
cd brisk/apps/review
python3 -m http.server 8124      # then open http://localhost:8124
```

## What it does

- **Exact frames.** Steps by the timestamps in the file, including 23.976 fps and uneven frame rates.
- **Notes on a frame or a range.** Drawings stay up for the whole range.
- **Tracks.** Keep camera notes apart from character notes, or an animator's sketch apart from the producer's note under it.
- **Steady lines.** Smooths shaky strokes as you draw, and keeps corners sharp.
- **Combining reviews.** Add someone else's exported notes to your own.

## What you get

**Export for an LLM** saves a zip:

| File | What's in it |
|---|---|
| `notes.md` | Every note in order, with instructions for the LLM. It asks the LLM to say what it thinks each note means before acting on any |
| `frames/` | For each note: the clean frame, the frame with the drawing on it, and the frames around it |
| `notes.json` | The same notes as data, with every stroke in video pixels. See [the format](docs/FORMAT.md#notes-on-a-video) |

Exports contain stills from your video. Check your studio's rules before giving one to an outside service.

## What to expect

This is an early version.

- Tested in Chromium and Firefox. Not yet in Safari.
- Plays what your browser plays, such as H.264 MP4. ProRes needs converting first, and Brisk shows you the command.
- Notes save in your browser. Export them to keep them safe.
- Brisk doesn't call an LLM itself. You take the export to the one you use.

## Where it's going

Notes on a video can only describe a change. We're also working on an open shot format where a note can become a small, undoable edit to the scene itself. There's a working prototype in `spike/`.

- [docs/PLAN.md](docs/PLAN.md): what we're building and why
- [docs/FORMAT.md](docs/FORMAT.md): the shot and note formats
- [docs/RIVE.md](docs/RIVE.md): what we learned about Rive as the renderer

## Development

The review page is plain JavaScript with no build step. Its tests need Node and ffmpeg:

```
cd apps/review
npm install && npx playwright install chromium firefox
npm test
```

The **Publish review page** workflow updates the site when `apps/review` changes on `main`.

To run the shot prototype:

```
cd spike
python3 -m http.server 8123      # then open http://localhost:8123
```

To run its tests, leave that server running and use a second terminal. They need Node and Chrome; set `CHROME` if it isn't at `/usr/bin/google-chrome`.

```
cd spike && npm install
node tools/apply-note.mjs shots/ink-test     # compile the notes into edits
node tools/check.mjs                         # check each note changes only what it should
```

To rebuild its renderer with podman: `bash spike/gpu/build-in-podman.sh`

## License

[Apache 2.0](LICENSE). Third-party code keeps its own licenses, listed in [THIRD_PARTY.md](THIRD_PARTY.md).
