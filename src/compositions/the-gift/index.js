// "The Gift" — iki mekânlı, eşyalı bir senaryo filmi: gündüz çayırı → gece.
import { film } from 'vithree/kit';

export default film({
  id: 'the-gift',
  music: { file: 'meadow-hello.mp3', level: 0.42, offset: 12 },
  cast: {
    pip: { kind: 'critter', color: '#ff9ec2', accent: '#ff6b8a', limbColor: '#e0709a' },
    bolt: { kind: 'robot', color: '#2ec4b6', accent: '#ff8a3d' },
    gift: { kind: 'gift', color: '#7b5cff', accent: '#ffd23f' },
    balloon: { kind: 'balloon', color: '#ff5d73', hidden: true },
  },
  scenes: [
    {
      set: 'meadow',
      cast: { pip: { at: [-4.5, 0] }, gift: { at: [0.6, 0.3] }, bolt: false, balloon: false },
      script: [
        { shot: 'wide', title: 'THE GIFT', sub: 'two places, one screenplay', for: 2.6 },
        { shot: 'full:pip', pip: ['walk', { to: [-0.4, 0.3], then: 'gift' }] },
        { shot: 'two:pip,gift', pip: 'surprise' },
        { pip: ['say', 'A present! But for who?'] },
        { pip: ['hold', 'gift'], for: 0.8 },
        { shot: 'close:pip', pip: ['mood', 'happy'], for: 0.3 },
        { pip: ['say', 'I know. For Bolt!'] },
        { shot: 'wide', pip: ['walk', { to: [5.5, 0.3] }] },
      ],
    },
    {
      set: 'night',
      cast: { bolt: { at: [1.2, 0], mood: 'sad' }, pip: { at: [-6, 0.2] }, gift: { heldBy: 'pip' }, balloon: { at: [1.9, 0.6] } },
      script: [
        { shot: 'full:bolt', bolt: 'sad' },
        { shot: 'close:bolt', bolt: ['say', 'Nobody remembered my day...'] },
        { shot: 'wide', pip: ['walk', { to: [-0.5, 0.2], then: 'bolt' }], bolt: ['look', 'pip'] },
        { shot: 'two:pip,bolt', pip: ['say', 'Surprise!'], bolt: ['mood', 'wow'] },
        { pip: ['give', { prop: 'gift', to: 'bolt' }] },
        { shot: 'close:bolt', bolt: ['say', 'For me?'] },
        { shot: 'two:pip,bolt', bolt: ['drop', 'gift'], pip: 'nod' },
        { balloon: 'show', bolt: 'surprise', sfx: 'sparkle', for: 1 },
        { bolt: ['hold', 'balloon'], pip: 'cheer', for: 1.6 },
        { shot: 'close:bolt', bolt: ['mood', 'happy'], for: 0.3 },
        { bolt: ['say', 'Best day ever!'] },
        { shot: 'low', title: 'THE END', pip: 'wave', bolt: 'cheer', for: 2.8 },
      ],
    },
  ],
});
