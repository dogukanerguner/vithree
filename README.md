<h1 align="center">vithree</h1>

<p align="center">
  <b>Write three.js. Get a film.</b><br/>
  Code-driven, frame-accurate 3D video — cartoons, motion graphics, promos — rendered straight from WebGL to mp4, with sound.
</p>

<p align="center">
  <a href="https://dogukanerguner.github.io/vithree/"><b>Website and gallery (with sound)</b></a> ·
  <a href="docs/getting-started.md">Getting started</a> ·
  <a href="AGENTS.md">For AI agents</a> ·
  <a href="https://github.com/dogukanerguner/vithree/discussions">Discussions</a> ·
  <a href="README.tr.md">Türkçe</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-ff5d3b" /></a>
  <a href="https://github.com/dogukanerguner/vithree/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/dogukanerguner/vithree?color=ffc247" /></a>
  <a href="https://github.com/dogukanerguner/vithree/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/dogukanerguner/vithree?style=flat&color=5ee6c4" /></a>
  <a href="https://github.com/dogukanerguner/vithree/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/dogukanerguner/vithree/actions/workflows/ci.yml/badge.svg" /></a>
  <img alt="Built on three.js" src="https://img.shields.io/badge/built%20on-three.js-111" />
</p>

<p align="center">
  <a href="https://dogukanerguner.github.io/vithree/"><img src="docs/media/catch-with-json.gif" width="100%" alt="A JSON screenplay on the left, the cartoon it renders on the right" /></a>
</p>

<p align="center">
  <a href="https://dogukanerguner.github.io/vithree/"><img src="docs/media/little-bot.gif" width="49%" alt="Little Bot — a cartoon short rendered from code" /></a>
  <a href="https://dogukanerguner.github.io/vithree/"><img src="docs/media/showreel.gif" width="49%" alt="vithree showreel" /></a>
</p>

<p align="center">
  <sub>Both clips are in this repo as code. No video files, no audio files, no 3D models — every pixel and every sample is generated.<br/>
  <a href="https://dogukanerguner.github.io/vithree/">▶ Watch everything in the gallery, with sound</a></sub>
</p>

---

Tools like Remotion and Hyperframes showed that **video can be code**. vithree applies that idea to real-time 3D:
your composition is a three.js scene, so anything three.js can draw — shaders, PBR materials, instancing,
GPU particles, skeletal animation, post-processing — can become a video.

## Your first video

You need Node 20+, `ffmpeg` and Chrome. In an empty folder:

```bash
mkdir my-videos && cd my-videos
npm init -y                                  # keeps the install in this folder
npm install github:dogukanerguner/vithree
npx vithree new my-film                      # films/my-film.json, a short cartoon to edit
npx vithree render my-film                   # out/my-film.mp4, with sound
```

Open `films/my-film.json`, change a line, and look before you render again:

```bash
npx vithree info my-film                     # what happens when, and every mistake in the file
npx vithree sheet my-film                    # the whole film in one picture: out/my-film-sheet.png
npx vithree render my-film --scale 0.5       # a quick draft
npx vithree dev                              # or edit in the browser, with the film beside the text
```

An ad starts the same way: `npx vithree new my-ad --template product-launch`. More: [Getting started](docs/getting-started.md).

**Or look around the examples first**, in a checkout:

```bash
git clone --depth 1 https://github.com/dogukanerguner/vithree && cd vithree
npm install
npm run dev                    # studio: scrub the timeline, play with audio
npm run render little-bot      # → out/little-bot.mp4  (1920×1080, 60 fps, with sound)
```

Requirements: Node 20+, `ffmpeg` on your PATH, and Chrome or Chromium installed (set `CHROME_PATH` if it lives somewhere unusual; on Windows, Edge is used when there is no Chrome). Linux and Windows are tested in CI on every change, macOS on the development machine: [Windows setup](docs/getting-started.md#windows).

| | vithree | Remotion | Hyperframes |
| --- | --- | --- | --- |
| The frame is | a three.js / WebGL scene | a React component (DOM) | an HTML page |
| 3D | native | through a React Three Fiber integration | whatever the page embeds |
| HTML / CSS layout | no — canvas only | yes | yes |
| Built-in characters, lip sync, screenplay | yes | no | no |
| Maturity | new, one maintainer | years of production use, cloud rendering | backed by a company |
| Licence | MIT | source-available; company licence above a team size | open source |

<sub>Written December 2026 from each project's public documentation; check them for the current state. If your video is mostly text, layout and data, use one of the others. If it is a world with a camera in it, try this.</sub>

## Ask your AI agent for a cartoon

A screenplay is plain data with a [JSON schema](docs/screenplay.schema.json) and error messages that name the step that is wrong,
so a coding agent can write one, render stills, look at them and fix its own framing. [AGENTS.md](AGENTS.md) tells it how.

> *"Make me a short cartoon: a robot finds a lonely balloon at night and makes a friend."*

<p align="center"><img src="docs/media/moonlight-stills.jpg" width="100%" alt="Stills from Moonlight, a film written by an AI agent" /></p>

That prompt, given to Claude Code with nothing but this repo, produced [`films/moonlight.json`](films/moonlight.json): a 28-second film,
rendered after four rounds of the agent checking its own stills. The file is committed as the agent left it.

### As a Claude Code skill

vithree ships as a skill, so the agent knows how to make a video in any project:

```
/plugin install vithree --marketplace dogukanerguner/vithree
```

or copy `skills/vithree` into `~/.claude/skills/`. Then ask for a cartoon or an ad; the skill finds or sets up a
checkout, writes the JSON, checks stills and renders.

## Cartoon or realistic? Decide first

This choice decides which kit you use, and changing it later means starting again. If the request does not say, ask, or
say which one you picked.

| | Cartoon | Realistic place | Photoreal product |
| --- | --- | --- | --- |
| You get | cel-shaded characters who walk, talk and lip-sync | forest, mountain lake, ocean, city, a planet from orbit | a perfume, can, bottle, box or phone on a light stage |
| You write | a screenplay (`"cast"`, `"script"`) | code: `createForest`, `createOcean`, `createLandscape`, `createCity`, `createPlanet` | a promo with `"stage": true`, or the `premium` template |
| Start from | `films/catch.json` | `deep-forest`, `open-water`, `first-light`, `after-dark`, `orbital-dawn` in `src/compositions/` | `templates/premium.json`, `films/asli.json` |

The first two mix: `"set": { "preset": "forest" }`, `"lake"`, `"home"` (a furnished room) or `"street"` puts the cast in a realistic place (`films/forest-friends.json`, `films/the-guest.json`). There, `"kind": "person"` is a human made from code in the style of an animated feature (`films/snowflake.json`).

**Not possible:** photoreal people or animals made from code, or the likeness of a real person. `person` is stylised (think animated
feature, not photograph) and the other kinds are cartoons in any light. For a photoreal
character bring a rigged glTF file ([docs/models.md](docs/models.md)). Say so before you start, not after the render.

**The loop:** `info` (what happens when) → `still` (look at frames) → `sheet` (the whole film in one image) → `lint` (what you
missed) → `render`. After a small fix, `render --changed` draws only the frames that differ.

## A film is a screenplay

The fastest way in: describe a cast and a script. The kit builds the characters, the set, the camera work,
the lip-synced voices, subtitles, sound effects and a score — and you get an mp4.

```js
import { film } from 'vithree/kit';

export default film({
  id: 'first-hello',
  set: 'meadow',
  music: 'playful',
  cast: {
    pip:  { kind: 'critter', color: '#ff9ec2', at: [-5.2, 0.2] },
    bolt: { kind: 'robot',   color: '#2ec4b6', at: [1.5, 0] },
  },
  script: [
    { shot: 'wide', title: 'FIRST HELLO', for: 2.6 },
    { shot: 'full:pip', pip: ['walk', { to: [-0.6, 0.2] }] },
    { shot: 'two', pip: ['say', 'Um... hello?'] },
    { shot: 'close:bolt', bolt: 'surprise' },
    { bolt: ['say', 'Oh! A visitor!'] },
    { shot: 'wide', pip: 'cheer', bolt: 'jump' },
  ],
});
```

<p align="center"><img src="docs/media/first-hello.gif" width="62%" alt="First Hello — a film compiled from a screenplay" /></p>
<p align="center"><img src="docs/media/first-hello-stills.jpg" width="100%" alt="The same screenplay in 16:9 and 9:16" /></p>

```bash
npm run new my-film -- --code     # scaffolds src/compositions/my-film from this template
npm run render my-film
```

The studio (`npm run dev`) is a director's timeline: every step, shot and line of the screenplay is a clickable block,
with frame-accurate keys (`←/→`, `[ ]`, `L` to loop a step, `S` to save a PNG), a searchable film picker, and live reload
that stays on the frame you were looking at. A mistake in a screenplay is shown with its step number instead of a blank canvas.

Press `E` to edit in the browser: a JSON editor beside the player with completion from the schema, step-level
errors, one-click add / duplicate / move step, a new-film dialog, and save-to-file that keeps your frame.

Or do not read the JSON at all. In a screenplay film, drag a step's right edge on the timeline to change how long it
lasts, drag the step to move it, and drag a character in the picture to where it should stand. Each drag is one small
edit to `films/<name>.json` (the rest of the file is left exactly as it was), and `⌘Z` / `Ctrl+Z` takes it back.

<p align="center"><img src="docs/media/studio.jpg" width="86%" alt="The studio: a character being dragged on the ground, the screenplay's steps on the timeline, and the film's JSON beside the player" /></p>

The script is plain data, so it can be written by hand, generated, or produced by a language model.
Changing `size: [1080, 1920]` re-frames every shot for vertical video. When the screenplay is not enough,
drop down a level: everything it uses (`createCharacter`, `createSet`, `createBand`, `Stage`) is public.

The same thing works with no code at all: drop a `films/my-film.json` next to the examples (`npm run new my-film`).

<p align="center"><img src="docs/media/catch-stills.jpg" width="100%" alt="Stills from Catch!, a film defined by a JSON file" /></p>

Voices and music can be real: `npm run voice my-film` records the dialogue with ElevenLabs and re-times the film and the lip sync to the recordings, and `music: { file }` plays a track from `films/music/`.

**Or leave cartoons behind entirely.** `first-light` is a 24-second flight at sunrise over procedural mountains, a lake with
real reflections, a physical sky and 70,000 trees — no assets, every pixel computed from the frame number
(`src/compositions/first-light.js`).

<p align="center"><img src="docs/media/first-light.jpg" width="100%" alt="First Light: a procedural mountain lake at sunrise" /></p>

**45 skills, one field.** `"skills": { "rain": 1, "planarReflection": 1, "lighting": "neon" }` turns a plain set into a wet city at
dusk. Fur shells, interior mapping, global illumination, volumetric clouds, ray-traced glass and 25 more work on any film, ad or
composition, each with its own strength and start time ([docs/skills.md](docs/skills.md)). `skills-show` starts as a grey cube and gains all of them.

<p align="center"><img src="docs/media/skills.jpg" width="100%" alt="One scene in six steps, from a grey cube to a rainy city with a furry character and ray-traced glass" /></p>

**Depth of field** is one line: `stage.fx.dof = { focus, range, max }` in code, or `"dof": true` in a screenplay —
the focus follows the actor and titles stay sharp.

**Or a city.** `after-dark` is 4,433 procedurally different buildings in one draw call, in the rain: wet streets that
stretch the reflections, light cones in the haze, lightning, no assets. The pieces are in the kit: `createCity`,
`createRain`, `createLightCones`, `createLightning`.

<p align="center"><img src="docs/media/after-dark.jpg" width="100%" alt="After Dark: a procedural city at night" /></p>

**Bring your own models.** `loadModel()` plays glTF skeletal and keyframe animation from the frame number, so rigged
characters and animated scenes render deterministically like everything else: a fox running along the lakeshore
(`fox-run`), an animated diorama (`littlest-tokyo`). In a screenplay, `"kind": "model"` casts a rigged character
next to the cartoon ones — it walks, runs, waves and dances with its own clips (`films/robot-and-fox.json`). `createLandscape()` gives any composition the terrain, sky and water.

<p align="center"><img src="docs/media/models.jpg" width="100%" alt="A rigged fox running through the procedural landscape, the Littlest Tokyo glTF diorama, and a rigged robot in a screenplay" /></p>

**Not everything has to look like a cartoon.** One word — `"look"` — repaints a film: swirling brush strokes,
a woodblock print, abstract geometry, gold leaf, or a pond in three lights.

<p align="center"><img src="docs/media/looks.jpg" width="100%" alt="Five looks: starry night, great wave, composition, gold leaf, water lilies" /></p>

<p align="center"><img src="docs/media/animals.jpg" width="100%" alt="A dog, a cat and seeded animals: fox, bunny, pig, sheep, bear, cow, mouse, deer" /></p>

Animals walk on four legs and take every action a person does: `dog`, `cat`, and `animal` with a `species` (fox, bunny,
pig, sheep, bear, cow, mouse, deer) or just a `seed` (`films/fetch.json`).

<p align="center"><img src="docs/media/storybook.jpg" width="100%" alt="Rex and Miso: a narrated storybook with chapter cards" /></p>

<p align="center"><img src="docs/media/accessories.jpg" width="70%" alt="Kids, robots and animals told apart by glasses, scarves, bows, headphones and backpacks" /></p>

Accessories (glasses, scarf, bow, headphones, backpack) tell characters apart; food props are eaten bite by bite;
`carry` holds a gift in both arms while walking; animals carry in the mouth or on the back.

Tell a story: `narrate` gives a step a narrator's voice and an italic subtitle, `card` is a full-screen chapter card,
each scene can have its own `music` (`playful`, `gentle`, `upbeat`, `sad`, `tense`, `cinematic`, `lofi`, `corporate`, `electronic`), animals `bark`, `meow`, `purr`,
`moo`…, anyone can `eat`, and moods ease in instead of switching (`films/storybook.json`).

Six kinds of two-legged cartoon characters — robot, critter, blob, kid, bird and a creature invented from a seed — with hair, hats and colours to tell them apart,
and a camera that knows over-the-shoulder shots, orbits, push-ins and a shake for hard landings (`films/new-friend.json`).

<p align="center"><img src="docs/media/new-friend-stills.jpg" width="100%" alt="Stills from A New Friend: two kids and a bird" /></p>

Films can span several locations and use props that characters pick up and hand over — see
`src/compositions/the-gift` (meadow by day → night, a gift and a balloon).

<p align="center"><img src="docs/media/the-gift-stills.jpg" width="100%" alt="Stills from The Gift" /></p>

→ **[Screenplay reference](docs/screenplay.md)**

<p align="center"><img src="docs/media/beach-day.jpg" width="100%" alt="Beach Day: a robot shivers in the sun, gets an umbrella, and falls over by the ice cream sign" /></p>

`films/beach-day.json` is fifteen steps: a `beach` set, an umbrella that changes hands, a sign with words on it, and
the actions `shiver`, `think`, `clap`, `laugh`, `fall`, `facepalm` and `shrug`.

## Ads and social videos

Product ads, Instagram reels, app promos and sale posts come from templates. Fill in a brand, a product and the copy;
the layout re-flows for 16:9, 1:1, 4:5 and 9:16.

```bash
npm run new my-ad -- --template product-launch
npm run render my-ad
```

```json
{
  "template": "product-launch",
  "formats": ["wide", "reel", "square"],
  "brand": { "name": "FIZZ", "colors": { "bg": ["#ff6a13", "#ff9d0a"], "accent": "#fff1c9" } },
  "product": { "kind": "can", "label": "FIZZ", "sub": "Sparkling mango" },
  "headline": "MANGO FIZZ",
  "tagline": "Sparkling. Real fruit. Zero sugar.",
  "features": [{ "title": "Real mango", "body": "Pressed fruit, never flavouring." }],
  "cta": { "title": "Taste the sun", "button": "Shop now", "handle": "@drinkfizz" }
}
```

<p align="center"><img src="docs/media/promo-stills.jpg" width="100%" alt="Templates: product launch (wide and reel), app promo, event, testimonial, sale" /></p>

<p align="center"><img src="docs/media/ads-carousel-tour.jpg" width="100%" alt="Carousel with cut-out product photos, and a feature tour with callouts on a phone screen" /></p>

<p align="center"><img src="docs/media/ads-unboxing-comparison-price.jpg" width="100%" alt="An unboxing with confetti, an us-versus-them comparison table, and a price drop with a countdown" /></p>

**Your own site or app.** Point it at your running site. It takes the pictures, reads the colours and the words, and
writes a film you can edit (the words are a starting point):

```bash
npm run new launch -- --template website-launch --from http://localhost:3000   # also saas-demo, app-launch, changelog
```

<p align="center"><img src="docs/media/ads-launch.jpg" width="100%" alt="Launch videos for made-up products: a website in a browser window, a web app on a laptop with a cursor, a release on a desktop screen, and an app on a phone and a tablet" /></p>

`"template": "premium"` (or `"stage": true` on any ad with a product) shoots the same JSON on a photographic light
stage: real glass with liquid, brushed metal, a mirror floor, macro details with a focus pull, a splash.

<p align="center"><img src="docs/media/ads-premium.jpg" width="100%" alt="Two fragrance ads from the premium template, side by side: ASYA, an amber bottle with a brushed gold cap and a splash, and ASLI, a pink cut-glass flacon whose atomiser sprays a fine mist" /></p>

<p align="center"><img src="docs/media/ads-products.jpg" width="100%" alt="Products on the light stage: perfume, cut-glass flacon, serum, lipstick, jar, tumbler with ice, wine, coffee, can, bottle, earbuds and watch" /></p>

Templates: `product-launch`, `reel`, `app-promo`, `sale`, `testimonial`, `event`, `countdown`, `before-after`, `logo-sting`, `carousel`, `feature-tour`, `unboxing`, `comparison`, `price-drop`, `premium`, `website-launch`, `saas-demo`, `app-launch`, `changelog`. Products: browser, laptop, desktop and tablet with your own screens, can, bottle, box, watch, speaker, perfume, flacon, tumbler, jar, lipstick, serum, wine, coffee, earbuds, phone with app screens (drawn, screenshots or screen recordings), your own image (a poster, or a product photo with a transparent background that stands as a cut-out), a video, or a glTF model. Add a logo with `brand.logo`, and share one brand between ads with a kit in `films/brands/`.
The brands in the examples are made up. → **[Ads and social videos](docs/promo.md)**

### One film, many videos

Write `{{name}}` in the film and its default in `"vars"`; then one command makes a video per row of a spreadsheet:
a greeting per customer, an ad per product, the same film in five languages.

```bash
npx vithree render welcome --set name=Ada          # one version
npx vithree render welcome --data people.csv       # out/welcome-ada.mp4, out/welcome-bo.mp4, …
```

→ [docs/getting-started.md](docs/getting-started.md#one-film-many-videos)

## A different look every time

Films should not all look alike. One field picks a whole art direction: palette, patterned wall and floor, title
typeface, a place, and a build, colour and fabric for every character.

```json
{ "design": "fiesta", "cast": { "mia": { "kind": "kid" }, "bolt": { "kind": "robot" } }, "script": [ … ] }
```

<p align="center"><img src="docs/media/designs.jpg" width="100%" alt="Sixteen films that differ only in their design seed" /></p>

Any word or number is a design, and each scene can have its own. Nothing is a fixed asset: characters get their
proportions, faces, ears, tails and accessories from the seed, rooms are furnished piece by piece, and outdoor
worlds grow their own climate, trees, horizon and houses.

<p align="center"><img src="docs/media/cast.jpg" width="100%" alt="Characters generated from seeds" /></p>
<p align="center"><img src="docs/media/worlds.jpg" width="100%" alt="Generated outdoor worlds" /></p>
<p align="center"><img src="docs/media/rooms.jpg" width="100%" alt="Rooms furnished from seeds" /></p>
 Underneath is a pattern library you can also use
piece by piece on walls, floors, clothes, props and ad backgrounds: 41 seeded generators (kilim, seigaiha, truchet,
terrazzo, tartan, leopard…), the 87 [Hero Patterns](https://heropatterns.com), [GeoPattern](https://github.com/btmills/geopattern),
motif tilings from more than 1,500 [Phosphor](https://phosphoricons.com) icons, and more than 1,500 palettes from
[chromotome](https://github.com/kgolid/chromotome), [nice-color-palettes](https://github.com/Jam3/nice-color-palettes)
and Sanzo Wada's colour combinations.

<p align="center"><img src="docs/media/patterns-make.jpg" width="100%" alt="The built-in pattern generators" /></p>

Ads take a design too (palette, background pattern, floating-shape style), and both films and ads choose from
25 open typefaces.

→ **[Designs: patterns, palettes, characters and places](docs/patterns.md)**

## Deep forest

<p align="center"><img src="docs/media/deep-forest.jpg" width="100%" alt="Deep Forest: backlit conifers over tall grass, light shafts between trunks, a misty valley from above" /></p>

`deep-forest` is eighteen seconds of a forest at dawn: 93,000 procedurally built trees, wind-blown ferns and grass, light
shafts through the mist, pollen and a river, all computed from the frame number with no assets. The kit behind it is
`createForest` (`npm run render deep-forest`, about half a minute on an Apple M5).

### A cartoon in that forest

<p align="center"><img src="docs/media/forest-friends.jpg" width="100%" alt="Forest Friends: a kid, a fox and a robot meet in a misty forest clearing at dawn" /></p>

The screenplay layer works in the realistic places too. `films/forest-friends.json` is one JSON file with one line that says
where it happens:

```json
"set": { "preset": "forest", "seed": "moss", "time": "dawn" }
```

Characters walk on the uneven ground, stand in the forest's light and fog, and the camera keeps out of the trunks. Exposure is
measured for each shot. In JavaScript, `film({ world: (ctx) => … })` takes a world of your own and `cast: { x: { actor } }` a
character of your own. → [Realistic worlds](docs/screenplay.md#realistic-worlds), [the world contract](docs/api.md#worlds)

`"preset": "lake"` is the shore of a mountain lake. Both have four times of day and four seasons:

<p align="center"><img src="docs/media/lake.jpg" width="100%" alt="The lake set: a rowing boat in the mist at dawn, an autumn day, a jetty at dusk, moonlight at night" /></p>

<p align="center"><img src="docs/media/forest-seasons.jpg" width="100%" alt="The forest set in spring, summer, autumn and winter" /></p>

### People made of code

<p align="center"><img src="docs/media/snowflake.jpg" width="100%" alt="Snowflake: a girl in a knitted hat and her grandmother talking in a snowy forest, both made from code" /></p>

`"kind": "person"` is a human with no model file behind it: body, face, hair and cloth are all computed. The style is a modern animated
feature, not a photograph. They blink, lip-sync, look at each other and take every action of a screenplay, in the forest or in a cartoon set.

```json
"omar": { "kind": "person", "seed": "omar" },
"ela":  { "kind": "person", "age": "child", "hair": { "style": "braids", "color": "#6b452a" }, "coat": "#b03a30", "hat": "beanie" }
```

<p align="center"><img src="docs/media/people.jpg" width="100%" alt="Nine people made from code, from a toddler to an elder with a walking stick, with different builds, hair, skin and clothes; one uses a wheelchair" /></p>

`films/snowflake.json` is a thirty-second scene with two of them (`npm run render snowflake`), and `films/quality-control.json` is a
grandfather, a cake and a missing slice.
→ [People](docs/screenplay.md#people)

### Rooms and a street

<p align="center"><img src="docs/media/home-street.jpg" width="100%" alt="Rooms and a street made from code, at different times of day and in rain and snow" /></p>

`"set": { "preset": "home", "room": "kitchen", "time": "morning" }` builds a furnished room from a seed, and `"preset": "street"` a
small-town street. There are fourteen kinds of room, from a kitchen to a hospital ward. People sit on the real sofa, sleep in the bed, walk around the table and open the door (`["door", "enter"]`, example `films/come-in.json`) or the fridge (`["open", "fridge"]`, example `films/midnight-snack.json`); rain runs down the window and wets the cobbles.
`films/the-guest.json` plays in both (`npm run render the-guest`).

Films are graded by themselves: deep shadows and full colour (`"grade": "rich"`). `"vivid"` goes further, `"natural"` is the picture as
rendered, `"soft"` is pastel. `--scale 2` renders any film in 4K. A prop no kind covers is written as a shape script:
`films/the-telescope.json` builds a brass telescope in six lines and hands it to a child.
→ [Rooms and a street](docs/screenplay.md#rooms-and-a-street)

### Animals to match

<p align="center"><img src="docs/media/animals-real.jpg" width="100%" alt="A teenager in a forest at dusk with a bear, a deer, a cow, a pig, a fox, a dog, a sheep, a cat, a bunny and a mouse, all with fur" /></p>

Put a dog, a cat or any `animal` beside a `person` in a forest, by a lake, in a room or on a street and it gets fur, real joints and a mouth that speaks, all
computed. `films/apple-thief.json` is a girl, a fox, a bunny and a deer (`npm run render apple-thief`). Characters keep company too: `["follow", "mia"]` walks beside somebody at the follower's own gait, `["pat", "rex"]` strokes an animal that leans into the hand, and `["drink", "water"]` laps water that ripples (`films/walkies.json`, `films/thirsty.json`).
→ [Animals beside a person](docs/screenplay.md#animals-beside-a-person)

## First snow

<p align="center"><img src="docs/media/first-snow.jpg" width="100%" alt="First Snow: late autumn at the forest edge, the first flakes on a fern and a rock, snow-laden spruces at dawn, a white valley with a freezing river" /></p>

`first-snow` is the same forest going from late autumn to deep winter in eighteen seconds: leaves come down one by one, the
first flakes settle on ferns and stones, a time-lapse builds snow on every branch, and the river freezes from its banks. The
season is a set of numbers you can animate: `createForest({ season: 'winter' })`, or `snow`, `leaves`, `autumn` and `ice`
from 0 to 1. `createPrecipitation()` adds snow, rain, leaves, petals or pollen around the camera
(`npm run render first-snow`).
→ [docs/api.md](docs/api.md#forest-seasons-hooks-and-precipitation)

## Amber light

<p align="center"><img src="docs/media/amber-light.jpg" width="100%" alt="Amber Light: a bevelled glass perfume bottle with amber liquid and a brushed gold cap on a wet black table, the name ASYA beside it" /></p>

`amber-light` is sixteen seconds of product film for a perfume that does not exist: dew on bevelled glass with a rack
focus, a strip light crossing brushed metal, a drop that lands and stops in mid-crown, and a clean hero frame. No assets
and no simulation: glass, liquid, droplets and the splash are functions of the frame number. The studio behind it is
`createLightStage()` with its glass, liquid and metal materials (`npm run render amber-light`, about 18 seconds on an
Apple M-series laptop).
→ [docs/api.md](docs/api.md#light-stage)

## Orbital dawn

<p align="center"><img src="docs/media/orbital-dawn.jpg" width="100%" alt="Orbital Dawn: a low orbit over broken cloud, the sun's glint on the ocean and the thin blue line of the atmosphere against space" /></p>

`orbital-dawn` is sixteen seconds in orbit around a planet that does not exist: city lights and an aurora on the night
side, the sun clearing the limb, a low pass over cloud and ocean glint, and the whole globe with its moon coming out
from behind the night side. No textures and no data: continents, clouds, the atmosphere, the stars and the moon's craters all come from a seed
and the frame number. `createPlanet()` makes other worlds the same way: desert, ice, or a banded gas giant with rings
(`npm run render orbital-dawn`, about 25 seconds on an Apple M-series laptop).
→ [docs/api.md](docs/api.md#planet)

## Open water

<p align="center"><img src="docs/media/open-water.jpg" width="100%" alt="Open Water: dawn over a rolling sea, a navigation buoy, a sailing boat in the sun's glitter path" /></p>

`open-water` is fifteen seconds of dawn at sea with no assets: 44 Gerstner waves in closed form, sky reflection,
sun glitter, foam, and a buoy and a sailing boat that ride the swell. `createOcean()` gives you the same water and
tells you the wave height under anything you want to float (`npm run render open-water`).
No model file for your product? Describe it: `"product": { "kind": "model", "shape": "body = cyl(0.03, 0.1) | mat(…)" }` builds a solid from a few
lines of [Sculta](https://github.com/wrong-nebula/sculta) script (optional, `npm install sculta-3d`) and lights it like any other product. → [docs/promo.md](docs/promo.md#a-product-from-a-few-lines-of-text)

→ [docs/models.md](docs/models.md)

## The one rule

**A composition is a pure function from a frame number to pixels.** No clocks, no `Math.random()`, no state carried
between frames. `vithree lint` checks it: it draws a few frames a second time, each after another frame than before, and reports `impure`
when the pixels differ. That single constraint buys you everything else:

- **Seek anywhere** — drag the timeline in the studio, or render just `--frames 600-900`.
- **Parallel rendering** — drawing, reading back and encoding overlap; a film with heavy JavaScript is drawn in several browser tabs at once and reassembled in order.
- **Reproducible output** — the same code renders the same film.

```js
import * as THREE from 'three';
import { defineComposition, interpolate, spring, Easing } from 'vithree';

export default defineComposition({
  id: 'hello', width: 1280, height: 720, fps: 30, durationInFrames: 90,

  setup({ renderer, width, height, fps }) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.z = 6;
    const cube = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshNormalMaterial());
    scene.add(cube);

    return {
      render({ frame }) {
        cube.scale.setScalar(spring({ frame, fps, stiffness: 120, damping: 9 }));
        cube.rotation.y = interpolate(frame, [0, 90], [0, Math.PI * 2], { easing: Easing.inOutCubic });
        renderer.render(scene, camera);
      },
    };
  },
});
```

Save it as `src/compositions/hello.js` — every composition in that folder is picked up by the studio and the CLI.

## Make a cartoon by hand

For full control, write the film as code. `src/compositions/little-bot` is a 40-second animated short: two characters, a world, nine camera shots,
dialogue with lip sync, subtitles, a score and sound effects — about 1,000 lines, no assets.

<p align="center"><img src="docs/media/little-bot-stills.jpg" width="100%" alt="Stills from Little Bot" /></p>

The toolkit it is built with:

| You want | You use |
| --- | --- |
| Cel shading and ink outlines | `toon()`, `outline()`, `smoothNormals()` |
| Animate anything over time | `track()` keyframes, `steps()`, `pulseAt()`, `spring()`, `interpolate()` |
| Characters that talk | `speech()` — a synthesized voice that also returns `mouth(t)` for lip sync |
| Subtitles, titles, credits | `createOverlay()`, `Subtitles`, `textLetters()` |
| Shots, cuts and transitions | `Stage` — many cameras over one world, or many worlds |
| Rigged models from Blender etc. | `loadActor()` — glTF clips with frame-accurate seeking and crossfades |
| A score that follows the action | `audio(ctx)` — build a WebAudio graph; `ctx.beat` / `ctx.audio` drive the visuals |

```js
// A line of dialogue: one object drives the sound, the mouth and the subtitle.
const line = speech('Whoa... a star!', { at: 8.4, pitch: 290 });
line.render(audioCtx, destination);          // in audio()
bot.apply({ face: { mouth: line.mouth(time) } }); // in render()

// Keyframes: the third item is the easing of the segment arriving at that key.
const jump = track([[0, 0], [20, 1.6, Easing.outCubic], [40, 0, Easing.inCubic]]);
bot.apply({ y: jump(frame) });

// A rigged glTF character, scrubbed by frame.
const hero = await loadActor('/models/hero.glb');
hero.schedule([{ clip: 'Idle', from: 0 }, { clip: 'Run', from: 90, fade: 12 }]);
hero.seek(frame, fps);
```

→ **[Cartoon guide](docs/cartoon-guide.md)** walks through characters, shots, dialogue and music.

## Motion graphics and promos

`src/compositions/showreel` is a 32-second reel cut to a 120 BPM track that is itself synthesized in code:
an iridescent noise-displaced blob, a 9,216-column city driven by the per-frame FFT of the music,
an endless tunnel, chrome 3D type extruded from a font outline, and 320,000 particles in a single vertex shader.

<p align="center"><img src="docs/media/showreel-stills.jpg" width="100%" alt="Stills from the showreel" /></p>

## How it works

```
composition (three.js)
      │  render(frame)
      ▼
headless Chrome + GPU ───── 1 to 4 tabs, as the film needs
      │  gl.readPixels → raw pixels (YUV 4:2:0, RGBA for alpha) over a binary WebSocket (lossless, no base64)
      ▼
ordered sink (reorders frames, applies back-pressure)
      │  stdin
      ▼
ffmpeg → H.264 (bt709) + AAC → mp4
```

Audio takes the same road: your `audio(ctx)` builds a WebAudio graph, an `OfflineAudioContext` renders it,
and the result is both muxed into the mp4 and analysed per frame (level + 32 FFT bands) for the visuals.

On an Apple M5, a 24-second 1080p30 cartoon (`catch`, 731 frames) renders in about 10 seconds and a 16-second ad
(`product-launch`, 479 frames) in about 8, warm-up included; a film in the forest takes 30 to 50. `--debug` prints
where the time went ([render speed](docs/getting-started.md#render-speed)). Set-up (people, room light, camera
placements) is cached on disk after the first run of a film, so the second `still` or `render` starts in about a third of the time.

## CLI

```bash
vithree dev                                 # the studio
vithree new    <name> [--template <name>] [--format reel]
vithree new    <name> --template website-launch --from <url>      # filled from your own site
vithree new    <name> [--code | --blank]     # JSON when neither is given
vithree capture <url> [--device phone] [--scroll] [--click "text=New"] [--dark] [--palette]
vithree info   <composition> [--json] [--fix] # length and, for screenplays, each step's time and frames
vithree tempo  <audio file>                 # BPM and first beat, for cutting promos on the beat
vithree voice  <film> [--provider elevenlabs | say | import --from <dir>] [--script] [--force]
vithree render <composition> [--out out/x.mp4] [--scale 0.5] [--concurrency 4] [--loudness -14|off]
                             [--frames 600-900] [--crf 19] [--preset faster] [--encoder hardware] [--debug]
                             [--as mp4|webm|mov|gif] [--motion-blur 8] [--shutter 180]
vithree render <composition> --captions [srt|vtt|both]            # also the spoken lines as out/x.srt (vtt, both)
vithree render <composition> --data people.csv [--set name=value]  # one video per row: {{name}} places in the film
vithree still  <composition> [--frame 120] [--out frame.png]
vithree still  <composition> --frame 0,60,120 --out "out/frame-%d.png"
vithree lint   <composition…> [--json] [--every 1] [--strict] [--motion]   # problems in picture, motion, text and timing
vithree render <composition> --changed                            # draw only the frames that differ
vithree render <composition> --splice out/x.mp4 --frames 600-660   # replace a range you name
npm test                     # seek-accuracy and determinism checks in headless Chrome
```

A film with `"background": "transparent"` (a screenplay without a set, or an ad) and a composition with `alpha: true` render see-through, to lay over your own footage: `render` writes webm (VP9 with alpha), `--as mov` ProRes 4444, and `still` a PNG with alpha ([guide](docs/getting-started.md#a-transparent-background)).

Inside this repository the same commands are `npm run dev`, `npm run new <name>`, `npm run render <composition> -- --scale 0.5` and so on.

## Use it in your own folder

You do not have to work inside this repository. Install vithree into any folder and keep your films there:

[Your first video](#your-first-video) shows the commands. In a folder that has no `package.json`, run `npm init -y` first: without one, npm
installs into the nearest parent folder that has one.

Your folder holds `films/*.json` (with `films/music`, `films/assets`, `films/voices`), optional code compositions in
`compositions/*.js`, and `out/`. The engine, templates, typefaces and bundled music come from the package.

## Use it from Node

```js
import { render } from 'vithree/node';

await render('welcome', { vars: { name: 'Ada' }, out: 'out/ada.mp4', captions: 'srt' });
```

One call, one video: for a server, a queue or a script. Options are those of the command line; `info`, `still` and `lint`
come the same way. → [docs/getting-started.md](docs/getting-started.md#from-node)

## Typed, without TypeScript

Editor completion and checking for `film()`, `promo()` and the whole API ship in `types/`. Add `// @ts-check` to a
composition and an unknown action, shot or template is underlined as you type; JSON films get completion and the same
checks for actions, shots, kinds, sets and misspelt keys from `"$schema"`.

## Render in the cloud

No Node, ffmpeg or Chrome at hand? Fork the repo, edit or add `films/<id>.json` in the browser, then open
**Actions → Render → Run workflow** and type the film's id. The mp4 is attached to the run. Pull requests that
change a film get a half-size draft the same way. (GitHub's runners have no GPU, so this is slower than a laptop.)

## Documentation

- [Getting started](docs/getting-started.md) — your first composition, the studio, rendering
- [Screenplay reference](docs/screenplay.md) — `film()`: cast, actions, shots, sets, music
- [Ads and social videos](docs/promo.md) — `promo()`: templates, formats, brand, products
- [Patterns, palettes and designs](docs/patterns.md) — `"design"`, pattern families, palettes
- [Skills](docs/skills.md) — `"skills"`: 45 skills, from fur and rain to ray tracing, fire and ink drawing
- [Cartoon guide](docs/cartoon-guide.md) — building characters, shots, dialogue and music by hand
- [Models and landscapes](docs/models.md) — glTF models, `createLandscape`, `createOcean`, `createCity`
- [Roadmap](ROADMAP.md) — where this is going
- [API reference](docs/api.md) — everything exported from `vithree`
- [Contributing](CONTRIBUTING.md)

## Status and limits

vithree is young (v0.30). What is true today:

- Only the WebGL canvas is captured. There is no HTML/CSS layer; text is a canvas texture or real 3D geometry.
- It is not on the npm registry yet: clone this repo, or install it from GitHub into a folder of your own (see above).
- Plain JavaScript. Type declarations for editors ship in `types/`; nothing is compiled.
- Pixel-exact reproducibility holds on the same machine and GPU driver. Across operating systems it does not, even with the same software renderer: in CI the same four stills from Linux, Windows and macOS differ in 0.07% to 3.4% of their pixels (PSNR 44 to 85 dB), all of them on the edges of text and of small drawn details such as the characters' faces; the rest of the picture is identical.
- Effects that accumulate state (`AfterimagePass`, physics simulations) do not survive seeking. Use closed-form functions of `frame` instead.
- Rendering is verified on macOS (Apple Silicon) with a GPU, and on every change in CI on Linux and Windows with software GL (`VITHREE_GL=software` for machines without a GPU; it works, at several seconds per frame). A Windows graphics card has not been tried: [reports welcome](https://github.com/dogukanerguner/vithree/issues/5).
- Source comments are currently in Turkish.

See the [roadmap](ROADMAP.md) for what comes next.

## Community

- **Show what you made** in [Discussions → Show and tell](https://github.com/dogukanerguner/vithree/discussions/categories/show-and-tell). Good films get added to the gallery.
- **Looking for a first contribution?** See the [good first issues](https://github.com/dogukanerguner/vithree/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) — new characters, props, sets and templates are small, self-contained pieces.
- If vithree is useful to you, a star helps other people find it.

## License

MIT. Patterns, palettes, icons and fonts come from open work by others; see [THIRD_PARTY.md](THIRD_PARTY.md).
Videos that use a `hero:` pattern should credit Hero Patterns by Steve Schoger (CC BY 4.0).
Built on [three.js](https://threejs.org).
