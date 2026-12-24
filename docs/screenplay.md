# Screenplay reference

`film(spec)` from `vithree/kit` turns a description into a composition.

```js
film({
  id: 'my-film',
  size: [1920, 1080],      // [1080, 1920] for vertical; shots re-frame themselves
  fps: 30,
  set: 'meadow',           // or { preset: 'night', props: [{ type: 'tree', at: [3, -2], scale: 1.4 }] }
  music: 'playful',        // 'playful' | 'gentle' | 'upbeat' | 'sad' | 'tense' | false | { style, bpm, level }
  narrator: { pitch: 225 }, // optional: the voice of `narrate` lines (see Narration)
  subtitles: true,
  cast: { … },
  script: [ … ],
})
```

Every top-level field (only `cast` and one of `script` / `scenes` are required):

| Field | Meaning |
| --- | --- |
| `id` | the composition's name; a JSON film takes it from its file name |
| `size`, `fps` | `[width, height]` (default `[1920, 1080]`) and frames per second (default 30) |
| `cast` | the characters and props: see [Cast](#cast) |
| `script` | the steps of a one-location film: see [Script](#script) |
| `scenes` | instead of `set` and `script`: see [Several locations](#several-locations) |
| `set` | where it happens: see [Sets](#sets). Default `meadow` (`studio` when there is a `design`) |
| `look` | a painterly art direction: see [Looks](#looks) |
| `design` | a seed for the whole art direction: see [Designs and patterns](#designs-and-patterns) |
| `typeface` | the typeface of titles and subtitles, by name or seed: see [patterns.md → Typefaces](patterns.md#typefaces) |
| `music` | a style name, `false`, `{ style, bpm, level, duck }` or `{ file, bpm, level, offset, duck }`: see [Real voices and music](#real-voices-and-music) |
| `narrator` | the voice of `narrate` lines: see [Narration](#narration) |
| `voices` | `false` for the synthesized voice even when recordings exist, or another film's id to share its recordings |
| `subtitles` | `false` hides them |
| `gaze` | `false` turns the automatic gaze off: see [Who looks at whom](#who-looks-at-whom) |
| `dof` | depth of field: see [Depth of field](#depth-of-field) |
| `titleScrim` | `false` removes the soft band behind titles |
| `lead`, `tail` | seconds of stillness before the first step (default 0.3) and after the last (default 1.2) |
| `peak`, `sfxLevel` | mix levels: see [Real voices and music](#real-voices-and-music) |

A JSON film has no other top-level keys; a misspelt one is flagged by the [schema](screenplay.schema.json) in your editor.
In JavaScript, `setup` and `audio` add your own objects and sounds: see [Extending a film](#extending-a-film).

## Cast

```js
cast: {
  pip: {
    kind: 'critter',            // 'robot' | 'critter' | 'blob' | 'kid' | 'bird' | 'creature' | 'dog' | 'cat' | 'animal' | 'model'
    color: '#ff9ec2',           // body
    accent: '#ff6b8a',          // feet, details
    ears: 'bunny',              // 'bunny' | 'bear' | 'cat' | 'round' | 'floppy' | 'horns' | 'bolts' | 'human' | 'none'
    hat: 'cap',                 // any kind: 'cap' | 'party' | 'beanie' | 'crown' | 'top' (hatColor)
    accessories: ['glasses'],   // 'glasses' | 'scarf' | 'bowtie' | 'backpack' | 'bow' | 'headphones' (in the accent colour)
    scale: 1,
    at: [-3, 0],                // [x, z] on the ground; the camera looks from +z
    facing: 0,                  // radians; 0 faces the camera
    hidden: false,              // start off-stage; reveal with 'show'
    mood: 'happy',              // the mood they start in
    voice: { pitch: 460, rate: 12, wave: 'triangle' },
    label: 'PIP', labelColor: '#ff9ec2',   // subtitle speaker tag
  },
}
```

A `kid` wears `color` as a shirt, `limbColor` as trousers and `accent` as shoes, and takes `skin`, `hair`
(`'short'`, `'bob'`, `'long'`, `'spiky'`, `'bun'`, `'pigtails'`, `'none'`) and `hairColor`. A `bird` has wings for arms
and a beak that opens when it speaks. `films/new-friend.json` uses both.

The kinds: `robot` (the default), `critter`, `blob`, `kid`, `bird`, `creature` (a character invented from its `seed`),
the four-legged `dog`, `cat` and `animal` ([Animals](#animals)), and `model` for a rigged glTF
([Rigged characters](#rigged-characters)). Props are cast members too: `ball`, `gift`, `balloon`, `umbrella`, `sign`,
and the food `apple`, `carrot`, `bone`, `fish`, `cake`, `cup` ([Props](#props)). An unknown kind is an error that lists these.

**Accessories** tell characters of one kind apart: `"accessories": ["glasses", "scarf"]`. Two-legged kinds take `glasses`,
`scarf`, `bowtie`, `backpack`, `bow` (on the head) and `headphones`; they are drawn in the `accent` colour. Animals take
`collar`, `scarf`, `bowtie`, `glasses` and `bow`. A name the kind cannot wear, or an unknown `hat`, is an error that lists the choices.

<p align="center"><img src="media/accessories.jpg" width="100%" alt="Kids, robots and animals wearing glasses, a scarf, a bow, headphones, a backpack and a bowtie" /></p>

A `seed` on a cast member generates another individual of its kind: proportions, face, ears, tail, hair and
accessories. To choose them yourself there are also `tail`, `nose`, `topper`, `body`, `belly`, `accessories`, `headColor`,
`eye` and `pattern`; the values are listed in [patterns.md → Characters from a seed](patterns.md#characters-from-a-seed) and in the schema.

### Animals

`dog`, `cat` and `animal` walk on four legs and take every action the others do:

```json
"cast": {
  "rex":  { "kind": "dog" },
  "mia":  { "kind": "cat", "color": "#9a9aa5", "markings": "socks" },
  "foxy": { "kind": "animal", "species": "fox" },
  "odd":  { "kind": "animal", "seed": 7 }
}
```

<p align="center"><img src="media/animals.jpg" width="100%" alt="A dog, a cat and twelve animals generated from seeds" /></p>

- `species` for an `animal`: `fox`, `bunny`, `pig`, `sheep`, `bear`, `cow`, `mouse`, `deer`. Without it the `seed` picks one.
  A `seed` on any of the three gives another individual: build, face, coat, and now and then a hat or a scarf.
- They walk in diagonal pairs and bound when they `run`. `sit` drops the haunches, `sleep` lies down, `bow` is a play bow,
  `fall` rolls over. `wave`, `point` and `think` lift one front paw; `cheer`, `clap` and `hug` rear up on the hind legs.
- The tail wags fast when the mood is `happy` and droops when `sad`; the ears follow the mood too. The jaw opens with speech.
- A held prop is carried in the mouth (`ball`, `apple`, `carrot`, `bone`, `fish`) or balanced on the back (`gift`, `cake`, `cup`),
  and shrinks to fit the animal, so a mouse and a cow can carry the same ball. It follows the head through nods, sitting and
  rearing up. A `scale` on the prop switches the fitting off. `give` and `throw` are a toss of the head.
- The tail rests the way the species carries it: a cow's hangs, a mouse's trails behind, a dog's and a cat's stand up.
- Each species has its own sound and its own speaking voice: see [Animal sounds](#animal-sounds).
- Standing still and facing the camera, the body turns three-quarter so it does not hide behind the head.
- Parts, all optional: `ears` (`floppy`, `cat`, `bunny`, `bear`, `round`, `horns`, `none`), `tail` (`long`, `fluffy`, `ball`,
  `stub`, `curl`, `none`), `snout` (`short`, `long`, `wide`, `pig`, `none`), `markings` (`socks`, `patch`, `mask`, `spots`,
  `wool`, `none`), `horns`, `whiskers`, `collar`, `hat`, `accessories` (`collar`, `scarf`, `bowtie`, `glasses`, `bow`), `pattern`, `scale`.
- Colours: `color` (coat), `accent` (collar, scarf), `headColor`, `limbColor`, `bellyColor` (muzzle, chest, tail tip),
  `markColor`, `earColor`, `pawColor`, `snoutColor`, `tailColor`.
- A `design` dresses people, not animals: they keep their own coat unless you give them a `color` or a `pattern`.

## Script

The script is a list of **steps**, played one after another. A step lasts as long as its longest action,
or exactly `for` seconds if you set it. Everything inside one step starts at the same moment.

```js
{ shot: 'close:pip', pip: ['say', 'Hello!'], bolt: ['look', 'pip'] }
```

| Step key | Meaning |
| --- | --- |
| `<actor>: action` | an action, as `'name'` or `['name', argument]` |
| `shot` | cut to a new camera set-up at the start of the step |
| `via` | transition into that shot: `'fade'`, `'zoom'`, `'glitch'` |
| `title`, `sub` | a title card over the picture for the length of the step |
| `narrate` | a line from the narrator instead of a character (see [Narration](#narration)) |
| `card` | a full-screen card that covers the set: `"LATER THAT DAY"` or `{ title, sub, color, ink, for }` (see [Cards](#cards)) |
| `for` | force the step's length, in seconds |
| `gap` | extra pause after the step |
| `sfx` | a sound at the start of the step: `'sparkle'`, `'pop'`, `'impact'`, `'whoosh'`, `'thud'`, `'boing'`, `'step'`, `'clap'`, `'slide'`, `'munch'`, or an animal off-screen (`'bark'`, `'meow'`, `'purr'`, `'growl'`, `'moo'`, `'oink'`, `'squeak'`, `'baa'`, `'chirp'`) |
| `shake` | shake the camera at the start of the step: `true` or a strength (`0.5` gentle, `2` violent) — pair it with `sfx: 'impact'` |
| `mark` | names this moment. It changes nothing on screen; a JavaScript film reads the time in `audio(band, { marks })` (see [Extending a film](#extending-a-film)) |
| `note` | a comment for people; ignored |

Any other key in a step is the name of a cast member. A name that is not in the cast is an error.

### Actions

| Action | Argument | Notes |
| --- | --- | --- |
| `say` | text, or `{ text, to }` | synthesized voice, lip sync and a subtitle; the step waits for the line to finish. `to` is who the line is said to: a cast member or `'camera'` (see [Who looks at whom](#who-looks-at-whom)) |
| `whisper` | text, or `{ text, to }` | a `say` at low volume: the speaker leans in with a hand by the mouth |
| `walk`, `run` | `{ to: [x, z], for?, then?, gait? }` | the feet plant and do not slide; footsteps sound when a foot lands. Starts with a lean, ends with a settle; afterwards the actor turns to the camera, or to `then`. `gait`: `bouncy`, `skip`, `shuffle`, `tired`, `sneak`, `march`, `stomp`. Without it the mood picks (`happy` is bouncy, `sad` shuffles). Four-legged animals walk, trot or gallop by their speed |
| `look` | actor or prop name, `[x, z]`, an angle, or nothing (the camera) | body turns a little, the head does the rest, so faces stay readable. Looking at the camera follows it if it moves. Holds for its step and wins over the automatic gaze |
| `mood` | `'normal'`, `'happy'`, `'sad'`, `'wow'`, `'angry'` | stays until changed; the face, ears and tail ease into it over a quarter of a second |
| `jump`, `hop` | height, or `{ height, for }` (optional) | anticipation, squash and stretch, landing. Default height 1 for `jump`, 0.35 for `hop` |
| `wave`, `nod`, `shake`, `bow`, `spin` | — | |
| `cheer`, `surprise`, `sad` | — | compound reactions with their own sound |
| `clap`, `laugh`, `think`, `shrug`, `shiver`, `facepalm` | — | `clap` makes a sound on each of its three claps |
| `yawn`, `stretch` | `{ for }` (optional) | a big yawn with a hand to the mouth; arms up on tiptoe (animals bow down and stretch their backs) |
| `fall` | `'left'`, `'right'`, `'back'` (optional) | tips over with a thud, lies there, gets up; picks the side with room by default |
| `dance` | `{ for: seconds }` | on the beat of the music |
| `sit`, `stand` | — | sitting lasts until `stand` |
| `point` | target (optional) | turns toward it and points |
| `hug` | actor name | both actors turn and hug |
| `sleep` | `{ for: seconds }` | eyes closed, a "z" bubble |
| `eat` | `{ for?, finish? }` (optional) | chews with a munch on every bite. A held prop goes to the mouth, and `finish: true` makes it disappear at the end; empty-handed, two-legged characters nibble from their hands and animals eat from the ground. Food props lose a piece with every bite (see [Props](#props)) |
| `sound` | a sound name, or nothing | an animal makes its own sound (see [Animal sounds](#animal-sounds)) |
| `bark`, `meow`, `purr`, `growl`, `moo`, `oink`, `squeak`, `baa`, `chirp` | times, or `{ for }` | the sound by name, for any character |
| `emote` | `'!'`, `'?'`, `'♥'`, `'♪'` … | a bubble above the head (`'!'` without an argument) |
| `show`, `hide` | — | |
| `pause` | `{ for: seconds }` (optional) | does nothing for half a second, or for `for`: makes a step wait without `for` on the step |

Actions with a fixed length (`wave`, `nod`, `cheer`, `think` …) also take `{ for: seconds }` to play slower or faster.
`hold`, `carry`, `give`, `drop` and `throw` are in [Props](#props).

### Narration

`narrate` on a step is a line spoken by nobody on stage: a storyteller.

```json
{ "shot": "wide", "narrate": "Once upon a time, a dog lived by a meadow.", "rex": ["walk", { "to": [-1.6, 0.2] }] }
```

The step waits for the line, like `say`, and actions in the same step play under it. The narrator has a lower, slower
voice than the cast and an italic subtitle with no speaker tag. Nobody turns to listen. Avoid a `say` in the same step:
both talk at once (the two subtitles are then stacked in two rows). Tune the voice at the top level:

```json
"narrator": { "pitch": 225, "rate": 10.5, "wave": "triangle", "gain": 0.36, "label": "NARRATOR" }
```

`label` adds a speaker tag to the subtitle; `labelColor` and `color` set its colours; `spread` and `formant` shape the
voice further; `level` is the volume of a recorded narrator and `eleven` its ElevenLabs voice. With [recorded dialogue](#real-voices-and-music), a line stored under the name `narrator` is used.

### Cards

A `card` is a full-screen title that hides the set: a chapter break.

```json
{ "card": { "title": "MEANWHILE", "sub": "on the other side of the hill" } },
{ "card": "LATER THAT DAY", "for": 1.8 }
```

It fades in at the start of its step and out as the next step begins, so put the new `shot` on the next step and the
cut happens behind the card. Move or `show` and `hide` characters in the card's own step for the same reason. A card
lasts 2.6 seconds, or its `for`. `color` is the background (the design's dark colour by default, or deep navy), `ink`
the text. A film or a scene can open with one (the change of scene then happens behind it), and `narrate` works over it.

### Animal sounds

```json
{ "rex": "bark" },
{ "rex": ["bark", 3] },
{ "miso": "meow" },
{ "miso": ["purr", { "for": 3 }] },
{ "daisy": "sound" }
```

- `sound` picks by kind and species: dog and fox `bark`, cat `meow`, cow `moo`, pig `oink`, sheep and deer `baa`,
  bear `growl`, bunny and mouse `squeak`, and a `bird` `chirp`s. Other kinds need a name: `["sound", "squeak"]`.
- Short sounds (`bark`, `oink`, `squeak`, `chirp`) repeat: a number, or `{ "times": 3 }`. Long ones (`purr`, `growl`)
  take `{ "for": seconds }`. The mouth opens on every sound, with a toss of the head and a bounce; `purr` closes the
  eyes and looks happy, `growl` lowers the head and looks angry.
- The pitch follows the animal: a fox yips higher than a dog, a bear growls lower, and `scale` shifts it further.
  `{ "pitch": 1.3 }` overrides.
- When an animal has a `say` line it still speaks in letters with lip sync, in its species' voice: a mouse is high and
  thin, a bear or a cow is low. `voice` in the cast entry overrides it as usual.
- For an animal nobody sees, use the step's `sfx`: `{ "sfx": "bark" }`.

### Who looks at whom

Gaze is automatic, so you rarely need `look` in dialogue:

- **A speaker looks at whoever they are talking to.** That is the character named in `to`, otherwise the previous
  speaker (they are answering), otherwise the next one (they are asking), otherwise the nearest character on stage.
- **Listeners look at the speaker.** Hidden and sleeping characters do not.
- **With nobody to talk to, the speaker talks to the camera**: alone on stage, or with `"to": "camera"`. They look into the
  lens on every frame, including while the camera orbits, dollies or cuts to a new angle.

```json
{ "pip": ["say", "Hi Bolt!"] },
{ "bolt": ["say", "Hello Pip."] },
{ "shot": { "type": "medium", "on": ["pip"], "orbit": 60 }, "pip": ["say", { "text": "He always says that.", "to": "camera" }] }
```

Eyes and head turn first. The body joins in only for the part of the turn the head cannot make (about 35°), and
while walking the body keeps to its path. Characters facing each other also cheat a little toward the camera so
their faces stay readable. Turns take half a second with easing. Between two lines that come close together, the
gaze holds rather than returning to the front. Taller and shorter characters tilt their heads to meet each other's
eyes. A rigged model turns its head bone, or its whole body if it has no head bone.

`look`, `point` and `hug` always win: they hold for the step they are in, or until the end of the next step if their
own step takes no time. For a character who should keep looking at something else while talking, put the `look` in
the same step as the `say`. `"gaze": false` at the top level turns the automatic gaze off. Example: `films/talk.json`.

### Shots

`'type'` or `'type:actor,actor'`. Without names, group shots frame every character and every prop that is lying on the ground when the shot starts; a prop in someone's hands follows its holder.

| Shot | Framing |
| --- | --- |
| `wide`, `high` | everyone, with room around them |
| `two`, `full` | the named actors, head to toe |
| `medium`, `close` | one actor; the camera drifts toward the side they are facing |
| `low` | hero angle from below |
| `over:a,b` | over the shoulder: the camera stands behind `a` and looks at `b` — the classic dialogue shot |

Every shot has a slow push-in, follows its subjects, and adapts its distance to the aspect ratio.
Group shots (`wide`, `high`, `two`, `full`, `low`) fit the whole group: the camera backs away until every subject, measured by
its real width, is inside the frame, and slides sideways if the group is lopsided. So a row of eight stays in frame in a square
or a vertical film as well, only smaller; when that is too small, name fewer actors (`full:pip,bolt`) or stand them closer.
For manual control pass an object: `{ type: 'full', on: ['pip'], az: 25, elev: 12, fov: 40, zoom: 0.9 }`.
`zoom` scales the camera distance: above 1 pulls back, below 1 pushes in. `push` sets how far the camera moves in during the shot (default `0.045`; `0.2` is a noticeable dolly, `0` is locked off), `orbit` swings it around the subject by that many degrees, and `side: 'left'` flips an `over` shot to the other shoulder. `high` looks down, so the sky leaves the frame.

A title gets a soft band behind it so it stays readable over a busy wall or a pale sky; `titleScrim: false` on the film turns it off.

Two lines that are on screen at the same moment (a `narrate` and a `say` in one step, or two characters who `say`
something in the same step) are stacked in two subtitle rows, the earlier one below. Lines that follow each other use one row.

## Sets

`set` is a name, or an object with `preset` and options. Each preset comes dressed.

| Set | What it is |
| --- | --- |
| `meadow` | a sunny field with trees, rocks and flowers (the default) |
| `night` | the same kind of field under a moon and stars, with fireflies |
| `studio` | an empty floor and backdrop; give it `wall` and `floor` patterns, `backdrop` and `furnish` to make a room |
| `beach` | sand, palms, shells, a sea with a tide and a sailing boat; `{ preset: 'beach', seed, time: 'dusk' }` for another shore |
| `world` | an outdoor place generated from `seed`: climate, trees, horizon, houses ([patterns.md → Rooms and worlds](patterns.md#rooms-and-worlds-from-a-seed)) |
| `starry-night`, `great-wave`, `composition`, `gold-leaf`, `water-lilies` | the set of each [look](#looks) |

```js
set: { preset: 'night', seed: 4, props: [{ type: 'tree', at: [3, -2], scale: 1.4 }] }
```

- `seed` varies the decor (and picks the place for `world`, `beach` and `furnish`).
- `props` adds decor at fixed places: `type` is `tree`, `rock`, `mushroom`, `flower` or `bush`, with `at: [x, z]`, `scale` and `color`.
- `weather` goes on any set: `{ preset: 'meadow', weather: 'rain' }`. The kinds are `rain` (also dims the light), `snow`,
  `leaves` and `petals`; or `{ type: 'snow', amount: 2, wind: 1.5, color: '#fff', size: 1.2, dim: 0.8 }`.
- `time` (`day`, `dusk`, `night`, `dawn`), `climate`, `trees`, `cover`, `horizon`, `houses`, `density`, `sea` and `palette`
  shape a `world` or a `beach`; `wall`, `floor`, `backdrop` and `furnish` make a room of a `studio`. Both are described in
  [patterns.md → Rooms and worlds](patterns.md#rooms-and-worlds-from-a-seed).
- `light` (`morning`, `noon`, `sunset`) is for `water-lilies`.
- The schema lists a few more for fine tuning (sky colours, fog, lights, number of clouds and fireflies).

## Depth of field

`"dof": true` at the top level keeps the focus on the actor in `close`, `medium` and `over` shots and lets the
background go soft; wide and group shots stay sharp. A number scales the blur (`"dof": 1.5`).

## Rigged characters

`kind: 'model'` puts a skinned glTF character in the cast. It walks, runs and acts with its own animation clips,
blended from the frame number; steps are tied to the distance covered, so feet do not slide.

```json
"cast": {
  "rex": { "kind": "model", "model": "robot" },
  "fox": { "kind": "model", "model": "fox" }
}
```

Bundled: `robot` and `fox`. For your own model give `url` (a file in `public/`), `height`, and `clips` — which clip plays for
`idle`, `walk`, `run` and each action: `"clips": { "idle": "Idle", "walk": "Walk", "wave": "Greeting" }`.
`"moods": { "sad": "Sad" }` names the morph target that shows each mood.
Example: `films/robot-and-fox.json`.

Every action shows on a model. An action with a clip plays the clip; the others are layered on whatever clip is playing by
turning bones, found by name (`UpperArm`/`Arm` and the bone below it, `Spine`, `Neck`, `Head`, `Tail`):

| | `robot` (two-legged, with arms) | `fox` (four-legged) |
| --- | --- | --- |
| Clips | `walk`, `run`, `wave`, `jump`, `hop`, `surprise`, `cheer` (thumbs up), `dance`, `nod`, `shake`, `sit`, `fall` (falls, lies, gets up) | `walk`, `run` |
| Arm gestures | `clap`, `point` (the arm reaches toward what it looks at), `shrug`, `facepalm`, `think`, `hug`, `eat`, `give`, `throw`, `catch`, `laugh`, `shiver`: shoulders and elbows are posed over the idle or walk clip | no arms: `wave` and `point` lift a front paw, `clap` is three hops in time with the sound, `cheer`, `laugh`, `hug` wag the tail, `think` and `shrug` tilt the head, `facepalm` and `sad` drop the head and tail, `bow` is a play bow, `eat` lowers the head to the ground, `give` and `throw` toss the head |
| Whole body | `bow` and `sad` bend at the spine; `spin`, `sleep`, the animal sounds and `emote` as for every character | `jump`, `hop`, `spin`, `dance`, `fall`, `shiver` move the whole body; the tail also follows `mood` (happy wags, sad droops) |
| `say` | no mouth: the head nods with each syllable and the hands gesture while it speaks | the head nods with each syllable and the tail wags |
| `hold`, `carry` | both hands close on the prop and stay on it while walking | carried in the mouth (`gift`, `cake`, `cup` on the back), shrunk to fit |
| `mood` | morph targets (`angry`, `wow`, `sad`) | tail only |

- A clip wins over the bone layer: map an action to a clip (`"clips": { "clap": "Clapping" }`) when your model has one.
- A model of your own gets the same layer when its bones are named in the usual way. Add `"quad": true` for a four-legged
  one (the bundled fox has it set). Without arm bones the body leans and pulses instead, and a held prop floats in front
  of the chest.
- `sit` without a sit clip (the fox) is a small crouch.
- Clips are sampled from the frame number and every animated bone is rewritten each frame, so the same frame gives the same
  pixels whatever was drawn before it.

## Looks

A film does not have to look like a cartoon. `look` switches the whole art direction — set, line, brushwork, type:

| `look` | What you get | Example |
| --- | --- | --- |
| `starry-night` | a swirling night sky, a lit village and cypresses, thick flowing brush strokes | `films/starry-night.json` |
| `great-wave` | a woodblock print: flat colour, ink outlines, paper grain, rows of waves, a mountain and a red sun | `films/great-wave.json` |
| `composition` | abstract geometry on cream: circles, triangles, lines and checkerboards that drift and pulse | `films/composition.json` |
| `gold-leaf` | gold on darkness: a mosaic floor, a tree of spirals, falling gold leaf, gilded outlines | `films/golden-tree.json` |
| `water-lilies` | no outlines, short dabs of paint: a pond, lily pads, an arched bridge and willows | `films/three-lights.json` |

```json
{ "look": "great-wave", "cast": { … }, "script": [ … ] }
```

The characters are redrawn in the look's line and shading, and titles and subtitles change typeface. Pick cast colours
from the look's palette and it all sits together. Each look is also a set name, so scenes can mix them, and
`water-lilies` takes a time of day: `"set": { "preset": "water-lilies", "light": "morning" | "noon" | "sunset" }`.
Looks pay off with sky in frame: use `low` and `wide` shots.

## Designs and patterns

`design: 'fiesta'` (any word or number) gives a film its own palette, a patterned room, a title typeface and an
outfit and build for each cast member, and picks a furnished room or a generated outdoor world; a scene can carry its own.
`seed` on a cast member, `kind: 'creature'`, `set: { preset: 'world', seed }` and `furnish` do the same by hand. Walls, floors, clothes and props also take patterns one
by one: `set: { preset: 'studio', wall: 'hero:topography', floor: 'checker' }`, `pip: { kind: 'critter', pattern: 'stripes' }`.
→ [Patterns, palettes and designs](patterns.md)

## Props

Props join the cast with `kind: 'ball' | 'gift' | 'balloon' | 'umbrella' | 'sign'`, or a food kind (below). A sign carries words, three lines at most: `{ kind: 'sign', text: 'SALE\n50%', color: '#ff5d73', ink: '#ffffff' }`. An umbrella or sign is held up in one hand, and stands planted where it is dropped. They can `walk` (a ball rolls), `jump`, `spin`, `show` and `hide` like anyone else, and actors can handle them:

| Action | Argument | |
| --- | --- | --- |
| `hold` | prop name | the prop glides into the actor's hands and follows them, held out in front (a balloon floats at their side). The holding arms stay on the prop while the actor walks or runs; a balloon, umbrella or sign keeps one arm up and the other swings |
| `carry` | prop name | the prop is hugged to the body in both arms and the arms stop swinging: the way to walk somewhere with a gift or a cake. `give`, `drop` and `throw` work from it; for animals it is the same as `hold` |
| `give` | `{ prop, to }` | reach out; the prop passes to the other actor |
| `drop` | prop name | put it on the ground beside them |
| `throw` | `{ prop, to, arc? }` | wind up, the prop flies in an arc, the other actor catches it |

`heldBy: 'pip'` in the prop's cast entry starts it in someone's hands.

```json
{ "mia": ["carry", "gift"] },
{ "mia": ["walk", { "to": [1.5, 0], "then": "pip" }] },
{ "mia": ["give", { "prop": "gift", "to": "pip" }] }
```

### Food

`apple`, `carrot`, `bone`, `fish`, `cake` and `cup` are props that `eat` takes bites of. With every munch a piece goes:
the apple loses a wedge and ends as a core, the carrot and the fish get shorter from the front, the cake loses a slice,
the bone is gnawed smaller and the cup's drink goes down. One `eat` takes about a third; `finish: true` eats it up and
the prop disappears. What is left stays left for the next `eat`. They take `color`, `accent` and `scale` like any prop.

```json
"cast": { "bun": { "kind": "animal", "species": "bunny" }, "carrot": { "kind": "carrot", "heldBy": "bun" } },
"script": [ { "bun": "eat" }, { "bun": ["eat", { "finish": true }] } ]
```

## Several locations

Replace `set` and `script` with `scenes`. The cast is shared; each scene has its own set and can say where everyone starts.

```js
film({
  cast: { pip: { kind: 'critter' }, bolt: { kind: 'robot' }, gift: { kind: 'gift' } },
  scenes: [
    { set: 'meadow',
      cast: { pip: { at: [-4.5, 0] }, gift: { at: [0.6, 0.3] }, bolt: false },   // false: not in this scene
      script: [ … ] },
    { set: 'night', via: 'fade',                                                  // transition into the scene
      cast: { bolt: { at: [1.2, 0], mood: 'sad' }, pip: { at: [-6, 0] }, gift: { heldBy: 'pip' } },
      script: [ … ] },
  ],
})
```

`src/compositions/the-gift` is a complete two-location film with props.

A scene takes `set`, `script`, `cast`, `via` (`'fade'`, `'zoom'`, `'glitch'`), `design`, `music`, and `lead` and `tail`:
the seconds of stillness before its first step (default 0.25 after the first scene) and after its last (default 0.3).

**Music per scene.** A scene can change the mood of the built-in score: `"music": "tense"` (any style name, or `false`
for silence). Scenes without it play the film's style. The tempo stays the same and the chords keep going; the style
switches on the bar line nearest to the scene change. It does not combine with a music file.

`films/storybook.json` is a three-scene story with a narrator, chapter cards, a score that changes with the scene and
animals that bark, meow, purr, moo, growl and eat.

<p align="center"><img src="media/storybook.jpg" width="100%" alt="Three frames of a storybook film: a narrated meadow scene, a chapter card and a growling dog at night" /></p>

## Real voices and music

**Music from a file.** Put a track in `films/music/` and name it:

```js
music: { file: 'meadow-hello.mp3', level: 0.5, offset: 0, duck: 0.4 }
```

It plays for the length of the film (looping if it is shorter), fades out at the end, and is turned down to `duck` under dialogue.

The built-in score has five styles: `playful`, `gentle`, `upbeat`, `sad` (a dark pad and slow bells in a minor key) and `tense` (a low, insistent pulse).

**Recorded dialogue.** By default characters speak in a synthesized "animalese". To give them real voices:

```bash
echo "ELEVENLABS_API_KEY=…" > .env          # .env is git-ignored
npm run voice my-film                        # records every line into films/voices/my-film/
npm run render my-film
```

Each line is recorded once, measured, and stored with its length and a 60 Hz loudness envelope.
The film then takes the timing of every step from the recordings and drives the mouths from the envelope.
Edit a line and run `voice` again: only the changed line is recorded. Choose voices in the cast:

```js
bolt: { kind: 'robot', voice: { eleven: 'Brian' } }     // an ElevenLabs voice name or id
pip:  { kind: 'critter', voice: { say: 'Samantha' } }   // the macOS voice for --provider say
```

**Without an API key.** Any voice tool with a website works, one recording per character:

```bash
npm run voice my-film -- --script            # prints, per character, the text to read: lines joined by 1.5 s pauses
# generate each block, save it as <character>.mp3 in one folder, then:
npm run voice my-film -- --provider import --from ~/Downloads/my-film-voices
```

The recording is cut into lines at its longest pauses. The example films were voiced this way with ElevenLabs.

`--provider say` uses the macOS system voice instead — offline, useful for testing the pipeline.
`voices: false` on the film goes back to the synthesized voice; `voices: 'other-film'` shares another film's recordings.

Mix levels: `sfxLevel` (default 0.5), `music.level`, `voice.level` per actor, and `peak` (default 0.7, about −3 dB) for the whole film.

## Screenplays as JSON

A screenplay is plain data, so it does not have to live in a JavaScript file. Every `films/*.json` is picked up as a film; the file name is its id.

```bash
npm run new my-film -- --json     # creates films/my-film.json
npm run render my-film
```

`docs/screenplay.schema.json` describes the format. Point your editor at it for completion and for a red line under
an unknown action, shot, kind or key: `"$schema": "../docs/screenplay.schema.json"` in this repository (the bundled
films all have it), `"../node_modules/vithree/docs/screenplay.schema.json"` in a folder of your own (`vithree new` writes the
right one). Or hand the schema to a language model together with this page and ask for a film. `films/catch.json` is a
complete example. The loader ignores `$schema`.
Mistakes are reported with the step they are in:

```
Screenplay, step 4: unknown action "fly" for pip (known: say, walk, run, …)
```

## Extending a film

```js
film({
  …,
  // add your own three.js objects; update(t) must be a pure function of time
  setup({ scene, chars, set }) {
    const balloon = makeBalloon();
    scene.add(balloon);
    return { update(t) { balloon.position.y = 2 + Math.sin(t) * 0.2; } };
  },
  // add your own sounds; `marks` holds the time of every step with `mark: 'name'`
  audio(band, { marks }) { band.sfx.impact(marks.boom); },
});
```

`setup` also receives `renderer`, `screenplay` (the compiled timeline of the scene) and `index` (the scene number);
`audio` also receives `scenes` and `duration`.

`compileScript(spec)` returns the timeline without rendering anything — useful for tooling and tests.
`npm run info my-film` prints it: every step with its start time, frame range, shot and a one-line summary (`--json` for tools).

## Without `film()`

The building blocks are exported on their own:

```js
import { createCharacter, createSet, createBand, autoScore } from 'vithree/kit';

const pip = createCharacter({ kind: 'critter', color: '#ff9ec2' });
pip.apply({ x: 1, rotY: 0.3, squash: 1.1, armL: 2.4, face: { mood: 'happy', mouth: 0.6 }, emote: { char: '♥', k: 1 } });
```
