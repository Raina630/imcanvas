import test from 'node:test';
import assert from 'node:assert/strict';
import { containedImageBounds, repaintPoint, repaintRectFromPoints, normalizeRepaintRect, moveRepaintRect,
  resizeRepaintRect, repaintRectPixels, compositeRepaintPixels, assertRepaintVersion, repaintQuantity,
  effectiveRepaintTextValues, serializeRepaintSnapshot, restoreRepaintSnapshot, layoutRepaintText, generateRepaintCandidate } from './im-canvas-image-repaint.js';

test('contain bounds exclude portrait letterboxing and map screen coordinates to image space', () => {
  const bounds = containedImageBounds({ left: 100, top: 80, width: 800, height: 600 }, 400, 800);
  assert.deepEqual(bounds, { left: 350, top: 80, width: 300, height: 600, scale: .75 });
  assert.deepEqual(repaintPoint(425, 230, bounds), { x: .25, y: .25 });
  assert.deepEqual(repaintPoint(50, 900, bounds), { x: 0, y: 1 });
});

test('coordinate conversion stays the same under viewport scale and offset', () => {
  const first = containedImageBounds({ left: 0, top: 0, width: 400, height: 400 }, 800, 400);
  const second = containedImageBounds({ left: 240, top: 160, width: 1000, height: 1000 }, 800, 400);
  assert.deepEqual(repaintPoint(100, 150, first), repaintPoint(490, 535, second));
});

test('reverse dragging produces a positive normalized rectangle and rejects empty selections', () => {
  assert.deepEqual(repaintRectFromPoints({ x: .8, y: .9 }, { x: .2, y: .1 }), { x: .2, y: .1, width: .6000000000000001, height: .8 });
  assert.equal(repaintRectFromPoints({ x: .5, y: .2 }, { x: .5, y: .9 }), null);
  assert.deepEqual(normalizeRepaintRect({ x: -.3, y: .8, width: 2, height: 1 }), { x: 0, y: .8, width: 1, height: .19999999999999996 });
});

test('moving and resizing selections remain inside image bounds without inversion', () => {
  const rect = { x: .1, y: .2, width: .4, height: .3 };
  assert.deepEqual(moveRepaintRect(rect, 1, -1), { x: .6, y: 0, width: .4, height: .3 });
  const smaller = resizeRepaintRect(rect, 'nw', 1, 1);
  assert.ok(smaller.width >= .00499 && smaller.height >= .00499);
  assert.ok(smaller.x + smaller.width <= 1 && smaller.y + smaller.height <= 1);
  const larger = resizeRepaintRect(rect, 'se', 1, 1);
  assert.deepEqual(larger, { x: .1, y: .2, width: .9, height: .8 });
});

test('local composition preserves every channel outside the region including alpha', () => {
  const width = 5, height = 4;
  const original = Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => (i * 37) % 256);
  const candidate = new Uint8ClampedArray(original.length).fill(211);
  const rect = { x: .2, y: .25, width: .4, height: .5 };
  assert.deepEqual(repaintRectPixels(rect, width, height), { x: 1, y: 1, width: 2, height: 2 });
  const pixels = repaintRectPixels(rect, width, height);
  const result = compositeRepaintPixels(original, candidate, width, height, rect);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let channel = 0; channel < 4; channel++) {
    const index = (y * width + x) * 4 + channel;
    const inside = x >= pixels.x && x < pixels.x + pixels.width && y >= pixels.y && y < pixels.y + pixels.height;
    assert.equal(result[index], inside ? 211 : original[index], `pixel ${x},${y}, channel ${channel}`);
  }
  assert.notEqual(result, original);
});

test('invalid image sizes and empty masks fail before a candidate can replace source', () => {
  assert.throws(() => compositeRepaintPixels(new Uint8Array(8), new Uint8Array(4), 2, 1, { x: 0, y: 0, width: 1, height: 1 }), /尺寸/);
  assert.throws(() => repaintRectPixels(null, 200, 300), /有效/);
  assert.throws(() => repaintRectPixels({ x: 0, y: 0, width: 1, height: 1 }, 0, 300), /有效/);
  assert.deepEqual(repaintRectPixels({ x: .99999999999, y: .99999999999, width: 1e-11, height: 1e-11 }, 5, 4), { x: 4, y: 3, width: 1, height: 1 });
});

test('adoption rejects late candidates from an older or unspecified base version', () => {
  assert.equal(assertRepaintVersion('version-1', 'version-1'), true);
  assert.throws(() => assertRepaintVersion('version-1', 'version-2'), /原图已更新/);
  assert.throws(() => assertRepaintVersion(undefined, undefined), /原图已更新/);
});

test('candidate quantity defaults to four and stays in supported range', () => {
  assert.equal(repaintQuantity(undefined), 4);
  assert.equal(repaintQuantity(22), 15);
  assert.equal(repaintQuantity(-1), 1);
  assert.equal(repaintQuantity(3.7), 4);
});

test('local text metadata changes are limited to completely selected template slots', () => {
  const slots = [{ id: 'title', rect: { x: .1, y: .1, width: .4, height: .1 } },
    { id: 'body', rect: { x: .1, y: .4, width: .8, height: .3 } }];
  const values = { title: '修正标题', body: '不应修改的正文' };
  assert.deepEqual(effectiveRepaintTextValues(slots, values, 'local', { x: .1, y: .1, width: .4, height: .1 }), { title: '修正标题' });
  assert.deepEqual(effectiveRepaintTextValues(slots, values, 'local', { x: .1, y: .1, width: .2, height: .1 }), {});
  assert.deepEqual(effectiveRepaintTextValues(slots, values, 'full', null), values);
});

test('saved candidate batches retain durable refs and instructions without temporary image data', () => {
  const context = { baseVersionId: 'base-1', instruction: '修正标题', mode: 'local', rect: { x: .1, y: .1, width: .5, height: .2 }, textValues: { title: '正确文字' } };
  const candidate = { id: 'candidate-1', index: 0, status: 'ready', src: 'blob:temporary', blob: new Blob(['not persisted']),
    image: { src: 'data:image/png;base64,not-persisted' }, ref: { source: 'project', projectId: 'p1', id: 'asset-1', src: 'blob:also-temporary' }, context };
  const saved = serializeRepaintSnapshot({ baseVersionId: 'base-1', batchId: 'batch-1', candidates: [candidate], selectedId: candidate.id,
    mode: 'local', rect: context.rect, instruction: context.instruction, textValues: context.textValues,
    archivedBatches: [{ baseVersionId: 'base-1', batchId: 'old-batch', candidates: [{ ...candidate, id: 'candidate-old' }] }] });
  const json = JSON.stringify(saved);
  assert.doesNotMatch(json, /blob:|data:image|not persisted/);
  const restored = restoreRepaintSnapshot(JSON.parse(json), 'base-1');
  assert.equal(restored.selectedId, candidate.id);
  assert.deepEqual(restored.candidates[0].ref, { source: 'project', projectId: 'p1', id: 'asset-1' });
  assert.deepEqual(restored.candidates[0].context, context);
  assert.equal(restored.archivedBatches[0].batchId, 'old-batch');
});

test('reload marks interrupted work retryable and outdated candidates unusable', () => {
  const snapshot = { baseVersionId: 'base-1', candidates: [{ id: 'queued', status: 'queued' }, { id: 'running', status: 'generating' },
    { id: 'ready', status: 'ready', ref: { source: 'project', id: 'asset' }, context: { baseVersionId: 'base-1' } }] };
  const recovered = restoreRepaintSnapshot(snapshot, 'base-1');
  assert.deepEqual(recovered.candidates.map(item => item.status), ['failed', 'failed', 'ready']);
  assert.match(recovered.candidates[0].error, /中断/);
  const stale = restoreRepaintSnapshot(snapshot, 'base-2');
  assert.ok(stale.candidates.every(item => item.status === 'stale'));
  assert.throws(() => assertRepaintVersion(stale.candidates[2].context.baseVersionId, 'base-2'), /更新/);
});

test('template text repaint wraps at measured width using original font and top-aligned layout', () => {
  const context = { font: '', measureText: text => ({ width: Array.from(text).length * 10 }) };
  const slot = { id: 'title', label: '标题', rect: { x: .1, y: .2, width: .4, height: .6 }, fontSize: 10, maxLines: 4 };
  const layout = layoutRepaintText(context, slot, '甲乙丙丁戊己\n庚辛', 100, 100);
  assert.deepEqual(layout.lines, ['甲乙丙丁', '戊己', '庚辛']);
  assert.equal(layout.lineHeight, 13.5); assert.equal(layout.x, 10); assert.equal(layout.y, 20);
  assert.match(layout.font, /^400 10px "Noto Sans SC"/);
});

test('text exceeding template line count, height or even a single glyph width fails explicitly', () => {
  const context = { font: '', measureText: text => ({ width: Array.from(text).length * 10 }) };
  const slot = { id: 'title', label: '标题', rect: { x: 0, y: 0, width: .4, height: .6 }, fontSize: 10, maxLines: 1 };
  assert.throws(() => layoutRepaintText(context, slot, '甲乙丙丁戊', 100, 100), /标题无法放入文字区/);
  assert.throws(() => layoutRepaintText(context, { ...slot, maxLines: 8, rect: { ...slot.rect, height: .1 } }, '甲', 100, 100), /减少文字/);
  assert.throws(() => layoutRepaintText(context, { ...slot, rect: { ...slot.rect, width: .05 } }, '甲', 100, 100), /减少文字/);
});


test('multiple regions and selection order persist, including migration of legacy drafts', () => {
  const rect = { x: .1, y: .2, width: .3, height: .4 };
  const legacy = restoreRepaintSnapshot({ baseVersionId: 'v', rect, instruction: '旧说明', selectedId: 'old' }, 'v');
  assert.deepEqual(legacy.regions, [{ id: 'region-1', rect, instruction: '旧说明' }]);
  assert.deepEqual(legacy.selectedIds, ['old']);
  const regions = [{ id: 'one', rect, instruction: '第一处' }, { id: 'two', rect: { ...rect, x: .5 }, instruction: '第二处' }];
  const saved = serializeRepaintSnapshot({ baseVersionId: 'v', regions, selectedIds: ['third', 'first', 'third'],
    candidates: [{ id: 'c', status: 'ready', ref: { id: 'asset', source: 'project' }, context: { baseVersionId: 'v', mode: 'local', regions } }] });
  const restored = restoreRepaintSnapshot(JSON.parse(JSON.stringify(saved)), 'v');
  assert.equal(restored.version, 2);
  assert.deepEqual(restored.regions, regions);
  assert.deepEqual(restored.selectedIds, ['third', 'first']);
  assert.deepEqual(restored.candidates[0].context.regions, regions);
});

test('multi-region generation applies instructions in order and preserves pixels outside their union', async () => {
  const width = 4, height = 1, original = new Uint8ClampedArray(width * height * 4).fill(10);
  const makeImage = data => ({ data, naturalWidth: width, naturalHeight: height });
  const blob = image => new Blob([image.data]);
  const calls = [], regions = [
    { id: 'one', rect: { x: 0, y: 0, width: .5, height: 1 }, instruction: '第一处' },
    { id: 'two', rect: { x: .25, y: 0, width: .5, height: 1 }, instruction: '第二处' },
  ];
  const controller = new AbortController();
  const input = { source: { src: 'original' }, image: makeImage(original), mode: 'local', regions, candidateIndex: 2, signal: controller.signal };
  const output = await generateRepaintCandidate(input, async step => {
    calls.push({ instruction: step.instruction, pixels: [...step.image.data], candidateIndex: step.candidateIndex, source: step.source.src });
    return { blob: blob(makeImage(new Uint8ClampedArray(original.length).fill(calls.length * 50))), demo: true };
  }, {
    resolve: async output => ({ src: URL.createObjectURL(output.blob), ownedUrl: true }),
    load: async src => makeImage(new Uint8ClampedArray(await (await fetch(src)).arrayBuffer())),
    composite: async (image, edited, rect) => blob(makeImage(compositeRepaintPixels(image.data, edited.data, width, height, rect))),
  });
  assert.deepEqual(calls.map(call => call.instruction), ['第一处', '第二处']);
  assert.ok(calls.every(call => call.candidateIndex === 2));
  assert.deepEqual(calls[1].pixels, [...new Uint8ClampedArray(8).fill(50), ...new Uint8ClampedArray(8).fill(10)]);
  assert.notEqual(calls[1].source, 'original');
  assert.deepEqual([...new Uint8ClampedArray(await output.blob.arrayBuffer())], [50,50,50,50,100,100,100,100,100,100,100,100,10,10,10,10]);
  assert.equal(output.demo, true);
  await assert.rejects(fetch(calls[1].source), /fetch failed/);
});

test('stopping a multi-region candidate prevents later provider calls', async () => {
  const controller = new AbortController(); let calls = 0;
  const region = { rect: { x: 0, y: 0, width: 1, height: 1 }, instruction: '修改' };
  await assert.rejects(generateRepaintCandidate({ source: {}, mode: 'local', regions: [region, region], signal: controller.signal }, async () => {
    calls++; controller.abort(); return { blob: new Blob() };
  }), { name: 'AbortError' });
  assert.equal(calls, 1);
});
