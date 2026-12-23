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

## A landscape in one call

```js
import { createLandscape, terrainHeight } from 'vithree/kit';

const land = createLandscape({ renderer, aspect });      // terrain, lake, physical sky, forest, clouds, sun with shadows
scene = land.scene;

// inside render: time in seconds, day 0 → 1 from sunrise to morning, and the point shadows should centre on
land.update(time, day, focusPoint);
terrainHeight(x, z);                                     // stand anything on the ground; water level is y = 0
```

`src/compositions/first-light.js` flies a camera through it; `src/compositions/fox-run.js` puts a rigged animal in it
and follows it with three cameras.

## More procedural scenes

`src/compositions/after-dark.js` builds a night city without assets: one `InstancedMesh` for every building, windows
drawn in the fragment shader from world position, a `Reflector` with a custom wet-asphalt shader, and traffic whose
position depends only on time. It is a good starting point for anything instanced.
