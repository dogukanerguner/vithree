# Contributing

Thanks for wanting to help. vithree is early, so the most valuable contributions right now are:

1. **Compositions** — short films, promos, loops. They double as documentation and as regression tests.
2. **Building blocks** — character rigs, materials, transitions, instruments, camera helpers.
3. **Platform reports** — rendering is verified on macOS (Apple Silicon) and in Linux CI with software GL. Results from Windows and from Linux machines with a GPU are very welcome.

Not sure where to start? The [good first issues](https://github.com/dogukanerguner/vithree/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) are small and visual: a prop, a set, an action, a template.

## Setup

```bash
npm install
npm run dev      # studio
npm test         # seek-accuracy and determinism checks (needs Chrome)
```

## Ground rules

- **`render(ctx)` must be pure.** No clocks, no `Math.random()`, no state carried between frames. If scrubbing backwards in the studio changes a frame, it is a bug.
- **No binary assets in compositions under `src/`** unless they are essential and openly licensed. State the licence in the PR.
- Core helpers go in `src/core` and are exported from `src/core/index.js`; document them in `docs/api.md`.
- Before opening a PR, render stills of what you changed: `npm run still <composition> -- --frame a,b,c`.

## Reporting a rendering problem

Include the output of `npm run render <composition> -- --debug --frames 0-59`, your OS, GPU and Chrome version.
