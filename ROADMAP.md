# Roadmap

**The goal:** anyone who can describe a scene should be able to ship an animated film — and anyone who can
write three.js should have no ceiling. Text in, film out, with every layer underneath open for editing.

vithree is built in three layers. Each one is usable alone, and each higher layer is only a convenience over the one below.

| Layer | You write | Status |
| --- | --- | --- |
| **Screenplay** — `film()` | a cast and a list of steps | working: 3 character kinds, 3 sets, 17 actions, 7 shot types, auto score, vertical re-framing |
| **Toolkit** — `vithree`, `vithree/kit` | characters, keyframes, shots, sound | working: toon shading, outlines, tracks, speech + lip sync, subtitles, glTF actors, instruments |
| **Engine** — runtime + renderer | any three.js scene as a function of the frame | working: parallel deterministic rendering to mp4, audio synthesis and analysis, studio |

## Next

**Screenplay**
- More actions: sit, pick up / hand over a prop, point, hug, fall, sleep; emotions that blend instead of switch.
- Props and set pieces as cast members (ball, balloon, door, vehicle); interiors; weather and time of day.
- Multi-scene films: `scenes: [{ set, script }]` with transitions between locations.
- Camera language: over-the-shoulder, tracking, whip pan, rack focus (depth of field), shake on impacts.
- Scripts as JSON/YAML files, so non-programmers and language models can author films directly.

**Characters**
- More kinds (humanoid, quadruped, bird), accessories, and a parametric face rig with visemes.
- glTF characters as cast members: map `walk` / `wave` / `say` onto a model's own clips.
- Inverse kinematics for feet and hands; secondary motion (ears, tails, antennae) as closed-form springs.

**Sound**
- Real speech: plug in recorded lines or a TTS provider, with phoneme-driven lip sync.
- External audio files and stems; a larger instrument and sound-effect library; score that follows scene mood.

**Engine**
- npm package and `npm create vithree`; TypeScript types.
- WebGPU / TSL renderer path; motion blur by sub-frame accumulation; alpha output (ProRes 4444, WebM).
- Distributed rendering (frames are independent, so this is a scheduling problem) and a GitHub Action.
- Verified Linux and Windows rendering; software-GL fallback for CI.

**Studio**
- Timeline with shots, lines and marks; click a step to jump to it; live reload that keeps the playhead.
- Edit the screenplay in the browser and write it back to the file.

## Not goals

- A general video editor. vithree renders what code describes; it does not cut footage.
- An HTML/CSS layer. The WebGL canvas is the frame.
