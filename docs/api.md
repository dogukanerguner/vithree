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
| `audio(offlineCtx, { duration, bpm, fps })` | optional; build a WebAudio graph. Or a [list of sound files](#audio) |
| `setup({ renderer, width, height, fps, durationInFrames, bpm, audio })` | may be async; returns `{ render(ctx), prepare?(ctx), dispose?() }`. An async `prepare` is awaited before each frame is drawn (see [Video clips](#video-clips)) |
| `peak` | optional; the level the finished audio is normalised to (default 0.89) |
| `alpha` | optional; `true` for a transparent background: what the scene does not cover stays see-through (leave `scene.background` unset). `render` writes webm (VP9 with alpha) or, with `--as mov`, ProRes 4444; `still` writes a PNG with alpha. A `Stage` carries the transparency through bloom, depth of field, transitions and the fade. → [A transparent background](getting-started.md#a-transparent-background) |
| `exposure` | optional; `'auto'`, a fixed gain, or `{ auto, target, min, max, speed }`. Off by default. It works with a `Stage`, or with a renderer whose `toneMapping` is on; the result depends only on the frame number. Fields: [Exposure](screenplay.md#exposure) |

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

- `stage.add(scene, { from, duration, transition })` — `scene` is `{ scene, camera, update(ctx) }`; `transition` is `{ type: 'fade' | 'glitch' | 'zoom' | 'whip', frames }` (`whip` also takes `dir: 1 | -1`), centred on `from`.
- `stage.overlay = { scene, camera, update?(ctx) }` — drawn on top of the mix.
- `stage.fx` — `{ bloom, aberration, vignette, grain, flash, fade, dof }`, set per frame.
- `stage.fx.dof = { focus, range, max, sharp }` — depth of field for perspective cameras: `focus` is the sharp distance in scene units,
  `range` the distance over which blur grows to `max` pixels (at 1080p). `null` turns it off. Titles and subtitles stay sharp.
- `stage.render(ctx)`.

`update(ctx)` gets the composition context with `frame` local to the scene, plus `globalFrame`, `duration`, `progress`, `localBeat`.

## Cartoon

| | |
| --- | --- |
| `toon(color, { steps, emissive, … })` | cel-shaded material |
| `toonRamp(steps, floor)` | the gradient map; `floor` is the darkest step, 0…1 |
| `setToonRim(color, strength, direction)` | a thin bright edge on every cel-shaded material, on the side that faces `direction`; 0 is off; `toon(c, { rim: false })` opts a material out |
| `restyle(root, { steps, floor, … }, aspect)` | redraws a ready-made object in another style: shading steps and outline |
| `outline(root, { thickness, color, aspect })` | ink lines; honours `userData.noOutline`, `userData.outlineScale` |
| `smoothNormals(geometry, tolerance)` | merge vertices and recompute normals |
| `speech(text, { at, pitch, rate, wave, gain })` | → `{ text, start, end, mouth(t), render(ctx, dest) }` |
| `loadActor(url)` / `createActor(root, clips)` | → `{ root, clips, schedule(cues), seek(frame, fps) }`; cue: `{ clip, from, fade, loop, speed }` |
| `createOverlay(aspect)` | → `{ scene, camera, add(object, update?), update(ctx) }`; coordinates `y ∈ [-1, 1]`, `x ∈ [-aspect, aspect]` |
| `new Subtitles(lines, { aspect, y, font, height, style, …look })` | `look`: `box`, `speaker`, `maxLines`, `size`, `position`, `color`, `background`, `stroke`, `shadow`, `uppercase` ([Subtitles](screenplay.md#subtitles)); `.layout(line)` tells whether a line fits. Lines: `{ from, to, text, speaker?, color?, italic?, textColor? }` with `from` and `to` in frames; add the mesh to an overlay and call `.update(ctx)` every frame. Lines that overlap in time are stacked in two rows, the earlier one below; a line that starts within half a second of the previous one's end waits for it and uses the same row |
| `pageLines(lines, fits)` | splits every line for which `fits(line)` is false into pages at sentence and clause ends, timed over `from` … `end` (the end of the speech; default `to`). `Subtitles` calls it itself |
| `skyDome({ top, bottom, glow, glowPow, stars, milky })` | gradient sky with stars; `milky: { at, along, strength, seed }` adds a Milky Way through the direction `at`, running towards `along` |

## Text

| | |
| --- | --- |
| `loadFont(family, url, descriptors)` | registers a web font for canvas text and parses outlines for 3D text (woff/ttf/otf) |
| `textPlane(str, { font, size, color, intensity, letterSpacing, align, hud, stable })` | canvas-textured text; origin on the baseline. `stable` (default `true`) draws it with the software rasteriser: the same pixels on every page load. `stable: false` is the GPU canvas, which draws large glyphs as GPU paths whose edges move by ±1-2 from load to load |
| `stroke`, `shadow`, `backdrop` | options of `textPlane` and `textLetters`, to keep text readable on a busy picture. Each is `true`, a colour, or an object in em: `{ color, width }`, `{ color, blur, x, y }`, `{ color, opacity, padding, radius, shape: 'pill' \| 'band' }` |
| `textLetters(str, opts)` | one mesh per glyph (`userData.i`) for staggered animation |
| `text3d(font, str, material, { size, depth, bevel, curveSegments, letterSpacing })` | extruded 3D text, one mesh per glyph |
| `sampleTextPoints(str, count, rand, { font })` | points inside text, for particle targets |
| `context2d(canvas, stable = true)` | the canvas's 2D context; `stable` asks for software rasterisation (`willReadFrequently`) on the first call. Use it for your own label canvases: text on a GPU canvas is not bit-identical from one page load to the next |
| `new Hud(camera, distance)` | camera-locked layer; call `.sync()` when the FOV changes |

## Audio

`ctx.audio` in `render`: `{ level, low, mid, high, bands }` (`bands`: `Float32Array(32)`, normalised per band, fast attack / slow release).
`loadAudio(ctx, url)` decodes an audio file for use inside `audio(ctx)` (which may be async). `recorded(text, { at, duration, env, lead, file })` is the recorded counterpart of `speech()`. A composition with a lot of synthesized speech can `await bakeSpeech(ctx, lines)` at the start of `audio()`: the lines are synthesized in small parallel contexts, so the time grows with the length of the text and not faster (screenplays do this by themselves).
`shiftVoice(samples, sampleRate, { pitch, tempo })` changes the pitch (semitones) and speed of a mono recording; `recorded()` takes the same two options.

`audio` can also be a plain list. Each entry is a file, or a function like the one above:

```js
audio: [
  { file: 'night-gift.mp3', loop: true, gain: 0.6, fadeIn: 1, fadeOut: 2 },          // role 'music': steps back under voices
  { file: 'line-1.wav', at: 2.5, role: 'voice', id: 'e1', text: 'Is anybody there?' },
  { file: 'door.wav', at: 6.2, gain: 0.8 },
  (ctx, { duration }) => { /* any WebAudio graph */ },
]
```

| Option | |
| --- | --- |
| `file` | a file in `films/sfx`, `films/music`, `films/assets` or your `compositions` folder, or a URL (`import url from './x.mp3?url'`) |
| `at`, `duration`, `offset` | start in the film, length, and seconds to skip in the file |
| `gain`, `fadeIn`, `fadeOut` | volume factor; fades in seconds. A clip cut off by the end of the film fades by itself |
| `loop` | repeats to the end of the film, or for `duration` |
| `role` | `'music'`, `'voice'` or `'sfx'`. Default: `music` for a loop, otherwise `sfx`. Music drops to `duck` (default 0.35) while a voice plays |
| `id`, `text` | for a voice: how `vithree audio --report` names the line |

The result is mixed, analysed for `ctx.audio`, normalised and measured like any other soundtrack.

`renderAudio(composition, { stem, raw, serial })`, `encodeWav(buffer)`, `loudness(buffer)` and `BAND_COUNT` are exported for tooling; the result of `renderAudio` includes `lines`, every spoken line with its times. When the whole graph is built with `createBand`, music, speech and effects are rendered at the same time in three contexts and summed before the output chain: about twice as fast on a long film, and the same sound (the difference is under the noise floor of 16-bit sound, and every run gives the same bytes). `serial: true` asks for the single context; sound that connects its own nodes to `ctx.destination` always uses it. A composition may set `peak` (default 0.89) for the normalisation target.

## Video clips

`loadClip(url, { fps = 30, loop = true, parts })` loads a video as a texture that is driven by frame number, so a film can play
inside another film and still render deterministically. It returns `{ texture, duration, frames, width, height, aspect, seek(time), frameAt(time), has(frame) }`.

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
use clips render in a single tab, because browsers stop decoding video in background tabs. [`promo-tr.js`](https://github.com/dogukanerguner/vithree/blob/main/src/compositions/promo-tr.js)
is a full example; `scripts/promo-clips.sh` builds its clips from the renders in `out/`.

### An edit of clips in 4K

A clip is fetched whole into memory, and a 4K clip with keyframes only is large, so do not make every clip 4K. Keep the
1080p clips for everything that is shown small, and add a second file per clip that holds only the frames that fill the
picture. `parts` describes such a file: the frame ranges of the source that it holds, one after the other.

```js
const small = await loadClip('/promo/snowflake.mp4');
const big = await loadClip('/promo/4k/snowflake.mp4', { parts: [[256, 312], [411, 448]] });   // frames of the 1080p clip, ends included
// per frame: the 4K part when the shot is enlarged and the frame is in it, the 1080p clip otherwise
const n = small.frameAt(time), clip = enlarged && big.has(n) ? big : small;
await clip.seek(clip === big ? (n + 0.5) / 30 : time);
```

`frameAt(time)` is the frame a clip shows at a time and `has(frame)` says whether a file with parts holds it. `seek` takes
the time of the source in both. Loading throws when the file is not as long as its parts add up to.

[`promo.js`](https://github.com/dogukanerguner/vithree/blob/main/src/compositions/promo.js) works this way:

```bash
sh scripts/promo-clips.sh            # the 1080p clips, from the renders in out/
sh scripts/promo-clips.sh 4k         # draws the listed frame ranges at 3840×2160 and writes public/promo/4k/ with clips.json
npm run render promo -- --scale 2 --out out/promo-4k.mp4
```

The ranges are the `big <clip> <first>-<last> …` lines of the script. The composition loads the 4K parts only when it is
drawn larger than 1080p, and falls back to the 1080p clip for a frame that no part holds, so a changed edit stays correct
and only loses sharpness. It then prints the `big` lines that are missing, ready to paste into the script. At `--scale 1`
nothing changes.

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
| `createCharacter({ kind, seed, color, accent, … })` | → `{ root, height, kind, apply(pose) }`. Kinds: `robot`, `critter`, `blob`, `kid`, `bird`, `creature`, `person`, `dog`, `cat`, `animal`. The options are the cast fields of the [screenplay reference](screenplay.md#cast) |
| `createProp({ kind, color, accent, text, … })` | a `ball`, `gift`, `balloon`, `umbrella`, `sign`, `book`, `phone`, `plate`, `tray`, `letter`, `key`, `flower`, `bouquet`, `bag`, `lantern` (`lit`), `toy`, `bowl` (`fill`, `hot`) or food (`apple`, `carrot`, `bone`, `fish`, `cake`, `cup`) with the same interface as a character |
| `createModelActor({ model, url, clips, moods, height, scale })` | async; a rigged glTF character with the same interface. Bundled: `robot`, `fox` (`MODEL_PRESETS`) |
| `createSet(preset or options, { aspect, seed })` | → `{ scene, sun, place(type, x, z, scale), style, update(time) }`; presets `meadow`, `night`, `studio`, `beach`, `world`, `starry-night`, `great-wave`, `composition`, `gold-leaf`, `water-lilies` (`SET_NAMES`). Options: [screenplay reference → Sets](screenplay.md#sets) |
| `createBand(audioCtx, { seed, reverb })` | instruments (`marimba`, `bell`, `pizz`, `bass`, `pad`, `lead`, `kick`, `hat`, `clap`, `snare`), `sfx.*`, `play(name, time, { gain })`, `buses`, `duckMusic(ranges, to)` (`[start, end, { pitch }]` ducks deeper for a low voice), `duckSfx(ranges, to)` |
| `autoScore(band, { style, bpm, duration, level, sections })` | generated background music; styles `playful`, `gentle`, `upbeat`, `sad`, `tense`, `cinematic`, `lofi`, `corporate`, `electronic` (`MUSIC_STYLES`). `sections: [{ at, style }]` changes the style on the way |

Character pose: `{ x, y, z, rotY, squash, lean, tilt, headYaw, headPitch, headTilt, armL, armR, swingL, swingR, walk: { phase, amount }, topper, bulb, visible, face: { mood, blink, lookX, lookY, mouth }, emote: { char, k } }`.

### Worlds

`film()` can play in any three.js place, not only on its sets. Give it a function that returns a **world**:

```js
import { film, createForest } from 'vithree/kit';

export default film({
  id: 'walk',
  world: (ctx) => createForest({ renderer: ctx.renderer, width: ctx.width, height: ctx.height, seed: 4, sun: [16, 126] }),
  cast: { mia: { kind: 'kid', at: [-3, 0] } },
  script: [{ shot: 'wide', mia: ['walk', { to: [1, 0] }] }, { shot: 'medium:mia', mia: ['say', 'Tall trees.'] }],
});
```

`ctx` is `{ renderer, width, height, aspect, stage: { actors, cameras } }`; `stage` lists the ground points the script uses, as
`[x, z]`. A scene can carry its own `world`. JSON films use the ready-made ones: `"set": { "preset": "forest" }`
([screenplay.md → Realistic worlds](screenplay.md#realistic-worlds)).

A world is an object. Only `scene` (or `group`) is required; everything is in the world's own units:

| Field | |
| --- | --- |
| `scene` or `group` | the place, with its own lights, sky and fog. It should contain a `DirectionalLight` that casts shadows |
| `heightAt(x, z)` | ground height; flat when absent. Must match the visible surface: feet stand on it |
| `update(time, camera, view)` | every frame, after the camera and the cast are placed. Pure. `view.focus` is the ground point the shot looks at; put the shadow camera there |
| `origin: [x, z]` | where the script's `[0, 0]` lies. For a forest a flat, open spot is found when absent |
| `unit` | length of one script unit in the world. Characters are about 2 units tall: 1 for a world in metres |
| `obstacles: [[x, z, radius, height], …]` | the camera stays out of these and does not hide behind them. Characters walk around them. Trees of a forest are known already |
| `seats`, `surfaces` | furniture a person can `sit` on, and table tops that props rest on; `home` and `street` fill them in |
| `waterLevel` | height of the water surface: characters do not walk on ground below it, they go around |
| `lowSun: [elevation°, azimuth°]` | where a visible sun stands (azimuth as `atan2(x, z)`). When it is below about 28°, a shot whose angle the film chooses does not turn to look into it; a written `az` is kept. `forest` and `lake` set it, except at night and in rain |
| `exposure` | fixed exposure. When absent each shot is metered once during setup, aiming at `key` (default 0.15) and capped so that highlights and sunlit characters do not clip |
| `fill: [colour, strength]` | light on the shaded side of the cast; toon materials ignore ambient light |
| `face` | how bright the faces in a shot should come out, 0…1 (about 0.55). The fill of each shot is then raised or lowered to reach it. Absent: `fill` stays as given |
| `outline` | `true` keeps the cartoon outline and flat shading of the built-in cast. Default: they are lit like the world |
| `fog` | the `uniforms` of a `createForest`, so that its fog covers the cast. Not needed with `scene.fog` |
| `weather` | `'snow'`, `{ type, amount }`…, as on a set |
| `near`, `far` | camera planes |

The smallest one:

```js
world: () => {
  const heightAt = (x, z) => 0.3 * Math.sin(x * 0.5) * Math.cos(z * 0.4), scene = new THREE.Scene();
  // … a ground mesh built from heightAt, lights, a sky
  return { scene, heightAt, obstacles: [[3, -2, 0.5, 6]], exposure: 1 };
}
```

`createWorld('forest' | 'lake' | 'home' | 'street' | { preset, … }, ctx)` returns the ready-made ones, to change before handing them to `film()`.
In `setup`, `set.stage` is a group in script units (add your objects there) and `set.heightAt(x, z)` is the ground.
`prepareWorld(world, ctx)` and `viewCost(world, eye, targets)` are the parts `film()` uses: script space, exposure and light on the cast, and
how blocked a camera position is.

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
| `update(camera, { time, envRotation, glow, ripples, caustic, pool, shadows, mirror })` | once per frame, after the camera is placed: renders the mirror and the contact shadow. `envRotation` turns the lights around the product (degrees), `ripples` takes up to four `[x, z, age, strength]`. `caustic: { at, radius, length, angle, power, color }` is the light a bottle focuses on the floor behind itself: a streak that starts at `at` and runs `length` metres towards `angle` (the way the key light travels, in degrees); without `length` a round pool |
| `relight(rig)` | rebuilds the environment from another rig |
| `strip({ size, color, power })` | a real rectangular light to sweep across an edge |
| `exclude(object, { shadowOnly })` | keeps an object out of the mirror and the shadow (dust, helpers) |

Materials and objects, all seeded and all pure functions of the time you pass:

| | |
| --- | --- |
| `glassMaterial({ ior, thickness, dispersion, tint, tintDistance, inner, foot })`, `waterMaterial(options)` | real glass (transmission); water is the same with index 1.333 and front faces only. `inner` (0…1) turns down the mirror reflections seen from inside the glass: lower it when a chamfer or a thick base shows a white band. `foot: true` keeps the light panels out of the faces that look down, for a vessel on a shiny floor |
| `liquidMaterial({ color, distance, lens, blur, gain, scatter, bounds, studio })` | the liquid inside a vessel: `color` is what is left after `distance` metres. It is opaque and does its own refraction, because three.js's transmissive objects cannot see each other and the glass around it has to. With `bounds` (a vessel passes its own) the view ray is traced through the box of liquid: it reflects off the walls and the underside of the surface, is absorbed over the real path (Beer–Lambert) and refracts on the way out, and the meniscus is a dark band under a bright line. With `studio` it sees this frame's backdrop glow, the floor and the caustic; `scatter` keeps it deep amber in front of a dark backdrop. Without `bounds` (bubbles, free shapes) it is a single lens: `thickness`, `edge` |
| `metalMaterial({ color, finish, turned, seed })` | `finish`: `'polished'`, `'brushed'`, `'anodised'`, `'satin'`; brushed metal is anisotropic, `turned` runs the marks around a lathe-turned part |
| `lacquerMaterial({ color, clearcoat })`, `foilLabel(text, options)` | paint under a clear coat; foil lettering on a plane (`textPlane` options) |
| `createVessel({ width, depth, height, bevel, shoulder, neck, wall, base, fill, meniscus, pillow, glass, liquid, studio })` | a bevelled bottle body with liquid → `{ group, glass, liquid, level, faces, inner, surface(u, v) }`; `surface` gives a point and normal on the outside |
| `createDroplets({ place, count, seed, size, bias, runners, trails, merged, contact })` | condensation that does not overlap: wetting drops with uneven outlines (a `merged` share look like two run together), `runners` that slide down and leave a streak, `trails` that stopped half-way: `.update(time)`. `dropletLayout(options)` is the placement on its own, `runnerTravel(time, options)` the path of a runner |
| `createBubbles({ bounds, count, seed })` | bubbles rising in the liquid (`bounds: vessel.inner`): `.update(time)`, `.at(index, time)` |
| `createSplash({ radius, height, duration, lobes, seed, irregular, body, tint, tintDistance, thickness })` | a drop impact in closed form: falling drop, a crown whose fingers differ in spacing, height and lean (`irregular` 0…1, seeded), satellite droplets; `body: 1` gives the water a thick rim and a wall that catches the light (0, the default, is a thin glassy sheet); `tint` colours it like the liquid. `.update(tau)` takes seconds since impact, so you slow, freeze or rewind time yourself; `.ripple(tau)` is the ring for the floor. `splashState(tau, options)` is the crown's size on its own |
| `createMotes({ count, bounds, beam })` | dust in a light beam that grows into bokeh discs: `.update(time, camera, { focus, range, bokeh })` |
| `lensBlur(stage, { taps })` | lens blur with a real focus plane: `.set(camera, { focus, range, max })` (distance, depth in focus, largest blur in pixels at 1080p). Use it in place of `stage.fx.dof` |
| `filmGrade(stage, { exposure, contrast, saturation, shadows, highlights, lift, dither, rolloff, tone, vignette })` | a grading pass before the final one: `.set(options)` per frame. `tone: 'true'` puts the tone curve here, before the overlay, and keeps hues: text and logos come out as written (`'film'` is ACES per channel; `toneCurve(value)` is the curve, `SEEN_GLSL` its inverse for shaders). `rolloff: [knee, ceiling]` (linear light; `true` is `[1, 3]`) bends highlights above the knee towards the ceiling, so a strip light on glass keeps its gradient instead of clipping to flat white |
| `stableShaders()` | runs when the kit loads: takes `isinf` out of three.js's shared transmission shader chunk, so every transmissive `MeshPhysicalMaterial` (not only `glassMaterial`) gives the same bytes on every page load. Returns `{ transmission: true }` when the chunk is clean |

Limits worth knowing: transmission in three.js is screen-space, so glass does not show other glass behind it and there are
no caustics (the floor takes a painted one through `caustic`); the mirror is planar, so only the floor reflects the scene.

### Planet

A whole planet from a seed, with no textures and no data: `createPlanet(options)` bakes the terrain and the weather into
cube maps once, then draws everything in one full-screen pass that traces the view ray through the atmosphere, the cloud
layer and down to the ground. All noise lives on the sphere, so there are no seams and no pinching at the poles, and the
detail follows the pixel footprint from a full disc down to a low orbit. Units are planet radii: the surface is at `1`,
a low orbit at about `1.06`. The film made with it is `src/compositions/orbital-dawn.js`.

```js
const stage = new Stage({ renderer, width, height, bloom: { strength: 0.3, radius: 0.8, threshold: 1 } });
const planet = createPlanet({ renderer, width, height, seed: 7, sun: [1, 0.1, 0.3] });
const camera = new THREE.PerspectiveCamera(36, width / height, 0.01, 100);
stage.add({ scene: planet.scene, camera, update({ globalFrame }) {
  const t = globalFrame / 30;
  camera.position.set(0, 0.4, 3.3); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  planet.update(t, camera, { exposure: planet.exposure(camera) });       // after the camera is placed
} });
```

| Option | Meaning |
| --- | --- |
| `seed`, `type` | the world: `'terran'` (default), `'desert'`, `'ice'`, `'gas'`, or `'any'` to let the seed choose |
| `land`, `temperature`, `moisture`, `mountains`, `ice`, `hue`, `palette` | fraction of land `0…1`, climate shifts, mountain height, extra ice, a hue turn in degrees, and single colours (`deep`, `shallow`, `desert`, `savanna`, `jungle`, `steppe`, `grass`, `forest`, `taiga`, `tundra`, `rock`, `snow`, `ice`) |
| `clouds` | cover `0…1`, `false`, or `{ cover, height, speed, density, cirrus }`. Fronts, cyclones, cellular decks and cirrus are baked by carrying noise along a swirling flow; small cumulus fill the gaps; each latitude drifts at its own speed |
| `atmosphere` | `{ height, rayleigh, mie, mieG, mieColor, ozone }` or `false` for an airless world |
| `cities`, `aurora`, `night`, `airglow`, `lightning` | strength of the city lights, the aurora ovals, the night-side glow, the airglow shell and the flashes in night storms (`0` turns each off) |
| `magneticPole` | `[lat, lon]` in degrees: the centre of the aurora ovals, to hang the curtains where the shot needs them |
| `rings`, `moons`, `storms` | `true` or `{ inner, outer, opacity, brightness, color }`; a count up to 2 or `[{ radius, distance, inclination, phase, period, seed, color }]`; number of storm systems (on a gas giant the first one is the great storm) |
| `sun`, `sunColor`, `sunPower` | direction to the sun, its colour and strength |
| `axis`, `tilt`, `day`, `spin` | the spin axis (or a lean in degrees), one turn in seconds, the turn at time 0 in degrees |
| `stars`, `flare` | `{ count, seed, brightness, milkyWay, tilt }` or `false`; strength of the lens glare, streak and ghosts |
| `radius`, `position`, `relief` | size and place in world units; strength of the terrain shading |
| `quality` | `'auto'` (default), `'draft'`, `'standard'`, `'high'`, or an object of your own numbers |

The planet returns `{ scene, mesh, stars, uniforms, recipe, quality, radius }` and:

| Method | What it does |
| --- | --- |
| `update(time, camera, { exposure, sun, rotation, cloudTime, auroraTime, zonal, moons, flare, stars, cities, night, airglow, moonlight })` | call every frame after placing the camera. `stars`, `cities`, `night` and `airglow` are gains for this frame (1 is as created): a daylight exposure hides them, a film may want them back. `moonlight: { from: [x, y, z], level: 0.03 }` lights the clouds, land and sea of the night side from a direction (off when left out); 0.05 to 0.1 reads next to a sunlit half. `moons: [[x, y, z]]` stages a transit by hand; the clocks default to `time` |
| `exposure(camera, { key, min, max })` | a light meter for what the camera sees (day side, night side, space, the sun itself). Pure; average its logarithm over the last second for an eye-like adaptation |
| `sunVisibility(camera)` | `[r, g, b]` of the sun as seen from the camera: red as it clears the limb, zero behind the planet |
| `toWorld(lat, lon, altitude, time)`, `locate(position, time)` | from a place on the globe to world space and back, with the spin at that time |
| `heightAt(lat, lon)`, `moonWorld(index, time)` | terrain height (0 is sea level) and a moon's world position |
| `dispose()` | frees the cube maps and textures |

The pure helpers work without a renderer: `planetRecipe(options)` (every number that defines the world),
`planetHeight(dir, recipe)`, `sunTransmittance(mu, altitude, atmosphere)`, `starCatalog({ seed, count })` and
`moonPosition(moon, time)`. `PLANET_TYPES` and `PLANET_QUALITY` list the presets.

Quality: `'auto'` is `high` on a GPU and `draft` under software GL (`VITHREE_GL=software`, CI). The levels change the
cube map size (1024, 512, 256), the scattering samples, the steps through the cloud layer (14, 6, 2), the number of
aurora curtains and stars. `orbital-dawn` renders at about 50 ms a frame at 1920×1080 on an Apple M-series laptop.

What is approximated: the atmosphere is single scattering with a Chapman-function sun term and a small fudge for the
rest, so twilight is a little darker than the real one; clouds are one marched layer plus a cirrus shell, so there are no
towering thunderheads seen side-on, and cloud shadows on the ground are soft; the aurora is three folded sheets, not a volume; the terrain is shaded, not
displaced, so mountains do not break the limb; moons are spheres with shaded craters. At `draft` the clouds are visibly
dithered.

### Promo

| | |
| --- | --- |
| `promo(spec)` | brand + product + template → composition. See [ads and social videos](promo.md) |
| `TEMPLATES` | `{ name: (spec) => blocks }`; add your own |
| `FORMATS` | `wide`, `square`, `portrait`, `reel`, `story` → `[width, height]` |
| `loadShape(script)` | async → `{ scene, size, parts }`: a solid built from a Sculta script by the vithree server (metres, +y up; `{ file }` reads a script from an address). Needs `sculta-3d` installed |
| `createProduct({ kind, color, accent, ink, label, sub, screens, url, fps, loop, cutout, shadow, glow, stable })` | async → `{ root, kind, sway, setScreen, clips, flat, ground, setLift }`, 1 unit tall; kinds `can`, `bottle`, `box`, `phone`, `image`, `video`, `model` (`PRODUCT_KINDS`). `url` is the address of the image, video or model. `clips` are the video clips to seek before each frame; `ground` is the shadow group of a cut-out image, to add to the scene yourself |
| `promoDesign(seed)` | the look `"design"` gives an ad: `{ seed, palette, colors, pattern, shapes }` |

### Patterns and palettes

`createPattern(spec)`, `patternsReady()`, `palette(spec)`, `design(seed, { cast })`, `typeface(spec)` and
`loadTypeface(face)`, and the name lists `MAKER_NAMES`, `HERO_NAMES`, `GEO_NAMES`, `ICON_NAMES` (together in
`PATTERN_FAMILIES`), `PALETTE_NAMES` and `TYPEFACE_NAMES`. See [patterns.md](patterns.md).

### Landscape and city

`createLandscape({ renderer, aspect })`, `createCity(options)` and their helpers are described in
[models.md](models.md); `first-light.js`, `fox-run.js` and `after-dark.js` in `src/compositions/` use them.

### Forest: seasons, hooks and precipitation

`createForest(options)` is introduced in [models.md](models.md#a-forest-createforest) (sun, fog, light shafts, shadows). This
section covers the seasons, the clearings, the shader hook and the layers that fall. `first-snow.js` in `src/compositions/`
uses all of it.

```js
import { createForest, createPrecipitation } from 'vithree/kit';

const forest = createForest({ renderer, width, height, seed: 4, season: 'autumn', clear: [[83, 34, 1.2]] });
const flakes = createPrecipitation({ kind: 'snow', forest });          // shares the forest's wind, fog, sun and shadows
forest.scene.add(flakes);

// every frame, after placing the camera:
forest.update(t, camera, { season: ['autumn', 'winter', u], leaves: 0.4 * (1 - u) });
flakes.update(t, camera, { amount: u });                               // after forest.update
```

**Seasons.** A season is a set of numbers, all `0…1`, so everything can be animated. Give any of them (or `season`) to
`createForest` to build the seasonal forest, then change them in `update`. A forest built without them is the summer forest
of `deep-forest`, and passing a season to its `update` is an error.

| Option | Meaning | spring | summer | autumn | winter |
| --- | --- | --- | --- | --- | --- |
| `snow` | snow on the ground, rocks, boughs and the upper side of every branch. From about `0.1` a dusting, `0.4` patches between the grass, `1` a closed blanket | 0 | 0 | 0 | 1 |
| `leaves` | leaves still on the broadleaf trees and shrubs. They go one by one, each tree at its own time; `0` leaves bare branches | 0.8 | 1 | 0.7 | 0 |
| `autumn` | leaves turn, each tree to its own colour, and litter gathers under the trees | 0 | 0 | 1 | 1 |
| `fresh`, `blossom` | light spring green; the share of blossom on the flowering trees | 1, 0.85 | 0, 0 | 0, 0 | 0, 0 |
| `dry` | grass and ferns turn to straw | 0 | 0 | 0.6 | 1 |
| `ice` | the river freezes from the banks; `1` closes it | 0 | 0 | 0 | 0.8 |

`season` is a name or `[from, to, mix]`. It also sets the sun, `fog` and `motes`; your own `sun`, `fog` and `motes` win.
`forestSeason(from, to, mix)` returns the same numbers as a plain object, and `FOREST_SEASONS` lists the names. Snow is
bright: lower `renderer.toneMappingExposure` to about `0.33` for a winter that is `0.5` in summer. `heightAt` does not change
with the snow: the ground surface is the snow surface, and the grass sinks into it.

**Trees, ground and sunlight.** Four options of `createForest` that the `forest` set of a screenplay turns on by itself. Without
them the forest looks as it always did.

| Option | Default | Meaning |
| --- | --- | --- |
| `trees` | `'mixed'` | `mixed` puts conifers on the heights and broadleaf trees in the valleys, in groups; `broadleaf` keeps at most one conifer in six, `conifer` at most one broadleaf in seven. `seed` moves the groups |
| `flora` | `0` | flowers in drifts, mushrooms, fallen logs and stumps. The season sizes them: flowers in spring, mushrooms in autumn, none under snow |
| `dapple` | `0` | patches of sunlight that move with the wind, on every surface: a strength, or `{ amount, cover, shade }` (share kept in leaf shade, light left in it) |
| `path` | `null` | a trodden path through `{ x, z }` in the compass direction `deg`; trees, grass and stones keep off it |

**Clearings.** `clearings` is a list of ellipses without trees. As an array: `[x, z, rx, rz, degrees]`.

| Number | Meaning |
| --- | --- |
| `x`, `z` | centre, in metres |
| `rx`, `rz` | half-widths in metres along the ellipse's own two axes. Trees thin out from about 0.7 of this distance and are at full density at 1.2. `rz` defaults to `rx` |
| `degrees` | the compass direction the `rz` axis points to: `0` is `+z`, `90` is `+x`. The sun's azimuth uses the same angle, so `[x, z, 42, 125, azimuth]` opens a corridor that lets the sun in |

As an object a clearing also controls its grass: `{ x, z, rx, rz, deg, grass: { height: 0.3, density: 0.6 } }`, both as
multipliers. `grass: { height, density }` on `createForest` does the same for the whole forest.

Conifers near the camera change to full branches with separate needle sprigs, and in winter snow cushions, between 20 and 27 metres.
`near: [d0, d1]` moves that distance and `near: false` turns it off; `quality: 'draft'` never uses it.

To keep a place free for a prop, use `clear: [[x, z, r]]` or call `forest.clear(x, z, r)` once in `setup()`, never while
rendering. It removes grass, ferns, stones, shrubs and any tree standing within `r` metres.

| Returned | |
| --- | --- |
| `heightAt(x, z)`, `normalAt(x, z, target?)` | ground height, and the ground's normal as a `Vector3`, to stand a prop on a slope |
| `grassAt(x, z)`, `coverAt(x, z)` | the grass multipliers `{ height, density }`, and the tree cover `0…1` |
| `clear(x, z, r)` | see above |
| `uniforms` | the shared uniforms (fog, wind, time) for your own materials |

**Shader hook.** `onShade({ part, uniforms })` is called once per part when the forest is built. Return GLSL for that part, or
nothing. The parts are `ground`, `bark`, `leaf`, `needle`, `fern`, `grass`, `rock` and `water`.

```js
const moss = { value: 0 };                                             // animate moss.value while rendering
createForest({
  renderer, width, height,
  onShade({ part, uniforms }) {
    if (part !== 'bark') return;
    uniforms.uMoss = moss;
    return {
      pars: 'uniform float uMoss;',                                    // declarations and functions
      color: 'color = mix(color, vec3(0.05, 0.12, 0.02), uMoss * forestNoise(worldPos.xz * 3.0));',
    };
  },
});
```

`color` runs before lighting, on the linear surface colour. `light` runs after lighting and before the fog. (On `water` both
run after its lighting.) In both you can write `color` (`vec3`) and read `worldPos`, `worldNormal` (`vec3`), `snow` (`float`,
how much snow covers this pixel) and `forestNoise(vec2)`. Parts that return the same `pars` text share it. These names are
stable; the rest of the shader is not. For a material of your own that should fade into the same fog, put `FOREST_FOG` in its
fragment shader, spread `forest.uniforms` into its uniforms and call `fFog(color, worldPosition)`.

**Precipitation.** `createPrecipitation(options)` returns a mesh that surrounds the camera wherever it goes. Every particle's
position is a function of the time, so frames render in any order.

| Option | Meaning |
| --- | --- |
| `kind` | `'snow'`, `'rain'`, `'leaves'`, `'petals'`, `'pollen'` (`PRECIPITATION_KINDS`) |
| `forest` | what `createForest` returned. Without it, set `light` (colour), `wind` and `fog: { color, density }` yourself |
| `count`, `seed`, `size: [min, max]`, `color` | number of particles, seed, size in metres, one colour or a list |
| `speed`, `drift`, `sway` | fall in m/s, how fast the wind carries it, side-to-side swing in metres |
| `shutter` | exposure in seconds: rain and flakes smear along their motion for this long |
| `aperture`, `focus` | lens opening and focus distance in metres: flakes out of focus grow large and faint |
| `wind`, `opacity` | `[degrees, strength]` instead of the forest's wind; overall opacity |

`mesh.update(time, camera, { amount, focus, wind, travel })`: `amount` (`0…1`) is how many particles are visible and can be
animated. For a time-lapse pass a faster clock as `time`. The wind must stay constant, because the distance travelled is
wind × time; for a changing wind pass the distance itself as `travel: [x, z]`. The ground does not fill up by itself: animate
the forest's `snow` along with it.

`quality: 'auto'` builds a smaller, coarser forest under software GL (`VITHREE_GL=software`, CI); `'draft'` forces it. The
default is `'high'`.

What is approximated: snow has no thickness on the ground beyond its shading, so there are no footprints or knee-deep drifts
in silhouette; snow on boughs is painted on the bough cards; rain leaves no splashes, ripples or wet surfaces; particles are
drawn far to near by layer, not sorted one by one; from the air, distant trees are crossed cards.

## Lake

```js
import { createLake } from 'vithree/kit';

const lake = createLake({ renderer, width, height, seed: 12, time: 'dusk', season: 'autumn', shore: 'jetty' });
lake.update(t, camera, { shadow: { focus: [0, 0, 0] } }); // every frame, after placing the camera
```

The shore of a mountain lake in metres, built on `createForest`: it returns the same object and takes the same options (seasons, `trees`, `flora`, `fog`,
`sun`, `quality`…). `[0, 0]` is on the beach, the water lies towards `-z` from about `z = -4` and its surface is `y = 0`.

| Option | Default | Meaning |
| --- | --- | --- |
| `time` | `'day'` | `dawn` (mist on the water), `day`, `dusk` (low sun with a glitter path), `night` (moon, stars) |
| `shore` | from the seed | `jetty`, `boat` or `wild` (driftwood) |
| `birds` | `9` | birds that cross the sky far away; none at night |
| `rain` | `0` | rings of drops on the water, 0…1 |

Also returned: `dist(x, z)` (metres to the waterline, negative on the water), `obstacles`, `shore`, `waterLevel`. The water draws the scene a second
time at half size for its reflection, so a frame costs about as much as one of the forest.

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
| `smoothNormals`, `toonRamp`, `toon`, `setToonRim`, `outline`, `restyle` | cel shading and ink lines | [Cartoon](#cartoon) |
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
| `createPerson(options)` | the human behind `kind: 'person'`; `createCharacter` calls it | [screenplay.md → People](screenplay.md#people) |
| `personVariant(seed, { age, sex }?)` | the person a seed invents, as cast fields | [screenplay.md → People](screenplay.md#people) |
| `PERSON_AGES`, `PERSON_BUILDS`, `PERSON_HAIR`, `PERSON_WEAR` | the words a person accepts; `PERSON_WEAR` has a list per garment | [screenplay.md → People](screenplay.md#people) |
| `variant(kind, seed)` | the options a seed picks for a kind; spread into `createCharacter` | [patterns.md → Characters from a seed](patterns.md#characters-from-a-seed) |
| `animalSpecies(spec)` | `'dog'`, `'cat'`, an animal's species, or `null` | [screenplay.md → Animals](screenplay.md#animals) |
| `naturalScale(spec)`, `NATURAL_SCALE` | the scale of an animal or food next to a person (1 for the rest); the table behind it | [screenplay.md → Sizes next to a person](screenplay.md#sizes-next-to-a-person) |
| `isBeast(spec)` | true for a four-legged kind with `style: 'real'`, the detailed animal | [screenplay.md → Animals beside a person](screenplay.md#animals-beside-a-person) |
| `quadShape(spec)` | a four-legged body from above → `{ head, nose, tail, headR, bodyR }`: distances from its centre along the way it faces, and radii | [screenplay.md → Animals](screenplay.md#animals) |
| `realistic(root, { fur })` | turns a cartoon character or prop into a lit one: standard materials, no outline, optional fur | [screenplay.md → Realistic worlds](screenplay.md#realistic-worlds) |
| `seatCircles(seat)`, `bodyCircles(scene, name, time)`, `findClashes(scene)` | what the staging and `lint` use to keep bodies apart: circles on the ground, and the moments when two overlap | [getting-started.md → Lint](getting-started.md#lint) |
| `CHARACTER_KINDS`, `QUAD_KINDS`, `ANIMAL_SPECIES` | name lists: two-legged kinds, four-legged kinds, species | [screenplay.md → Cast](screenplay.md#cast) |
| `createProp(options)`, `PROP_KINDS`, `FOOD_KINDS` | a stage prop; the prop kinds; the ones `eat` takes bites of | [screenplay.md → Props](screenplay.md#props) |
| `createModelActor(options)`, `MODEL_PRESETS`, `faceMorphs(names)` | a rigged glTF character; the bundled ones; lip sync and blinks for ARKit or Oculus morph names | [screenplay.md → Rigged characters](screenplay.md#rigged-characters) |
| `createSet(spec, options)`, `SET_NAMES` | a dressed set; the preset names (`forest`, `lake`, `home` and `street` are worlds: `createWorld` builds them) | [screenplay.md → Sets](screenplay.md#sets) |
| `createWeather(spec, { seed })` | falling rain, snow, leaves or petals for any scene → `{ type, mesh, update(time) }` | [screenplay.md → Sets](screenplay.md#sets) |
| `createWorld(spec, ctx)`, `prepareWorld(world, ctx)`, `viewCost(world, eye, targets)`, `worldSeed(seed)`, `WORLD_NAMES`, `WORLD_TIMES` | realistic places a film plays in | [Worlds](#worlds) |
| `furnish(target, options)`, `FURNITURE_KINDS`, `WALLART_KINDS` | furnishes a room from a seed; the pieces it knows | [patterns.md → Rooms and worlds](patterns.md#rooms-and-worlds-from-a-seed) |
| `worldPreset(seed, options)`, `FLORA_KINDS` | a generated outdoor world as a set preset; its tree kinds | [patterns.md → Rooms and worlds](patterns.md#rooms-and-worlds-from-a-seed) |
| `LOOKS`, `LOOK_NAMES` | the painterly looks and their names | [screenplay.md → Looks](screenplay.md#looks) |
| `createBand(ctx, options)`, `autoScore(band, options)`, `MUSIC_STYLES` | a synthesized band, generated music, the style names | [Kit](#kit-vithreekit), [cartoon guide](cartoon-guide.md) |
| `promo(spec)`, `TEMPLATES`, `FORMATS` | ads and social videos | [promo.md](promo.md) |
| `promoDesign(seed)` | the look a design seed gives an ad | [Promo](#promo) |
| `createDevice(options)`, `DEVICE_KINDS`, `DEVICE_VIEWPORTS`, `SCREEN_TRANSITIONS` | a browser window, laptop, desktop, tablet or phone with real screens | [promo.md → Devices and screens](promo.md#devices-and-screens) |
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
| `lensBlur(stage, options)`, `filmGrade(stage, options)`, `stableShaders()` | lens blur with a focus plane; a grading pass with highlight roll-off; transmission shaders that compile the same on every page load | [Light stage](#light-stage) |
| `createPlanet(options)`, `planetRecipe(options)`, `PLANET_TYPES`, `PLANET_QUALITY`, `planetQuality(renderer, quality)` | a procedural planet in one full-screen pass (terrain, ocean, clouds, atmosphere, city lights, aurora, moons, rings, stars); its recipe from a seed; world types and quality levels | [Planet](#planet) |
| `planetHeight(dir, recipe)`, `sunTransmittance(mu, altitude, atmosphere)`, `starCatalog(options)`, `moonPosition(moon, time)` | pure helpers: terrain height, sunlight left after the atmosphere, seeded stars, a moon's orbit | [Planet](#planet) |
| `createLandscape(options)`, `terrainHeight(x, z)` | terrain, lake, sky, forest and sun in one call; the terrain height at a point (water is y = 0) | [models.md](models.md) |
| `fbm(x, y, octaves, period)`, `fade(t)`, `sstep(a, b, x)` | seeded fractal noise 0…1 and two smoothsteps, as used by the landscape | — |
| `createOcean(options)`, `oceanWaves(options)` | open water; its wave table | [Ocean](#ocean) |
| `createForest(options)`, `forestLayout(options)`, `forestHeight(x, z, seed)`, `forestCover(x, z, options)`, `createFlock(options)` | a forest at dawn; its tree placement, terrain and density as pure helpers; a flock of birds | [Forest](#forest-seasons-hooks-and-precipitation), [models.md](models.md#a-forest-createforest) |
| `forestSeason(from, to, mix)`, `FOREST_SEASONS`, `FOREST_FOG` | the numbers behind a season or a blend of two; the season names; the forest's fog as GLSL for your own materials | [Forest](#forest-seasons-hooks-and-precipitation) |
| `FOREST_TREES` | the names of the tree mixes: `mixed`, `broadleaf`, `conifer` | [Forest](#forest-seasons-hooks-and-precipitation) |
| `createLake(options)`, `LAKE_TIMES`, `LAKE_SHORES` | the shore of a mountain lake; its times of day; what can lie on the shore | [Lake](#lake) |
| `createPrecipitation(options)`, `PRECIPITATION_KINDS` | snow, rain, leaves, petals or pollen around the camera; the kinds | [Forest](#forest-seasons-hooks-and-precipitation) |
| `createCity(options)`, `cityLayout(options)` | a rainy night city; its plan as plain data | [models.md](models.md) |
| `createRain`, `createLightCones`, `createLightCone`, `createLightning`, `lightningFlash(dt)`, `createStormSky`, `neonColor(t)`, `CITY_FX_LAYER` | the city's weather and lights on their own | [models.md](models.md) |

## `vithree/node`

Rendering from a program. Each function runs the command line in a process of its own and resolves with what it made.

| Function | Resolves with |
| --- | --- |
| `render(film, options)` | `{ file, captions, seconds, log }` |
| `still(film, { frame, out, scale })` | `{ files, log }` |
| `info(film, options)` | the data of `vithree info --json`: `frames`, `fps`, `steps`, `vars`, … |
| `lint(film, options)` | the data of `vithree lint --json`: `errors`, `warnings`, `issues` |

Options are those of the command line in camel case (`{ scale: 0.5, noCache: true, captions: 'srt' }`), plus `vars` (values for the
`{{name}}` places), `project` (the folder with `films/`), `onProgress({ frame, frames, ratio })`, `onLog(line)`, `signal` and `env`.
A command that fails rejects with an `Error`: `message` is its ✖ line, `code` the exit code, `output` everything it printed.
Types: `types/node.d.ts`. → [getting-started.md](getting-started.md#from-node)
