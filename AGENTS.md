# vithree for AI agents

This file is for coding agents (Claude Code, Cursor, Codex, Copilot, …). If a person asks you for a cartoon,
an ad or a social video, this repo lets you deliver an mp4 by writing **one JSON file**.

## Cartoon or realistic? Decide first

This choice decides which kit you use, and changing it later means starting again. If the request does not say, ask, or
say which one you picked.

| | Cartoon | Realistic place | Photoreal product |
| --- | --- | --- | --- |
| You get | cel-shaded characters who walk, talk and lip-sync | forest, mountain lake, ocean, city, a planet from orbit | a perfume, can, bottle, box or phone on a light stage |
| You write | a screenplay (`"cast"`, `"script"`) | code: `createForest`, `createOcean`, `createLandscape`, `createCity`, `createPlanet` | a promo with `"stage": true`, or the `premium` template |
| Start from | `films/catch.json` | `deep-forest`, `open-water`, `first-light`, `after-dark`, `orbital-dawn` in `src/compositions/` | `templates/premium.json`, `films/asli.json` |

The first two mix: `"set": { "preset": "forest" }`, `"lake"`, `"home"` or `"street"` puts the cast in a realistic place (`films/forest-friends.json`, `films/the-guest.json`). There, use
`"kind": "person"`: a human made from code in the style of an animated feature, with a modelled face, hair and cloth (`films/snowflake.json`).

**Not possible:** photoreal people or animals made from code, or the likeness of a real person. `person` is stylised (think animated
feature, not photograph) and the other kinds are cartoons in any light. For a photoreal character bring a rigged glTF file ([docs/models.md](docs/models.md)). Say so before you start, not after the render.

**The loop:** `info` (what happens when) → `still` (look at frames) → `sheet` (the whole film in one image) → `lint` (what you
missed) → `render`. After a small fix, `render --changed` draws only the frames that differ.

## Pick the smallest tool that fits

| The person wants | You write | Reference |
| --- | --- | --- |
| A cartoon: characters who walk, talk and react | `films/<id>.json` — a screenplay | [docs/screenplay.md](docs/screenplay.md), [schema](docs/screenplay.schema.json), example `films/catch.json` |
| An ad, reel, app promo, sale post, testimonial, event teaser | `films/<id>.json` — a promo | [docs/promo.md](docs/promo.md), [schema](docs/promo.schema.json), examples in `templates/` |
| Realistic scenes: landscapes, rigged glTF characters | `src/compositions/<id>.js` | [docs/models.md](docs/models.md), examples `first-light.js`, `fox-run.js`, `littlest-tokyo.js`, `after-dark.js`, `orbital-dawn.js` (a planet from orbit, `createPlanet`) |
| A different art direction for a film | add `"design": "<word>"` to its JSON | [docs/patterns.md](docs/patterns.md), example `films/five-worlds.json` |
| Rain, neon, glass, fur, fog, a city, golden light… on any film or ad | add `"skills": { … }` to its JSON | [docs/skills.md](docs/skills.md), examples `films/neon-rain.json`, `skills-show.js` |
| Anything else three.js can draw | `src/compositions/<id>.js` | [docs/getting-started.md](docs/getting-started.md), [docs/api.md](docs/api.md) |

Start from a working file instead of a blank one:

```bash
npm run new <id>                                 # screenplay
npm run new <id> -- --template product-launch    # promo (also: reel, app-promo, sale, testimonial, event,
                                                 #   countdown, before-after, logo-sting, carousel, feature-tour,
                                                 #   unboxing, comparison, price-drop, premium,
                                                 #   website-launch, saas-demo, app-launch, changelog)
```

In a folder that has vithree installed instead of a checkout (`node_modules/vithree`), the commands are
`npx vithree new <id>`, `npx vithree info <id>`, `npx vithree still <id> --frame 30`, `npx vithree render <id>`
(no `--` before the options); the files named in this guide (`films/catch.json`, `templates/`, `docs/`) are in
`node_modules/vithree/`; your films go in `./films` and code compositions in `./compositions`.

## Check your work — you can see it

Do not hand over a film you have not looked at. Stills are fast and you can open them as images:

```bash
npm run info <id>                                # length, and every step with its time and frame range
npm run still <id> -- --frame 30,90,180,300 --out "out/<id>-%d.png"   # frame 0 is black: films fade in
npm run render <id> -- --scale 0.5               # quick half-size draft
npm run lint <id>                                # problems in the picture, motion, text and timing, each with a fix
npm run lint <id> -- --motion                    # also a strip of 12 consecutive frames per motion problem, in out/<id>-motion/
npm run render <id>                              # final mp4 in out/<id>.mp4
npm run render <id> -- --changed                 # after an edit: draw only the frames that differ
npm run render <id> -- --as webm                 # also mov (ProRes, for editing) and gif; --motion-blur smears fast movement (slower); `"background": "transparent"` on a screenplay (no set; the cast keeps its shadows) or an ad, or `alpha: true` on a code composition, renders see-through, to lay over other footage (webm, or `--as mov`)
npm run render <id> -- --subtitles off           # the same film without its subtitles (the lines are still spoken): for footage that goes into another edit
npm run render <id> -- --captions                # also out/<id>.srt, the captions file platforms ask for (vtt, both; `info <id> -- --captions` without rendering)
npm run render <id> -- --data people.csv         # one video per row: write {{name}} in the film and its default in "vars"; --set name=Ada for one version; --resume after a stop makes only the missing ones
```

`lint` looks at the middle of every step and once a second, and reports burnt or dark frames, faces that are hidden, cropped or
turned away, a bystander cut in half by the edge, limbs that jump, feet that slide, a camera that jerks, text that is hard to read or off the edge, lines that are cut short, dead air, missing sound, and characters that walk or stand inside each other, a seat, a prop or a tree. It exits with 1 when
there is an error; add `--json` to parse it. It measures, it does not have taste: a warning can be a choice, and a clean report does
not replace looking at the stills. → [docs/getting-started.md](docs/getting-started.md#lint)

To see the whole film at once, make a contact sheet (one frame per second, in one image you can open):

```bash
npm run sheet <id>                               # → out/<id>-sheet.png; `-- --every 0.5` for two frames per second
```


Every command checks the whole file first. A mistake names its place and the nearest word that works, e.g.
`✖ films/ad.json: Promo, scene 3: unknown field "subtitle" (did you mean "title"? allowed: …)`. Fix and re-run.
Misspelt fields, unknown words and names outside the cast are all listed at once; what only shows when the film is put together (a hand that is already full) comes after them, also as one list. Forms that can only mean one thing (`"mia": "Hello there!"`, `"kind": "bear"`) are read, and `info` lists them;
`info <id> --fix` writes them out in full (docs/screenplay.md → Short forms). Write the full forms yourself when you know them.
`npx vithree list` shows every film and template; `npx vithree <command> --help` shows the options of one command.

## Writing a good screenplay

- Positions are `[x, z]` on the ground. The camera looks from `+z`; keep actors within about `x ∈ [-6, 6]`, `z ∈ [-2, 2]`.
- One idea per step, and one timed action per character in it; a mood or a look can join it: `"mia": [["mood", "sad"], ["say", "Oh no."]]`. A step lasts as long as its longest action; use `for` to hold a beat and `gap` to pause after it.
- Change the `shot` when the subject changes: `wide` to establish, `two` or `over:<listener>,<speaker>` for dialogue, `close:<actor>` for a reaction. Without a `shot` the last one stays; only from a shot of one character does the camera cut by itself to whoever acts next. A film with no `shot` at all is directed by the engine (`"camera": "auto"`; `info` lists its shots): a good first draft.
- For a landing or a crash, add `"shake": true` and `"sfx": "impact"` to the step.
- Keep lines short (under ~8 words). A long narration is shown in subtitle pages, but nothing cuts under it: split it into steps with their own shots (`info` warns). Let actions carry the story: `look`, `mood`, `emote`, `surprise`, `cheer`, `laugh`, `think`, `shrug`, `clap`, `facepalm`, `fall`, `shiver`, `yawn`, `stretch`. `whisper` is a quiet `say`.
- Acting is automatic: mouths follow the letters of the line, a question tilts the head and lifts the brows, an exclamation makes a bigger pose, "no" shakes and "yes" nods, "you" points at the listener, and listeners nod and blink. Write the line the way it should be played (`?`, `!`, `…`).
- Moods, for every character: `normal`, `happy`, `sad`, `wow`, `angry`, `scared`, `sleepy`, `shy`, `proud`, `disgusted`, `curious`.
- Walks follow the mood (`happy` bounces, `sad` shuffles). To choose: `["walk", { "to": [x, z], "gait": "sneak" }]` (`bouncy`, `skip`, `shuffle`, `tired`, `sneak`, `march`, `stomp`).
- Gaze is automatic: speakers look at who they talk to (the previous or next speaker, or the nearest character), and listeners look at the speaker. You do not need `look` in a conversation. For a line to the audience, write `["say", { "text": "…", "to": "camera" }]`. The speaker then follows the camera through moves and cuts. A `look` in the same step as a `say` wins.
- People (`person`) also react by themselves when somebody near them falls, shouts, cheers or hands something over. Write an action, a `mood` or a `look` for them in that step when you want something else.
- Storytelling: `"narrate": "Once upon a time…"` on a step (a narrator speaks, nobody turns), `"card": { "title": "MEANWHILE" }` for a full-screen chapter card (put the new `shot` on the step after it), `"music"` per scene (`playful`, `gentle`, `upbeat`, `sad`, `tense`, `cinematic`, `lofi`, `corporate`, `electronic`), animal sounds (`bark`, `meow`, `purr`, `growl`, `moo`, `oink`, `squeak`, `baa`, `chirp`, or `sound` to pick by species), and `eat`. Do not put `say` and `narrate` in the same step.
- One file for many versions (a video per customer, product or language): write `{{name}}` in any text and `"vars": { "name": "friend" }` for the default; a value that is only a place keeps its kind (`"for": "{{hold}}"`). `render <id> -- --set name=Ada`, or `--data people.csv` for one video per row (`out/<id>-ada.mp4`). Check one version with `still <id> -- --set name=Ada --frame 40`. Works in ads too (docs/getting-started.md → One film, many videos).
- One file for several sizes: `"formats": ["wide", "reel", "square"]` gives `<id>`, `<id>-reel` and `<id>-square`, each framed for its shape.
- Open with a title card (`title`, `sub`, `for`) and close on a `wide` shot. A title in the last step stays to the last frame. `\n` in a `title` starts a new row. A title too long for one readable row is split into balanced rows by itself (sooner in a vertical format).
- Sets: `meadow`, `night`, `studio`, `beach`, `world` (a generated outdoor place: `{ "preset": "world", "seed": "harbour" }`), one per look, and two realistic worlds with uneven ground, fog and real light: `{ "preset": "forest", "seed": "moss", "time": "dawn" }` (`day`, `dusk`, `night`; `"season": "winter"`; `"quality": "draft"` while writing) and `lake` (the cast stands on the beach, the water is behind them towards `-z`; same times and seasons; `"shore": "jetty" | "boat" | "wild"`). `"trees": "broadleaf" | "conifer" | "mixed"` picks the trees. Everything in a script works there; example `films/forest-friends.json`. Add weather to any of them: `"set": { "preset": "night", "weather": "snow" }` (`rain`, `snow`, `leaves`, `petals`). In the realistic ones `dusk` flatters faces most, `dawn` is misty and quiet, `day` is plain daylight (dark green shade in the forest). They come fully dressed (trees, rocks, flowers); extra `props` are rarely needed.
- Realistic interiors and a town: `{ "preset": "home", "room": "living", "seed": "plum", "time": "evening" }` (`living`, `kitchen`, `bedroom`, `attic`, `classroom`, `cafe`, `office`, `bathroom`, `hallway`, `shop`, `library`, `workshop`, `hospital`, `restaurant`) and `{ "preset": "street", "time": "day", "weather": "rain" }`; `time` is `morning`, `day`, `evening`, `night`. Use them with `person`. `sleep` near a bed (`bedroom`, `hospital`) lies down in it under the blanket, head raised on the pillow so that the face shows in a `wide`. Examples: `films/the-guest.json`, `films/quality-control.json`.
- Walking together: `"rex": ["follow", "mia"]` (or `{ "who": "mia", "side": "left" | "right" | "behind", "gap": 0.8 }`) makes rex go along whenever mia walks, at her speed with his own gait, from that step until rex gets an action of his own (lines, `mood`, `look` and sounds keep it); write only the leader's walks. Not through doors. Example: `films/walkies.json`.
- `"mia": ["pat", "rex"]` (or `{ "who": "rex", "for": 2 }`): a person or two-legged character steps within reach, bends or crouches, and strokes the head of an animal or a child (the shoulder of an adult). Empty hands; shoot it in `two`.
- Doors open in every `home` room but the `attic`: `["door", "open"]`, `"close"`, `"enter"` (comes in from behind the wall; as a first action the character starts outside, unseen) and `"exit"` (walks out and is gone until an `enter`); the `hallway` has two, `{ "do": "exit", "which": "side" }`. A door starts closed; `"set": { …, "door": "open" }` starts it open. A person keeps the hand on the knob; an animal only goes through an open door. One door action per character per step, in a `wide` shot. Example: `films/come-in.json`.
- The fridge in the `kitchen` opens: `["open", "fridge"]`, `["close", "fridge"]`. `"at": "fridge"` on one prop puts it on the shelf inside: `open`, then `pick`, then `close`. Empty hands to open; not for animals; no drawers or cupboards. Open in `medium`, take the prop in `wide`. Example: `films/midnight-snack.json`.
- There `sit` takes the nearest real seat (`["sit", "sofa"]` names one: `sofa`, `armchair`, `chair`, `bench`, `bed`): walk close to it first. Props placed on a table rest on it. Stay within `x ∈ [-3, 3]`, `z ∈ [-2, 2]` in a room.
- Group shots (`wide`, `two`, `full`) frame the characters and any prop lying on the ground. To choose exactly who is in frame, name them: `two:bolt,balloon`. When people stand in front of each other the camera turns a little; if that is not enough, somebody who only stands there takes a small step aside (at most a quarter of their height from the place you wrote). Write `az` to keep the camera where it is.
- Shots follow faces: `close`, `medium` and `over` find the front of the face, group shots leave room for jumps and falls, the camera moves aside when somebody or a tree is in the way, and pulls back a little when a taller bystander's head would be cut by the top of a `medium` or `close` (not when you wrote a `zoom`). Write `az` only to choose an angle on purpose. Walks go around characters, props and trees; a target inside something moves and the log says so. Somebody who takes a prop from a table behind them turns three-quarter to the camera to eat, drink or show it; a `look` or `then` you write wins.
- In an object shot, `zoom` above 1 pulls the camera back, below 1 pushes in.
- Titles sit at the top centre. Use a `wide` shot under a title so it does not cover a face; a held balloon floats above head height.
- A vertical version: `"formats": ["wide", "reel"]` adds the film `<id>-reel` with every shot recomposed (`--format reel` works too). Look at its own `sheet` and `lint`.
- In rooms, seats and tables have fixed places ([table](docs/screenplay.md#rooms-and-a-street)); where the sun stands per `time` is under [Realistic worlds](docs/screenplay.md#realistic-worlds).
- `high` looks down and hides the sky; prefer `wide` when the sky matters (night scenes).
- Cast kinds, all of them. Two-legged: `robot`, `critter`, `blob`, `kid`, `bird`, `creature` (invented from its `seed`), `person` (a stylised-realistic human). Four-legged: `dog`, `cat`, and `animal` with `"species": "fox" | "bunny" | "pig" | "sheep" | "bear" | "cow" | "mouse" | "deer"` or any `seed`. Rigged glTF: `model` (`"model": "robot"` or `"fox"`). Flat picture: `cutout`. Props: `ball`, `gift`, `balloon`, `umbrella`, `book`, `phone`, `plate`, `tray`, `letter`, `key`, `flower`, `bouquet`, `bag`, `lantern`, `toy`, `bowl`, and `sign` with `"text"` for words a character holds up. An object no kind covers: `{ "kind": "shape", "shape": "body = cyl(0.04, 0.12) | mat(\"steel\", metallic=1)" }` builds it from a Sculta script (metres; needs `npm install sculta-3d`; docs/screenplay.md → A prop from a few lines of text). Any other kind is an error.
- A drawing as a character: `{ "kind": "cutout", "image": "girl.png" }` (transparent PNG, WebP or SVG in `films/assets/`) or `"video": "girl.webm"` (VP9 with alpha). Optional `frames: { idle, talk, walk }` as file names, or row numbers with `grid: [columns, rows]` (docs/screenplay.md → Cut-out figures).
- A `person`: `{ "kind": "person", "seed": "omar" }` invents one; or write `age` (`toddler`, `child`, `teen`, `adult`, `elder`), `sex`, `build`, `skin`, `hair: { style, color }`, `face`, `top`, `bottom`, `dress`, `coat`, `shoes`, `gloves`, `hat`, `accessories`, `apron`, `stance`, `aid` (`cane`, `wheelchair`: seated all film, no `sit`) (docs/screenplay.md → People). Give two people different ages, hair and coat colours; shoot lines in `close`. `sit` brings a seat that fits the set (`["sit", "chair"]` chooses: `stool`, `chair`, `log`, `rock`, `ground`, or a `gift` by name) and `sleep` lies down. For a `hug`, up to 2 apart is fine: both step in, and `"for": 3` holds it. `sit` lasts 1.5 s by itself; add `"for": 3` to stay on it. Next to a person, animals and food get natural sizes (a fox is knee-high); `scale` overrides. Example indoors: `films/quality-control.json`.
- Animals beside a `person` in `forest`, `lake`, `home` or `street` are drawn with real fur and anatomy by themselves (`"style": "toon"` keeps the cartoon, `"style": "real"` asks for it in any set). `breed` for a dog (`retriever`, `shepherd`, `beagle`, `husky`, `corgi`, `dalmatian`) or a cat (`tabby`, `ginger`, `tuxedo`, `siamese`, `calico`, `black`, `persian`), `"antlers": true` for a deer, `"age": "child"` for a cub. Props beside them turn realistic by the same rule. Example: `films/apple-thief.json`.
- Tell kids apart with `hair`, `hairColor`, `skin`, `hat` and shirt `color`. Animals take every action; a design leaves their coats alone. They carry a prop in the mouth or on the back; it gets one size that fits, for the whole film; no `scale` needed.
- Tell any character apart with `"accessories": ["glasses" | "scarf" | "bowtie" | "backpack" | "bow" | "headphones"]` (animals: `collar`, `scarf`, `bowtie`, `glasses`, `bow`).
- Drinking is `drink`: an animal walks to a `bowl` and laps (`"rex": ["drink", "water"]`, or the nearest bowl when none is named; `"fill": "water" | "milk"` on the bowl; in the `lake` set with no bowl it drinks at the waterline), a two-legged character sips from the `cup` it already holds (`"hot": true` for a careful sip, `"finish": true` empties it). Example: `films/thirsty.json`.
- Food props get eaten bite by bite by `eat`: `apple`, `carrot`, `bone`, `fish`, `cake`, `cup` (`"finish": true` eats it up). `pick` lifts a prop from the ground or a table, `put` sets it down (`{ "prop": "cup", "at": [0, -0.9] }`), `take` takes it from somebody; hands hold one prop at a time, so `put` the first one down. An animal eats food lying in front of it; `"hot": true` makes a cup steam. `carry` hugs a prop in both arms for walking with it; `hold` presents it in front.
- `"look"` changes the whole art direction: `starry-night`, `great-wave`, `composition`, `gold-leaf`, `water-lilies` (see docs/screenplay.md → Looks). Choose cast colours to match it.
- `"design": "<any word or number>"` gives the film its own palette, patterned room (wall and floor), title typeface and cast outfits. Use a different one for every film so they do not all look alike; a scene can carry its own. Leave `color` off cast members to let the design dress them. Needs the `studio` set (the default when `design` is present).
- A design also picks the place (a furnished room or a generated outdoor world) and gives each cast member a generated build. Pin with `"design": { "seed": "x", "place": "room" }` (or `"world"`). By hand: `"set": { "preset": "world", "seed": "harbour", "time": "dusk" }`, `"set": { "preset": "studio", "wall": 12, "furnish": "attic" }`, and cast `"seed": 7`.
- Ads take `"design": "<word>"` too: palette, background pattern, typeface and the decoration behind the product (`"shapeStyle": "gradient" | "glass" | "lines" | "paper"`, or floating solids such as `"mixed"`). Use one per ad unless the brand has fixed colours (then keep `brand.colors` and add `brand.typeface`, `shapeStyle`).
- `"typeface"` on a screenplay or `brand.typeface` on an ad: `bebas`, `abril`, `pacifico`, `grotesk`, `pixel`… (25 pairings, docs/patterns.md → Typefaces).
- Patterns go on anything: `"set": { "preset": "studio", "wall": "hero:topography", "floor": "checker" }`, cast and props `"pattern": "stripes"`, ads `"brand": { "pattern": "memphis" }`. Names and families are in docs/patterns.md. Look at a still before choosing a busy wall: characters must stand out from it.
- Colour: films are graded `"grade": "rich"` by themselves (deep shadows, full colour). `"vivid"` pushes further, `"natural"` is the picture as rendered, `"soft"` is pastel; `{ "saturation": 1.2, "contrast": 1.1 }` by hand. In rooms and the street `evening` and `night` look richest, outdoors `dusk`. The cartoon sets (`meadow`, `beach`, `studio`, `night`, `world`) are lit for full colour with deep, tinted shadows; `"grade": "soft"` gives the pastel look.
- A picture that burns out or stays murky: `"exposure": "auto"`, or a number such as `0.7`. Subtitles: `"subtitles": { "position": "top", "maxLines": 2, "size": 1.2, "box": false }` ([all options](docs/screenplay.md#subtitles)).
- Rendering skills: `"skills": "auto"` (bounce light, soft shadows, reflection, fog), a list, or `{ "rain": 1, "planarReflection": 1, "lighting": "neon", "environmentMap": { "sky": "dusk", "visible": true }, "materials": { "on": { "ball": "gold" } } }`. There are 45 (docs/skills.md), also `fire`, `lightning`, `aurora`, `snowCover`, `caustics`, `lensFlare`, `handheld`, `acting`, `filmLook` and `stylize` (`ink`, `halftone`, `watercolor`, `sketch`, `pixel`); each takes `amount`, `from`, `to` (seconds or the `mark` of a step) and `ramp`. Pick two to six that serve the story, and look at a still: fog, bloom and particles together wash the picture out.
- `"dof": true` softens the background in `close`, `medium`, `over` and `track` shots.
- Moving camera: `"shot": "track:mia"` travels beside a walk (put the `walk` in the same step, 2 s or longer); `"via": "whip"` next to a `shot` is a whip pan into it; `"shot": { "type": "two", "focus": ["mia", "bo"] }` moves the focus from mia to bo when bo speaks (or at `focusAt` seconds); stand them 2 or more apart in depth. Example: `films/keep-up.json`.
- Only use actions, shots, kinds and sets that the reference lists. There is nothing hidden.
- Keep `"$schema": "../docs/screenplay.schema.json"` (or `promo.schema.json`) as the first key: the schema lists every field and every allowed word, and the loader ignores the key.
- Ads: `unboxing` drops a box, opens it and lifts the `product` out (`box`, `features` with a `callout` that points at the product); `comparison` is "us vs them" (`us`, `them`, 2 to 6 `rows: [{ label, us, them }]` that tick or cross on the beat, `claim`; do not name real competitors); `price-drop` strikes `was` and rolls the digits down to `now` (`badge`, `ends` or a ticking `timer`); a plain price is `{ "type": "price", "price": "$4.50", "label": "…" }`. Products also come as `watch` and `speaker`.
- Ads, photoreal: `"template": "premium"` (or `"stage": true | "softbox" | "strips" | "bright"` on any ad with a `product`) shoots on a light stage with real glass, liquid and metal: `product.kind` `perfume`, `tumbler` (`ice`, `bubbles`), `jar`, `flacon` (a cut-glass fragrance with an atomiser), `lipstick` (`shade`), `serum`, `wine`, `coffee`, `earbuds`, and `bottle`, `can`, `watch`, `speaker` look right there (`liquid`, `glass`, `cap: "gold"`, `condensation: true`). `details: [{ part: "cap", from: "label", title }]` are macro shots with a focus pull, `splash` drops a crown of water, `spray` presses the atomiser of a `flacon` (example `films/asli.json`), `pour` fills a `tumbler` (`garnish: ["orange", "mint"]`, `print: "white"`; example `films/cold-pour.json`); stage scenes are `reveal`, `hero`, `detail`, `splash`, `spray`, `pour`, `price`, `logo`, `feature`, `stat`, `text`, `quote`, `cta` (docs/promo.md → Light stage). Fictional brands only.
- A video for my own site or app: capture, then template. `npm run new <id> -- --template website-launch --from <url>` (also `saas-demo`, `app-launch`, `changelog`) takes the pictures, colours and words; the words are only a starting point, so shorten them. `npm run capture <url> -- --device phone --click "text=New"` takes pictures alone and prints the JSON. Show them with `product.kind` `browser`, `laptop`, `desktop`, `tablet` or `phone` and `demo` scenes (`screens`, `cursor`, `zoom`, `highlight`, `scroll`; places are fractions of the whole picture). A cookie banner: `--hide "#cookies"`, or `--click` the button the person chose. Only capture pages the person asked for (docs/promo.md → A video for your own site or app).
- Ads, a product no kind covers and no 3D file exists for: describe it. `"product": { "kind": "model", "shape": "body = cyl(0.03, 0.1) | mat(\"steel\", metallic=1)" }` (a Sculta script, metres, `z` up; or a `.sculta` file in `films/assets/`). Needs `npm install sculta-3d` once; `npx sculta-3d spec` prints the language. On the light stage glass parts (`transmission`) get real glass. No printed labels on a shape (docs/promo.md → A product from a few lines of text).
- Ads, movement: `"enter"` on the ad or a scene chooses how titles come in (`wave`, `rise`, `slide`, `wipe`, `mask-reveal`, `type`, `scale-pop`, `blur-in`, `split-letters`, `glitch`, `kinetic`); `{ "type": "text", "big": true }` fills the frame with type; `"logo": { "file": "x.svg", "animate": "draw" }` (`pop`, `spin`, `assemble`, `shine`) moves the logo in. Example `films/tiny-engines.json`. A dark web app in `wide`: `browser` without a `stage`, not a laptop on it.
- Ads: `carousel` swipes through 2 to 8 `items` (an image, a video or a product, with `title` and `caption`); `feature-tour` walks a phone through 2 to 6 `steps` with a `callout` that points at `at: [x, y]` on the screen. Images and videos are files in `films/assets/`. A brand shared by several ads lives in `films/brands/<name>.json` and is used with `"brand": "<name>"`.
- Characters speak in a synthesized voice by default, so a film works with no API key and no assets.
- Sound: you cannot listen, so measure. `npm run audio <id> -- --report` prints every spoken line and marks those `MASKED` by the music; `✖` lines name clicks, holes, ringing, pumping or a cut ending with the second they happen at. Place music and effects by step names: `"mark": "storm"` on a step, then `"music": ["gentle", { "style": "tense", "from": "storm", "to": "calm" }]` and `"sfx": [{ "type": "impact", "at": "storm" }]`. For recordings give lines an `"id"` and use `npm run voice import <folder> -- --film <id>`.

## From a program

`import { render, still, info, lint } from 'vithree/node'`: `await render('<id>', { vars: { name: 'Ada' }, out: 'out/ada.mp4' })` makes one
video per call, with the options of the command line. Use it when the person wants videos from their own server or script
(docs/getting-started.md → From Node).

## Rules for code compositions

- `render(ctx)` must be a pure function of `ctx.frame`: no clocks, no `Math.random()`, no state between frames. `lint` draws a few frames a second time, each after another frame than before, and reports `impure` when the pixels differ.
- Run `npm test` after touching `src/core` or `src/kit`, `npm run check-types` after adding an export or a new word (action, shot, kind, set, template), and `npm run check-schemas` to see that the JSON schemas still match the source.
- Source comments in this repo are in Turkish; documentation and on-screen text are in English.

## Requirements

Node 20+, `ffmpeg` on the PATH, Chrome or Chromium (`CHROME_PATH` if it is somewhere unusual). Linux, macOS and Windows; the commands are the same in PowerShell and `cmd.exe`.
