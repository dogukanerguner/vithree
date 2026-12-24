# Patterns, palettes and designs

Every surface in a film can carry a seamless pattern: walls, floors, shirts, props and ad backgrounds.
Patterns come from four families behind one interface, colours from four palette collections, and a single
`"design"` seed picks a whole art direction from them.

<p align="center"><img src="media/designs.jpg" width="100%" alt="Sixteen films that differ only in their design seed" /></p>

## One word, a whole world

```json
{ "design": "fiesta", "cast": { "mia": { "kind": "kid" }, "bolt": { "kind": "robot" } }, "script": [ … ] }
```

`"design"` takes any word or number. It chooses a palette, a patterned wall and floor (the `studio` set becomes a
room), a title typeface, and a colour and fabric for each cast member. The same seed always gives the same
world. Anything you write by hand wins: a cast member with its own `color` keeps it.

- Each scene can carry its own `"design"`. `films/five-worlds.json` changes rooms and outfits five times.
- Pin the parts you care about: `"design": { "seed": "fiesta", "palette": "chromotome:saami", "wall": "kilim" }`.
- With a set other than `studio`, a design only dresses the cast.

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

<p align="center"><img src="media/patterns-make.jpg" width="100%" alt="The built-in generators" /></p>

`dots` `rings` `stripes` `checker` `gingham` `tartan` `chevron` `herringbone` `scales` `seigaiha` `asanoha`
`shippo` `triangles` `truchet` `maze` `bauhaus` `quilt` `memphis` `terrazzo` `confetti` `honeycomb` `cubes`
`stars` `argyle` `bricks` `basket` `waves` `kilim` `plus` `petals` `hatch` `grid` `contour` `cells` `giraffe`
`camo` `cow` `zebra` `leopard` `marble` `wood`

### `hero:` Hero Patterns

All 87 patterns from [Hero Patterns](https://heropatterns.com) by Steve Schoger, e.g. `hero:topography`,
`hero:jigsaw`, `hero:circuitBoard`, `hero:moroccan`, `hero:bamboo`.

<p align="center"><img src="media/patterns-hero.jpg" width="100%" alt="Hero Patterns" /></p>

### `geo:` GeoPattern and `icon:` motif tilings

`geo:` is [GeoPattern](https://github.com/btmills/geopattern): 16 generators (`octogons`, `overlappingCircles`,
`plusSigns`, `xes`, `sineWaves`, `hexagons`, `overlappingRings`, `plaid`, `triangles`, `squares`,
`concentricCircles`, `diamonds`, `tessellation`, `nestedSquares`, `mosaicSquares`, `chevrons`), each driven by the seed.

`icon:` tiles any of the 1,500 [Phosphor](https://phosphoricons.com) icons: `icon:star`, `icon:paw-print`,
`icon:leaf`. Mix several with commas: `icon:pizza,hamburger`.

<p align="center"><img src="media/patterns-geo-icons.jpg" width="100%" alt="GeoPattern and icon tilings" /></p>

### A number is enough

`"wall": 4821` picks a family, a pattern and a palette from the seed.

<p align="center"><img src="media/patterns-seeds.jpg" width="100%" alt="Fifty consecutive seeds" /></p>

## Palettes

| Source | Spec | Count |
| --- | --- | --- |
| [chromotome](https://github.com/kgolid/chromotome) | `"chromotome:saami"` or just `"saami"` | 172 |
| [nice-color-palettes](https://github.com/Jam3/nice-color-palettes) | `"nice:0"` … `"nice:999"` | 1,000 |
| [A Dictionary of Colour Combinations](https://github.com/mattdesl/dictionary-of-colour-combinations) (Sanzo Wada) | `"wada:1"` … `"wada:348"` | 348 |
| [riso-colors](https://github.com/mattdesl/riso-colors) | `"riso:<seed>"`: two or three inks on paper | 78 inks |

A plain number indexes all of them.

## In ads

```json
"brand": { "name": "LUMA", "colors": { "bg": ["#ff8fb0", "#e0447e"], "accent": "#fff1a8" },
           "pattern": { "use": "memphis", "amount": 0.3 } }
```

`brand.pattern` prints a pattern over the background gradient in the accent colour (`color` to change it,
`amount` 0…1, `tiles` across the frame height). It drifts slowly.

## In code

```js
import { createPattern, patternsReady, palette, design, toon } from 'vithree/kit';

const pat = createPattern({ use: 'kilim', palette: 'chromotome:saami', seed: 7 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), toon('#ffffff', { map: pat.cover(20, 20, 2) }));
await patternsReady();          // hero, geo and icon patterns draw asynchronously; film() and promo() wait for you

palette('wada:120');            // { colors, background, ink, dark }
design('fiesta', { cast: 3 });  // { palette, backdrop, wall, floor, cast: [{ color, accent, pattern }] }
```

`createPattern` returns `{ texture, canvas, aspect, colors, palette, use(repeatX, repeatY), cover(width, height, tile) }`.
A pattern is a pure function of its spec: the same spec draws the same pixels.

To see every pattern: `npm run still swatches -- --frame 0,1,2,3,4,5,6,7 --out "out/swatches-%d.png"`.

## Credits

See [THIRD_PARTY.md](../THIRD_PARTY.md).
