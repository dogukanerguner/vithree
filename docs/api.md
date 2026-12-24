# API reference

The engine is exported from `vithree` (an alias for `src/core/index.js`) and the cartoon and ad kit from `vithree/kit`
(`src/kit/index.js`). The sections below explain the main pieces; [All exports](#all-exports) at the end lists every name.

## Composition

### `defineComposition(config)`
| Field | |
| --- | --- |
| `id` | name used by the studio and CLI |
| `width`, `height`, `fps`, `durationInFrames` | required |
| `bpm` | optional; enables `ctx.beat` and `ctx.bar` |
| `audio(offlineCtx, { duration, bpm, fps })` | optional; build a WebAudio graph |
| `setup({ renderer, width, height, fps, durationInFrames, bpm, audio })` | may be async; returns `{ render(ctx), prepare?(ctx), dispose?() }`. An async `prepare` is awaited before each frame is drawn (see [Video clips](#video-clips)) |
| `peak` | optional; the level the finished audio is normalised to (default 0.89) |

`render(ctx)` receives `{ frame, time, fps, width, height, durationInFrames, bpm, beat, bar, audio }`.

### `mount(composition, { canvas, scale })`
Attaches a composition to a canvas. Returns `{ comp, renderer, audio, width, height, hasPrepare, prepareFrame(frame), renderFrame(frame), readPixels(buffer), dispose() }`. Used by the studio and the renderer.

### `perMount(reset)`
Registers a function that `mount()` calls before every set-up. Use it to empty a module-level cache that holds
three.js objects (materials, geometries, textures), so that a second mount draws exactly what the first one did.

## Timing

| | |
| --- | --- |
| `interpolate(x, input[], output[], { easing, extrapolate })` | multi-segment mapping, clamped by default |
| `Easing.*` | `linear`, `in/out/inOut` × `Quad`, `Cubic`, `Expo`; `inQuart`, `outQuart`, `inOutSine`, `outBack`, `outElastic` |
| `spring({ frame, fps, delay, stiffness, damping, mass, from, to })` | analytic damped spring |
| `sequence(frame, from, duration)` | `{ local, active, progress }` |
| `track(keys, { easing })` | keyframes `[frame, value, easing?]`; values are numbers or arrays; easing `'hold'` jumps |
| `steps(keys)` | discrete values (`[frame, value]`) |
| `pulseAt(frame, at, length)` | one 0→1→0 bump |
| `beatPulse(beat, decay, every)` | 1→0 decay after each beat |
| `clamp`, `lerp`, `fract`, `smoothstep` | |
| `mulberry32(seed)`, `hash1(n)`, `noise1(x, seed)` | seeded randomness and smooth noise |

## Stage

### `new Stage({ renderer, width, height, samples, bloom: { strength, radius, threshold } })`
Scene sequencer and post pipeline (HDR targets → transition mix → depth of field → bloom → finish → tone mapping).

- `stage.add(scene, { from, duration, transition })` — `scene` is `{ scene, camera, update(ctx) }`; `transition` is `{ type: 'fade' | 'glitch' | 'zoom', frames }`, centred on `from`.
- `stage.overlay = { scene, camera, update?(ctx) }` — drawn on top of the mix.
- `stage.fx` — `{ bloom, aberration, vignette, grain, flash, fade, dof }`, set per frame.
- `stage.fx.dof = { focus, range, max }` — depth of field for perspective cameras: `focus` is the sharp distance in scene units,
  `range` the distance over which blur grows to `max` pixels (at 1080p). `null` turns it off. Titles and subtitles stay sharp.
- `stage.render(ctx)`.

`update(ctx)` gets the composition context with `frame` local to the scene, plus `globalFrame`, `duration`, `progress`, `localBeat`.

## Cartoon

| | |
| --- | --- |
| `toon(color, { steps, emissive, … })` | cel-shaded material |
| `toonRamp(steps, floor)` | the gradient map; `floor` is the darkest step, 0…1 |
| `restyle(root, { steps, floor, … }, aspect)` | redraws a ready-made object in another style: shading steps and outline |
| `outline(root, { thickness, color, aspect })` | ink lines; honours `userData.noOutline`, `userData.outlineScale` |
| `smoothNormals(geometry, tolerance)` | merge vertices and recompute normals |
| `speech(text, { at, pitch, rate, wave, gain })` | → `{ text, start, end, mouth(t), render(ctx, dest) }` |
| `loadActor(url)` / `createActor(root, clips)` | → `{ root, clips, schedule(cues), seek(frame, fps) }`; cue: `{ clip, from, fade, loop, speed }` |
| `createOverlay(aspect)` | → `{ scene, camera, add(object, update?), update(ctx) }`; coordinates `y ∈ [-1, 1]`, `x ∈ [-aspect, aspect]` |
| `new Subtitles(lines, { aspect, y, font, height, style })` | lines: `{ from, to, text, speaker?, color?, italic?, textColor? }` with `from` and `to` in frames; add the mesh to an overlay and call `.update(ctx)` every frame. Lines that overlap in time are stacked in two rows, the earlier one below; a line that starts within half a second of the previous one's end waits for it and uses the same row |
| `skyDome({ top, bottom, glow, glowPow, stars })` | gradient sky with stars |

## Text

| | |
| --- | --- |
| `loadFont(family, url, descriptors)` | registers a web font for canvas text and parses outlines for 3D text (woff/ttf/otf) |
| `textPlane(str, { font, size, color, intensity, letterSpacing, align, hud, stable })` | canvas-textured text; origin on the baseline. `stable` (default `true`) draws it with the software rasteriser: the same pixels on every page load. `stable: false` is the GPU canvas, which draws large glyphs as GPU paths whose edges move by ±1-2 from load to load |
| `textLetters(str, opts)` | one mesh per glyph (`userData.i`) for staggered animation |
| `text3d(font, str, material, { size, depth, bevel, curveSegments, letterSpacing })` | extruded 3D text, one mesh per glyph |
| `sampleTextPoints(str, count, rand, { font })` | points inside text, for particle targets |
| `context2d(canvas, stable = true)` | the canvas's 2D context; `stable` asks for software rasterisation (`willReadFrequently`) on the first call. Use it for your own label canvases: text on a GPU canvas is not bit-identical from one page load to the next |
| `new Hud(camera, distance)` | camera-locked layer; call `.sync()` when the FOV changes |

## Audio

`ctx.audio` in `render`: `{ level, low, mid, high, bands }` (`bands`: `Float32Array(32)`, normalised per band, fast attack / slow release).
`loadAudio(ctx, url)` decodes an audio file for use inside `audio(ctx)` (which may be async). `recorded(text, { at, duration, env, lead, file })` is the recorded counterpart of `speech()`.
`renderAudio(composition)`, `encodeWav(buffer)` and `BAND_COUNT` are exported for tooling. A composition may set `peak` (default 0.89) for the normalisation target.

## Video clips

`loadClip(url, { fps = 30, loop = true })` loads a video as a texture that is driven by frame number, so a film can play
inside another film and still render deterministically. It returns `{ texture, duration, frames, aspect, seek(time) }`.

Seeking a video is asynchronous, so return a `prepare(ctx)` next to `render(ctx)` from `setup`. The renderer awaits it
before drawing each frame:

```js
const clip = await loadClip('/promo/catch.mp4');
screen.material.map = clip.texture;
return {
  async prepare(ctx) { await clip.seek(ctx.time); },
  render(ctx) { renderer.render(scene, camera); },
};
```

Encode clips with keyframes only (`ffmpeg -g 1`) so every seek is exact, and put them under `public/`. Compositions that
use clips render in a single tab, because browsers stop decoding video in background tabs. `src/compositions/promo-tr.js`
is a full example; `scripts/promo-clips.sh` builds its clips from the renders in `out/`.

## Models

`loadModel(url, { shadows = true, height = null })` loads a glTF/GLB (Draco supported) whose animations are driven by
time, not by a clock. It returns `{ root, scene, clips, names, size, mixer, pose(name, time), blend([[name, time, weight], …]) }`;
`height` scales the model to that many scene units. `loadActor(url)` is the scheduling layer on top (see Cartoon above).
→ [Models and landscapes](models.md)

## GLSL

`SNOISE` (3D simplex noise) and `PALETTE` (cosine palette) are GLSL strings to interpolate into your shaders.

## Kit (`vithree/kit`)

| | |
| --- | --- |
| `film(spec)` | screenplay → composition. See the [screenplay reference](screenplay.md) |
| `compileScript(spec)` | one scene (`cast`, `script`) → timeline `{ actors, names, shots, titles, subtitles, sfx, marks, steps, shakes, narration, cards, cries, start, end, duration }`, times in seconds |
| `poseOf(timeline, name, t, bpm, camera)` | an actor's pose at time `t`; pure |
| `createCharacter({ kind, seed, color, accent, … })` | → `{ root, height, kind, apply(pose) }`. Kinds: `robot`, `critter`, `blob`, `kid`, `bird`, `creature`, `dog`, `cat`, `animal`. The options are the cast fields of the [screenplay reference](screenplay.md#cast) |
| `createProp({ kind, color, accent, text, … })` | a `ball`, `gift`, `balloon`, `umbrella`, `sign` or food (`apple`, `carrot`, `bone`, `fish`, `cake`, `cup`) with the same interface as a character |
| `createModelActor({ model, url, clips, moods, height, scale })` | async; a rigged glTF character with the same interface. Bundled: `robot`, `fox` (`MODEL_PRESETS`) |
| `createSet(preset or options, { aspect, seed })` | → `{ scene, sun, place(type, x, z, scale), style, update(time) }`; presets `meadow`, `night`, `studio`, `beach`, `world`, `starry-night`, `great-wave`, `composition`, `gold-leaf`, `water-lilies` (`SET_NAMES`). Options: [screenplay reference → Sets](screenplay.md#sets) |
| `createBand(audioCtx, { seed, reverb })` | instruments (`marimba`, `bell`, `pizz`, `bass`, `pad`, `lead`, `kick`, `hat`, `clap`, `snare`), `sfx.*`, `buses`, `duckMusic(ranges, to)` |
| `autoScore(band, { style, bpm, duration, level, sections })` | generated background music; styles `playful`, `gentle`, `upbeat`, `sad`, `tense` (`MUSIC_STYLES`). `sections: [{ at, style }]` changes the style on the way |

Character pose: `{ x, y, z, rotY, squash, lean, tilt, headYaw, headPitch, headTilt, armL, armR, swingL, swingR, walk: { phase, amount }, topper, bulb, visible, face: { mood, blink, lookX, lookY, mouth }, emote: { char, k } }`.

### Ocean

`createOcean(options)` → `{ scene, mesh, sky, sun, hemi, sunDir, waves, update, sample, heightAt, ride, dispose }`. See [open water](models.md#open-water).

| Option | Default | |
| --- | --- | --- |
| `renderer` | | needed for the sky reflection and the sky lighting of other objects |
| `scene` | new scene | add the ocean to a scene of your own |
| `seed` | `7` | another sea |
| `wind` | `25` | direction the waves travel towards, in degrees (0 is `+z`) |
| `height` | `1` | wave height multiplier |
| `choppiness` | `0.85` | 0 to 1, how sharp the crests are |
| `longest`, `shortest` | `70`, `0.14` | range of wavelengths in metres |
| `waves`, `spread` | `44`, `1` | number of waves; how far their directions fan out |
| `color`, `scatter` | `'#05253a'`, `'#1fa390'` | deep water; light coming through the crests |
| `foam` | `0.5` | 0 to 1, amount of whitecaps |
| `fog`, `haze` | `1`, `1` | haze towards the horizon; glow around the sun |
| `sun` | `[6, 180]` | `[elevation, azimuth]` in degrees; `update` can override it per frame |
| `clouds`, `cloudTime` | `0.4`, `0` | cloud cover from 0 to 1; a time offset that picks another cloud field |
| `radius`, `arc`, `segments`, `rings` | `16000`, `130`, `448`, `640` | size of the fan mesh in front of the camera, its angle in degrees and its resolution |

| | |
| --- | --- |
| `update(time, camera, { sun, foam })` | once per frame, after the camera is placed. `foam`: up to four `[x, z, radius, strength]` |
| `sample(x, z, time, { size, target })` | → `{ y, normal }` of the surface at a world position |
| `heightAt(x, z, time, { size })` | just the height |
| `ride(object, x, z, time, { yaw, draft, tilt, size })` | floats an object whose rest position is `(x, z)`: sets its position and rotation |
| `oceanWaves(options)` | the wave table on its own: `{ dx, dz, k, a, w, phase, q, length }` per wave |

### Light stage

A photographic studio for product shots, with no assets: `createLightStage(options)` bakes softboxes into an environment,
lays a reflective or seamless floor with contact shadows under the product and hangs a backdrop with a glow behind it.
Units are metres, so a perfume bottle is about `0.1` tall and the camera sits `0.2` to `0.5` away with a long lens.
The film made with it is `src/compositions/amber-light.js`.

```js
const stage = new Stage({ renderer, width, height });
const lens = lensBlur(stage), grade = filmGrade(stage, { contrast: 1.08 });
const studio = createLightStage({ renderer, width, height, rig: 'softbox', floor: { kind: 'wet' } });
const bottle = createVessel({ liquid: { color: '#f4b352' } });
studio.scene.add(bottle.group);
const [f0, f1] = bottle.faces.front;
bottle.group.add(createDroplets({ place: (a, b) => bottle.surface(f0 + (f1 - f0) * a, b), count: 2000, runners: 4 }));
// per frame, after placing the camera:
lens.set(camera, { focus: 0.3, range: 0.05, max: 12 });
studio.update(camera, { time: t });
```

| Option | Default | |
| --- | --- | --- |
| `renderer`, `width`, `height` | | required |
| `scene` | new scene | build the studio in a scene of your own |
| `rig` | `'softbox'` | `'softbox'`, `'strips'`, `'bright'` (`LIGHT_RIGS`), or your own list of lights: `{ at: [azimuth, elevation], size: [w, h], power, color, soft, dist, roll, lift }` |
| `quality` | `'auto'` | `'draft'`, `'standard'`, `'high'` (`LIGHTSTAGE_QUALITY`) or an object. `'auto'` is `'draft'` on a software renderer and `'high'` otherwise. Multiply your own counts by `studio.quality.detail` |
| `floor` | `{ kind: 'gloss' }` | `kind`: `'gloss'` (polished table), `'wet'` (puddles and ripples), `'seamless'` (matte cyclorama); `color`, `reflect`, `rough`, `puddle`, `fade` |
| `backdrop` | dark | `top`, `horizon`, and a glow behind the product: `glow`, `glowPower`, `glowAt: [azimuth, elevation]`, `glowSize: [w, h]` in degrees |
| `shadow` | | contact shadow: `size` (metres covered), `height`, `strength`, `blur` |

| | |
| --- | --- |
| `update(camera, { time, envRotation, glow, ripples, caustic, pool, shadows, mirror })` | once per frame, after the camera is placed: renders the mirror and the contact shadow. `envRotation` turns the lights around the product (degrees), `ripples` takes up to four `[x, z, age, strength]` |
| `relight(rig)` | rebuilds the environment from another rig |
| `strip({ size, color, power })` | a real rectangular light to sweep across an edge |
| `exclude(object, { shadowOnly })` | keeps an object out of the mirror and the shadow (dust, helpers) |

Materials and objects, all seeded and all pure functions of the time you pass:

| | |
| --- | --- |
| `glassMaterial({ ior, thickness, dispersion, tint, tintDistance })`, `waterMaterial(options)` | real glass (transmission); water is the same with index 1.333 and front faces only |
| `liquidMaterial({ color, distance, thickness, lens, blur, gain, edge })` | the liquid inside a vessel: `color` is what is left after `distance` metres. It is opaque and refracts the environment itself, because three.js's transmissive objects cannot see each other and the glass around it has to |
| `metalMaterial({ color, finish, turned, seed })` | `finish`: `'polished'`, `'brushed'`, `'anodised'`, `'satin'`; brushed metal is anisotropic, `turned` runs the marks around a lathe-turned part |
| `lacquerMaterial({ color, clearcoat })`, `foilLabel(text, options)` | paint under a clear coat; foil lettering on a plane (`textPlane` options) |
| `createVessel({ width, depth, height, bevel, shoulder, neck, wall, base, fill, meniscus, pillow, glass, liquid })` | a bevelled bottle body with liquid → `{ group, glass, liquid, level, faces, inner, surface(u, v) }`; `surface` gives a point and normal on the outside |
| `createDroplets({ place, count, seed, size, bias, runners })` | condensation that does not overlap, with droplets that run down: `.update(time)`. `dropletLayout(options)` is the placement on its own, `runnerTravel(time, options)` the path of a runner |
| `createBubbles({ bounds, count, seed })` | bubbles rising in the liquid (`bounds: vessel.inner`): `.update(time)`, `.at(index, time)` |
| `createSplash({ radius, height, duration, lobes, seed })` | a drop impact in closed form: falling drop, crown, satellite droplets. `.update(tau)` takes seconds since impact, so you slow, freeze or rewind time yourself; `.ripple(tau)` is the ring for the floor. `splashState(tau, options)` is the crown's size on its own |
| `createMotes({ count, bounds, beam })` | dust in a light beam that grows into bokeh discs: `.update(time, camera, { focus, range, bokeh })` |
| `lensBlur(stage, { taps })` | lens blur with a real focus plane: `.set(camera, { focus, range, max })` (distance, depth in focus, largest blur in pixels at 1080p). Use it in place of `stage.fx.dof` |
| `filmGrade(stage, { exposure, contrast, saturation, shadows, highlights, lift, dither })` | a grading pass before the final one: `.set(options)` per frame |

Limits worth knowing: transmission in three.js is screen-space, so glass does not show other glass behind it and there are
no caustics (the floor takes a painted one through `caustic`); the mirror is planar, so only the floor reflects the scene.

### Promo

| | |
| --- | --- |
| `promo(spec)` | brand + product + template → composition. See [ads and social videos](promo.md) |
| `TEMPLATES` | `{ name: (spec) => blocks }`; add your own |
| `FORMATS` | `wide`, `square`, `portrait`, `reel`, `story` → `[width, height]` |
| `createProduct({ kind, color, accent, ink, label, sub, screens, url, fps, loop, cutout, shadow, glow, stable })` | async → `{ root, kind, sway, setScreen, clips, flat, ground, setLift }`, 1 unit tall; kinds `can`, `bottle`, `box`, `phone`, `image`, `video`, `model` (`PRODUCT_KINDS`). `url` is the address of the image, video or model. `clips` are the video clips to seek before each frame; `ground` is the shadow group of a cut-out image, to add to the scene yourself |
| `promoDesign(seed)` | the look `"design"` gives an ad: `{ seed, palette, colors, pattern, shapes }` |

### Patterns and palettes

`createPattern(spec)`, `patternsReady()`, `palette(spec)`, `design(seed, { cast })`, `typeface(spec)` and
`loadTypeface(face)`, and the name lists `MAKER_NAMES`, `HERO_NAMES`, `GEO_NAMES`, `ICON_NAMES` (together in
`PATTERN_FAMILIES`), `PALETTE_NAMES` and `TYPEFACE_NAMES`. See [patterns.md](patterns.md).

### Landscape and city

`createLandscape({ renderer, aspect })`, `createCity(options)` and their helpers are described in
[models.md](models.md); `first-light.js`, `fox-run.js` and `after-dark.js` in `src/compositions/` use them.

## TypeScript and editor support

vithree is plain JavaScript, with hand-written declarations in `types/` for both entry points (`vithree` and `vithree/kit`).
Editors use them for completion, hover documentation and checking; nothing is compiled.

- **In this repository** `jsconfig.json` points `vithree` and `vithree/kit` at the declarations, so VS Code completes
  compositions as you type. Checking is off by default: add `// @ts-check` as the first line of a file to turn it on there.
- **three.js types** come from `@types/three` (`npm i -D @types/three`). Without it three.js objects are `any` and everything else still works.
- **`film()` knows the cast.** A step that names somebody who is not in `cast`, an unknown action, shot, mood, set or sound is underlined:

  ```js
  // @ts-check
  import { film } from 'vithree/kit';

  export default film({
    cast: { pip: { kind: 'critter' }, bolt: { kind: 'robot' } },
    script: [
      { shot: 'two', pip: ['say', { text: 'Hi Bolt!', to: 'bolt' }] },
      { bolt: 'fly' },          // error: "fly" is not an action
      { shot: 'birdseye' },     // error: not a shot
    ],
  });
  ```

- **Plain objects** take the same types through JSDoc. `Screenplay` and `Promo` are the shapes of `films/<id>.json`:

  ```js
  /** @type {import('vithree/kit').Screenplay} */
  const spec = { set: 'meadow', cast: { pip: { kind: 'critter' } }, script: [{ pip: 'wave' }] };

  /** @type {import('vithree/kit').Promo} */
  const ad = { template: 'sale', format: 'reel', discount: '50%', cta: { button: 'Shop now' } };
  ```

  Written this way the cast is not known, so only the vocabulary is checked. `Screenplay<'pip' | 'bolt'>` checks the names too.
- **JSON files** are checked by the schemas instead: `"$schema": "../docs/screenplay.schema.json"` or
  `"../docs/promo.schema.json"` as the first key of a file in `films/`. `film()` and `promo()` ignore the key.
- **Your own promo template** needs its name declared once, in a `.d.ts` file of your project:

  ```ts
  declare module 'vithree/kit' { interface PromoTemplates { 'my-format': true } }
  ```

`node scripts/check-types.mjs` compares the declarations with the source: every export of the two entry points must be
declared, and every action, shot, kind, set, template and sound name in the source must be in the unions. Run it after
adding an export or a new word to a vocabulary. `npm run check-schemas` (`node scripts/check-schemas.mjs`) does the same for the two JSON
schemas: every action, shot, kind, set, sound, template and scene type in the source must be in the schema's enums,
every top-level field the code reads must be a property, and every key used in `films/` and `templates/` must be defined.

## All exports

Every name exported by the two entry points, in source order. "→" says where it is explained.

### `vithree`

| Export | What it is | → |
| --- | --- | --- |
| `interpolate(x, input, output, options)` | multi-segment mapping, clamped by default | [Timing](#timing) |
| `spring(options)` | analytic damped spring | [Timing](#timing) |
| `sequence(frame, from, duration)` | `{ local, active, progress }` of a time range | [Timing](#timing) |
| `mulberry32(seed)` | seeded random number generator | [Timing](#timing) |
| `noise1(x, seed)` | smooth 1D noise, −1…1 | [Timing](#timing) |
| `clamp(x, min = 0, max = 1)`, `lerp(a, b, t)`, `fract(x)`, `smoothstep(a, b, x)` | small maths helpers | [Timing](#timing) |
| `Easing` | easing curves by name | [Timing](#timing) |
| `beatPulse(beat, decay, every)` | 1 → 0 decay after each beat | [Timing](#timing) |
| `hash1(n)` | hash of a number, 0…1 | [Timing](#timing) |
| `defineComposition(config)` | defines a composition | [Composition](#composition) |
| `mount(composition, options)` | attaches a composition to a canvas | [Composition](#composition) |
| `perMount(reset)` | runs `reset` before every mount | [Composition](#composition) |
| `Stage` | scene sequencer and post pipeline | [Stage](#stage) |
| `loadFont`, `textPlane`, `textLetters`, `text3d`, `sampleTextPoints`, `context2d`, `Hud` | fonts, canvas text, 3D text, a camera-locked layer | [Text](#text) |
| `SNOISE`, `PALETTE` | GLSL source strings | [GLSL](#glsl) |
| `track(keys, options)`, `steps(keys)`, `pulseAt(frame, at, length)` | keyframes | [Timing](#timing) |
| `smoothNormals`, `toonRamp`, `toon`, `outline`, `restyle` | cel shading and ink lines | [Cartoon](#cartoon) |
| `speech(text, options)` | a synthesized line with lip sync | [Cartoon](#cartoon), [cartoon guide](cartoon-guide.md) |
| `recorded(text, options)` | the same interface for a recorded line | [Audio](#audio) |
| `loadActor(url)`, `createActor(root, clips)` | glTF clips on a schedule, by frame | [Cartoon](#cartoon) |
| `createOverlay(aspect)`, `Subtitles` | a 2D layer over the scenes; subtitles on it | [Cartoon](#cartoon) |
| `skyDome(options)` | gradient sky with stars | [Cartoon](#cartoon) |
| `loadModel(url, options)` | a glTF posed by time | [Models](#models), [models.md](models.md) |
| `loadClip(url, options)` | a video as a frame-driven texture | [Video clips](#video-clips) |
| `renderAudio(composition)`, `encodeWav(buffer)`, `loadAudio(ctx, url)`, `BAND_COUNT` | offline audio rendering, WAV encoding, decoding a file, the number of FFT bands (32) | [Audio](#audio) |

### `vithree/kit`

| Export | What it is | → |
| --- | --- | --- |
| `film(spec)` | screenplay → composition | [screenplay.md](screenplay.md) |
| `compileScript(spec)` | screenplay → timeline, nothing rendered | [Kit](#kit-vithreekit) |
| `poseOf(timeline, name, t, bpm, camera)` | an actor's pose at a time | [Kit](#kit-vithreekit) |
| `splitGaze(target, base, { limit, body })` | splits a gaze direction between head and body → `{ yaw, head }` | [screenplay.md → Who looks at whom](screenplay.md#who-looks-at-whom) |
| `pickAddressee(talks, index, actors)` | who a line is said to: `to`, the previous speaker, the next one, the nearest character, else `'camera'` | [screenplay.md → Who looks at whom](screenplay.md#who-looks-at-whom) |
| `GAZE` | tuning of the automatic gaze (radians and seconds) | [screenplay.md → Who looks at whom](screenplay.md#who-looks-at-whom) |
| `createCharacter(options)` | a parametric cartoon character | [Kit](#kit-vithreekit) |
| `emoteBubble(root)` | the `!`/`?`/`♥` bubble above a character, shared with model actors | [screenplay.md](screenplay.md) |
| `variant(kind, seed)` | the options a seed picks for a kind; spread into `createCharacter` | [patterns.md → Characters from a seed](patterns.md#characters-from-a-seed) |
| `animalSpecies(spec)` | `'dog'`, `'cat'`, an animal's species, or `null` | [screenplay.md → Animals](screenplay.md#animals) |
| `CHARACTER_KINDS`, `QUAD_KINDS`, `ANIMAL_SPECIES` | name lists: two-legged kinds, four-legged kinds, species | [screenplay.md → Cast](screenplay.md#cast) |
| `createProp(options)`, `PROP_KINDS`, `FOOD_KINDS` | a stage prop; the prop kinds; the ones `eat` takes bites of | [screenplay.md → Props](screenplay.md#props) |
| `createModelActor(options)`, `MODEL_PRESETS` | a rigged glTF character; the bundled ones | [screenplay.md → Rigged characters](screenplay.md#rigged-characters) |
| `createSet(spec, options)`, `SET_NAMES` | a dressed set; the preset names | [screenplay.md → Sets](screenplay.md#sets) |
| `furnish(target, options)`, `FURNITURE_KINDS`, `WALLART_KINDS` | furnishes a room from a seed; the pieces it knows | [patterns.md → Rooms and worlds](patterns.md#rooms-and-worlds-from-a-seed) |
| `worldPreset(seed, options)`, `FLORA_KINDS` | a generated outdoor world as a set preset; its tree kinds | [patterns.md → Rooms and worlds](patterns.md#rooms-and-worlds-from-a-seed) |
| `LOOKS`, `LOOK_NAMES` | the painterly looks and their names | [screenplay.md → Looks](screenplay.md#looks) |
| `createBand(ctx, options)`, `autoScore(band, options)`, `MUSIC_STYLES` | a synthesized band, generated music, the style names | [Kit](#kit-vithreekit), [cartoon guide](cartoon-guide.md) |
| `promo(spec)`, `TEMPLATES`, `FORMATS` | ads and social videos | [promo.md](promo.md) |
| `promoDesign(seed)` | the look a design seed gives an ad | [Promo](#promo) |
| `createProduct(options)`, `PRODUCT_KINDS` | a 3D product; the kinds | [Promo](#promo), [promo.md → Product](promo.md#product) |
| `createPattern(spec, defaults)`, `patternsReady()` | a tileable pattern texture; waits for patterns that draw asynchronously | [patterns.md → In code](patterns.md#in-code) |
| `MAKER_NAMES`, `HERO_NAMES`, `GEO_NAMES`, `ICON_NAMES`, `PATTERN_FAMILIES` | pattern names by family | [patterns.md](patterns.md#patterns-by-hand) |
| `design(seed, options)` | a whole art direction from one seed | [patterns.md → In code](patterns.md#in-code) |
| `palette(spec)`, `PALETTE_NAMES`, `PALETTE_SOURCES`, `PALETTE_COUNT` | a ready-made palette; chromotome names; palettes per source; how many a plain number can index | [patterns.md → Palettes](patterns.md#palettes) |
| `rgb(hex)`, `hex([r, g, b])`, `mix(a, b, t)`, `luma(color)`, `contrast(a, b)` | colour helpers on `'#rrggbb'` strings; `luma` is relative luminance, `contrast` the WCAG ratio | — |
| `typeface(spec)`, `loadTypeface(face)`, `TYPEFACE_NAMES` | a typeface pairing by name or seed; loads its fonts; the names | [patterns.md → Typefaces](patterns.md#typefaces) |
| `createLightStage(options)`, `LIGHT_RIGS`, `LIGHTSTAGE_QUALITY`, `lightStageQuality(renderer, quality)` | a product-shot studio: baked softboxes, reflective floor, contact shadows; its rigs and quality levels | [Light stage](#light-stage) |
| `glassMaterial`, `waterMaterial`, `liquidMaterial`, `metalMaterial`, `lacquerMaterial`, `foilLabel` | hero materials: glass, liquid, brushed metal, lacquer, foil lettering | [Light stage](#light-stage) |
| `createVessel`, `createDroplets`, `dropletLayout`, `runnerTravel`, `createBubbles`, `createSplash`, `splashState`, `createMotes` | a bottle with liquid, condensation, bubbles, a drop impact in closed form, dust in light | [Light stage](#light-stage) |
| `lensBlur(stage, options)`, `filmGrade(stage, options)` | lens blur with a focus plane; a grading pass | [Light stage](#light-stage) |
| `createLandscape(options)`, `terrainHeight(x, z)` | terrain, lake, sky, forest and sun in one call; the terrain height at a point (water is y = 0) | [models.md](models.md) |
| `fbm(x, y, octaves, period)`, `fade(t)`, `sstep(a, b, x)` | seeded fractal noise 0…1 and two smoothsteps, as used by the landscape | — |
| `createOcean(options)`, `oceanWaves(options)` | open water; its wave table | [Ocean](#ocean) |
| `createForest(options)`, `forestLayout(options)`, `forestHeight(x, z, seed)`, `forestCover(x, z, options)`, `createFlock(options)` | a forest at dawn; its tree placement, terrain and density as pure helpers; a flock of birds | [models.md](models.md#a-forest-createforest) |
| `createCity(options)`, `cityLayout(options)` | a rainy night city; its plan as plain data | [models.md](models.md) |
| `createRain`, `createLightCones`, `createLightCone`, `createLightning`, `lightningFlash(dt)`, `createStormSky`, `neonColor(t)`, `CITY_FX_LAYER` | the city's weather and lights on their own | [models.md](models.md) |
