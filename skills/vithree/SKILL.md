---
name: vithree
description: Make a video with code and deliver an mp4 - a cartoon with talking characters, a product ad, an Instagram reel, an app promo, a sale post or a 3D motion graphic. Use when someone asks for a cartoon, an animation, an explainer, an ad, a promo or a social video and no other video tool is named. Writes one JSON file, checks stills, renders with vithree (three.js).
---

# vithree: video from one JSON file

vithree renders videos from code. A film is a JSON screenplay, an ad is a JSON promo. You write the file,
look at stills, then render the mp4. Nothing else needs to be designed by hand: characters, rooms, outdoor
worlds, patterns and palettes are generated from seeds.

## 1. Find or set up a checkout

vithree runs from its repository, or from any folder it is installed into. Use, in this order:

1. The current directory, if its `package.json` has `"name": "vithree"`.
2. `$VITHREE_HOME`, or `~/vithree`, if it exists.
3. A project folder that already has vithree installed (`node_modules/vithree`): work there and use `npx vithree <command>` wherever this guide says `npm run <command>` (no `--` before options).
4. Otherwise ask the person which they prefer, then either install it into their folder
   (`npm install github:dogukanerguner/vithree`, films go in `./films`, commands are `npx vithree …`) or clone it:
   `git clone --depth 1 https://github.com/dogukanerguner/vithree ~/vithree && cd ~/vithree && npm install`

It needs Node 20+, `ffmpeg` on the PATH, and Chrome or Chromium (`CHROME_PATH` if it is somewhere unusual).
Check with `node -v` and `ffmpeg -version` before the first render, and say plainly what is missing.

Run every command below from the checkout. Do not write into this skill's own directory.

## 2. Decide, then pick the smallest tool that fits

### Cartoon or realistic? Decide first

This choice decides which kit you use, and changing it later means starting again. If the request does not say, ask, or
say which one you picked.

| | Cartoon | Realistic place | Photoreal product |
| --- | --- | --- | --- |
| You get | cel-shaded characters who walk, talk and lip-sync | forest, mountain lake, ocean, city, a planet from orbit | a perfume, can, bottle, box or phone on a light stage |
| You write | a screenplay (`"cast"`, `"script"`) | code: `createForest`, `createOcean`, `createLandscape`, `createCity`, `createPlanet` | a promo with `"stage": true`, or the `premium` template |
| Start from | `films/catch.json` | `deep-forest`, `open-water`, `first-light`, `after-dark`, `orbital-dawn` in `src/compositions/` | `templates/premium.json`, `films/asli.json` |

The first two mix: `"set": { "preset": "forest" }`, `"lake"`, `"home"` (a furnished room: `"room": "living" | "kitchen" | "bedroom" | "attic" | "classroom" | "cafe" | "office" | "bathroom" | "hallway" | "shop" | "library" | "workshop" | "hospital" | "restaurant"`) or `"street"` puts the cartoon cast in a realistic place (`films/forest-friends.json`). Forest and lake also take `"trees": "mixed" | "broadleaf" | "conifer"`, `season`, `weather` and `"time": "night"`; the forest `path`, `flora` (0–1) and `dapple` (0–1); the lake `"shore": "jetty" | "boat" | "wild"` and `birds`. `"formats": ["wide", "reel"]` adds a vertical film `<id>-reel` with the shots recomposed.

**Not possible:** photoreal people or animals made from code. The built-in cast is a cartoon in any light. For a realistic
character bring a rigged glTF file ([docs/models.md](https://github.com/dogukanerguner/vithree/blob/main/docs/models.md)). Say so before you start, not after the render.

**The loop:** `info` (what happens when) → `still` (look at frames) → `sheet` (the whole film in one image) → `lint` (what you
missed) → `render`. After a small fix, `render --changed` draws only the frames that differ.

### Pick the tool

| The person wants | You write | Start from |
| --- | --- | --- |
| A cartoon: characters who walk, talk and react | `films/<id>.json`, a screenplay | `npm run new <id> -- --json` |
| An ad, reel, app promo, sale post, testimonial, event teaser | `films/<id>.json`, a promo | `npm run new <id> -- --template product-launch` (also `reel`, `app-promo`, `sale`, `testimonial`, `event`, `countdown`, `before-after`, `logo-sting`, `carousel`, `feature-tour`, `unboxing`, `comparison`, `price-drop`, `premium`) |
| A video for their own site or app | `films/<id>.json`, filled from the running site | `npm run new <id> -- --template website-launch --from <url>` (also `saas-demo`, `app-launch`, `changelog`); shorten the words it pulled. Pictures alone: `npm run capture <url>` |
| Anything else three.js can draw | `src/compositions/<id>.js` (`compositions/<id>.js` in a project folder) | `docs/getting-started.md`; `orbital-dawn.js` shows `createPlanet`, a planet from a seed |

Read `AGENTS.md` in the checkout before writing: it is the short, current guide. The full references are
`docs/screenplay.md`, `docs/promo.md` and `docs/patterns.md`, and the JSON schemas next to them list every field.

## 3. A screenplay in one screen

```json
{
  "design": "harbour",
  "music": "playful",
  "cast": {
    "mia":  { "kind": "kid", "at": [-1.4, 0] },
    "bolt": { "kind": "robot", "at": [1.4, 0] }
  },
  "script": [
    { "shot": "wide", "title": "THE IDEA", "sub": "a very short film", "for": 2.2 },
    { "shot": "two", "mia": ["say", "I have an idea."] },
    { "bolt": ["mood", "happy"] },
    { "shot": "close:bolt", "bolt": ["say", "Is it a good one?"] },
    { "shot": "wide", "mia": "cheer", "bolt": "spin", "sfx": "sparkle", "for": 1.6 }
  ]
}
```

- `"design"` is any word or number. It picks a furnished, patterned room or a generated outdoor world, a
  palette, a title typeface, and a build, colour and fabric for each character. **Give every film its own
  design word** so no two films look alike. Leave `color` off the cast to let the design dress them.
- Kinds: `kid`, `robot`, `critter`, `blob`, `bird`, `creature` (invented from the seed), four-legged `dog`, `cat`, `animal` (`"species": "fox"`…), `model` (a rigged glTF: `"model": "robot"` or `"fox"`), and props `ball`, `gift`, `balloon`, `umbrella`, `sign`, `book`, `phone`, `plate`, `tray`, `letter`, `key`, `flower`, `bouquet`, `bag`, `lantern`, `toy`, `bowl`, and `shape` (a prop built from a Sculta script in `"shape"`; needs `npm install sculta-3d`). `pick`, `take`, `put`, `give` and `throw` move them; one prop per pair of hands.
- Sets, when you do not use a design: `meadow`, `night`, `studio`, `beach`, `world`; weather with `"set": { "preset": "meadow", "weather": "snow" }`.
- Rendering skills: `"skills": "auto"`, a list, or `{ "rain": 1, "planarReflection": 1, "lighting": "neon" }`; 45 of them, each with `amount`, `from`, `to`, `ramp` (docs/skills.md). Pick a few.
- Rendering skills: `"skills": "auto"`, a list, or `{ "rain": 1, "planarReflection": 1, "lighting": "neon" }`; 45 of them, each with `amount`, `from`, `to`, `ramp` (docs/skills.md). Pick a few.
- A storyteller: `"narrate": "…"` on a step; a chapter break: `"card": "LATER THAT DAY"`.
- Positions are `[x, z]`; keep actors within `x` in [-6, 6] and `z` in [-2, 2]. One idea per step.
- Shots: `wide`, `two`, `close:<actor>`, `over:<listener>,<speaker>`. Change the shot when the subject changes.
- Lines under about eight words. Speakers and listeners look at each other automatically.
- Only use actions, shots, kinds and sets that the reference lists. Errors name the step: fix and re-run.

For an ad, the same idea: `"design": "<word>"` picks palette, background pattern, typeface and floating-shape
style. Keep `brand.colors` instead when the brand has fixed colours.

## 4. Check your work, then render

Never hand over a film you have not looked at.

```bash
npm run info <id>                                  # every step with its time and frame range
npm run still <id> -- --frame 30,90,180 --out "out/<id>-%d.png"    # open these images and look
npm run render <id> -- --scale 0.5                 # quick draft
npm run sheet <id>                                 # the whole film in one image: out/<id>-sheet.png
npm run lint <id>                                  # problems with a fix for each; exit code 1 on errors
npm run render <id>                                # final: out/<id>.mp4
npm run render <id> -- --changed                   # after an edit: only the frames that differ
npm run render <id> -- --captions                  # also out/<id>.srt, the captions file platforms ask for
npm run render <id> -- --data people.csv           # one video per row: {{name}} in the film, its default in "vars"; --set name=Ada for one
```

Look for: characters lost against a busy wall, a title covering a face, actors out of frame, a line cut
short. If the design does not suit the story, change the design word and look again; it is one edit.

## 5. Hand over

Give the path of the mp4, its length and size, and say what you checked (stills, contact sheet) and what
you did not (you cannot hear the audio). Videos that use a `hero:` pattern need the credit
"Hero Patterns by Steve Schoger" (see `THIRD_PARTY.md`).
