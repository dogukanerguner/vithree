# Roadmap

**The goal:** anyone who can describe a scene should be able to ship an animated film — and anyone who can
write three.js should have no ceiling. Text in, film out, with every layer underneath open for editing.

vithree is built in three layers. Each one is usable alone, and each higher layer is only a convenience over the one below.

| Layer | You write | Status |
| --- | --- | --- |
| **Screenplay** — `film()` | a cast and a list of steps | working: 12 character kinds (cartoon characters with seeded builds, people and animals with modelled faces, cloth and fur, glTF models, cut-outs), 23 props, a realistic forest, lake, street and 14 rooms with doors that open and a kitchen fridge, 57 actions, multi-location films, JSON screenplays with a schema, auto score, vertical and square re-framing, a lint that measures picture and motion |
| **Promo** — `promo()` | a brand, a product and copy | working: 9 templates, 6 product kinds (incl. your own image or model), logos, 4 formats from one file, scenes cut on the beat of real music |
| **Toolkit** — `vithree`, `vithree/kit` | characters, keyframes, shots, sound | working: toon shading, outlines, tracks, speech + lip sync, subtitles, glTF actors, instruments |
| **Engine** — runtime + renderer | any three.js scene as a function of the frame | working: parallel deterministic rendering to mp4, audio synthesis and analysis, studio |

## Next

**Screenplay**
- More actions: carry on the head, push and pull, open a drawer or a cupboard, ride. (`pick`, `put`, `take`, `eat`, `carry`, `door` and `open`/`close` for the fridge exist.)
- A door that leads somewhere: walk from the street into the house in one scene. (Doors open onto a corridor today.)
- More set pieces (vehicles, a garden, a school yard); per-scene tempo.
- Camera language: crane moves, a hand-held feel, a dolly zoom. (Over-the-shoulder, tracking, whip pan, rack focus, orbit, push, shake and depth of field exist.)
- A `vithree write "<idea>"` command that asks a language model for a screenplay and validates it against the schema.

**Promo**
- Shapes from text (`"shape"` on a `model` product, `loadShape`) exist for ad products and screenplay props (`"kind": "shape"`); next: printed labels on them.
- More templates. (Carousel, feature tour, unboxing, comparison, price drop, video on any screen, cut-out photos and brand kits exist.)
- Hand-drawn canvases in older code compositions still use the GPU canvas; kit text is software-rasterised and bit-identical across page loads.
- Brand kits (colours, fonts, logo) shared across videos.

**Characters**
- More looks (chiaroscuro, cubist planes, ink wash) and looks for promos.
- Designs beyond the studio room: patterned outdoor sets, furniture and set pieces drawn from the design; more title typefaces.
- More kinds (adult, birds that fly, riders; four-legged animals exist), more accessories (glasses, scarves, backpacks), and a parametric face rig with visemes.
- glTF characters as cast members: map `walk` / `wave` / `say` onto a model's own clips.
- Inverse kinematics for feet and hands; secondary motion (ears, tails, antennae) as closed-form springs.

**Realistic scenes**
- City: traffic lights and lane discipline, facade relief, pedestrians with umbrellas. (`createCity`, `createRain`, light cones and lightning exist.)
- Ocean: reflections of floating objects, foam trails, an underwater camera. (`createOcean` exists.)

**Sound**
- Phoneme-driven lip sync for recorded lines (today: loudness envelope); more TTS providers.
- Stems and per-scene music; a larger instrument and sound-effect library; score that follows scene mood.

**Engine**
- Publish to npm (it installs from GitHub and runs in any folder today) and `npm create vithree`. (Type declarations exist.)
- WebGPU / TSL renderer path; (`render --as webm | mov | gif`, `--motion-blur` by sub-frame accumulation, and alpha output — `alpha: true` in a composition, `"background": "transparent"` in a screenplay or an ad; VP9 and ProRes 4444 — exist.)
- Distributed rendering (frames are independent, so this is a scheduling problem) (a Render workflow for GitHub Actions exists).
- Verified Windows rendering and Linux with a GPU (software GL works today, slowly); faster readback under software GL.

**Studio**
- Drag steps on the timeline to retime them; drag characters on the stage to set positions. (Editing the JSON in the browser exists.)

## Not goals

- A general video editor. vithree renders what code describes; it does not cut footage.
- An HTML/CSS layer. The WebGL canvas is the frame.
