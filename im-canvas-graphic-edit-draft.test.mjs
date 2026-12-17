import test from 'node:test';
import assert from 'node:assert/strict';
import { commitGraphicDraft, graphicEditSignature } from './im-canvas-graphic-edit-draft.js';
import { editGraphicCopy, setGraphicTemplate } from './im-canvas-graphic-workflow.js';
const fixture = () => ({ rows: { a: { scriptId: 'a', approvalActive: true, configRevision: 2, copyConfirmedRevision: 2,
  pages: [{ id: 'page', copy: { title: '旧标题' }, matchedAt: 'matched', currentVersionId: 'old',
    versions: [{ id: 'old', ref: { id: 'file' } }], assets: [{ slotId: 'product', ref: { id: 'photo' } }],
    status: 'ready', review: { status: 'approved', versionId: 'old' } }] } }, exports: [{ id: 'archive' }] });

test('copy drafts preserve source and archived output until committed and require rematching', () => {
  const base = fixture();
  const draft = editGraphicCopy(base, 'a', 'page', { title: '新标题' });
  assert.equal(base.rows.a.pages[0].status, 'ready');
  const committed = commitGraphicDraft(base, base, draft, 2);
  assert.equal(committed.rows.a.pages[0].matchedAt, undefined);
  assert.equal(committed.rows.a.copyConfirmedRevision, undefined);
  assert.deepEqual(committed.rows.a.pages[0].versions, base.rows.a.pages[0].versions);
  assert.equal(committed.rows.a.history[0].pages[0].review.status, 'approved');
  assert.deepEqual(committed.exports, base.exports);
  assert.throws(() => commitGraphicDraft(committed, base, draft, 2), /版本已变化/u);
});

test('asset draft commit retires reviews while keeping copy confirmed and prior versions archived', () => {
  const base = fixture(), draft = structuredClone(base);
  draft.rows.a.pages[0].assets[0].ref.id = 'new-photo';
  const committed = commitGraphicDraft(base, base, draft, 3);
  assert.equal(committed.rows.a.configRevision, 3);
  assert.equal(committed.rows.a.copyConfirmedRevision, 3);
  assert.equal(committed.rows.a.pages[0].status, 'stale');
  assert.equal(committed.rows.a.pages[0].review.status, 'pending');
  assert.equal(committed.rows.a.history[0].pages[0].assets[0].ref.id, 'photo');
  assert.equal(committed.rows.a.pages[0].versions[0].ref.id, 'file');
  assert.notEqual(graphicEditSignature(base, 3), graphicEditSignature(draft, 3));
});

test('copy confirmation accepts background output updates and preserves the latest image history', () => {
  const base = fixture(), draft = editGraphicCopy(base, 'a', 'page', { title: '新标题' });
  const current = structuredClone(base);
  current.rows.a.pages[0].versions.push({ id: 'latest', ref: { id: 'latest-file' } });
  current.rows.a.pages[0].currentVersionId = 'latest';
  current.rows.a.pages[0].review = { status: 'approved', versionId: 'latest' };
  current.rows.a.history = [{ status: 'previous-output' }];
  const committed = commitGraphicDraft(current, base, draft, 2), row = committed.rows.a;
  assert.equal(row.pages[0].copy.title, '新标题');
  assert.equal(row.pages[0].currentVersionId, 'latest');
  assert.deepEqual(row.pages[0].versions, current.rows.a.pages[0].versions);
  assert.equal(row.pages[0].status, 'stale');
  assert.equal(row.pages[0].review.status, 'pending');
  assert.equal(row.copyConfirmedRevision, undefined);
  assert.equal(row.history[0].status, 'previous-output');
  assert.equal(row.history.at(-1).pages[0].review.versionId, 'latest');
  assert.deepEqual(current.rows.a.pages[0].review, { status: 'approved', versionId: 'latest' });
});

test('asset confirmation accepts review and progress updates without reverting newer output', () => {
  const base = fixture(), draft = structuredClone(base), current = structuredClone(base);
  draft.rows.a.pages[0].assets[0].ref.id = 'replacement';
  current.rows.a.pages[0].progress = 100;
  current.rows.a.pages[0].versions.push({ id: 'new-output', ref: { id: 'new-file' } });
  current.rows.a.pages[0].currentVersionId = 'new-output';
  current.rows.a.configRevision = current.rows.a.copyConfirmedRevision = 4;
  const row = commitGraphicDraft(current, base, draft, 3).rows.a;
  assert.equal(row.pages[0].assets[0].ref.id, 'replacement');
  assert.equal(row.pages[0].currentVersionId, 'new-output');
  assert.equal(row.pages[0].versions.length, 2);
  assert.equal(row.configRevision, 5);
  assert.equal(row.copyConfirmedRevision, 5);
});

test('copy commits keep assets independently matched while editing', () => {
  const base = fixture(), draft = editGraphicCopy(base, 'a', 'page', { title: '新标题' }), current = structuredClone(base);
  current.rows.a.pages[0].assets[0].ref.id = 'newly-matched-photo';
  current.rows.a.pages[0].matchedAt = 'new-match';
  const row = commitGraphicDraft(current, base, draft, 2).rows.a;
  assert.equal(row.pages[0].assets[0].ref.id, 'newly-matched-photo');
  assert.equal(row.pages[0].matchedAt, undefined, 'edited copy must still be rematched');
});

test('equivalent field ordering does not cause a content conflict', () => {
  const base = fixture(), draft = editGraphicCopy(base, 'a', 'page', { title: '新标题' });
  const reorder = value => Array.isArray(value) ? value.map(reorder) : value && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).reverse().map(([key, child]) => [key, reorder(child)])) : value;
  assert.equal(commitGraphicDraft(reorder(base), base, draft, 2).rows.a.pages[0].copy.title, '新标题');
  assert.equal(graphicEditSignature(base, 3), graphicEditSignature(reorder(base), 3));
});

test('actual copy, template, source and asset conflicts remain protected', () => {
  for (const change of [
    row => { row.pages[0].copy.title = '其他成员的新标题'; },
    row => { row.templateId = 'another-template'; },
    row => { row.scriptRevision = 9; },
    row => { row.approvalActive = false; },
    row => { row.pages = []; },
  ]) {
    const base = fixture(), current = structuredClone(base), draft = editGraphicCopy(base, 'a', 'page', { title: '我的修改' });
    change(current.rows.a);
    assert.throws(() => commitGraphicDraft(current, base, draft, 2), /版本已变化/u);
  }
  const base = fixture(), current = structuredClone(base), draft = structuredClone(base);
  draft.rows.a.pages[0].assets[0].ref.id = 'my-photo';
  current.rows.a.pages[0].assets[0].ref.id = 'another-photo';
  assert.throws(() => commitGraphicDraft(current, base, draft, 3), /版本已变化/u);
  const removed = { ...current, rows: {} };
  assert.throws(() => commitGraphicDraft(removed, base, draft, 3), /版本已变化/u);
});

test('template changes archive current downstream output instead of treating it as a conflict', () => {
  const base = fixture(), current = structuredClone(base);
  const draft = setGraphicTemplate(base, ['a'], { id: 'new-template', version: 1 });
  current.rows.a.pages[0].review = { status: 'rejected', versionId: 'old', reason: '调整留白' };
  const row = commitGraphicDraft(current, base, draft, 1).rows.a;
  assert.equal(row.templateId, 'new-template');
  assert.deepEqual(row.pages, []);
  assert.equal(row.history.at(-1).pages[0].review.reason, '调整留白');
});
