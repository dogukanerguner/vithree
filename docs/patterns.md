# Designs: patterns, palettes, characters and places

Every surface in a film can carry a seamless pattern: walls, floors, shirts, props and ad backgrounds.
Patterns come from four families behind one interface, colours from four palette collections, and a single
`"design"` seed picks a whole art direction from them.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/designs.jpg" width="100%" alt="Sixteen films that differ only in their design seed" /></p>

## One word, a whole world

```json
{ "design": "fiesta", "cast": { "mia": { "kind": "kid" }, "bolt": { "kind": "robot" } }, "script": [ … ] }
```

`"design"` takes any word or number. It chooses a place (a furnished, patterned room or a generated outdoor
world), a palette, a title typeface, and a build, colour and fabric for each cast member. The same seed always gives the same
world. Anything you write by hand wins: a cast member with its own `color` keeps it.

- Each scene can carry its own `"design"`. `films/five-worlds.json` changes rooms and outfits five times.
- Pin the parts you care about: `"design": { "seed": "fiesta", "palette": "chromotome:saami", "wall": "kilim" }`.
- With a set you name yourself, a design only dresses the cast (and furnishes the room if the set is `studio`).

## Characters from a seed

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/cast.jpg" width="100%" alt="Twenty-four characters generated from seeds" /></p>

`"seed"` on a cast member makes another individual of the same kind: body and head proportions, face (eye
shape, size and spacing, lashes, freckles, brows), ears, tail, nose, hair, hat and accessories all come from the
seed. `"kind": "creature"` is invented from the seed altogether. A design gives every cast member a seed; a
character keeps its identity across scenes while its colours and fabric follow each scene's design.

```json
"cast": { "pip": { "kind": "creature", "seed": "pip" }, "ada": { "kind": "kid", "seed": 7, "hair": "bun" } }
```

Fields you write win over the seed. The parts are also available one by one: `ears` (`none` `bolts` `bunny`
`bear` `human` `cat` `horns` `round` `floppy`), `tail` (`ball` `stub` `long` `fluffy`, and `curl` on animals), `nose` (`button` `big`
`triangle`), `topper` (`antenna` `twin` `sprout` `tuft`), `body` (`capsule` `box`), `belly` (a light chest patch),
`accessories` (`glasses` `scarf` `bowtie` `backpack` `bow` `headphones`; animals also `collar`), plus `hair`, `hat` and `skin`; `none` removes ears, a
tail, a nose or a topper. `"design": { "seed": "x", "people": false }`
keeps the stock builds.

## Rooms and worlds from a seed

Nothing in a set is a fixed model. A design picks one of two places; pin it with `"design": { "seed": "x", "place": "room" }`.

**Rooms.** `"furnish"` fills a room from a seed: plants, lamps, bookshelves, sofas, tables, toy blocks and stools
along the back wall, framed patterns, windows, clocks, bunting, shelves and mirrors on it, and a patterned rug.
Every piece is built from parameters, so no two plants or shelves are the same.

```json
"set": { "preset": "studio", "wall": "hero:moroccan", "floor": "herringbone", "furnish": "attic" }
```

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/rooms.jpg" width="100%" alt="Six furnished rooms" /></p>

`furnish` also takes `{ seed, items: ["sofa", "plant"], art: ["frames"], rug: false }`.

**Worlds.** `"set": { "preset": "world", "seed": "harbour" }` generates an outdoor location: time of day, climate,
one to three tree species (round, pine, palm, cypress, cube, birch, bare, giant mushroom, cactus, crystal),
ground cover, a horizon (hills, mountains, dunes, mesas), and sometimes houses, a fence, a path or a pond.
Pin what matters: `time` (`day` `dusk` `night` `dawn`), `climate` (`grass` `teal` `sand` `snow` `autumn` `candy`
`moss` `lava` `lilac`), `trees` (a list of `round` `pine` `palm` `cypress` `cube` `birch` `bare` `shroom` `cactus`
`crystal`), `cover` (a list of `flower` `rock` `tuft` `bush` `mushroom` `stump`, and on a shore `shell` `starfish`
`pebble` `castle`), `horizon` (`hills` `mountains` `dunes` `mesas` `none`), `houses` (how many), `density` (about 0.5
to 1.3), `sea: true` for a shore, and `palette` to take the ground and foliage colours from a palette.
`"set": "beach"` is a world pinned to sand, palms and a sea.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/worlds.jpg" width="100%" alt="Six generated worlds" /></p>

## Patterns by hand

A pattern is a name, a seed number, or an object.

```json
"set":  { "preset": "studio", "wall": "hero:topography", "floor": { "use": "checker", "palette": "nice:42", "scale": 2 } },
"cast": { "pip": { "kind": "critter", "color": "#ff5d73", "accent": "#ffd23f", "pattern": "stripes" },
          "ball": { "kind": "ball", "pattern": "icon:star" } }
```

| Field | |
| --- | --- |
| `use` | `"<family>:<name>"` or a bare name; a number picks family, pattern and palette from the seed |
| `seed` | another seed, another variation of the same pattern |
| `colors` | `[background, colour, colour, …]` |
| `palette` | a palette instead of colours (see below) |
| `contrast` | 0…1: how far the colours stand out from the background |
| `scale` | width of one tile in scene units (walls default to 4, floors to 3, fabric to 0.6) |
| `n` | motifs across one tile |
| `weight`, `layout` | icons only: `fill` \| `regular` \| `duotone`, and `grid` \| `brick` \| `toss` |

On a cast member or prop, a pattern without colours uses the member's `color` and `accent`.

### `make:` built-in generators

Each one is a seeded generator: a new `seed` changes counts, widths, angles and arrangement.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/patterns-make.jpg" width="100%" alt="The built-in generators" /></p>

`dots` `rings` `stripes` `checker` `gingham` `tartan` `chevron` `herringbone` `scales` `seigaiha` `asanoha`
`shippo` `triangles` `truchet` `maze` `bauhaus` `quilt` `memphis` `terrazzo` `confetti` `honeycomb` `cubes`
`stars` `argyle` `bricks` `basket` `waves` `kilim` `plus` `petals` `hatch` `grid` `contour` `cells` `giraffe`
`camo` `cow` `zebra` `leopard` `marble` `wood`

### `hero:` Hero Patterns

All 87 patterns from [Hero Patterns](https://heropatterns.com) by Steve Schoger, e.g. `hero:topography`,
`hero:jigsaw`, `hero:circuitBoard`, `hero:moroccan`, `hero:bamboo`.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/patterns-hero.jpg" width="100%" alt="Hero Patterns" /></p>

### `geo:` GeoPattern and `icon:` motif tilings

`geo:` is [GeoPattern](https://github.com/btmills/geopattern): 16 generators (`octogons`, `overlappingCircles`,
`plusSigns`, `xes`, `sineWaves`, `hexagons`, `overlappingRings`, `plaid`, `triangles`, `squares`,
`concentricCircles`, `diamonds`, `tessellation`, `nestedSquares`, `mosaicSquares`, `chevrons`), each driven by the seed.

`icon:` tiles any of the 1,512 [Phosphor](https://phosphoricons.com) icons: `icon:star`, `icon:paw-print`,
`icon:leaf`. Mix several with commas: `icon:pizza,hamburger`.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/patterns-geo-icons.jpg" width="100%" alt="GeoPattern and icon tilings" /></p>

### A number is enough

`"wall": 4821` picks a family, a pattern and a palette from the seed.

<p align="center"><img src="https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/patterns-seeds.jpg" width="100%" alt="Fifty consecutive seeds" /></p>

## Palettes

| Source | Spec | Count |
| --- | --- | --- |
| [chromotome](https://github.com/kgolid/chromotome) | `"chromotome:saami"` or just `"saami"` | 172 |
| [nice-color-palettes](https://github.com/Jam3/nice-color-palettes) | `"nice:0"` … `"nice:991"` | 992 |
| [A Dictionary of Colour Combinations](https://github.com/mattdesl/dictionary-of-colour-combinations) (Sanzo Wada) | `"wada:1"` … `"wada:348"` | 348 |
| [riso-colors](https://github.com/mattdesl/riso-colors) | `"riso:<seed>"`: two or three inks on paper | 78 inks |

A plain number indexes the first three collections (1,512 palettes). A palette can also be written out:
`["#101428", "#ff5d73", "#ffd23f"]` is a background followed by colours. An unknown name is an error.

## Typefaces

Twenty-five title and text pairings from open fonts (SIL OFL, via Fontsource), with Latin Extended glyphs so
Turkish and other European text renders in the same face: `inter` `bebas` `anton` `archivo` `dm-serif` `abril`
`righteous` `fredoka` `baloo` `grotesk` `syne` `unbounded` `bungee` `pacifico` `lilita` `rubik` `oswald` `caveat`
`pixel` `slab` `playfair` `fraunces` `cinzel` `cormorant` `zen`.

A design picks one. To choose: `"typeface": "bebas"` in a screenplay, `"brand": { "typeface": "abril" }` in an ad.
Any other word or number is a seed.

## In ads

```json
{ "template": "product-launch", "design": "neon", "brand": { "name": "FIZZ" }, "product": { "kind": "can" }, "headline": "MANGO FIZZ" }
```

`"design"` on a promo picks the palette, a background pattern, the typeface and the decoration behind the product:
`gradient` `glass` `lines` `paper`, or floating solids (`mixed` `balls` `rings` `gems` `soft` `blocks` `sharp` `loops`
`toys`) with a finish (`glossy` `matte` `metal` `candy`). `brand.colors`, `brand.pattern`, `brand.typeface` and `shapeStyle` win over it.


```json
"brand": { "name": "LUMA", "colors": { "bg": ["#ff8fb0", "#e0447e"], "accent": "#fff1a8" },
           "pattern": { "use": "memphis", "amount": 0.3 } }
```

`brand.pattern` prints a pattern over the background gradient in the accent colour (`color` to change it,
`amount` 0…1, `tiles` across the frame height). It drifts slowly.

## In code

```js
import { toon } from 'vithree';
import { createPattern, patternsReady, palette, design } from 'vithree/kit';

const pat = createPattern({ use: 'kilim', palette: 'chromotome:saami', seed: 7 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), toon('#ffffff', { map: pat.cover(20, 20, 2) }));
await patternsReady();          // hero, geo and icon patterns draw asynchronously; film() and promo() wait for you

palette('wada:120');            // { id, colors, background, ink, dark }
design('fiesta', { cast: 3 });  // { seed, palette, backdrop, ink, place, people, wall, floor, cast: [{ seed, color, accent, pattern }] }
```

`createPattern` returns `{ texture, canvas, aspect, colors, palette, id, spec, ready, use(repeatX, repeatY, rotation), cover(width, height, tile) }`.
A pattern is a pure function of its spec: the same spec draws the same pixels.

To see every pattern: `npm run still swatches -- --frame 0,1,2,3,4,5,6,7 --out "out/swatches-%d.png"`.

## Credits

See [THIRD_PARTY.md](../THIRD_PARTY.md).
