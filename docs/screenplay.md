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
| `formats` | several sizes from one file: `["wide", "reel", "square"]` (also `portrait`, `story`) gives the films `<id>`, `<id>-reel` and `<id>-square`. Every shot is framed again for its shape (see [Vertical and square](#vertical-and-square)). Use it instead of `size` |
| `cast` | the characters and props: see [Cast](#cast) |
| `script` | the steps of a one-location film: see [Script](#script) |
| `scenes` | instead of `set` and `script`: see [Several locations](#several-locations) |
| `set` | where it happens: see [Sets](#sets). Default `meadow` (`studio` when there is a `design`) |
| `look` | a painterly art direction: see [Looks](#looks) |
| `design` | a seed for the whole art direction: see [Designs and patterns](#designs-and-patterns) |
| `typeface` | the typeface of titles and subtitles, by name or seed: see [patterns.md → Typefaces](patterns.md#typefaces) |
| `music` | a style name, `false`, `{ style, bpm, level, duck }`, `{ file, bpm, level, offset, duck }` or a list of [cues](#music-and-effects-by-moment): see [Real voices and music](#real-voices-and-music) |
| `sfx` | effects placed at step marks: see [Music and effects by moment](#music-and-effects-by-moment) |
| `narrator` | the voice of `narrate` lines: see [Narration](#narration) |
| `voices` | `false` for the synthesized voice even when recordings exist, or another film's id to share its recordings |
| `subtitles` | `false` hides them, an object restyles them: see [Subtitles](#subtitles) |
| `exposure` | `'auto'`, a gain such as `0.7`, or `{ target, min, max, speed }`: see [Exposure](#exposure) |
| `grade` | the colour of the finished picture: `'rich'` (default: deep shadows and full colour; tones two stops under middle grey go about a third darker, pale colours fill, faces and bright areas stay as they are), `'vivid'`, `'natural'` (as rendered), `'soft'` (pastel), or `{ saturation, contrast }` where 1 changes nothing. A film with a `look` keeps its own colour unless you write one |
| `gaze` | `false` turns the automatic gaze off: see [Who looks at whom](#who-looks-at-whom) |
| `camera` | who chooses the shots: `'auto'` (the default when no step has a `shot`) or `'manual'` (the default as soon as one has). A scene takes it too: see [A film without shots](#a-film-without-shots) |
| `dof` | depth of field: see [Depth of field](#depth-of-field) |
| `titleScrim` | `false` removes the soft band behind titles |
| `lead`, `tail` | seconds of stillness before the first step (default 0.3) and after the last (default 1.2). `"tail": 0` ends the film on the last frame of its last card |
| `peak`, `sfxLevel` | mix levels: see [Real voices and music](#real-voices-and-music) |

A JSON film has no other top-level keys; a misspelt one is flagged by the [schema](screenplay.schema.json) in your editor.
In JavaScript, `setup` and `audio` add your own objects and sounds: see [Extending a film](#extending-a-film).

### Subtitles

`"subtitles": false` hides them. An object changes how they look; every field is optional:

```json
"subtitles": { "position": "top", "maxLines": 2, "size": 1.2, "font": "bebas", "background": "rgba(0, 0, 0, 0.8)" }
```

| Field | Meaning |
| --- | --- |
| `box` | `false` removes the pill; the text then gets an outline and a soft shadow so that it stays readable |
| `speaker` | `false` leaves out the speaker's name |
| `maxLines` | rows a long line may wrap into, 1 to 4 (default 2). A line that needs more is shown in pages |
| `size` | 1 is the default size |
| `position` | `bottom` (default), `top`, `middle`, or a height from -1 (bottom edge) to 1 (top edge) |
| `font` | a [typeface](patterns.md#typefaces) by name, or a CSS font with a pixel size |
| `color`, `background` | the text and the pill |
| `stroke`, `shadow` | `true`, a colour, or `{ color, width }` and `{ color, blur, x, y }` in em |
| `uppercase` | `true`, or a language code whose rules to use (`"tr"` turns i into İ) |

Without an object a subtitle is one row. When any line of the film is too wide for that, the film's subtitles wrap into two rows. A line
that is still too long (a paragraph of narration) is split at the ends of sentences and clauses into pages that follow the speech.
Short lines are still better: `vithree info` warns about a line over 120 characters, because nothing cuts while it is spoken, and
a single line of thousands of characters also takes many minutes to render the sound of.

### Exposure

`"exposure": "auto"` measures the film once a second and corrects it so that it neither burns out nor stays murky. It is off by
default. A number is a fixed gain: `0.5` is half as bright. `{ "auto": true, "target": 0.42, "min": 0.25, "max": 2, "speed": 1 }`
are the defaults; `"max": 1` only ever darkens, which keeps a night scene dark. Exposure changes at a cut, never slowly across it.
Titles, subtitles and fades keep their own brightness. The [realistic worlds](#realistic-worlds) already meter each shot; do not
add `auto` on top of them without looking.

## Cast

```js
cast: {
  pip: {
    kind: 'critter',            // 'robot' | 'critter' | 'blob' | 'kid' | 'bird' | 'creature' | 'person' | 'dog' | 'cat' | 'animal' | 'model' | 'cutout'
    color: '#ff9ec2',           // body
    accent: '#ff6b8a',          // feet, details
    ears: 'bunny',              // 'bunny' | 'bear' | 'cat' | 'round' | 'floppy' | 'horns' | 'bolts' | 'human' | 'none'
    hat: 'cap',                 // any kind: 'cap' | 'party' | 'beanie' | 'crown' | 'top' (hatColor)
    accessories: ['glasses'],   // 'glasses' | 'scarf' | 'bowtie' | 'backpack' | 'bow' | 'headphones' (in the accent colour)
    scale: 1,
    at: [-3, 0],                // [x, z] on the ground; the camera looks from +z. Without it the cast stands in a row, big animals further apart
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

The kinds: `robot` (the default), `critter`, `blob`, `kid`, `bird`, `creature` (a character invented from its `seed`), `person` (a stylised-realistic human, [People](#people)),
the four-legged `dog`, `cat` and `animal` ([Animals](#animals)), and `model` for a rigged glTF
([Rigged characters](#rigged-characters)), and `cutout` for a flat picture ([Cut-out figures](#cut-out-figures)). Props are cast members too: `ball`, `gift`, `balloon`, `umbrella`, `sign`,
and the food `apple`, `carrot`, `bone`, `fish`, `cake`, `cup` ([Props](#props)). An unknown kind is an error that lists these.

**Accessories** tell characters of one kind apart: `"accessories": ["glasses", "scarf"]`. Two-legged kinds take `glasses`,
`scarf`, `bowtie`, `backpack`, `bow` (on the head) and `headphones`; they are drawn in the `accent` colour. Animals take
`collar`, `scarf`, `bowtie`, `glasses` and `bow`. A name the kind cannot wear, or an unknown `hat`, is an error that lists the choices.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/accessories.jpg" width="100%" alt="Kids, robots and animals wearing glasses, a scarf, a bow, headphones, a backpack and a bowtie" /></p>

A `seed` on a cast member generates another individual of its kind: proportions, face, ears, tail, hair and
accessories. To choose them yourself there are also `tail`, `nose`, `topper`, `body`, `belly`, `accessories`, `headColor`,
`eye` and `pattern`; the values are listed in [patterns.md → Characters from a seed](patterns.md#characters-from-a-seed) and in the schema.

### People

`person` is a human made entirely from code: a skinned body, hands with fingers, a modelled face with lids, lips and teeth, hair in
strands and woven cloth. Stylised like a modern animated feature, not photoreal. It fits the realistic worlds and works in every set.

```json
"cast": {
  "ela":  { "kind": "person", "age": "child", "skin": "#e8b596", "hair": { "style": "braids", "color": "#6b452a" },
            "face": { "eyes": "#4f6a3c", "freckles": true }, "coat": { "style": "coat", "color": "#b03a30" },
            "bottom": "leggings", "shoes": "boots", "hat": "beanie", "accessories": ["scarf"], "gloves": "#d9a441" },
  "omar": { "kind": "person", "seed": "omar", "sex": "male" }
}
```

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/people.jpg" width="100%" alt="Nine people made from code, from a toddler to an elder with a walking stick; one uses a wheelchair, others wear a raincoat, an apron and a uniform" /></p>

- A `seed` invents a whole person (age, build, face, skin, hair, clothes), the same one every time. Fields you write win. Without a
  seed you get a plain adult; `age` and `sex` still choose the proportions.
- `age`: `toddler`, `child`, `teen`, `adult`, `elder`. `sex`: `female`, `male`. `build`: `thin`, `slim`, `average`, `sturdy`, `heavy`, `large`.
  `height` in scene units (an adult is about 2.2, a child 1.5, a toddler 1.1). `skin` is any colour.
- `hair`: a style, or `{ style, color, length, bangs, side, tips, tie }`. Styles: `bald`, `buzz`, `short`, `crop`, `spiky`, `bob`, `long`,
  `wavy`, `ponytail`, `bun`, `braids`, `braid`, `curly`, `afro`. Long hair, tails and braids swing with the movement. An
  elder man has a receding, thinner hairline; `bald` leaves him short hair at the sides and the back.
- `face`: `eyes` (colour), `nose` (`normal`, `small`, `big`, `long`), `lips` (`normal`, `thin`, `full` or a colour), `brows` (`normal`, `thin`,
  `thick`, `none`), `browColor`, `freckles`, `beard`, `wrinkles`, `lashes`, `makeup`; the last five go from 0 to 1.
  `beard` is also a style: `stubble`, `moustache`, `goatee`, `short`, `full`, `long`, in the hair colour or in `beardColor`.
- Clothes: `top` (`tshirt`, `shirt`, `sweater`, `turtleneck`, `hoodie`, `polo`, `uniform`), `bottom` (`trousers`, `jeans`, `shorts`, `leggings`, `skirt`), or a `dress`
  (`short`, `knee`, `midi`, `long`; `sleeves`), `coat` over them (`coat`, `parka`, `puffer`, `raincoat`), `apron` (`bib`, `waist`; not with a coat),
  `shoes` (`sneakers`, `boots`, `shoes`, `slippers`, `sandals`, `wellies`, `barefoot`), `gloves`, `tights`.
  Each is a style, a `"#colour"`, or `{ style, color, fabric, pattern, stripes }`. Fabrics: `cotton`, `knit`, `denim`, `wool`, `puffer`, `leather`, `fleece`, `vinyl`.
  A top takes `sleeves` (`none`, `short`, `long`). `"hood": true` inside the garment (`"coat": { "style": "parka", "hood": true }`) puts the hood of a `hoodie`, `raincoat`, `parka` or `puffer` up; it replaces a hat. `"badge": false` takes the badge off a `uniform`.
  `color` dresses the upper body, `limbColor` the legs, `accent` the accessories; `scarfColor` and `hatColor` set those alone.
- `hat` and `accessories` are those of the other two-legged kinds. Every action, gait and mood works, and props sit in the hands.
- `sit` brings a seat that fits the place: a stool indoors (a chair for an elder), a log outdoors. Choose one with `["sit", "rock"]`, or sit on
  a present from the cast with `["sit", { "on": "box" }]`. The seat stands behind the person for the whole scene, so leave room there.
  Everybody walks around it, and the sitter comes to its front and turns before sitting down.
  In `home` and `street` the furniture of the place is used: [Rooms and a street](#rooms-and-a-street).
- `sit` takes as long as sitting down does: 1.5 s for a person (a little more straight after a walk), 0.9 s for the others; `stand` takes
  1 s and 0.7 s. `"for": 3` holds the pose longer; a `for` below about 1.5 s cuts away while the person is still going down.
- An animal that sits stands up by itself before `jump`, `hop`, `spin`, `dance` or `stretch`, because it does these on its feet. Without a `for` the
  step becomes up to 0.7 s longer; with a `for`, standing up takes what the action leaves of it (at least 0.3 s). Write `sit` again if it should sit afterwards.
- Gestures use the whole body and differ from person to person: the size, the leading side and the timing come from the name, `seed`, `age` and `build`; an elder plays them smaller and does not leave the floor in `cheer`, a
  child bigger, a sad or sleepy character less. The same holds for the moments at which somebody who stands shifts their weight: they belong to the person, not to the place in the cast.
- `stance` is where empty hands rest while standing: `crossed`, `hips`, `clasped`, `behind`. A mood that uses the hands, a gesture or a held prop wins.
- `"aid": "cane"` gives a walking stick: it stays in the right hand and is planted on the walk, one-handed gestures move to the left hand, and it hangs
  on the arm while both are busy. `"aid": "wheelchair"` seats the person for the whole film: `walk` rolls the chair with the hands on the rims. Do not use `sit`,
  `stand` or `sleep` for them. `{ "kind": "wheelchair", "color": "#2f5f8a" }` colours it.
- Next to a person, animals and food get [natural sizes](#sizes-next-to-a-person).
- `sleep` lies down on the ground; someone who is sitting nods off in the seat. Near a bed it lies down in it, the upper body raised on the pillow (in the `hospital` on the raised back of the bed) and the blanket up to the chest, so the face shows from the foot of the bed in a `wide`. It lasts until the sleeper's next own action, however many steps that takes.
- In a winter set or falling snow a person in a `coat` wears gloves. `"gloves": false` keeps the hands bare.
- A mood changes the whole person: brows, lids, cheeks and mouth, but also how they stand, how often they blink and where their hands rest
  (`proud` puts them on the hips, `scared` in front of the chest). `["mood", { "mood": "angry", "amount": 0.5 }]` plays it at half strength.
- While a person speaks, the hands follow the line: numbers are counted on the fingers, a question opens the palms, "I", "you", "stop",
  "big", "small", "please" and "hello" have their own gesture, and the brows lift on stressed words. A person who holds something keeps
  the hands on it.
- No two people do it alike. Which hand speaks, which gestures somebody likes, when they blink and how they listen (hands clasped, a hand
  on the chin or the hip, arms down) come from the name, `seed`, `age` and `build`. So do starting and stopping: everybody leans back
  before the first step and settles after the last one, an elder or a `sleepy` adult slowly, a toddler with a wobble.

  <img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/people-acting.jpg" width="100%" alt="Eleven moods, played by a child, an adult and an elder" />
- In the mood `wow` the eyes stay wide and do not blink; `scared` blinks in quick flutters. Actions that close the eyes (`sleep`, `yawn`, `laugh`) still do.
- A mood arrives, settles and leaves slowly: surprise comes at once, sadness takes almost a second to go. `shy` looks away and glances back, `sleepy` nods off and catches itself.
- People react to what happens near them, each after a delay of their own: they start and turn when somebody falls, flinch at a shout (a line with `!!`, a word in
  capitals, or `!` from somebody `angry` or `scared`), smile when somebody cheers and glance at a hand-over. Nothing to write. An action, a line, a `mood` or a `look` of their own at that moment wins; `"gaze": false` keeps their eyes where they are.
- Somebody who holds a small prop (a cup, a flower) uses the other hand to `yawn`, `think` or `facepalm`.
- A `parka` has a fur collar: `"coat": { "style": "parka", "fur": "#6b4a32" }` sets its colour.
- For a `hug`, stand the two anywhere up to about 2 units apart: both step in until they touch, hold for the whole step (`"for": 3` for a long one) and step back.
  Next to somebody much smaller the taller one kneels, a seated partner is hugged by leaning in, and an animal gets the arms round its neck. Give those at least 2 seconds.
- Faces are drawn for close shots: use `close` for lines, and `"dof": true`. Building a person takes about a second.
- Not possible: a photoreal person, a likeness of a real one, or clothes that come off during a film.

Examples: `films/snowflake.json`, a child and her grandmother in a winter forest, and `films/quality-control.json`, a grandfather, a cake
and a missing slice.

### Sizes next to a person

Cartoon kinds are all about 2 units tall, which suits a cartoon but not a scene with a human in it. As soon as the cast has a
`person`, animals and props without a `scale` get a natural one (an adult is about 2.2 units):

| | `scale` | | `scale` | | `scale` |
| --- | --- | --- | --- | --- | --- |
| `mouse` | 0.22 | `dog` | 0.62 | `apple` | 0.28 |
| `bunny` | 0.38 | `pig` | 0.72 | `carrot`, `cup` | 0.36, 0.38 |
| `cat` | 0.42 | `sheep` | 0.8 | `bone`, `cake` | 0.4, 0.42 |
| `fox` | 0.5 | `bear` | 1.2 | `ball`, `fish` | 0.44, 0.5 |
| | | `deer` | 1.22 | `gift` | 0.52 |
| | | `cow` | 1.3 | `balloon` | 0.6 |

An `umbrella` and a `sign` keep their size. A person holds an apple, a carrot, a bone, a fish or a cup in the right hand, and a ball, a gift or a cake in both.

`"scale": 1` keeps the cartoon size, and any other number is yours. Small animals need closer shots: `two` and `medium` frame them for you.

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

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/animals.jpg" width="100%" alt="A dog, a cat and twelve animals generated from seeds" /></p>

- `species` for an `animal`: `fox`, `bunny`, `pig`, `sheep`, `bear`, `cow`, `mouse`, `deer`. Without it the `seed` picks one.
  A `seed` on any of the three gives another individual: build, face, coat, and now and then a hat or a scarf.
- They walk in diagonal pairs and bound when they `run`. `sit` drops the haunches, `sleep` lies down, `bow` is a play bow,
  `fall` rolls over. `wave`, `point` and `think` lift one front paw; `cheer`, `clap` and `hug` rear up on the hind legs.
- The tail wags fast when the mood is `happy` and droops when `sad`; the ears follow the mood too. The jaw opens with speech.
- Each species moves in its own way: a bunny hops even at walking pace, a mouse bounds, a bear ambles and a cow nods with every step; a cat leaves the ground
  twice in each stride of a gallop, a cow only once. A paw that carries weight stays where it stands, so turning, sitting down and coming back from a bowl happen in small steps.
- While nothing happens an animal shifts its weight, glances, sniffs, and flicks an ear; an ear turns to whoever speaks. Two animals of the same kind never do it at the same moment.
- A held prop is carried in the mouth (`ball`, `apple`, `carrot`, `bone`, `fish`) or balanced on the back (`gift`, `cake`, `cup`),
  and is made small enough for the smallest animal that carries it. A prop keeps that one size for the whole film: in the mouth, in a hand
  and on the ground. It follows the head through nods, sitting and rearing up. A `scale` on the prop sets the size yourself. `give` and `throw` are a toss of the head.
- The tail rests the way the species carries it: a cow's hangs, a mouse's trails behind, a dog's and a cat's stand up.
- In the realistic worlds (`forest`, `lake`, `home`, `street`) they are lit like the place, with a short coat of fur and no outline. With a `person` in
  the cast they are [drawn in full detail](#animals-beside-a-person).
- Each species has its own sound and its own speaking voice: see [Animal sounds](#animal-sounds).
- Standing still and facing the camera, the body turns three-quarter so it does not hide behind the head.
- Parts, all optional: `ears` (`floppy`, `cat`, `bunny`, `bear`, `round`, `horns`, `none`), `tail` (`long`, `fluffy`, `ball`,
  `stub`, `curl`, `none`), `snout` (`short`, `long`, `wide`, `pig`, `none`), `markings` (`socks`, `patch`, `mask`, `spots`,
  `wool`, `none`), `horns`, `whiskers`, `collar`, `hat`, `accessories` (`collar`, `scarf`, `bowtie`, `glasses`, `bow`), `pattern`, `scale`.
- Colour words are read as they are meant on a coat or a shirt: `brown` is brown (CSS makes it brick red), and `ginger`, `golden`, `blonde`, `cream`, `rust` and `charcoal` work too. A hex colour is exact.
- Colours: `color` (coat), `accent` (collar, scarf), `headColor`, `limbColor`, `bellyColor` (muzzle, chest, tail tip),
  `markColor`, `earColor`, `pawColor`, `snoutColor`, `tailColor`.
- A `design` dresses people, not animals: they keep their own coat unless you give them a `color` or a `pattern`.

#### Animals beside a person

Next to a `person` in a realistic world, the same `dog`, `cat` and `animal` are drawn to match: a sculpted body with fur, eyes with
lids, a mouth with teeth and a tongue, and feet that stay where they step. You write nothing for it, and every action works the same.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/animals-real.jpg" width="100%" alt="A teenager in a forest at dusk with a bear and its cub, a deer, a cow, a pig, a fox with an apple in its mouth, a beagle, a sheep, a cat, a bunny and a mouse" /></p>

- The rule: the cast has a `person`, any scene plays in `forest`, `lake`, `home` or `street`, and the film has no painted `look`. It holds for the
  whole film, so an animal does not change between scenes. Everywhere else they are cartoons.
- `"style": "real"` or `"style": "toon"` on an animal or a prop decides it yourself, in any set.
- `breed`: for a `dog` `retriever`, `shepherd`, `beagle`, `husky`, `corgi`, `dalmatian`; for a `cat` `tabby`, `ginger`, `tuxedo`, `siamese`,
  `calico`, `black`, `persian`. Without it the `seed` picks one, and without a seed it is the first of the list.
- `"antlers": true` gives a `deer` antlers.
- `"age": "child"` makes a young one (a cub, a puppy, a fawn): a bigger head and eyes, a shorter muzzle and shorter legs.
- Props follow the same rule: next to a person in a realistic world an apple has speckled skin and a stem, a gift paper and ribbon, a balloon
  is see-through, a sign is painted wood. Bites, sizes, `color` and `pattern` work as before; without a `color` a prop has the colour of
  its material. An animal opens its jaws as far as the prop needs and holds it between them, below the eyes.
- `color`, `hat`, `accessories`, `scale` and `seed` work as above. The cartoon parts (`ears`, `tail`, `snout`, `markings`) and `pattern` are
  ignored: the species and the breed decide them.

```json
"rust": { "kind": "animal", "species": "fox" },
"bo":   { "kind": "dog", "breed": "beagle", "accessories": ["collar"] }
```

Example: `films/apple-thief.json`, a girl, a fox, a bunny and a deer.

## Script

The script is a list of **steps**, played one after another. A step lasts as long as its longest action,
or exactly `for` seconds if you set it. Everything inside one step starts at the same moment.

```js
{ shot: 'close:pip', pip: ['say', 'Hello!'], bolt: ['look', 'pip'] }
```

| Step key | Meaning |
| --- | --- |
| `<actor>: action` | an action, as `'name'` or `['name', argument]` |
| `shot` | cut to a new camera set-up at the start of the step. If the new view is nearly the old one (the same people, under 22° and 22% in size), the camera glides there instead of cutting, because such a cut looks like a mistake |
| `via` | transition into that shot: `'fade'`, `'zoom'`, `'glitch'`, `'whip'` ([whip pan](#moving-the-camera)) |
| `title`, `sub` | a title over the picture for the length of the step. `\n` in a `title` starts a new row (two or three rows read well). A title too long for one readable row is split into balanced rows by itself, sooner in a vertical format. `wide`, `two` and `full` shots keep every head (with hair and hat) below it; a `close` or `medium` shot does not make room |
| `narrate` | a line from the narrator instead of a character (see [Narration](#narration)) |
| `card` | a full-screen card that covers the set: `"LATER THAT DAY"` or `{ title, sub, color, ink, for }` (see [Cards](#cards)) |
| `for` | force the step's length, in seconds |
| `gap` | extra pause after the step |
| `sfx` | a sound at the start of the step (a name, `{ type, gain, delay }`, `{ file: 'bell.wav' }` from `films/sfx/`, or a list): `'sparkle'`, `'pop'`, `'impact'`, `'whoosh'`, `'thud'`, `'boing'`, `'step'`, `'clap'`, `'slide'`, `'munch'`, or an animal off-screen (`'bark'`, `'meow'`, `'purr'`, `'growl'`, `'moo'`, `'oink'`, `'squeak'`, `'baa'`, `'chirp'`), or a door off-screen (`'door'`, `'shut'`, `'fridge'`) |
| `shake` | shake the camera at the start of the step: `true` or a strength (`0.5` gentle, `2` violent) — pair it with `sfx: 'impact'` |
| `mark` | names this moment for [music and effect cues](#music-and-effects-by-moment). It changes nothing on screen; a JavaScript film reads the time in `audio(band, { marks })` (see [Extending a film](#extending-a-film)) |
| `note` | a comment for people; ignored |

Any other key in a step is the name of a cast member. A name that is not in the cast is an error.

### Actions

| Action | Argument | Notes |
| --- | --- | --- |
| `say` | text, or `{ text, to, face, id, pitch, tempo, gain }` ([line ids](#recorded-dialogue)) | synthesized voice, lip sync and a subtitle; the step waits for the line to finish. `to` is who the line is said to: a cast member, `'camera'` or an angle. `face: true` turns the whole body to them, `false` only the head (see [Who looks at whom](#who-looks-at-whom)) |
| `whisper` | text, or `{ text, to }` | a `say` at low volume: the speaker leans in with a hand by the mouth |
| `walk`, `run` | `{ to: [x, z], for?, then?, gait? }` | the feet plant and do not slide; footsteps sound when a foot lands. The body turns on the spot before the first step (small steps if the turn is large) and leaves on a curve. The path goes around other characters, props, the decor, trees and water; see [Walking around things](#walking-around-things). Starts with a lean, ends with a settle; afterwards the actor turns to `then`, or to whoever they speak with next, or to the camera. `gait`: `bouncy`, `skip`, `shuffle`, `tired`, `sneak`, `march`, `stomp` (`skip` is a real skip: step, hop on the same foot, then the other side). A two-legged character that only moves a step or less steps sideways or back and keeps facing the same way. Without a `gait` the mood picks (`happy` is bouncy, `sad` shuffles). Four-legged animals walk, trot or gallop by their speed |
| `look` | actor or prop name, `[x, z]`, an angle, or nothing (the camera) | body turns a little, the head does the rest, so faces stay readable. Looking at the camera follows it if it moves. Holds for its step and wins over the automatic gaze |
| `mood` | `'normal'`, `'happy'`, `'sad'`, `'wow'`, `'angry'`, `'scared'`, `'sleepy'`, `'shy'`, `'proud'`, `'disgusted'`, `'curious'` | stays until changed; the face, ears and tail ease into it over a quarter of a second. For a `person`, `{ "mood": "sad", "amount": 0.5 }` sets how strongly it is played (0 to 1.5, default 1) |
| `jump`, `hop` | height, or `{ height, for }` (optional) | anticipation (a two-legged character crouches just before the action starts), squash and stretch, landing. Default height 1 for `jump`, 0.35 for `hop`. A `person` crouches just before the action starts and absorbs the landing after it, and jumps as high as people do (about 0.4 for an adult, less for a child, a toddler and an elder) unless you write a height |
| `wave`, `nod`, `shake`, `bow`, `spin` | — | a two-legged character winds up, spins on the ball of one foot with the other drawn up, and settles; seen from the side, a `person` waves clear of the face |
| `cheer`, `surprise`, `sad` | — | compound reactions with their own sound |
| `clap`, `laugh`, `think`, `shrug`, `shiver`, `facepalm` | — | `clap` makes a sound on each of its three claps |
| `door` | `'open'`, `'close'`, `'enter'`, `'exit'`, or `{ do, which: 'front' \| 'side' }` | only in the rooms of the `home` set. The character walks to the door, reaches for the handle and the leaf swings; `exit` walks out and is gone, `enter` comes in from behind the wall. See [Doors](#doors) |
| `open`, `close` | `'fridge'` | only in a `kitchen` of the `home` set. The character walks to the fridge, takes the handle and the door swings with the hand on it; the inside is lit. See [The fridge](#the-fridge) |
| `yawn`, `stretch` | `{ for }` (optional) | a big yawn with a hand to the mouth; arms up on tiptoe (animals bow down and stretch their backs) |
| `fall` | `'left'`, `'right'`, `'back'` (optional) | sways the other way, tips over with a thud, lies there, gets up (a two-legged character through a crouch, with its knees giving way first); picks the side with room by default |
| `dance` | `{ for: seconds }` | on the beat of the music, facing the camera (a two-legged character that looks elsewhere first turns to it step by step, and back afterwards). Two-legged characters stay on the ground: the weight changes foot on every beat, the knees give, and the arms change their pattern from bar to bar (smaller for an elder, squashier for a cartoon) |
| `sit`, `stand` | — ; a person also takes a seat: `'stool'`, `'chair'`, `'log'`, `'rock'`, `'ground'` or the name of a `gift` | sitting lasts until `stand`. A person gets a real seat, see [People](#people) |
| `point` | target (optional) | turns toward it and points |
| `hug` | actor name | both turn, step in until they touch, hold for the whole step and step back; `close` and `medium` frame the two together |
| `follow` | actor name, or `{ who, side, gap }` | from this step on, whenever the leader walks the follower walks along: beside the leader (`side`: the leader's own `left` or `right`; without it the side the follower is on) or `behind`, `gap` units away, at the leader's speed with its own gait, around obstacles, glancing at the leader, and it stops where the leader stops. Lasts until the follower gets an action of its own; `say`, `whisper`, `mood`, `look`, `emote` and sounds keep it. May stand next to a timed action |
| `pat` | actor name, or `{ who, for }` | a person or a two-legged character walks within reach, bends or crouches as the height asks, and strokes the head of an animal, a child or a cartoon character two or three times (somebody their own height gets a pat on the shoulder). `for`: seconds of stroking (default 1.3). Needs empty hands; an animal cannot pat |
| `sleep` | `{ for: seconds }` | eyes closed, a "z" bubble (not over a `person`). A `person` sleeps on until their next own action |
| `eat` | `{ for?, finish? }` (optional) | chews with a munch on every bite. A held prop goes to the mouth, and `finish: true` makes it disappear at the end; empty-handed, two-legged characters nibble from their hands, and animals eat the nearest food on the ground, or drink from a `bowl`, in front of them. Food props lose a piece with every bite (see [Props](#props)) |
| `drink` | a bowl or the held cup by name, or `{ prop?, for?, finish? }` (optional) | an animal walks to the named `bowl` (the nearest one when none is named), lowers its head, laps and then licks its lips; the water in the bowl ripples with every lap and sinks a little (`finish: true` empties it). In the `lake` set an animal with no bowl in the cast walks to the waterline and drinks from the lake; anywhere else that is an error that asks for a bowl. A two-legged character sips from the `cup` it already holds (`pick` or `hold` it first): the cup goes up and tilts with the head (a cartoon character lifts it with both hands and gulps); a cup with `"hot": true` gets a careful sip, and `finish: true` empties it (it stays in the hand). `eat` still works with a bowl or a cup, but `drink` is the word to use: it brings the animal to the bowl and never makes the cup disappear. Example: `{ "shot": "full:rex", "rex": ["drink", "water"] }` with `"water": { "kind": "bowl", "fill": "water", "at": [1.6, 1] }` in the cast (`films/thirsty.json`) |
| `sound` | a sound name, or nothing | an animal makes its own sound (see [Animal sounds](#animal-sounds)) |
| `bark`, `meow`, `purr`, `growl`, `moo`, `oink`, `squeak`, `baa`, `chirp` | times, or `{ for }` | the sound by name, for any character |
| `emote` | `'!'`, `'?'`, `'♥'`, `'♪'` … | a bubble above the head (`'!'` without an argument) |
| `show`, `hide` | — | |
| `pause` | `{ for: seconds }` (optional) | does nothing for half a second, or for `for`: makes a step wait without `for` on the step |

**One timed action per character and step.** A character can set a mood or a look and do something in the same step: write a list of
actions, each a name or a `[name, argument]` pair.

```json
{ "mia": [["mood", "sad"], ["look", "bolt"], ["say", "I lost it."]] }
```

When several characters do the same thing in one step (`cheer`, `jump`, `look`, `walk`, …), the second and later ones start
a few frames after the first and finish with it, so they do not move like copies. `dance` stays on the beat.

`look`, `mood`, `show` and `hide` take no time and all count; next to them goes at most one timed action (`say`, `walk`, `wave` …). For two
timed actions of the same character, write two steps. A step with only a `mood` or a `look` has no length: it takes effect and the next step
starts at the same frame (`vithree info` shows it as `at 236`).

`facepalm`, `think`, `point`, `wave` and `yawn` use the arm nearer to the camera when the character is seen from the side.
A rigged `model` does the same for gestures posed on its bones; a gesture that plays a clip of the model (such as the robot's `wave`) keeps the arm of the clip, and a four-legged model always lifts its right paw.

Actions with a fixed length (`wave`, `nod`, `cheer`, `think` …) also take `{ for: seconds }` to play slower or faster.
`hold`, `carry`, `give`, `drop` and `throw` are in [Props](#props).

### Walking around things

`to` is where the actor ends up; the way there is found for you. Characters walk around each other, around props on the ground,
set decor, trees and water. When two of them cross at the same moment, the later one gives way. The step keeps its length, so on a
long detour the actor hurries.

- A target inside something moves to the nearest free place, and the browser log says so:
  `Screenplay, step 3: bo cannot stand at [0, 0]: the rock is there. Moved to [-0.6, 0.1]`.
- In a crowd, somebody who would hide another face in a group shot (`wide`, `two`, `full`) may stand up to a quarter of their own height (about 0.4)
  beside the place you wrote, when the camera cannot solve it by turning a little. Only characters who just stand and talk move: nobody who sits, sleeps,
  touches something or somebody, or is followed.
- A prop that the actor picks up right after the walk is not an obstacle.
- When there is no way through, the actor walks straight and the log says so.

### Walking together, and a pat

`follow` makes one character go wherever another goes; you write only the leader's walks. `pat` is the hand on the head at the end of it.

```json
{ "rex": [["follow", "mia"], ["bark"]], "mia": ["say", "Ready, Rex?"] },
{ "shot": "track:mia", "mia": ["walk", { "to": [0.6, 0.4] }] },
{ "mia": ["walk", { "to": [2.6, 0.9] }] },
{ "shot": "two", "mia": ["pat", { "who": "rex", "for": 2 }] }
```

- The follow starts in the step it is written in and stays on: in every later step where the leader walks, the follower walks too. It ends
  when the follower gets an action of its own (`sit`, `walk`, `eat` …). A line, a `mood`, a `look`, an `emote` or a sound does not end it.
- The follower takes the same time as the leader and picks its gait from that speed: a dog trots beside a walking person, a small
  child half-runs. It leaves a moment after the leader and stops beside them a moment later. A follower who starts far away runs to
  catch up and arrives after the leader; a follower can be followed in turn (a chain).
- `side` is the leader's own `left` or `right`, or `behind`. Without it the follower stays on the side it is on (the camera side when it
  stands right behind or in front). `gap` is the distance between the two in units; it is never less than their bodies need.
- The place beside the leader is found after the leader's real path is known, so the follower goes around the same table. It does not go
  through a door (`door` moves are not followed), and following yourself, a prop, or each other is an error. A leader who never walks
  in the scene is a warning.
- `pat`: the one who pats walks up when further than a step away, then the hand comes down from above, strokes (an animal: from the head
  towards the neck; a child or a cartoon character: across the hair; somebody their own height: two taps on the near shoulder) and lifts.
  A low head makes a person bend, a very low one (a cat, a sleeping dog) go down on one knee. Shoot it in `two`. The one who is patted
  keeps its place; a realistic animal leans into the hand, and a tall one (a cow, a deer) lowers its head to it, so both faces stay in
  the picture, and raises it again when the person leaves. A target that sits or lies is patted where its head is at that moment. A
  character who sits can pat whoever is within reach of the seat; further away it is an error that says to stand up first. A cartoon
  character has short arms: it pats somebody its own height on the side of the body, not on the head.

Example: `films/walkies.json`.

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

A `card` is a full-screen title that hides the set: a chapter break. `\n` in its `title` starts a new row. A long one is split into rows by itself.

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

Eyes and head turn first and the body follows, so two people in a conversation stand facing each other. They cheat only a
little toward the camera. A bystander who hears a line meant for somebody else turns less, and while walking the body keeps
to its path. Turns take about two thirds of a second with easing. Between lines up to five seconds apart the gaze holds
rather than returning to the front.

`face` on a line changes how far the speaker turns: `true` squares the whole body to the listener, `false` turns only the head
and leaves the body where it was. `to` also takes an angle in radians (0 faces the camera, positive turns to screen right):

```json
{ "pip": ["say", { "text": "Look at me when I talk.", "to": "bolt", "face": true }] },
{ "bolt": ["say", { "text": "Something is out there.", "to": 1.2 }] }
```

 Taller and shorter characters tilt their heads to meet each other's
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
| `medium`, `close` | one actor, seen from the front or the front three-quarter: the camera goes to where the face is |
| `low` | hero angle from below |
| `over:a,b` | over the shoulder: the camera stands behind `a` and looks at the face of `b` — the classic dialogue shot. It slides aside when somebody stands in between |
| `track`, `track:a,b` | the camera travels beside whoever walks, at their speed and always at the same size ([Moving the camera](#moving-the-camera)) |

#### A film without shots

When no step of a film names a `shot`, the engine directs it: a `wide` to open, under titles and to close, `over` and `close` for lines, `two` for a hug
or a hand-over, `full` or `track` for a walk, a closer shot for a reaction. It plans the whole scene at once, so it holds when nothing changes, never cuts in the middle
of an action, avoids very short shots and keeps both speakers on their side of the picture. `info` lists the shots it chose; copy them into the script to change one.

One `shot` anywhere switches it off and you direct the film, as described below. `"camera": "manual"` switches it off without writing one (the film stays `wide`);
`"camera": "auto"`, on the film or on one scene, lets the engine fill in the steps between the shots you wrote.

#### Shots you write

A step without a `shot` keeps the one before it. Only when that shot belongs to one character (`close`, `medium`, `over`, `track`) and somebody else acts does the
camera cut by itself: to a `close` of a speaker, a `two` of a pair, the `full` figure of one actor, `wide` for more. `info` shows these cuts; write a `shot` to choose another.

Every shot has a slow push-in, follows its subjects, and adapts its distance to the aspect ratio.
Group shots (`wide`, `high`, `two`, `full`, `low`) fit the whole group: the camera backs away until every subject, measured by
its real width, is inside the frame, and slides sideways if the group is lopsided. So a row of eight stays in frame in a square
or a vertical film as well, only smaller; when that is too small, name fewer actors (`full:pip,bolt`) or stand them closer.

The camera places itself once per shot and stays there:

- `close` and `medium` find the face. If the actor is turned away from the audience (talking to somebody behind them), the camera
  comes round to the front, on the audience's side of the line between the two speakers, so a cut never swaps left and right.
- Group shots leave room for what happens in the shot: the top of a jump, a fall, a prop in the air. A shot that fits already stays as it is.
- If a face is hidden for most of a step by another character, a prop, the decor or a tree, the camera swings, rises or moves
  by the smallest amount that clears it. An angle you give with `az` is kept (in a realistic world it can still move to clear a trunk).

#### Moving the camera

**Track.** `"shot": "track:mia"` travels along with a walk, a little ahead of the walker and with room in front of them, while the background slides past.
Several names walk together in one frame (`"track:mia,rex"`); without names it follows everybody who walks during the shot. Put the `walk` or `run` in the
same step as the shot. It works best with a walk of 2 s or more across the picture. `az` chooses the angle by hand, `zoom` the size and `lead` the room in front
(default `0.2`). Trees and rocks pass between the camera and the actor: when one covers too much, `lint` reports it and an `az` closer to 0 usually clears it.

**Whip pan.** `"via": "whip"` on a step with a `shot` throws the camera sideways into the new shot: 0.4 s of blur, with a whoosh. It turns towards the side
where the next actor stands. Use it for a surprise or a quick answer, once or twice in a film. Give both shots at least a second.

**Rack focus.** Two names in `focus` move the sharpness from one character to the other during the shot:

```json
{ "shot": { "type": "two", "focus": ["mia", "bo"], "zoom": 0.72 }, "mia": ["say", { "text": "Where is Bo?", "to": "camera" }] },
{ "bo": ["say", "Behind you!"] }
```

Without `on`, a `two`, `full` or `over` shot frames the names in `focus`. The focus moves in 0.7 s, just before the second character's first line in the shot; when they say nothing, in the middle of it. `focusAt` sets the second
of the shot at which it starts. The two must stand at different distances from the camera (2 units or more in `z`, or an `az` that puts one behind the other),
otherwise both stay sharp. `over:a,b` framing works as well. One name (`"focus": "bo"`) keeps that character sharp for the whole shot. `focus` switches
depth of field on for its shot; with `"dof": false` on the film it does nothing. A number in `dof` scales the blur here too.

Example with all three: `films/keep-up.json`.

#### Vertical and square

`"formats": ["wide", "reel"]` makes two films, `<id>` and `<id>-reel`. Every command takes either name, and `still`, `sheet`, `lint`, `info` and `render`
also take `--format reel`. The script stays the same; in a frame narrower than it is high the shots are composed again:

- `wide`, `two` and `full` shots of people who stand far apart become a tighter picture of the ones who act, seen at an angle so that two people stack in
  depth. When even that is too small, the shot cuts to a `medium` of whoever speaks. A hand-over, a throw and a hug keep both.
- A `wide` keeps everybody as long as they are still readable, and turns so that no tree of a cartoon set stands in front of them. `lint` names whoever is left out of a `wide`.
- In a room the camera stays below the ceiling, and comes closer with a wider lens where the edge of the ceiling would show. In a portrait or square picture it also stays between the walls.
- Somebody who speaks in a `two`, `full` or `wide` shot with the back to the camera (they stand in front and talk to a person behind) is looked at from the side: the camera moves round to the face.
  Somebody who laughs, claps, thinks, shrugs or cheers while listening turns three-quarter to the camera for it. An `az`, `look` or `then` you wrote is kept.
- `over:a,b` becomes a `medium` of `b` when `b` sits with the back to `a`.
- A sleeper in a bed is seen from above in `full` and `two`, and from the side of the pillow in `close` and `medium`.
- In `forest` and `lake` the new angle does not look into a low sun (`dawn`, `dusk`): its glitter on the water would burn out and the cast would be silhouettes. An `az` you wrote is kept, so write one when you want that picture.
- An `az` you wrote for the wide film is a starting point there. Look at `npm run sheet <id>-reel` as well: a story told in the width of the frame needs its own shots.

For manual control pass an object: `{ type: 'full', on: ['pip'], az: 25, elev: 12, fov: 40, zoom: 0.9 }`.
`zoom` scales the camera distance: above 1 pulls back, below 1 pushes in. `push` sets how far the camera moves in during the shot (default `0.045`; `0.2` is a noticeable dolly, `0` is locked off), `orbit` swings it around the subject by that many degrees, and `side: 'left'` flips an `over` shot to the other shoulder. `high` looks down, so the sky leaves the frame.

A title gets an outline in a contrasting colour and a soft band behind it, so it stays readable over a busy wall or a pale sky; The band is darker and taller where the title lies over a menu board or a blackboard. `titleScrim: false` on the film turns the band off. A `design` never picks a handwriting typeface when a title is in capitals; `typeface` takes any.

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
| `forest` | a realistic forest: tall trees, uneven ground, fog, light shafts ([Realistic worlds](#realistic-worlds)) |
| `lake` | the shore of a mountain lake: sand and pebbles, clear water with reflections, forested slopes ([Realistic worlds](#realistic-worlds)) |
| `home` | a realistic furnished room: living room, kitchen, bedroom, attic, classroom, café, office, bathroom, hallway, shop, library, workshop, hospital room, restaurant ([Rooms and a street](#rooms-and-a-street)) |
| `street` | a realistic small-town square and street with shops, trees, lamps and benches |

```js
set: { preset: 'night', seed: 4, props: [{ type: 'tree', at: [3, -2], scale: 1.4 }] }
```

- `seed` varies the decor (and picks the place for `world`, `beach` and `furnish`).
- `props` adds decor at fixed places: `type` is `tree`, `rock`, `mushroom`, `flower` or `bush`, with `at: [x, z]`, `scale` and `color`.
- `weather` goes on any set: `{ preset: 'meadow', weather: 'rain' }`. The kinds are `rain` (also dims the light), `snow`,
  `leaves` and `petals`; or `{ type: 'snow', amount: 2, wind: 1.5, color: '#fff', size: 1.2, dim: 0.8 }`.
- `foreground: false` takes away the dark grass that `meadow`, `night`, `beach` and `world` put in the lower corners of a `wide` shot.
- `time` (`day`, `dusk`, `night`, `dawn`), `climate`, `trees`, `cover`, `horizon`, `houses`, `density`, `sea` and `palette`
  shape a `world` or a `beach`; `wall`, `floor`, `backdrop` and `furnish` make a room of a `studio`. Both are described in
  [patterns.md → Rooms and worlds](patterns.md#rooms-and-worlds-from-a-seed).
- `light` (`morning`, `noon`, `sunset`) is for `water-lilies`.
- The schema lists a few more for fine tuning (sky colours, fog, lights, number of clouds and fireflies).

### No set: a transparent background

`"background": "transparent"` leaves the set out. The cast is lit as in the studio and keeps its shadows on the ground;
everything else is see-through, so a mascot or a presenter can be laid over your own footage.

```json
{ "background": "transparent",
  "cast": { "mia": { "kind": "critter", "at": [0, 0] } },
  "script": [{ "shot": "medium:mia", "mia": ["say", "Welcome back!"] }, { "mia": "wave" }] }
```

`render` writes `out/<id>.webm` (VP9 with alpha); `--as mov` writes ProRes 4444 for an editing program, `still` a PNG with
alpha. mp4 cannot hold transparency. The fade at the start and the end fades the cast in and out instead of going to black;
titles keep their band and subtitles their box. Write no `set`, or `studio`: any other set is an error.

### Realistic worlds

`forest` and `lake` are full 3D places. The same cast, script, shots, titles, weather and sound work in them:

```json
"set": { "preset": "forest", "seed": "moss", "time": "dawn" }
```

- `seed` picks the place, `time` the light: `dawn`, `day`, `dusk`, `night`.
- `time` and faces: `dusk` is the most flattering (warm, low sun) and the safest choice for a story with people. `dawn` is soft and misty: good for
  quiet scenes. `day` is the clearest; in the forest, patches of sun move over the ground and the cast. `night` is moonlit, with a path of moonlight on the lake; keep the shots close. Every shot is exposed for
  the faces in it, with a soft light on their shaded side; `fill: ["#ffe8d0", 0.6]` sets that light yourself.
- The built-in characters, animals and props take the light of the place and lose the cartoon outline. `"outline": true` on the set
  brings the outline and the flat shading back.
- Positions mean the same as on a set: `[0, 0]` is a spot found for you, 1 unit is 1 unit of character size (about 2 for a kid),
  and `y` follows the ground. Feet stand on the slope, bodies lean with it, props rest on it.
- `props` on the set (`tree`, `rock`, `mushroom`, `flower`, `bush`) stand on the terrain and take the light and the fog of the place.
- A clearing opens around everything the script does, and grass is kept short there. The rest stays dense forest.
  Characters walk around trunks and stay out of the water. The place is chosen for the usual `x ∈ [-6, 6]`, `z ∈ [-5, 2]`.
- The camera keeps out of trunks and hills: when a shot would be blocked it swings a little or moves closer, once per shot.
- Exposure is measured for each shot, so nothing burns to white. `key` makes a place brighter or darker (0.05 is night, 0.2 a bright
  day), `exposure` fixes it by hand.
- `season` (`spring`, `summer`, `autumn`, `winter`) and `weather` go on both: `{ "preset": "forest", "season": "winter", "weather": "snow" }`.
  In winter the lake freezes from the shore. Falling leaves have the shape of leaves, and nothing falls in front of a face in a close shot.
- `trees` chooses the mix: `mixed`, `broadleaf` or `conifer`. Without it the forest is broadleaf in spring (blossom) and autumn (orange and red)
  and mixed in summer and winter; the lake is conifer.
- `forest`: `path` (`true` or `false`; the seed decides) is a trodden path through the glade, `flora` (0…1) its flowers, mushrooms, logs and stumps,
  `dapple` (0…1) the moving patches of sun.
- `lake`: `[0, 0]` is on the beach and the water lies behind the cast, towards `-z`, from about `z = -4`. `shore` puts a `jetty` or a rowing `boat` beside the
  stage, or only driftwood (`wild`); the seed decides. With `"weather": "rain"` the sun goes behind the clouds and drops ring the water.
  `birds: 0` removes the birds.
- Where the sun is, as an angle like `az` in a shot (0 is the camera's side, 90 the right, 180 behind the cast), and its height. It is the same for every seed:

  | | `dawn` | `day` | `dusk` | `night` (moon) |
  | --- | --- | --- | --- | --- |
  | `lake` | 95°, 10° high | 76°, 40° | -148°, 8° | -161°, 17° |
  | `forest` | 126°, 18° | 119°, 49° | -124°, 7° | 143°, 35° |

  Turn a face towards that side to light it, away from it for a rim of light. On the lake at `dusk` the sun sets on the left behind the cast: a shot with `az` about 25 to 35 looks into its glitter on the water.
- `"quality": "draft"` plants a thinner forest that renders much faster. Use it while writing.
- Any other option of [`createForest`](api.md#landscape-and-city) passes through: `fog`, `rays`, `sun`, `wind`, `undergrowth`, `clearings`…
- Scenes that share the same `set` share one world. Two different ones are built one after the other, which takes longer to start.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/lake.jpg" width="100%" alt="The lake set at dawn, day, dusk and night" /></p>
<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/forest-seasons.jpg" width="100%" alt="The forest set in spring, summer, autumn and winter" /></p>

A `look` changes the cast, the brushwork and the titles in a world, but not its trees and ground. Not supported in a world: the room of a
`design` (wall, floor, furniture), and the set options for sky, clouds and hills. Characters do not climb: rocks and bushes that the forest
grows by itself are cleared around the script, not walked around. Example: `films/forest-friends.json`.
To play a film in a world of your own, see [api.md → Worlds](api.md#worlds).

### Rooms and a street

`home` is a furnished room and `street` a small-town street. Both are realistic worlds: people, animals and props are lit by the place,
every shot is exposed for the faces, and the whole script works in them.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/home-street.jpg" width="100%" alt="Rooms and a street made from code, at different times of day and in rain and snow" /></p>

```json
"set": { "preset": "home", "room": "kitchen", "seed": "plum", "time": "morning", "weather": "rain" }
"set": { "preset": "street", "seed": "plum", "time": "evening", "weather": "rain" }
```

- `room`: `living` (the default), `kitchen`, `bedroom`, `attic`, `classroom`, `cafe`, `office`, `bathroom`, `hallway` (front door and stairs),
  `shop` (counter, till, shelves), `library`, `workshop`, `hospital` (a bed and a monitor), `restaurant`.
- `seed` chooses colours, wallpaper, furniture and its places, the shops and their signs. The same seed gives the same room or street at every hour
  and in every weather. On the street it also picks what stands on the square: a fountain, a market stall or planters.
- `time`: `morning`, `day`, `evening`, `night` (`dawn` and `dusk` mean the same as `morning` and `evening`). Lamps go on in the evening and at night. Faces get a soft key on the side of the window or lamp and a dimmer fill on the other: about 2:1 by day, up to 3:1 in the evening and at night. It turns with the camera, so a face keeps its shape in every shot; a lamp close to a head does not burn a spot on it. Outdoors (`forest`, `lake`, `street`) the same key stands on the side of the sun or moon: strongest at `dawn` and `dusk`, nearly flat in rain and snow, and gentler when the sun is behind the character. Skin keeps its own tone under coloured light: a low orange sun warms it but does not turn it red, and moonlight does not turn it grey.
- `weather`: `rain` or `snow`. In a room it falls outside the window and runs down the pane; on the street rain makes the
  ground wet and reflective and drips from the awnings, and snow lies on sills, awnings and benches. Neither falls under an awning or an umbrella.
- `sit` uses the furniture: a person takes the nearest free seat within about 1.7 units. `["sit", "sofa"]` names the kind: `sofa`, `armchair`,
  `chair`, `bench`, `bed`. A walk just before the `sit` ends in front of that seat, so its target only has to be close; after a walk to somebody who sits, it is the seat nearest to them. Somebody who sits in the
  first half second of a scene is already seated when it opens. Without a free seat nearby, `sit` brings its own, as on any set.
- `sleep` within about 2.6 units of a bed (`bedroom`, `hospital`) sits down on its edge, then lies down in it, under the blanket; getting up goes the
  same way back. Farther away the person lies on the floor.
- A chair at a table faces the table, and whoever sits there rests both hands on it. Sofas face the camera; a sofa or bench along a side wall faces the
  middle of the room. Turn the camera with `az` when a seat faces away.
- A wall clock shows the `time` of the set.
- Characters walk around furniture. A prop placed where a table stands rests on the table.
- Keep the action in `x ∈ [-3, 3]`, `z ∈ [-2, 2]` in a room. The walls stand at about `x = ±4.6` and `z = -3.5`, the ceiling at 3.5. A wall between the camera and the room is left out of the picture.
- `"quality": "draft"` skips the floor reflections and fine detail while you write. `key`, `exposure`, `fill` and `outline` work as in the forest.

Examples: `films/the-guest.json`, a rainy street and the living room behind it, and `films/quality-control.json`, a kitchen in the morning.

Where things stand, `[x, z]` in units, with the height of the top. `±` means that the seed decides the side: look at one `wide` still, then use the sign you see.

In the `kitchen` and the `living` room, a small prop without `at` (food, a cup, a book, a letter…) starts on the table.

| Room | Seats | Tables and counters |
| --- | --- | --- |
| `living` | sofa `[-0.8 … 0.8, -2.6]`, armchair `[±2.9, 1.0]` | coffee table `[0, -1.0]`, 0.44 |
| `kitchen` | chairs `[±1.3, -0.9]` | table `[0, -0.9]`, 1.4 × 0.9, 0.94; counter `z = -3.1`, 1.06 |
| `bedroom` | bed around `[±1.6, -1.5]`, chair `[±2.3, -2.1]` | desk `[±2.4, -3.0]`, 0.92 |
| `attic` | armchair `[±1.7, -2.7]` | |
| `classroom` | | teacher's desk `[±2.8, -2.1]`, 0.92; pupils' desks `x = ±3.5`, 0.88 |
| `cafe` | chairs `[±1.4, -0.6]` and `[±3.3, -0.6]`, sofa `[±4.1, 0.4]` | tables `[±2.4, -0.6]`, 0.92; counter `[±0.8, -2.1]`, 1.15 |
| `office` | sofa `[±4.0, 0.4]` | desks `[±1.9, -1.7]` and `[±3.4, -0.3]`, 0.92 |
| `bathroom`, `hallway` | stool `[±4.0, 1.5]`; bench `[±4.2, -1.8]` | |
| `shop` | a stool | counter `[±1, -1.9]`, 1.12; display tables, 0.80 |
| `library` | chairs `[±2.5, -1.5]`, armchair `[±3.3, 0.5]` | reading table `[±2.5, -0.8]`, 0.94 |
| `workshop` | stool `[±0.2, -2.1]` | bench `[±0.8, -3.0]`, 0.99 |
| `hospital` | bed `[±0.8, -1.0]`, chair `[±0.6, -1.9]` | |
| `restaurant` | chairs 0.9 beside each table | tables `x = -2.7, 0, 2.7`, `z = -0.9`, 0.96; a counter, 1.18 |
| `street` | benches `z = -4.9`, café chairs `z = -5.9` | café table, 1.02 |

The door is usually in a side wall near `z = 2` to `3` (`cafe`: `z = -2.6`; `hallway`: the front door, in the back wall at `x = 0`; `attic`: none).

### Doors

The door of a room opens and closes with the `door` action. It works in every room of the `home` set except the `attic`, which has none;
in any other set it is an error that lists the rooms.

```json
{ "ada": ["door", "open"] },
{ "ben": ["door", "enter"] },
{ "ada": ["door", "close"] }
```

| Word | What happens |
| --- | --- |
| `open`, `close` | the character walks to the handle, takes it and the leaf swings (0.9 s) with the hand on the knob: to open, they push it and follow it one step onto the threshold, let go and step back beside the door; to close, they step onto the threshold, take the knob and pull it shut while stepping back. The door stays that way until somebody changes it |
| `exit` | walks to the door, opens it if it is closed, walks out and pulls it shut behind. Through a door that already stands open, the character just walks out and the door stays open. After that the character is gone until an `enter` |
| `enter` | the opposite: the character comes in from behind the wall, and closes the door again if it was closed. A character whose first action is `enter` starts the scene outside, unseen, so `at` is not needed |

- The `hallway` has two doors: the front door in the back wall and a side door. `["door", { "do": "exit", "which": "side" }]` chooses;
  without `which` it is the front door there, and the only door everywhere else.
- Behind the door is a dim corridor, not the street. To go from the street into a house, cut between two scenes: `exit` or a walk
  towards the door in the first, `["door", "enter"]` in the second.
- A door is closed at the start of a scene unless the set says otherwise: `"set": { "preset": "home", "room": "living", "door": "open" }`
  (`"closed"` is the default). In the `hallway`, one state per door: `"door": { "front": "open", "side": "closed" }`. Each scene has its own.
- It opens away from the room, into the corridor, so it never hits furniture or people. It stops at about 77°: seen from the front
  (the `hallway` front door) the open leaf stands in the doorway, lit by the room; in a side wall it is behind the wall on the camera side.
- An animal has no hand for the handle: `open` and `close` are errors for a `dog`, `cat` or `animal`, and it uses `enter` and `exit` only
  through a door that stands open (opened by a person before, or `"door": "open"` on the set). Other cartoon characters reach towards the knob
  with a simpler arm; only a `person` closes the hand on it.
- Each of the four words is a whole action with its own walk: put it alone in a step for that character, and let others talk in the next one.
  Somebody who has left can still `say` a line from outside; any other action needs an `enter` first.
- The step sounds `"sfx": "door"` and `"sfx": "shut"` are the same sounds, for a door nobody sees.
- Use a `wide` shot (or leave the shot to the film) while a door moves: the camera stays inside the room and turns towards the door wall,
  and the threshold is kept in frame (also in `reel`). `medium:<actor>` and `close:<actor>` on somebody who opens or closes a door look over
  their shoulder from inside the room: you see the hand, the knob and the doorway, and the back of the head, not the face.
- Films that never use `door` are drawn exactly as before: the wall is cut open only when a script asks for it.

### The fridge

The fridge in the `kitchen` of the `home` set opens and closes with `open` and `close`:

```json
"cast": { "nora": { "kind": "person" }, "cake": { "kind": "cake", "at": "fridge" } },
"script": [
  { "shot": "medium:nora", "nora": ["open", "fridge"] },
  { "shot": "wide", "nora": ["pick", "cake"] },
  { "nora": ["close", "fridge"] }
]
```

- The character walks to the fridge, takes the handle and pulls the door open (0.9 s) with the hand on the handle, then turns to the shelves.
  To close it they push the door shut. It is closed at the start of a scene and stays the way it was left until somebody changes it.
- Inside are shelves, a few groceries and a lamp that comes on as the door opens.
- `"at": "fridge"` on a prop puts it on the shelf at chest height, for `pick`. One prop per film can start there, and the door has to be open
  before somebody takes it.
- With full hands a character closes the door by leaning on it. To open it, `put` the prop down first (`info` warns).
- In a `medium` shot the camera looks past the shoulder at the handle and the lit shelves; a `wide` shows the whole kitchen. The character
  has their back to the room while they do this, so put a line for the audience after the `close`.
- People and the two-legged cartoon characters can do it; animals cannot. The open door is not an obstacle: do not send a walk through it.
- `["open", "door"]` is an error that points to `["door", "open"]`. Drawers and cupboards do not open.
- The step sound `"sfx": "fridge"` is the same sound, for a fridge nobody sees. Example: `films/midnight-snack.json`.

Example: `films/come-in.json`.

## Depth of field

`"dof": true` at the top level keeps the focus on the actor in `close`, `medium`, `over` and `track` shots and lets the
background go soft; wide and group shots stay sharp. A number scales the blur (`"dof": 1.5`).
To move the focus from one character to another, see [Moving the camera](#moving-the-camera).

## Rigged characters

`kind: 'model'` puts a skinned glTF character in the cast. It walks, runs and acts with its own animation clips,
blended from the frame number; steps are tied to the distance covered, so feet do not slide.

```json
"cast": {
  "rex": { "kind": "model", "model": "robot" },
  "fox": { "kind": "model", "model": "fox" }
}
```

Bundled: `robot` and `fox`. For your own model give `url` (a file in `public/`) and `height`:

```json
"ebru": { "kind": "model", "url": "/models/ebru.glb", "height": 2, "clips": { "wave": "Greeting" } }
```

- `clips` says which clip plays for `idle`, `walk`, `run` and each action. Clips with the usual names (`Idle`, `Walking`,
  `Armature|Run`…) are found by themselves; if there is none for `idle` or `walk`, the error lists the clips in the file.
- `"moods": { "sad": "Sad" }` names the morph target that shows each mood.
- **The face moves when the model has the morph targets for it.** Lip sync drives the ARKit names (`jawOpen`, `mouthFunnel`,
  `mouthPucker`…) or the Oculus names (`viseme_aa`, `viseme_O`, `viseme_PP`…), and blinks and brows drive `eyeBlinkLeft`,
  `browInnerUp` and the like. Nothing to configure. Ready Player Me files have both sets when exported with morph targets.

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

## Cut-out figures

A drawing with a transparent background can join the cast. It stands in the 3D scene like a paper doll: always turned to the camera,
hidden by what is in front of it, lit by the scene, with a shadow in its own shape. Files go in `films/assets/`.

```json
"ada": { "kind": "cutout", "image": "girl.png", "at": [-2, 0] }
"bea": { "kind": "cutout", "image": "sheet.png", "grid": [4, 3], "frames": { "idle": 0, "talk": 1, "walk": 2 } }
"cem": { "kind": "cutout", "frames": { "idle": "cem.png", "talk": ["cem-a.png", "cem-o.png"], "walk": ["cem-1.png", "cem-2.png"] } }
"dua": { "kind": "cutout", "video": "dua.webm", "fps": 24 }
```

- `frames`: `idle` plays at `fps` (8), `talk` goes from a nearly closed to a wide-open mouth and follows the voice, `walk` is one full
  stride. With `grid: [columns, rows]` they are row numbers from 0, otherwise a file name or a list; all pictures need the same size.
- With only an `image` the figure stretches a little with every syllable, and rocks and bobs while it walks.
- `faces` says which way the drawing looks (`right` by default, `left`, or `front` for never mirrored). The figure flips to look at the
  person it talks to and to walk the other way.
- `height` (2 units), `scale`, `headAt` (the face, as a fraction of the height, 0.84), `glow` (own brightness, 0.22), `shadow: false`.
- Every action works in a simple form: `fall` tips it over, `sit` squashes it, `spin` turns the paper, emotes show their bubble. Gestures
  that need arms (`wave`, `point`, `clap`) only move the body. Moods and colours do not change the picture.
- Empty margins are trimmed, so the feet touch the ground. Leave the same margins in all frames.
- A video needs an alpha channel: WebM with VP9. It loops, and the film picks its frames, so a render is exact. To turn a green-screen mp4
  into one: `ffmpeg -i in.mp4 -vf "chromakey=0x00ff00:0.15:0.08,despill=green" -c:v libvpx-vp9 -pix_fmt yuva420p -g 1 -b:v 0 -crf 24 out.webm`

## Your own character

In JavaScript a cast member can be an object you build yourself, with `actor`. It then walks, talks and turns like the rest:

```js
film({
  set: 'meadow',
  cast: { dot: { at: [-2, 0], actor: () => {
    const root = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(0.5), new THREE.MeshToonMaterial({ color: '#ff7a45' }));
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.12), new THREE.MeshBasicMaterial({ color: '#222' }));
    body.castShadow = true; mouth.position.z = 0.47; body.add(mouth); root.add(body);
    return {
      root, height: 1, radius: 0.5,
      apply(p) {
        root.visible = p.visible !== false;
        root.position.set(p.x, p.y, p.z);
        root.rotation.y = p.rotY + (p.headYaw ?? 0);
        const step = p.walk ? Math.abs(Math.sin(p.walk.phase)) * p.walk.amount * 0.15 : 0;
        body.position.y = 0.5 + step;
        body.scale.y = p.squash ?? 1;
        mouth.scale.y = 0.2 + (p.face?.mouth ?? 0);
      },
    };
  } } },
  script: [{ dot: ['walk', { to: [0, 0] }] }, { dot: ['say', 'I am one sphere.'] }],
});
```

`actor(ctx)` is called once per scene, may be async, and gets `{ renderer, width, height, aspect, name, spec }`. It returns:

| | |
| --- | --- |
| `root` | a `THREE.Object3D`. `film()` adds it to the scene |
| `height` | in scene units; kit characters are about 2. Used for framing and eye level |
| `apply(pose)` | puts the character in a pose. Called several times per frame in any order, so it must depend on nothing but `pose` |
| `radius` | optional: half the width, for framing. Measured from the meshes otherwise |
| `anchor(mode)` | optional: where a held prop sits, `{ x, y, z, rotY, size }` in world space, for `'hands'`, `'mouth'` or `'back'`. Without it the prop floats at chest height |
| `quad` | optional: `true` for four legs. Props go to the mouth and the body follows slopes fully |

The fields of `pose` worth reading first (every angle is in radians; any of them can be missing except `x`, `y`, `z`, `rotY`):

| Field | |
| --- | --- |
| `x`, `y`, `z`, `rotY` | position and heading. On uneven ground `y` is still 0 when standing: `film()` places `root`'s parent on the terrain |
| `visible` | `false` while hidden |
| `walk` | `{ phase, amount, run, gait }`: `phase` grows by π with every step, `amount` is 0 standing and 1 at full stride |
| `headYaw`, `headPitch`, `headTilt` | the head, relative to the body |
| `armL`, `armR`, `swingL`, `swingR` | arms: out to the side, and forward or back |
| `squash`, `lean`, `tilt`, `sit` | whole body: stretch, lean forward, lean sideways, sitting |
| `face` | `{ mood, blink, mouth, lookX, lookY, brow: { raise, slant }, vis: { w, t, g } }`: `mouth` is how open it is (0…1); `vis` is how wide or round (`w`, −1…1), tongue and teeth |
| `act` | `{ type, u }` while an action plays; `u` runs 0…1 |
| `emote` | the bubble: `emoteBubble(root)` from the kit draws it |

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

Props join the cast with `kind: 'ball' | 'gift' | 'balloon' | 'umbrella' | 'sign' | 'book' | 'phone' | 'plate' | 'tray' | 'letter' | 'key' | 'flower' | 'bouquet' | 'bag' | 'lantern' | 'toy' | 'bowl'`, a food kind (below), or `'shape'`: [a prop you describe](#a-prop-from-a-few-lines-of-text). Each has a cartoon and a [realistic](#animals-beside-a-person) form and its own grip: a book is read open, a tray rests on both hands, a lantern hangs from the fist. a `lantern` burns and gives light (`"lit": false` puts it out), `"hot": true` makes a `cup` or a `bowl` steam, and `"fill"` says what is in a pet's `bowl`: `kibble` (the default), `water`, `milk` or `empty`. A sign carries words, three lines at most: `{ kind: 'sign', text: 'SALE\n50%', color: '#ff5d73', ink: '#ffffff' }`. An umbrella or sign is held up in one hand, and stands planted where it is dropped. They can `walk` (a ball rolls), `jump`, `spin`, `show` and `hide` like anyone else, and actors can handle them:

| Action | Argument | |
| --- | --- | --- |
| `hold` | prop name | the prop glides into the actor's hands and follows them, held out in front (a balloon floats at their side). The holding arms stay on the prop while the actor walks or runs; a balloon, umbrella or sign keeps one arm up and the other swings |
| `pick` | prop name | walk up to the prop where it lies, on the ground or a table, reach, close the hand and lift it; the actor stays where they picked it up. Somebody sitting only reaches as far as their arm |
| `take` | prop name, or `{ prop, from }` | take it out of somebody's hands, or pick it up when nobody holds it |
| `put` | prop name, or `{ prop, at: [x, z] }` | set it down at that place: on the table if one stands there, else on the ground. Without `at`, in front of the actor. A place out of reach is walked to first, and the actor stays there |
| `carry` | prop name | the prop is hugged to the body in both arms and the arms stop swinging: the way to walk somewhere with a gift or a cake. `give`, `drop` and `throw` work from it; for animals it is the same as `hold` |
| `give` | `{ prop, to }` | both turn, step close and reach out; the prop passes where the hands meet |
| `drop` | prop name | put it on the ground beside them |
| `throw` | `{ prop, to, arc? }` | wind up, the prop flies in an arc, the other actor catches it |

`heldBy: 'pip'` in the prop's cast entry starts it in someone's hands.

- Nobody keeps their back to the audience by accident. Whoever took a prop from a table behind them turns three-quarter towards the camera of the shot once it is in the hand, and eats, drinks, reads or laughs there; to `put` it back they turn to the table again. This is for the `wide`, `two`, `full`, `high` and `low` shots; in a `medium` or `close` the camera goes round to the face. Not while somebody is being spoken to. A `look`, a `face` or a `then` you wrote wins.
- One prop at a time: `pick` and `take` with full hands are an error that names the prop, and `hold` or `give` print a warning. `put` the first one down before.
- Give a hand-over its own step. If the two are far apart they walk towards each other first; when one is sitting, the other covers the whole way.
- `then` on a `walk` says where to look on arrival: a name, or a place as `[x, z]`.
- Whoever sits rests a held prop in the lap (on the table, at a table). That is below the edge of a `medium` shot: use `full`, or let them `eat` or `give` to bring it up.

```json
{ "mia": ["carry", "gift"] },
{ "mia": ["walk", { "to": [1.5, 0], "then": "pip" }] },
{ "mia": ["give", { "prop": "gift", "to": "pip" }] }
```

### A prop from a few lines of text

When the story needs an object no kind covers (a trophy, a telescope, a machine part), describe it. `"kind": "shape"` builds the
prop from a [Sculta](https://github.com/wrong-nebula/sculta) script: solids (`box`, `cyl`, `revolve`, `text3d`), operations
(`cut`, `add`, `bevel`) and a material per part. Sizes are metres and `z` is up.

```json
"cup": { "kind": "shape", "at": [0, 0.6],
  "shape": "base = cyl(0.09, 0.03, z0=0) | mat(\"wood\", color=(0.35,0.2,0.1))\nstem = cyl(0.02, 0.12, z0=0.03) | mat(\"gold\", color=(0.95,0.75,0.2), metallic=1)\nbowl = revolve([(0.02,0.15),(0.10,0.30),(0.11,0.30),(0.03,0.15),(0.02,0.15)], segs=48) | mat(\"gold\", color=(0.95,0.75,0.2), metallic=1)" }
```

- It is a prop like the others: `pick`, `hold`, `carry`, `give`, `put`, `drop` and `throw` work, and it rests on tables.
- One metre is 1.3 scene units (an adult of 1.7 m is 2.2 units), so the 30 cm cup above is 0.39 units tall. `"height": 0.9`
  sets the height in scene units instead; `scale` multiplies.
- In a cartoon set the materials become flat paint in the script's colours, with the outline; beside a `person` in a realistic
  set they stay as written (metal, roughness, glass).
- A longer script goes in `films/assets/cup.sculta`, used as `"shape": "cup.sculta"`.
- It needs Sculta once: `npm install sculta-3d`. A script that does not build stops the command with the line and its fix:
  `✖ films/my-film.json: Screenplay: cup: the shape did not build: line 1: … (did you mean 'bevel'?); fix: …`. `info` does not build
  the shape; `still` and `render` do.
- It cannot be eaten, opened or worn, and nothing is printed on it. `npx sculta-3d spec` prints the whole language.

### Food

`apple`, `carrot`, `bone`, `fish`, `cake` and `cup` are props that `eat` takes bites of. With every munch a piece goes:
the apple loses a wedge and ends as a core, the carrot and the fish get shorter from the front, the cake loses a slice,
the bone is gnawed smaller and the cup's drink goes down. One `eat` takes about a third; `finish: true` eats it up and
the prop disappears. What is left stays left for the next `eat`. A person lifts a `cup` to the lips, sips, and lowers it again; bites are chewed.

An animal eats food that lies in front of it: it bends down, bites pieces off and licks its nose. It takes a step for food within about
a body length; farther away nothing is eaten and `lint` says `uneaten`, so let it `walk` up to it first. A `bowl` on the ground is drunk from. They take `color`, `accent` and `scale` like any prop.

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

A scene's `cast` entry changes any field for that scene only, so it is also the way to change clothes: `"cast": { "ada": { "at": [0, 0], "coat": "raincoat", "hat": "beanie" } }`.

A scene takes `set`, `script`, `cast`, `via` (`'fade'`, `'zoom'`, `'glitch'`, `'whip'`), `design`, `music`, and `lead` and `tail`:
the seconds of stillness before its first step (default 0.25 after the first scene) and after its last (default 0.3). On the last scene write `tail` at the top level of the film: a `tail` in that scene is ignored.

**Music per scene.** A scene can change the mood of the built-in score: `"music": "tense"` (any style name, or `false`
for silence). Scenes without it play the film's style. The tempo stays the same and the chords keep going; the style
switches on the bar line nearest to the scene change. It does not combine with a music file.

`films/storybook.json` is a three-scene story with a narrator, chapter cards, a score that changes with the scene and
animals that bark, meow, purr, moo, growl and eat.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/storybook.jpg" width="100%" alt="Three frames of a storybook film: a narrated meadow scene, a chapter card and a growling dog at night" /></p>

## Real voices and music

**The built-in score.** `music` is a style: `playful`, `gentle`, `upbeat`, `sad`, `tense`, `cinematic`, `lofi`, `corporate` or `electronic`.
It is composed for the length of the film, rests its melody while somebody speaks, and is turned down to `duck` (default 0.4) under dialogue.

**Music from a file.** Put a track in `films/music/` and name it:

```js
music: { file: 'meadow-hello.mp3', level: 0.5, offset: 0, duck: 0.4 }
```

It plays for the length of the film (looping if it is shorter) and fades out at the end.

### Music and effects by moment

Name a step with `mark`, then place music and effects at the names. No times to keep in step when the script changes:

```json
{
  "music": [
    "gentle",
    { "file": "storm.mp3", "from": "storm", "to": "calm", "fadeIn": 1, "fadeOut": 2 },
    { "style": "sad", "from": "goodbye" }
  ],
  "sfx": [{ "file": "bell.wav", "at": "storm", "gain": 0.8 }, { "type": "whoosh", "at": "calm", "delay": -0.3 }],
  "script": [
    { "pip": ["say", "What a day!"] },
    { "mark": "storm", "shot": "wide", "sfx": { "type": "impact", "gain": 1.2 }, "shake": true },
    { "mark": "calm", "pip": ["say", "Is it over?"] },
    { "mark": "goodbye", "pip": "wave" }
  ]
}
```

- `music` as a list works like layers of paint: a later entry covers the earlier ones from `from` to `to`, then they come
  back. Each entry has a `style` (or `false` for silence) or a `file`, and may set `fadeIn`, `fadeOut` (0.8 s unless
  given), `level` and `offset`. Without `from` it starts with the film; without `to` it lasts to the end.
- A `file` changes over exactly at the mark. A change between two styles of the built-in score lands on the nearest bar line.
- One film has one tempo: put `bpm` on any entry. A list replaces the per-scene `music`; use one or the other.
- `sfx` at the top level takes `type` (the names listed under step `sfx`) or `file` (a file in `films/sfx/`), `at`, `gain` and `delay`.
  A step's own `sfx` takes the same objects, or a list of them.
- `from`, `to` and `at` also take seconds. A name no step has is an error that lists the marks.

### Recorded dialogue

By default characters speak in a synthesized "animalese". To give them real voices:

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

**Your own recordings.** `voice import` takes files made anywhere (wav, mp3, m4a, ogg, flac, aiff). No API key is needed:

```bash
npm run voice my-film -- --list                          # every line with its id: pip-1, pip-2, bolt-1 …
npm run voice import ~/takes -- --film my-film           # ~/takes/pip-1.wav, pip-2.m4a …
```

Name the files after the line ids, or leave the names alone and put an `index.json` in the folder:
`{ "pip-1": "take-07.wav" }` or `[{ "file": "take-07.wav", "speaker": "pip", "text": "Hello!" }]`.
Silence at both ends is cut, levels are evened out, and files or lines without a partner are listed. Later runs of
`voice` leave imported lines alone unless you name them with `--only`.

**Line ids.** Every line has one. Give your own with `["say", { "text": "Hello!", "id": "e1" }]`; otherwise it is the
speaker and a number (`pip-3`). A recording keeps its id, so inserting lines does not renumber the recorded ones. With your own
id a recording follows the line however much the text changes; without one it survives small corrections (a typo, punctuation).
`vithree info`, `render` and `audio` name the lines that have no recording, the lines edited since, and the
recordings no line uses:

```
⚠ 2 lines have no recording and use the synthesized voice: pip-4 "Wait for me!", e5 "Look up."
```

**Redo or adjust a line.** `npm run voice my-film -- --only e1,pip-3` records just those lines again. Pitch, speed and
volume are changed in the film, not in the files, so nothing has to be recorded twice:

```json
{
  "cast": { "mia": { "kind": "kid", "voice": { "recording": { "pitch": 4, "tempo": 1.05 } } } },
  "script": [{ "mia": ["say", { "text": "Again!", "id": "e5", "pitch": 1, "gain": 1.3 }] }]
}
```

`pitch` is in semitones (−12…12; +4 turns an adult's recording into a child's), `tempo` a speed factor (0.5…2), `gain` a volume factor.
`voice.recording` applies to all recordings of a character (`narrator.recording` for the narrator), and a line adds its own on top.
On a line they also work with the synthesized voice.

**One recording per character.** For a voice tool with a website:

```bash
npm run voice my-film -- --script            # prints, per character, the text to read: lines joined by 1.5 s pauses
# generate each block, save it as <character>.mp3 in one folder, then:
npm run voice my-film -- --provider import --from ~/Downloads/my-film-voices
```

The recording is cut into lines at its longest pauses. The example films were voiced this way with ElevenLabs.

`--provider say` uses the macOS system voice instead — offline, useful for testing the pipeline.
`voices: false` on the film goes back to the synthesized voice; `voices: 'other-film'` shares another film's recordings.

### Levels, and checking the sound without listening

Mix levels: `sfxLevel` (default 0.5), `music.level`, `voice.level` per actor, and `peak` (default 0.7, about −3 dB) for the whole film.

```bash
npm run audio my-film                        # out/my-film.wav, the sound that goes into the mp4
npm run audio my-film -- --report            # measurements, spectrograms, and one row per spoken line
```

The report gives loudness, true peak, balance, stereo and mono compatibility, silent gaps and a cut-off ending. For each line
it gives its level, whether another line overlaps it, and how far it sits above the music and effects in the speech band;
a line less than 6 dB above them is marked `MASKED`. Two things you may do on purpose are marked `✖` as well:
a silent stretch from `false` in the `music` list (reported as a hole), and two characters who say one line together (reported as an overlap). The numbers find faults. They do not say whether the music suits the scene.

## Screenplays as JSON

A screenplay is plain data, so it does not have to live in a JavaScript file. Every `films/*.json` is picked up as a film; the file name is its id.

```bash
npm run new my-film               # creates films/my-film.json
npm run render my-film
```

`docs/screenplay.schema.json` describes the format. Point your editor at it for completion and for a red line under
an unknown action, shot, kind or key: `"$schema": "../docs/screenplay.schema.json"` in this repository (the bundled
films all have it), `"../node_modules/vithree/docs/screenplay.schema.json"` in a folder of your own (`vithree new` writes the
right one). Or hand the schema to a language model together with this page and ask for a film. `films/catch.json` is a
complete example. The loader ignores `$schema`.
Mistakes are reported with the step they are in, all at once:

```
Screenplay, step 4: unknown action "fly" for pip (known: say, walk, run, …)
```

### Short forms

What people write out of habit is understood when it can only mean one thing. `vithree info <film>` lists how each was read, and
`vithree info <film> --fix` writes the full forms into the file (and lays the whole file out again, one step per line). The schema knows
only the full forms, so an editor underlines the short ones. A film without short forms is never touched.

| You write | It is read as |
| --- | --- |
| `"mia": "Hello there!"` (a sentence) | `"mia": ["say", "Hello there!"]` |
| `"mia": { "say": "Hi" }`, `{ "speaker": "mia", "line": "Hi" }` | `"mia": ["say", "Hi"]` |
| `["walk", [1, 0]]`, `["walk", "rex"]` | `["walk", { "to": [1, 0] }]`; up to rex, facing him |
| `["throw", "ball"]` with one other character | `["throw", { "prop": "ball", "to": "rex" }]` |
| `"smile"`, `["pet", "rex"]`, `["wave", 2]` | `["mood", "happy"]`, `["pat", "rex"]`, `["wave", { "for": 2 }]` |
| `"kind"`: `"bear"`, `"woman"`, `"golden retriever"` | `animal` and `species`; `person` and `sex`; `dog` and `breed` |
| a cast as a list with `"name"`, props in `"props"` | members of `"cast"` |
| `"set": "cafe"`, `"weather": "rain"` at the top | `{ "preset": "home", "room": "cafe", "weather": "rain" }` |
| `"duration"`, `"position"`, `"gender"`, `"narrator"` on a step, `"for": "3s"` | `for`, `at`, `sex`, `narrate`, `3` |
| `"music": "happy"`, `"shot": "closeup:mia"`, `"format": "vertical"` | `playful`, `close:mia`, `"formats": ["reel"]` |

Ads have them too: `"features": ["Fresh beans"]` and `"cta": "Visit us"` fill the `title`, `"brand": "Luna Coffee"` the `name`.
Anything that could mean two things stays an error that names the choices.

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
