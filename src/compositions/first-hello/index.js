// "First Hello" — tamamı senaryo olarak yazılmış bir kısa film. Karakterler, dekor, kamera,
// müzik, ses efektleri, dudak senkronu ve altyazılar kit tarafından üretilir.
import { film } from 'vithree/kit';

export const spec = {
  id: 'first-hello',
  set: 'meadow',
  music: { file: 'meadow-hello.mp3', level: 0.5 },
  cast: {
    pip: { kind: 'critter', color: '#ff9ec2', accent: '#ff6b8a', limbColor: '#e0709a', at: [-5.2, 0.2] },
    bolt: { kind: 'robot', color: '#2ec4b6', accent: '#ff8a3d', at: [1.5, 0], facing: 0.5 },
    moss: { kind: 'blob', color: '#9ad94f', accent: '#5fae3a', limbColor: '#5fae3a', at: [3.4, -1.6], hidden: true, voice: { pitch: 620, rate: 14 } },
  },
  script: [
    { shot: 'wide', title: 'FIRST HELLO', sub: 'a film written as a screenplay', for: 2.6 },
    { shot: 'full:pip', pip: ['walk', { to: [-0.6, 0.2] }], bolt: ['look', 1.1] },
    { shot: 'two:pip,bolt', pip: ['look', 'bolt'], for: 0.5 },
    { pip: ['say', 'Um... hello?'] },
    { shot: 'close:bolt', bolt: 'surprise' },
    { bolt: ['look', 'pip'], for: 0.5 },
    { bolt: ['say', 'Oh! A visitor!'] },
    { shot: 'two:pip,bolt', bolt: 'wave', pip: 'hop' },
    { shot: 'close:pip', pip: ['say', 'Do you want to be friends?'] },
    { shot: 'close:bolt', bolt: 'nod', for: 1 },
    { bolt: ['say', 'Yes. Yes I do!'] },
    { shot: 'wide', moss: 'show', pip: 'cheer', bolt: 'jump' },
    { moss: ['walk', { to: [3.0, 0.5], then: 'bolt' }], pip: ['look', 'moss'], bolt: ['look', 'moss'] },
    { shot: 'medium:moss', moss: ['say', 'Me too! Me too!'] },
    { shot: 'wide', via: 'fade', pip: ['dance', { for: 4.5 }], bolt: ['dance', { for: 4.5 }], moss: ['dance', { for: 4.5 }] },
    { shot: 'low', pip: 'look', bolt: 'look', moss: 'look', for: 0.4 },
    { title: 'THE END', sub: 'made with vithree', pip: 'wave', bolt: 'wave', moss: 'cheer', for: 2.8 },
  ],
};

export default film(spec);
// Aynı senaryo, dikey ekran için: tek satır.
export const vertical = film({ ...spec, id: 'first-hello-vertical', size: [1080, 1920], voices: 'first-hello' });
