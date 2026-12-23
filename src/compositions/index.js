// Kompozisyon kaydı: buraya eklenen her şey stüdyoda ve CLI'de görünür.
import showreel from './showreel/index.js';
import littleBot from './little-bot/index.js';
import hello from './hello.js';

export const compositions = { [littleBot.id]: littleBot, [showreel.id]: showreel, [hello.id]: hello };
