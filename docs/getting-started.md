# Getting started

## Install

You need Node 20 or newer, `ffmpeg` on your PATH (`brew install ffmpeg`, `winget install Gyan.FFmpeg`, `sudo apt install ffmpeg`) and Chrome,
Chromium or Edge. If the browser is not in a standard location, set `CHROME_PATH`.
Linux and Windows are checked by CI on every change, macOS on the development machine before it; [Windows](#windows) has its own notes below.

**In a folder of your own.** vithree is not on the npm registry yet, but it installs from GitHub into any project:

```bash
mkdir my-videos && cd my-videos
npm init -y                             # without a package.json here, npm installs into a parent folder that has one
npm install github:dogukanerguner/vithree
npx vithree new my-film                 # films/my-film.json (add --template product-launch for an ad)
npx vithree render my-film              # out/my-film.mp4
```

There, films live in `films/*.json` (with `films/music`, `films/assets`, `films/voices`), code compositions in
`compositions/*.js`, and every `npm run <command> -- <options>` on this page becomes `npx vithree <command> <options>`.

**Or a checkout**, with all the example films:

```bash
git clone --depth 1 https://github.com/dogukanerguner/vithree && cd vithree
npm install
npm run dev
```

## Your first film

1. `npx vithree new my-film` writes `films/my-film.json`: a cast of two and five steps. Change the names, the lines and the `set`.
2. `npx vithree info my-film` lists what happens when. A mistake is named with its step and the word that works.
3. `npx vithree still my-film` draws one frame from the middle, `npx vithree sheet my-film` the whole film in one picture.
4. `npx vithree lint my-film` looks for what you missed: a hidden face, text that is hard to read, a walk that slides.
5. `npx vithree render my-film` makes the video (`--scale 0.5` for a quick draft). Use `render my-film --changed` from the start on a long film: from the second time on
   it draws only the frames that differ, as long as the film keeps its length.

Write things the way they come to you: `"mia": "Hello there!"`, `"kind": "bear"` and `"set": "cafe"` are understood, and `info` shows
how each was read. `npx vithree info my-film --fix` writes the full forms into the file
([the list](screenplay.md#short-forms)). Ready for more: [cast, actions, shots and sets](screenplay.md), [ads](promo.md).

### Windows

CI runs the whole test suite, a render and the installed-package flow on `windows-latest` (Windows Server, no GPU, so
with `VITHREE_GL=software`). This is the setup it checks:

- **Node 22** and **ffmpeg** from Chocolatey: `choco install ffmpeg` (the gyan.dev build; `winget install Gyan.FFmpeg`
  gets a build from the same source, but CI does not use winget). `ffmpeg` must be on the `PATH`: open a new terminal
  after installing and try `ffmpeg -version`.
- **Chrome** is found by itself in `Program Files`, `Program Files (x86)` and `%LOCALAPPDATA%`. Without Chrome,
  **Microsoft Edge** (it comes with Windows) is used and renders the same way. For a browser somewhere else:

  ```powershell
  $env:CHROME_PATH = "D:\Tools\chrome-win\chrome.exe"     # cmd.exe: set CHROME_PATH=D:\Tools\chrome-win\chrome.exe
  ```

- **The commands on this page work as written** in PowerShell 7, Windows PowerShell 5.1, `cmd.exe` and Git Bash,
  including the `--` between npm's options and vithree's:

  ```powershell
  npm run render catch -- --scale 0.5 --frames 60-119
  npm run still catch -- --frame 30,90 --out "out/catch-%d.png"
  $env:VITHREE_GL = "software"; npm run render catch        # on a machine without a GPU
  ```

  Inside a batch file (`.bat`), `%d` has to be written `%%d`.
- The repository checks out with LF line endings on every system (`.gitattributes`), whatever git's `core.autocrlf` says.

CI cannot check a Windows graphics card (ANGLE's D3D11 backend, which is what you get without `VITHREE_GL=software`):
[reports are welcome](https://github.com/dogukanerguner/vithree/issues/5).

## The studio

```bash
npm run dev
```

Open the printed URL. The studio and the renderer call the same `render(frame)` function, so what you scrub is what you get.
Preview resolution is selectable — the picture is the same at every scale, only sharper.

**Pick a film.** The button next to the logo (or `/`, or `⌘K` / `Ctrl+K`) opens a searchable list grouped as
Films (screenplays), Ads, Templates and Code. The studio reopens the film you had last. A film whose JSON has a
mistake is listed under *Needs fixing*; opening it shows the message (`Screenplay, step 4: unknown action "fly" …`)
instead of a blank picture.

**The timeline** under the player is drawn from what the film declares:

- a screenplay gets one block per step (labelled with who says or does what), a row of shots (`wide`, `close:mia`, …),
  a row of lines and title cards, yellow diamonds for `mark`s, and a row of scenes when the film has several;
- an ad gets one block per scene (`hero`, `feature`, `cta`, …);
- a code composition gets a ruler with second ticks.

Click a block to jump to its first frame. Drag the ruler (or a shot, a line, an ad's scene) to scrub. Hover a block for its full text,
start time and frame range. The block under the playhead stays highlighted while the film plays.
Zoom a long film with `+` / `−` (or `Ctrl`/`⌘` + wheel); `0` fits it again.

**Keyboard**

| Key | Does |
| --- | --- |
| `space` | play / pause (with audio) |
| `←` `→` | one frame back / forward |
| `shift` + `←` `→` | one second back / forward |
| `↑` `↓` or `[` `]` | previous / next step (scene in an ad; one second in a code composition) |
| `home` `end` | first / last frame |
| `L` | loop the current step: play repeats it until you press `L` again. Jump to another step and the loop follows |
| `S` | save the current frame as a PNG (at the preview resolution; use `npm run still` for full size) |
| `+` `−` `0` | zoom the timeline in / out / fit |
| `E` | open / close the JSON editor |
| `⌘Z` / `Ctrl+Z` | undo the last edit: typed, clicked or dragged. `⇧⌘Z` (or `Ctrl+Y`) redoes it |
| `/` or `⌘K` | search compositions, or start a new film |
| `?` | show the shortcuts |

**Live reload keeps your place.** Save a film JSON or a composition file and the studio rebuilds the film without
reloading the page: same film, same frame, same loop, and it keeps playing if it was playing. The film and frame are
also in the address bar (`?comp=catch&frame=120`), so a link opens exactly that frame and a browser refresh loses nothing.

**Drag to edit a screenplay.** You can retime and restage a film without reading its JSON. The handles appear on
screenplay films from your `films/` folder; the JSON editor does not have to be open.

- **How long a step lasts.** Drag the right edge of a step on the timeline. The end snaps to frames; while you drag,
  the block stretches, everything after it slides along, and the tip shows the new length, the frame it ends on and
  how much longer or shorter the film gets. Releasing writes the step's `"for"`. A screenplay step lasts as long as
  its longest action unless it has a `for`, so this is the one field that sets its length; a `for` shorter than a
  line lets the next step start while the line is still being spoken. Hold `Alt` to write `"gap"` instead: the pause
  after the step, which leaves the step itself as long as its actions.
- **The order of steps.** Drag a step sideways and drop it between two others. A yellow marker shows where it will
  land and the tip shows its new place and start time. A step moves within its own scene.
- **Where a character stands.** Pause, click a character in the picture (a ring appears under it with its `[x, z]`),
  and drag it on the ground. A dashed ring stays where it was, a yellow one follows the pointer with the new
  `[x, z]`, snapped to 0.1 (hold `Shift` for 0.5). Releasing writes the place that decides where it stands *in the
  step under the playhead*: the `to` of its latest `walk` or `run` up to that step, or, if it has not moved yet, its
  `at` (the scene's own `cast` entry when it has one, otherwise the film's `cast`, where `at` is added if missing).
  The label says which one before you let go. A prop lying on the ground moves the same way; a prop that is held,
  thrown or dropped follows its holder and cannot be dragged.
- `Esc` cancels a drag. `⌘Z` / `Ctrl+Z` undoes it, also when the editor is closed.

Every drag is one small edit of the file's text: only that value changes, the rest keeps its formatting and key
order. It is saved straight away and the preview rebuilds on the same frame. Dragging is off, with the reason shown
in the tip, while the JSON does not parse, has unsaved changes or a screenplay mistake, and during playback (stage).
Ads, bundled templates and code compositions have no handles: hovering a block or the picture says so. For an ad,
edit the JSON; for a code composition, its file.

**Edit the film in the browser.** Press `E` (or the `{ } edit` button): the JSON of the open film appears beside the
player, with line numbers and colours. What you type is written back to `films/<name>.json` — exactly as you typed it,
nothing is reformatted — and the preview rebuilds on the same frame.

- **Saving.** `⌘S` / `Ctrl+S` writes the file. With *auto-save* ticked (the default) it is also written a moment after
  you stop typing. A file that does not parse is never written: the line and column of the mistake are shown instead.
  A mistake in the screenplay itself (`Screenplay, step 4: unknown action "fly" …`) is pinned to the lines of that step.
- **Following the film.** The lines of the step under the playhead are highlighted, and clicking a block in the timeline
  scrolls the editor to it. The other way round, putting the cursor in another step moves the preview to that step.
- **Completion.** Typing a `"` offers what fits there: step options and cast names as keys, actions, shots (and after
  `close:` the cast), kinds, sets, moods, templates, scene types… with a line about each. `Ctrl+Space` opens the list
  anywhere, `Enter` or `Tab` accepts, `Esc` closes. The line under the editor describes the field the cursor is in;
  hovering a key does the same. All of it comes from `docs/screenplay.schema.json` and `docs/promo.schema.json`.
- **Quick edits.** *Add step* (a line, a walk, a shot change, a title, a chapter card, a narrator line), *Duplicate*,
  *Delete* and *↑ ↓* work on the step the cursor or the playhead is in; in an ad they work on the scene, carousel item or
  tour step. They change only that part of the text, and `⌘Z` undoes them.
- **Format** rewrites the file with two-space indentation, keeping each step on one line.
- **Typing.** Brackets and quotes close themselves, `Tab` / `Shift+Tab` indent, `Enter` keeps the indentation.
  While the cursor is in the editor the player's shortcuts are off; `Esc` hands the keyboard back to the player.
- **New film.** The picker (`/`) has a *New film* button: give it a name and choose a blank screenplay or one of the ad
  templates. It creates `films/<name>.json` and opens it; an existing file is never overwritten.

Bundled templates and code compositions (`.js`) are read-only here: a template is a starting point for *New film*, and a
code composition shows its path. In a window narrower than about 980 px the editor sits under the player; drag its edge
to resize it.

The editor writes through the dev server, and only there: the endpoint exists in `npm run dev`, accepts requests from
the studio page alone, and can only write `*.json` files directly inside your project's `films/` folder.

## Your first composition

Create `src/compositions/my-film.js`:

```js
import * as THREE from 'three';
import { defineComposition, track, Easing } from 'vithree';

export default defineComposition({
  id: 'my-film',
  width: 1920, height: 1080, fps: 30,
  durationInFrames: 150,

  setup({ renderer, width, height }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#101428');
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 1, 7);

    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.6, 48, 32), new THREE.MeshStandardMaterial({ color: '#ff7eb6' }));
    scene.add(ball, new THREE.HemisphereLight('#ffffff', '#223', 2));

    const y = track([[0, 3], [40, 0, Easing.inQuad], [70, 1.4, Easing.outQuad], [100, 0, Easing.inQuad]]);

    return {
      render({ frame }) {
        ball.position.y = y(frame);
        renderer.render(scene, camera);
      },
    };
  },
});
```

Every `name.js` or `name/index.js` in `src/compositions` is registered automatically.
`npm run new my-film -- --blank` makes an empty composition like the one above, `-- --code` a screenplay written in JavaScript
(`src/compositions/my-film/index.js`). Without either, `new` writes a screenplay in `films/my-film.json`, or an ad with
`-- --template product-launch` for an ad. For a video of your own site or app, start it and run
`npm run new launch -- --template website-launch --from http://localhost:3000`; `npm run capture <url>` only takes the
pictures ([a video for your own site or app](promo.md#a-video-for-your-own-site-or-app)).

## Render

```bash
npm run render my-film                       # out/my-film.mp4
npm run render my-film -- --scale 0.5        # quick half-resolution draft
npm run render my-film -- --scale 2          # 4K: a 1920×1080 film comes out at 3840×2160
npm run render my-film -- --frames 40-100    # only part of it (no audio)
npm run still  my-film                       # one PNG from the middle of the film
npm run still  my-film -- --frame 70         # a frame you choose: out/my-film-70.png
npm run still  my-film -- --frame 0,60,120 --out "out/my-film-%d.png"
npm run info   my-film                       # length; for a screenplay, every step with its time and frames
npm run sheet  my-film                       # the whole film in one picture: out/my-film-sheet.png
npm run list                                 # every film, template and composition: id, kind, size, length
```

`npx vithree <command> --help` prints the options of one command with an example. Each cell of `sheet` is labelled with its time, frame
and step or scene (`--no-labels` leaves the labels out).

### When a film has a mistake

Every command checks the film before it draws anything. A field that does not exist, a wrong word and a wrong type are errors, at every
level of the file, with the place and the nearest name that would work:

```
✖ films/launch.json: Promo, scene 3: unknown field "subtitle" (did you mean "title"? allowed: type, for, …)
✖ films/hello.json: line 7, column 24: not valid JSON. …
✖ No film or composition is called "helo". Did you mean "hello"? `vithree list` shows all 52.
```

The options of `render`, `still`, `sheet`, `lint` and `info` are checked the same way, before Chrome opens: a misspelt option, a value
that cannot work and a frame outside the film stop the command with one line that says what to write.

```
✖ render: there is no option --sclae (did you mean --scale?); vithree render --help lists them
✖ --frames 50-10: the first frame comes after the last; did you mean 10-50?
✖ still: --frame 900 is outside the film: it has 731 frames, 0 to 730
```

`--frames` that runs past the end stops at the last frame of the film, and one number (`--frames 90`) draws that frame alone.

A code composition is checked when it opens: a `width`, `height`, `fps` or `durationInFrames` that cannot be drawn (0 frames, a
frame rate of 0) and a `setup()` that returns no `render` function are errors that name the field. An error thrown while a frame is
drawn says which frame: `✖ intro: frame 12: Cannot read properties of undefined (reading 'position')`.

Only the film you ask for is read, so a mistake in another file does not get in the way; `vithree list` names the files that have one.

`render <film> --format all` makes every format the film lists in `"formats"` (`out/<film>.mp4`, `out/<film>-reel.mp4`, …), and
`render a b c` makes several films; each one is rendered by itself, the later formats start from the first one's build cache.
With `--out`, write `%s` where the name goes (`--out "dist/%s.mp4"`).

`render <film> --captions` also writes the spoken lines and the narration as `out/<film>.srt`, with the times they have in the video:
the captions file that YouTube, Instagram and LinkedIn ask for. `--captions vtt` writes WebVTT (speakers as `<v NAME>` voice tags),
`--captions both` writes the two. Long lines are split into pages of two rows. `info <film> --captions` writes the file without
rendering. To keep the picture clean when the platform shows the captions, set `"subtitles": false` in the film.

`render <film> --subtitles off` draws a screenplay without its subtitles; the lines are still spoken. Use it for footage that goes into
another edit which brings its own captions (the same as `"subtitles": false` in the film, without changing the file).

Other options of `render`: `--out <file>`, `--concurrency <tabs>` (default: 1 to 4, from the measured cost of a frame), `--stall <seconds>` (default 180: when no frame arrives for that long the render stops and names the frame it waits for, instead of waiting for ever; `0` turns it off), `--crf <n>` (default 19), `--preset <x264 preset>` (default `faster`: measured on a 1080p film it is a third quicker than `medium` at the same file size and 0.2 dB less; `--preset slow` for the last bit of quality)

Other kinds of file: `--as webm` (VP9 and Opus, for the web), `--as mov` (ProRes 422 HQ with uncompressed sound, for an editing program; large),
`--as gif` (no sound, 15 frames a second and 720 wide unless `--fps` or `--scale` says otherwise). The end of `--out` chooses too:
`--out out/teaser.gif`. `--crf` for `webm` is 30 by default. `--changed` and `--splice` work on mp4 files only.

### A transparent background

A code composition with `alpha: true` keeps what the scene does not cover see-through: a title, a lower third, a logo or a
product to lay over other footage. Leave `scene.background` unset.

```js
export default defineComposition({
  id: 'lower-third', width: 1920, height: 1080, fps: 30, durationInFrames: 120, alpha: true,
  setup({ renderer, width, height }) { /* … */ },
});
```

```bash
npm run render lower-third                   # out/lower-third.webm: VP9 with alpha, for the web and for streaming tools
npm run render lower-third -- --as mov       # ProRes 4444, for an editing program
npm run still  lower-third -- --frame 40     # a PNG with alpha
```

- mp4 and gif cannot hold transparency, so `--as mp4` is an error that says which kinds can.
- The files carry straight alpha: a half-transparent surface keeps its full colour and an alpha of one half.
- A `Stage` carries the transparency through its whole chain. Glow from bloom becomes half-transparent light around the
  subject, depth of field softens the edge, `fade` fades the picture out to nothing instead of to black, and grain stays
  off the empty parts. `--motion-blur` works too.
- Light that is added, such as a glow, cannot be exact in an alpha channel: over a dark picture it looks as rendered, over a
  white one it reads as a soft tint. Keep bloom low for graphics that go over bright footage.
- The studio shows a checkerboard behind a transparent film, and `info` says the film is transparent.
- An ad takes it too: `"background": "transparent"` leaves the background out and keeps the product, the text and the logo
  ([docs/promo.md](promo.md#a-transparent-background)). A screenplay with `"background": "transparent"` has no set: the cast
  keeps its light and its shadows ([docs/screenplay.md](screenplay.md#no-set-a-transparent-background)).

Motion blur: `--motion-blur` draws 8 moments for every frame and averages the ones inside the shutter angle (`--shutter 180`: half the
frame time, as a film camera does), so a run, a whip pan or a fast camera move smears instead of stepping. `--motion-blur 16` is smoother,
`--shutter 360` blurs more. The shutter opens at the frame and closes before the next one, so a cut stays a clean cut. The render takes as
many times longer as there are moments; use it for the final file, not for drafts. It does not work with `--changed` or `--splice`.
and `--debug`.

### Lint

```bash
npm run lint my-film                         # several names are fine: npm run lint a b c
npm run lint my-film -- --format reel        # the second size of a film (the same as lint my-film-reel)
npm run lint my-film -- --json               # for a script or an agent
npm run lint my-film -- --every 0.5 --strict # look twice a second; warnings also fail
npm run lint my-film -- --motion             # draw every frame too, and save 12 frames in a row for each motion problem
```

```
bad-occluded: 2 errors, 6 warnings (27 frames looked at, 11.2 s)
  ✖ step 2 · 2.0 s · frame 60  [occluded]
      mia's face is 100% hidden behind "bolt" in the close:mia shot
      → look from another side ("shot": { "type": "close", "on": "mia", "az": 30 }) or move bolt
```

It draws small frames (the middle of every step or scene, and one a second) and measures them. A long film is sampled more thinly, about 180
frames in all, and the report says so; `--every 1` looks at every second anyway. The sound of a
cartoon over two minutes is left out as well: `npm run audio <id> -- --report` checks it. The exit code is 1 when there is
an error, 0 when there are only warnings.

| Group | Codes |
| --- | --- |
| Light | `blown-out` (the screen of a phone, laptop or browser does not count: a white app is not a burnt frame), `too-dark`, `low-contrast`, `burnt-skin` (a hard bright strip from a low sun on a face) |
| Framing (screenplays) | `out-of-frame` (also somebody a `wide` has no room for in a narrow format), `cropped`, `occluded` (the face, or most of the body of somebody who acts or walks; also a hanging lamp in front of the head), `facing-away` (in a `close`, or while speaking, eating, laughing or clapping in any other shot), `foreground` (a tree of the set stands in front of the camera), `too-small`, `camera-inside`, `intersect` (a character walks through or stands inside another one, a seat, a prop or a tree; two who hug do not count), `bystander-cut` (somebody the shot does not name is half in the picture), `prop-over-face` (a cup or food hides the face of whoever drinks or eats) |
| Motion (screenplays) | `pop` (a hand, a head, a body or a prop jumps in one frame), `foot-slide`, `camera-jerk` (the camera changes speed in one frame, the shot is under half a second, or it is cut in the middle of a fast move), `jump-cut` (a cut to nearly the same view), `line-cross` (two who talk swap sides of the screen), `penetration` (a hand or a prop goes through a body), `prop-in-air` (a prop travels with no hand on it during a hand-over), `lip-sync` (an open mouth with no line, a closed one during a line), `stare` (seven seconds without a blink), `flicker` (the brightness jumps inside a shot), `shimmer` (leaves, fur or a fine pattern crawls) |
| Text | `text-contrast`, `name-tag-contrast` (the speaker's name in a subtitle), `text-safe-area`, `text-under-ui` (vertical videos: the strips where Reels, TikTok and Shorts draw their own interface), `text-too-small`, `text-orphan` (one word alone on the last line), `text-over-face`, `text-over-sign` (a title without its band over a menu board or a blackboard), `text-overlap` (with other text, a button, the logo or the progress bar), `subtitle-too-long`, `subtitle-hidden`, `subtitle-late`, `subtitle-too-fast` |
| Ads | `text-over-product` (also on the light stage), `device-back` (a phone or laptop turns its blank back to the camera), `product-out-of-frame`, `screenshot-shape` (a picture that is cropped on its device, with the size to use), `label-cut` (the name on a bottle runs past its edge or the edge of the frame), `part-cut` (a `detail` scene shows less than 80 % of its part), `target-out-of-frame` (the place a cursor clicks, a highlight or a callout target of a `demo` is off the frame), `logo-contrast` (a logo that disappears into the background) |
| Story | `uneaten` (somebody eats, but the food lies out of reach and stays whole) |
| Timing and sound | `line-too-long`, `line-cut`, `missing-recording`, `stale-recording`, `dead-air`, `first-frame`, `silent`, `no-audio` (a note) |
| Render | `impure` (a frame is drawn differently the second time: the picture depends on which frame was drawn before it), `gpu` (the graphics card refused a draw call, so a part of the picture is missing), `not-finite` (a shader divides by zero or takes the root of a negative number: single pixels turn white or black and the glow spreads them) |

The motion checks read the pose of every character and the camera in **every** frame, without drawing: they cost well under a second
and are always on. `flicker` and `shimmer` need pixels, so three frames of up to 14 shots are drawn. `--motion` draws all frames for
them and writes a strip for each motion problem, twelve consecutive frames with the bad one outlined in red, to
`out/<film>-motion/`: open it to see what a single still cannot show.

`impure` is the check behind the first rule for code compositions: `render(ctx)` must be a pure function of `ctx.frame`. Up to
twelve of the sampled frames, among them the ones where two scenes cross, are drawn again, each right after a frame it did not
follow the first time, and compared pixel by pixel with the first time. A render spreads the frames
over several tabs and `--changed` draws only some of them, so a frame that remembers the one before it gives a video that differs
from run to run. In your own composition the cause is `Math.random()`, a clock, or a value kept between frames. In a JSON film it
is a fault in vithree: please report it with the film.

Framing and line checks need to know who is in the shot, so they work on screenplays. Text checks see `textPlane`, `textLetters`
and `Subtitles`; text you draw on your own canvas or build as 3D letters is not checked. `still` prints one line when the frame is
badly burnt or dark.

### One film, many videos

Write `{{name}}` where a value goes, and its default in `"vars"`. The file is still a complete film: it renders with the defaults.

```json
{
  "vars": { "name": "friend", "city": "town", "hold": 1.2, "color": "#ff9ec2" },
  "cast": { "mia": { "kind": "critter", "color": "{{color}}", "at": [0, 0] } },
  "script": [
    { "shot": "wide", "title": "Hi {{name}}!", "for": "{{hold}}" },
    { "shot": "close:mia", "mia": ["say", "Welcome to {{city}}, {{name}}!"] }
  ]
}
```

```bash
npx vithree render welcome --set name=Ada --set "city=New York"   # one version → out/welcome.mp4
npx vithree render welcome --vars ada.json                        # the same from a file: { "name": "Ada", "city": "New York" }
npx vithree render welcome --data people.csv                      # one video per row → out/welcome-ada.mp4, out/welcome-bo.mp4, …
npx vithree still  welcome --set name=Ada --frame 40              # look at one version first; info, sheet and lint take --set too
```

- A place inside a text becomes text (`"Hi {{name}}!"`). A value that is nothing but a place keeps its kind: `"for": "{{hold}}"` is a
  number, `"accessories": "{{extras}}"` can be a list. What comes from the command line or a CSV file is turned into the kind of the default.
- A long value does not break the picture: a title that would shrink until it cannot be read is split into balanced rows (a long
  name, a long sentence in a vertical video), and its letters still arrive before it fades. `lint <film> --data people.csv` checks
  every row before you render them all, and `still <film> --data people.csv --frame 40` draws one frame per row.
- `--data` takes a CSV file (the first row names the columns; commas, semicolons or tabs) or a JSON list of objects. Columns the film
  does not use are ignored, an empty cell keeps the default and an empty row is skipped. The file name comes from the `id`, `slug` or
  `name` column, or the first one; `--out "dist/%s.mp4"` chooses where they go. `--set` next to `--data` gives every row the same value.
- Before the first video, one line says how the columns meet the film when they do not match exactly:
  `▸ --data people.csv: fills {{name}}; {{city}} keeps its default; column "town" is not in the film`. When no column is a place
  of the film (a misspelt header), it is a warning: every video would be the same.
- A `{{place}}` without a value, and a `--set` name the film does not have, are errors that name the nearest word.
- `info <film>` lists the values a film takes and their defaults (`--json` for tools: `vars.defaults`).
- A list is rendered in one sitting: the browser and the server are started once and every video joins them, so a short video costs
  about half of what it costs alone (eight five-second greetings: 16 s on a laptop). `--jobs 3` makes three at the same time
  (the same eight: 13 s). A long film already uses the whole graphics card by itself; leave that at one.
- A list that stopped half-way (a row with a mistake, a closed laptop) goes on where it was: `render <film> --data people.csv --resume`
  skips every video that was made from the same film file, the same values and the same options and is still on the disk, and makes
  the rest. Change a row and only that video is made again; change the film, a picture or a sound in `films/`, or a composition
  written as code, and all of them are. The record is `out/.vithree-batch.json`.
- Ctrl+C stops a render cleanly: the browser and the encoder are closed, no half-written file is left (an earlier video with the same
  name stays as it was), and the last line says what was made: `■ stopped: 3 of 8 videos made; the same command with --resume makes the other 5`.
- Works in screenplays and ads alike, with every other option: `--format all`, `--captions`, `--encoder hardware`.
- Voices are synthesized for every version. A recording (`vithree voice`) was spoken for one text: `info` warns when it no longer matches its line.

### Render only what changed

```bash
npm run render my-film -- --changed                              # finds the frames itself
npm run render my-film -- --splice out/my-film.mp4 --frames 600-660   # you name them (0-based; a list is fine: 10-40,90-120)
```

Both draw the changed range, widened to the nearest keyframes, and copy the rest of the mp4 without encoding it again. The sound is
made again in full, so it stays in sync; `--audio keep` leaves the old track in place with `--splice`.

- `--changed` needs one full render made with `--changed`. That render stores a fingerprint of every frame next to the mp4 (a hidden
  `.frames.json` file). Later runs draw every frame at quarter size to compare, so they help most in films that are slow to draw at
  full size. A change too faint to see at quarter size can be missed; render in full before you publish.
- `--splice` believes you: a frame that changed outside your range stays old.
- Size, frame rate and length must be the same as in the mp4. If the length changed, `--splice` stops with an error and `--changed`
  renders the whole film.

### Render speed

Frames are drawn in one or more browser tabs, read back as raw pixels and streamed to `ffmpeg` over a local socket; nothing is
written to disk in between. `--debug` prints where the time went: start-up, tab warm-up, rendering, and how long the
encoder kept the frame queue waiting.

- Set-up is remembered. The first `still`, `sheet`, `lint` or `render` of a film builds its people, animals, room light,
  camera placements, exposure and sound and stores them in `node_modules/.cache/vithree/`; the next run reads them back, so opening a
  realistic film takes about a third of the time (a still of `late-for-tea`: 17 s the first time, 5 s after; `the-guest`: 9 s, then 4). The picture is the
  same, byte for byte. Only the parts you changed are built again, and a new version of vithree starts a fresh cache.
  `--no-cache` (or `VITHREE_CACHE=off`) builds everything again; deleting the folder is always safe.
  `VITHREE_CACHE_DIR=<folder>` puts it somewhere else, for example a folder your CI keeps between runs. It stays under 1 GB:
  the films you have not opened for the longest time go first.
  Shots and exposures are kept per scene: after an edit, only the scene you touched is solved again.
  A film without a cache of its own starts from the cache of its other format (`<id>-reel` from `<id>`) or of the film
  you opened last: the same person, animal or room is not built twice.
  The sound is kept with the version of every sound file it uses (recorded lines, music): change a file and it is mixed again.
  `--debug` on `still`, `lint` and `render` prints where the set-up time went and what came from the cache
  (`shots 24 read, 17 built`); `lint --debug` also says how long each part of the check took.
- At full size the x264 encoder is usually the limit, so a faster machine or `--preset faster` helps more than tabs do.
- `--encoder hardware` hands the encoding to the graphics card (VideoToolbox on a Mac, NVENC, Quick Sync or AMF elsewhere).
  The processor is then free for drawing: `the-guest` at 1080p takes 18 s instead of 29, `catch` 7 s instead of 9. The file
  is about the same size and a little less faithful (SSIM 0.984 against the x264 file), so use it while you work and for
  quick turnarounds; leave it out for the master. `--crf` still sets the quality. It makes mp4 only and does not work with
  `--changed` or `--splice`. If ffmpeg has no working hardware encoder, the render says so and uses x264.
  `--preset` and `--crf` change the file; everything else leaves the pixels alone.
- `--scale 0.5` is the quick draft: a quarter of the pixels and about twice the frame rate.
- The number of tabs is chosen for you, 1 to 4: the first tab warms up, times two frames and starts drawing; the others join
  when they are ready. One Chrome has one GPU process that serves all tabs in turn, and one tab already prepares the next frame while
  the GPU draws this one. So most films get a single tab: a second one only helps when the JavaScript of a frame takes longer than its
  drawing and its encoding. `--concurrency 3` sets the number by hand; on a film that is heavy on the GPU more tabs are slower
  (`the-guest` in 4K: 11 frames a second with one tab, 8 with two).
- The soundtrack is synthesized once, in the first tab, and handed to the others.
- A forest is limited by the GPU and by the encoder (leaves are hard to compress). It draws only what the camera and the light see, at the
  same pixels; `"quality": "draft"` is the faster, coarser version for writing.
- Short films are dominated by warm-up (loading the film, compiling shaders, the soundtrack), not by drawing.
- `VITHREE_FEED=stdin` sends frames to ffmpeg through its stdin instead of a local TCP socket. It is the automatic
  fallback when ffmpeg was built without network support, and a little slower.

The soundtrack is measured (EBU R128) and brought to −14 LUFS, the level streaming and social platforms play at,
with a limiter holding true peaks under −1 dB. `--loudness -16` picks another target, `--loudness off` leaves the mix as it is.

### Sound commands

```bash
npm run audio my-film                            # only the soundtrack: out/my-film.wav, as it goes into the mp4
npm run audio my-film -- --stem all              # music, voice and effects as separate files too
npm run audio my-film -- --report                # measure it: loudness, balance, stereo, every spoken line against the music
npm run voice my-film -- --list                  # the lines of a film with their ids
npm run voice import ~/takes -- --film my-film   # use your own recordings, named after the ids
npm run voice my-film -- --only pip-3            # record one line again
npm run tempo track.mp3                          # BPM and first beat of a track
```

`--report` looks for what a listener would hear and names the second it happens at: clipping and true peaks, clicks (a wave that is cut),
holes in the middle, ringing tones, sibilance, lines that overlap, a voice too far from the film's level, music that pumps between two
lines, a left or right side that is louder, and music that is cut off instead of fading out. It writes `report.md`, `report.json`,
the stems and a spectrogram of each to `out/audio-report`.

The same film gives the same samples every time on the same machine: `npm test` renders every music style, effect and a film with speech
several times and compares hashes. Between machines the last bits can differ: the browser's audio engine uses the vector instructions of
the processor (FFT, filters, sine tables), and another Chrome or ffmpeg version may compute them in another way. The difference is far
below what can be heard.

See [Real voices and music](screenplay.md#real-voices-and-music).

### From Node

A server, a queue or a script can make videos without typing a command:

```js
import { render, still, info, lint } from 'vithree/node';

const { file, captions } = await render('welcome', {
  vars: { name: 'Ada', city: 'New York' },     // the {{name}} places of the film
  out: 'out/ada.mp4',
  captions: 'srt',
  onProgress: ({ frame, frames }) => console.log(`${frame}/${frames}`),
});
```

- Options are those of the command line: `{ scale: 0.5, encoder: 'hardware', noCache: true }`. `project` is the folder that holds
  `films/` (default: the working directory), `signal` an `AbortSignal` that stops the render.
- Every call runs in a process of its own, with its own Chrome and ffmpeg: several renders can run side by side, and one that
  fails rejects with an `Error` whose `message` is the line the command prints after ✖.
- `info(film)` gives the length, the timeline and the values the film takes (`vars.defaults`); `still(film, { frame: [30, 90], out: 'out/f-%d.png' })`
  draws frames; `lint(film)` returns the findings as data.
- The video is written under another name and renamed when it is complete: a render that is stopped or crashes leaves the previous
  video as it was.
- A browser tab that dies while it draws (out of memory, a GPU fault) does not end the render: its frames are drawn again in
  another tab, and the video is the same, frame for frame. From the second time on the render goes on with one tab fewer (less
  memory); after the fourth time it stops with an error that says so.
- A tab that is stuck (an endless loop in a composition) ends `render`, `still` and `lint` after `--stall` seconds (180) with the
  frame they waited for; a tab that dies ends `still`, `lint` and `sheet` with an error at once.
- Sound that does not finish (the browser's audio renderer is stuck) is tried once more and then ends the command with an error
  instead of waiting for ever.

## Rules for `render`

`render(ctx)` must depend only on `ctx`. In practice:

| Do | Don't |
| --- | --- |
| Derive everything from `ctx.frame` / `ctx.time` | Read `Date.now()` or `performance.now()` |
| Use `mulberry32(seed)` or `hash1(n)` | Call `Math.random()` in `render` |
| Write motion as closed-form functions (`track`, `spring`, `sin`) | Accumulate (`x += v * dt`) across frames |
| For trails, sample your path function at earlier frames | Keep a history buffer |
| Seek `AnimationMixer` with `loadActor().seek()` | Call `mixer.update(delta)` |

Setup may be async and may use randomness freely as long as it is seeded — it runs once per browser tab, and every tab must build the same world.

## The context object

```js
render({ frame, time, fps, width, height, durationInFrames, bpm, beat, bar, audio })
```

- `beat` / `bar` are available when the composition declares `bpm`.
- `audio` is available when the composition declares `audio(ctx)`: `{ level, low, mid, high, bands }`, where `bands` is 32 log-spaced FFT magnitudes for this frame.

## Adding sound

```js
defineComposition({
  bpm: 120,
  audio(ctx, { duration, bpm }) {
    // ctx is an OfflineAudioContext. Build any WebAudio graph and schedule it.
    const osc = ctx.createOscillator();
    osc.connect(ctx.destination);
    osc.start(0); osc.stop(1);
  },
  …
});
```

For ready-made files a list is enough:

```js
audio: [{ file: 'night-gift.mp3', loop: true, fadeOut: 2 }, { file: 'line-1.wav', at: 2.5, role: 'voice' }]
```

The names are looked up in `films/music`, `films/sfx`, `films/assets` and `compositions` ([all options](api.md#audio)).

The rendered buffer is peak-normalised, muxed into the mp4 and played back in the studio.

Next: the **[cartoon guide](cartoon-guide.md)**.
