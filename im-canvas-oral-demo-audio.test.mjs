import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ORAL_DEMO_COPY } from './im-canvas-oral-demo-copy.js';
import { ORAL_DEMO_AUDIO, oralDemoAudio, needsOralDemoAudioUpgrade } from './im-canvas-oral-demo-audio.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';

const row = { scriptRevision: 3, humanId: 'oral-caige', voiceId: 'oral-caige-voice' };
const script = { body: ORAL_DEMO_COPY, revision: 3 };
test('Caige demo uses synthesized narration with the measured duration and current binding', async () => {
  const api = createProductionAdapters({ delayMs: 0 });
  const audio = await api.audio.generate({ script, row });
  const manifest = JSON.parse(await readFile(new URL('../output/口播音频/manifest.json', import.meta.url)));
  assert.equal(audio.src, manifest.source);
  assert.equal(audio.duration, manifest.duration);
  assert.equal(audio.synthesis.body, manifest.body);
  assert.equal(audio.scriptRevision, row.scriptRevision);
  assert.equal((await api.quality.checkAudio({ audio, row })).passed, true);
  assert.ok((await readFile(new URL(audio.src, import.meta.url))).byteLength > 100000);
  await assert.rejects(api.audio.generate({ script: { ...script, revision: 2 }, row }), /版本已变化/u);
});
test('different words or voice never match the prerendered narration', () => {
  assert.equal(oralDemoAudio({ ...script, body: ORAL_DEMO_COPY.replace(/\n/gu, ' ') }, row), ORAL_DEMO_AUDIO);
  assert.equal(oralDemoAudio({ ...script, body: ORAL_DEMO_COPY.replace('4.77', '4.95') }, row), undefined);
  assert.equal(oralDemoAudio(script, { ...row, voiceId: 'oral-feifei-voice' }), undefined);
});
test('migration targets only the old mock reference clip', () => {
  const legacy = { mode: 'mock', src: 'assets/oral-presenters/财哥/直男财经.mp3' };
  assert.equal(needsOralDemoAudioUpgrade(legacy, script, row), true);
  assert.equal(needsOralDemoAudioUpgrade({ ...legacy, src: ORAL_DEMO_AUDIO.src }, script, row), false);
  assert.equal(needsOralDemoAudioUpgrade({ ...legacy, mode: 'api' }, script, row), false);
  assert.equal(needsOralDemoAudioUpgrade(legacy, { ...script, body: '已编辑的正文' }, row), false);
});
