// Replikler tek yerde: müzik (ses), hikâye (dudak senkronu) ve altyazılar aynı zamanlamayı paylaşır.
import { speech } from 'vithree';

export const FPS = 60;
const VOICES = {
  bot: { pitch: 290, wave: 'square', rate: 12, gain: 0.13, name: 'BOT', color: '#7ff4ff' },
  star: { pitch: 640, wave: 'triangle', rate: 13, gain: 0.24, name: 'STAR', color: '#ffd23f' },
};
const line = (who, text, at, opt = {}) => ({ who, ...VOICES[who], ...speech(text, { at, ...VOICES[who], ...opt }) });

export const LINES = [
  line('bot', 'Whoa... a star!', 8.4),
  line('bot', 'Too high...', 14.7, { rate: 10, pitch: 240 }),
  line('star', 'Hm?', 16.8),
  line('star', 'Hehe!', 17.9),
  line('star', 'Hi!', 21.8),
  line('bot', 'Hi!!', 22.5),
  line('star', "Let's dance!", 23.1, { rate: 15 }),
];

export const mouthOf = (who, time) => LINES.reduce((m, l) => (l.who === who ? Math.max(m, l.mouth(time)) : m), 0);
export const SUBTITLES = LINES.map((l) => ({ from: Math.round(l.start * FPS) - 3, to: Math.round(l.end * FPS) + 18, text: l.text, speaker: l.name, color: l.color }));
