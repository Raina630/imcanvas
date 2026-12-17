import test from 'node:test';
import assert from 'node:assert/strict';
import { GRAPHIC_TEMPLATES, GRAPHIC_WIKI_FIXTURE, recommendGraphicTemplate, readGraphicWiki,
  generateGraphicContent, matchGraphicAssets, createGraphicAdapters } from './im-canvas-graphic-adapters.js';
import { graphicComparisonModels, graphicComparisonBody, mergeGraphicComparisonPages } from './im-canvas-graphic-comparison.js';

const comparison = GRAPHIC_TEMPLATES[0], selling = GRAPHIC_TEMPLATES[1];
const row = { theme: 'LS8 座舱体验', sellingPoints: ['座椅细节'], scriptBody: '已确认的座舱讲解脚本。' };
const image = (id, name, fields = {}) => ({ id, name, source: 'project', projectId: 'project-1', type: 'image', available: true, ...fields });

test('comparison drafts use the task vehicle names and preserve unknown facts as missing', () => {
  const task = { theme: '竞品对比（理想i6、小鹏 G9L 、腾势N8）', sellingPoints: '理想i6竞品对比；小鹏 G9L竞品对比；腾势N8竞品对比' };
  const models = ['智己LS8纯电', '理想i6', '小鹏 G9L', '腾势N8'];
  assert.deepEqual(graphicComparisonModels(task), models);
  assert.deepEqual(graphicComparisonModels({ theme: 'LS8 与竞品 A 对比' }), ['智己LS8纯电', '竞品 A']);
  assert.deepEqual(graphicComparisonModels({ theme: '多车型对比' }), ['智己LS8纯电', '竞品车型']);
  const wiki = readGraphicWiki({ task, template: comparison });
  const output = generateGraphicContent({ row: task, template: comparison, wiki });
  assert.equal(output.pages.length, 1);
  output.pages.forEach((page, index) => {
    assert.deepEqual(page.copy.comparisonModels, models);
    assert.equal(page.copy.comparisonRows.length, 6);
    assert.ok(page.copy.comparisonRows.every(item => item.values.every(value => value === '待补充资料')));
  });
  const known = generateGraphicContent({ row: task, template: comparison, wiki: { ...wiki, records: [{ model: '理想i6', parameters: { 车身尺寸: '已核实的尺寸资料' } }] } });
  assert.deepEqual(known.pages[0].copy.comparisonRows.find(item => item.dimension === '车身尺寸').values, ['待补充资料', '已核实的尺寸资料', '待补充资料', '待补充资料']);
  assert.equal(generateGraphicContent({ row: { theme: '智己LS8纯电与理想i6对比' }, template: comparison, wiki }).pages.length, 1);
});

test('template recommendations distinguish comparison, selling points and scenes', async () => {
  assert.equal(recommendGraphicTemplate({ theme: 'LS8 与竞品 A 对比' }), comparison.id);
  assert.equal(recommendGraphicTemplate({ theme: 'LS8 座椅卖点' }), selling.id);
  assert.equal(recommendGraphicTemplate({ theme: '周末出游体验' }), GRAPHIC_TEMPLATES[2].id);
  const adapters = createGraphicAdapters({ delayMs: 0 });
  const first = await adapters.templates.list();
  first.items[0].textSlots[0].maxChars = 1;
  const next = await adapters.templates.list();
  assert.equal(next.mode, 'mock');
  assert.notEqual(next.items[0].textSlots[0].maxChars, 1);
  assert.ok(next.items.every(template => Array.isArray(template.imageSlots) && template.textSlots.length && template.style && template.version));
});

test('unknown competitor facts stay missing and never trigger network discovery', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('联网不应发生'); });
  const adapters = createGraphicAdapters({ delayMs: 0 });
  const missing = await adapters.wiki.read({ task: { theme: 'LS8 与未知竞品 B 对比' }, template: comparison });
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(missing.mode, 'mock');
  assert.match(missing.label, /示例.*非真实/u);
  assert.ok(missing.missingFacts.length);
  assert.ok(missing.records.every(record => record.kind !== 'competitor'));
  const output = await adapters.skills.generateGraphic({ row, template: comparison, wiki: missing });
  assert.equal(output.skillKey, 'marketing.graphic-explanation.pages');
  assert.ok(output.pages.every(page => page.missingFacts.length));
  assert.equal(fetch.mock.callCount(), 0);
});

test('wiki reads only the named competitor and returns immutable source snapshots', () => {
  const fixture = structuredClone(GRAPHIC_WIKI_FIXTURE);
  fixture.records.push({ id: 'competitor-b', kind: 'competitor', aliases: ['竞品B'], title: '竞品B资料', facts: ['wiki中已确认的事实'] });
  const wiki = readGraphicWiki({ task: { theme: 'LS8 与竞品B 对比' }, template: comparison, fixture });
  assert.deepEqual(wiki.missingFacts, []);
  assert.deepEqual(wiki.records.filter(record => record.kind === 'competitor').map(record => record.id), ['competitor-b']);
  wiki.records[0].facts.push('本次任务的临时修改');
  assert.notDeepEqual(wiki.records[0].facts, fixture.records[0].facts);
  assert.ok(wiki.readAt);
  assert.equal(wiki.version, fixture.version);
});

test('page drafts carry source references, ordered pages and template asset slots', () => {
  const wiki = readGraphicWiki({ task: row, template: selling });
  const result = generateGraphicContent({ row, template: selling, wiki });
  assert.equal(result.mode, 'mock');
  assert.ok(result.pages.length >= 2);
  assert.equal(new Set(result.pages.map(page => page.id)).size, result.pages.length);
  assert.deepEqual(result.pages.map(page => page.order), result.pages.map((_, index) => index + 1));
  assert.ok(result.pages.every(page => page.copy.title && page.copy.body && page.imageBrief));
  assert.ok(result.pages.every(page => page.review.status === 'pending' && page.status === 'draft'));
  assert.ok(result.pages.every(page => page.wikiRefs.every(ref => wiki.records.some(record => record.id === ref.id) && ref.version === wiki.version)));
  assert.ok(result.pages.every(page => page.assets.length === selling.imageSlots.length && page.assets.every(asset => asset.status === 'missing')));
});

test('product matching rejects other LS models and preserves the correct source identity', () => {
  const catalog = [image('wrong-model', 'LS6 座舱与座椅细节'), image('correct-model', 'LS8 座舱与座椅细节', { src: 'assets/ls8-cabin.png' })];
  const page = { imageBrief: '座舱与座椅细节' };
  const result = matchGraphicAssets({ row, page, template: selling, catalog });
  assert.equal(result.assets[0].ref.id, 'correct-model');
  assert.equal(result.assets[0].ref.projectId, 'project-1');
  assert.equal(result.assets[0].src, 'assets/ls8-cabin.png');
  const missing = matchGraphicAssets({ row, page, template: selling, catalog: catalog.slice(0, 1) });
  assert.equal(missing.assets[0].status, 'missing');
});

test('product matching must also reject L-series vehicles when the task requests LS8', () => {
  const result = matchGraphicAssets({ row, page: { imageBrief: '座舱与座椅细节' }, template: selling,
    catalog: [image('wrong-l6', 'L6 座舱与座椅细节'), image('wrong-l7', 'L7 座舱与座椅细节')] });
  assert.equal(result.assets[0].status, 'missing');
});

test('own-product photos never fill competitor or scene slots and unavailable media is skipped', () => {
  const product = image('product', 'LS8 座舱与座椅细节');
  const result = matchGraphicAssets({ row, page: { imageBrief: '座舱' }, template: comparison, catalog: [product] });
  assert.equal(result.assets.find(asset => asset.slotId === 'product').ref.id, 'product');
  assert.equal(result.assets.find(asset => asset.slotId === 'competitor').status, 'missing');
  assert.deepEqual(matchGraphicAssets({ row, page: { imageBrief: '座舱' }, template: GRAPHIC_TEMPLATES[2], catalog: [product] }).assets, []);
  assert.deepEqual(matchGraphicAssets({ row, page: { imageBrief: '座舱' }, template: { imageSlots: [{ id: 'scene', label: '场景配图' }] }, catalog: [product] }).assets, []);
  const unavailable = [image('not-ready', 'LS8 座舱', { available: false }), image('linked-node', 'LS8 座舱', { source: 'canvas-node' }),
    image('video', 'LS8 座舱', { type: 'video' })];
  assert.equal(matchGraphicAssets({ row, page: { imageBrief: '座舱' }, template: selling, catalog: unavailable }).assets[0].status, 'missing');
});

test('matched assets do not persist temporary blob URLs', () => {
  const result = matchGraphicAssets({ row, page: { imageBrief: '座舱' }, template: selling,
    catalog: [image('image', 'LS8 座舱', { src: 'blob:temporary-display-url' })] });
  assert.equal(result.assets[0].ref.id, 'image');
  assert.equal(result.assets[0].src, undefined);
});

test('detail pages match their specific subject rather than any photograph of the same model', () => {
  const task = { ...row, sellingPoints: '座椅细节；中控操作介绍' };
  const catalog = [image('general-cabin', 'LS8 座舱全景与座椅细节'), image('screen', 'LS8 屏幕特写')];
  const page = { order: 2, copy: { title: '中控操作介绍' }, imageBrief: 'LS8 座舱与中控细节' };
  assert.equal(matchGraphicAssets({ row: task, page, template: selling, catalog }).assets[0].ref.id, 'screen');
  assert.equal(matchGraphicAssets({ row: task, page, template: selling, catalog: catalog.slice(0, 1) }).assets[0].status, 'missing');
});

test('providers are independently replaceable and receive the same structured input', async () => {
  const signal = new AbortController().signal, calls = [], failure = Error('图像服务暂不可用');
  const adapters = createGraphicAdapters({ delayMs: 0, providers: {
    wiki: { read: async input => { calls.push(input); return { mode: 'api', version: 'wiki-v7', records: [], missingFacts: [] }; } },
    skills: { generateGraphic: async input => ({ mode: 'api', pages: [], receivedVersion: input.wiki.version }) },
    assets: { match: async input => ({ mode: 'api', assets: [], pageId: input.page.id }) },
    images: { generate: async () => { throw failure; }, edit: async input => ({ mode: 'api', candidates: [], count: input.count }) },
  } });
  const wiki = await adapters.wiki.read({ task: row, template: selling, signal });
  assert.equal(wiki.version, 'wiki-v7');
  assert.equal(calls[0].signal, signal);
  assert.equal(calls[0].task, row);
  assert.equal((await adapters.skills.generateGraphic({ row, template: selling, wiki })).receivedVersion, 'wiki-v7');
  assert.equal((await adapters.assets.match({ page: { id: 'page-2' } })).pageId, 'page-2');
  assert.equal((await adapters.images.edit({ count: 4 })).count, 4);
  await assert.rejects(adapters.images.generate({ row }), error => error === failure);
  assert.equal((await adapters.templates.list()).mode, 'mock');
});

test('abort cancels queued work and rejects results completed after cancellation', async () => {
  let calls = 0;
  const adapters = createGraphicAdapters({ delayMs: 500, providers: { wiki: { read: async () => { calls++; } } } });
  const during = new AbortController();
  const pending = adapters.wiki.read({ task: row, signal: during.signal });
  during.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(calls, 0);
  const cancelled = new AbortController(); cancelled.abort();
  await assert.rejects(adapters.wiki.read({ signal: cancelled.signal }), { name: 'AbortError' });
  let release;
  const provider = new Promise(resolve => { release = resolve; });
  const inFlight = createGraphicAdapters({ delayMs: 0, providers: { wiki: { read: () => provider } } });
  const later = new AbortController(), result = inFlight.wiki.read({ signal: later.signal });
  later.abort(); release({ records: [] });
  await assert.rejects(result, { name: 'AbortError' });
});

test('legacy competitor pages merge into one table and retain edited values', () => {
  const page = (id, competitor, value) => ({ id, order: 1, copy: {
    comparisonModels: ['智己LS8纯电', competitor], comparisonRows: [{ dimension: '车型定位', values: ['本品已编辑', value] }],
  }, versions: [{ id: 'old' }], currentVersionId: 'old' });
  const original = { configRevision: 2, copyConfirmedRevision: 2, pages: [page('a', '竞品A', 'A已编辑'), page('b', '竞品B', 'B已编辑')] };
  const merged = mergeGraphicComparisonPages(original);
  assert.equal(merged.pages.length, 1);
  assert.deepEqual(merged.pages[0].copy.comparisonModels, ['智己LS8纯电', '竞品A', '竞品B']);
  assert.deepEqual(merged.pages[0].copy.comparisonRows[0].values, ['本品已编辑', 'A已编辑', 'B已编辑']);
  assert.equal(merged.copyConfirmedRevision, undefined);
  assert.equal(merged.history[0].pages.length, 2);
  assert.equal(mergeGraphicComparisonPages(merged), merged);
});
