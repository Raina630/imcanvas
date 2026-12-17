import test from 'node:test';
import assert from 'node:assert/strict';
import { shotAssetRanges } from './im-canvas-night-batch-references.js';

test('marks every bound asset in reading order and preserves surrounding Chinese text', () => {
  const description = '🚗地下车库里，驾驶者走向 LS8。\n驾驶者回头看。';
  const assets = [{ id: 'driver', name: '驾驶者' }, { id: 'car', name: 'LS8' }, { id: 'scene', name: '地下车库' }];
  assert.deepEqual(shotAssetRanges(description, assets), [
    { start: 2, end: 6, assetId: 'scene' },
    { start: 8, end: 11, assetId: 'driver' },
    { start: 14, end: 17, assetId: 'car' },
    { start: 19, end: 22, assetId: 'driver' }
  ]);
});

test('resolves overlaps in favor of longer names and uses stable asset order for duplicates', () => {
  const assets = [
    { id: 'square', name: '广场' }, { id: 'city', name: '城市' },
    { id: 'scene', name: '城市广场' }, { id: 'duplicate', name: '城市广场' }
  ];
  assert.deepEqual(shotAssetRanges('城市广场，广场外的城市', assets), [
    { start: 0, end: 4, assetId: 'scene' },
    { start: 5, end: 7, assetId: 'square' },
    { start: 9, end: 11, assetId: 'city' }
  ]);
});

test('recognizes spaced and lowercase models without matching partial words or crossing lines', () => {
  const description = '车ls8驶出，L S 8、LS　8。XLS8、LS80、LS8X、LS\n8。';
  const ranges = shotAssetRanges(description, [{ id: 'car', name: 'LS8' }]);
  assert.deepEqual(ranges.map(({ start, end }) => description.slice(start, end)), ['ls8', 'L S 8', 'LS　8']);
});

test('matches literal punctuation and ignores absent or empty names', () => {
  const description = '道具 A+[1] 静置。A1 经过。';
  const ranges = shotAssetRanges(description, [{ id: 'prop', name: 'A+[1]' }, { id: 'empty', name: '  ' }]);
  assert.deepEqual(ranges, [{ start: 3, end: 8, assetId: 'prop' }]);
  assert.deepEqual(shotAssetRanges(description, [{ id: 'other', name: '钥匙' }]), []);
  assert.deepEqual(shotAssetRanges(''), []);
});
