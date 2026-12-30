# Models and landscapes

## glTF models, frame by frame

```js
import { loadModel } from 'vithree';

const fox = await loadModel('/models/Fox.glb', { height: 1.25 });   // files live in public/; Draco is supported
scene.add(fox.root);
fox.names;                       // ['Survey', 'Walk', 'Run']

// inside render({ time }):
fox.pose('Run', time);                                   // one clip, looping
fox.blend([['Walk', time, 0.3], ['Run', time, 0.7]]);    // or a weighted mix
```

`pose` and `blend` set the skeleton for a given time and keep no state, so seeking, parallel rendering and
re-rendering a single frame all give the same pixels. `height` scales the model and puts its feet on the ground.

Bundled models (see `public/models/CREDITS.md` for authors and licences): `Fox.glb`, `RobotExpressive.glb`, `LittlestTokyo.glb`.

In a screenplay a rigged model is a cast member (`"kind": "model"`): its clips are mapped to actions, and actions without a
clip (clapping, pointing, holding a prop, talking) are layered on the playing clip by turning bones. See
[screenplay.md → Rigged characters](screenplay.md#rigged-characters); in code that is `createModelActor`.

## A landscape in one call

```js
import { createLandscape, terrainHeight } from 'vithree/kit';

const land = createLandscape({ renderer, aspect });      // terrain, lake, physical sky, forest, clouds, sun with shadows
scene = land.scene;

// inside render: time in seconds, day 0 → 1 from sunrise to morning, and the point shadows should centre on
land.update(time, day, focusPoint);
land.update(time, 1, focusPoint, { sun: [36, -48], haze: 2 }); // or place the sun yourself ([elevation, azimuth] in degrees); haze multiplies the fog
terrainHeight(x, z);                                     // stand anything on the ground; water level is y = 0
```

`src/compositions/first-light.js` flies a camera through it; `src/compositions/fox-run.js` puts a rigged animal in it
and follows it with three cameras.

## A forest (`createForest`)

Seasons, snow, falling leaves, rain and the shader hook: [api.md → Forest: seasons, hooks and precipitation](api.md#forest-seasons-hooks-and-precipitation).
A cartoon cast in this forest from one JSON file: `"set": { "preset": "forest" }` ([screenplay.md](screenplay.md)).

![Deep Forest: a push through the grass, shafts between the trunks, the valley from above](https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/deep-forest.jpg)

`deep-forest.js` is a forest at dawn with no downloaded assets: about 93,000 instanced trees of two species, undergrowth
that sways in the wind, light shafts through the trunks and across the valley, mist in the river bends, meadows with shrubs,
boulders and flower drifts, a river that reflects its banks, pollen and a flock of birds.

```js
import { createForest, createFlock } from 'vithree/kit';

const forest = createForest({ renderer, width, height, seed: 4, clearings: [[-18, -31, 42, 125, 232]] });
const scene = forest.scene;                         // sky, sun, shadows and fog are already in it
const birds = createFlock({ count: 30, from: [-50, 80, -110], velocity: [10, 1, 3], fog: forest.uniforms });
scene.add(birds);

// every frame, after placing the camera:
camera.position.set(x, forest.heightAt(x, z) + 1.6, z);
birds.update(t);
forest.update(t, camera, { sun: [7, 232], fog: { mist: 0.012 }, rays: { gain: 1.5 } });
```

- `sun` is `[elevation, azimuth]` in degrees. Keep it low (6–10°) and off to the side of the lens for shafts.
- `clearings` are ellipses `[x, z, rx, rz, degrees]` with no trees: use them to let the sun in and to clear a camera path.
- `fog.mist` is the ground mist that carries the light shafts; `fog.haze` is the aerial perspective. `rays.far` is how far
  the shafts are marched: about 260 among the trunks, 2000+ for an aerial.
- `shadow.span` is the width of the shadowed area in metres: about 170 at ground level. From the air make it as wide as
  `rays.far` (2800), so the shafts never run past the edge of the shadow map; `shadow.reach` is how far towards the sun
  casters are kept (raise it to let a ridge shade the valley).
- `fog.near` (metres, default 0) thins the mist and the shafts close to the camera, so the foreground keeps its blacks while the
  depth still hazes; films use 14.
- From the air, shafts need a taller medium and gaps in the light: `fog.veil` is a second, high layer of haze
  (`veilFalloff`, `veilBase`), `fog.patchy` breaks the mist into banks, and `rays.shafts` (0…1) splits the sunlight into
  beams `rays.shaftWidth` metres wide that also fall on the ground as pools of light. Keep `fog.tint` dark (about 0.2–0.4)
  so the shafts stand out, and keep bloom low when the sun is in frame.
- `fog.tintSun: [r, g, b]` is the fog's tint towards the sun; `fog.tint` then colours the side away from it, so a dawn can go from
  cool to warm across the frame.
- `shadow.thin` (0…1) lets that share of the foliage cast no shadow: sunlight falls through the crowns in patches on the
  ground and the trunks. `bounce: { color, gain, sky, glow }` is the light the lit ground sends back up (`gain`, default 0), the
  strength of the sky's ambient light (`sky`, default 1) and how much leaves glow against the sun (`glow`, default 0.9). The `day`
  of the `forest` set uses all of them.
- `shadow.size` is the shadow map in pixels (2048). The soft edges hide the difference up close; raise it to 4096 for crisp
  shadows over a wide `span`.
- `sky: { rayleigh, mie, mieG, disc }` and `sunColor` grade the dawn; `clouds` (0…1) is the amount of cloud bands;
  `scatter` (0…1) is the shrubs and boulders in the meadows. The aerial in `deep-forest.js` shows them together.
- `createFlock({ color, size, from, velocity })`: pale birds against a dark canopy read better than dark ones against mist.
- Level of detail, undergrowth placement, wind and fog depend only on `time` and the camera, so frames render in any order.
- `forestLayout`, `forestHeight` and `forestCover` are pure helpers for placing your own objects in the same world.

## Open water

![Open water: a skim towards the sun, a buoy riding the swell, the reveal](https://raw.githubusercontent.com/dogukanerguner/vithree/main/docs/media/open-water.jpg)

```js
import { createOcean } from 'vithree/kit';

const ocean = createOcean({ renderer, wind: 28, height: 1, foam: 0.6 });   // water, physical sky with clouds, sun, sky lighting
scene = ocean.scene;

// inside render: everything is a function of the time you pass in
ocean.ride(boat, x, z, time, { size: 9, yaw });          // float an object: the waves carry, lift and tilt it
camera.position.y = ocean.heightAt(camera.position.x, camera.position.z, time, { size: 16 }) + 1.3;   // skim the surface
ocean.update(time, camera, { sun: [4, 186], foam: [[boat.position.x, boat.position.z, 3]] });        // call last
```

The surface is a sum of Gerstner waves in closed form, so there is no simulation and no state: the same wave table
drives the vertex shader, the per-pixel normals and the CPU helpers, and any frame can be rendered on its own. The water
reflects the sky with Fresnel, the sun leaves a glitter path that widens towards the horizon, crests let light through
when you look into the sun, and foam appears where crests pinch and around the spots you list in `foam`
(`[x, z, radius, strength]`, up to four). Waves smaller than a pixel leave the normal and become roughness, so the
horizon does not shimmer. The mesh is a fan that follows the camera, so call `update` after you have placed the camera.

`size` is the length of the floating object in metres: shorter waves are ignored, so a boat does not rattle on ripples.
`sample(x, z, time)` returns `{ y, normal }` at a world position. The options are listed in the [API reference](api.md).
`src/compositions/open-water.js` is the full example, with a buoy and a sailing boat built from primitives.

## More procedural scenes

`src/compositions/after-dark.js` is a rainy night city without assets, built from the pieces in `src/kit/city.js`:

```js
import { createCity, createRain, createLightCones, createStormSky, createLightning, lightningFlash, CITY_FX_LAYER } from 'vithree/kit';

const city = createCity({ seed: 5, width, height });     // buildings, wet street, street lamps with light cones, beacons
const rain = createRain({ height, lamps: { cell: 30, x: city.grid.lampX, z: city.grid.lampZ, y: city.grid.lampY } });
const sky = createStormSky();
const bolt = createLightning({ seed: 3, from: [40, 520, -1640], to: [-14, 0, -1560] });
scene.add(city.group, rain, sky, bolt);
camera.layers.enable(CITY_FX_LAYER);                     // rain and cones live on their own layer: the street does not mirror them

// inside render, everything from time alone:
const flash = lightningFlash(time - 17.6);               // 0 → 1 envelope of a strike at 17.6 s
bolt.strike(time - 17.6);
city.update(time, { flash }); rain.update(time, { flash }); sky.update(time, { flash });
```

- `createCity({ seed, cols, rows, cell, road, avenue, width, height, fog, haze, density, wet, rain, span, cones, signs, reflection })` →
  `{ group, buildings, lamps, signs, grid, mesh, ground, cones, update(time, { flash }) }`. Every block picks a parcel
  layout and every parcel a silhouette (setbacks, tapered and round towers, slabs, stepped crowns, twin towers on a podium)
  and a facade (punched windows, ribbons, curtain glass, piers, housing, blank walls), with water tanks, AC units, antennas,
  neon blade signs and animated LED screens. All of it is one `InstancedMesh`; windows, interiors (parallax rooms), shop
  fronts and signs are drawn in the fragment shader. `cityLayout(opts)` returns the same plan as plain data.
- The street is a `Reflector` with a wet-asphalt shader: reflections stretch towards the camera, puddles mirror, and raindrop
  rings come from seeded positions and time. Use the same `density` for `scene.fog = new THREE.FogExp2(fog, density)`.
- `createRain({ count, box, speed, wind, length, width, opacity, color, height, lamps })` → mesh with `update(time, { flash })`.
  Each streak's position is a function of time; drops are world-anchored and wrap in a box around the camera.
- `createLightCones([{ position, direction, length, radius, flat, color, intensity }], { count, density, far })` → instanced
  additive cones for haze under lamps, headlights and searchlights; `setCone(i, cone)` moves one per frame. `createLightCone(cone)` makes one.
- `createStormSky({ radius, glow, zenith, flashColor })`, `createLightning({ seed, from, to, width, branches, jitter, color, power })` and `lightningFlash(dt)` give an
  overcast sky, a seeded bolt and its three-pulse flash.

It is a good starting point for anything instanced.
