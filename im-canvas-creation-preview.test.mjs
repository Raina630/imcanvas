import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { maxImageGenerationCount } from './im-canvas-generation-draft.js';
import { createSimulatedPreview, getPreviewFile } from './im-canvas-media-preview.js';

const bundle = await readFile(new URL('./im-canvas-creation-preview.js', import.meta.url), 'utf8');

function fixture() {
  const usage = [], decoded = [];
  const window = { IMAccess: { session: { authenticated: true, mode: 'local', profile: { id: 'alice' } } } };
  vm.runInNewContext(bundle, {
    window, crypto, URL, setTimeout, clearTimeout,
    localStorage: { setItem(key, value) { usage.push(JSON.parse(value)); } },
    Image: class {
      async decode() {
        decoded.push(this.src);
        if (this.src === 'broken') throw Error('bad image');
      }
    },
    document: { createElement() { return {
      set src(value) { this.onloadedmetadata(); }, removeAttribute() {}, load() {}
    }; } }
  });
  return { preview: window.IMCreationPreview, usage, decoded };
}

test('the creation home uses canvas preview limits and samples, logging one free batch', async () => {
  const { preview, usage } = fixture();
  assert.equal(preview.settings('image').maxQuantity, maxImageGenerationCount);
  const draft = { quantity: maxImageGenerationCount + 1 };
  const output = await preview.generate({ kind: 'image', draft, revision: 2 });
  const expected = createSimulatedPreview({ kind: '图片', quantity: maxImageGenerationCount }, { revision: 1 });
  assert.deepEqual(Array.from(output.items, item => item.src), expected.items.map(item => getPreviewFile('图片', item.id).src));
  assert.equal(output.src, output.items[0].src);
  assert.deepEqual(usage.map(record => [record.quantity, record.cost, record.refund]), [[maxImageGenerationCount, 0, 0]]);
});

test('image batches cycle submitted images in order without mixing in demo files', async () => {
  const { preview, decoded } = fixture();
  const blob = new Blob(['source'], { type: 'image/png' });
  const refs = [{ type: 'video', src: 'skip' }, { type: 'image', blob }, { type: 'image', src: 'second' }];
  const output = await preview.generate({ kind: 'image', draft: { refs, quantity: 5 } });
  assert.equal(output.blob, blob);
  assert.deepEqual(Array.from(output.items, item => item.blob || item.src), [blob, 'second', blob, 'second', blob]);
  assert.equal(decoded.length, 2);
  const one = await preview.generate({ kind: 'image', draft: { refs: refs.slice(2), quantity: 3 } });
  assert.ok(one.items.every(item => item.src === 'second'));
});

test('single images and videos keep their original response and usage shape', async () => {
  const { preview, usage } = fixture();
  const image = await preview.generate({ kind: 'image', draft: {} });
  assert.equal(image.src, getPreviewFile('图片', 'mock-generated-image').src);
  assert.equal(image.items, undefined);
  const video = await preview.generate({ kind: 'video', draft: { duration: 6, quantity: 4 } });
  assert.ok(video.src && video.poster);
  assert.equal(video.items, undefined);
  assert.deepEqual(usage.map(record => [record.quantity, record.duration, record.cost]), [[1, 0, 0], [1, 6, 0]]);
});

test('an unreadable reference fails the entire preview without billing', async () => {
  const { preview, usage } = fixture();
  const refs = ['valid', 'broken'].map(src => ({ type: 'image', src }));
  await assert.rejects(preview.generate({ kind: 'image', draft: { refs, quantity: 2 } }), /无法读取预览素材/);
  assert.deepEqual(usage.map(record => [record.result, record.cost]), [['失败', 0]]);
});
