import test from 'node:test';
import assert from 'node:assert/strict';
import { graphicManifest } from './im-canvas-graphic-workflow.js';
import { safeGraphicFilename, createGraphicZip, graphicExportEntries } from './im-canvas-graphic-export.js';
import { renderGraphicPage } from './im-canvas-graphic-render.js';

const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=', 'base64'));
function page(order) {
  const versionId = 'version-' + order;
  return { id: 'page-' + order, order, status: 'ready', copy: { title: '第' + order + '页', body: '审核通过的文案' }, imageBrief: '配图要求',
    wikiRefs: [{ id: 'wiki-1', version: 'fixture-1' }], currentVersionId: versionId,
    versions: [{ id: versionId, ref: { source: 'project', id: 'image-' + order, projectId: 'project-1' } }],
    review: { status: 'approved', versionId } };
}
function row(sequence) {
  return { scriptId: 'script-' + sequence, taskId: 'task-' + sequence, scriptRevision: 2, configRevision: 5,
    approvalActive: true, copyConfirmedRevision: 5, theme: 'LS8 座舱体验', sequence,
    template: { id: 'selling', name: '本品卖点模板', version: 3 },
    wiki: { mode: 'mock', version: 'fixture-1', label: '示例 AI wiki（非真实品牌资料）' }, pages: [page(2), page(1)] };
}
function run() { return { rows: { 'script-2': row(2), 'script-1': row(1) }, exports: [] }; }
function readZip(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer), decoder = new TextDecoder();
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  const count = view.getUint16(end + 10, true), directorySize = view.getUint32(end + 12, true);
  let directory = view.getUint32(end + 16, true);
  assert.equal(directory + directorySize, end);
  const entries = new Map();
  for (let index = 0; index < count; index++) {
    assert.equal(view.getUint32(directory, true), 0x02014b50);
    assert.equal(view.getUint16(directory + 8, true) & 0x0800, 0x0800);
    assert.equal(view.getUint16(directory + 10, true), 0);
    const size = view.getUint32(directory + 24, true), nameLength = view.getUint16(directory + 28, true);
    const name = decoder.decode(bytes.slice(directory + 46, directory + 46 + nameLength));
    const local = view.getUint32(directory + 42, true), localNameLength = view.getUint16(local + 26, true);
    const localExtraLength = view.getUint16(local + 28, true);
    assert.equal(view.getUint32(local, true), 0x04034b50);
    assert.equal(view.getUint32(local + 22, true), size);
    assert.equal(view.getUint32(local + 14, true), view.getUint32(directory + 16, true));
    assert.equal(decoder.decode(bytes.slice(local + 30, local + 30 + localNameLength)), name);
    const start = local + 30 + localNameLength + localExtraLength;
    assert.ok(!entries.has(name), 'duplicate ZIP member: ' + name);
    entries.set(name, bytes.slice(start, start + size));
    directory += 46 + nameLength + view.getUint16(directory + 30, true) + view.getUint16(directory + 32, true);
  }
  return entries;
}

test('formal manifests require confirmed copy and at least one approved current image', () => {
  assert.throws(() => graphicManifest(run(), []), /审核通过/u);
  assert.throws(() => graphicManifest(run(), ['missing-script']), /当前版本审核通过/u);
  for (const change of [
    current => { current.approvalActive = false; },
    current => { current.copyConfirmedRevision = 4; },
    current => { current.pages.forEach(page => { page.status = 'generating'; }); },
    current => { current.pages.forEach(page => { page.versions = []; }); },
    current => { current.pages.forEach(page => { page.review.status = 'pending'; }); },
    current => { current.pages.forEach(page => { page.review.status = 'rejected'; }); },
    current => { current.pages.forEach(page => { page.currentVersionId = 'new-version'; page.versions.push({ id:'new-version', ref:{ id:'new-image' } }); }); },
  ]) {
    const state = run(); change(state.rows['script-1']);
    assert.throws(() => graphicManifest(state, ['script-1']), /当前版本审核通过/u);
  }
});

test('partial approval exports only current approved PNGs and omits rejected, unfinished and stale versions', async () => {
  const state = run(), row = state.rows['script-1'];
  row.pages = [page(1), ...[2,3,4,5].map(order => page(order))];
  row.pages[1].review.status = 'pending';
  row.pages[2].review.status = 'rejected';
  row.pages[3].status = 'generating';
  row.pages[4].currentVersionId = 'replacement';
  row.pages[4].versions.push({ id:'replacement', ref:{ id:'replacement-file' } });
  const manifest = graphicManifest(state, ['script-1'], { theme:'图文' });
  assert.deepEqual(manifest.sets[0].pages.map(item => item.pageId), ['page-1']);
  const entries = graphicExportEntries(manifest, new Map([['image-1', new Blob([png])]]));
  const zip = readZip(await (await createGraphicZip(entries)).arrayBuffer());
  assert.deepEqual([...zip.keys()], ['图文/01-LS8 座舱体验/01.png','manifest.json']);
  row.pages[0].review.status = 'rejected';
  assert.throws(() => graphicManifest(state, ['script-1']), /当前版本审核通过/u, 'rechecking before download catches an approval revoked during export');
});

test('manifest ordering follows script sequence then page order and retains provenance', () => {
  const state = run(), manifest = graphicManifest(state, ['script-2', 'script-1'], { id: 'daily-1', theme: '每日图文任务' });
  assert.deepEqual(manifest.sets.map(set => set.sequence), [1, 2]);
  assert.ok(manifest.sets.every(set => set.pages.map(item => item.order).join(',') === '1,2'));
  assert.equal(manifest.sets[0].scriptRevision, 2);
  assert.equal(manifest.sets[0].template.version, 3);
  assert.equal(manifest.sets[0].wiki.version, 'fixture-1');
  assert.equal(manifest.sets[0].pages[0].review.versionId, manifest.sets[0].pages[0].version.id);
  assert.deepEqual(state.rows['script-1'].pages.map(item => item.order), [2, 1]);
});

test('export produces ordered PNG members and a complete manifest without altering image bytes', async () => {
  const manifest = graphicManifest(run(), ['script-2', 'script-1'], { theme: '每日/图文任务' });
  const blobs = new Map([['image-1', new Blob([png], { type: 'image/png' })], ['image-2', new Blob([png], { type: 'image/png' })]]);
  const entries = graphicExportEntries(manifest, blobs);
  assert.deepEqual(entries.map(entry => entry.name), [
    '每日_图文任务/01-LS8 座舱体验/01.png', '每日_图文任务/01-LS8 座舱体验/02.png',
    '每日_图文任务/02-LS8 座舱体验/01.png', '每日_图文任务/02-LS8 座舱体验/02.png', 'manifest.json',
  ]);
  const zip = await createGraphicZip(entries);
  assert.equal(zip.type, 'application/zip');
  const extracted = readZip(await zip.arrayBuffer());
  for (const [name, data] of extracted) if (name.endsWith('.png')) assert.deepEqual(data, png);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(extracted.get('manifest.json'))), manifest);
  blobs.delete('image-2');
  assert.throws(() => graphicExportEntries(manifest, blobs), /第 2 页成图文件不可读取/u);
});

test('ZIP CRCs match the standard known vector and oversized entry counts are rejected', async () => {
  const zip = await createGraphicZip([{ name: '校验.txt', blob: new Blob(['123456789']) }]);
  const buffer = await zip.arrayBuffer(), view = new DataView(buffer);
  assert.equal(view.getUint32(14, true), 0xcbf43926);
  assert.equal(new TextDecoder().decode(readZip(buffer).get('校验.txt')), '123456789');
  await assert.rejects(createGraphicZip(new Array(65536)), /分批导出/u);
});

test('task names cannot create parent-directory or empty ZIP path segments', () => {
  for (const value of ['..', '.', '   ', '', null]) {
    const safe = safeGraphicFilename(value);
    assert.ok(safe.trim().length > 0);
    assert.ok(!['.', '..'].includes(safe.trim()), String(value));
    assert.ok(!/[\\/\u0000-\u001f]/u.test(safe));
  }
  assert.equal(safeGraphicFilename('任务/标题\\稿:一?'), '任务_标题_稿_一_');
  assert.ok(safeGraphicFilename('图'.repeat(140)).length <= 100);
});

test('fixed template rendering wraps all text and adjusts line height instead of rejecting a poster', async t => {
  let encoded = false; const drawn = [];
  const context = { fillRect() {}, measureText: text => ({ width: Array.from(text).length * 20 }), fillText: value => drawn.push(value) };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { fonts: { ready: Promise.resolve() },
    createElement: () => ({ width: 0, height: 0, getContext: () => context, toBlob: callback => { encoded = true; callback(new Blob(['PNG'], {type:'image/png'})); } }) } });
  t.after(() => { if (original) Object.defineProperty(globalThis, 'document', original); else delete globalThis.document; });
  const template = { width: 100, height: 100, background: '#fff', imageSlots: [], accent: '#000',
    textSlots: [{ id: 'title', label: '标题', rect: { x: 0, y: 0, width: .5, height: .5 }, fontSize: 20, maxLines: 1 }] };
  const blob = await renderGraphicPage({ template, page: { assets: [], copy: { title: '123456' } } });
  assert.equal(encoded, true); assert.equal(blob.type, 'image/png');
  assert.equal(drawn.join(''), '123456');
});

test('five groups of single-page draws export twenty files without duplicate archive members', async () => {
  const rows = Object.fromEntries(Array.from({ length:5 },(_,index) => {
    const current = row(index + 1); current.drawCount = 4;
    current.pages = Array.from({ length:4 },(_,draw) => {
      const currentPage = page(1); currentPage.drawIndex = draw + 1;
      currentPage.id = current.scriptId + '-draw-' + (draw + 1);
      return currentPage;
    });
    return [current.scriptId,current];
  }));
  const manifest = graphicManifest({ rows },Object.keys(rows),{ theme:'抽卡图文' });
  const entries = graphicExportEntries(manifest,new Map([['image-1',new Blob([png])]]));
  const zip = readZip(await (await createGraphicZip(entries)).arrayBuffer());
  assert.equal([...zip.keys()].filter(name => name.endsWith('.png')).length,20);
  assert.ok([...zip.keys()].some(name => name.endsWith('/draw-04-01.png')));
  assert.ok(manifest.sets.every(set => set.pages.every(page => page.order === 1 && page.drawIndex >= 1)));
});
