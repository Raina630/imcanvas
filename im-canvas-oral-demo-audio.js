import { ORAL_DEMO_COPY } from './im-canvas-oral-demo-copy.js';

// Pre-rendered locally from this exact narration and Caige's reference voice.
// Matching the copy prevents an edited script from reusing unrelated speech.
export const ORAL_DEMO_AUDIO = Object.freeze({
  src: 'assets/oral-audio/caige-ls9-demo-v1.mp3',
  duration: 63.38,
  voiceId: 'oral-caige-voice',
  version: 'caige-ls9-demo-v1',
});
const compact = text => String(text || '').replace(/\s/gu, '');
export function oralDemoAudio(script, row) {
  return row?.voiceId === ORAL_DEMO_AUDIO.voiceId && compact(script?.body) === compact(ORAL_DEMO_COPY)
    ? ORAL_DEMO_AUDIO : undefined;
}
export function needsOralDemoAudioUpgrade(audio, script, row) {
  return Boolean(oralDemoAudio(script, row) && audio?.mode === 'mock' &&
    audio.src === 'assets/oral-presenters/财哥/直男财经.mp3');
}
