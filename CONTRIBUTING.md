# Contributing

Thanks for wanting to help. vithree is early, so the most valuable contributions right now are:

1. **Compositions** — short films, promos, loops. They double as documentation and as regression tests.
2. **Building blocks** — character rigs, materials, transitions, instruments, camera helpers.
3. **Platform reports** — rendering is verified on macOS (Apple Silicon) and, with software GL, in CI on Linux and Windows (macOS in CI when the workflow is started by hand). Results from Windows and Linux machines with a GPU are very welcome.

Not sure where to start? The [good first issues](https://github.com/dogukanerguner/vithree/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) are small and visual: a prop, a set, an action, a template.

## Setup

```bash
npm install
npm run dev      # studio
npm test         # every check (needs Chrome); prints the time of each block and the ten slowest
npm run test:fast                # without the heavy picture checks
npm run test:node                # only the files that need no browser
npm test -- --only forest-friends,denetim   # blocks whose name contains one of these; `npm test -- --list` shows them all
npm run check-types              # types/ declares every export and every word of the vocabularies
npm run check-schemas            # docs/*.schema.json match the source and the bundled films
```

`npm run check-pack` checks that every file the documentation mentions is in the npm package.

To try your checkout as an installed package, pack it first. `npm install ../vithree` only makes a symlink to the checkout, so it hides
files that are missing from the package:

```bash
npm pack --pack-destination /tmp         # in the checkout → /tmp/vithree-<version>.tgz
mkdir /tmp/try && cd /tmp/try && npm init -y && npm install /tmp/vithree-*.tgz
npx vithree new hello --json && npx vithree info hello
```

### What CI runs where

| Job | Runs |
| --- | --- |
| linux tests 1/3, 2/3, 3/3 | every block of `npm test`, split into three parts of about equal cost (`--shard 1/3`) |
| windows tests 1/3, 2/3, 3/3 | every block of `npm test`, in three parts |
| linux, windows (macos when started by hand) | types, schemas, the studio's save endpoints, a draft render, the package installed in an empty folder, stills for the pixel comparison |
| macos, also | `npm run test:fast` (everything except the blocks marked `heavy`), a render on Metal with frames through stdin. It runs only when the workflow is started by hand (Actions → CI → Run workflow): hosted macOS runners sometimes never arrive, and the job then ends without running a step |
| windows, also | `cmd.exe`, PowerShell 5.1, Git Bash, Edge instead of Chrome, no processes or temp files left behind |

CI has no GPU, so it uses `VITHREE_GL=software`. Under software GL `amber-light`, `orbital-dawn`, `open-water` and `forest-friends`
get a smaller version of their check (one mount, smaller frames); run `npm test` on a machine with a GPU for the full one.

A new check goes into a `block('name', cost, async () => { … })` in `tests/run.js`. `cost` is about how many seconds it takes in CI and
only balances the parts. Add `{ heavy: true }` if it mounts whole films. A new `tests/*.test.js` that uses `node:test` is found by itself.

## Ground rules

- **`render(ctx)` must be pure.** No clocks, no `Math.random()`, no state carried between frames. If scrubbing backwards in the studio changes a frame, it is a bug.
- **No module-level state that survives a mount.** Mounting a composition twice in one page must give the same pixels as a fresh page. A cache at module scope that holds three.js objects (materials, geometries, textures) registers a reset with `perMount(() => cache.clear())`: three.js draws opaque objects in `material.id` order, so a material left over from an earlier mount changes the draw order. No counters or seeded generators at module scope either; create them in `setup()`. `npm test` mounts films twice and compares.
- **No binary assets in compositions under `src/`** unless they are essential and openly licensed. State the licence in the PR.
- Core helpers go in `src/core` and are exported from `src/core/index.js`; kit pieces go in `src/kit` and `src/kit/index.js`. Document every export in `docs/api.md` (at least a row under "All exports") and declare it in `types/`.
- A new action, shot, kind, set, sound, template or JSON field also goes into `docs/screenplay.schema.json` or `docs/promo.schema.json` and into the matching reference page. The two check scripts above tell you what is missing.
- Source comments are in Turkish; documentation, error messages and on-screen text are in English.
- Before opening a PR, render stills of what you changed: `npm run still <composition> -- --frame a,b,c`.

## Reporting a rendering problem

Include the output of `npm run render <composition> -- --debug --frames 0-59`, your OS, GPU and Chrome version.
