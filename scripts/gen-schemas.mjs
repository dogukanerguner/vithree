// Generates docs/screenplay.schema.json and docs/promo.schema.json. node gen-schemas.mjs <repo>
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SKILLS, SKILL_IDS, SKILL_COMMON } from '../src/kit/skills/catalog.js';

const repo = process.argv[2];
const DRAFT = 'https://json-schema.org/draft/2020-12/schema';
const str = (description) => ({ type: 'string', ...(description && { description }) });
const num = (description) => ({ type: 'number', ...(description && { description }) });
const bool = (description) => ({ type: 'boolean', ...(description && { description }) });
const color = (description) => ({ type: 'string', description: description ?? 'A CSS colour, e.g. "#ff6a13".' });
const seed = (description) => ({ type: ['string', 'number'], ...(description && { description }) });

// ── Vocabularies (checked against the source by scripts/check-schemas.mjs) ──
const ACTIONS = ['say', 'walk', 'run', 'look', 'mood', 'jump', 'hop', 'wave', 'nod', 'shake', 'bow', 'spin', 'cheer', 'surprise', 'sad', 'dance', 'emote', 'show', 'hide', 'hold', 'carry', 'give', 'take', 'pick', 'put', 'drop', 'throw', 'sit', 'stand', 'point', 'hug', 'sleep', 'pause', 'clap', 'laugh', 'think', 'shrug', 'fall', 'shiver', 'facepalm', 'eat', 'whisper', 'yawn', 'stretch', 'drink', 'sound', 'bark', 'meow', 'purr', 'growl', 'moo', 'oink', 'squeak', 'baa', 'chirp', 'door', 'open', 'close', 'follow', 'pat'];
const CRIES = ['bark', 'oink', 'squeak', 'chirp', 'meow', 'moo', 'baa', 'purr', 'growl'];
const NEEDS_ARG = ['say', 'whisper', 'walk', 'run', 'mood', 'hold', 'carry', 'give', 'take', 'pick', 'put', 'drop', 'throw', 'hug', 'door', 'open', 'close', 'follow', 'pat'];
const GAITS = ['bouncy', 'skip', 'shuffle', 'tired', 'sneak', 'march', 'stomp'];
const SHOTS = ['wide', 'high', 'two', 'full', 'medium', 'close', 'low', 'over', 'track'];
const SFX = ['sparkle', 'pop', 'impact', 'whoosh', 'thud', 'boing', 'step', 'clap', 'slide', 'bark', 'meow', 'purr', 'growl', 'moo', 'oink', 'squeak', 'baa', 'chirp', 'munch', 'door', 'shut', 'fridge'];
const VIA = ['fade', 'glitch', 'zoom', 'whip'];
const MOODS = ['normal', 'happy', 'sad', 'wow', 'angry', 'scared', 'sleepy', 'shy', 'proud', 'disgusted', 'curious'];
const SEATS = ['stool', 'chair', 'log', 'rock'], ROOM_SEATS = ['sofa', 'armchair', 'bench', 'bed'];
const MUSIC = ['playful', 'gentle', 'upbeat', 'sad', 'tense', 'cinematic', 'lofi', 'corporate', 'electronic'];
const WAVES = ['sine', 'triangle', 'square', 'sawtooth'];
const SETS = ['meadow', 'night', 'studio', 'starry-night', 'great-wave', 'composition', 'gold-leaf', 'water-lilies', 'world', 'beach', 'forest', 'lake', 'home', 'street'];
const ROOMS = ['living', 'kitchen', 'bedroom', 'attic', 'classroom', 'cafe', 'office', 'bathroom', 'hallway', 'shop', 'library', 'workshop', 'hospital', 'restaurant'];
const SUBTITLE_POSITIONS = ['bottom', 'top', 'middle'];
const LOOKS = ['starry-night', 'great-wave', 'composition', 'gold-leaf', 'water-lilies'];
const CUTOUT_FACES = ['right', 'left', 'front'];
const KINDS = ['robot', 'critter', 'blob', 'kid', 'bird', 'creature', 'person', 'dog', 'cat', 'animal', 'model', 'cutout', 'ball', 'gift', 'balloon', 'umbrella', 'sign', 'apple', 'carrot', 'bone', 'fish', 'cake', 'cup', 'book', 'phone', 'plate', 'tray', 'letter', 'key', 'flower', 'bouquet', 'bag', 'lantern', 'toy', 'bowl', 'shape'];
// İnsan (kind: person): src/kit/person.js
const PERSON = {
  age: ['toddler', 'child', 'teen', 'adult', 'elder'], build: ['thin', 'slim', 'average', 'sturdy', 'heavy', 'large'],
  stance: ['crossed', 'hips', 'clasped', 'behind'], beard: ['stubble', 'moustache', 'goatee', 'short', 'full', 'long'], aid: ['cane', 'wheelchair'], apron: ['bib', 'waist'],
  hair: ['bald', 'buzz', 'short', 'crop', 'spiky', 'bob', 'long', 'wavy', 'ponytail', 'bun', 'braids', 'braid', 'curly', 'afro'],
  top: ['tshirt', 'shirt', 'sweater', 'turtleneck', 'hoodie', 'polo', 'uniform'], coat: ['coat', 'parka', 'puffer', 'raincoat'], bottom: ['trousers', 'jeans', 'shorts', 'leggings', 'skirt'],
  dress: ['short', 'knee', 'midi', 'long'], shoes: ['sneakers', 'boots', 'shoes', 'slippers', 'sandals', 'wellies', 'barefoot'], fabric: ['cotton', 'knit', 'denim', 'wool', 'puffer', 'leather', 'fleece', 'vinyl'],
  nose: ['normal', 'small', 'big', 'long'], lips: ['normal', 'thin', 'full'], brows: ['normal', 'thin', 'thick', 'none'],
};
const BREEDS = ['retriever', 'shepherd', 'beagle', 'husky', 'corgi', 'dalmatian', 'tabby', 'ginger', 'tuxedo', 'siamese', 'calico', 'black', 'persian'];
const SPECIES = ['fox', 'bunny', 'pig', 'sheep', 'bear', 'cow', 'mouse', 'deer'];
const MODELS = ['robot', 'fox'];
const TYPEFACES = ['inter', 'bebas', 'anton', 'archivo', 'dm-serif', 'abril', 'righteous', 'fredoka', 'baloo', 'grotesk', 'syne', 'unbounded', 'bungee', 'pacifico', 'lilita', 'rubik', 'oswald', 'caveat', 'pixel', 'slab', 'playfair', 'fraunces', 'cinzel', 'cormorant', 'zen'];
const FURNITURE = ['plant', 'lamp', 'shelf', 'sofa', 'table', 'blocks', 'stool'];
const WALLART = ['frames', 'window', 'clock', 'bunting', 'shelfWall', 'mirror'];
const FLORA = ['round', 'pine', 'palm', 'cypress', 'cube', 'birch', 'bare', 'shroom', 'cactus', 'crystal'];
const COVER = ['flower', 'rock', 'tuft', 'bush', 'mushroom', 'stump', 'shell', 'starfish', 'pebble', 'castle'];
const CLIMATES = ['grass', 'teal', 'sand', 'snow', 'autumn', 'candy', 'moss', 'lava', 'lilac'];
const TIMES = ['day', 'dusk', 'night', 'dawn'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const FOREST_TREES = ['mixed', 'broadleaf', 'conifer'];
const LAKE_SHORES = ['jetty', 'boat', 'wild'];
const HORIZONS = ['hills', 'mountains', 'dunes', 'mesas', 'none'];
const WEATHER = ['rain', 'snow', 'leaves', 'petals'];
const SET_PROPS = ['tree', 'rock', 'mushroom', 'flower', 'bush'];
const TEMPLATES = ['product-launch', 'reel', 'app-promo', 'testimonial', 'event', 'sale', 'countdown', 'before-after', 'logo-sting', 'carousel', 'feature-tour', 'unboxing', 'comparison', 'price-drop', 'premium', 'website-launch', 'saas-demo', 'app-launch', 'changelog'];
const SCENE_TYPES = ['hero', 'feature', 'text', 'stat', 'quote', 'cta', 'countdown', 'compare', 'logo', 'slide', 'step', 'unbox', 'versus', 'price', 'detail', 'splash', 'spray', 'pour', 'reveal', 'demo', 'release'];
const ENTERS = ['wave', 'rise', 'slide', 'wipe', 'mask-reveal', 'type', 'scale-pop', 'blur-in', 'split-letters', 'glitch', 'kinetic'], LOGO_MOVES = ['draw', 'pop', 'spin', 'assemble', 'shine'], GARNISHES = ['orange', 'lemon', 'lime', 'grapefruit', 'mint', 'straw', 'berries'], CITRUS_CUTS = ['wheel', 'slice'], PRINTS = ['white', 'gold', 'etched'];
const FORMATS = ['wide', 'square', 'portrait', 'reel', 'story'];
const DEVICES = ['phone', 'tablet', 'laptop', 'desktop', 'browser'];
const SCREEN_TRANSITIONS = ['push', 'fade', 'swap'];
const BADGES = ['phone', 'tablet', 'desktop', 'web'];
const EASES = ['linear', 'inQuad', 'outQuad', 'inOutQuad', 'inCubic', 'outCubic', 'inOutCubic', 'inQuart', 'outQuart', 'inExpo', 'outExpo', 'inOutExpo', 'inOutSine', 'outBack', 'outElastic'];
const PRODUCTS = ['can', 'bottle', 'box', 'phone', 'watch', 'speaker', 'image', 'video', 'model', 'perfume', 'tumbler', 'jar', 'flacon', 'lipstick', 'serum', 'wine', 'coffee', 'earbuds', 'laptop', 'browser', 'desktop', 'tablet'];
const STAGE_RIGS = ['softbox', 'strips', 'bright'];
const STAGE_FLOORS = ['gloss', 'wet', 'seamless'];
const STAGE_GRADES = ['neutral', 'warm', 'cool', 'rich', 'mono'];
const CAP_METALS = ['gold', 'silver', 'rose', 'copper', 'steel', 'black'];
const SHAPE_FAMILY = ['mixed', 'balls', 'rings', 'gems', 'soft', 'blocks', 'sharp', 'loops', 'toys', 'gradient', 'glass', 'lines', 'paper'];
const SHAPE_FINISH = ['glossy', 'matte', 'metal', 'candy'];

const typefaceText = `One of ${TYPEFACES.join(', ')}; or any other word or number as a seed that picks one.`;

// ── Shared: pattern ──
const pattern = {
  description: 'A seamless pattern. A name ("kilim", "hero:topography", "geo:hexagons", "icon:star,heart"), a number (a seed that picks everything), or an object. See docs/patterns.md.',
  oneOf: [
    { type: 'string' },
    { type: 'number' },
    {
      type: 'object',
      properties: {
        use: seed('"<family>:<name>" or a bare name. Families: make (built-in generators), hero (Hero Patterns), geo (GeoPattern), icon (Phosphor icons, comma-separated). A number is a seed that picks everything.'),
        seed: seed('Another seed, another variation of the same pattern.'),
        colors: { type: 'array', items: { type: 'string' }, description: '[background, colour, colour, …]' },
        palette: seed('"chromotome:<name>", "nice:<index>", "wada:<index>", "riso:<seed>" or a number.'),
        background: color('Background colour; overrides the first of `colors` or the palette background.'),
        contrast: num('0…1: how far the colours stand out from the background.'),
        scale: num('Width of one tile in scene units.'),
        n: num('Motifs across one tile.'),
        rows: num('Rows per tile, for generators that have them (chevron, bricks, basket, waves).'),
        size: num('Texture size in pixels (default 1024).'),
        opacity: num('hero and geo families: strength of the printed motif.'),
        text: str('geo family: the text the pattern is generated from (default: the seed).'),
        weight: { enum: ['fill', 'regular', 'duotone'], description: 'icon family: icon weight.' },
        layout: { enum: ['grid', 'brick', 'toss'], description: 'icon family: how the icons are laid out.' },
        rotate: num('icon family: rotation in degrees (grid and brick layouts).'),
        fill: num('icon family: icon size as a fraction of its cell.'),
      },
    },
  ],
};

// ── Shared: subtitles, exposure ──
const textExtra = (fields, text) => ({
  description: text,
  oneOf: [{ type: 'boolean' }, { type: 'string', description: 'A CSS colour.' }, { type: 'object', properties: fields, additionalProperties: false }],
});
const subtitlesLook = {
  description: 'false hides the subtitles (default true). An object restyles them; long lines wrap, and very long ones are shown in pages that follow the speech.',
  oneOf: [
    { type: 'boolean' },
    {
      type: 'object',
      properties: {
        box: bool('The pill behind the text (default true). false: no pill; the text gets a thin stroke and a soft shadow unless you set them.'),
        speaker: bool("The speaker's name before the line (default true)."),
        maxLines: { type: 'integer', minimum: 1, maximum: 4, description: 'Wrap long lines into at most this many rows (default 2). A line that needs more is shown in pages.' },
        size: { type: 'number', minimum: 0.4, maximum: 3, description: '1 is the default size.' },
        position: { description: '"bottom" (default), "top", "middle", or a height from -1 (bottom edge) to 1 (top edge).', oneOf: [{ enum: SUBTITLE_POSITIONS }, { type: 'number', minimum: -1, maximum: 1 }] },
        font: str('A typeface by name ("bebas", "fredoka"; see docs/patterns.md) or a CSS font with a pixel size ("700 60px Inter").'),
        color: color('Text colour.'),
        background: color('Colour of the pill, e.g. "rgba(0, 0, 0, 0.8)".'),
        stroke: textExtra({ color: color(), width: num('In em (default 0.09).') }, 'An outline around the letters: true, a colour, or { color, width }.'),
        shadow: textExtra({ color: color(), blur: num('In em (default 0.14).'), x: num('In em.'), y: num('In em (default 0.05).') }, 'A shadow under the letters: true, a colour, or { color, blur, x, y }.'),
        uppercase: { description: 'Capital letters. A language code picks its rules: "tr" turns i into İ.', type: ['boolean', 'string'] },
      },
      additionalProperties: false,
    },
  ],
};
const SKILL_TYPES = { n: { type: 'number' }, s: { type: 'string' }, c: { type: 'string' }, b: { type: 'boolean' }, p: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 3 }, l: { type: 'array' }, o: { type: ['string', 'array'] }, m: { type: ['string', 'array', 'object'] } };
const skillType = (t) => (Array.isArray(t) ? { enum: t } : SKILL_TYPES[t]);
const skillsField = {
  description: 'Rendering skills (docs/skills.md): "auto" turns on the ones that suit any set, "all" every one, a list picks some, and an object gives each its options.',
  oneOf: [
    { type: 'boolean' },
    { enum: ['auto', 'all', ...SKILL_IDS] },
    { type: 'array', items: { enum: SKILL_IDS } },
    { type: 'object', properties: Object.fromEntries(SKILLS.map((s) => [s.id, { description: `${s.label}: ${s.about}. A plain value sets "${s.main}".`, oneOf: [{ type: 'boolean' }, ...(typeof s.options[s.main] === 'string' && ['p', 'l', 'm', 'o'].includes(s.options[s.main]) ? [] : [skillType(s.options[s.main])]), { type: 'object', properties: { ...Object.fromEntries(Object.entries(s.options).map(([k, t]) => [k, skillType(t)])), ...Object.fromEntries(Object.keys(SKILL_COMMON).map((k) => [k, k === 'from' || k === 'to' ? { type: ['number', 'string'], description: 'Seconds, or the "mark" of a step.' } : { type: 'number' }])) }, additionalProperties: false }] }])), additionalProperties: false },
  ],
};
const exposure = {
  description: 'Brightness of the picture. "auto" measures the film and keeps it neither burnt nor murky; a number is a fixed gain (0.5 is half as bright, 1 changes nothing); an object tunes auto. Titles and subtitles keep their colours.',
  oneOf: [
    { const: 'auto' },
    { type: 'number', exclusiveMinimum: 0, maximum: 16 },
    { type: 'object', properties: { auto: bool('false turns it off.'), target: num('Mean brightness to aim for, 0…1 (default 0.42).'), min: num('Smallest gain (default 0.25).'), max: num('Largest gain (default 2). 1 only ever darkens: use it to keep night scenes dark.'), speed: num('How quickly exposure may change (default 1: it is measured once a second).') }, additionalProperties: false },
  ],
};

// ── Screenplay ──
// Bir repliğin kimliği ve işlenmesi (say, whisper, narrate): sentetik sese de kayda da uygulanır.
const takeFields = {
  id: str('A stable name for the line: letters, digits, "-", "_", ".". Its recording is found by this id even after the text is edited. Without one the line gets an id such as "pip-3" (see `vithree voice <film> --list`).'),
  pitch: num('Semitones up or down, −12…12.'),
  tempo: num('Speed: 1.1 is 10% faster (0.5…2). The step gets shorter or longer with it.'),
  gain: num('Volume factor of this line (1 leaves it as it is).'),
};
const recording = { type: 'object', description: 'How recordings of this voice are processed: { "pitch": 4 } makes a child out of an adult. A line can add its own pitch, tempo and gain. The synthesized voice ignores it.', properties: { pitch: num('Semitones, −12…12.'), tempo: num('Speed factor, 0.5…2.'), gain: num('Volume factor.') }, additionalProperties: false };
const sfxFields = {
  type: { enum: SFX, description: 'A built-in effect.' },
  file: str('Or a file in films/sfx/ (films/music/ and films/assets/ are searched too).'),
  gain: num('Volume factor (default 1).'),
  delay: num('Seconds after the moment (negative: before).'),
};
const point = { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '[x, z] on the ground.' };
const target = {
  description: 'Where to face: a cast member, "camera", a point [x, z], or an angle in radians (0 faces the camera).',
  anyOf: [{ type: 'string' }, { type: 'number' }, { $ref: '#/$defs/point' }],
};
const hold = { type: 'object', properties: { for: num('Length in seconds.') } };
const cry = {
  description: 'A number repeats a short sound (1 to 12). { "for": seconds } stretches purr and growl.',
  anyOf: [
    { type: 'integer', minimum: 1, maximum: 12 },
    { type: 'object', properties: { times: { type: 'integer', minimum: 1, maximum: 12 }, for: num('purr, growl: length in seconds.'), pitch: num('Pitch factor (1 = the species\' own).') }, additionalProperties: false },
  ],
};
const argOf = {
  say: { description: 'The line, or { text, to }.', anyOf: [{ type: 'string' }, { $ref: '#/$defs/line' }] },
  whisper: { description: 'The line, or { text, to }: said quietly, leaning in with a hand by the mouth.', anyOf: [{ type: 'string' }, { $ref: '#/$defs/line' }] },
  walk: { $ref: '#/$defs/move' },
  run: { $ref: '#/$defs/move' },
  look: { $ref: '#/$defs/target' },
  point: { $ref: '#/$defs/target' },
  mood: { description: 'The mood, or { mood, amount }: amount is how strongly a person plays it, 0 to 1.5 (default 1).', anyOf: [{ enum: MOODS }, { type: 'object', required: ['mood'], properties: { mood: { enum: MOODS }, amount: { type: 'number', minimum: 0, maximum: 1.5 } }, additionalProperties: false }] },
  jump: { description: 'Height in scene units, or { height, for }.', anyOf: [{ type: 'number' }, { type: 'object', properties: { height: num(), for: num() }, additionalProperties: false }] },
  hop: { description: 'Height in scene units, or { height, for }.', anyOf: [{ type: 'number' }, { type: 'object', properties: { height: num(), for: num() }, additionalProperties: false }] },
  emote: { description: 'The symbol in the bubble ("!", "?", "♥", "♪" …), or { char, for }.', anyOf: [{ type: 'string' }, { type: 'object', properties: { char: str(), for: num() }, additionalProperties: false }] },
  hold: str('The prop to pick up (a cast member with a prop kind).'),
  carry: str('The prop to carry in both arms, close to the body (a cast member with a prop kind).'),
  drop: str('The prop to put down.'),
  hug: str('The cast member to hug.'),
  follow: { description: 'Who to walk with: a cast member, or { "who": …, "side": "left" | "right" | "behind", "gap": units }. From this step on, whenever the leader walks, the follower goes along at the leader\'s speed with its own gait (a dog trots, a child half-runs), beside or behind the leader, around obstacles, glancing at the leader, and stops where the leader stops. It lasts until the follower gets an action of its own other than a line, a mood, a look or a sound. Without "side": the side the follower is on. May stand next to a timed action.', oneOf: [str(), { type: 'object', required: ['who'], properties: { who: str('The cast member to follow.'), side: { enum: ['left', 'right', 'behind'], description: 'The leader\'s own left or right, or behind.' }, gap: { type: 'number', minimum: 0.2, maximum: 4, description: 'Distance between the two in scene units (never closer than their bodies allow).' } }, additionalProperties: false }] },
  pat: { description: 'Who to pat: a cast member, or { "who": …, "for": seconds of stroking (default 1.3) }. A person or a two-legged character walks within reach, bends or crouches as the height asks, and the hand comes down on the head of an animal, a child or a cartoon character (the shoulder of somebody their own height) and strokes two or three times. Empty hands; an animal cannot pat.', oneOf: [str(), { type: 'object', required: ['who'], properties: { who: str('The cast member to pat.'), for: num('Seconds of stroking (default 1.3).') }, additionalProperties: false }] },
  sit: { description: 'For a person: what to sit on. "stool", "chair", "log", "rock", "ground", or a "gift" from the cast by name; also { "on": … }. Without it a seat that fits the set: a stool or chair indoors, a log outdoors; in home and street the nearest free seat of the place. "sofa", "armchair", "bench" and "bed" choose one of the furniture there.', anyOf: [{ enum: [...SEATS, 'ground', ...ROOM_SEATS] }, str('A cast member with kind "gift".'), { type: 'object', required: ['on'], properties: { on: str('The seat.') }, additionalProperties: false }] },
  pick: { description: 'The prop to pick up from the ground or a table: its name, or { "prop": … }.', oneOf: [str(), { type: 'object', required: ['prop'], properties: { prop: str() }, additionalProperties: false }] },
  take: { description: 'The prop to take: out of the hands of whoever holds it, otherwise from where it lies. Its name, or { "prop": …, "from": holder }.', oneOf: [str(), { type: 'object', required: ['prop'], properties: { prop: str(), from: str('Who holds it (checked).') }, additionalProperties: false }] },
  put: { description: 'The held prop to put down gently: its name (in front of the character), or { "prop": …, "at": [x, z] }. Over a table it lands on the table.', oneOf: [str(), { type: 'object', required: ['prop'], properties: { prop: str(), at: { type: 'array', items: num(), minItems: 2, maxItems: 2, description: 'Where to put it, [x, z].' } }, additionalProperties: false }] },
  give: { type: 'object', required: ['prop', 'to'], properties: { prop: str('The prop to hand over.'), to: str('The cast member who receives it.') }, additionalProperties: false },
  throw: { type: 'object', required: ['prop', 'to'], properties: { prop: str('The prop to throw.'), to: str('The cast member who catches it.'), arc: num('Height of the arc (default 1.3).') }, additionalProperties: false },
  fall: { description: 'Which way to fall. Without it the character falls away from the others.', anyOf: [{ enum: ['left', 'right', 'back'] }, { $ref: '#/$defs/hold' }] },
  open: { enum: ['fridge'], description: 'What to open. "fridge": in the kitchen of the home set, a person walks to the fridge, takes the handle and pulls the door open; it is lit inside and stays open until a "close". For the door of a room write ["door", "open"].' },
  close: { enum: ['fridge'], description: 'What to close. "fridge": pushes the fridge door shut with the hand on the handle. For the door of a room write ["door", "close"].' },
  door: { description: 'What to do with the door of a "home" room: "open" and "close" walk to the handle, take it and swing the door with the hand on it (a person; an animal cannot); "exit" walks out through it and "enter" comes in from outside (as a first action the character starts the scene behind the door); both leave the door as they found it. Or { "do": …, "which": "front" | "side" } where a room has two doors (hallway).', anyOf: [{ enum: ['open', 'close', 'enter', 'exit'] }, { type: 'object', required: ['do'], properties: { do: { enum: ['open', 'close', 'enter', 'exit'] }, which: { enum: ['front', 'side'], description: 'Which door. "front" is the front door of the hallway; every other door is "side". Default: the first door of the room.' } }, additionalProperties: false }] },
  drink: { description: 'What to drink from: the name of a bowl (an animal) or of the cup in the hand (a two-legged character), or { "prop": …, "for": seconds, "finish": true }. An animal walks to the bowl (the nearest one when none is named), lowers the head, laps and licks its lips. A two-legged character must already hold the cup: raises it, tilts it and swallows; a cup with "hot": true gets a careful sip. "finish": true empties the cup (it stays in the hand).', anyOf: [{ type: 'string' }, { type: 'object', properties: { prop: str('The bowl or the held cup, by name.'), for: num('Length in seconds (default 3), not counting the walk to the bowl.'), finish: bool('Empties the cup; it stays in the hand.') }, additionalProperties: false }] },
  eat: { type: 'object', properties: { for: num('Length in seconds (default 2.4).'), finish: bool('The held prop disappears at the end (food is eaten up bite by bite). Needs a held prop, or for an animal food within reach on the ground.') }, additionalProperties: false },
  sound: {
    description: 'Which sound; without it the species\' own (dog bark, cat meow, cow moo…; a bird chirps). A number repeats it.',
    anyOf: [{ enum: CRIES }, { type: 'integer', minimum: 1, maximum: 12 }, { type: 'object', properties: { name: { enum: CRIES }, times: { type: 'integer', minimum: 1, maximum: 12 }, for: num('purr, growl: length in seconds.'), pitch: num() }, additionalProperties: false }],
  },
};
for (const c of CRIES) argOf[c] = { $ref: '#/$defs/cry' };
for (const a of ACTIONS) if (!argOf[a] && !['show', 'hide', 'stand'].includes(a)) argOf[a] = { $ref: '#/$defs/hold' };

const action = {
  description: 'An action: "name" or ["name", argument]. say and whisper take the line as text, or { "text": …, "to": actor | "camera" }. walk and run take { "to": [x, z], "gait": … }. Timed actions take { "for": seconds }. Animal sounds: "sound" picks the species\' own, or name one (bark, meow, purr, growl, moo, oink, squeak, baa, chirp); a number repeats short ones (["bark", 3]). eat takes { for, finish }. A list of actions sets a mood or a look together with one timed action: [["mood", "sad"], ["say", "Oh no."]].',
  oneOf: [
    { enum: ACTIONS.filter((a) => !NEEDS_ARG.includes(a)), description: 'Actions that work without an argument.' },
    {
      type: 'array', minItems: 1, maxItems: 2,
      prefixItems: [{ enum: ACTIONS }, { description: "The action's argument." }],
      allOf: [
        { if: { prefixItems: [{ enum: NEEDS_ARG }] }, then: { minItems: 2 } },
        ...Object.entries(
          // group actions that share an argument shape
          Object.entries(argOf).reduce((m, [a, s]) => { const k = JSON.stringify(s); (m[k] ??= []).push(a); return m; }, {}),
        ).map(([k, names]) => ({ if: { prefixItems: [names.length === 1 ? { const: names[0] } : { enum: names }] }, then: { prefixItems: [true, JSON.parse(k)] } })),
      ],
    },
    {
      type: 'array', minItems: 1,
      description: 'Several actions in one step: any of look, mood, hide and show, plus at most one timed action. [["mood", "sad"], ["say", "Oh no."]]',
      items: { anyOf: [{ enum: ACTIONS.filter((a) => !NEEDS_ARG.includes(a)) }, { $ref: '#/$defs/action/oneOf/1' }] },
    },
  ],
};

const shot = {
  description: 'Camera set-up: "type" or "type:actor,actor". Types: wide, high, two, full, medium, close, low, over (over:a,b looks past a\'s shoulder at b). track travels beside whoever walks. The object form adds az, elev, fov, zoom, orbit, push, side, focus.',
  oneOf: [
    { type: 'string', pattern: `^(${SHOTS.join('|')})(:[^:,]+(,[^:,]+)*)?$` },
    {
      type: 'object',
      properties: {
        type: { enum: SHOTS, description: 'Default: full.' },
        on: { description: 'Who is in frame: a name or a list of names. Default: everyone visible.', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        az: num('Camera angle around the subject, in degrees (0 = straight on).'),
        elev: num('Camera elevation in degrees.'),
        fov: num('Field of view in degrees.'),
        zoom: num('Distance factor: above 1 pulls the camera back, below 1 pushes in.'),
        orbit: num('Degrees the camera travels around the subject during the shot.'),
        push: num('How far the camera moves in during the shot, as a fraction of its distance (default 0.045).'),
        side: { enum: ['left', 'right'], description: 'over shots: which shoulder.' },
        focus: { description: 'Who is sharp: a name, or two names to move the focus from the first to the second during the shot (a rack focus). They must stand at different distances from the camera. Turns depth of field on for this shot unless the film says "dof": false.', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 2, uniqueItems: true }] },
        focusAt: { type: 'number', minimum: 0, description: 'Second of the shot at which the focus starts to move. Default: just before the second character\'s first line, otherwise the middle of the shot.' },
        lead: { type: 'number', minimum: 0, maximum: 0.6, description: 'track shots: room in front of the walker, as a fraction of half the frame (default 0.2).' },
        pad: num('Group shots: margin around the group, in scene units.'),
        fill: num('Group shots: frame height as a multiple of the tallest character.'),
      },
      additionalProperties: false,
    },
  ],
};

const step = {
  type: 'object',
  description: 'One beat of the script. Keys are step options or cast names; a cast name carries that member\'s action.',
  properties: {
    shot: { $ref: '#/$defs/shot' },
    via: { enum: VIA, description: 'Transition into this shot. whip: the camera is thrown sideways in a blur.' },
    title: str('A title at the top centre. Lasts `for` seconds (default 2.6). \\n starts a new row.'),
    sub: str('A smaller line under the title.'),
    narrate: {
      description: 'A line spoken by the narrator, not by a character: its own voice, an italic subtitle without a speaker tag, and nobody turns to listen. The step waits for the line. Works with actions in the same step; a line spoken in the same step is shown on a second subtitle row.',
      oneOf: [{ type: 'string' }, { type: 'object', required: ['text'], properties: { text: { type: 'string' }, ...takeFields }, additionalProperties: false }],
    },
    card: {
      description: 'A full-screen card that covers the set: a chapter break such as "LATER THAT DAY". Fades in at the start of the step and out as the next one begins, so a shot change on the next step is hidden. A string is the title.',
      oneOf: [
        { type: 'string' },
        {
          type: 'object',
          properties: {
            title: { type: 'string' }, sub: { type: 'string' },
            color: color("Background colour. Defaults to the design's dark colour, or deep navy."),
            ink: color('Text colour. Defaults to white or dark, whichever reads on the background.'),
            for: num('Seconds on screen (default 2.6, or the step\'s "for").'),
          },
          anyOf: [{ required: ['title'] }, { required: ['sub'] }],
          additionalProperties: false,
        },
      ],
    },
    for: num('Force the step length, in seconds.'),
    gap: num('Pause after the step, in seconds.'),
    sfx: {
      description: 'A sound at the start of the step, with nobody acting it out: a name, { type | file, gain, delay }, or a list of them.',
      oneOf: [{ enum: SFX }, { $ref: '#/$defs/sound' }, { type: 'array', items: { anyOf: [{ enum: SFX }, { $ref: '#/$defs/sound' }] } }],
    },
    mark: str('Names this moment. Music and sfx cues point at it ("from", "to", "at"); a JavaScript film reads the time in audio(band, { marks }); the studio shows it on the timeline. It has no effect on the picture.'),
    shake: { description: 'Shake the camera at the start of the step: true, or a strength (1 is the default).', type: ['boolean', 'number'] },
    note: str('Ignored; a comment for humans.'),
  },
  additionalProperties: { $ref: '#/$defs/action' },
};

const voice = {
  type: 'object',
  description: 'The voice. Synthesized by default; animals get a timbre from their species (a mouse is high, a bear is low). `eleven` and `say` choose the voice `vithree voice` records with.',
  properties: {
    pitch: num('Base pitch in Hz (default 460; robots 250).'),
    rate: num('Letters per second (default 12).'),
    wave: { enum: WAVES },
    gain: num('Volume of the synthesized voice.'),
    spread: num('How far the pitch wanders from letter to letter, in semitones (default 7).'),
    formant: num('Scales the vowel band: below 1 sounds bigger, above 1 smaller.'),
    level: num('Volume of a recorded voice (default 1).'),
    eleven: str('`vithree voice`: an ElevenLabs voice id, or part of a voice name.'),
    say: str('`vithree voice --provider say`: a macOS voice name.'),
    recording,
  },
  additionalProperties: false,
};

/** İnsanın bir giysisi: biçim adı, renk ya da nesne. */
const garment = (styles, text, extra = {}) => ({
  description: `kind: person — ${text} A style, a "#colour" for the default style, "none", or an object.`,
  anyOf: [{ enum: [...styles, 'none'] }, { type: 'string', pattern: '^(#|rgb|hsl)' }, { type: 'boolean' }, {
    type: 'object', additionalProperties: false,
    properties: { style: { enum: styles }, color: color(), fabric: { enum: PERSON.fabric, description: 'Weave and shine; each style has its own.' }, pattern: { $ref: '#/$defs/pattern' }, stripes: { type: ['boolean', 'number'], description: 'Horizontal stripes: true, or how many.' }, color2: color('Colour of the stripes and of ribbed edges.'), ...extra },
  }],
});
const member = {
  type: 'object',
  description: 'A cast member: a character or a prop.',
  properties: {
    kind: { enum: KINDS, description: 'Characters: robot (default), critter, blob, kid, bird, creature (invented from `seed`), person (a stylised-realistic human: see `age`, `hair`, `face`, `top`, `coat`…), dog, cat, animal (see `species`), model (a rigged glTF), cutout (a flat picture or a transparent video). Props: ball, gift, balloon, umbrella, sign, and food that `eat` takes bites of: apple, carrot, bone, fish, cake, cup.' },
    at: { description: '[x, z] on the ground. The camera looks from +z; x is screen-right. For one prop in the kitchen of the home set also "fridge": it waits on the free shelf until somebody opens the fridge and picks it.', anyOf: [point, { enum: ['fridge'] }] },
    facing: num('Starting direction in radians (0 faces the camera).'),
    mood: { enum: MOODS },
    hidden: bool('Starts off stage; bring on with the show action.'),
    heldBy: { type: ['string', 'null'], description: 'Props: the cast member who holds it from the start.' },
    scale: num('Size factor (default 1). On a prop it also switches off the automatic fit to a four-legged carrier.'),
    color: color('Body colour (a kid\'s shirt, an animal\'s coat, a prop\'s main colour). Also the default colour of the subtitle name tag.'),
    accent: color('Second colour: ears, toppers, accessories, a prop\'s trim.'),
    pattern: { $ref: '#/$defs/pattern', description: 'Fabric: the body (and sleeves) or the prop\'s surface is covered with a pattern. Without colours it uses `color` and `accent`.' },
    seed: seed('Another individual of the same kind: proportions, face, ears, tail, nose, hair and accessories are generated from the seed. Fields you write win.'),
    label: str('Name on the subtitle tag (default: the cast key in capitals).'),
    labelColor: color('Colour of the subtitle name tag.'),
    voice,
    headColor: color('Head colour.'),
    skin: color('Skin colour of a kid (same as headColor) or a person.'),
    limbColor: color('Arms and legs (a kid\'s trousers).'),
    eye: color('Eye colour on a robot\'s screen face.'),
    ears: { enum: ['none', 'bolts', 'bunny', 'bear', 'human', 'cat', 'horns', 'round', 'floppy'], description: 'bolts and human are for two-legged kinds only.' },
    hair: {
      description: "Hair for ball-headed kinds; kids have 'short' by default. A person takes the styles in the second list, or an object.",
      anyOf: [{ enum: ['short', 'bob', 'long', 'spiky', 'bun', 'pigtails', 'none'] }, { enum: PERSON.hair }, {
        type: 'object', description: 'kind: person.', additionalProperties: false,
        properties: { style: { enum: PERSON.hair }, color: color(), length: { type: 'number', minimum: 0.4, maximum: 1.8, description: 'Length factor (1 is the default of the style).' }, bangs: bool('false: no fringe (braids and bob have one).'), side: { enum: [1, -1], description: 'Which side the parting is on.' }, tips: color('Colour towards the ends.'), tie: color('Colour of the hair tie.') },
      }],
    },
    age: { enum: PERSON.age, description: 'kind: person — sets height, proportions and face (default adult); a real-style animal: child or teen is a young one.' },
    sex: { enum: ['female', 'male'], description: 'kind: person — body and face shape (default female).' },
    face: {
      type: 'object', description: 'kind: person — the face. What you leave out comes from the seed.', additionalProperties: false,
      properties: { eyes: color('Iris colour.'), nose: { enum: PERSON.nose }, lips: { description: 'A shape, or a "#colour" of the lips.', anyOf: [{ enum: PERSON.lips }, { type: 'string', pattern: '^(#|rgb|hsl)' }] }, brows: { enum: PERSON.brows }, browColor: color(), freckles: { type: ['boolean', 'number'], description: 'true, or 0 to 1.' }, beard: { description: 'A style, or stubble as true or 0 to 1.', anyOf: [{ enum: PERSON.beard }, { type: ['boolean', 'number'] }] }, beardColor: color('Default: the hair colour.'), wrinkles: num('0 to 1 (an elder has 0.9).'), lashes: num('0 to 1.'), makeup: num('0 to 1: eye shadow.') },
    },
    top: garment(PERSON.top, 'what the upper body wears (default tshirt).', { sleeves: { enum: ['none', 'short', 'long'] }, hood: bool('hoodie: true puts the hood up.'), badge: bool('uniform: false leaves the badge off.') }),
    bottom: garment(PERSON.bottom, 'what the legs wear (default jeans).'),
    dress: garment(PERSON.dress, 'a dress instead of top and bottom; the style is its length (default knee).', { sleeves: { enum: ['none', 'short', 'long'] } }),
    coat: garment(PERSON.coat, 'worn over the rest.', { buttons: color('Colour of the buttons.'), fur: color('parka: colour of the fur collar.'), hood: bool('true puts the hood up (raincoat, parka, puffer).') }),
    shoes: garment(PERSON.shoes, 'default sneakers.', { sole: color('Colour of the sole.') }),
    gloves: { type: ['boolean', 'string'], description: 'kind: person — true, or the colour of knitted gloves.' },
    apron: garment(PERSON.apron, 'an apron over everything but a coat (default bib).'),
    stance: { enum: PERSON.stance, description: 'kind: person — where empty hands rest while standing: arms crossed, on the hips, clasped in front, behind the back.' },
    aid: { description: 'kind: person — a walking stick, or a wheelchair the person sits in for the whole film (moves roll it; do not use sit or stand).', anyOf: [{ enum: PERSON.aid }, { type: 'object', additionalProperties: false, properties: { kind: { enum: PERSON.aid }, color: color('The stick, or the frame of the chair.') } }] },
    tights: { type: ['boolean', 'string'], description: 'kind: person — tights under a dress or a skirt: true or a colour.' },
    scarfColor: color('kind: person — colour of the scarf (default `accent`).'),
    hairColor: color(),
    hat: { enum: ['cap', 'party', 'beanie', 'crown', 'top'], description: 'A hat for any character kind; replaces the antenna, sprout or tuft.' },
    hatColor: color(),
    tail: { enum: ['none', 'ball', 'stub', 'long', 'fluffy', 'curl'], description: 'curl is for dog, cat and animal only.' },
    nose: { enum: ['none', 'button', 'big', 'triangle'], description: 'Two-legged kinds with a ball head.' },
    topper: { enum: ['none', 'antenna', 'twin', 'sprout', 'tuft'], description: 'Two-legged kinds: what sits on the head.' },
    body: { enum: ['capsule', 'box'], description: 'Two-legged kinds: torso shape.' },
    belly: bool('A light chest and belly patch.'),
    accessories: { type: 'array', items: { enum: ['glasses', 'scarf', 'bowtie', 'backpack', 'bow', 'headphones', 'collar'] }, description: 'Two-legged kinds: glasses, scarf, bowtie, backpack, bow, headphones. dog, cat and animal: collar, scarf, bowtie, glasses, bow.' },
    build: { anyOf: [{ enum: PERSON.build }, { type: 'object' }], description: 'kind: person: thin, slim, average, sturdy, heavy or large. Other kinds, advanced: proportions that override the kind\'s (and the seed\'s), e.g. { "legLen": 0.4, "bodyR": 0.3 }. Two-legged: bodyR, bodyH, legLen, armLen, headR, bodyScale, headScale, headBox. Four-legged: bodyR, bodyLen, legLen, legR, headR, earSize, tailLen, headScale.' },
    faceStyle: {
      type: 'object', description: 'Advanced: face details that override the seed\'s.',
      properties: { gap: num('Distance between the eyes (1 = default).'), size: num('Eye size (1 = default).'), shape: { enum: ['oval', 'round', 'tall', 'dot'] }, cheeks: bool(), lashes: bool(), freckles: bool(), brows: bool(), square: bool('Robots: square eyes.'), cheekColor: color() },
    },
    species: { enum: SPECIES, description: 'kind: animal — which animal. Without it the seed picks one.' },
    style: { enum: ['toon', 'real'], description: 'kind: dog, cat, animal and the props — how it is drawn. "real": sculpted, with fur or real materials, like an animated feature; "toon": the cartoon kind. Default: "real" when the film has a person and a realistic world (forest, lake), else "toon".' },
    breed: { enum: BREEDS, description: 'kind: dog or cat, style real — dog: retriever, shepherd, beagle, husky, corgi, dalmatian; cat: tabby, ginger, tuxedo, siamese, calico, black, persian. Without it the seed picks one.' },
    antlers: bool('kind: animal, species deer, style real — a stag with antlers.'),
    snout: { enum: ['none', 'short', 'long', 'wide', 'pig'], description: 'kind: dog, cat, animal — the muzzle; its jaw opens when the character speaks.' },
    markings: { enum: ['none', 'socks', 'patch', 'mask', 'spots', 'wool'], description: 'kind: dog, cat, animal — coat markings (markColor).' },
    bellyColor: color('kind: dog, cat, animal — muzzle, chest, belly and tail tip.'),
    markColor: color('kind: dog, cat, animal — colour of the markings.'),
    earColor: color('kind: dog, cat, animal.'),
    pawColor: color('kind: dog, cat, animal.'),
    snoutColor: color('kind: dog, cat, animal.'),
    tailColor: color('kind: dog, cat, animal.'),
    horns: bool('kind: dog, cat, animal — small horns as well as ears.'),
    whiskers: bool('kind: dog, cat, animal.'),
    collar: bool('kind: dog, cat, animal — a collar in the accent colour (dogs and cats wear one by default).'),
    wag: num('kind: dog, cat, animal — how much the tail wags (dog 1, cat 0.3).'),
    model: { enum: MODELS, description: 'kind: model — a bundled rigged glTF character.' },
    url: str('kind: model — your own glTF/GLB in public/, e.g. "/models/hero.glb". Clips named like idle, walk and run are found by themselves.'),
    clips: { type: 'object', description: 'kind: model — which animation clip plays for idle, walk, run and each action, e.g. { "idle": "Idle", "walk": "Walking", "wave": "Wave" }.', additionalProperties: { type: 'string' } },
    moods: { type: 'object', description: 'kind: model — which morph target shows each mood, e.g. { "sad": "Sad", "wow": "Surprised" }.', additionalProperties: { type: 'string' } },
    shape: str('kind: shape — a prop built from a Sculta script, such as "body = cyl(0.04, 0.12) | mat(\\"steel\\", metallic=1)", or a .sculta file in films/assets/. Sizes are metres (1 m is 1.3 scene units); `height` sets the height instead. Needs `npm install sculta-3d`.'),
    height: num('kind: model, cutout, person, shape — height in scene units (a cutout is 2 by default, an adult about 2.2, a child about 1.5).'),
    image: str('kind: cutout — a PNG, WebP or SVG with a transparent background in films/assets/. With `grid` it is a sprite sheet.'),
    video: str('kind: cutout — a WebM (VP9) with an alpha channel in films/assets/, instead of `image`. Every film frame shows its exact video frame; the clip loops.'),
    grid: { type: 'array', items: { type: 'integer', minimum: 1 }, minItems: 2, maxItems: 2, description: 'kind: cutout — the sprite sheet in `image` as [columns, rows]. Empty cells at the end of a row are skipped.' },
    frames: {
      type: 'object', description: 'kind: cutout — pictures for standing, speaking (from a small to a wide-open mouth) and walking (one full stride). File names of equal size, or row numbers from 0 with `grid`.',
      properties: Object.fromEntries(['idle', 'talk', 'walk'].map((k) => [k, { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' }, minItems: 1 }, { type: 'integer', minimum: 0 }] }])),
      additionalProperties: false,
    },
    faces: { enum: CUTOUT_FACES, description: 'kind: cutout — which way the drawing looks (default right). It is mirrored to look the other way; front is never mirrored.' },
    fps: num('kind: cutout — speed of the idle frames (default 8), or the frame rate of the video (default 30).'),
    speed: num('kind: cutout — playback speed of the video (default 1).'),
    glow: num('kind: cutout — how much of its own colour shows whatever the light, 0 to 1 (default 0.22).'),
    headAt: num('kind: cutout — where the face is, as a fraction of the height (default 0.84). Close shots and lint use it.'),
    shadow: { type: ['boolean', 'number'], description: 'kind: cutout — false removes the shadows, a number scales the soft one under the feet.' },
    text: str('kind: sign — the text on the board; "\\n" starts a new line (three lines at most).'),
    ink: color('kind: sign — text colour (default white).'),
    hot: bool('kind: cup or bowl — steam rises from it.'),
    fill: { enum: ['kibble', 'water', 'milk', 'empty'], description: 'kind: bowl — what is in the pet bowl (default kibble).' },
    lit: bool('kind: lantern — false puts the candle out (default: it burns and gives light).'),
  },
  additionalProperties: false,
};

const weather = {
  description: 'Falling weather: rain, snow, leaves or petals, or { type, amount, wind, color, size, dim }.',
  anyOf: [
    { enum: WEATHER },
    {
      type: 'object', required: ['type'],
      properties: { type: { enum: WEATHER }, amount: num('Density factor (default 1).'), wind: num('Sideways drift.'), color: color(), size: num('Size factor (default 1).'), dim: bool('rain: false keeps the light as bright as on a dry day.') },
      additionalProperties: false,
    },
  ],
};
const triple = (description) => ({ type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description });
const set = {
  description: 'Where the scene plays: a preset name, or { preset, …options }.',
  oneOf: [
    { enum: SETS },
    {
      type: 'object',
      properties: {
        preset: { enum: SETS, description: 'Default: meadow. world is an outdoor place generated from `seed`; beach is a world pinned to sand, palms and a sea. forest and lake are realistic worlds: uneven ground, real light, automatic exposure. home is a realistic furnished room (`room`), street a realistic small-town square.' },
        seed: seed('Varies the decor. For world, beach and furnish: which generated place or room.'),
        props: {
          type: 'array', description: 'Extra decor at fixed places.',
          items: { type: 'object', required: ['type', 'at'], properties: { type: { enum: SET_PROPS }, at: { $ref: '#/$defs/point' }, scale: { type: 'number' } }, additionalProperties: false },
        },
        weather,
        foreground: { type: 'boolean', description: 'meadow, night, beach and world: dark grass in the lower corners of a wide shot. false turns it off.' },
        light: { enum: ['morning', 'noon', 'sunset'], description: 'water-lilies only: time of day.' },
        floor: { $ref: '#/$defs/pattern', description: 'A patterned floor.' },
        wall: { $ref: '#/$defs/pattern', description: 'A patterned back wall and side walls: the set becomes a room.' },
        wallZ: num('Advanced: z of the back wall (default -7.5).'),
        wallX: num('Advanced: half the width of the room (default 20).'),
        backdrop: color('Backdrop colour: the floor fades into it and there is no horizon.'),
        furnish: {
          description: 'Furnish a room from a seed: plants, lamps, shelves, sofas, wall art, a rug. true, a seed, or an object that chooses the pieces.',
          anyOf: [
            { type: ['boolean', 'number', 'string'] },
            {
              type: 'object',
              properties: {
                seed: seed(), palette: seed('Palette for the furniture.'),
                items: { type: 'array', items: { enum: FURNITURE }, description: 'Furniture along the back wall, in order.' },
                art: { type: 'array', items: { enum: WALLART }, description: 'What may hang on the wall.' },
                rug: { description: 'false: no rug; true: always a rug; an object is a pattern for it.', anyOf: [{ type: 'boolean' }, { type: 'object' }] },
                wallZ: num(),
              },
              additionalProperties: false,
            },
          ],
        },
        palette: { description: 'world and beach: derive ground and foliage colours from a palette. With furnish: the furniture colours (a palette or a list of colours).', anyOf: [{ type: ['string', 'number'] }, { type: 'array', items: { type: 'string' } }] },
        room: { enum: ROOMS, description: 'home only: which room (default living).' },
        door: { description: 'home only: how the door stands when the scene starts: "open" or "closed" (default closed). Where a room has two doors (hallway), one state per door: { "front": "open", "side": "closed" }. An open door lets an animal use ["door", "enter"] and ["door", "exit"].', anyOf: [{ enum: ['open', 'closed'] }, { type: 'object', additionalProperties: false, properties: { front: { enum: ['open', 'closed'] }, side: { enum: ['open', 'closed'] } } }] },
        time: { enum: [...TIMES, 'morning', 'evening'], description: 'world, beach, forest and lake: dawn, day, dusk, night. home and street: morning, day, evening, night (dawn and dusk mean the same as morning and evening there).' },
        at: { $ref: '#/$defs/point', description: 'forest and lake: where in the world [0, 0] of the script lies. Found from the seed when absent.' },
        exposure: num('forest, lake, home and street: a fixed exposure. Measured for each shot when absent.'),
        key: num('forest, lake, home and street: how bright the automatic exposure aims, about 0.05 (night) to 0.2 (bright day).'),
        fill: { type: 'array', minItems: 2, maxItems: 2, description: 'forest, lake, home and street: [colour, strength] of the light on the shaded side of the cast.' },
        outline: { type: 'boolean', description: 'forest, lake, home and street: true keeps the cartoon outline and flat shading of the built-in cast (default false: they are lit like the place).' },
        quality: { enum: ['high', 'draft', 'auto'], description: 'forest and lake: draft plants a thinner forest that renders much faster. home and street: draft computes the light coarsely and leaves out the floor reflections.' },
        season: { description: 'forest and lake: spring, summer, autumn or winter; or [from, to, mix].', anyOf: [{ enum: SEASONS }, { type: 'array', minItems: 3, maxItems: 3 }] },
        snow: num('forest and lake: snow on the ground and branches, 0…1.'),
        leaves: num('forest and lake: how many leaves are on the trees, 0…1.'),
        undergrowth: num('forest and lake: ferns and grass, 0…1.'),
        radius: num('forest and lake: how far the trees reach from the acting area. Smaller is faster.'),
        inner: num('forest and lake: the radius planted with full-detail trees.'),
        segments: { type: 'integer', minimum: 8, description: 'forest and lake: ground mesh resolution.' },
        motes: num('forest and lake: floating dust in the light, 0 turns it off.'),
        shadow: { type: 'object', description: 'forest and lake: shadow map options, e.g. { "size": 1024 }. "thin" (0…1) lets sunlight through the crowns in patches.' },
        wind: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: 'forest and lake: [direction in degrees, strength].' },
        rays: { type: 'object', description: 'forest only: light shafts, e.g. { "gain": 2 }.' },
        clearings: { type: 'array', items: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 5 }, description: 'forest only: extra ellipses without trees, [x, z, rx, rz, degrees] in script coordinates. The acting area is always cleared.' },
        climate: { enum: CLIMATES, description: 'world only: ground and foliage colours.' },
        trees: { description: 'forest and lake: the tree mix, one word: mixed, broadleaf or conifer (default: broadleaf in spring and autumn, mixed otherwise; conifer at the lake). world and beach: a list of tree kinds. meadow and night: a list of foliage colours.', anyOf: [{ enum: FOREST_TREES }, { type: 'array', items: { type: 'string' } }] },
        shore: { enum: LAKE_SHORES, description: 'lake only: what lies on the shore: a jetty, a rowing boat pulled up on the sand, or only driftwood (wild). The seed chooses when absent.' },
        birds: { type: 'integer', minimum: 0, description: 'lake only: birds that cross the sky far away (default 9, none at night).' },
        path: { description: 'forest only: a trodden path through the glade, true or false; the seed chooses when absent. An object places it: { x, z, deg }.', anyOf: [{ type: 'boolean' }, { type: 'object' }] },
        flora: num('forest and lake: flowers, mushrooms, fallen logs and stumps, 0…1 (default 1; 0.7 at the lake).'),
        dapple: { description: 'forest only: moving patches of sunlight that come through the leaves, on the ground and on the cast: a strength 0…1, or { amount, cover, shade }. 0 turns it off.', anyOf: [{ type: 'number' }, { type: 'object' }] },
        cover: { type: 'array', items: { enum: COVER }, description: 'world and beach: small ground cover.' },
        horizon: { enum: HORIZONS, description: 'world and beach only.' },
        houses: { type: 'integer', minimum: 0, description: 'world and beach only.' },
        density: num('world and beach: how densely trees and ground cover are planted (about 0.5 to 1.3).'),
        sea: bool('world: a shore with a sea behind the play area (beach turns it on).'),
        ground: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3, description: 'Advanced: three ground colours.' },
        skyTop: triple('Advanced: sky colour at the top, [r, g, b] in 0…1.'),
        skyBottom: triple('Advanced: sky colour at the horizon, [r, g, b] in 0…1.'),
        glow: triple('Advanced: horizon glow, [r, g, b] in 0…1.'),
        stars: num('Advanced: star brightness (0 = none).'),
        clouds: { type: 'integer', minimum: 0, description: 'Advanced: number of clouds.' },
        hills: { type: ['string', 'null'], description: 'Advanced: colour of the far hills; null removes them.' },
        moon: bool('Advanced: a moon in the sky.'),
        fireflies: { type: 'integer', minimum: 0, description: 'Advanced: number of fireflies.' },
        fog: { description: 'Advanced: [colour, near, far]. forest: { mist, haze, falloff, tint, tintSun, … }.', anyOf: [{ type: 'array', minItems: 3, maxItems: 3 }, { type: 'object' }] },
        hemi: { type: 'array', minItems: 3, maxItems: 3, description: 'Advanced: ambient light, [sky colour, ground colour, intensity].' },
        sun: { type: 'array', minItems: 2, maxItems: 3, description: 'Advanced: key light, [colour, intensity, [x, y, z]]. forest: [elevation, azimuth] in degrees; azimuth 180 is behind the actors.' },
        rim: { type: 'array', minItems: 2, maxItems: 2, description: 'Advanced: back light, [colour, intensity].' },
      },
      allOf: [{ if: { properties: { preset: { enum: ['world', 'beach'] } }, required: ['preset'] }, then: { properties: { trees: { items: { enum: FLORA } } } } }],
      additionalProperties: false,
    },
  ],
};

const design = {
  description: 'One seed for a whole art direction: a furnished, patterned room or a generated outdoor world, palette, title typeface, and for each cast member a generated build, colour and fabric. Any word or number; the same seed always gives the same film world. Anything you set by hand wins. An object pins parts: { seed, place, palette, wall, floor, people }. false turns it off.',
  oneOf: [
    { type: ['string', 'number', 'boolean'] },
    {
      type: 'object',
      properties: {
        seed: seed(),
        palette: seed('"chromotome:<name>", "nice:<index>", "wada:<index>", "riso:<seed>" or a number.'),
        wall: { $ref: '#/$defs/pattern' },
        floor: { $ref: '#/$defs/pattern' },
        place: { enum: ['room', 'world'], description: 'A furnished room or a generated outdoor world. Chosen by the seed when absent.' },
        people: bool('false keeps the stock builds of the cast (no generated proportions, faces and accessories).'),
      },
      additionalProperties: false,
    },
  ],
};
const when = (description) => ({ type: ['string', 'number'], description });
const musicStyle = { enum: [...MUSIC, false] };
const scene = {
  type: 'object', required: ['script'],
  properties: {
    set: { $ref: '#/$defs/set' },
    script: { type: 'array', items: { $ref: '#/$defs/step' } },
    via: { enum: VIA, description: 'Transition into this scene (default fade).' },
    cast: {
      type: 'object', description: 'Where each cast member starts in this scene: any cast field ({ at, facing, mood, hidden, … }). false leaves the member out of the scene.',
      additionalProperties: { oneOf: [{ const: false }, { $ref: '#/$defs/member' }] },
    },
    design: { $ref: '#/$defs/design', description: 'This scene\'s own design: room or world, colours and fabrics. The cast keep the builds of the film\'s design.' },
    music: {
      description: "The score's style for this scene; false is silence. Scenes without it play the film's style. The change lands on the nearest bar line. Needs the built-in score (not a music file).",
      oneOf: [musicStyle, { type: 'object', required: ['style'], properties: { style: { enum: MUSIC } }, additionalProperties: false }],
    },
    lead: num('Seconds before the first step of the scene (default 0.25; 0.3 for the first scene).'),
    tail: num('Seconds after the last step of the scene (default 0.3). The last scene uses the film\'s `tail`.'),
  },
  additionalProperties: false,
};

const screenplay = {
  $schema: DRAFT,
  title: 'vithree screenplay',
  description: 'A cartoon for film(): a cast, a set and a script. Put it in films/<id>.json. Either `script` (one scene) or `scenes`. See docs/screenplay.md.',
  type: 'object',
  required: ['cast'],
  anyOf: [{ required: ['script'] }, { required: ['scenes'] }],
  properties: {
    $schema: { type: 'string' },
    id: str('Composition id. Default: the file name.'),
    vars: { type: 'object', description: 'Default values for the {{name}} places in this file. Write {{name}} inside any text, or as a whole value to pass a number, a colour or a list. `render --set name=Ada`, `--vars one.json` or `--data people.csv` (one video per row) replace them.' },
    size: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2, description: '[width, height] in pixels (default [1920, 1080]). [1080, 1920] for vertical. Not together with `formats`.' },
    formats: { type: 'array', items: { enum: FORMATS }, minItems: 1, description: 'Several sizes from one file, each framed for its shape: <id>, <id>-reel, <id>-square… Recordings are shared (JSON files only).' },
    fps: { type: 'integer', description: 'Frames per second (default 30).' },
    set: { $ref: '#/$defs/set' },
    look: { enum: LOOKS, description: 'A painter-inspired art direction: brushwork or paper texture, typography and finish. Picks the set of the same name unless `set` says otherwise.' },
    design: { $ref: '#/$defs/design' },
    typeface: { description: `Title and text typeface. ${typefaceText} A design picks one when absent.`, type: ['string', 'number'], examples: TYPEFACES },
    cast: { type: 'object', description: 'Name → cast member. The names are the keys used in steps.', additionalProperties: { $ref: '#/$defs/member' } },
    script: { type: 'array', items: { $ref: '#/$defs/step' } },
    scenes: { type: 'array', description: 'Several places in one film; the cast is shared.', items: { $ref: '#/$defs/scene' } },
    music: {
      description: 'The built-in score: a style name, false for silence, or { style, bpm, level, duck }. Or a track from films/music/: { file, bpm, level, offset, duck }. A scene can switch the style with its own "music". A list places music by step marks: ["gentle", { "file": "storm.mp3", "from": "storm", "to": "calm" }].',
      oneOf: [
        musicStyle,
        {
          type: 'object',
          properties: {
            style: { enum: MUSIC },
            file: str('A file in films/music/. Loops if shorter than the film, fades out at the end.'),
            bpm: num('Tempo (default 112). dance follows it. For a file, `vithree tempo <file>` measures it.'),
            level: num('Volume (default 0.55 for the score, 0.5 for a file).'),
            offset: num('file: seconds to skip at the start of the track.'),
            duck: num('How loud the music stays under speech and animal sounds, 0…1 (default 0.4; 1 leaves it untouched).'),
          },
          additionalProperties: false,
        },
        {
          type: 'array', minItems: 1,
          description: 'Layers in time: a later entry covers the earlier ones between its "from" and "to", then they come back.',
          items: {
            oneOf: [
              musicStyle,
              {
                type: 'object',
                properties: {
                  style: { enum: [...MUSIC, false], description: 'A style of the built-in score (switches on the nearest bar line), or false for silence.' },
                  file: str('Or a file in films/music/. Loops if shorter than its range.'),
                  from: when('Where it starts: the "mark" of a step, or seconds (default: the start of the film).'),
                  to: when('Where it ends: the "mark" of a step, or seconds (default: the end of the film).'),
                  fadeIn: num('Seconds (default 0.8; the music underneath fades out meanwhile).'),
                  fadeOut: num('Seconds, ending at "to" (default 0.8).'),
                  level: num('Volume (default 0.55 for the score, 0.5 for a file).'),
                  offset: num('file: seconds to skip at the start of the track.'),
                  bpm: num('Tempo; one for the whole film.'),
                  duck: num('How loud the music stays under speech, 0…1 (default 0.4); one for the whole film.'),
                },
                additionalProperties: false,
              },
            ],
          },
        },
      ],
    },
    sfx: {
      type: 'array', description: 'Sound effects placed by step marks or seconds: [{ "file": "bell.wav", "at": "midnight" }].',
      items: { type: 'object', required: ['at'], properties: { ...sfxFields, at: when('When: the "mark" of a step, or seconds.') }, additionalProperties: false },
    },
    narrator: {
      type: 'object',
      description: 'The voice of "narrate" lines: a storyteller nobody on stage looks at. Lower and slower than the cast by default.',
      properties: {
        pitch: num('Base pitch in Hz (default 225).'),
        rate: num('Letters per second (default 10.5).'),
        wave: { enum: WAVES },
        gain: num('Volume of the synthesized narrator (default 0.36).'),
        spread: num('How far the pitch wanders from letter to letter, in semitones (default 4).'),
        formant: num('Scales the vowel band: below 1 sounds bigger, above 1 smaller (default 0.8).'),
        label: str('Speaker tag on the subtitle, e.g. "NARRATOR". None by default.'),
        labelColor: color('Colour of the speaker tag.'),
        color: color('Subtitle text colour.'),
        level: num('Volume of a recorded narrator.'),
        eleven: str('`vithree voice`: an ElevenLabs voice id, or part of a voice name.'),
        say: str('`vithree voice --provider say`: a macOS voice name.'),
        recording,
      },
      additionalProperties: false,
    },
    voices: { description: 'Recorded voices from films/voices/<id>/ are used when present. false forces the synthesized voice; another film\'s id reuses its recordings (e.g. for a vertical cut).', type: ['boolean', 'string'] },
    subtitles: subtitlesLook,
    background: { enum: ['transparent'], description: 'Leaves the set out: the cast is lit as in the studio, keeps its shadows on the ground, and everything else is see-through. The film is rendered as webm (VP9 with alpha) or, with --as mov, ProRes 4444, to lay over other footage. Not with a set other than studio.' },
    exposure,
    skills: skillsField,
    gaze: bool('Automatic gaze (default true): a speaker turns to whoever they are talking to, listeners turn to the speaker, and a line with nobody to talk to is said to the camera, following it as it moves. false keeps only explicit look, point and hug.'),
    dof: { description: 'Depth of field: in close, medium, track and over-the-shoulder shots the background goes soft. true, or a number to scale the blur (1 = default).', type: ['boolean', 'number'] },
    grade: { description: 'The colour of the finished picture. "rich" (the default: deeper shadows, fuller colour), "vivid" (stronger still), "natural" (as rendered) or "soft" (pastel); false is "natural"; or { saturation, contrast }, each 0.2 to 2.5 where 1 changes nothing. A film with a "look" keeps its own colour unless you write one.', anyOf: [{ enum: ['natural', 'soft', 'rich', 'vivid'] }, { const: false }, { type: 'object', additionalProperties: false, properties: { saturation: { type: 'number', minimum: 0.2, maximum: 2.5 }, contrast: { type: 'number', minimum: 0.2, maximum: 2.5 } } }] },
    titleScrim: bool('false removes the soft band drawn behind titles (default true).'),
    lead: num('Seconds before the first step (default 0.3).'),
    tail: num('Seconds after the last step (default 1.2).'),
    peak: num('The finished mix is scaled so that its loudest sample reaches this level, 0…1 (default 0.7).'),
    sfxLevel: num('Volume of the sound effects (default 0.5).'),
  },
  additionalProperties: false,
  $defs: {
    point, target, hold, cry,
    move: {
      type: 'object', required: ['to'],
      properties: { to: { $ref: '#/$defs/point' }, for: num('Seconds the move takes; without it the distance sets it.'), then: { $ref: '#/$defs/target', description: 'Where to face on arrival (default: the camera).' }, gait: { enum: GAITS, description: 'How the character moves. Without it the mood picks: happy skips along, sad shuffles.' } },
      additionalProperties: false,
    },
    line: {
      type: 'object', required: ['text'],
      properties: {
        text: str('The line.'),
        to: { type: ['string', 'number'], description: 'Who the line is said to: a cast member, "camera" to talk straight into the lens (the speaker follows the camera as it moves), or an angle in radians. Without it the listener is the previous or next speaker, else the nearest character, else the camera.' },
        face: bool('true turns the whole body to the listener, false only the head. By default the body turns nearly all the way.'),
        ...takeFields,
      },
      additionalProperties: false,
    },
    sound: { type: 'object', description: 'A sound effect: a built-in type or a file.', properties: sfxFields, additionalProperties: false },
    action, shot, step, member, set, design, scene, pattern,
  },
};

// ── Promo ──
const text = { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] };
const side = (which) => ({
  type: 'object',
  description: `before-after: the '${which}' state. Give image on both sides or on neither.`,
  properties: {
    label: str(`Small heading; default "${which === 'before' ? 'Before' : 'After'}".`),
    title: { ...text, description: 'A string is wrapped; a list is shown line by line.' },
    body: str(),
    image: str("A file in films/assets/. The two images are shown as one card and the 'after' image wipes over the 'before' one."),
    screen: { type: 'integer', minimum: 0, description: 'Phone products: the screen to show in this state.' },
  },
  additionalProperties: false,
});
const count = { oneOf: [{ type: 'integer', minimum: 1, maximum: 20 }, { type: 'string' }, { type: 'array', minItems: 1, items: { type: ['string', 'number'] } }] };
const enterField = { enum: ENTERS, description: 'How the text of this scene comes in: wave (letters rise in a wave), rise (lines come up from below), slide (from the side), wipe (uncovered left to right), mask-reveal (each line slides out from behind an edge), type (typed letter by letter), scale-pop (words pop up), blur-in (comes into focus), split-letters (letters close in from both sides), glitch (jitters into place), kinetic (word by word on the beat, big to small). Default: `enter` of the ad, else chosen by the design or the template.' };
const logoMoves = { enum: LOGO_MOVES, description: 'How the logo comes in: draw (its outlines are drawn, then filled), pop, spin, assemble (its parts, or tiles of it, fly together), shine (a light runs over it). Default pop.' };
const logoField = (d) => ({ description: d, oneOf: [{ type: 'string' }, { type: 'object', properties: { file: str('An image in films/assets/ (default: the brand logo).'), animate: logoMoves }, additionalProperties: false }] });
const sceneFields = {
  enter: enterField,
  for: num('Length in seconds; rounded to whole beats.'),
  kicker: str('Small heading above.'),
  title: { ...text, description: 'A string is wrapped; a list is shown line by line.' },
  tagline: str('hero, logo: a line under the title.'),
  body: str(),
  lines: { type: 'array', items: { type: 'string' }, description: 'text scene: big lines, alternately in the text and the accent colour.' },
  big: { type: 'boolean', description: 'text scene: true sets every line as large as the frame allows, edge to edge, one after another or stacked to fill the height.' },
  value: { type: ['string', 'number'], description: 'stat scene: the big figure.' },
  label: str('stat, countdown: a line under the figure.'),
  quote: str(), author: str(), role: str(),
  stars: { type: 'integer', minimum: 0, description: 'quote scene: star rating.' },
  button: str(), handle: str('A handle or URL under the button.'),
  screen: { description: 'Phone products: which screen to show. An index into product.screens, or a screen written here ({ "title": …, "value": … }, { "image": … } or { "video": … }).', oneOf: [{ type: 'integer', minimum: 0 }, { $ref: '#/$defs/screen' }] },
};
const mediaFields = {
  image: str('A file in films/assets/. A picture with a transparent background stands as a cut-out with a ground shadow; any other is a rounded card.'),
  video: str('A video file in films/assets/ (mp4 with H.264 is the safe choice). It is sought by frame number, so it renders exactly.'),
  loop: { type: 'boolean', description: 'video: start again at the end (default true); false holds the last frame.' },
  cutout: { type: 'boolean', description: 'image: force the cut-out look on or off. Default: on when more than 6% of the picture is transparent.' },
  shadow: { type: ['boolean', 'number'], description: 'Cut-out images: the ground shadow. false removes it, a number sets its strength (default 0.7).' },
  glow: { type: ['boolean', 'string'], description: 'Cut-out images: a soft rim of light behind the object. true uses the accent colour, a string is a colour.' },
};
const slideFields = {
  kicker: str('Small heading above.'), title: null, caption: str('The line under the title (`body` works too).'), body: str(),
  image: mediaFields.image, video: mediaFields.video, loop: mediaFields.loop, cutout: mediaFields.cutout, shadow: mediaFields.shadow, glow: mediaFields.glow,
  product: { $ref: '#/properties/product', description: 'A 3D product on this page instead of an image or a video.' },
  for: null,
};
const stepFields = {
  kicker: str('Small heading above. feature-tour writes "Step 01 / 03" here.'), title: null, body: str(),
  callout: str('A short label that points at a place on the phone screen.'),
  at: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, minItems: 2, maxItems: 2, description: 'Where the callout points: [x, y] on the screen, 0…1, [0, 0] is the top-left corner. Default: three places in turn down the middle.' },
  side: { enum: ['left', 'right'], description: 'Which side of the phone the callout label sits on (default right).' },
  screen: null,
  video: str('This step\'s phone screen: a video in films/assets/.'), image: str('This step\'s phone screen: an image in films/assets/.'), loop: mediaFields.loop,
  for: null,
};
const calloutFields = { callout: str('A short label that points at the product (needs a product).'), at: { description: 'Where the callout points: [x, y] on the product, 0…1, [0, 0] is its top-left corner (default [0.5, 0.36]). On the stage it can also be the name of a part of the product, e.g. "cap".', oneOf: [stepFields.at, { type: 'string' }] }, side: { enum: ['left', 'right'], description: 'Which side of the product the callout label sits on (default: left when the product stands beside the text, else right).' } };
const boxField = {
  type: 'object', description: 'unboxing / unbox scene: the box the product comes out of.',
  properties: { color: color('The base of the box (default off-white).'), lid: color('The lid (default: the accent colour).'), accent: color('The small rule on the front (default: the brand accent).'), ink: color('Colour of the printed name.'), label: str('The name printed on the lid and the front (default: brand.name).'), sub: str('A small line under the name on the lid.') },
  additionalProperties: false,
};
const vsSide = (who, d) => ({ description: `comparison / versus scene: the name of ${who} column (default ${d}). A string, or { "name": … }.`, oneOf: [{ type: 'string' }, { type: 'object', properties: { name: str() }, additionalProperties: false }] });
const vsCell = (d) => ({ type: ['boolean', 'string'], description: `true is a tick, false a cross, a short text ("2 days", "$0") is shown as written (default ${d}).` });
const vsRows = { type: 'array', minItems: 2, maxItems: 6, description: 'comparison / versus scene: the rows, 2 to 6. Each appears on the beat: our mark first, then theirs.', items: { type: 'object', required: ['label'], properties: { label: str('What is compared, e.g. "Free delivery".'), us: vsCell('true'), them: vsCell('false') }, additionalProperties: false } };
const priceFields = {
  was: { type: ['string', 'number'], description: 'price-drop / price scene: the old price, e.g. "$129". It is struck through. Optional: without it the price stands alone.' },
  now: { type: ['string', 'number'], description: 'price-drop / price scene: the new price, e.g. "$79". Its digits roll down and land on a beat.' },
  price: { type: ['string', 'number'], description: 'price scene, price-drop: a plain price, the same as `now` without a `was`, e.g. "$4.50". `label` or `body` is the line under it.' },
  badge: { type: ['string', 'boolean'], description: 'price-drop / price scene: the sticker on the product. Default: the saving worked out from the two prices ("-39%"); false for none.' },
  ends: str('price-drop / price scene: a pill under the price, e.g. "Ends Sunday". With `timer` it is the words before the clock (default "Ends in").'),
  timer: { type: 'string', pattern: '^\\d{1,2}(:[0-5]\\d){1,2}$', description: 'price-drop / price scene: a clock that counts down in real time, e.g. "11:59:59" or "09:59".' },
};
for (const o of [slideFields, stepFields]) { if ('title' in o) o.title = sceneFields.title; if ('screen' in o) o.screen = sceneFields.screen; o.for = sceneFields.for; }
// Işık sahnesi (stage) ve makro çekimler.
const partField = str('detail scene: the part of the product the macro shot fills the frame with. Every product has top, middle and base; perfume: cap, label, liquid, glass; tumbler: rim, ice, liquid, garnish, label; jar: lid, label; bottle: cap, neck, label, liquid; can: tab, label; watch: face, crown, strap; speaker: ring, grille; phone: screen; box: label; flacon: atomiser, collar, label, liquid, facets; lipstick: bullet, sleeve, cap, label; serum: dropper, pipette, drop, label, liquid; wine: capsule, neck, label, glass, liquid, stem; coffee: steam, crema, handle, label, saucer; earbuds: lid, buds, led, hinge.');
const fromField = str('detail scene: the part the focus starts on before it racks to `part`.');
const detailItem = { type: 'object', required: ['part'], properties: { part: partField, from: fromField, kicker: str('Small heading above the title.'), title: str(), body: str(), caption: str('Same as body.'), for: sceneFields.for }, additionalProperties: false };
const stageField = {
  description: 'Shoots the ad on a photographic light stage instead of the flat pattern background: studio lights, a reflecting floor, real glass and metal, depth of field and a film grade. true, a light rig, or an object. Needs a `product`. detail, splash, spray, pour and reveal scenes (and the premium template) turn it on by themselves.',
  oneOf: [
    { type: 'boolean' },
    { enum: STAGE_RIGS },
    {
      type: 'object',
      properties: {
        rig: { enum: STAGE_RIGS, description: 'The lights. softbox: a dark field with one big soft key (default). strips: two narrow strip lights that draw the edges. bright: a light, even high-key set.' },
        floor: { enum: STAGE_FLOORS, description: 'gloss: a polished mirror floor (default). wet: the mirror with a film of water on it. seamless: a matte sweep with a soft shadow (default with the bright rig).' },
        backdrop: { description: 'The colour behind the product: one colour, or [top, horizon]. Default: a dark shade of brand.colors.bg (the colours themselves with the bright rig).', oneOf: [color(), { type: 'array', items: color(), minItems: 2, maxItems: 2 }] },
        glow: { description: 'The pool of light on the backdrop behind the product: a colour (default brand.colors.glow), false for none, or { color, power }.', oneOf: [{ type: 'boolean' }, color(), { type: 'object', properties: { color: color(), power: { type: 'number', minimum: 0, description: '1 is the default strength.' } }, additionalProperties: false }] },
        dof: { description: 'Depth of field: false for none, or a strength from 0 to 3 (default 1).', oneOf: [{ type: 'boolean' }, { type: 'number', minimum: 0, maximum: 3 }] },
        grade: { description: 'The film grade: a name, or your own numbers.', oneOf: [{ enum: STAGE_GRADES }, { type: 'object', properties: { exposure: num(), contrast: num(), saturation: num(), lift: num(), shadows: color('Tint of the shadows.'), highlights: color('Tint of the highlights.') }, additionalProperties: false }] },
        dust: bool('Slow dust motes in the light.'),
        quality: { enum: ['auto', 'draft', 'standard', 'high'], description: 'auto (default): high on a GPU, draft on software GL (CI).' },
      },
      additionalProperties: false,
    },
  ],
};
// Aygıtlar ve "demo" sahnesi (src/kit/devices.js, devicefilm.js).
const unit01 = { type: 'number', minimum: 0, maximum: 1 }, spotXY = { type: 'array', items: unit01, minItems: 2, maxItems: 2 }, regionXY = { type: 'array', items: unit01, minItems: 4, maxItems: 4 };
const scrollField = { description: 'Where a tall screenshot is scrolled to: 0 (top) to 1 (bottom). In a `demo` scene the page travels there from where it was, over the length of the scene; { from, to, ease } sets both ends. A `zoom` scrolls to its part by itself.', oneOf: [unit01, { type: 'object', properties: { from: unit01, to: unit01, ease: { type: 'string', enum: EASES, description: 'The easing (default inOutSine).' } }, additionalProperties: false }] };
const cursorStop = { type: 'object', required: ['at'], properties: { at: { ...spotXY, description: '[x, y] on the picture, 0…1 from its top-left corner.' }, click: bool('false only moves there (default true).') }, additionalProperties: false };
const demoFields = {
  screen: { ...sceneFields.screen, description: 'Which screen of the device: an index into its screens, or a screen written here.' },
  screens: { type: 'array', minItems: 1, items: sceneFields.screen, description: 'demo scene: several screens in turn. The first click of the cursor opens the second one, and so on; without a cursor they change on the beat.' },
  transition: { enum: SCREEN_TRANSITIONS, description: 'demo scene: how the screen changes. push (slides in; default on phones and tablets), fade (default when a cursor clicks) or swap.' },
  scroll: scrollField,
  zoom: { ...regionXY, description: 'demo scene: the camera moves in on this part of the picture: [x, y, width, height], 0…1, from the top-left corner of the whole screenshot (tall ones too). `vithree capture` prints it.' },
  highlight: { description: 'demo scene: a part that lifts off the screen, [x, y, width, height]. Default: the part you zoom into, when the screen does not change; false for none.', oneOf: [{ type: 'boolean' }, regionXY] },
  cursor: { description: 'demo scene: a mouse pointer (a fingertip on phones and tablets). [x, y] moves there and clicks; { at, click }; or a list of those.', oneOf: [spotXY, cursorStop, { type: 'array', minItems: 1, items: { oneOf: [spotXY, cursorStop] } }] },
  device: { enum: DEVICES, description: 'demo scene: which device, when the product has one `beside` it (default: the product).' },
};
const badges = { type: 'array', minItems: 1, maxItems: 3, description: 'cta scene: generic "Get it on your phone" badges. A name, or your own words.', items: { oneOf: [{ enum: BADGES }, { type: 'object', required: ['icon'], properties: { icon: { enum: BADGES }, small: str('The small line.'), label: str('The big word.') }, additionalProperties: false }] } };
const promoScene = {
  type: 'object', required: ['type'],
  properties: {
    type: { enum: SCENE_TYPES },
    ...sceneFields,
    count: { ...count, description: 'countdown scene: 3 counts 3, 2, 1; a list is shown as written.' },
    every: num('countdown scene: seconds per number (default 1). versus scene: seconds per row (default two beats). Rounded to whole beats.'),
    before: { $ref: '#/$defs/before' },
    after: { $ref: '#/$defs/after' },
    at: { description: 'compare scene: where in the scene the wipe starts, 0…1 (default 0.5); snapped to a beat. step, feature scene: where the callout points, [x, y] on the phone screen or the product, 0…1 from the top-left corner; on the stage a feature scene can name a part of the product instead, e.g. "cap".', oneOf: [{ type: 'number', minimum: 0, maximum: 1 }, stepFields.at, { type: 'string' }] },
    part: partField, from: fromField,
    caption: slideFields.caption,
    image: str('slide scene: a picture in films/assets/. step scene: this step\'s phone screen.'),
    video: str('slide scene: a video in films/assets/. step scene: this step\'s phone screen.'),
    loop: mediaFields.loop, cutout: mediaFields.cutout, shadow: mediaFields.shadow, glow: mediaFields.glow,
    product: slideFields.product,
    callout: { ...stepFields.callout, description: 'step scene: a short label that points at a place on the phone screen. feature scene: a label that points at the product.' },
    side: { enum: ['left', 'right'], description: 'step, feature: which side of the product the callout label sits on.' },
    ...demoFields,
    version: { type: ['string', 'number'], description: 'release scene: the version in the badge, e.g. "v2.0".' }, date: { type: ['string', 'number'], description: 'release scene: a line under the title.' },
    badges,
    logo: logoField('logo scene: an image in films/assets/ (default brand.logo), or { "file", "animate" }.'),
    box: boxField,
    us: vsSide('our', 'brand.name'), them: vsSide('the other', '"Others"'), rows: vsRows,
    claim: str('versus scene: replaces the heading when the winning column lifts forward.'),
    ...priceFields,
  },
  additionalProperties: false,
};
const item = (extra = {}) => ({ type: 'object', properties: { kicker: str(), title: sceneFields.title, body: str(), button: str(), handle: str(), for: sceneFields.for, ...extra }, additionalProperties: false });

const promo = {
  $schema: DRAFT,
  title: 'vithree promo',
  description: 'An ad or social video for promo(). Put it in films/<id>.json. Either pick a template and fill its content fields, or write scenes yourself. See docs/promo.md.',
  type: 'object',
  anyOf: [{ required: ['template'] }, { required: ['scenes'] }],
  properties: {
    $schema: { type: 'string' },
    id: str('Composition id. Default: the file name.'),
    vars: { type: 'object', description: 'Default values for the {{name}} places in this file. Write {{name}} inside any text, or as a whole value to pass a number, a colour or a list. `render --set name=Ada`, `--vars one.json` or `--data people.csv` (one video per row) replace them.' },
    template: {
      description: `Which template turns the content fields into scenes. Built in: ${TEMPLATES.join(', ')}. Other names are accepted here because JavaScript can register more (TEMPLATES in vithree/kit); an unknown name is reported when the film is compiled.`,
      anyOf: [{ enum: TEMPLATES }, { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$' }],
    },
    format: { enum: FORMATS, description: 'wide 1920x1080 (default), square 1080x1080, portrait 1080x1350, reel/story 1080x1920.' },
    formats: { type: 'array', items: { enum: FORMATS }, minItems: 1, description: 'Render several formats from one file: <id>, <id>-reel, <id>-square… (JSON files only).' },
    size: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2, description: '[width, height] in pixels; overrides `format`.' },
    enter: { ...enterField, description: 'How titles come in, for the whole ad; a scene can set its own. See `enter` of a scene for the names.' },
    fps: num('Frames per second (default 30).'),
    seed: { type: 'integer', description: 'Places the floating shapes differently (default 21).' },
    design: { description: "One seed for the ad's whole look: palette, background pattern, typeface, and the family and finish of the floating shapes. Any word or number. brand.colors, brand.pattern, brand.typeface and shapeStyle win over it.", type: ['string', 'number', 'boolean'] },
    brand: {
      description: 'The brand: an object, or the name of a brand kit, a file in films/brands/ ("brand": "sprout" reads films/brands/sprout.json). A kit holds the same fields as this object and may add music, design and shapeStyle, which apply when the ad does not set its own.',
      type: ['object', 'string'],
      properties: {
        kit: str('Start from films/brands/<kit>.json; the fields written here win.'),
        handle: str('A handle or address shown under the button of a cta scene that has no handle of its own.'),
        url: str('Used like `handle` when there is no handle.'),
        name: str('Default product label, and the title of hero and logo scenes when there is no headline.'),
        logo: logoField('A file in films/assets/, or { "file", "animate" }. Shown small in a corner after the first scene, and large in a logo scene.'),
        colors: {
          type: 'object',
          properties: {
            bg: { oneOf: [color(), { type: 'array', items: color(), minItems: 2, maxItems: 2 }], description: 'Background, or a top-to-bottom gradient.' },
            accent: color('Figures, kickers, the button.'), text: color('Text colour.'), glow: color('The light behind the product.'), buttonText: color('Text on the button.'),
            shapes: { type: 'array', items: color(), description: 'Colours of the floating shapes.' },
          },
          additionalProperties: false,
        },
        pattern: {
          description: 'A pattern printed in one colour over the background gradient. A name ("hero:topography", "memphis", "icon:sparkle"), a seed number, false for none, or an object. See docs/patterns.md.',
          anyOf: [
            { type: ['string', 'number', 'boolean'] },
            { type: 'object', properties: { use: seed('"<family>:<name>", a bare name, or a seed.'), seed: seed(), n: num('Motifs across one tile.'), color: color('Print colour (default: the accent).'), amount: num('Strength, 0…1 (default 0.16).'), tiles: num('Tiles across the frame height (default 4).') } },
          ],
        },
        typeface: { description: typefaceText, type: ['string', 'number'], examples: TYPEFACES },
      },
      additionalProperties: false,
    },
    shapeStyle: { type: ['object', 'string'], description: 'What moves behind the product. `gradient` (soft blobs of the brand colours), `glass` (frosted slabs), `lines` (thin rings) and `paper` (cut-paper layers) are drawn into the background; the other families are solid shapes that float, and only they take a `finish`. A name alone is the family. Default: chosen by the template.', properties: { family: { enum: SHAPE_FAMILY }, finish: { enum: SHAPE_FINISH } }, additionalProperties: false },
    background: { enum: ['transparent'], description: 'Leaves the background out: the ad is rendered see-through, as webm (VP9 with alpha) or, with --as mov, ProRes 4444, to lay over other footage. Decorations drawn into the background (gradient, glass, lines, paper) go with it; floating solids stay. Not with a stage.' },
    shapes: { oneOf: [{ type: 'boolean' }, { type: 'integer', minimum: 0 }], description: 'Decorations behind the product: false removes them, a number asks for that many floating solids.' },
    product: {
      type: 'object',
      description: 'The 3D product in the middle of the ad. Without it the ad is text only (feature-tour brings a phone of its own).',
      properties: {
        kind: { enum: PRODUCTS, description: 'Default: video when `video` is given, image when `image` is given, else can.' },
        label: str('Text on the product (default: brand.name).'), sub: str('A smaller line on the label.'),
        color: color('Main colour.'), accent: color('Second colour (default: the brand accent).'), ink: color('Label text colour.'),
        image: str('kind image: a file in films/assets/. A picture with a transparent background stands as a cut-out with a ground shadow; any other is a rounded card. On a phone with no `screens`: the screen.'),
        video: str('kind video: a video file in films/assets/, shown as a framed card. On a phone with no `screens`: the screen.'),
        loop: mediaFields.loop, cutout: mediaFields.cutout, shadow: mediaFields.shadow, glow: mediaFields.glow,
        shape: str('kind model, instead of url: a Sculta script that builds the product, such as "body = cyl(0.03, 0.1) | mat(\\"steel\\", metallic=1)", or a .sculta file in films/assets/. Sizes are metres. Needs `npm install sculta-3d`.'),
        url: str('kind model: a glTF/GLB in public/, e.g. "/models/shoe.glb". kind browser: the address typed into the bar (default: brand.url or brand.handle).'),
        tab: str('browser: the name on the tab (default: the label).'), theme: { enum: ['light', 'dark'], description: 'browser: the window frame. Default: chosen from the page.' }, icon: str('browser: the icon on the tab, a file in films/assets/ (default: brand.logo).'),
        beside: { type: 'object', required: ['kind'], description: 'A second, different device next to this one (app-launch: a tablet beside the phone).', properties: { kind: { enum: DEVICES }, screens: { type: 'array', items: { $ref: '#/$defs/screen' } }, color: color(), url: str(), tab: str(), theme: { enum: ['light', 'dark'] }, label: str() }, additionalProperties: false },
        liquid: color('perfume, tumbler, bottle, flacon, serum, wine, coffee: the colour of the liquid as it looks in the lit glass. (In a perfume or flacon it deepens, as in thick crystal.) A bottle without it holds clear water, or beer when the glass is brown.'),
        shade: color('lipstick: the colour of the lipstick itself (`color` is the lacquer of the case).'),
        glass: { description: 'perfume, tumbler, bottle, flacon, serum: a colour tints the glass; true or nothing leaves it clear (a bottle on the stage takes `color`). wine: false removes the wine glass that stands beside the bottle (`color` tints the bottle).', oneOf: [{ type: 'boolean' }, color()] },
        cap: { description: 'perfume, jar, bottle, lipstick: the metal of the cap, lid or sleeve; flacon: the atomiser and collar; serum: the dropper; wine: the foil capsule. A name or any colour.', oneOf: [{ enum: CAP_METALS }, color()] },
        condensation: bool('Beads of water on the product, some running down (perfume, tumbler, jar, flacon, serum, wine; bottle and can on the stage).'),
        steam: bool('coffee: steam rising from the cup (default true).'),
        twist: { type: 'number', minimum: 0, maximum: 1, description: 'lipstick: how far the lipstick is wound out, 0 (in) to 1 (fully out, the default). It turns out in the first two seconds.' },
        open: { type: 'number', minimum: 0, maximum: 1, description: 'earbuds: how far the lid of the case is open, 0 (closed) to 1 (wide open). Default 0.65.' },
        bubbles: bool('tumbler: bubbles rise through the drink.'),
        ice: { description: 'tumbler: ice cubes; true is three, or a number from 0 to 5.', oneOf: [{ type: 'boolean' }, { type: 'integer', minimum: 0, maximum: 5 }] },
        garnish: { description: 'tumbler: one piece or a list of up to 3. Citrus sits on the rim as a wheel or a half slice.', oneOf: [{ type: 'boolean' }, { $ref: '#/$defs/garnish' }, { type: 'array', maxItems: 3, items: { $ref: '#/$defs/garnish' } }] },
        print: { description: 'tumbler: how the name on the glass is printed. A finish or any colour; prints `label`, else brand.name. (`label` alone prints it in white.)', oneOf: [{ enum: PRINTS }, color()] },
        fill: { type: 'number', minimum: 0, maximum: 1, description: 'perfume, tumbler, bottle, flacon, serum: how full, 0 (empty) to 1. wine: how full the wine glass is.' },
        screens: {
          type: 'array', description: 'phone, tablet, laptop, desktop, browser: the screens; scenes pick one with `screen` or `screens`. hero shows the first; stat and cta keep the last one shown unless they name one (on a phone without demo scenes, cta goes back to the first).',
          items: { $ref: '#/$defs/screen' },
        },
      },
      additionalProperties: false,
    },
    music: {
      description: 'The built-in score: a style name (default upbeat), false for silence, or { style, bpm, level }. Or a track from films/music/: { file, bpm, offset, level }; `vithree tempo <file>` measures bpm and offset.',
      oneOf: [
        { enum: [...MUSIC, false] },
        { type: 'object', properties: { style: { enum: MUSIC }, file: str('A file in films/music/.'), bpm: num('Tempo (default 118). Scene lengths are rounded to whole beats.'), offset: num('file: seconds to skip at the start of the track.'), level: num('Volume (default 0.8).') }, additionalProperties: false },
      ],
    },
    peak: num('The finished mix is scaled so that its loudest sample reaches this level, 0…1 (default 0.75).'),
    sfxLevel: num('Volume of the sound effects (default 0.4).'),
    headline: { ...text, description: 'The main title. A list is shown line by line where the template opens on a text scene. sale shows it as the line under the figure; reel uses it when there is no hook; in testimonial, before-after, carousel and feature-tour it is optional and adds an opening scene; unboxing shows it when the lid opens; comparison shows it beside the table; price-drop shows it above the prices; premium shows it beside the product after the reveal.' },
    tagline: str('product-launch, app-promo, event, countdown, logo-sting, feature-tour, unboxing, premium: the line under the headline.'),
    kicker: str('reel, testimonial, sale, countdown, before-after, carousel, comparison, price-drop: small heading above. feature-tour: the word before the step number (default "Step"). unboxing: the words shown before the box opens (default "Just landed"). premium: the small words over the opening light sweep.'),
    hook: { ...text, description: 'reel: the opening lines.' },
    points: { type: 'array', description: 'reel: one scene each.', items: item() },
    features: { type: 'array', description: 'product-launch, app-promo, unboxing, premium: one scene each. With a `callout`, a label points at the product. website-launch, app-launch: one demo scene each, with `zoom`, `screens`, `cursor` and the rest.', items: item({ screen: sceneFields.screen, ...calloutFields, ...demoFields }) },
    quotes: { type: 'array', description: 'testimonial: one scene each.', items: { type: 'object', properties: { quote: str(), author: str(), role: str(), stars: sceneFields.stars, kicker: str(), for: sceneFields.for }, additionalProperties: false } },
    cta: { type: 'object', description: 'The closing call to action.', properties: { kicker: str(), title: sceneFields.title, body: str(), button: str(), handle: sceneFields.handle, screen: sceneFields.screen, badges, for: sceneFields.for }, additionalProperties: false },
    discount: { type: ['string', 'number'], description: 'sale: the big figure, e.g. "-40%".' },
    lines: { type: 'array', items: { type: 'string' }, description: 'sale: detail lines.' },
    date: { type: ['string', 'number'], description: 'event: the big figure. changelog: the line under the title.' },
    place: str('event: the line under the date.'),
    lineup: { ...text, description: 'event: names, one per line.' },
    lineupTitle: str('event: heading of the line-up scene (default "Line-up").'),
    count: { ...count, description: 'countdown: 3 counts 3, 2, 1. A list is shown as written: ["3", "2", "1", "GO"]; one value (["3"] with label "days left") holds still.' },
    label: str('countdown: a line under the number, e.g. "days to go".'),
    every: num('countdown: seconds per number (default 1). carousel: seconds per page (default 2.8). feature-tour: seconds per step (default 3.4). comparison: seconds per row (default two beats). Rounded to whole beats.'),
    items: { type: 'array', minItems: 1, maxItems: 8, description: 'carousel: the pages, 2 to 8. Each has an image, a video or a product, or only text. changelog: the changes, 1 to 6, one demo scene each.', items: { type: 'object', properties: { ...slideFields, tag: str('changelog: the word before the number, e.g. "New", "Improved", "Fixed".'), ...calloutFields, ...demoFields }, additionalProperties: false } },
    steps: { type: 'array', minItems: 1, maxItems: 6, description: 'feature-tour: the steps, 2 to 6. Each needs a title or a callout. Step n shows phone screen n unless it names or carries its own. saas-demo: the steps, 1 to 6, one demo scene each.', items: { type: 'object', properties: { ...stepFields, ...demoFields }, additionalProperties: false } },
    stepLabel: str('saas-demo: the word before the step number (default "Step").'),
    stat: { type: 'object', description: 'saas-demo: one figure before the call to action. Use a number you can prove.', properties: { value: { type: ['string', 'number'] }, label: str(), kicker: str(), for: sceneFields.for }, additionalProperties: false },
    tour: { description: 'website-launch: the scene that scrolls through the whole page. Words for it, or false to leave it out.', oneOf: [{ type: 'boolean' }, { type: 'object', properties: { kicker: str(), title: sceneFields.title, body: str(), scroll: scrollField, for: sceneFields.for }, additionalProperties: false }] },
    version: { type: ['string', 'number'], description: 'changelog: the version in the opening badge, e.g. "v2.0".' },
    pager: { type: 'boolean', description: 'carousel, feature-tour: false hides the page dots / step bar.' },
    box: boxField,
    us: vsSide('our', 'brand.name'), them: vsSide('the other', '"Others"'), rows: vsRows,
    claim: str('comparison: the line that replaces the headline when the winning column lifts forward, e.g. "Five out of five."'),
    skills: skillsField,
    ...priceFields,
    before: { $ref: '#/$defs/before' },
    after: { $ref: '#/$defs/after' },
    for: num('logo-sting: length in seconds (default 3.2); rounded to whole beats.'),
    stage: stageField,
    details: { type: 'array', description: 'premium: one macro shot each, on a named part of the product.', items: detailItem },
    spray: { description: 'premium: the atomiser is pressed and a fine backlit mist opens beside the product (a product with an atomiser: flacon). true, or the words shown with it.', oneOf: [{ type: 'boolean' }, { type: 'object', properties: { kicker: str(), title: str(), body: str(), for: sceneFields.for }, additionalProperties: false }] },
    pour: { description: 'premium: the drink is poured into the glass (a tumbler). true, or the words shown with it.', oneOf: [{ type: 'boolean' }, { type: 'object', properties: { kicker: str(), title: str(), body: str(), for: sceneFields.for }, additionalProperties: false }] },
    splash: { description: 'premium: a drop falls beside the product and throws up a crown. true, or the words shown with it.', oneOf: [{ type: 'boolean' }, { type: 'object', properties: { kicker: str(), title: str(), body: str(), for: sceneFields.for }, additionalProperties: false }] },
    scenes: { type: 'array', minItems: 1, items: promoScene, description: 'Your own structure instead of a template.' },
  },
  additionalProperties: false,
  $defs: {
    before: side('before'), after: side('after'),
    garnish: { oneOf: [{ enum: GARNISHES }, { type: 'object', required: ['kind'], properties: { kind: { enum: GARNISHES }, cut: { enum: CITRUS_CUTS, description: 'Citrus: a whole wheel (default) or a half slice.' } }, additionalProperties: false }] },
    screen: {
      type: 'object',
      description: 'One screen of a phone or another device: a drawn app screen (title, value, note, heading, chart, items), an image, or a video.',
      properties: {
        title: str('Drawn screen: the small line in the card (default "Overview").'), value: str('Drawn screen: the big figure.'), note: str('Drawn screen: a line under the figure.'), heading: str('Drawn screen: heading of the list (default "Recent").'),
        chart: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, description: 'Drawn screen: bar heights, 0…1.' },
        items: { type: 'array', items: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 2 }, description: 'Drawn screen: rows of [label, value].' },
        bg: color('Screen background (also behind an image that does not fill the screen).'), accent: color('Drawn screen: card and bar colour (default: the product accent).'), accent2: color('Drawn screen: the far end of the card gradient.'),
        image: str('A screenshot in films/assets/; it fills the screen.'),
        video: str('A screen recording in films/assets/; it fills the screen.'),
        loop: mediaFields.loop,
        start: num('video: seconds into the clip at which it begins each time the screen appears (default 0).'),
        scroll: scrollField, bar: bool('phone: keep the strip with the notch free, in the colour of the top of the page (screenshots from `vithree capture --device phone`).'),
        chrome: { type: 'boolean', description: 'image, video: false leaves out the drawn notch and home bar.' },
      },
      additionalProperties: false,
    },
  },
};

const write = (file, obj) => writeFileSync(resolve(repo, file), JSON.stringify(obj, null, 2) + '\n');
write('docs/screenplay.schema.json', screenplay);
write('docs/promo.schema.json', promo);
console.log('written');
