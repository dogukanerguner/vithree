# Getting started

## Install

```bash
git clone https://github.com/dogukanerguner/vithree && cd vithree
npm install
```

You also need `ffmpeg` on your PATH and Chrome or Chromium installed. If Chrome is not in a standard location, set `CHROME_PATH`.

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

Click a block to jump to its first frame. Drag anywhere on the timeline to scrub. Hover a block for its full text,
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
| `/` or `⌘K` | search compositions |
| `?` | show the shortcuts |

**Live reload keeps your place.** Save a film JSON or a composition file and the studio rebuilds the film without
reloading the page: same film, same frame, same loop, and it keeps playing if it was playing. The film and frame are
also in the address bar (`?comp=catch&frame=120`), so a link opens exactly that frame and a browser refresh loses nothing.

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
`npm run new my-film` creates a screenplay-based film; add `-- --blank` for an empty composition like the one above.

## Render

```bash
npm run render my-film                       # out/my-film.mp4
npm run render my-film -- --scale 0.5        # quick half-resolution draft
npm run render my-film -- --frames 40-100    # only part of it (no audio)
npm run still  my-film -- --frame 70         # one PNG
```

The soundtrack is measured (EBU R128) and brought to −14 LUFS, the level streaming and social platforms play at,
with a limiter holding peaks under −1 dB. `--loudness -16` picks another target, `--loudness off` leaves the mix as it is.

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

The rendered buffer is peak-normalised, muxed into the mp4 and played back in the studio.

Next: the **[cartoon guide](cartoon-guide.md)**.
