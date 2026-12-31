# Skills

33 rendering skills that any film, ad or composition can switch on. Some work by themselves already (the column *Used by itself*); the field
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
- `"skills": ["bloom", "rain"]` turns some on with their defaults; `"skills": "all"` turns on all 33. That is a show, not a style: pick a few.
- An object gives each skill its options. A plain value sets the first option in the table: `"proceduralTexture": "marble"`.
- Every skill takes `amount` (strength, 1 by default), `from` and `to` (seconds, or the `mark` of a step) and `ramp` (seconds to come in).
- `on` names who it applies to: a cast member or prop, `ground`, `sculpture` (made by `modeling`), `model` (made by `model3d`), or `product` in an ad. Without it, surface skills apply to the props.
- Pictures and `.glb` files are read from `films/assets/`. `model3d` also knows `fox` and `robot`.
- The realistic sets (`forest`, `lake`, `home`, `street`) have their own soft shadows, so `softShadows` changes nothing there.

`src/compositions/skills-show.js` is one scene that starts as a grey cube and gains all 33, one per bar.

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

### Light

| Skill | What it does | Used by itself | Options (the first is the plain value) |
| --- | --- | --- | --- |
| `lighting` | Key, fill and rim light in one word | always | `rig` studio · golden · neon · drama |
| `environmentMap` | The sky lights and reflects in everything | realistic sets and products | `sky` studio · day · golden · dusk · night; `visible` true/false |
| `softShadows` | Shadows that blur with distance | realistic sets | `size` number |
| `reflection` | Shiny surfaces and floors mirror the picture | light stage | `floor` number |
| `globalIllumination` | Light bounces and corners darken | rooms | `bounce` number; `occlusion` number; `radius` number |
| `dynamicLight` | Coloured lights that move | never | `count` number; `colors` list; `radius` number; `height` number; `speed` number; `power` number |
| `planarReflection` | Wet ground with a true mirror image | light stage | `wet` number |
| `rayTracing` | Real rays through glass balls and mirrors | never | `mode` glass · mirror; `balls` list; `on` name(s); `bounces` number; `tint` colour |

### Air and water

| Skill | What it does | Used by itself | Options (the first is the plain value) |
| --- | --- | --- | --- |
| `rain` | Falling drops, and rings on wet ground | "weather": "rain" | `density` number |
| `volumetricClouds` | Clouds with depth, lit by the sun | planet | `cover` number; `height` number |
| `atmosphericFog` | Depth, distance and mist near the ground | forest and lake | `density` number; `falloff` number; `color` colour |
| `particles` | Embers, fireflies, dust, magic, confetti | "weather": "leaves" | `kind` embers · fireflies · dust · magic · confetti; `count` number; `at` [x, z] |
| `volumetricLight` | Sun shafts you can see in the air | forest | `strength` number |

### Camera

| Skill | What it does | Used by itself | Options (the first is the plain value) |
| --- | --- | --- | --- |
| `bloom` | Bright things glow | always | `strength` number |
| `depthOfField` | The lens decides what matters | light stage | `focus` text; `distance` number; `blur` number |
| `toneMapping` | Bright light keeps its shape | always | `curve` aces · agx · neutral · cineon · reinhard · linear; `exposure` number |
| `postProcessing` | Colour, contrast, vignette, grain, lens | always | `grade` rich · vivid · natural · soft; `saturation` number; `contrast` number; `vignette` number; `grain` number; `aberration` number |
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
