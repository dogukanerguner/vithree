// Komutların yardımı: `vithree --help` hepsini birer satırla, `vithree <komut> --help` o komutu seçenekleri ve bir örnekle yazar.
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const FILM = '<film>   the name of a file in films/ without .json, or the id of a composition (all of them: vithree list)';
/** komut → { use: kullanım satırları, does: ne yapar, options: [[bayrak, açıklama]], example: [komutlar], more: ek satırlar } */
export const HELP = {
  new: {
    use: ['new <name> [--format reel]', 'new <name> --template <template> [--format wide|square|portrait|reel]', 'new <name> --template website-launch|saas-demo|app-launch|changelog --from <url> [capture options]', 'new <name> --code | --blank'],
    does: 'Create a film to start from. The file is named after <name>: "My Film" becomes films/my-film.json.',
    options: [['(none)', 'a cartoon as a screenplay in films/<name>.json, no code (--json says the same)'], ['--template <t>', 'an ad in films/<name>.json, from one of: {templates}'], ['--format <f>', 'one format instead of those of the template'], ['--from <url>', 'with one of the four launch templates: fill it with pictures, colours and words of your own site or app'], ['--blank', 'an empty three.js composition in JavaScript'], ['--code', 'a screenplay written in JavaScript']],
    example: ['new hello', 'new launch --template product-launch --format reel'],
  },
  list: { use: ['list [--json]'], does: 'Every film, template and composition: id, kind, size and length. Files with a mistake are listed at the end with their error.', options: [['--json', 'the same as data']], example: ['list'] },
  info: { use: ['info <film> [--json]', 'info <film> --fix', 'info <film> --captions [srt|vtt|both] [--out <file>]'], does: 'Length, size and the timeline: step by step for a screenplay, scene by scene for an ad, with frame ranges. Also the quickest check for mistakes in the file.', options: [['--json', 'the same as data'], ['--fix', 'write short forms out in full in the film file ("mia": "Hi!" becomes "mia": ["say", "Hi!"])'], ['--captions [srt|vtt|both]', 'write the captions file (out/<film>.srt) without rendering']], example: ['info launch'] },
  still: { use: ['still <film> [--frame <n[,n,…]>] [--out <file>] [--scale 1] [--stall 180]'], does: 'Draw single frames as PNG files.', options: [['--frame 30,90', 'which frames (without it, one from the middle of the film; films fade in: frame 0 is black)'], ['--debug', 'print where the set-up time went (world, cast, shots)'], ['--no-cache', 'build everything again instead of reading the build cache'], ['--out "out/x-%d.png"', '%d becomes the frame number (default out/<film>-%d.png)'], ['--scale 0.5', 'half size'], ['--format reel', 'the version of that size, if the film lists it in "formats" (the same as still <film>-reel; also for sheet, lint, render and info)']], example: ['still launch --frame 30,90,180'] },
  sheet: { use: ['sheet <film…> [--every 1] [--cols 6] [--width 480] [--out <file>]'], does: 'The whole film in one picture: one frame per second, each cell labelled with its time, frame and step or scene.', options: [['--every 0.5', 'seconds between two cells'], ['--cols 6', 'cells per row'], ['--width 480', 'width of a cell in pixels'], ['--no-labels', 'the bare frames'], ['--out <file>', 'default out/<film>-sheet.png (%s is the film’s name when there are several)']], example: ['sheet launch --every 0.5'] },
  lint: { use: ['lint <film…> [--json] [--every 1] [--scale 0.5] [--strict] [--motion] [--stall 180]'], does: 'Look for problems: burnt or dark pictures, hidden or cropped faces, motion that pops, slides or jerks, text that is unreadable, overlapping or off the safe area, cut lines, dead air. Exits with 1 when there is an error.', options: [['--strict', 'warnings also exit with 1'], ['--every 0.5', 'look at more frames'], ['--motion', 'draw every frame for flicker, and save 12 consecutive frames per motion problem in out/<film>-motion/'], ['--json', 'the findings as data']], example: ['lint launch'] },
  render: {
    use: ['render <film> [--out <file>] [--scale 1] [--as mp4|webm|mov|gif] [--motion-blur [8]] [--shutter 180] [--frames a-b] [--crf 19] [--preset faster] [--encoder hardware] [--concurrency 4] [--stall 180] [--loudness -14|off] [--debug]', 'render <film> <film…> | render <film> --format all', 'render <film> --set name=Ada | --data people.csv [--jobs 3] [--resume]', 'render <film> --changed', 'render <film> --splice [<file>] --frames a-b[,c-d]'],
    does: 'Make the video (default out/<film>.mp4).',
    options: [['--scale 0.5', 'a quick half-size draft'], ['--stall 180', 'stop when no frame arrives for this many seconds (a tab that hangs); 0 waits for ever. A tab that dies is replaced by itself'], ['--format all', 'every format of the film, one after the other (name, name-reel, name-square); several films in one command work the same way'], ['--changed', 'find the frames that differ from the last --changed render and replace only those'], ['--encoder hardware', 'encode the mp4 on the graphics card: much faster at full size, a little less quality for the same size'], ['--splice [file]', 'render only --frames again and put them into the existing file; the rest is copied, not re-encoded'], ['--as webm', 'the kind of file, also read from the end of --out: mp4 (H.264), webm (VP9 and Opus), mov (ProRes 422 HQ, for editing), gif (no sound, 15 fps, 720 wide unless --scale or --fps says otherwise). A composition with alpha: true keeps its transparent background in webm (the default for it) and mov (ProRes 4444)'], ['--motion-blur [8]', 'blur what moves: draws that many moments per frame (2 to 32) and averages those inside the shutter angle (--shutter, 180 by default); the render takes that many times longer'], ['--frames a-b', 'only this range (without sound); past the end of the film it stops at the last frame'], ['--crf, --preset', 'x264 quality (lower crf is better) and speed (faster by default; medium or slow for a little more quality)'], ['--debug', 'print where the time went'], ['--set name=value', 'fill a {{name}} place of the film (repeat it; --vars one.json for several); still, sheet, lint and info take it too'], ['--data people.csv', 'one video per row of a CSV file or a JSON list: out/<film>-<name>.mp4; columns fill the {{places}} (lint and still take it too: check or preview every row)'], ['--jobs 3', 'with --data, --format all or several films: make that many videos at the same time (short videos gain most)'], ['--resume', 'with --data, --format all or several films: skip the videos that were already made from the same film, values and options and are still there; after a stop or a failed row only the rest is made'], ['--captions [srt|vtt|both]', 'also write the spoken lines as a captions file next to the video (out/<film>.srt): the file platforms ask for; "subtitles": false in the film keeps them out of the picture'], ['--subtitles off', 'draw the film without its subtitles, for a clean picture to cut into another film (the lines are still spoken; "subtitles": false in the film does the same for every render)'], ['--no-cache', 'build everything again instead of reading the build cache']],
    more: ['VITHREE_GL=software renders without a GPU · VITHREE_FEED=stdin pipes frames to ffmpeg through stdin instead of a local TCP socket'],
    example: ['render launch --scale 0.5', 'render launch'],
  },
  audio: { use: ['audio <film…> [--out "out/%s.wav"] [--stem music|voice|sfx|all] [--loudness -14|off]', 'audio <film…> --report [folder]'], does: 'The soundtrack alone, as it goes into the mp4; or a measured report of it.', options: [['--report', 'loudness, balance, stereo, clicks, holes, ringing, pumping, the ending, and every spoken line against the music under it (MASKED means the music covers it)'], ['--stem <s>', 'one channel, raw'], ['--loudness <n>', 'LUFS, or off']], example: ['audio hello --report'] },
  voice: { use: ['voice <film> [--provider elevenlabs|say] [--only e1,pip-3] [--force] [--list]', 'voice import <folder> --film <film> [--only e1,pip-3]'], does: 'Record the dialogue with a text-to-speech voice, or use recordings made elsewhere (files named after line ids, or an index.json).', options: [['--list', 'the lines, their ids and which are recorded'], ['--only <ids>', 'just these lines'], ['--force', 'record again']], example: ['voice hello --list', 'voice import takes --film hello'] },
  tempo: { use: ['tempo <audio file>'], does: 'Measure the BPM and the first beat of a track, ready to paste into "music".', example: ['tempo films/music/track.mp3'] },
  capture: { use: ['capture <url> [--out films/assets/<name>] [--device desktop|laptop|tablet|phone] [--dark] [--scroll] [--full] [--selector <css>] [--click <css|text=…>] [--type <css=text>] [--wait <ms|css>] [--hide <css>] [--palette]'], does: 'Take sharp pictures of your own site or app for an ad, and print the JSON to paste. Only the address you give is opened. `vithree capture` alone explains every option.', example: ['capture http://localhost:3000 --scroll --palette', 'capture http://localhost:3000/app --device laptop --click "text=New" --click "text=Save"'] },
  dev: { use: ['dev [--open false]'], does: 'Open the studio: preview, timeline and editor in the browser.', options: [['--open false', 'only print the address']], example: ['dev'] },
};

/** Bir projede yeni filmin ardından yapılacaklar: döngünün tamamı. run: "npm run" ya da "npx vithree"; dash: npm'in ayırdığı "--". */
export function nextSteps(name, { run, root, project }) {
  const dash = run === 'npm run' ? ' --' : '', guide = root === project ? 'AGENTS.md' : 'node_modules/vithree/AGENTS.md';
  const rows = [[`info ${name}`, 'what happens when, and any mistake in the file'], [`still ${name}${dash} --frame 30,90`, 'look at frames'], [`sheet ${name}`, 'the whole film in one picture'], [`lint ${name}`, 'what you missed'], [`render ${name}`, `the video: out/${name}.mp4`]];
  const w = Math.max(...rows.map(([c]) => c.length)) + 3;
  return `${rows.map(([c, what]) => `  ${run} ${c.padEnd(w)}${what}`).join('\n')}\n\n  ${run} ${'dev'.padEnd(w)}preview and edit in the studio\n  Guide: ${guide}\n`;
}

const templates = (root) => readdirSync(resolve(root, 'templates')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).join(', ');
/** Bir komutun yardımı. */
export function helpFor(cmd, root) {
  const H = HELP[cmd], w = Math.max(0, ...(H.options ?? []).map(([o]) => o.length)) + 2;
  return [
    H.does, '', 'Usage:', ...H.use.map((u) => `  vithree ${u}`),
    ...(H.use.some((u) => /<film/.test(u)) ? ['', `  ${FILM}`] : []),
    ...(H.options?.length ? ['', 'Options:', ...H.options.map(([o, d]) => `  ${o.padEnd(w)}${d.replace('{templates}', () => templates(root))}`)] : []),
    ...(H.more ? ['', ...H.more] : []),
    '', H.example.length > 1 ? 'Examples:' : 'Example:', ...H.example.map((e) => `  npx vithree ${e}`),
  ].join('\n');
}
/** Bütün komutlar. */
export function helpAll({ root, project }) {
  const w = Math.max(...Object.keys(HELP).map((c) => c.length)) + 3;
  return `Usage: vithree <command>\n\n${Object.entries(HELP).map(([c, H]) => `  ${c.padEnd(w)}${H.does.split(/(?<=[^.]\.) /)[0]}`).join('\n')}\n\n  vithree <command> --help   its options and an example\n  Guide: ${root === project ? 'AGENTS.md' : 'node_modules/vithree/AGENTS.md'}`;
}
