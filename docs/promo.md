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
Promo, scene 2: unknown type "hook" (known: hero, feature, text, stat, quote, cta, countdown, compare, logo, slide, step, unbox, versus, price, detail, splash, spray, pour, reveal, demo, release)
```

A file in `films/` is read as an ad when it has a `template`, or `scenes` whose first entry has a `type`; otherwise it is
a [screenplay](screenplay.md).

`vithree info <ad>` says when a field is written that the template never shows (a `price` in `product-launch`), and how
[short forms](screenplay.md#short-forms) were read.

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
| `logo-sting` | a 3–5 second brand ident: the logo moves in, then name → tagline | `brand.logo`, `headline`, `tagline`, `for` |
| `carousel` | 2 to 8 pages that swipe past, with page dots → call to action | `kicker`, `headline: [lines]`, `items: [{ image \| video \| product, kicker, title, caption }]`, `every`, `pager`, `cta` |
| `feature-tour` | an app tour: the phone screen changes at each step and a label points at it → call to action | `headline`, `tagline`, `kicker`, `steps: [{ title, body, callout, at, side, screen \| video \| image }]`, `every`, `pager`, `cta` |
| `unboxing` | a box lands, the lid flies off, the product rises out in light and confetti → features with call-outs → call to action | `kicker`, `headline`, `tagline`, `box: { color, lid, label }`, `features: [{ title, body, callout, at, side }]`, `cta`, a `product` |
| `comparison` | "us vs them": rows tick or cross on the beat, the winning column lifts forward → claim → call to action | `kicker`, `headline`, `us`, `them`, `rows: [{ label, us, them }]`, `claim`, `every`, `cta` |
| `price-drop` | the old price is struck through, the digits roll down to the new one and land on a beat; a saving sticker and a deadline → call to action | `kicker`, `headline`, `was`, `now`, `badge`, `ends`, `timer`, `cta` |
| `premium` | a photographic light stage: a light sweeps over the product → its name → macro details with a focus pull → features → a splash or a spray → call to action | `kicker`, `headline`, `tagline`, `details: [{ part, from, kicker, title, body }]`, `features`, `splash: { kicker, title }`, `spray: { kicker, title }`, `cta`, `stage`, a `product` |
| `website-launch` | a site: headline over the page → a scroll through all of it → sections close up → call to action | `kicker`, `headline`, `tagline`, `tour: { kicker, title }` (`false` leaves it out), `features: [{ title, body, zoom }]`, `cta`, a `product` that is a device |
| `saas-demo` | a web app in use: a cursor clicks through real screens → a number → call to action | `kicker`, `headline`, `tagline`, `steps: [{ title, body, screens, cursor, zoom }]` (1 to 6), `stepLabel`, `every`, `stat: { value, label }`, `cta` |
| `app-launch` | a phone app, with a tablet beside it if you like → features → badges | `kicker`, `headline`, `tagline`, `features`, `cta` with `badges` |
| `changelog` | a release: the version number → what is new, one thing at a time → call to action | `version`, `headline`, `date`, `items: [{ tag, title, zoom }]` (1 to 6), `every`, `cta` |

`cta` is `{ title, button, handle }` (also `kicker`, `body`, `for`, and `screen` for a phone). The entries of `features`,
`points`, `quotes`, `items` and `steps` take `for` (seconds) to set the length of their scene. Each template is a
complete, renderable example in `templates/`: `npm run render product-launch`, `reel`, `app-promo`, `sale`,
`testimonial`, `event`, `countdown`, `before-after`, `logo-sting`, `carousel`, `feature-tour`, `unboxing`, `comparison`,
`price-drop`, `premium`, `website-launch`, `saas-demo`, `app-launch`, `changelog`.
The last four show your own site or app on a device: [A video for your own site or app](#a-video-for-your-own-site-or-app).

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
To open or close a longer ad with it, use the `logo` scene (below). The logo moves in: `"logo": { "file": "fizz-logo.svg", "animate": "draw" }`.

| `animate` | What happens |
| --- | --- |
| `pop` (default) | springs up to size |
| `draw` | its outlines are drawn, then the colours fill in |
| `spin` | turns like a coin and settles |
| `assemble` | its coloured parts fly in and lock together (a logo of one colour comes in tiles) |
| `shine` | fades up and a band of light runs across it |

It works with an SVG or a PNG with a transparent background, in `brand.logo` or on one `logo` scene, on the light stage too.
Example: `films/tiny-engines.json`.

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

**A plain price.** Leave `was` out and write `price`: `{ "type": "price", "kicker": "By the glass", "price": "$4.50", "label": "All summer long" }`.
Nothing is struck through; `label` is the line under it. The scene also works on the [light stage](#light-stage), with or without `was`.

### Premium

```json
{ "template": "premium", "formats": ["wide", "square", "portrait", "reel"],
  "stage": { "rig": "softbox", "floor": "wet", "grade": "warm" },
  "brand": { "name": "ASYA", "typeface": "cinzel",
    "colors": { "bg": ["#1a120c", "#2a1a10"], "accent": "#e9c58f", "text": "#f6ead6", "glow": "#ffb27a", "buttonText": "#1a120c" } },
  "product": { "kind": "perfume", "label": "ASYA", "sub": "Eau de parfum", "liquid": "#f4b352", "cap": "gold" },
  "kicker": "Introducing", "headline": "ASYA", "tagline": "The amber hour, bottled.",
  "details": [{ "part": "cap", "kicker": "Brushed gold", "title": "Turned by hand" },
              { "part": "label", "from": "glass", "kicker": "No. 07", "title": "Amber and cedar" }],
  "splash": { "kicker": "One drop", "title": "Lasts till dawn" },
  "cta": { "title": "Find your hour", "button": "Discover", "handle": "asya.example" },
  "music": { "style": "gentle", "bpm": 100 } }
```

The ad opens in the dark: a strip light sweeps over the product while `kicker` fades in, then the camera glides to
the product beside its `headline` and `tagline`. Each entry of `details` is a macro shot that fills the frame with one
`part` of the product; with `from`, the focus starts on that part and racks to `part`. `features` are the usual
feature scenes (a `callout` can point at a part: `"at": "cap"`), `splash: true` (or `{ kicker, title, body }`) drops
water beside the product and throws up a crown, `spray` (the same fields) presses the atomiser of a `flacon` and
opens a fine backlit mist, `pour` (the same fields) fills a `tumbler`, and `cta` closes. `films/asli.json` is a fragrance ad with a `spray`. The template always shoots on the
[light stage](#light-stage); `stage` only chooses its lights. It needs a `product`.

## Light stage

`"stage"` takes any ad that has a `product` off the flat pattern background and onto a photographic set: studio
lights reflected in real glass and metal, a mirror floor, a pool of light on the backdrop in the brand's colour,
depth of field and a film grade. The floating shapes and the background pattern are not drawn. Text stays a crisp
overlay and is laid out where the picture is dark: beside the product in `wide`, above it in the other formats (with
a soft veil behind it).

```json
"stage": true
"stage": "strips"
"stage": { "rig": "softbox", "floor": "wet", "backdrop": ["#020203", "#14101c"], "glow": "#ffb27a", "dof": 1, "grade": "warm" }
```

| Option | Values |
| --- | --- |
| `rig` | `softbox` (default: a dark field, one big soft key), `strips` (narrow strip lights that draw the edges), `bright` (a light, even high-key set) |
| `floor` | `gloss` (default: a polished mirror), `wet` (the mirror under a film of water), `seamless` (a matte sweep with a soft shadow; default with `bright`) |
| `backdrop` | one colour, or `[top, horizon]`. Default: a dark shade of `brand.colors.bg` (the colours themselves with `bright`) |
| `glow` | the pool of light behind the product: a colour (default `brand.colors.glow`), `false`, or `{ "color", "power" }` |
| `dof` | depth of field: `false`, or a strength from 0 to 3 (default 1) |
| `grade` | `neutral` (default), `warm`, `cool`, `rich`, `mono`, or `{ exposure, contrast, saturation, lift, shadows, highlights }` |
| `dust` | `true`: slow dust motes in the light |
| `quality` | `auto` (default: `high` on a GPU, `draft` on software GL such as CI), `draft`, `standard`, `high` |

On the stage the product stands still at its real size and the camera does the moving: it glides between shots of
the whole product and cuts (on the beat, through a short dip) to and from the macro shots. The scenes that work there
are `reveal`, `hero`, `detail`, `splash`, `spray`, `pour`, `price`, `logo`, `feature`, `stat`, `text`, `quote` and `cta`; `detail`, `splash`, `spray`, `pour` and
`reveal` exist only there and turn the stage on by themselves:

```json
"scenes": [
  { "type": "reveal", "kicker": "Introducing" },
  { "type": "hero", "title": "NORD", "tagline": "Made for the cold." },
  { "type": "detail", "part": "ice", "kicker": "Slow ice", "title": "Clear for an hour" },
  { "type": "detail", "part": "liquid", "from": "rim", "title": "Twelve years in oak", "body": "And not a day less." },
  { "type": "feature", "title": "Cut by hand", "callout": "Thick base", "at": "base" },
  { "type": "splash", "title": "Pour one" },
  { "type": "cta", "title": "Find a bar", "button": "Open the map" }
]
```

Every product has the parts `top`, `middle` and `base`. Its own are: `perfume` `cap`, `label`, `liquid`, `glass`;
`tumbler` `rim`, `ice`, `liquid`, `garnish`, `label`; `jar` `lid`, `label`; `bottle` `cap`, `neck`, `label`, `liquid`; `can` `tab`,
`label`; `watch` `face`, `crown`, `strap`; `speaker` `ring`, `grille`; `phone` `screen`; `box` `label`; `flacon` `atomiser`,
`collar`, `label`, `liquid`, `facets`; `lipstick` `bullet`, `sleeve`, `cap`, `label`; `serum` `dropper`, `pipette`,
`drop`, `label`, `liquid`; `wine` `capsule`, `neck`, `label`, `glass`, `liquid`, `stem`; `coffee` `steam`, `crema`,
`handle`, `label`, `saucer`; `earbuds` `lid`, `buds`, `led`, `hinge`. A `splash`
scene runs at least 1.7 seconds past the moment the drop lands (a shorter `for` is lengthened). A `spray` scene shows the
product from the side, presses its atomiser on the beat and lets the mist open and thin out; it needs a product with an
atomiser (`flacon`) and runs at least 1.6 seconds past the press.

![A cold drink on the light stage: the pour, the finished glass and the garnish](https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/cold-drink.jpg)

**A drink.** A `tumbler` takes `liquid` (a colour), `ice` (`true` or a number of cubes), `bubbles`, `condensation`, `fill` (0 to 1),
`garnish` and a printed name:

```json
"product": { "kind": "tumbler", "liquid": "#ff6a24", "ice": 4, "bubbles": true, "condensation": true,
             "garnish": ["orange", "mint"], "print": "white" }
```

`garnish` is one of `orange`, `lemon`, `lime`, `grapefruit`, `mint`, `straw`, `berries`, or a list of up to three of them (all options are in the [schema](promo.schema.json)).
`print` (`white`, `etched`, `gold`, or a colour) puts `product.label`, or the brand's name, on the glass. A `pour` scene fills the glass: a stream falls,
the level rises, the ice lifts with it and the foam settles. It needs a `tumbler`. The whole ad: `films/cold-pour.json`.

**Colours on the stage.** A `liquid`, a label and every text come out in the colour you write, as the camera sees them on a lit patch;
bright spots, shadows and a coloured `grade` still act on the product, never on the text. The two perfumes (`perfume`, `flacon`) are the exception: their liquid is
deep crystal, darker where the glass is thick. Without `liquid` a bottle holds clear water, and beer when its `color` is brown.

**A web app on the stage.** In `wide`, a `laptop` or a `desktop` on the stage goes close for a `zoom`: the screen runs under the text, which
sits on a dark veil. A dark app on a dark stage still shows little of its outline. For a dark web app in `wide` choose `"kind": "browser"` without a
`stage` (`"shapeStyle": "gradient"`): the page gets the largest part of the frame. Keep the laptop on the stage for a light app, for `reel`, or for one hero shot.

Mistakes are reported when the film is compiled:

```
Promo, stage: unknown rig "softbx" (known: softbox, strips, bright)
Promo, scene 3: unknown part "lid" on a perfume (known: cap, label, liquid, glass, top, middle, base)
Promo, scene 2: a "versus" scene cannot be shot on the stage (scenes for the stage: reveal, hero, detail, splash, spray, pour, price, logo, feature, stat, text, quote, cta); change the scene or remove "stage"
```

The stage costs more to draw than a flat ad: a 13.6-second `premium` renders in well under a minute at full size on a
GPU; on software GL it drops to `draft` quality by itself. A dark stage wants light text (`brand.colors.text`) and a
`glow` near the colour of the product; a liquid in front of a glow of the opposite colour (amber on blue) goes dark.

## A video for your own site or app

Start your site, then let one command take the pictures, read the colours and the words, and fill a template:

```bash
npx vithree new launch --template website-launch --from http://localhost:3000
npx vithree sheet launch          # look at it
npx vithree render launch
```

In this repository: `npm run new launch -- --template website-launch --from http://localhost:3000`. **The text it pulls
from your page is a starting point.** The brand name comes from
`og:site_name`, the text of the logo or the part of the title that your pages share; the colours from the page's own brand
colour and its main button. The headline comes from the `h1`, the tagline from the meta description, the features
from the `h2`/`h3` sections and the call to action from the closing heading and the main button (never a menu item or a cookie button); no sentence is used twice. Web copy is longer than video copy: open `films/launch.json`, shorten the titles,
check the pictures. `saas-demo`, `app-launch` and `changelog` work the same way and take the capture options below
(`--click` makes the steps of a `saas-demo`).

### Taking the pictures: `vithree capture`

```bash
npx vithree capture http://localhost:3000 --scroll --palette
npx vithree capture http://localhost:3000/app --device laptop --click "text=New" --click "text=Save"
npx vithree capture http://localhost:3000/app --device phone --dark
```

The pictures go to `films/assets/<name>/`, and the command prints the JSON to paste, with the place of every click and
section already filled in. It opens the address you give and follows no links (for a page below the root,
it also reads the title of your home page, to tell the brand from the page name).

**Cookie banners.** `capture` presses nothing by itself: accepting or declining is your choice. It warns when a banner or
another fixed panel covers the page. Then either press the button you want, or leave the banner out of the picture:

```bash
npx vithree capture http://localhost:3000 --scroll --click "text=Only necessary"
npx vithree capture http://localhost:3000 --scroll --hide "#cookies" --hide ".chat-bubble"
```

A click on a consent button is never turned into a scene, and pictures are taken after it. `new --from` takes the same options.
The tall picture shows the page as it is after your clicks; a sticky header appears once, at the top, and things pinned to
the bottom of the screen are left out of it.

| Option | |
| --- | --- |
| `--device desktop \| laptop \| tablet \| phone` | the size of the picture (table below) |
| `--scroll` | also the whole page as one tall picture (up to 8192 px; `--full` for longer), with its sections |
| `--click <css \| text=…>`, `--type "<css>=text"`, `--wait <ms \| css>` | steps, in the order written; each click gives a picture and the place that was clicked |
| `--selector <css>` | a picture of one element, and its place on the page to use as `zoom` or `highlight` |
| `--hide <css>` | leave something out of every picture, such as a cookie banner; may be repeated |
| `--dark` | the site's dark scheme |
| `--palette` | colours, name and logo of the page as a [brand kit](#brand-kits) in `films/brands/<name>.json` (`--force` overwrites one) |
| `--out films/assets/<name>` | another folder in `films/assets/` |

If you take screenshots yourself, use these sizes:

| Device | Picture | Keep clear |
| --- | --- | --- |
| `desktop`, `laptop`, `browser` | 2880×1800 (1440×900 at 2×); `browser` also takes a tall page 2880 wide | nothing: the window or frame is drawn around it |
| `tablet` | 1668×2224 (834×1112 at 2×) | nothing |
| `phone` | 1170×2325 with `"bar": true` on the screen: a status bar is drawn above your picture (this is what `capture` makes) | nothing |
| `phone`, your own full screenshot | 1170×2469 (or the same shape, such as 1080×2279) | the top 190 px: the camera cut-out sits there |

### Devices and screens

```json
"product": {
  "kind": "laptop",
  "screens": [{ "image": "quillmoor/app-view.webp" }, { "image": "quillmoor/app-step-1.webp" }],
  "beside": { "kind": "phone", "screens": [{ "image": "mosswick/phone-view.webp", "bar": true }] }
}
```

`kind` is `browser` (a window with `url`, `tab` and `icon`; `theme`: `light` or `dark`), `laptop`, `desktop`, `tablet` or
`phone`; `beside` puts a second one next to it. Screens are images, screen recordings (`video`) or, on a phone, drawn ones.
A `demo` scene shows them in use:

```json
{ "type": "demo", "kicker": "One line", "title": "Write it like a text", "body": "It fills in the rest.",
  "screens": [0, 1, 2], "cursor": [[0.916, 0.068], [0.342, 0.684]], "for": 6 }
```

| Field | |
| --- | --- |
| `screen` or `screens` | which pictures, by index. Each click of the cursor opens the next one; without a cursor they change on the beat |
| `cursor` | `[x, y]`, or a list of stops; `{ "at": [x, y], "click": false }` only points. On a phone or tablet it is a touch |
| `zoom` | `[x, y, width, height]`: the camera moves in on this part |
| `highlight` | the part that stays bright while the rest dims (`false` turns it off, `true` uses the `zoom`) |
| `scroll` | travel down a tall page over the length of the scene, from where it stands: `1` is the bottom, `0.5` halfway; `{ "from": 0, "to": 0.6, "ease": "inOutSine" }` sets both ends. Give a long page a longer `for` |
| `callout`, `at`, `side` | a label that points at a place |
| `transition` | between screens: `push`, `fade` or `swap` |
| `device` | with `beside`: which of the two to show |

All places are fractions of the **whole picture**, from its top left corner, also for a tall page.
`{ "type": "release", "version": "v2.4", "title": "…", "date": "…" }` opens a changelog, and `cta.badges`
(`["phone", "tablet"]`, also `desktop`, `web`, or `{ "icon": "phone", "small": "Get it on your", "label": "Phone" }`)
draws plain badges with generic words. App store badges are trademarks: add the official ones yourself if you may.

**Which screen is shown?** `hero` shows the first. On a device ad, `stat` and `cta` keep the last one shown; on an
`app-promo` or `feature-tour` phone, `cta` returns to the first. Write `"screen": 2` on any scene to choose.

`"stage": true` puts a device on the [light stage](#light-stage) (example `films/quillmoor.json`).

### An app video in five minutes

```json
{
  "formats": ["reel", "wide"],
  "brand": { "name": "Mosswick", "typeface": "grotesk",
    "colors": { "bg": ["#2f6b4a", "#12392c"], "accent": "#c8f56a", "text": "#f4fbef" } },
  "product": { "kind": "phone", "screens": [
    { "image": "mosswick/phone-view.webp", "bar": true }, { "image": "mosswick/phone-step-1.webp", "bar": true }] },
  "scenes": [
    { "type": "text", "lines": ["Twenty minutes free?", "Go outside."], "for": 2.5 },
    { "type": "hero", "title": "Quiet walks,\nfrom your door", "tagline": "Tell it how long you have.", "for": 3.5 },
    { "type": "demo", "title": "Pick a loop", "screens": [0, 1], "cursor": [0.5, 0.95], "for": 4 },
    { "type": "cta", "title": "Go the long way home", "badges": ["phone"], "handle": "mosswick.example", "for": 3.5 }
  ],
  "music": "lofi"
}
```

1. `capture` your app with `--device phone --palette` and one `--click` for each screen. 2. Paste what it prints. 3. One idea
per scene. 4. `sheet`, then `lint`, then `render`.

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

**How long a title can be.** Text wraps into lines of about equal length, and `\n` in a `title`, `body`, `tagline` or
`headline` breaks where you want. A title reads best in one or two lines:

| Format | Title, characters per line | Body, characters per line |
| --- | --- | --- |
| `wide` (beside the product) | 12 | 31 |
| `square` | 20 | 53 |
| `portrait` | 18 | 46 |
| `reel`, `story` | 14 | 33 |

These are for `feature`, `step` and `demo` scenes in the default typeface; a wide typeface fits fewer. A `hero` title is
larger: count on a third less.

**How text comes in.** `"enter"` on the ad or on one scene chooses the movement of its title:

| `enter` | |
| --- | --- |
| `wave` | letters rise one after the other |
| `rise`, `slide` | whole lines come from below, or from the two sides |
| `wipe`, `mask-reveal` | lines are uncovered from left to right, or climb out of a slot |
| `type` | typed, with a cursor |
| `scale-pop`, `kinetic` | word by word: springing up, or slamming in on the beat |
| `blur-in`, `split-letters` | out of focus to sharp; wide letter spacing that closes |
| `glitch` | broken pieces that snap into place |

Left out, each template has its own, `design` picks one, and an ad with its own `scenes` gets one from the brand, so two ads do not move alike.
Lines are spaced by the real height of their letters, so no typeface makes a kicker touch the title.

**Big type.** `{ "type": "text", "big": true, "lines": ["Small", "parts"] }` fills the frame edge to edge: every line grows to the width, and
in a tall format the words are regrouped. One to three short words per line. `films/tiny-engines.json` is made of it.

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

`"logo": "my-logo.svg"` (a file in `films/assets/`) sits in the top-left corner after the opening scene; decorations keep clear of it. `{ "file", "animate" }` makes it [move in](#logo-sting) on a `logo` scene.
`bg` is one colour or a top-to-bottom gradient, `accent` colours kickers and the button, `shapes` the decorations behind the
product (`"shapes": false` on the promo removes them, and `seed` places them differently). An ad that shows a device (`browser`,
`laptop`, a phone in `app-promo` or a `demo` scene) has none unless you write `"shapes": true` or a `"shapeStyle"`.

`"shapeStyle"` chooses the decoration:

| `shapeStyle` | What you see | Default in |
| --- | --- | --- |
| `"gradient"` | wide, slow blobs of the brand colours with fine grain | `reel`, `countdown`, `feature-tour`, and ads with their own `scenes` |
| `"glass"` | frosted slabs that bend and blur the colours behind them | `product-launch`, `testimonial`, `price-drop` |
| `"lines"` | thin rings, a travelling arc, small crosses | `event`, `logo-sting`, `carousel`, `comparison` |
| `"paper"` | layers of cut paper with soft shadows in two corners | `sale`, `unboxing`, `before-after` |
| `"mixed"`, `"balls"`, `"rings"`, `"gems"`, `"soft"`, `"blocks"`, `"sharp"`, `"loops"`, `"toys"` | solid shapes that float (`mixed` was the look up to v0.25) | – |

The first four pull `colors.shapes` towards the background, so text on top of them stays readable. The solids take a finish,
`{ "family": "soft", "finish": "matte" }`, and `"shapes": 8` asks for that many of them.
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
| `browser`, `laptop`, `desktop`, `tablet` | your site or app on a screen: [Devices and screens](#devices-and-screens) |
| `phone` | `screens`: a list of drawn screens `{ title, value, note, heading, chart: [0..1], items: [[name, amount]], bg, accent, accent2 }`, screenshots `{ image }` and screen recordings `{ video, loop, start }` |
| `image` | `image`: a file in `films/assets/` (PNG, JPG, SVG, WebP): a poster, a product photo, a cover |
| `video` | `video`: a video file in `films/assets/`, shown as a framed card; `loop: false` holds the last frame |
| `model` | `url` of your own glTF/GLB (put it in `public/`); it is scaled to fit. Or `shape`: a few lines of text that build it ([below](#a-product-from-a-few-lines-of-text)) |
| `perfume` | a bevelled glass flacon with liquid inside, a brushed metal cap and a foil name: `label`, `sub`, `liquid` (colour), `glass` (tint), `cap` (`gold`, `silver`, `rose`, `copper`, `steel`, `black` or a colour), `fill` (0…1), `condensation` |
| `tumbler` | a heavy glass with a drink: `liquid`, `ice` (`true`, or 0 to 5 cubes), `bubbles`, `glass`, `fill`, `condensation` |
| `jar` | a lacquered cosmetic jar with a turned metal lid and a foil name: `label`, `sub`, `color` (lacquer), `cap`, `condensation` |
| `flacon` | a faceted crystal fragrance bottle with a metal atomiser: `label`, `sub`, `liquid`, `cap` (default `rose`), `glass`, `fill`, `condensation`. The only kind a `spray` scene can shoot |
| `lipstick` | a lacquered case with a metal sleeve, its cap standing beside it; the lipstick turns out in the first two seconds: `shade` (the lipstick), `color` (the lacquer), `cap`, `label` (short: it is printed on the cap), `twist` (0…1, how far out) |
| `serum` | a glass dropper bottle with the dropper held above it and a drop growing at its tip: `label`, `sub`, `liquid`, `cap` (default `black`), `glass`, `fill`, `condensation` |
| `wine` | a bottle with a paper label and a foil capsule, and a filled wine glass beside it (`"glass": false` leaves it out): `label`, `sub`, `color` (bottle glass), `liquid`, `cap` (capsule), `accent` (gold lines), `fill` (of the wine glass), `condensation` |
| `coffee` | a glazed cup on its saucer with crema and rising steam: `color` (the glaze), `liquid`, `label`, `steam` (`false` turns it off) |
| `earbuds` | a satin charging case with two earbuds and a breathing status light: `color`, `accent` (the light), `label`, `open` (0…1, the lid) |

These kinds, from `perfume` to `earbuds`, are built from real materials and are meant for the [light stage](#light-stage); off
it they still work, lit by the ordinary ad lights. On the stage `bottle` becomes real coloured glass with a liquid
inside (`color` is the glass, plus `liquid`, `cap`, `fill`), `can` becomes brushed aluminium, and both take
`"condensation": true` for beads of water, some of them running down.

Leave `product` out for a text-only video. Without `kind`, a product with `video` is a `video`, one with `image` is an
`image`, and anything else is a `can`. `label` defaults to `brand.name`. `ink` sets the colour of the label text.

Colours are checked when the file is read. `brand.colors` and the `box` of an unboxing take `"#rgb"` or `"#rrggbb"`
(they are mixed and measured, so a name will not do); a product's `color`, `accent`, `ink`, `glow` and a screen's
### A product from a few lines of text

When no built-in kind has the form of your product and you have no 3D file, describe it. `"shape"` on a `model` product is a
[Sculta](https://github.com/wrong-nebula/sculta) script: solids (`box`, `cyl`, `revolve`, `extrude2d`, `text3d`), operations
(`cut`, `add`, `bevel`, `shell`) and a material per part. Sizes are metres and `z` is up.

```json
"product": { "kind": "model", "shape": "body = revolve([(0,0),(0.032,0),(0.036,0.004),(0.036,0.10),(0.030,0.125),(0.014,0.14),(0.014,0.165),(0,0.165)], segs=64) | mat(\"glass\", color=(0.75,0.9,0.85), transmission=0.9)\ncap = cyl(0.017, 0.022, segs=48, z0=0.165) | bevel(top_rim, 0.003, segs=3) | mat(\"gold\", color=(0.9,0.7,0.3), metallic=1, roughness=0.25)" }
```

A longer script reads better in its own file: save it as `films/assets/flask.sculta` and write `"shape": "flask.sculta"`.

- It needs Sculta beside vithree, once: `npm install sculta-3d` (MIT, 3 MB, no dependencies). Without it only films that use
  `shape` stop, and the message says what to install.
- On the light stage (`"stage": true`, the `premium` template) the product stands at its real height when that is between 2 and
  45 cm, and a part whose material has `transmission` is drawn as the stage's own glass: refraction, thickness, the colour inside
  the glass.
- Every named part keeps its name and its material: colour, `metallic`, `roughness`, `transmission`.
- A script that does not build stops the command with the line and the corrected line:
  `✖ films/ad.json: the shape did not build: line 1: | bevell(): unknown pipeline op 'bevell' (did you mean 'bevel'?); fix: …`.
- Shapes have no texture coordinates: a `label` or `logo` is not printed on them. Model lettering with `text3d("NORD", …)`.
- The whole language: `npx sculta-3d spec`. From code: `const { scene, size } = await loadShape(script)` (`vithree/kit`).

`bg`, `accent`, `accent2` also take `rgb(…)`, `hsl(…)` and CSS colour names. A `model` without a `url` or a `shape`, and a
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
`"music": "upbeat"` uses the built-in score instead (all nine: `playful`, `gentle`, `upbeat`, `sad`, `tense`, `cinematic`, `lofi`, `corporate`, `electronic`; `{ style, bpm, level }` for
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
  { "type": "price", "kicker": "…", "price": "$4.50", "label": "…" },
  { "type": "detail", "part": "cap", "from": "label", "kicker": "…", "title": "…" },
  { "type": "pour", "kicker": "…", "title": "…" },
  { "type": "splash", "title": "…" },
  { "type": "spray", "title": "…" },
  { "type": "reveal", "kicker": "…" },
  { "type": "demo", "title": "…", "screens": [0, 1], "cursor": [0.9, 0.1] },
  { "type": "release", "version": "v2.4", "title": "…", "date": "…" },
  { "type": "cta", "title": "…", "button": "…", "handle": "…" }
]
```

Every scene takes `for` (seconds, rounded to whole beats; at least two beats). On a phone, `screen` picks the screen
by index, or is a screen written in place. In a `compare` scene `at` (0 to 1, default 0.5) is where the wipe starts.
A `feature` scene takes `callout`, `at` and `side` (see [Unboxing](#unboxing)). `unbox` runs at least 2.4 seconds past the
moment the lid opens, `versus` until its last row has landed, and `price` 2 seconds past the landing: a shorter `for`
is lengthened. `detail`, `splash`, `spray`, `pour` and `reveal` are shot on the [light stage](#light-stage).

In JavaScript, `promo()` returns a composition like any other, and `TEMPLATES` is an object you can add to:

```js
import { promo, TEMPLATES } from 'vithree/kit';
TEMPLATES['my-format'] = (spec) => [{ type: 'hero', title: spec.headline }, { type: 'cta', ...spec.cta }];
```

That is why the schema accepts any well-formed `template` name: a misspelt one is not underlined in the editor, but
compiling the film reports it with the list of known templates. `promo()` also reports a field it does not know, as a JSON
file does; your own template may read any top-level field it likes.

## Background patterns

`brand.pattern` prints a seamless pattern over the background gradient: `"pattern": "hero:topography"`,
`"pattern": { "use": "memphis", "amount": 0.3, "color": "#ffffff", "tiles": 4 }`. Families and names: [Patterns, palettes and designs](patterns.md).

## A transparent background

`"background": "transparent"` leaves the background out. The product, the text, the logo and the floating shapes stay, and
everything else is see-through: a lower third, a logo sting or a product shot to lay over your own footage.

```json
{ "template": "logo-sting", "background": "transparent", "brand": { "name": "Fizz" }, "tagline": "Taste the sun" }
```

`render` writes `out/<id>.webm` (VP9 with alpha, for the web and for streaming tools); `--as mov` writes ProRes 4444 for an
editing program; `still` writes a PNG with alpha. mp4 cannot hold transparency. Decorations that are drawn into the background
(`gradient`, `glass`, `lines`, `paper`) go with it. Text colours still come from the brand, so pick `brand.colors` that read
on the footage underneath; `lint` cannot see that footage. It does not work with a `stage`, which has a floor and a backdrop.

## Designs and typefaces

`"design": "<any word or number>"` gives an ad its own palette, background pattern, typeface and floating-shape
style, so two ads from the same template do not look alike. `brand.typeface` and `shapeStyle`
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
