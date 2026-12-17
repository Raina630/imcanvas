import { ORAL_VOICES } from './im-canvas-production-assets.js';

const caigeVoice = ORAL_VOICES.find(voice => voice.id === 'oral-caige-voice');
export const DEFAULT_MIXCUT_VOICE_ID = caigeVoice.id;

const namedVoices = [
  ['sport-voice', '元气青年', '语速明快、声线清亮，元气满满的青年男声'],
  ['dh-elegant-voice', '暖意女声', '语调舒缓、语气和煦，暖意融融的治愈女声'],
  ['casual-voice', 'Vivi 2.0', '语调平稳、咬字柔和，自带治愈安抚力的女声音色'],
  ['dh-french-voice', '贴心女生', '语调温柔、语气亲切，像闺蜜般贴心的治愈女声'],
  ['dh-sweet-cool-voice', '甜美悦悦', '声线甜美软糯、语气娇俏，元气满满的甜妹音'],
  ['dh-campus-voice', '阳光青年', '声音明亮、表达自然，轻松有活力的青年音色'],
];

// Share the presenter's original voice record, including the audition source.
export const MIXCUT_VOICES = [
  caigeVoice,
  ...namedVoices.map(([id, name, description]) => ({ ...ORAL_VOICES.find(voice => voice.id === id), name, description })),
  ...ORAL_VOICES.filter(voice => voice.id !== DEFAULT_MIXCUT_VOICE_ID && !namedVoices.some(([id]) => id === voice.id)),
];
