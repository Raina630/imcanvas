import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import vm from 'node:vm';
import { indexPublicMentionCatalog } from './im-canvas-asset-directory.js';
import { matchOralAssets, oralAssetItems } from './im-canvas-production-assets.js';
import { MIXCUT_CATALOG } from './im-canvas-mixcut-catalog.js';

test('LS9 public shots remain available while oral footage reuses video mixing media', async () => {
  const context = vm.createContext({ window: {}, URL });
  vm.runInContext(await readFile(new URL('./im-canvas-library.js', import.meta.url), 'utf8'), context);
  const catalog = indexPublicMentionCatalog(await context.window.IMLibrary.getCatalog()).items;
  const shots = catalog.filter(item => item.id.startsWith('public-ls9-shot-'));
  assert.equal(shots.length, 17);
  for (const item of shots) {
    assert.ok(item.duration > 0 && item.width > 0 && item.height > 0);
    assert.equal(item.sourceGroup, 'public');
    await access(new URL(item.src, import.meta.url));
    await access(new URL(item.poster, import.meta.url));
  }
  const matched = matchOralAssets({ script: { body: 'LS9 后排娱乐屏，点击播放' }, task: {} }, '', catalog);
  const chosen = oralAssetItems({ assets: matched }, 'broll');
  assert.equal(chosen.length, 3);
  for (const item of chosen) {
    const shared = MIXCUT_CATALOG.find(asset => asset.assetId === item.id);
    assert.ok(shared);
    assert.equal(item.src, shared.src);
    assert.equal(item.poster, shared.poster);
    await access(new URL(item.src, import.meta.url));
  }
  assert.equal(new Set(chosen.map(item => item.src)).size, 3);
  const other = matchOralAssets({ script: { body: 'LS8 座舱' }, task: {} }, '', catalog);
  assert.ok(!other.broll.id.startsWith('public-ls9-shot-'));
});
