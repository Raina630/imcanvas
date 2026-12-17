import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { GRAPHIC_TEMPLATES, generateGraphicContent, createGraphicAdapters, matchGraphicAssets } from './im-canvas-graphic-adapters.js';
import { comparisonDemoWiki, matchComparisonDemoAssets, upgradeComparisonDemoRow, mergeMatchedGraphicAssets } from './im-canvas-graphic-mock.js';

const template = GRAPHIC_TEMPLATES[0];
const task = { theme: '竞品对比（理想i6、小鹏 G9L、腾势N8）' };
const makePage = () => generateGraphicContent({ row: task, template, wiki: comparisonDemoWiki() }).pages[0];

test('each comparison vehicle resolves to its own existing local mock, including reordered and unknown vehicles', async () => {
  const page = makePage(), result = matchComparisonDemoAssets(page, template);
  assert.equal(result.assets.length, 4);
  assert.equal(new Set(result.assets.map(asset => asset.src)).size, 4);
  assert.deepEqual(result.assets.map(asset => asset.label), page.copy.comparisonModels);
  await Promise.all(result.assets.map(asset => access(new URL(asset.src, import.meta.url))));
  page.copy.comparisonModels.reverse();
  const reordered = matchComparisonDemoAssets(page, template);
  assert.deepEqual(reordered.assets.map(asset => asset.src), result.assets.map(asset => asset.src).reverse());
  page.copy.comparisonModels = ['未指定的车型'];
  assert.equal(matchComparisonDemoAssets(page, template).assets[0].status, 'missing');
});

test('legacy upgrade preserves edited copy, custom images, archived versions and confirmation', () => {
  const page = makePage();
  page.copy.comparisonRows[0].values[0] = '已编辑文案';
  page.assets = matchComparisonDemoAssets(page, template).assets.map(asset => ({ ...asset,
    src: 'http://localhost/IM_Canvas/assets/covers-real/ls8-hero.jpg', ref: { ...asset.ref, src: 'assets/covers-real/ls8-hero.jpg' } }));
  page.assets[1] = { slotId: 'competitor', status: 'uploaded', ref: { source: 'project', id: 'manual' } };
  page.assets[2] = { slotId: 'competitor-2', status: 'generated', ref: { source: 'project', id: 'generated' } };
  page.assets[3] = { slotId: 'competitor-3', status: 'matched', src: 'assets/custom.jpg', ref: { source: 'project', id: 'custom' } };
  page.versions = [{ id: 'old', ref: { id: 'old-image' } }]; page.currentVersionId = 'old'; page.status = 'ready';
  const row = { approvalActive: true, template: { ...template, version: 1 }, pages: [page], configRevision: 4, copyConfirmedRevision: 4 };
  const next = upgradeComparisonDemoRow(row, template);
  assert.equal(next.pages[0].copy, page.copy);
  assert.match(next.pages[0].assets[0].src, /ls8-mock-v1/u);
  assert.deepEqual(next.pages[0].assets.slice(1), page.assets.slice(1));
  assert.equal(next.pages[0].versions, page.versions);
  assert.equal(next.pages[0].currentVersionId, 'old');
  assert.equal(next.pages[0].status, 'stale');
  assert.equal(next.configRevision, next.copyConfirmedRevision);
  assert.equal(next.template.version, template.version);
  assert.equal(upgradeComparisonDemoRow(next, template), next);
  assert.match(row.pages[0].assets[0].src, /ls8-hero/u);
});

test('upgrade does not confirm unconfirmed copy or mutate inactive rows', () => {
  const row = { approvalActive: true, template: { ...template, version: 1 }, pages: [makePage()], configRevision: 4, copyConfirmedRevision: 3 };
  assert.equal(upgradeComparisonDemoRow(row, template).copyConfirmedRevision, undefined);
  row.approvalActive = false;
  assert.equal(upgradeComparisonDemoRow(row, template), row);
});

test('missing comparison photos cannot silently become landscape placeholders', async () => {
  const page = makePage();
  await assert.rejects(createGraphicAdapters({ delayMs: 0 }).images.generate({ page, slot: { label: '理想i6' } }), /理想i6.*车型图片/u);
});

test('individual asset matching uses the requested competitor instead of the product image', () => {
  const result = matchGraphicAssets({ row: { ...task, wiki: comparisonDemoWiki() }, page: makePage(),
    template: { imageSlots: [{ id: 'competitor-2', label: '小鹏 G9L' }] } });
  assert.match(result.assets.find(asset => asset.slotId === 'competitor-2').src, /g9l-mock-v1/u);
});

test('an already upgraded demo repairs an LS8 library image saved as an uploaded N8 asset', () => {
  const page = makePage();
  page.assets = matchComparisonDemoAssets(page, template).assets;
  page.assets[3] = { slotId: 'competitor-3', status: 'uploaded', name: 'LS8 外观主视觉.jpg',
    ref: { source: 'public-group', id: 'group-main', name: 'LS8 外观主视觉.jpg', src: 'assets/public-design/group-main.png' } };
  const old = { approvalActive: true, template, pages: [page], configRevision: 7, copyConfirmedRevision: 7, comparisonMockAssetsVersion: 1 };
  const next = upgradeComparisonDemoRow(old, template);
  assert.match(next.pages[0].assets[3].src, /n8-mock-v1/u);
  assert.equal(next.comparisonMockAssetsVersion, 3);
  assert.equal(next.pages[0].copy, old.pages[0].copy);
  assert.equal(next.configRevision, next.copyConfirmedRevision);
  assert.equal(upgradeComparisonDemoRow(next, template), next);
});

test('rematching replaces known wrong vehicles while retaining correct and unidentified user photos', () => {
  const page = makePage(), result = matchComparisonDemoAssets(page, template).assets;
  const previous = result.map(asset => ({ ...asset, status: 'uploaded' }));
  previous[2] = { slotId: 'competitor-2', status: 'uploaded', name: '我上传的车.png', ref: { source: 'project', id: 'custom-photo' } };
  previous[3] = { slotId: 'competitor-3', status: 'uploaded', name: 'LS8 外观主视觉.jpg', ref: { source: 'public', id: 'public-general-ls8-hero' } };
  const merged = mergeMatchedGraphicAssets(previous, result, page, template);
  assert.equal(merged[1], previous[1]);
  assert.equal(merged[2], previous[2]);
  assert.equal(merged[3], result[3]);
});

test('older demo wiki versions match all four vehicle photos instead of falling back to LS8-only matching', () => {
  for (const version of ['comparison-demo-1', 'comparison-demo-2', 'comparison-demo-3']) {
    const result = matchGraphicAssets({ row: { ...task, wiki: { mode: 'mock', version } }, page: makePage(), template });
    assert.equal(result.assets.length, 4);
    assert.equal(new Set(result.assets.map(asset => asset.src)).size, 4);
    assert.ok(result.assets.every(asset => asset.status === 'matched'));
  }
});

test('the old bundled LS8 publicity image is replaced by the clean mock even when selected from the library', () => {
  const page = makePage(), result = matchComparisonDemoAssets(page, template).assets;
  const previous = [{ slotId: 'product', status: 'uploaded', name: 'LS8 外观主视觉.jpg',
    ref: { source: 'public-group', id: 'group-main', src: 'assets/public-design/group-main.png' } }];
  assert.match(mergeMatchedGraphicAssets(previous, result, page, template)[0].src, /ls8-mock-v1/u);
});
