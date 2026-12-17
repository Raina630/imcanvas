import test from 'node:test';
import assert from 'node:assert/strict';
import { activeGraphicRows, graphicSharedContent, graphicSharedSignature, graphicSharedAssetIssues,
  reduceGraphicSharedContent, commitGraphicSharedDraft, snapshotGraphicSharedContent } from './im-canvas-graphic-shared-content.js';
import { editGraphicCopy, setGraphicTemplate } from './im-canvas-graphic-workflow.js';

function fixture(count = 3) {
  return { version: 1, exports: [{ id: 'previous-export' }], rows: Object.fromEntries(Array.from({ length: count }, (_, i) => ['row-' + i, {
    scriptId: 'row-' + i, scriptRevision: 1, sequence: i + 1, approvalActive: true, configRevision: 2,
    templateId: 'template', template: { id: 'template', textSlots: [{ id: 'title', label: '标题', maxChars: 32 }], imageSlots: [{ id: 'product', label: '产品配图' }] },
    pages: [{ id: 'page-' + i, order: 1, copy: { title: '共同文案' }, assets: [{ slotId: 'product', status: 'uploaded', ref: { id: 'asset-' + i } }],
      matchedAt: 'matched', status: 'ready', currentVersionId: 'v-' + i, versions: [{ id: 'v-' + i, ref: { id: 'old-' + i } }], review: { status: 'approved' } }],
  }])) };
}

test('legacy input comes from the first valid suite without changing results, variants or versions', () => {
  const run = fixture(), before = structuredClone(run);
  run.rows['row-0'].pages.push({ ...run.rows['row-0'].pages[0], id: 'repaint-variant', variantOf: 'page-0' });
  const shared = graphicSharedContent(run);
  assert.equal(shared.scriptId, 'row-0');
  assert.equal(shared.pages.length, 1);
  assert.deepEqual(shared.pages[0].versions, []);
  assert.equal(shared.pages[0].currentVersionId, undefined);
  shared.pages[0].copy.title = 'local draft';
  assert.deepEqual(run.rows['row-0'].pages[0], before.rows['row-0'].pages[0]);
  assert.deepEqual(run.exports, before.exports);
});

test('an explicit shared input stays independent from subsequent output repaint edits', () => {
  const run = fixture(); run.sharedContent = graphicSharedContent(run);
  run.rows['row-0'].pages[0].copy.title = 'individual repaint';
  assert.equal(graphicSharedContent(run).pages[0].copy.title, '共同文案');
  run.sharedContent.scriptRevision++;
  assert.equal(graphicSharedContent(run).scriptRevision, 1, 'obsolete source revisions are ignored');
});

test('one confirmation snapshots identical inputs with unique IDs and independent objects for all requested suites', () => {
  for (const count of [1, 3]) {
    const run = fixture(count), submitted = snapshotGraphicSharedContent(run, count), rows = activeGraphicRows(submitted);
    assert.equal(rows.length, count);
    assert.equal(new Set(rows.flatMap(row => row.pages.map(page => page.id))).size, count);
    for (const row of rows) {
      assert.deepEqual(row.pages[0].copy, submitted.sharedContent.pages[0].copy);
      assert.deepEqual(row.pages[0].assets, submitted.sharedContent.pages[0].assets);
      assert.equal(row.copyConfirmedRevision, row.configRevision);
      assert.equal(row.pages[0].currentVersionId, undefined);
      assert.equal(row.history.at(-1).pages[0].currentVersionId, 'v-' + (row.sequence - 1));
    }
    rows[0].pages[0].copy.title = 'result-only change';
    assert.equal(submitted.sharedContent.pages[0].copy.title, '共同文案');
    if (count > 1) assert.equal(rows[1].pages[0].copy.title, '共同文案');
    assert.deepEqual(submitted.exports, run.exports);
    assert.equal(snapshotGraphicSharedContent(submitted, count), submitted, 'retries preserve snapshots and repaint changes');
  }
});

test('incomplete inputs and changed quantities cannot create snapshots', () => {
  const run = fixture();
  assert.throws(() => snapshotGraphicSharedContent(run, 2), /数量/);
  run.rows['row-0'].pages[0].assets = [];
  assert.equal(graphicSharedAssetIssues(graphicSharedContent(run)).length, 1);
  assert.throws(() => snapshotGraphicSharedContent(run, 3), /配图/);
  run.rows['row-0'].pages[0].copy.title = '';
  assert.throws(() => snapshotGraphicSharedContent(run, 3), /标题/);
});

test('combined drafts commit text and assets while preserving result updates settled in the background', () => {
  const base = fixture(), draft = reduceGraphicSharedContent(base, (value, row) => editGraphicCopy(value, row.scriptId, row.pages[0].id, { title: '新文案' }));
  draft.sharedContent.pages[0].assets = [{ slotId: 'product', status: 'uploaded', ref: { id: 'new-asset' } }];
  const latest = structuredClone(base);
  latest.rows['row-1'].pages[0].versions.push({ id: 'background-result' });
  const committed = commitGraphicSharedDraft(latest, base, draft);
  assert.equal(committed.sharedContent.pages[0].copy.title, '新文案');
  assert.equal(committed.sharedContent.pages[0].assets[0].ref.id, 'new-asset');
  assert.equal(committed.rows['row-1'].pages[0].versions.at(-1).id, 'background-result');
  assert.equal(committed.rows['row-0'].pages[0].copy.title, '共同文案');
  const other = reduceGraphicSharedContent(base, (value, row) => setGraphicTemplate(value, [row.scriptId], { id: 'other', version: 1 }));
  assert.throws(() => commitGraphicSharedDraft(other, base, draft), /版本已变化/);
});

test('shared signatures ignore background result progress and retain actual shared edits', () => {
  const run = fixture(), sig = graphicSharedSignature(run);
  run.rows['row-0'].pages[0].progress = 100;
  run.rows['row-0'].pages[0].review = { status: 'approved', at: 'newer' };
  assert.equal(graphicSharedSignature(run), sig);
  run.rows['row-0'].pages[0].copy.title = 'changed';
  assert.notEqual(graphicSharedSignature(run), sig);
});

test('five graphic groups snapshot four independent one-page draws without multiplying shared input', () => {
  const run = fixture(5);
  for (const row of Object.values(run.rows)) row.drawCount = 4;
  const submitted = snapshotGraphicSharedContent(run,5);
  assert.equal(submitted.sharedContent.pages.length,1);
  const pages = activeGraphicRows(submitted).flatMap(row => row.pages);
  assert.equal(pages.length,20);
  assert.equal(new Set(pages.map(page => page.id)).size,20);
  for (const row of activeGraphicRows(submitted)) {
    assert.deepEqual(row.pages.map(page => page.drawIndex),[1,2,3,4]);
    assert.ok(row.pages.every(page => page.order === 1));
  }
  pages[1].copy.title = 'Only draw two changed';
  assert.equal(pages[0].copy.title,'共同文案');
  assert.equal(submitted.sharedContent.pages[0].copy.title,'共同文案');
  assert.equal(snapshotGraphicSharedContent(submitted,5),submitted);
});
