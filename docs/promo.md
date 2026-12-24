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
Promo, scene 2: unknown type "hook" (known: hero, feature, text, stat, quote, cta, countdown, compare, logo)
```

## Templates

| Template | For | Content fields |
| --- | --- | --- |
| `product-launch` | a product ad: reveal → features → call to action | `headline`, `tagline`, `features: [{ title, body }]`, `cta` |
| `reel` | an Instagram/TikTok text reel: hook → points → follow | `kicker`, `hook: [lines]`, `points: [{ title, body }]`, `cta` |
| `app-promo` | an app: phone with screens → features → download | `headline`, `tagline`, `features: [{ kicker, title, body, screen }]`, `cta`, `product.screens` |
| `sale` | a discount announcement | `discount`, `headline`, `kicker`, `lines`, `cta` |
| `testimonial` | customer quotes → call to action | `kicker`, `headline: [lines]`, `quotes: [{ quote, author, role, stars }]`, `cta` |
| `event` | an event invite: poster → date and place → line-up → tickets | `headline`, `tagline`, `date`, `place`, `lineup: [names]`, `cta` |
| `countdown` | a launch: 3 · 2 · 1 on the beat → product → call to action | `count`, `kicker`, `label`, `every`, `headline`, `tagline`, `cta` |
| `before-after` | two states compared: a wipe reveals the "after" → call to action | `kicker`, `headline: [lines]`, `before: { label, title, body, image, screen }`, `after: { … }`, `cta` |
| `logo-sting` | a 3–5 second brand ident: logo or name → tagline | `brand.logo`, `headline`, `tagline`, `for` |

`cta` is `{ title, button, handle }`. Each template is a complete, renderable example in `templates/`:
`npm run render product-launch`, `reel`, `app-promo`, `sale`, `testimonial`, `event`, `countdown`, `before-after`, `logo-sting`.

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
`bg` is a top-to-bottom gradient, `accent` colours kickers and the button, `shapes` the floating decorations
(`"shapes": false` on the promo removes them, a number sets how many).

## Product

| `kind` | Options |
| --- | --- |
| `can` | `label`, `sub`, `color`, `accent` |
| `bottle` | `label`, `sub`, `color` (body), `accent` (cap) |
| `box` | `label`, `sub`, `color`, `accent` |
| `phone` | `screens: [{ title, value, note, heading, chart: [0..1], items: [[name, amount]], accent, accent2 }]` |
| `image` | `image`: a file in `films/assets/` (PNG, JPG, SVG, WebP) shown as a rounded card: a poster, a product photo, a cover |
| `model` | `url` of your own glTF/GLB (put it in `public/`); it is scaled to fit |

Leave `product` out for a text-only video.

## Music

Use a real track and cut on its beat:

```bash
npm run tempo films/music/fizz-pop.mp3
# 119.66 BPM · first beat at 0.299 s
#   "music": { "file": "fizz-pop.mp3", "bpm": 119.66, "offset": 0.299 }
```

Paste the printed line into the promo. Every scene lasts a whole number of beats of that tempo, and `offset` is where
in the track the video starts — add whole bars to it (4 × 60 / bpm seconds each) to skip an intro.
`"music": "upbeat"` uses a generated placeholder instead, and `false` is silence.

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
  { "type": "logo", "title": "…", "tagline": "…", "logo": "my-logo.svg" },
  { "type": "cta", "title": "…", "button": "…", "handle": "…" }
]
```

In JavaScript, `promo()` returns a composition like any other, and `TEMPLATES` is an object you can add to:

```js
import { promo, TEMPLATES } from 'vithree/kit';
TEMPLATES['my-format'] = (spec) => [{ type: 'hero', title: spec.headline }, { type: 'cta', ...spec.cta }];
```

## Background patterns

`brand.pattern` prints a seamless pattern over the background gradient: `"pattern": "hero:topography"`,
`"pattern": { "use": "memphis", "amount": 0.3 }`. Families and names: [Patterns, palettes and designs](patterns.md).

## Designs and typefaces

`"design": "<any word or number>"` gives an ad its own palette, background pattern, typeface and floating-shape
style, so two ads from the same template do not look alike. `brand.typeface` and `shapeStyle: { family, finish }`
set those parts by hand. → [Designs](patterns.md#in-ads)
