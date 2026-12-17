import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { MIXCUT_CATALOG } from './im-canvas-mixcut-catalog.js';
import { ORAL_BROLL_CATALOG, oralBrollCatalog } from './im-canvas-oral-broll-catalog.js';
import { reconcileOralRun, matchOralAssets, oralAssetItems, setOralAssetItems } from './im-canvas-production-assets.js';

const entry = { script: { id: 'script', revision: 1, body: 'LS9 外观与城市驾驶' },
  task: { id: 'task', contentType: '数字人口播', theme: 'LS9', sequence: 1 } };

test('oral video picker shares every mixcut identity, file and poster and excludes old public footage', async () => {
  assert.equal(ORAL_BROLL_CATALOG.length, MIXCUT_CATALOG.length);
  for (const item of ORAL_BROLL_CATALOG) {
    const shared = MIXCUT_CATALOG.find(asset => asset.assetId === item.id);
    assert.equal(item.src, shared.src);
    assert.equal(item.poster, shared.poster);
    await access(new URL(item.src, import.meta.url));
    if (item.poster) await access(new URL(item.poster, import.meta.url));
  }
  const custom = { id: 'custom', src: 'assets/custom.mp4', type: 'video', source: 'project' };
  const catalog = oralBrollCatalog([custom, { id: 'old', type: 'video', source: 'public', src: 'assets/videos/ls9-shots/ls9-shot-01.mp4' }]);
  assert.ok(catalog.includes(custom));
  assert.ok(!catalog.some(item => item.id === 'old'));
});

test('matching advances through shared footage without duplicates and reports exhaustion', () => {
  const excludedBrollSources = [];
  const count = MIXCUT_CATALOG.filter(item => item.metadata.model === 'LS9').length;
  for (let i = 0; i < count; i++) {
    const result = matchOralAssets(entry, '', [], { excludedBrollSources });
    assert.equal(result.broll.status, 'matched');
    assert.ok(!excludedBrollSources.includes(result.broll.src));
    excludedBrollSources.push(result.broll.src);
  }
  assert.equal(matchOralAssets(entry, '', [], { excludedBrollSources }).broll.status, 'missing');
});

test('saved oral rows replace only legacy presets once, retaining order, custom clips, audio and job history', () => {
  let run = reconcileOralRun(undefined, [entry]);
  const legacy = n => ({ id: 'public-ls9-shot-' + n, kind: 'broll', status: 'matched',
    src: 'assets/videos/ls9-shots/ls9-shot-' + n + '.mp4',
    ref: { source: 'public', id: 'public-ls9-shot-' + n, type: 'video', name: '旧空镜' } });
  const custom = { id: 'custom', kind: 'broll', status: 'uploaded',
    src: '/IM_Canvas/api/production-jobs/assets/custom.mp4',
    ref: { source: 'production-upload', id: 'custom', type: 'video', name: '自定义' } };
  run = setOralAssetItems(run, 'script', 'broll', [legacy('01'), custom, legacy('02')]);
  const audio = { src: 'saved.mp3' }, jobs = [{ id: 'historical-job' }];
  run = { ...run, jobs, rows: { script: { ...run.rows.script, audio, confirmedAt: 'before',
    confirmedRevision: run.rows.script.configRevision } } };
  const next = reconcileOralRun(run, [entry]);
  const items = oralAssetItems(next.rows.script, 'broll');
  assert.equal(items.length, 3);
  assert.deepEqual(items[1], custom);
  assert.ok(items.filter(item => item.id !== custom.id).every(item => MIXCUT_CATALOG.some(shared => shared.src === item.src)));
  assert.equal(new Set(items.map(item => item.src)).size, 3);
  assert.equal(next.rows.script.audio, audio);
  assert.equal(next.jobs, jobs);
  assert.equal(next.rows.script.confirmedAt, undefined);
  assert.equal(next.rows.script.configRevision, run.rows.script.configRevision + 1);
  assert.equal(reconcileOralRun(next, [entry]), next);
  const empty = setOralAssetItems(next, 'script', 'broll', []);
  assert.equal(reconcileOralRun(empty, [entry]), empty);
});
