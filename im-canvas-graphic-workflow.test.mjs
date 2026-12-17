import test from 'node:test';
import assert from 'node:assert/strict';
import { createGraphicRun, reconcileGraphicRun, updateGraphicRow, setGraphicTemplate, removeGraphicTemplate, graphicCopyIssues,
  editGraphicCopy, confirmGraphicCopy, graphicCopyConfirmed, updateGraphicPage, approveGraphicPage,
  adoptGraphicCandidate, undoGraphicAdoption, currentGraphicVersion, graphicExportable, recoverGraphicRun, graphicManifest, presetGraphicTemplates } from './im-canvas-graphic-workflow.js';
import { GRAPHIC_TEMPLATES, readGraphicWiki, generateGraphicContent, recommendGraphicTemplate } from './im-canvas-graphic-adapters.js';

const approved = (id = 'script-1', revision = 3, sequence = 1, contentType = '图文讲解') => ({
  task: { id: 'task-' + id, contentType, theme: 'LS8 座舱体验', sellingPoints: ['座椅细节'], sequence },
  script: { id, revision, body: '已确认脚本：介绍座舱体验与座椅细节。' },
});
function configured(id = 'script-1') {
  let run = reconcileGraphicRun(createGraphicRun(), [approved(id)]);
  run = setGraphicTemplate(run, [id], GRAPHIC_TEMPLATES[1]);
  const row = run.rows[id], wiki = readGraphicWiki({ task: row, template: row.template });
  const content = generateGraphicContent({ row, template: row.template, wiki });
  return updateGraphicRow(run, id, current => ({ ...current, wiki, pages: content.pages, status: 'copy' }));
}
function ready(id = 'script-1') {
  let run = confirmGraphicCopy(configured(id), id);
  for (const page of run.rows[id].pages) {
    run = updateGraphicPage(run, id, page.id, current => ({ ...current, status: 'ready', currentVersionId: 'v-' + page.id,
      versions: [{ id: 'v-' + page.id, ref: { id: 'image-' + page.id, source: 'project', projectId: 'project-1' } }] }));
    run = approveGraphicPage(run, id, page.id, 'approved');
  }
  return run;
}

test('approved graphic scripts create independent runs and reconcile without duplication', () => {
  const inputs = [approved(), approved('script-2', 2, 2), approved('oral', 1, 1, '数字人口播')];
  const run = reconcileGraphicRun(createGraphicRun(), inputs);
  assert.deepEqual(Object.keys(run.rows), ['script-1', 'script-2']);
  assert.equal(run.rows['script-1'].scriptRevision, 3);
  assert.equal(run.rows['script-2'].sequence, 2);
  assert.equal(reconcileGraphicRun(run, inputs), run);
});

test('each script receives its own preset without replacing saved template choices', () => {
  const inputs = [approved('comparison'), approved('scene'), approved('selling')];
  inputs[0].task.theme = '竞品参数对比';
  inputs[1].task.theme = '周末出游场景';
  const original = reconcileGraphicRun(createGraphicRun(), inputs);
  const run = presetGraphicTemplates(original, GRAPHIC_TEMPLATES, recommendGraphicTemplate);
  assert.deepEqual(Object.values(run.rows).map(row => row.templateId), ['graphic-comparison', 'graphic-scene', 'graphic-selling']);
  assert.equal(run.rows.comparison.configRevision, original.rows.comparison.configRevision);
  assert.notEqual(run.rows.comparison.template, GRAPHIC_TEMPLATES[0]);
  assert.equal(original.rows.comparison.templateId, undefined);
  assert.equal(presetGraphicTemplates(run, GRAPHIC_TEMPLATES, recommendGraphicTemplate), run);
  const edited = setGraphicTemplate(run, ['scene'], GRAPHIC_TEMPLATES[0]);
  assert.equal(edited.rows.comparison, run.rows.comparison);
  assert.equal(edited.rows.selling, run.rows.selling);
  assert.equal(presetGraphicTemplates(edited, GRAPHIC_TEMPLATES, recommendGraphicTemplate), edited);
});

test('removed templates remain empty after reload and can be added again independently', () => {
  const original = reconcileGraphicRun(ready(), [approved(), approved('script-2', 1, 2)]);
  const presets = presetGraphicTemplates(original, GRAPHIC_TEMPLATES, recommendGraphicTemplate);
  const removed = removeGraphicTemplate(presets, ['script-1']);
  const row = removed.rows['script-1'];
  assert.equal(row.templateId, undefined);
  assert.equal(row.template, undefined);
  assert.equal(row.templateRemoved, true);
  assert.equal(row.configRevision, presets.rows['script-1'].configRevision + 1);
  assert.equal(row.copyConfirmedRevision, undefined);
  assert.equal(row.contentAttempt, undefined);
  assert.deepEqual(row.pages, []);
  assert.equal(graphicExportable(row), false);
  assert.deepEqual(row.history.at(-1).pages, presets.rows['script-1'].pages);
  assert.equal(removed.rows['script-2'], presets.rows['script-2']);
  const reloaded = JSON.parse(JSON.stringify(removed));
  assert.equal(presetGraphicTemplates(reloaded, GRAPHIC_TEMPLATES, recommendGraphicTemplate), reloaded);
  assert.equal(removeGraphicTemplate(removed, ['script-1']), removed);
  const added = setGraphicTemplate(reloaded, ['script-1'], GRAPHIC_TEMPLATES[2]);
  assert.equal(added.rows['script-1'].templateId, GRAPHIC_TEMPLATES[2].id);
  assert.equal(added.rows['script-1'].templateRemoved, undefined);
  assert.equal(added.rows['script-2'], reloaded.rows['script-2']);
});

test('presetting tolerates an unavailable catalog and skips inactive scripts and historical pages', () => {
  const original = reconcileGraphicRun(createGraphicRun(), [approved()]);
  assert.equal(presetGraphicTemplates(original, [], recommendGraphicTemplate), original);
  const revoked = reconcileGraphicRun(original, []);
  assert.equal(presetGraphicTemplates(revoked, GRAPHIC_TEMPLATES, recommendGraphicTemplate), revoked);
  const historical = updateGraphicRow(original, 'script-1', row => ({ ...row, pages: [{ id: 'existing-page' }] }));
  assert.equal(presetGraphicTemplates(historical, GRAPHIC_TEMPLATES, recommendGraphicTemplate), historical);
});

test('script revision changes retire old output while preserving a reviewable history', () => {
  const original = ready(), old = original.rows['script-1'];
  const next = reconcileGraphicRun(original, [approved('script-1', 4)]);
  const row = next.rows['script-1'];
  assert.equal(row.scriptRevision, 4);
  assert.equal(row.configRevision, old.configRevision + 1);
  assert.deepEqual(row.pages, []);
  assert.equal(row.status, 'template');
  assert.equal(graphicExportable(row), false);
  assert.equal(row.history.at(-1).pages[0].currentVersionId, old.pages[0].currentVersionId);
  assert.equal(graphicExportable(old), true);
});

test('revoked script approval blocks output and must not silently restore copy approval', () => {
  const original = ready();
  const revoked = reconcileGraphicRun(original, []);
  assert.equal(revoked.rows['script-1'].approvalActive, false);
  assert.equal(revoked.rows['script-1'].status, 'stale');
  assert.equal(graphicExportable(revoked.rows['script-1']), false);
  assert.throws(() => graphicManifest(revoked, ['script-1']), /当前版本审核通过/u);
  const restored = reconcileGraphicRun(revoked, [approved()]);
  assert.equal(restored.rows['script-1'].approvalActive, true);
  assert.equal(graphicCopyConfirmed(restored.rows['script-1']), false);
});

test('changing templates snapshots the choice and invalidates downstream pages', () => {
  const original = ready(), template = structuredClone(GRAPHIC_TEMPLATES[2]);
  const changed = setGraphicTemplate(original, ['script-1'], template);
  const row = changed.rows['script-1'];
  assert.equal(row.templateId, template.id);
  assert.deepEqual(row.pages, []);
  assert.equal(row.copyConfirmedRevision, undefined);
  assert.equal(row.configRevision, original.rows['script-1'].configRevision + 1);
  template.textSlots[0].maxChars = 1;
  assert.notEqual(row.template.textSlots[0].maxChars, 1);
  assert.equal(graphicExportable(original.rows['script-1']), true);
  assert.equal(setGraphicTemplate(changed, ['unknown'], GRAPHIC_TEMPLATES[0]), changed);
  const inactive = reconcileGraphicRun(original, []);
  assert.equal(setGraphicTemplate(inactive, ['script-1'], GRAPHIC_TEMPLATES[0]), inactive);
});

test('a newer version of the same template invalidates prior layout and copy approval', () => {
  const original = ready(), current = original.rows['script-1'];
  const upgraded = { ...current.template, version: current.template.version + 1 };
  const changed = setGraphicTemplate(original, ['script-1'], upgraded);
  assert.equal(changed.rows['script-1'].templateId, current.templateId);
  assert.equal(changed.rows['script-1'].template.version, upgraded.version);
  assert.deepEqual(changed.rows['script-1'].pages, []);
  assert.equal(graphicCopyConfirmed(changed.rows['script-1']), false);
  assert.equal(setGraphicTemplate(changed, ['script-1'], upgraded), changed);
});

test('copy confirmation rejects missing wiki facts, required text and overflowing slots', () => {
  let run = configured(), row = run.rows['script-1'];
  assert.deepEqual(graphicCopyIssues(row), []);
  const pageId = row.pages[0].id;
  run = editGraphicCopy(run, 'script-1', pageId, { title: '', body: '正文' });
  assert.throws(() => confirmGraphicCopy(run, 'script-1'), /缺少标题/u);
  run = editGraphicCopy(run, 'script-1', pageId, { title: '🚗'.repeat(32), body: '正文' });
  assert.deepEqual(graphicCopyIssues(run.rows['script-1']), []);
  run = editGraphicCopy(run, 'script-1', pageId, { title: '🚗'.repeat(33), body: '正文' });
  assert.throws(() => confirmGraphicCopy(run, 'script-1'), /超出文字区容量/u);
  run = updateGraphicRow(configured(), 'script-1', current => ({ ...current, wiki: { missingFacts: ['竞品参数'] } }));
  assert.throws(() => confirmGraphicCopy(run, 'script-1'), /Wiki 待补充：竞品参数/u);
});

test('comparison cell edits survive saving and invalidate prior confirmation', () => {
  let run = configured(), row = run.rows['script-1'], page = row.pages[0];
  const copy = { ...page.copy, comparisonModels: ['车型 A', '车型 B', '车型 C'], comparisonValues: ['待补充资料', '已核实内容 B', '已核实内容 C'] };
  run = editGraphicCopy(run, row.scriptId, page.id, copy);
  assert.throws(() => confirmGraphicCopy(run, row.scriptId), /对比文案待补充/u);
  const edited = { ...copy, comparisonValues: ['已核实内容 A', '已核实内容 B', '已核实内容 C'] };
  run = editGraphicCopy(run, row.scriptId, page.id, edited);
  const saved = JSON.parse(JSON.stringify(confirmGraphicCopy(run, row.scriptId)));
  assert.deepEqual(saved.rows[row.scriptId].pages[0].copy.comparisonValues, edited.comparisonValues);
  assert.equal(graphicCopyConfirmed(saved.rows[row.scriptId]), true);
  run = editGraphicCopy(saved, row.scriptId, page.id, { ...edited, comparisonValues: ['', ...edited.comparisonValues.slice(1)] });
  assert.equal(graphicCopyConfirmed(run.rows[row.scriptId]), false);
  assert.throws(() => confirmGraphicCopy(run, row.scriptId), /对比文案待补充/u);
});

test('editing confirmed copy retires all old reviews and ignores unchanged edits', () => {
  const original = ready(), row = original.rows['script-1'], page = row.pages[0];
  assert.equal(editGraphicCopy(original, 'script-1', page.id, { ...page.copy }), original);
  const changed = editGraphicCopy(original, 'script-1', page.id, { ...page.copy, title: '修改后的标题' });
  assert.equal(graphicCopyConfirmed(changed.rows['script-1']), false);
  assert.equal(graphicExportable(changed.rows['script-1']), false);
  assert.ok(changed.rows['script-1'].pages.every(item => item.status === 'stale' && item.review.status === 'pending'));
  assert.equal(changed.rows['script-1'].pages[0].currentVersionId, page.currentVersionId);
  assert.throws(() => approveGraphicPage(changed, 'script-1', page.id, 'approved'), /当前版本成图/u);
  assert.equal(graphicExportable(row), true);
});

test('repaint adoption requires the exact base version and resets the review', () => {
  const original = ready(), page = original.rows['script-1'].pages[0];
  const payload = { baseVersionId: page.currentVersionId, mode: 'region', rect: { x: .1, y: .2, width: .3, height: .1 },
    instruction: '将标题改为准确文字', textValues: { title: '准确标题' }, candidate: { id: 'candidate-2', ref: { source: 'project', id: 'saved-candidate' } } };
  assert.throws(() => adoptGraphicCandidate(original, 'script-1', page.id, { ...payload, baseVersionId: 'outdated' }), /源图版本/u);
  assert.throws(() => adoptGraphicCandidate(original, 'script-1', page.id, { ...payload, candidate: {} }), /尚未保存/u);
  const adopted = adoptGraphicCandidate(original, 'script-1', page.id, payload);
  const current = adopted.rows['script-1'].pages[0];
  assert.notEqual(current.currentVersionId, page.currentVersionId);
  assert.equal(current.versions.length, page.versions.length + 1);
  assert.equal(current.review.status, 'pending');
  assert.equal(current.copy.title, '准确标题');
  assert.equal(currentGraphicVersion(current).ref.id, 'saved-candidate');
  assert.equal(currentGraphicVersion(current).baseVersionId, page.currentVersionId);
  assert.equal(graphicExportable(adopted.rows['script-1']), true);
  assert.throws(() => adoptGraphicCandidate(adopted, 'script-1', page.id, payload), /源图版本/u);
  const checked = approveGraphicPage(adopted, 'script-1', page.id, 'approved');
  assert.equal(graphicExportable(checked.rows['script-1']), true);
});

test('only current approved graphic pages are exportable and other pages can be directly reviewed', () => {
  const run = ready(), id = run.rows['script-1'].pages[0].id;
  for (const status of ['submitted', 'pending'])
    assert.throws(() => approveGraphicPage(run, 'script-1', id, status), /状态无效/u);
  for (const review of [{ status:'submitted' }, { status:'rejected', reason:'旧原因' }, { error:'旧异常' },
    { status:'approved', versionId:'old-version' },
    { status:'approved', versionId:run.rows['script-1'].pages[0].currentVersionId, reason:'旧原因', error:'旧异常' }]) {
    const legacy = updateGraphicPage(run, 'script-1', id, page => ({ ...page, review }));
    assert.equal(graphicExportable(legacy.rows['script-1']), true);
    const manifest = graphicManifest(legacy, ['script-1']);
    assert.equal(manifest.sets[0].pages.some(page => page.pageId === id), review.status === 'approved' && review.versionId === legacy.rows['script-1'].pages[0].currentVersionId);
    const approved = approveGraphicPage(legacy, 'script-1', id, 'approved');
    assert.equal(approved.rows['script-1'].pages[0].review.status, 'approved');
    assert.equal(approved.rows['script-1'].pages[0].review.reason, undefined);
    assert.equal(approved.rows['script-1'].pages[0].review.error, undefined);
  }
});

test('manual graphic approval binds the exact image version and deduplicates repeated approval', () => {
  const original = ready(), page = original.rows['script-1'].pages[0];
  const run = updateGraphicPage(original, 'script-1', page.id, item => ({ ...item, review: { status:'pending' } }));
  assert.throws(() => approveGraphicPage(run, 'script-1', page.id, 'approved', '', 'older-version'), /成图版本已变化/u);
  const approved = approveGraphicPage(run, 'script-1', page.id, 'approved', '', page.currentVersionId);
  const review = approved.rows['script-1'].pages[0].review;
  assert.equal(review.status, 'approved');
  assert.equal(review.versionId, page.currentVersionId);
  assert.ok(review.at);
  assert.equal(review.submissionId, undefined);
  assert.equal(approveGraphicPage(approved, 'script-1', page.id, 'approved'), approved);
  const adopted = adoptGraphicCandidate(approved, 'script-1', page.id, { baseVersionId:page.currentVersionId,
    mode:'whole', candidate:{ id:'next', ref:{ source:'project', id:'new-image' } } });
  assert.notEqual(adopted.rows['script-1'].pages[0].review.status, 'approved');
  assert.throws(() => approveGraphicPage(adopted, 'script-1', page.id, 'approved', '', page.currentVersionId), /成图版本已变化/u);
});

test('graphic rejection requires a reason, binds the current version and can be approved afterwards', () => {
  const original = ready(), page = original.rows['script-1'].pages[0];
  for (const reason of ['', '  \n\t', null, {}])
    assert.throws(() => approveGraphicPage(original, 'script-1', page.id, 'rejected', reason, page.currentVersionId), /请填写不通过原因/u);
  assert.throws(() => approveGraphicPage(original, 'script-1', page.id, 'rejected', '标题有错字', 'older-version'), /成图版本已变化/u);
  const rejected = approveGraphicPage(original, 'script-1', page.id, 'rejected', '  标题有错字  ', page.currentVersionId);
  const review = rejected.rows['script-1'].pages[0].review;
  assert.equal(review.status, 'rejected');
  assert.equal(review.reason, '标题有错字');
  assert.equal(review.versionId, page.currentVersionId);
  assert.ok(review.at);
  assert.equal(approveGraphicPage(rejected, 'script-1', page.id, 'rejected', '标题有错字', page.currentVersionId), rejected);
  assert.equal(original.rows['script-1'].pages[0].review.status, 'approved');
  const approved = approveGraphicPage(rejected, 'script-1', page.id, 'approved', '旧原因', page.currentVersionId);
  assert.equal(approved.rows['script-1'].pages[0].review.status, 'approved');
  assert.equal(approved.rows['script-1'].pages[0].review.reason, undefined);
  assert.equal(approved.rows['script-1'].pages[0].review.error, undefined);
  const stale = updateGraphicPage(original, 'script-1', page.id, item => ({ ...item, status: 'stale' }));
  assert.throws(() => approveGraphicPage(stale, 'script-1', page.id, 'rejected', '标题有错字'), /当前版本成图/u);
});

test('undoing an adopted repaint restores the prior image and copy', () => {
  const original = ready(), page = original.rows['script-1'].pages[0];
  assert.throws(() => undoGraphicAdoption(original, 'script-1', page.id), /上一版/u);
  const adopted = adoptGraphicCandidate(original, 'script-1', page.id, { baseVersionId: page.currentVersionId, mode: 'region',
    textValues: { title: '重绘后的标题' }, candidate: { id: 'candidate', ref: { source: 'project', id: 'new-image' } } });
  const restored = undoGraphicAdoption(adopted, 'script-1', page.id), current = restored.rows['script-1'].pages[0];
  assert.equal(current.currentVersionId, page.currentVersionId);
  assert.deepEqual(current.copy, page.copy);
  assert.equal(current.review.status, 'pending');
  assert.equal(current.versions.length, page.versions.length + 1);
  assert.equal(current.revisions.at(-1).mode, 'restore');
  assert.equal(graphicExportable(restored.rows['script-1']), true);
  assert.equal(graphicExportable(approveGraphicPage(restored, 'script-1', page.id, 'approved').rows['script-1']), true);
});

test('reload recovery interrupts orphan requests and preserves currently active attempts', () => {
  const run = updateGraphicRow(configured(), 'script-1', row => ({ ...row, contentAttempt: 'live-content',
    pages: row.pages.map((page, index) => ({ ...page, status: index ? 'queued' : 'generating', attemptId: index ? 'orphan' : 'live-image' })) }));
  const restored = recoverGraphicRun(run, new Set(['live-content', 'live-image']));
  assert.equal(restored.rows['script-1'].contentAttempt, 'live-content');
  assert.equal(restored.rows['script-1'].pages[0].status, 'generating');
  assert.ok(restored.rows['script-1'].pages.slice(1).every(page => page.status === 'interrupted' && !page.attemptId));
  assert.equal(run.rows['script-1'].pages[1].status, 'queued');
  const interrupted = recoverGraphicRun(run);
  assert.equal(interrupted.rows['script-1'].status, 'interrupted');
  assert.equal(interrupted.rows['script-1'].contentAttempt, undefined);
});

test('all comparison templates allow confirming a complete multi-competitor table', () => {
  const models = ['智己LS8纯电', '理想i6', '小鹏 G9L', '腾势N8'];
  const dimensions = [...new Set(['车型定位', '车身尺寸', '动力形式', '续航表现', '座舱配置', '智能驾驶',
    ...GRAPHIC_TEMPLATES.flatMap(template => template.comparisonDimensions || [])])];
  const wiki = { records: models.map(model => ({ model, parameters: Object.fromEntries(dimensions.map(key => [key, '已核实'])) })), missingFacts: [] };
  for (const template of GRAPHIC_TEMPLATES) {
    const row = { scriptId: 'test', theme: '竞品对比（理想i6、小鹏 G9L、腾势N8）', approvalActive: true, configRevision: 1, template, templateId: template.id, wiki };
    row.pages = generateGraphicContent({ row, template, wiki }).pages;
    assert.equal(row.pages.length, 1);
    assert.deepEqual(row.pages[0].copy.comparisonModels, models);
    assert.deepEqual(graphicCopyIssues(row), []);
    const run = confirmGraphicCopy({ version: 1, rows: { test: row } }, 'test');
    assert.equal(graphicCopyConfirmed(run.rows.test), true);
  }
});


test('graphic batch adoption validates all candidates before committing and keeps the first selected active', () => {
  const original = ready(), page = original.rows['script-1'].pages[0];
  const candidates = ['third', 'first'].map(id => ({ id, status: 'ready', ref: { id, source: 'project' },
    context: { baseVersionId: page.currentVersionId, instruction: id, textValues: { title: id } } }));
  const payload = { baseVersionId: page.currentVersionId, candidate: candidates[0], candidates };
  const adopted = adoptGraphicCandidate(original, 'script-1', page.id, payload);
  const current = adopted.rows['script-1'].pages[0];
  assert.deepEqual(current.versions.slice(-2).map(version => version.ref.id), ['third', 'first']);
  assert.equal(currentGraphicVersion(current).ref.id, 'third');
  assert.equal(current.copy.title, 'third');
  assert.equal(current.versions.at(-1).copy.title, 'first');
  assert.equal(adopted.rows['script-1'].pages.length, original.rows['script-1'].pages.length + 1);
  const added = adopted.rows['script-1'].pages[1];
  assert.equal(added.variantOf, page.id);
  assert.equal(currentGraphicVersion(added).ref.id, 'first');
  assert.notEqual(added.id, page.id);
  assert.equal(reconcileGraphicRun(adopted).rows['script-1'].pages.length, adopted.rows['script-1'].pages.length, 'reconciliation keeps adopted images as separate cards');
  const editedAdded = adoptGraphicCandidate(adopted, 'script-1', added.id, { baseVersionId: added.currentVersionId, candidate: { id: 'next', ref: { id: 'next-file' } } });
  assert.equal(currentGraphicVersion(editedAdded.rows['script-1'].pages[1]).ref.id, 'next-file');
  assert.equal(currentGraphicVersion(editedAdded.rows['script-1'].pages[0]).ref.id, 'third');
  assert.equal(current.review.status, 'pending');
  assert.equal(undoGraphicAdoption(adopted, 'script-1', page.id).rows['script-1'].pages[0].currentVersionId, page.currentVersionId);
  assert.doesNotThrow(() => adoptGraphicCandidate(original, 'script-1', page.id, { ...payload, candidates: [candidates[0], { ...candidates[1], context: { textValues: { title: '已生成的候选文字不再受原模板字数限制'.repeat(8) } } }] }));
  assert.throws(() => adoptGraphicCandidate(original, 'script-1', page.id, { ...payload, candidates: [candidates[0], { ...candidates[1], context: { baseVersionId: 'stale' } }] }), /源图版本/u);
  assert.equal(original.rows['script-1'].pages[0], page);
});
