# Cartoon guide

This walks through how `src/compositions/little-bot` is put together, so you can make your own.
A film has five parts: **characters**, a **world**, a **story** (poses over time), **shots** (cameras), and **sound**.

## 1. The look: cel shading and outlines

```js
import { toon, outline, smoothNormals } from 'vithree';

const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.3, 8, 24), toon(0x2ec4b6));
outline(character, { aspect: width / height });   // once, after the character is built
```

- `toon(color, { steps })` is a `MeshToonMaterial` with a stepped ramp. It reacts to normal three.js lights and shadows.
- `outline(root)` adds an inverted-hull ink line to every mesh under `root`. Thickness is in screen space, so lines stay even as the camera moves.
- Outlines need **smooth normals**. Spheres, capsules and `RoundedBoxGeometry` work as they are. For extruded or imported geometry with hard edges, pass it through `smoothNormals(geometry)` first. Set `mesh.userData.noOutline = true` to skip a mesh.

## 2. A character is a function of a pose

Build the character from groups (pivots), and expose one `apply(pose)` method:

```js
export function createBot() {
  const root = new THREE.Group();
  const armL = new THREE.Group();          // pivot at the shoulder
  …
  return {
    root,
    apply(p) {
      root.position.set(p.x ?? 0, p.y ?? 0, 0);
      armL.rotation.z = p.armL ?? 0.1;
      const s = p.squash ?? 1;             // squash & stretch, volume-preserving
      rig.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
    },
  };
}
```

**Faces** are the cheapest way to get expression: draw eyes and a mouth on a 2D canvas, use it as a texture, redraw every frame from `{ mood, blink, lookX, lookY, mouth }`. See `bot.js` and `star.js`.

Have a rigged model instead? Use it directly:

```js
const hero = await loadActor('/models/hero.glb');      // put files in /public
scene.add(hero.root);
hero.schedule([
  { clip: 'Idle', from: 0 },
  { clip: 'Walk', from: 90, fade: 12 },
  { clip: 'Wave', from: 240, fade: 8, loop: false },
]);
// in render():
hero.seek(frame, fps);
```

## 3. The story: poses over time

Describe motion with keyframe tracks and combine them in one pure function:

```js
import { track, steps, pulseAt, Easing } from 'vithree';

const x = track([[0, -3], [120, 0], [300, 0], [360, 2, Easing.outCubic]]);
const mood = steps([[0, 'normal'], [130, 'wow'], [300, 'happy']]);

function botPose(frame) {
  const p = { x: x(frame), face: { mood: mood(frame) } };
  p.squash = 1 - 0.25 * pulseAt(frame, 200, 12);       // anticipation before a jump
  const u = (frame - 210) / 38;
  if (u > 0 && u < 1) p.y = 1.4 * 4 * u * (1 - u);     // ballistic arc
  return p;
}
```

Classic animation principles map cleanly to functions:

| Principle | How |
| --- | --- |
| Squash & stretch | scale `(1/√s, s, 1/√s)` |
| Anticipation | a `pulseAt` squash a few frames before the move |
| Follow-through | evaluate the same function slightly in the past: `sway(beat - 0.18)` |
| Arcs | `4u(1-u)` for jumps, Bézier curves for flights |
| Timing to music | `ctx.beat`, `beatPulse(beat)`, `fract(beat)` |

A **walk** on a tiny planet is the planet rotating under a character who stays put; leg and arm swing come from `sin(phase)`, where `phase` follows the distance travelled.

## 4. Shots: many cameras, one world

`Stage` plays scenes on a timeline. For a film, each *shot* is the same world seen by a different camera:

```js
const shot = (from, duration, fov, set, transition = null) => {
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 1000);
  return { from, duration, transition, scene: {
    scene: world.scene, camera,
    update(ctx) { updateWorld(ctx.globalFrame); set(ctx.frame, camera); },
  }};
};

stage.add(wide.scene, wide);                      // hard cut
stage.add(closeUp.scene, { ...closeUp, transition: { type: 'fade', frames: 24 } });
```

`ctx.frame` is local to the shot, `ctx.globalFrame` is the film's frame. Transitions are `fade`, `glitch`, `zoom` and `whip`.

## 5. Dialogue, lip sync, subtitles

```js
import { speech, Subtitles, createOverlay } from 'vithree';

const line = speech('Hi there!', { at: 2.0, pitch: 640, rate: 13 });

// audio():   line.render(ctx, destination)
// render():  star.apply({ face: { mouth: line.mouth(time) } })

const overlay = createOverlay(aspect);
stage.overlay = overlay;
const subs = new Subtitles([{ from: 120, to: 200, text: line.text, speaker: 'STAR', color: '#ffd23f' }], { aspect });
overlay.add(subs, (ctx) => subs.update(ctx));
```

The voice is synthesized ("animalese"), so the mouth timing is known exactly without analysing audio.
Keep all lines in one module (`dialogue.js`) so sound, mouths and subtitles can never drift apart.

## 6. Music and sound effects

`audio(ctx)` receives an `OfflineAudioContext`. Schedule oscillators, noise and filters at absolute times;
because you also know the frame of every story beat, sound effects line up by construction (`frame / fps`).
`music.js` in `little-bot` has small reusable instruments: marimba, bell, pizzicato, kick, clap, whoosh, boing.

## Checklist before rendering

- `npm run still <film> -- --frame a,b,c` on the key poses of every shot.
- Scrub backwards in the studio. If something looks different going backwards, some state is leaking between frames.
- Check highlights: toon materials under several lights add up fast; keep point lights away from surfaces.
