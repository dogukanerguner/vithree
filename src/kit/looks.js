// Görsel diller ("look"): bir filmin boyası, yazısı ve son rötuşu. Dekor ve çizgi dili setten gelir (sets.js → style).
// Her look aynı adlı ressam setini varsayılan yapar; istenirse başka setlerle de birlikte kullanılabilir.
import fraunces900 from '@fontsource/fraunces/files/fraunces-latin-900-normal.woff?url';
import fraunces700i from '@fontsource/fraunces/files/fraunces-latin-700-italic.woff?url';
import fraunces700 from '@fontsource/fraunces/files/fraunces-latin-700-normal.woff?url';
import zen400 from '@fontsource/zen-antique/files/zen-antique-latin-400-normal.woff?url';
import cinzel900 from '@fontsource/cinzel/files/cinzel-latin-900-normal.woff?url';
import cinzel700 from '@fontsource/cinzel/files/cinzel-latin-700-normal.woff?url';
import cormorant700i from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-italic.woff?url';
import cormorant700 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff?url';

export const LOOKS = {
  // Kalın, akan fırça darbeleri; sarı yazı, lacivert gece.
  'starry-night': {
    set: 'starry-night',
    paint: { stroke: 1, size: 19, stretch: 3.4, swirl: 1, edge: 0.24, vary: 0.13, boil: 6, weave: 0.6 },
    fx: { vignette: 0.55, bloom: 0.35, grain: 0.006 },
    fonts: [['Fraunces', fraunces900, { weight: '900' }], ['Fraunces', fraunces700, { weight: '700' }], ['Fraunces', fraunces700i, { weight: '700', style: 'italic' }]],
    title: { font: '900 240px Fraunces', color: '#f7d154', ink: '#0f1a38' },
    sub: { font: 'italic 700 80px Fraunces', color: '#eef2fc', ink: '#0f1a38' },
    subtitle: { font: '700 60px Fraunces', bg: 'rgba(15, 26, 56, 0.88)', text: '#eef2fc', border: '#f7d154', borderWidth: 3 },
  },
  // Düz renkler, mürekkep kontur, kâğıt dokusu.
  'great-wave': {
    set: 'great-wave',
    paint: { paper: 1, posterize: 0 },
    fx: { vignette: 0.18, bloom: 0, grain: 0.004, aberration: 0, tone: 'neutral' },
    fonts: [['Zen Antique', zen400, { weight: '400' }]],
    title: { font: '400 240px "Zen Antique"', color: '#2b2b2b', ink: '#b5442c', spacing: 0.05 },
    sub: { font: '400 80px "Zen Antique"', color: '#1b4470', ink: '#f2e8d5' },
    subtitle: { font: '400 60px "Zen Antique"', bg: '#f2e8d5', text: '#2b2b2b', label: '#b5442c', border: '#2b2b2b', borderWidth: 5, radius: 8 },
  },
  // Krem tuvalde saf geometri.
  composition: {
    set: 'composition',
    paint: { paper: 0.55 },
    fx: { vignette: 0.12, bloom: 0, grain: 0.004, aberration: 0, tone: 'neutral' },
    fonts: [],
    title: { font: '900 240px Inter', color: '#1d1b1a', ink: '#d4462e' },
    sub: { font: '700 80px Inter', color: '#2660a4', ink: '#f4efe6' },
    subtitle: { bg: '#1d1b1a', text: '#f4efe6', label: '#e8a13c', radius: 0 },
  },
  // Karanlıkta parlayan altın.
  'gold-leaf': {
    set: 'gold-leaf',
    paint: { weave: 0.35, paper: 0.3 },
    fx: { vignette: 0.7, bloom: 0.32, grain: 0.008 },
    fonts: [['Cinzel', cinzel900, { weight: '900' }], ['Cinzel', cinzel700, { weight: '700' }]],
    title: { font: '900 240px Cinzel', color: '#e8cf6a', ink: '#3a2a0c', intensity: 1.5, spacing: 0.06 },
    sub: { font: '700 80px Cinzel', color: '#d8cfc0', ink: '#1c1710' },
    subtitle: { font: '700 56px Cinzel', bg: 'rgba(28, 23, 16, 0.9)', text: '#e8cf6a', label: '#d8cfc0', border: '#c9a227', borderWidth: 3, radius: 10 },
  },
  // Kontursuz, kısa fırça dokunuşları; ışık her şeydir.
  'water-lilies': {
    set: 'water-lilies',
    paint: { stroke: 1, size: 13, stretch: 1.9, swirl: 0.18, angle: 0.1, edge: 0.2, vary: 0.1, boil: 6, weave: 0.7 },
    fx: { vignette: 0.25, bloom: 0.3, grain: 0.006, aberration: 0 },
    fonts: [['Cormorant Garamond', cormorant700, { weight: '700' }], ['Cormorant Garamond', cormorant700i, { weight: '700', style: 'italic' }]],
    title: { font: 'italic 700 240px "Cormorant Garamond"', color: '#3d3850', ink: '#f6ede6' },
    sub: { font: '700 84px "Cormorant Garamond"', color: '#5a6a88', ink: '#f6ede6' },
    subtitle: { font: '700 68px "Cormorant Garamond"', bg: 'rgba(246, 237, 230, 0.9)', text: '#3d3850', label: '#8a4a5a' },
  },
};
export const LOOK_NAMES = Object.keys(LOOKS);
