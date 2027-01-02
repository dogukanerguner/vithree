# Skills

45 skills that any film, ad or composition can switch on. Some work by themselves already (the column *Used by itself*); the field
`"skills"` adds the rest, or tunes them.

```json
{
  "set": "studio",
  "skills": {
    "environmentMap": { "sky": "dusk", "visible": true },
    "planarReflection": 1,
    "rain": { "density": 1.5, "from": "storm", "ramp": 2 },
    "materials": { "on": { "ball": "gold" } }
  },
  "cast": { "bolt": { "kind": "robot", "at": [-1, 0] }, "ball": { "kind": "ball", "at": [1, 0.6] } },
  "script": [ { "shot": "wide", "for": 2 }, { "mark": "storm", "shot": "two", "for": 4 } ]
}
```

- `"skills": "auto"` turns on the ones that suit any set: global illumination, soft shadows, reflection and fog.
- `"skills": ["bloom", "rain"]` turns some on with their defaults; `"skills": "all"` turns on all 45. That is a show, not a style: pick a few.
- An object gives each skill its options. A plain value sets the first option in the table: `"proceduralTexture": "marble"`.
- Every skill takes `amount` (strength, 1 by default), `from` and `to` (seconds, or the `mark` of a step) and `ramp` (seconds to come in).
- `on` names who it applies to: a cast member or prop, `ground`, `sculpture` (made by `modeling`), `model` (made by `model3d`), or `product` in an ad. Without it, surface skills apply to the props.
- Pictures and `.glb` files are read from `films/assets/`. `model3d` also knows `fox` and `robot`.
- Metal and other shiny materials (`materials`, `pbr`, `modeling`) mirror the set they stand in: its sky, ground and trees. With `environmentMap` they mirror that sky instead.
- `highPoly` and `furShells` on a character leave the face alone: eyes, nose and mouth stay visible, and the fur ends around them.
- The realistic sets (`forest`, `lake`, `home`, `street`) have their own soft shadows, so `softShadows` changes nothing there.

`src/compositions/skills-show.js` is one scene that starts as a grey cube and gains them one per bar.

**Drawing styles.** `"stylize": "ink"` (or `halftone`, `watercolor`, `sketch`, `pixel`) redraws the finished picture; titles and subtitles stay crisp. `"filmLook"` adds a stock on top (`cinema`, `super8`, `vhs`, `noir`).

**Weather that acts.** `snowCover` settles on whatever faces the sky, not on the cast; with `from` and `ramp` it piles up during a scene. `lightning` flashes at most twice a second, which stays under the limit for photosensitive viewers.

**Performance.** `"acting": { "energy": 1.4, "exaggerate": 1.5 }` makes the whole cast (or `on` one of them) play bigger; below 1 they play smaller. Hands that hold or touch something stay where they are.

<!-- table -->
### Shapes

| Skill | What it does | Used by itself | Options (the first is the plain value) |
| --- | --- | --- | --- |
| `modeling` | Builds a mesh from soft-blended shapes and stands it in the scene | characters and props | `material` gold · chrome · copper · ceramic · velvet · pearl · carpaint · jade; `parts` list; `at` [x, z]; `scale` number; `turn` number; `color` colour |
| `highPoly` | Subdivides and smooths a mesh | people, animals and products | `levels` number; `on` name(s) |
| `perlinNoise` | Natural randomness: rolling hills around the stage | outdoor worlds and textures | `height` number; `scale` number; `octaves` number; `color` colour |
| `model3d` | A rigged glTF character or object | never | `file` text; `at` [x, z]; `height` number; `clip` text; `turn` number |
| `proceduralGeneration` | A city from one seed, behind the stage | outdoor worlds and rooms | `seed` number; `height` number; `color` colour |
| `instancing` | Thousands of copies in one draw: trees around the stage | forests and cities | `count` number; `seed` number; `color` colour |

### Surfaces

| Skill | What it does | Used by itself | Options (the first is the plain value) |
| --- | --- | --- | --- |
| `baseColor` | The colour of a surface before light | always | `color` colour; `on` { name: value } |
| `proceduralTexture` | Stone, brick, wood, marble: computed, never tiled | rooms and streets | `texture` tiles · brick · wood · marble · metal · rust · concrete · fabric · earth · scales; `on` name(s); `scale` number; `tint` colour |
| `textures` | A picture on a board or on an object | screens and labels | `image` text; `on` name(s); `at` [x, z]; `width` number; `turn` number |
| `normalMap` | Relief that catches light without extra triangles | with every procedural texture | `strength` number |
| `materials` | Gold, chrome, ceramic, velvet, car paint | products | `material` gold · chrome · copper · ceramic · velvet · pearl · carpaint · jade; `on` { name: value } |
| `pbr` | Physically based roughness and metalness | realistic sets and products | `roughness` number; `metalness` number; `on` name(s) |
| `furShells` | Layered fur with wind and curl | realistic animals | `length` number; `color` colour; `tip` colour; `curl` number; `wind` number; `on` name(s) |
| `interiorMapping` | Rooms behind the windows of the city, with no geometry | never | `lit` number |
| `emissive` | Surfaces and windows that give light | lamps and signs | `power` number; `color` colour; `on` name(s) |
| `emissiveMap` | A picture that glows, like a LED wall | screens | `image` text; `on` name(s); `at` [x, z]; `width` number; `turn` number; `glow` number |
| `subsurface` | Light passes through wax, leaves, ears and jelly | people | `depth` number; `tint` colour; `on` name(s) |
| `snowCover` | Snow settles on every surface that faces the sky | "season": "winter" | `depth` number |

### Light

| Skill | What it does | Used by itself | Options (the first is the plain value) |
| --- | --- | --- | --- |
| `lighting` | Key, fill and rim light in one word | always | `rig` studio · golden · neon · drama (under `neon`, a cast in a dark `design` keeps a lit edge and its own colours) |
| `environmentMap` | The sky lights and reflects in everything | realistic sets and products | `sky` studio · day · golden · dusk · night; `visible` true/false |
| `softShadows` | Shadows that blur with distance | realistic sets | `size` number |
| `reflection` | Shiny surfaces and floors mirror the picture | light stage | `floor` number |
| `globalIllumination` | Light bounces and corners darken | rooms | `bounce` number; `occlusion` number; `radius` number |
| `dynamicLight` | Coloured lights that move | never | `count` number; `colors` list; `radius` number; `height` number; `speed` number; `power` number |
| `planarReflection` | Wet ground with a true mirror image | light stage | `wet` number |
| `rayTracing` | Real rays through glass balls and mirrors | never | `mode` glass · mirror; `balls` list; `on` name(s); `bounces` number; `tint` colour |
| `caustics` | Sunlight bent by water dances on everything | lake | `strength` number; `scale` number |

### Air and water

| Skill | What it does | Used by itself | Options (the first is the plain value) |
| --- | --- | --- | --- |
| `rain` | Falling drops, and rings on wet ground | "weather": "rain" | `density` number |
| `volumetricClouds` | Clouds with depth, lit by the sun | planet | `cover` number; `height` number |
| `atmosphericFog` | Depth, distance and mist near the ground | forest and lake | `density` number; `falloff` number; `color` colour |
| `particles` | Embers, fireflies, dust, magic, confetti | "weather": "leaves" | `kind` embers · fireflies · dust · magic · confetti; `count` number; `at` [x, z] |
| `volumetricLight` | Sun shafts you can see in the air | forest | `strength` number |
| `fire` | A volumetric flame that lights the scene | never | `size` number; `at` [x, z]; `color` colour; `smoke` number; `logs` true/false; `power` number |
| `lightning` | Branching bolts that flash over the scene | never | `every` number; `seed` number; `color` colour; `at` [x, z]; `power` number |
| `aurora` | Curtains of light in the night sky | never | `colors` list; `speed` number; `height` number |
| `heatHaze` | Hot air bends the picture in the distance | never | `strength` number |

### Camera and drawing

| Skill | What it does | Used by itself | Options (the first is the plain value) |
| --- | --- | --- | --- |
| `bloom` | Bright things glow | always | `strength` number |
| `depthOfField` | The lens decides what matters | light stage | `focus` text; `distance` number; `blur` number |
| `toneMapping` | Bright light keeps its shape | always | `curve` aces · agx · neutral · cineon · reinhard · linear; `exposure` number |
| `postProcessing` | Colour, contrast, vignette, grain, lens | always | `grade` rich · vivid · natural · soft; `saturation` number; `contrast` number; `vignette` number; `grain` number; `aberration` number |
| `handheld` | A camera that somebody holds | never | `style` calm · documentary · chase; `strength` number |
| `lensFlare` | Streaks and ghosts when a light looks into the lens | never | `strength` number |
| `filmLook` | Halation, grain and the faults of real film or tape | never | `stock` cinema · super8 · vhs · noir |
| `stylize` | Redraws the picture: ink, halftone, watercolor, sketch, pixel | never | `style` ink · halftone · watercolor · sketch · pixel; `scale` number |

### Motion

| Skill | What it does | Used by itself | Options (the first is the plain value) |
| --- | --- | --- | --- |
| `acting` | Bigger or calmer performance: energy of gestures, squash and stretch, idle life | always | `energy` number; `exaggerate` number; `life` number; `on` name(s) |
<!-- /table -->

## From code

Everything is exported from `vithree/kit`. `createSkills` puts the same field on any three.js scene:

```js
import { createSkills, skillOptions } from 'vithree/kit';

const skills = createSkills(skillOptions({ globalIllumination: 1, rain: { from: 2 } }), { renderer, stage, width, height });
const s = await skills.attach({ scene, targets: { ball } });
stage.add({ scene, camera, update: (ctx) => s.update(ctx.globalFrame / 30, camera), screen: s.screen }, { from: 0, duration });
```

The parts can be used alone: `surface(material, { texture: 'brick' })`, `createFur(geometry)`, `softShadows(renderer)`, `createScreenSkills`,
`createRayTracer`, `createPlanarReflection`, `createParticles`, `modelGeometry(parts)`, `highPoly(geometry)`, `scatter(geometry, material)`,
`perlinFbm(x, y, z)`. Each is a pure function of time.
