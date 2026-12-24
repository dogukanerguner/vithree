# Ads and social videos

`promo(spec)` from `vithree/kit` builds product ads, reels, app promos and sale announcements:
a 3D product on a brand-coloured backdrop, kinetic type, cuts on the beat. Like films, a promo is plain data,
so it can live in a JSON file.

```bash
npm run new my-ad -- --template product-launch      # copies the template to films/my-ad.json
npm run dev                                         # edit the text and colours, watch it update
npm run render my-ad
```

`docs/promo.schema.json` describes the format: the templates point at it with `"$schema"`, so editors complete and check the fields,
and a language model can be handed the schema with this page. Mistakes name what is wrong:

```
Promo, scene 2: unknown type "hook" (known: hero, feature, text, stat, quote, cta, countdown, compare, logo, slide, step, unbox, versus, price)
```

A file in `films/` is read as an ad when it has a `template`, or `scenes` whose first entry has a `type`; otherwise it is
a [screenplay](screenplay.md).

## Templates

| Template | For | Content fields |
| --- | --- | --- |
| `product-launch` | a product ad: reveal → features → call to action | `headline`, `tagline`, `features: [{ title, body }]`, `cta` |
| `reel` | an Instagram/TikTok text reel: hook → points → follow | `kicker`, `hook` (a string or a list of lines; `headline` if absent), `points: [{ title, body }]`, `cta` |
| `app-promo` | an app: phone with screens → features → download | `headline`, `tagline`, `features: [{ kicker, title, body, screen }]`, `cta`, `product.screens` |
| `sale` | a discount announcement | `discount`, `headline`, `kicker`, `lines`, `cta` |
| `testimonial` | customer quotes → call to action | `kicker`, `headline: [lines]`, `quotes: [{ quote, author, role, stars }]`, `cta` |
| `event` | an event invite: poster → date and place → line-up → tickets | `headline`, `tagline`, `date`, `place`, `lineup: [names]`, `lineupTitle` (default `Line-up`), `cta` |
| `countdown` | a launch: 3 · 2 · 1 on the beat → product → call to action | `count`, `kicker`, `label`, `every`, `headline`, `tagline`, `cta` |
| `before-after` | two states compared: a wipe reveals the "after" → call to action | `kicker`, `headline: [lines]`, `before: { label, title, body, image, screen }`, `after: { … }`, `cta` |
| `logo-sting` | a 3–5 second brand ident: logo or name → tagline | `brand.logo`, `headline`, `tagline`, `for` |
| `carousel` | 2 to 8 pages that swipe past, with page dots → call to action | `kicker`, `headline: [lines]`, `items: [{ image \| video \| product, kicker, title, caption }]`, `every`, `pager`, `cta` |
| `feature-tour` | an app tour: the phone screen changes at each step and a label points at it → call to action | `headline`, `tagline`, `kicker`, `steps: [{ title, body, callout, at, side, screen \| video \| image }]`, `every`, `pager`, `cta` |
| `unboxing` | a box lands, the lid flies off, the product rises out in light and confetti → features with call-outs → call to action | `kicker`, `headline`, `tagline`, `box: { color, lid, label }`, `features: [{ title, body, callout, at, side }]`, `cta`, a `product` |
| `comparison` | "us vs them": rows tick or cross on the beat, the winning column lifts forward → claim → call to action | `kicker`, `headline`, `us`, `them`, `rows: [{ label, us, them }]`, `claim`, `every`, `cta` |
| `price-drop` | the old price is struck through, the digits roll down to the new one and land on a beat; a saving sticker and a deadline → call to action | `kicker`, `headline`, `was`, `now`, `badge`, `ends`, `timer`, `cta` |

`cta` is `{ title, button, handle }` (also `kicker`, `body`, `for`, and `screen` for a phone). The entries of `features`,
`points`, `quotes`, `items` and `steps` take `for` (seconds) to set the length of their scene. Each template is a
complete, renderable example in `templates/`: `npm run render product-launch`, `reel`, `app-promo`, `sale`,
`testimonial`, `event`, `countdown`, `before-after`, `logo-sting`, `carousel`, `feature-tour`, `unboxing`, `comparison`,
`price-drop`.

### Countdown

```json
{ "template": "countdown", "count": 3, "kicker": "Dropping in", "label": "Get ready",
  "product": { "kind": "can", "label": "VOLT" }, "headline": "VOLT", "tagline": "Citrus energy.",
  "cta": { "title": "Out now", "button": "Get yours" } }
```

`count: 3` shows 3, 2, 1 (any whole number up to 20). A list is shown as written: `["3", "2", "1", "GO"]`.
Each value lasts `every` seconds (default 1), rounded to whole beats, so the numbers change on the beat.
For a "3 days left" post, give one value and a label: `"count": ["3"], "label": "days left"`.
The product stays hidden during the count and arrives with the headline.

### Before / after

```json
{ "template": "before-after", "product": { "kind": "box", "label": "Sorta" },
  "before": { "title": "1,284 unread", "body": "Scrolling, flagging, forgetting." },
  "after": { "title": "Inbox zero", "body": "Sorted before your coffee is ready." },
  "cta": { "title": "Clear it today", "button": "Try it free" } }
```

The "before" state is shown dimmed; on a beat in the middle of the scene a line wipes across the frame and the
"after" state appears in full colour. `label` renames the small headings (default `Before` / `After`).
With a `phone` product, `before.screen` and `after.screen` switch the screen at the wipe.
For photos, give `image` (a file in `films/assets/`) on **both** sides: they are shown as one card, in the product's
place, and the "after" image wipes over the "before" one. Use two images of the same size.
`headline` adds an opening text scene; leave it out to start on the comparison.

### Logo sting

```json
{ "template": "logo-sting", "brand": { "name": "FIZZ", "logo": "fizz-logo.svg" }, "tagline": "Sparkling. Real fruit." }
```

About 3.5 seconds; `for` sets the length in seconds (3–5 works best). What is shown, top to bottom: `brand.logo` if
there is one, the name, a rule, the tagline. Without a logo the name is `brand.name`; with a logo the name is added
only when you write `headline`. With a `product` and no logo, the 3D product is the emblem above the name.
To open or close a longer ad with it, use the `logo` scene (below).

### Carousel

```json
{ "template": "carousel", "kicker": "New in", "headline": ["Meet your", "new roommates"],
  "items": [
    { "image": "plant-fig.png", "kicker": "Fiddle fig", "title": "The easy one", "caption": "Water it twice a month. Done." },
    { "image": "plant-cactus.png", "kicker": "Cactus", "title": "The low-key one", "caption": "Loves sun. Forgives everything." },
    { "product": { "kind": "box", "label": "LEAFY", "sub": "Starter kit" }, "title": "All three, one box" }
  ],
  "cta": { "title": "Pick your plant", "button": "Shop now" } }
```

Each of the 2 to 8 `items` is a page: an `image` or a `video` from `films/assets/`, a `product` (any
[product](#product), written in full), or only text. A page needs at least one of those or a `title` or `caption`.
Pages slide in from the right and out to the left; dots at the bottom show which page is up (`"pager": false` hides
them). A page lasts 2.8 seconds, or `every` for all pages, or its own `for`. `headline` adds an opening text scene.
An image with a transparent background is shown as a cut-out: see [Product](#product).

### Feature tour

```json
{ "template": "feature-tour", "headline": "SPROUT", "tagline": "Plant care on autopilot.",
  "steps": [
    { "title": "See who is thirsty", "body": "Every plant in one glance.", "callout": "Due today", "at": [0.7, 0.3], "video": "sprout-screen.mp4" },
    { "title": "Keep the streak", "callout": "21 days", "at": [0.8, 0.29], "side": "left",
      "screen": { "title": "Care streak", "value": "21 days", "items": [["Fig watered", "Mon"], ["Cactus fed", "Wed"]] } }
  ],
  "cta": { "title": "Grow something", "button": "Get the app" } }
```

A phone shows one screen per step; there are 2 to 6 `steps` and each needs a `title` or a `callout`. Without a `product`
the template brings a phone of its own. The screen of a step is, in this order: its own `video` or `image` (files in
`films/assets/`), its own `"screen": { … }` (the same fields as an entry of `product.screens`), `"screen": <index>`
into `product.screens`, or the screen with the step's own number. `callout` is a short label that appears after the phone
has settled and points at `at`: `[x, y]` on the phone screen, each from 0 to 1, `[0, 0]` being the top-left corner. `side`
(`left` or `right`, default right) says which side of the phone the label stands on. A bar at the bottom shows the progress
(`"pager": false` hides it). A step lasts 3.4 seconds, or `every`, or its own `for`. The small heading reads
`Step 01 / 03`; `kicker` replaces the word "Step". `headline` adds an opening scene.

### Unboxing

```json
{ "template": "unboxing", "brand": { "name": "ZENTO" },
  "product": { "kind": "watch", "label": "ZENTO", "color": "#ff7848" },
  "kicker": "It's here", "headline": "ZENTO ONE", "tagline": "The watch that keeps up with you.",
  "features": [
    { "title": "Seven-day battery", "body": "Charge it on Sunday. Forget it all week.", "callout": "Always-on display", "at": [0.5, 0.3] },
    { "title": "Swim-proof", "callout": "Sealed to 5 ATM", "at": [0.5, 0.62] }
  ],
  "cta": { "title": "Unbox yours", "button": "Order now" } }
```

A box drops in and lands, rattles, and on a beat (about 1.5 seconds in) the lid flies off: light and confetti come out
and the `product` rises from inside while the box sinks to the bottom of the frame. `kicker` (default `Just landed`)
is on screen until the lid opens; `headline` and `tagline` arrive with the product. The template needs a `product`.
`box` dresses the box: `color` (the base, default off-white), `lid` (default the accent colour), `label` (printed on
the lid and the front, default `brand.name`), `sub`, `ink` and `accent`. The box, the light and the confetti take
their colours from the brand or the `design`.

Each entry of `features` is a scene; with a `callout` a small label points at the product. `at` is `[x, y]` on the
product, each from 0 to 1 from its top-left corner (default `[0.5, 0.36]`), and `side` (`left` or `right`) is the
side the label stands on. Call-outs work in the `feature` scenes of any ad that has a product. Keep them short: about
18 characters fit beside the product in a reel.

### Comparison

```json
{ "template": "comparison", "brand": { "name": "Kivo" },
  "kicker": "Time to switch", "headline": "Kivo vs. the big banks", "them": "Big banks",
  "rows": [
    { "label": "No monthly fees" },
    { "label": "Instant transfers" },
    { "label": "Opening an account", "us": "5 min", "them": "5 days" }
  ],
  "claim": "Three out of three. No contest.",
  "cta": { "title": "Switch in five minutes", "button": "Open an account" } }
```

A table with 2 to 6 `rows`: the name of each row on the left, then your column and theirs. A row takes `us` and
`them`: `true` is a tick, `false` a cross, and a short text (`"5 min"`, `"$0"`) is shown as written. The defaults are
`us: true` and `them: false`, so a row that you win needs only its `label`. Rows arrive one by one, your mark on one
beat and theirs on the next (`every` sets the seconds per row, default two beats). After the last row your column
lifts forward and theirs falls back and dims; at that moment `claim`, if there is one, replaces the headline. `us`
(default `brand.name`) and `them` (default `Others`) name the columns: a string, or `{ "name": "…" }`. Write a
category for `them` ("Big banks", "Other meal kits"), not a real company: naming a competitor in an ad is regulated
in most places and is your responsibility. A `product`, if the ad has one, waits for the call to action.

### Price drop

```json
{ "template": "price-drop", "brand": { "name": "HUMM" }, "product": { "kind": "speaker", "label": "HUMM" },
  "kicker": "Price drop", "headline": "HUMM Mini", "was": "$129", "now": "$79", "ends": "Ends Sunday",
  "cta": { "title": "Big sound. Smaller price.", "button": "Grab the deal" } }
```

`was` appears first and is struck through on a beat; then the digits of `now` roll down and stop one after the
other, the last one landing on a beat with a flash. Both are written as they should read (`"$1,299"`, `"79,90 €"`):
every digit of `now` rolls, everything else stands still. `badge` is the sticker on the product: left out, it is the
saving worked out from the two prices (`-39%`); write your own (`"SAVE $50"`) or `false` for none. For the deadline
give `ends` (a pill: `"Ends Sunday"`) or `timer` (`"11:59:59"` or `"09:59"`), a clock that counts down in real time
while the video plays; with a timer, `ends` is the words before the clock (default `Ends in`). `headline` is the
product's name above the prices. Without a `product` the prices stand alone in the middle.

## Formats

| `format` | Size | Use |
| --- | --- | --- |
| `wide` | 1920×1080 | YouTube, web |
| `square` | 1080×1080 | feed posts |
| `portrait` | 1080×1350 | feed posts (4:5) |
| `reel`, `story` | 1080×1920 | Reels, Stories, TikTok, Shorts |

The layout re-flows for every format: side by side when wide, stacked when tall. To get several at once:

```json
{ "template": "product-launch", "formats": ["wide", "reel", "square"] }
```

This registers `my-ad`, `my-ad-reel` and `my-ad-square`, all with identical timing.

## Brand

```json
"brand": {
  "name": "FIZZ",
  "colors": {
    "bg": ["#ff6a13", "#ff9d0a"],
    "accent": "#fff1c9",
    "text": "#ffffff",
    "glow": "#ffe08a",
    "shapes": ["#ffd23f", "#ff4d2e", "#ffe9b8"],
    "buttonText": "#d9480f"
  }
}
```

`"logo": "my-logo.svg"` (a file in `films/assets/`) sits in the top-left corner after the opening scene.
`bg` is one colour or a top-to-bottom gradient, `accent` colours kickers and the button, `shapes` the floating decorations
(`"shapes": false` on the promo removes them, a number sets how many, and `seed` places them differently).
`handle` (or `url`) is written under the button of every `cta` that has no `handle` of its own.

### Brand kits

Several ads can share one brand. Put it in `films/brands/<name>.json` and name it:

```json
{ "template": "reel", "brand": "sprout", "hook": ["Your plants", "called."], "cta": { "title": "Grow something", "button": "Get the app" } }
```

`films/brands/sprout.json` is the bundled example. A kit holds the fields of `brand` (`name`, `logo`, `handle`, `colors`,
`pattern`, `typeface`) and may add `music`, `design` and `shapeStyle`, which apply when the ad does not set its own.
To change something for one ad, write `"brand": { "kit": "sprout", "colors": { "accent": "#ffd23f" } }`: the fields written
in the ad win, colour by colour. A kit that does not exist is an error that lists the ones that do.

## Product

| `kind` | Options |
| --- | --- |
| `can` | `label`, `sub`, `color`, `accent` |
| `bottle` | `label`, `sub`, `color` (body), `accent` (cap) |
| `box` | `label`, `sub`, `color`, `accent` |
| `watch` | a smartwatch on its closed strap: `label`, `color` (strap), `accent` (rings on the face), `sub` (the time, e.g. `"9:41"`) |
| `speaker` | a smart speaker: knitted fabric grille, a touch top with a light ring, a base with a light line and a small name plate. `label` (plate), `color` (fabric), `accent` (lights) |
| `phone` | `screens`: a list of drawn screens `{ title, value, note, heading, chart: [0..1], items: [[name, amount]], bg, accent, accent2 }`, screenshots `{ image }` and screen recordings `{ video, loop, start }` |
| `image` | `image`: a file in `films/assets/` (PNG, JPG, SVG, WebP): a poster, a product photo, a cover |
| `video` | `video`: a video file in `films/assets/`, shown as a framed card; `loop: false` holds the last frame |
| `model` | `url` of your own glTF/GLB (put it in `public/`); it is scaled to fit |

Leave `product` out for a text-only video. Without `kind`, a product with `video` is a `video`, one with `image` is an
`image`, and anything else is a `can`. `label` defaults to `brand.name`. `ink` sets the colour of the label text.

Colours are checked when the file is read. `brand.colors` and the `box` of an unboxing take `"#rgb"` or `"#rrggbb"`
(they are mixed and measured, so a name will not do); a product's `color`, `accent`, `ink`, `glow` and a screen's
`bg`, `accent`, `accent2` also take `rgb(…)`, `hsl(…)` and CSS colour names. A `model` without a `url`, and a
`"screen"` number that the phone does not have, are errors too:

```
Promo, brand: "colors.accent" must be a colour like "#ffd23f", got "yelow"
Promo, scene 3: "screen" is 4, but the phone has 3 screens (0 to 2; the first is 0)
```

**Images.** A picture with a transparent background (more than 6% of it) stands on its own as a cut-out, floating a
little above a soft ground shadow shaped like the object; any other picture is a rounded card. `cutout: true | false`
forces one or the other, `shadow: false` removes the shadow (a number sets its strength, default 0.7) and
`glow: true` adds a rim of light in the accent colour (`glow: "#7dffb8"` in another).

**Video.** A clip is sought to the frame being drawn, not played, so it renders exactly and scrubs in the studio.
mp4 with H.264 is the safe choice. On a phone, `start` is the second of the clip at which the screen begins each time
it is shown, and `chrome: false` (also for images) leaves out the drawn notch and home bar. A `phone` with `video` or
`image` and no `screens` uses that as its only screen.

An unknown `kind`, and an `image` or `video` that is not in `films/assets/`, are reported when the film is compiled, with
the scene they are in.

## Music

Use a real track and cut on its beat:

```bash
npm run tempo films/music/fizz-pop.mp3
# 119.66 BPM · first beat at 0.299 s
#   "music": { "file": "fizz-pop.mp3", "bpm": 119.66, "offset": 0.299 }
```

Paste the printed line into the promo. Every scene lasts a whole number of beats of that tempo, and `offset` is where
in the track the video starts — add whole bars to it (4 × 60 / bpm seconds each) to skip an intro.
`"music": "upbeat"` uses the built-in score instead (also `playful`, `gentle`, `sad`, `tense`; `{ style, bpm, level }` for
more control; default `upbeat` at 118 BPM), and `false` is silence. A style that does not exist, or a `file` that is
not in `films/music/`, is an error when the film is compiled. `sfxLevel` (default 0.4) sets the volume of the
whooshes and pops between scenes, and `peak` (default 0.75) the level of the finished mix.

## Your own structure

Skip the template and write the scenes yourself:

```json
"scenes": [
  { "type": "hero", "title": "HELLO", "tagline": "…", "for": 3 },
  { "type": "stat", "value": "2×", "label": "faster" },
  { "type": "text", "kicker": "New", "lines": ["Line one", "Line two"] },
  { "type": "feature", "kicker": "01", "title": "…", "body": "…" },
  { "type": "quote", "quote": "…", "author": "…", "role": "…", "stars": 5 },
  { "type": "countdown", "count": 3, "kicker": "…", "label": "…", "every": 1 },
  { "type": "compare", "before": { "title": "…", "body": "…" }, "after": { "title": "…", "body": "…" }, "for": 5 },
  { "type": "logo", "title": "…", "tagline": "…", "logo": "fizz-logo.svg" },
  { "type": "slide", "image": "plant-fig.png", "title": "…", "caption": "…" },
  { "type": "step", "title": "…", "callout": "…", "at": [0.5, 0.3], "screen": 1 },
  { "type": "unbox", "kicker": "…", "title": "…", "tagline": "…", "box": { "lid": "#ffb561" } },
  { "type": "versus", "title": "…", "us": "…", "them": "…", "rows": [{ "label": "…" }, { "label": "…", "us": "5 min", "them": "5 days" }], "claim": "…" },
  { "type": "price", "kicker": "…", "title": "…", "was": "$129", "now": "$79", "ends": "Ends Sunday" },
  { "type": "cta", "title": "…", "button": "…", "handle": "…" }
]
```

Every scene takes `for` (seconds, rounded to whole beats; at least two beats). On a phone, `screen` picks the screen
by index, or is a screen written in place. In a `compare` scene `at` (0 to 1, default 0.5) is where the wipe starts.
A `feature` scene takes `callout`, `at` and `side` (see [Unboxing](#unboxing)). `unbox` runs at least 2.4 seconds past the
moment the lid opens, `versus` until its last row has landed, and `price` 2 seconds past the landing: a shorter `for`
is lengthened.

In JavaScript, `promo()` returns a composition like any other, and `TEMPLATES` is an object you can add to:

```js
import { promo, TEMPLATES } from 'vithree/kit';
TEMPLATES['my-format'] = (spec) => [{ type: 'hero', title: spec.headline }, { type: 'cta', ...spec.cta }];
```

That is why the schema accepts any well-formed `template` name: a misspelt one is not underlined in the editor, but
compiling the film reports it with the list of known templates.

## Background patterns

`brand.pattern` prints a seamless pattern over the background gradient: `"pattern": "hero:topography"`,
`"pattern": { "use": "memphis", "amount": 0.3, "color": "#ffffff", "tiles": 4 }`. Families and names: [Patterns, palettes and designs](patterns.md).

## Designs and typefaces

`"design": "<any word or number>"` gives an ad its own palette, background pattern, typeface and floating-shape
style, so two ads from the same template do not look alike. `brand.typeface` and `shapeStyle: { family, finish }`
set those parts by hand. → [Designs](patterns.md#in-ads)

An unknown `format`, `music` style, shape `family` or `finish`, or `brand.pattern` name is an error that lists the
known ones, reported when the film is compiled (`Promo: unknown brand.pattern "memfis" (known: dots, rings, …)`). So
is a `brand.logo`, a `logo` or a before/after `image` that is not in `films/assets/`. `brand.typeface` is the exception: a word that is not a typeface name is a seed that picks one.

## Checking an ad

```bash
npm run info my-ad
```

```
my-ad: 1920×1080 @ 30 fps · 298 frames · 9.93 s · 119.66 BPM

  scene  time      frames       type        what
  1        0.00 s  0–90         countdown   3 · 2 · 1  Get ready
  2        3.01 s  91–180       hero        VOLT
  3        6.02 s  181–297      cta         Out now
```

Take a still from the middle of each scene's frame range (`npm run still my-ad -- --frame 45,135,240 --out "out/my-ad-%d.png"`).
`--json` prints the same as data (`promo.scenes`). All text in an ad is drawn with the software rasteriser, so a
frame has the same pixels every time it is rendered on the same machine.
