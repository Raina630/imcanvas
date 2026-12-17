import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEDULE_SOURCE, dailyTaskId, ensureDailyTask, findDailyTask, migrateDailyCreation, restoreDailyCreationCanvas,
  dailyCreationHash, parseDailyCreationEntry, appendProductionSchedule, confirmProductionTasks,
  markScriptRunning, applyScriptGeneration, applyScriptCheck, approveProductionScripts,
  productionScriptsForSchedule, productionSummary, collectApprovedScripts, normalizeProductionEdits,
  isScriptApproved, updateDailyTaskBrief, regenerateDailyTask, dailyMixcutScript, isCurrentDailyMixcutScript, createDailyMixcutResolver,
} from './im-canvas-production-workflow.js';
import { mixcutConfig } from './im-canvas-mixcut-jobs.js';

const date = '2026-12-10';
const now = Date.parse('2026-12-10T12:00:00Z');
test('regeneration replaces scripts, rejects stale responses and isolates other tasks', () => {
  for (const contentType of ['数字人口播', '图文讲解', '产品混剪']) {
    let { state, runId } = ensureDailyTask(undefined, { row: row('regen', contentType, 3) });
    state = ensureDailyTask(state, { row: row('other') }).state;
    let nodes = confirmProductionTasks(state.nodes, runId, now);
    const old = productionScriptsForSchedule(nodes, runId)[0];
    nodes = approve(nodes, runId, old.id);
    const other = nodes.find(node => node.id !== runId && node.production.role === 'schedule');
    const next = regenerateDailyTask(nodes, runId, { quantity: 1, sellingPoints: '新卖点' }, now + 1000);
    const scripts = productionScriptsForSchedule(next, runId);
    assert.equal(scripts.length, 1);
    assert.equal(scripts[0].production.task.sellingPoints, '新卖点');
    assert.equal(scripts[0].production.status, 'queued');
    assert.equal(isScriptApproved(scripts[0]), false);
    assert.notEqual(scripts[0].id, old.id);
    assert.equal(next.find(node => node.id === other.id), other);
    const stale = applyScriptGeneration(next, old.id, { attemptId: 'old', inputRevision: 1, body: '旧结果' });
    assert.deepEqual(stale, next);
    const increased = regenerateDailyTask(next, runId, { quantity: 5, sellingPoints: '' });
    assert.equal(productionScriptsForSchedule(increased, runId).length, 5);
    assert.notEqual(productionScriptsForSchedule(increased, runId)[0].id, scripts[0].id);
    assert.equal(regenerateDailyTask(next, runId, { quantity: 0, sellingPoints: '' }), next);
    const locked = next.map(node => node.id === runId ? { ...node, locked: true } : node);
    assert.equal(regenerateDailyTask(locked, runId, { quantity: 2, sellingPoints: '' }), locked);
  }
});
const row = (id, contentType = '数字人口播', quantity = 1) => ({ id, date, contentType, quantity,
  theme: id + '主题', sellingPoints: id + '卖点' });
function approve(nodes, runId, scriptId) {
  const inputRevision = nodes.find(node => node.id === scriptId).production.revision;
  nodes = markScriptRunning(nodes, scriptId, 'test-request');
  nodes = applyScriptGeneration(nodes, scriptId, { attemptId: 'test-request', inputRevision,
    body: '人工审核过的原脚本正文', skillKey: 'marketing.digital-human.script' });
  nodes = applyScriptCheck(nodes, scriptId, { attemptId: 'test-request', inputRevision: inputRevision + 1,
    result: { passed: true, status: 'passed', label: 'mock/规则自检', issues: [] } });
  return approveProductionScripts(nodes, runId, [scriptId], now);
}
function oldDocument() {
  const base = { nodes: [], nodeEdges: [], lastNodeNumbers: {} };
  const state = { ...base, ...appendProductionSchedule(base, {
    date, rows: [row('talk', '数字人口播', 2), row('graphic', '图文讲解')],
  }) };
  const oldRunId = state.nodes[0].id;
  state.nodes = confirmProductionTasks(state.nodes, oldRunId, now);
  state.nodes = approve(state.nodes, oldRunId, state.nodes[1].id);
  const ordinary = { id: 'ordinary-canvas-text', kind: '文本', content: '原有创作', x: 30, y: 60 };
  return { doc: { nodes: [ordinary, ...state.nodes], edges: [{ id: 'old-link', from: oldRunId, to: state.nodes[1].id }] },
    oldRunId, oldScript: state.nodes[1], ordinary };
}

function legacyDailyMixcut(quantity = 3) {
  const source = row('legacy-mixcut', '产品混剪', quantity);
  const { state, runId } = ensureDailyTask(undefined, { row: source });
  // Recreate a confirmed pre-upgrade run through the unchanged ordinary-canvas path.
  const ordinary = state.nodes.map(node => ({ ...node, production: { ...node.production,
    dailyRowId: undefined, rows: [source] } }));
  const nodes = confirmProductionTasks(ordinary, runId, now).map(node => node.id === runId
    ? { ...node, production: { ...node.production, dailyRowId: source.id } } : node);
  return { source, runId, nodes };
}

test('daily mixcut keeps output quantity and creates one queued script per group for both names', () => {
  for (const contentType of ['产品混剪', '视频混剪']) {
    const source = row('groups-' + contentType, contentType, 3);
    const { state, runId } = ensureDailyTask(undefined, { row: source });
    assert.equal(state.nodes[0].production.rows[0].quantity, 3);
    const edited = updateDailyTaskBrief(state.nodes, runId, { quantity: 5, sellingPoints: '  新卖点  ' });
    const refreshed = ensureDailyTask({ ...state, nodes: edited }, { row: { ...source, quantity: 8 } });
    assert.equal(refreshed.state.nodes[0].production.rows[0].quantity, 5);
    assert.equal(refreshed.state.nodes[0].production.rows[0].sellingPoints, '新卖点');
    const generated = regenerateDailyTask(refreshed.state.nodes, runId, { quantity: 5, sellingPoints: '' }, now);
    const scripts = productionScriptsForSchedule(generated, runId);
    assert.equal(scripts.length, 5);
    assert.deepEqual(scripts.map(script => script.production.task.sequence), [1, 2, 3, 4, 5]);
    assert.ok(scripts.every(script => script.production.status === 'queued' && isCurrentDailyMixcutScript(generated, script)));
    assert.equal(source.quantity, 3);
  }
});

test('ordinary mixcut schedules keep their quantity while confirmed daily history changes only on regeneration', () => {
  const base = { nodes: [], nodeEdges: [], lastNodeNumbers: {} };
  const ordinary = appendProductionSchedule(base, { date, rows: [row('ordinary-mix', '产品混剪', 5)] });
  const ordinaryNodes = confirmProductionTasks(ordinary.nodes, ordinary.nodes[0].id, now);
  assert.equal(productionScriptsForSchedule(ordinaryNodes, ordinary.nodes[0].id).length, 5);
  assert.ok(ordinaryNodes.every(node => isCurrentDailyMixcutScript(ordinaryNodes, node)));

  const { source, runId, nodes } = legacyDailyMixcut();
  const saved = { version: 1, nodes, mixcut: { [runId]: { count: 7, scriptId: nodes.at(-1).id, planSignature: 'saved-signature' } } };
  assert.equal(ensureDailyTask(saved, { row: { ...source, quantity: 5 } }).state, saved);
  assert.equal(confirmProductionTasks(nodes, runId, now + 1), nodes);
  assert.equal(updateDailyTaskBrief(nodes, runId, { quantity: 1, sellingPoints: '' }), nodes);
  assert.equal(nodes[0].production.rows[0].quantity, 3);
  const regenerated = regenerateDailyTask(nodes, runId, { quantity: 5, sellingPoints: '新卖点' }, now + 1);
  assert.equal(productionScriptsForSchedule(regenerated, runId).length, 5);
  assert.equal(regenerated[0].production.rows[0].quantity, 5);
  assert.equal(nodes[0].production.rows[0].quantity, 3);
  assert.equal(saved.mixcut[runId].count, 7);
});

test('legacy mixcut resolves a saved later script without changing confirmed nodes or config signatures', () => {
  let { nodes, runId } = legacyDailyMixcut();
  const scripts = productionScriptsForSchedule(nodes, runId);
  nodes = approve(nodes, runId, scripts[2].id);
  const run = { scriptId: scripts[1].id, scriptRevision: scripts[1].production.revision,
    count: 7, configRevision: 4, plan: { ready: true, planToken: 'old-frozen-plan' }, planSignature: 'old-signature' };
  const before = JSON.stringify(nodes);
  const configBefore = JSON.stringify(mixcutConfig('project', runId, nodes, run));
  const preferred = dailyMixcutScript(nodes, runId, run.scriptId);
  assert.equal(preferred.id, scripts[1].id, 'the persisted selection wins even when empty and unapproved');
  assert.equal(preferred.production.task.sequence, 2);
  assert.equal(dailyMixcutScript(nodes, runId, 'missing').id, scripts[2].id, 'an approved script is the next fallback');
  assert.deepEqual(scripts.map(node => isCurrentDailyMixcutScript(nodes, node, { [runId]: run })), [true, true, true]);
  const stale = { ...scripts[1], id: 'stale-script', production: { ...scripts[1].production,
    task: { ...scripts[1].production.task, sellingPoints: 'outdated snapshot' } } };
  assert.equal(isCurrentDailyMixcutScript([...nodes, stale], stale, { [runId]: run }), false);
  assert.equal(JSON.stringify(nodes), before);
  assert.equal(JSON.stringify(mixcutConfig('project', runId, nodes, run)), configBefore);
});

test('mixcut resolver falls back to content and stable sequence order while excluding unrelated scripts', () => {
  const { nodes, runId } = legacyDailyMixcut();
  const scripts = productionScriptsForSchedule(nodes, runId);
  const withBody = nodes.map(node => node.id === scripts[1].id ? { ...node, content: '已填写的脚本' } : node);
  assert.equal(dailyMixcutScript(withBody, runId).id, scripts[1].id);
  assert.equal(dailyMixcutScript(nodes, runId).id, scripts[0].id);
  const duplicate = { ...scripts[0], id: 'a-stable-first', production: { ...scripts[0].production } };
  assert.equal(dailyMixcutScript([...nodes].reverse().concat(duplicate), runId).id, duplicate.id);
  assert.equal(dailyMixcutScript(nodes, 'unrelated-schedule'), undefined);
  const other = ensureDailyTask(undefined, { row: row('other-oral', '数字人口播', 3) });
  const oral = confirmProductionTasks(other.state.nodes, other.runId, now);
  assert.equal(productionScriptsForSchedule(oral, other.runId).length, 3);
  assert.ok(oral.every(node => isCurrentDailyMixcutScript(oral, node)));
});

test('session mixcut resolver pins an unpersisted choice across generation, explicit switches and regeneration', () => {
  let { nodes, runId } = legacyDailyMixcut();
  const scripts = productionScriptsForSchedule(nodes, runId);
  nodes = approve(nodes, runId, scripts[1].id);
  nodes = approve(nodes, runId, scripts[2].id);
  const resolve = createDailyMixcutResolver();
  const run = { count: 7, configRevision: 4 };
  const before = JSON.stringify(nodes);
  const configBefore = JSON.stringify(mixcutConfig('project', runId, nodes, run));
  assert.equal(resolve(nodes, runId).id, scripts[1].id);
  assert.equal(JSON.stringify(nodes), before);
  assert.equal(JSON.stringify(mixcutConfig('project', runId, nodes, run)), configBefore);

  const revision = nodes.find(node => node.id === scripts[1].id).production.revision;
  nodes = markScriptRunning(nodes, scripts[1].id, 'pinned-generation');
  assert.equal(dailyMixcutScript(nodes, runId).id, scripts[2].id, 'the stateless fallback changes after approval is revoked');
  assert.equal(resolve(nodes, runId).id, scripts[1].id, 'the current session keeps the in-flight script');
  nodes = applyScriptGeneration(nodes, scripts[1].id, { attemptId: 'pinned-generation', inputRevision: revision, body: '重新生成的当前脚本' });
  nodes = applyScriptCheck(nodes, scripts[1].id, { attemptId: 'pinned-generation', inputRevision: revision + 1,
    result: { passed: true, issues: [] } });
  assert.equal(isScriptApproved(nodes.find(node => node.id === scripts[1].id)), false);
  assert.equal(resolve(nodes, runId).id, scripts[1].id);

  assert.equal(resolve(nodes, runId, scripts[2].id).id, scripts[2].id, 'an explicit valid selection replaces the pin');
  assert.equal(resolve(nodes, runId, 'missing-id').id, scripts[2].id, 'an invalid preference keeps the valid cached choice');
  assert.equal(createDailyMixcutResolver()(nodes, runId).id, scripts[2].id, 'separate sessions have separate selections');
  const regenerated = regenerateDailyTask(nodes, runId, { quantity: 5, sellingPoints: '' }, now + 1);
  const current = productionScriptsForSchedule(regenerated, runId)[0];
  assert.notEqual(current.id, scripts[2].id);
  assert.equal(resolve(regenerated, runId, scripts[2].id).id, current.id, 'a removed generation cannot remain pinned');
  assert.equal(resolve(regenerated, 'missing-schedule'), undefined);
});

test('legacy confirmed canvas mixcut migration retains later script candidates and approval', () => {
  const base = { nodes: [], nodeEdges: [], lastNodeNumbers: {} };
  const source = row('legacy-canvas-mix', '产品混剪', 3);
  const ordinary = appendProductionSchedule(base, { date, rows: [source] });
  const scheduleId = ordinary.nodes[0].id;
  let nodes = confirmProductionTasks(ordinary.nodes, scheduleId, now);
  const selected = productionScriptsForSchedule(nodes, scheduleId)[1];
  nodes = approve(nodes, scheduleId, selected.id);
  const migrated = migrateDailyCreation({ nodes });
  const control = findDailyTask(migrated.dailyCreation.nodes, date, source.id);
  assert.equal(control.production.rows[0].quantity, 3);
  assert.equal(productionScriptsForSchedule(migrated.dailyCreation.nodes, control.id).length, 3);
  const current = dailyMixcutScript(migrated.dailyCreation.nodes, control.id, selected.id);
  assert.equal(current.id, selected.id);
  assert.equal(current.production.task.sequence, 2);
  assert.equal(isScriptApproved(current), true);
});

test('one daily source row opens without running and expands only its own quantity', () => {
  let first = ensureDailyTask(undefined, { row: row('talk', '数字人口播', 2) });
  assert.equal(first.state.version, 1);
  assert.equal(first.state.nodes.length, 1);
  assert.equal(first.state.nodes[0].production.tasksConfirmedAt, undefined);
  assert.equal(first.runId, dailyTaskId(date, 'talk'));
  assert.equal(findDailyTask(first.state.nodes, date, 'talk'), first.state.nodes[0]);
  let next = ensureDailyTask(first.state, { row: row('graphic', '图文讲解') });
  assert.equal(next.state.nodes.length, 2);
  const nodes = confirmProductionTasks(next.state.nodes, first.runId, now);
  assert.equal(productionScriptsForSchedule(nodes, first.runId).length, 2);
  assert.equal(productionSummary(nodes, next.runId).total, 0);
  assert.equal(nodes.find(node => node.id === next.runId).production.tasksConfirmedAt, undefined);
  assert.deepEqual(nodes.filter(node => node.production.role === 'script').map(node => node.production.task.sourceRowId), ['talk', 'talk']);
});

test('daily identity separates dates, source rows, and different marketing calendars', () => {
  const id = dailyTaskId(date, 'row-a');
  assert.notEqual(id, dailyTaskId(date, 'row-b'));
  assert.notEqual(id, dailyTaskId('2026-12-11', 'row-a'));
  assert.notEqual(id, dailyTaskId(date, 'row-a', SCHEDULE_SOURCE + '&source=second'));
  assert.equal(id, dailyTaskId(date, 'row-a', SCHEDULE_SOURCE));
});

test('opening and refreshing are idempotent while an unstarted row can update its snapshot', () => {
  const first = ensureDailyTask(undefined, { row: row('talk') });
  const repeated = ensureDailyTask(first.state, { row: row('talk') });
  assert.equal(repeated.state, first.state);
  const fresh = ensureDailyTask(first.state, { row: { ...row('talk'), theme: '新主题', quantity: 3 } });
  assert.equal(fresh.state.nodes.length, 1);
  assert.equal(fresh.state.nodes[0].production.rows[0].theme, '新主题');
  assert.equal(fresh.state.nodes[0].production.rows[0].quantity, 3);
  assert.equal(first.state.nodes[0].production.rows[0].theme, 'talk主题');
  assert.equal(fresh.state.nodes[0].production.tasksConfirmedAt, undefined);
});

test('started tasks retain their confirmed snapshot and work is isolated between rows', () => {
  let { state, runId } = ensureDailyTask(undefined, { row: row('talk') });
  const other = ensureDailyTask(state, { row: row('graphic', '图文讲解') });
  state = { ...other.state, nodes: confirmProductionTasks(other.state.nodes, runId, now) };
  state = { ...state, nodes: approve(state.nodes, runId, productionScriptsForSchedule(state.nodes, runId)[0].id) };
  const refreshed = ensureDailyTask(state, { row: { ...row('talk'), theme: '已更新的日历主题', quantity: 7 } });
  assert.equal(refreshed.state, state);
  assert.equal(refreshed.state.nodes.find(node => node.id === runId).production.rows[0].theme, 'talk主题');
  assert.equal(collectApprovedScripts(refreshed.state.nodes).length, 1);
  assert.equal(productionSummary(refreshed.state.nodes, other.runId).total, 0);
  const before = refreshed.state.nodes;
  const scriptId = productionScriptsForSchedule(before, runId)[0].id;
  const edited = normalizeProductionEdits(before, before.map(node => node.id === scriptId ? { ...node, content: '工作台修改' } : node));
  assert.equal(collectApprovedScripts(edited).length, 0);
  assert.equal(edited.find(node => node.id === scriptId).production.status, 'needs-check');
});

test('invalid daily rows cannot create partial tasks', () => {
  assert.throws(() => ensureDailyTask(undefined, { row: { ...row('bad'), quantity: 0 } }), /正整数/);
  assert.throws(() => ensureDailyTask(undefined, { row: { ...row('bad'), date: '2026-02-31' } }), /日期/);
  assert.throws(() => ensureDailyTask(undefined, { row: { ...row('bad'), theme: '' } }), /主题/);
});

test('daily brief edits set the script count and allow empty optional selling points', () => {
  const { state, runId } = ensureDailyTask(undefined, { row: row('talk') });
  const edited = updateDailyTaskBrief(state.nodes, runId, { quantity: 5, sellingPoints: '  ' });
  const control = edited.find(node => node.id === runId);
  assert.equal(control.production.taskBriefEdited, true);
  assert.equal(control.production.rows[0].quantity, 5);
  assert.equal(control.production.rows[0].sellingPoints, '');
  assert.equal(state.nodes[0].production.rows[0].quantity, 1);
  assert.equal(updateDailyTaskBrief(edited, runId, { quantity: 5, sellingPoints: '' }), edited);
  const confirmed = confirmProductionTasks(edited, runId, now);
  const scripts = productionScriptsForSchedule(confirmed, runId);
  assert.equal(scripts.length, 5);
  assert.ok(scripts.every(script => script.production.task.sellingPoints === ''));
  assert.equal(updateDailyTaskBrief(confirmed, runId, { quantity: 2, sellingPoints: '改动' }), confirmed);
});

test('refreshing a daily source preserves edited brief fields while adopting source metadata', () => {
  const source = row('talk');
  const { state, runId } = ensureDailyTask(undefined, { row: source });
  const edited = updateDailyTaskBrief(state.nodes, runId, { quantity: 5, sellingPoints: '' });
  const saved = { ...state, nodes: edited };
  const unchanged = ensureDailyTask(saved, { row: source });
  assert.equal(unchanged.state, saved);
  const refreshed = ensureDailyTask(saved, { row: { ...source, theme: '日历更新主题', projectName: '新项目', quantity: 3, sellingPoints: '日历卖点' } });
  const snapshot = refreshed.state.nodes.find(node => node.id === runId).production.rows[0];
  assert.equal(snapshot.theme, '日历更新主题');
  assert.equal(snapshot.projectName, '新项目');
  assert.equal(snapshot.quantity, 5);
  assert.equal(snapshot.sellingPoints, '');
  assert.equal(refreshed.state.nodes[0].production.taskBriefEdited, true);
  assert.equal(ensureDailyTask(refreshed.state, { row: { ...source, theme: '日历更新主题', projectName: '新项目' } }).state, refreshed.state);
});

test('daily brief edits reject invalid counts, locked tasks and ordinary schedules', () => {
  const { state, runId } = ensureDailyTask(undefined, { row: row('talk') });
  for (const quantity of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '', '3']) {
    assert.equal(updateDailyTaskBrief(state.nodes, runId, { quantity, sellingPoints: '' }), state.nodes);
  }
  assert.equal(updateDailyTaskBrief(state.nodes, runId, { quantity: 3 }), state.nodes);
  assert.equal(updateDailyTaskBrief(state.nodes, 'missing', { quantity: 3, sellingPoints: '' }), state.nodes);
  const locked = state.nodes.map(node => ({ ...node, locked: true }));
  assert.equal(updateDailyTaskBrief(locked, runId, { quantity: 3, sellingPoints: '' }), locked);
  const base = { nodes: [], nodeEdges: [], lastNodeNumbers: {} };
  const ordinary = appendProductionSchedule(base, { date, rows: [row('ordinary')] }).nodes;
  assert.equal(updateDailyTaskBrief(ordinary, ordinary[0].id, { quantity: 3, sellingPoints: '' }), ordinary);
});

test('legacy canvas tasks migrate into row workbenches without losing cards, content, or approval', () => {
  const { doc, oldRunId, oldScript, ordinary } = oldDocument();
  const migrated = migrateDailyCreation(doc);
  assert.equal(migrated.changed, true);
  assert.equal(migrated.nodes.length, doc.nodes.length);
  assert.equal(migrated.nodes[0], ordinary);
  assert.deepEqual(migrated.nodes.map(node => node.id), doc.nodes.map(node => node.id));
  assert.ok(migrated.nodes.every(node => !node.production));
  const snapshot = migrated.nodes.find(node => node.id === oldScript.id);
  assert.equal(snapshot.content, oldScript.content);
  assert.equal(snapshot.x, oldScript.x);
  assert.equal(snapshot.y, oldScript.y);
  assert.match(snapshot.title, /历史快照/);
  assert.deepEqual(snapshot.legacyProduction, oldScript.production);
  assert.deepEqual(snapshot.dailyCreationLegacy.runIds, [dailyTaskId(date, 'talk'), dailyTaskId(date, 'graphic')]);
  assert.ok(migrated.dailyCreation.legacyMigrations.includes(oldRunId));
  const control = findDailyTask(migrated.dailyCreation.nodes, date, 'talk');
  assert.equal(control.production.rows.length, 1);
  assert.equal(control.production.tasksConfirmedAt, new Date(now).toISOString());
  assert.equal(productionScriptsForSchedule(migrated.dailyCreation.nodes, control.id).length, 2);
  const script = migrated.dailyCreation.nodes.find(node => node.id === oldScript.id);
  assert.equal(isScriptApproved(script), true);
  assert.equal(script.content, oldScript.content);
  assert.equal(script.production.revision, oldScript.production.revision);
  assert.equal(script.production.skillKey, oldScript.production.skillKey);
  assert.deepEqual(script.production.check, oldScript.production.check);
  assert.equal(script.production.approvedAt, oldScript.production.approvedAt);
  assert.equal(script.production.scheduleId, control.id);
  assert.equal(collectApprovedScripts(migrated.dailyCreation.nodes).length, 1);
  assert.equal(doc.nodes.find(node => node.id === oldScript.id).production, oldScript.production);
});

test('migration is idempotent and current workbench records take precedence over old cards', () => {
  const { doc, oldScript } = oldDocument();
  const first = migrateDailyCreation(doc);
  const nextDoc = { ...doc, nodes: first.nodes, dailyCreation: first.dailyCreation };
  const second = migrateDailyCreation(nextDoc);
  assert.equal(second.changed, false);
  assert.equal(second.dailyCreation, first.dailyCreation);
  assert.deepEqual(second.nodes, first.nodes);
  const newRun = ensureDailyTask(undefined, { row: { ...row('talk', '数字人口播', 2), theme: '工作台新主题' } });
  const preferred = migrateDailyCreation({ ...doc, dailyCreation: newRun.state });
  const control = findDailyTask(preferred.dailyCreation.nodes, date, 'talk');
  assert.equal(control.production.rows[0].theme, '工作台新主题');
  assert.equal(control.production.tasksConfirmedAt, undefined);
  assert.equal(preferred.dailyCreation.nodes.some(node => node.id === oldScript.id), false);
  assert.equal(preferred.nodes.find(node => node.id === oldScript.id).legacyProduction.approvedRevision, oldScript.production.approvedRevision);
});

test('migration interrupts unfinished work, preserves orphan records as snapshots, and leaves ordinary docs intact', () => {
  const { doc } = oldDocument();
  const orphan = { id: 'orphan-script', kind: '文本', title: '孤立脚本', content: '不可丢失的正文', x: 1, y: 2,
    production: { role: 'script', scheduleId: 'removed-control', revision: 2, status: 'generating', attemptId: 'old', task: { id: 'orphan' } } };
  const migrated = migrateDailyCreation({ ...doc, nodes: [...doc.nodes, orphan] });
  assert.equal(migrated.nodes.at(-1).content, orphan.content);
  assert.deepEqual(migrated.nodes.at(-1).legacyProduction, orphan.production);
  assert.equal(migrated.dailyCreation.nodes.some(node => node.id === orphan.id), false);
  assert.equal(migrated.dailyCreation.nodes.filter(node => node.production.status === 'interrupted').length, 2);
  const simple = { id: 'ordinary', kind: '文本', content: '普通节点' };
  const clean = migrateDailyCreation({ nodes: [simple], dailyCreation: { version: 1, nodes: [] } });
  assert.equal(clean.changed, false);
  assert.equal(clean.nodes[0], simple);
  assert.deepEqual(clean.dailyCreation, { version: 1, nodes: [] });
});

test('workbench routes restore the selected date and row with Unicode and reserved characters', () => {
  const entry = { date, rowId: '主题 / 一 & 二? # 中文' };
  const fragment = dailyCreationHash(entry);
  assert.match(fragment, /^#daily-creation\?date=2026-12-10&row=/);
  assert.deepEqual(parseDailyCreationEntry(fragment), entry);
  assert.deepEqual(parseDailyCreationEntry('#daily-creation', date), { date });
  assert.deepEqual(parseDailyCreationEntry('#daily-creation?date=2026-12-11&row=', date), { date: '2026-12-11' });
  assert.deepEqual(parseDailyCreationEntry(dailyCreationHash({ date })), { date });
});

test('invalid or unrelated hashes never enter a workbench', () => {
  assert.equal(parseDailyCreationEntry('#night-batch', date), null);
  assert.equal(parseDailyCreationEntry('#daily-creation-other', date), null);
  assert.equal(parseDailyCreationEntry('#daily-creation?date=2026-02-31', date), null);
  assert.equal(parseDailyCreationEntry('#daily-creation?date=', date), null);
  assert.equal(parseDailyCreationEntry('#daily-creation?date=2026-12-10&date=2026-12-11', date), null);
  assert.equal(parseDailyCreationEntry('#daily-creation?date=2026-12-10&row=a&row=b', date), null);
  assert.throws(() => dailyCreationHash({ date: '2026-02-31' }), /日期/);
});

 test('daily tasks and existing historical snapshots stay off canvas without losing records', () => {
  const { doc, ordinary } = oldDocument();
  for (const input of [doc, { ...doc, ...migrateDailyCreation(doc) }]) {
    const result = restoreDailyCreationCanvas(input);
    assert.deepEqual(result.nodes, [ordinary]);
    assert.deepEqual(result.edges, []);
    assert.equal(result.dailyCreation.legacyCanvasNodes.length, doc.nodes.length - 1);
    assert.deepEqual(result.dailyCreation.legacyCanvasEdges, doc.edges);
    assert.ok(result.dailyCreation.nodes.length > 0);
    const reloaded = restoreDailyCreationCanvas(result);
    assert.deepEqual(reloaded.nodes, result.nodes);
    assert.deepEqual(reloaded.dailyCreation, result.dailyCreation);
  }
});
