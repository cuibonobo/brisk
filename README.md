# Brisk

Draw and write review notes on animation, in a form an LLM can read. Today that works on any video. On a shot in Brisk's own format, a note can also become a small, undoable edit to the scene file.

- **[docs/PLAN.md](docs/PLAN.md)**: what to build, in what order, and why
- **[docs/FORMAT.md](docs/FORMAT.md)**: the shot format, draft 0.3
- **[docs/RIVE.md](docs/RIVE.md)**: what we learned about Rive as the renderer
- **apps/review/**: the video review page. Start here
- **spike/**: the shot format prototype. Reference code, not the foundation of the app

## Review a video

```
cd apps/review
python3 -m http.server 8124      # open http://localhost:8124
```

Drop in a video, draw and type, and use tracks to keep subjects or people apart. Then press **Export for an LLM**. The zip has `notes.md` to read first, stills with and without the drawings, nearby frames, and `notes.json`. The video never leaves your computer.

To run its tests (needs Node and ffmpeg): `npm install && npx playwright install chromium firefox && npm test`

## Run the shot format prototype

```
cd spike
python3 -m http.server 8123      # open http://localhost:8123
```

To run its tests, leave the server running and use a second terminal (needs Node and Chrome; set `CHROME` if it isn't at `/usr/bin/google-chrome`):

```
cd spike && npm install
node tools/apply-note.mjs shots/ink-test     # compile the notes into edits
node tools/check.mjs                         # check each note changes only what it should
```

To rebuild the renderer with podman: `bash spike/gpu/build-in-podman.sh`

## Share it

The review page is at https://cuibonobo.github.io/brisk/. The **Publish review page** workflow updates it whenever `apps/review` changes on `main`. The page is public, but videos opened in it stay on each person's computer.
