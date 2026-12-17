import test from 'node:test';
import assert from 'node:assert/strict';
import { oralAssetFromLibrary } from './im-canvas-oral-asset-library.js';
import { DIGITAL_HUMANS } from './im-canvas-production-assets.js';

test('public human library aliases retain the canonical assigned identity', async () => {
  const human = DIGITAL_HUMANS[0];
  const selected = await oralAssetFromLibrary('human', { id: 'public-alias', type: 'person', name: human.name, source: 'public-person', src: human.avatar });
  assert.equal(selected.humanId, human.id);
  assert.equal(selected.ref.id, human.id);
  assert.equal(selected.libraryRef.id, 'public-alias');
});

test('library assets retain durable production references and media types', async () => {
  for (const [kind, type, src] of [['scene', 'image', 'assets/covers-real/ls8-hero.jpg'], ['broll', 'video', 'assets/videos/real-ls8-family.mp4']]) {
    const item = { id: 'library-' + kind, source: 'project', projectId: 'p1', name: 'LS8', type, src, poster: 'assets/covers-real/ls8-hero.jpg' };
    const selected = await oralAssetFromLibrary(kind, item);
    assert.equal(selected.src, src);
    assert.equal(selected.status, 'matched');
    assert.equal(selected.ignored, false);
    assert.deepEqual(selected.ref, { source: 'project', projectId: 'p1', id: item.id, name: 'LS8', type });
  }
});

test('incompatible or unavailable library media cannot satisfy an asset', async () => {
  await assert.rejects(oralAssetFromLibrary('broll', { id: 'still', type: 'image' }), /视频/u);
  await assert.rejects(oralAssetFromLibrary('scene', { id: 'video', type: 'video' }), /图片/u);
  await assert.rejects(oralAssetFromLibrary('scene', { id: 'missing', type: 'image', available: false }), /图片/u);
});

test('temporary library URLs become stable media before being saved', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(url);
    if (url === 'blob:library-photo') return { ok: true, blob: async () => new Blob(['photo'], { type: 'image/png' }) };
    assert.equal(url, 'api/production-jobs/assets');
    const payload = JSON.parse(options.body);
    assert.equal(payload.kind, 'scene');
    assert.match(payload.src, /^data:image\/png;base64,/u);
    return { ok: true, json: async () => ({ asset: { id: 'saved', src: '/IM_Canvas/api/production-jobs/assets/saved/photo.png', ref: { id: 'saved', source: 'production-upload', type: 'image' } } }) };
  };
  // Node lacks FileReader; emulate the browser operation without real network or uploads.
  const previousReader = globalThis.FileReader;
  globalThis.FileReader = class { async readAsDataURL(file) { this.result = 'data:' + file.type + ';base64,' + Buffer.from(await file.arrayBuffer()).toString('base64'); this.onload(); } };
  t.after(() => { globalThis.FileReader = previousReader; });
  const selected = await oralAssetFromLibrary('scene', { id: 'local', source: 'sample', type: 'image', src: 'blob:library-photo', name: 'photo.png' });
  assert.deepEqual(calls, ['blob:library-photo', 'api/production-jobs/assets']);
  assert.equal(selected.status, 'uploaded');
  assert.equal(selected.ref.id, 'saved');
  assert.equal(selected.libraryRef.id, 'local');
});
