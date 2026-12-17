import test from 'node:test';
import assert from 'node:assert/strict';
import { GRAPHIC_PALETTES, DEFAULT_GRAPHIC_PALETTE_IDS, normalizeGraphicPaletteIds, getGraphicPalette } from './im-canvas-graphic-palettes.js';
import { ensureDailyTask, updateDailyTaskBrief, normalizeScheduleRows } from './im-canvas-production-workflow.js';
import { collectGraphicTasks, regenerateDailyGraphicTask } from './im-canvas-graphic-task-source.js';
import { reconcileGraphicRun, graphicManifest } from './im-canvas-graphic-workflow.js';
import { activeGraphicRows, graphicSharedSignature, snapshotGraphicSharedContent } from './im-canvas-graphic-shared-content.js';
import { graphicExportEntries } from './im-canvas-graphic-export.js';

const now = Date.parse('2026-12-12T12:00:00Z');
const source = { id: 'palette-task', date: '2026-12-12', contentType: '图文讲解', quantity: 3,
  theme: '竞品对比（理想i6、小鹏 G9L、腾势N8）', sellingPoints: '金融方案对比' };
const fixture = () => ensureDailyTask({}, { row: source });
const selection = GRAPHIC_PALETTES.slice(0, 3).map(item => item.id);
function preparedRun(paletteIds = selection) {
  const run = { version: 1, rows: {}, exports: [] };
  paletteIds.forEach((paletteId, index) => {
    const scriptId = 'suite-' + index;
    run.rows[scriptId] = { scriptId, scriptRevision: 1, sequence: index + 1, approvalActive: true,
      configRevision: 1, ...(paletteId && { paletteId }), pages: [] };
  });
  const first = activeGraphicRows(run)[0];
  run.sharedContent = { ...first, templateId: 'test-template',
    template: { id: 'test-template', version: 1, name: '对比模板', width: 1080, height: 1920,
      background: '#aaaaaa', accent: '#555555', imageSlots: [], textSlots: [{ id: 'title', label: '标题', maxChars: 32 }] },
    pages: [{ id: 'shared-page', order: 1, copy: { title: '车型金融对比' }, assets: [] }] };
  return run;
}
function approveOutputs(run) {
  for (const row of activeGraphicRows(run)) for (const page of row.pages) {
    const versionId = 'version-' + page.id;
    page.status = 'ready'; page.currentVersionId = versionId;
    page.versions = [{ id: versionId, ref: { id: 'image-' + page.id } }];
    page.review = { status: 'approved', versionId };
  }
  return run;
}

test('graphic selections persist in catalogue order and drive quantity through source refresh and reload', () => {
  const { state, runId } = fixture();
  const nodes = updateDailyTaskBrief(state.nodes, runId, { sellingPoints: '新Brief', quantity: 99,
    graphicPaletteIds: [...selection].reverse() });
  const row = nodes[0].production.rows[0];
  assert.equal(row.quantity, 3);
  assert.deepEqual(row.graphicPaletteIds, selection);
  const refreshed = ensureDailyTask({ ...state, nodes }, { row: { ...source, quantity: 17, projectName: '新项目', sellingPoints: '日历原文' } });
  const saved = refreshed.state.nodes[0].production.rows[0];
  assert.equal(saved.projectName, '新项目');
  assert.equal(saved.sellingPoints, '新Brief');
  assert.equal(saved.quantity, selection.length);
  assert.deepEqual(saved.graphicPaletteIds, selection);
  assert.deepEqual(JSON.parse(JSON.stringify(saved)).graphicPaletteIds, selection);
  assert.equal(ensureDailyTask(refreshed.state, { row: { ...source, quantity: 17, projectName: '新项目' } }).state, refreshed.state);
  const normalized = normalizeScheduleRows([{ ...source, graphicPaletteIds: selection, quantity: 40 }], source.date);
  assert.equal(normalized.rows[0].quantity, selection.length);
  assert.deepEqual(normalized.rows[0].graphicPaletteIds, selection);
});

test('five default palettes are valid and same-count palette changes cannot be discarded as a no-op', () => {
  assert.equal(DEFAULT_GRAPHIC_PALETTE_IDS.length, 5);
  assert.deepEqual(normalizeGraphicPaletteIds(DEFAULT_GRAPHIC_PALETTE_IDS), DEFAULT_GRAPHIC_PALETTE_IDS);
  const { state, runId } = fixture();
  const original = updateDailyTaskBrief(state.nodes, runId, { sellingPoints: 'Brief', graphicPaletteIds: selection });
  const replacement = [selection[0], selection[1], GRAPHIC_PALETTES[3].id];
  const changed = updateDailyTaskBrief(original, runId, { quantity: 3, sellingPoints: 'Brief', graphicPaletteIds: replacement });
  assert.notEqual(changed, original);
  assert.equal(changed[0].production.revision, original[0].production.revision + 1);
  assert.deepEqual(changed[0].production.rows[0].graphicPaletteIds, replacement);
  assert.equal(updateDailyTaskBrief(changed, runId, { sellingPoints: 'Brief', graphicPaletteIds: [...replacement].reverse() }), changed);
});

test('explicit invalid or empty palette input never confirms a task or mutates a valid brief', () => {
  const { state, runId } = fixture();
  for (const graphicPaletteIds of [[], ['unknown-palette'], [selection[0], 'unknown-palette'], [null], 'black-gold', null]) {
    const brief = { quantity: 5, sellingPoints: 'Brief', graphicPaletteIds };
    assert.equal(updateDailyTaskBrief(state.nodes, runId, brief), state.nodes);
    assert.equal(regenerateDailyGraphicTask(state.nodes, runId, brief, now), state.nodes);
    assert.equal(normalizeScheduleRows([{ ...source, graphicPaletteIds }], source.date).rows.length, 0);
  }
  const nonGraphic = ensureDailyTask({}, { row: { ...source, id: 'oral', contentType: '数字人口播' } });
  const updated = updateDailyTaskBrief(nonGraphic.state.nodes, nonGraphic.runId,
    { quantity: 2, sellingPoints: '口播Brief', graphicPaletteIds: selection });
  assert.equal(updated[0].production.rows[0].quantity, 2);
  assert.equal(updated[0].production.rows[0].graphicPaletteIds, undefined);
});

test('confirmed palette tasks expand one suite per selection with stable independent palette identities', () => {
  const { state, runId } = fixture();
  const nodes = regenerateDailyGraphicTask(state.nodes, runId,
    { quantity: 99, sellingPoints: 'Brief', graphicPaletteIds: DEFAULT_GRAPHIC_PALETTE_IDS }, now);
  const entries = collectGraphicTasks(nodes);
  assert.equal(entries.length, 5);
  assert.deepEqual(entries.map(entry => entry.task.paletteId), DEFAULT_GRAPHIC_PALETTE_IDS);
  assert.equal(new Set(entries.map(entry => entry.script.id)).size, 5);
  const run = reconcileGraphicRun(undefined, entries);
  assert.deepEqual(activeGraphicRows(run).map(row => row.paletteId), DEFAULT_GRAPHIC_PALETTE_IDS);
  assert.equal(reconcileGraphicRun(run, entries), run);
  assert.deepEqual(collectGraphicTasks(JSON.parse(JSON.stringify(nodes))), entries);
  const newIds = [GRAPHIC_PALETTES[3].id, GRAPHIC_PALETTES[4].id, GRAPHIC_PALETTES[5].id, GRAPHIC_PALETTES[6].id, GRAPHIC_PALETTES[7].id];
  const changed = regenerateDailyGraphicTask(nodes, runId, { sellingPoints: 'Brief', graphicPaletteIds: newIds }, now + 1000);
  assert.deepEqual(collectGraphicTasks(changed).map(entry => entry.task.paletteId), newIds);
  assert.ok(collectGraphicTasks(changed).every(entry => !entries.some(old => old.script.id === entry.script.id)));
});

test('opening legacy confirmed quantities does not migrate them until palette generation is explicitly requested', () => {
  for (const count of [3, 8]) {
    const { state, runId } = ensureDailyTask({}, { row: { ...source, quantity: count } });
    const legacy = regenerateDailyGraphicTask(state.nodes, runId, { quantity: count, sellingPoints: '旧Brief' }, now);
    const reopened = ensureDailyTask({ ...state, nodes: legacy }, { row: { ...source, quantity: 5 } });
    assert.equal(reopened.state.nodes, legacy);
    const oldEntries = collectGraphicTasks(legacy);
    assert.equal(oldEntries.length, count);
    assert.ok(oldEntries.every(entry => !entry.task.paletteId));
    const migrated = regenerateDailyGraphicTask(legacy, runId,
      { quantity: count, sellingPoints: '旧Brief', graphicPaletteIds: DEFAULT_GRAPHIC_PALETTE_IDS }, now + 1000);
    const entries = collectGraphicTasks(migrated);
    assert.equal(entries.length, 5);
    assert.deepEqual(entries.map(entry => entry.task.paletteId), DEFAULT_GRAPHIC_PALETTE_IDS);
    assert.ok(entries.every(entry => !oldEntries.some(old => old.script.id === entry.script.id)));
    assert.equal(collectGraphicTasks(legacy).length, count);
  }
});

test('palette snapshots share copy but own palette templates and preserve completed variants on retries', () => {
  const run = preparedRun(), before = structuredClone(run);
  const submitted = snapshotGraphicSharedContent(run, selection.length);
  const rows = activeGraphicRows(submitted);
  assert.deepEqual(run, before, 'snapshot is pure');
  rows.forEach((row, index) => {
    assert.equal(row.paletteId, selection[index]);
    assert.equal(row.template.palette.id, selection[index]);
    assert.equal(row.template.background, getGraphicPalette(selection[index]).background);
    assert.deepEqual(row.pages[0].copy, submitted.sharedContent.pages[0].copy);
  });
  rows[0].template.palette.name = '独立模板';
  assert.equal(rows[1].template.palette.name, getGraphicPalette(selection[1]).name);
  assert.equal(submitted.sharedContent.template.palette, undefined);
  approveOutputs(submitted);
  rows[0].pages[0].copy.title = '独立修改';
  assert.equal(snapshotGraphicSharedContent(submitted, selection.length), submitted);
  const changed = structuredClone(submitted);
  changed.rows['suite-2'].paletteId = GRAPHIC_PALETTES[3].id;
  assert.notEqual(graphicSharedSignature(changed), graphicSharedSignature(submitted));
  const regenerated = snapshotGraphicSharedContent(changed, selection.length);
  assert.notEqual(regenerated, changed);
  assert.equal(regenerated.rows['suite-2'].template.palette.id, GRAPHIC_PALETTES[3].id);
  assert.equal(regenerated.rows['suite-2'].history.at(-1).pages[0].status, 'ready');
  assert.equal(snapshotGraphicSharedContent(regenerated, selection.length), regenerated);
});

test('palette manifests and ZIP paths identify variants while legacy output remains readable and unchanged', () => {
  const submitted = approveOutputs(snapshotGraphicSharedContent(preparedRun(), selection.length));
  const ids = activeGraphicRows(submitted).map(row => row.scriptId);
  const manifest = graphicManifest(submitted, ids, { theme: '金融对比' });
  assert.deepEqual(manifest.sets.map(set => set.paletteId), selection);
  assert.deepEqual(manifest.sets.map(set => set.paletteName), selection.map(id => getGraphicPalette(id).name));
  const blobs = new Map(manifest.sets.flatMap(set => set.pages.map(page => [page.version.ref.id, new Blob(['png'])])));
  const entries = graphicExportEntries(manifest, blobs);
  assert.ok(entries[0].name.includes('-' + getGraphicPalette(selection[0]).name + '/'));
  const legacy = preparedRun([undefined, undefined, undefined]);
  const legacyBefore = JSON.stringify(legacy);
  const legacySubmitted = approveOutputs(snapshotGraphicSharedContent(legacy, 3));
  assert.equal(JSON.stringify(legacy), legacyBefore);
  assert.ok(activeGraphicRows(legacySubmitted).every(row => !row.paletteId && !row.template.palette && row.template.background === '#aaaaaa'));
  assert.equal(snapshotGraphicSharedContent(legacySubmitted, 3), legacySubmitted);
  const legacyManifest = graphicManifest(legacySubmitted, ['suite-0'], { theme: '旧任务' });
  assert.equal(legacyManifest.sets[0].paletteId, undefined);
  const page = legacyManifest.sets[0].pages[0];
  assert.equal(graphicExportEntries(legacyManifest, new Map([[page.version.ref.id, new Blob(['png'])]]))[0].name, '旧任务/01-图文任务/01.png');
});
