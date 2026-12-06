# XFER Tune tutorial clips (cut from the owner's recording)

The six clips of the XFER Tune guide (`tune`, route `/mdlxl/tutorials/xfer-tune/`, area Animation under Tools, after XFER). Unlike the other guides, these are not recorded by a script: the owner recorded himself tuning an animation (ShareX, 1920x1008, 30 fps, 90 s, `MDLxL_ziQPjpzIJC.mp4`, 6 Dec 2026) and asked for a guide of only the parts he did well. `build.py` keeps those parts and leaves out the rest. Follows the [MDLxL tutorial design rules](../../../AGENTS.md#mdlxl-tutorial-design).

| Step | Clip | Kept from the recording | Rings |
| --- | --- | --- | --- |
| 1 | `tune-open` | 0.0-4.5 s | Tune, the result view's animation dropdown |
| 2 | `tune-limb` | 3.0-14.8 s | Right arm, Elbow, Turn, Roll, Raise |
| 3 | `tune-body` | 35.6-37.0, 40.8-44.6, 51.2-56.7 s | Chest, Tilt, Head, Lean, Tilt |
| 4 | `tune-other-arm` | 59.8-66.2, 68.3-70.8 s | Left arm, Roll, Elbow, Turn |
| 5 | `tune-motion` | 70.8-77.4 s | Motion (Left arm), Right arm, Motion |
| 6 | `tune-save` | 77.4-81.4, 86.0-88.6 s | left view, result view, Save |

Left out: hovering over the sliders, zooming and turning the camera, the Chest Lean that was set and put back, Raise going back and forth (28, 14, 28, 42), the Raise nudge on the left arm, Handles on and off, the head's second Lean/Tilt pass.

1600x934 (the window without the From / Animations list on the left and the file tabs at the bottom, scaled up so the controls read bigger), 25 fps H.264 2500k, muted loops. The recording's own cursor is kept. The standard green ring + crosshair (same drawing and size as `recorder.cjs` `s.ping`) is drawn on each control as it is introduced. The clips have no keyboard captions (only the mouse is used). The card (`tune-card.png`, 960x504, 256 colours) is the two views at 3.4 s of `tune-save`.

In Tune the animation to edit is chosen in the result view's dropdown; From and Animations only choose what Take from borrows, so the guide does not point at them.

There is only an English recording: `integrate.mjs` copies the English clips into every language folder (the site's tests expect each language to hold its own clips) and writes each language's text from `guide-text.json`, with control names from MDLxL's `src/locales/<language>.json`.

## Run

`python -I build.py [clip ...]` (MP4s and card into `dist/mdlxl/tutorials`, timings into `LPW_WORK/manifest.json`), `node integrate.mjs` (index entries, card and article in all six languages and Mordor). Registration: `tutorialSlugs` in `dist/mdlxl-routes.js`, `guideSorting` in `dist/mdlxl-tutorials.js`, `guideNames` in `tools/model-pages.mjs`, the `#tutorial-tune` selectors and `aspect-ratio:1600/934` in `dist/mdlxl-tutorials.css`, `version` in `dist/mdlxl-tutorials.js` (`20261206-xfer-tune-tutorial`), the share page `dist/mdlxl/tutorials/xfer-tune/index.html` (what `node tools/model-pages.mjs` writes), `node tools/check-project.mjs`, `node --test tools/tutorial-loading.test.mjs tools/tutorial-hotkeys.test.mjs`.

The recording shows the Handles button above the result view, which arrived after MDLxL 0.41.0.
