import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUSINESS_TIME_ZONE, SCHEDULE_SOURCE, CONTENT_TYPES, businessDate, normalizeScheduleRows,
  productionScheduleId, appendProductionSchedule, confirmProductionTasks, setProductionSelection,
  productionEdges, markScriptRunning, applyScriptGeneration, markScriptChecking, applyScriptCheck,
  failProductionScript, approveProductionScripts, normalizeProductionEdits, recoverProductionNodes,
  canApproveScript, isScriptApproved, productionSummary, collectApprovedScripts,
  detachProductionCopy, recoverOrphanProductionNodes,
  productionScriptsForSchedule,
} from './im-canvas-production-workflow.js';

const date = '2026-12-10';
const now = Date.parse('2026-12-10T12:00:00Z');
const row = (id, contentType = '数字人口播', quantity = 1) => ({ id, date, contentType, quantity, theme: '冬季家庭出行', sellingPoints: '宽敞座舱、静谧舒适' });
function setup(rows = [row('talk', '数字人口播', 2), row('image', '图文讲解'), row('mix', '产品混剪')]) {
  const state = { nodes: [], nodeEdges: [], lastNodeNumbers: {}, groupNames: { byId: {}, nextNumber: 1, nextManualNumber: 1 } };
  Object.assign(state, appendProductionSchedule(state, { rows, date }));
  const scheduleId = state.nodes[0].id;
  state.nodes = confirmProductionTasks(state.nodes, scheduleId, now);
  return { ...state, scheduleId, scriptId: state.nodes[1]?.id };
}
function completed(nodes, id, attemptId = 'attempt-1') {
  const revision = nodes.find(node => node.id === id).production.revision;
  nodes = markScriptRunning(nodes, id, attemptId);
  nodes = applyScriptGeneration(nodes, id, { attemptId, inputRevision: revision, body: '冬季家庭出行，宽敞座舱、静谧舒适。', skillKey: 'mock-digital-human' });
  return applyScriptCheck(nodes, id, { attemptId, inputRevision: revision + 1,
    result: { passed: true, status: 'passed', provider: 'mock', label: 'mock/规则自检', issues: [] } });
}

test('business dates use Beijing across UTC and client date boundaries', () => {
  assert.equal(BUSINESS_TIME_ZONE, 'Asia/Shanghai');
  assert.equal(businessDate('2026-12-10T15:59:59Z'), '2026-12-10');
  assert.equal(businessDate('2026-12-10T16:00:00Z'), '2026-12-11');
  assert.equal(businessDate('2026-12-31T16:00:00Z'), '2027-01-01');
});

test('schedule normalization filters other days and reports invalid rows without creating work', () => {
  const normalized = normalizeScheduleRows([
    { id: 'cn', 日期: date, 内容类型: '图文讲解', 数量: '2', 主题: '主题', 卖点: ['卖点一', '卖点二'] },
    { ...row('yesterday'), date: '2026-12-09' },
    { ...row('tomorrow'), date: '2026-12-11' },
    row('negative', '产品混剪', -1), row('fraction', '产品混剪', 1.2),
    { ...row('no-theme'), theme: ' ' }, row('unknown', '直播'),
    { ...row('bad-date'), date: '2026-02-31' },
    row('cn'),
  ], date);
  assert.equal(normalized.rows.length, 1);
  assert.deepEqual(normalized.rows[0], { id: 'cn', date, contentType: '图文讲解', quantity: 2, theme: '主题', sellingPoints: '卖点一、卖点二' });
  assert.equal(normalized.issues.length, 6);
  assert.throws(() => normalizeScheduleRows(null, date), /格式/);
  assert.throws(() => normalizeScheduleRows([], '2026-02-31'), /日期/);
});

test('schedule normalization accepts omitted selling points while preserving required task fields', () => {
  const { sellingPoints, ...withoutPoints } = row('optional');
  const normalized = normalizeScheduleRows([withoutPoints, { ...row('empty-points'), sellingPoints: '  ' }], date);
  assert.equal(normalized.issues.length, 0);
  assert.equal(normalized.rows.length, 2);
  assert.ok(normalized.rows.every(item => item.sellingPoints === ''));
});

test('schedule expansion respects quantities, snapshots tasks, and creates unique links', () => {
  const state = setup();
  const scripts = state.nodes.filter(node => node.production.role === 'script');
  assert.equal(scripts.length, 4);
  assert.deepEqual(scripts.map(node => node.production.task.contentType), ['数字人口播', '数字人口播', '图文讲解', '产品混剪']);
  assert.equal(new Set(scripts.map(node => node.id)).size, 4);
  assert.deepEqual(scripts.slice(0, 2).map(node => node.production.task.sequence), [1, 2]);
  assert.equal(scripts[0].production.task.sourceRowId, 'talk');
  assert.equal(scripts[0].production.status, 'queued');
  assert.equal(state.nodes[0].production.tasksConfirmedAt, new Date(now).toISOString());
  const links = productionEdges(state.nodes, []);
  assert.equal(links.length, 4);
  assert.deepEqual(productionEdges(state.nodes, links), links);
  assert.equal(confirmProductionTasks(state.nodes, state.scheduleId), state.nodes);
});

test('selection can exclude a row before confirmation and is locked afterward', () => {
  const base = { nodes: [], nodeEdges: [], lastNodeNumbers: {} };
  const rows = [row('a', '数字人口播', 2), row('b', '图文讲解')];
  const appended = appendProductionSchedule(base, { rows, date });
  const id = appended.nodes[0].id;
  let nodes = setProductionSelection(appended.nodes, id, 'a', false);
  nodes = confirmProductionTasks(nodes, id, now);
  assert.equal(nodes.filter(node => node.production.role === 'script').length, 1);
  assert.equal(nodes[1].production.task.contentType, '图文讲解');
  assert.deepEqual(setProductionSelection(nodes, id, 'a', true), nodes);
  let empty = setProductionSelection(appended.nodes, id, 'a', false);
  empty = setProductionSelection(empty, id, 'b', false);
  assert.equal(confirmProductionTasks(empty, id, now), empty);
});

test('repeat entry or refresh never duplicates or replaces confirmed tasks', () => {
  const state = setup();
  assert.equal(productionScheduleId(date), state.scheduleId);
  assert.equal(productionScheduleId(date, SCHEDULE_SOURCE), state.scheduleId);
  assert.deepEqual(appendProductionSchedule(state, { rows: [row('changed')], date }), {});
  const dayTwo = appendProductionSchedule(state, { rows: [], date: '2026-12-11' });
  assert.equal(dayTwo.nodes.length, state.nodes.length + 1);
  assert.notEqual(dayTwo.nodes.at(-1).id, state.scheduleId);
});

test('unconfirmed refresh keeps explicit exclusions and selects newly discovered rows', () => {
  let state = { nodes: [], nodeEdges: [], lastNodeNumbers: {} };
  state = { ...state, ...appendProductionSchedule(state, { rows: [row('a'), row('b')], date }) };
  const id = state.nodes[0].id;
  state.nodes = setProductionSelection(state.nodes, id, 'a', false);
  const next = appendProductionSchedule(state, { rows: [row('a'), row('c')], date });
  assert.equal(next.nodes.length, 1);
  assert.deepEqual(next.nodes[0].production.selectedRowIds, ['c']);
});

test('approval only exports current checked and human-approved revisions', () => {
  let { nodes, scheduleId, scriptId } = setup();
  assert.deepEqual(collectApprovedScripts(nodes), []);
  nodes = completed(nodes, scriptId);
  assert.equal(canApproveScript(nodes[1]), true);
  assert.equal(isScriptApproved(nodes[1]), false);
  nodes = approveProductionScripts(nodes, scheduleId, [scriptId], now);
  assert.equal(isScriptApproved(nodes[1]), true);
  const approved = collectApprovedScripts(nodes);
  assert.equal(approved.length, 1);
  assert.equal(approved[0].script.body, nodes[1].content);
  assert.equal(approved[0].script.approvedRevision, approved[0].script.revision);
  assert.equal(approved[0].task.contentType, '数字人口播');
  assert.equal(approved[0].sourceUrl, SCHEDULE_SOURCE);
  assert.deepEqual(collectApprovedScripts(nodes.filter(node => node.id !== scheduleId)), []);
});

test('manual text or task changes invalidate review; layout and labels preserve it', () => {
  let { nodes, scheduleId, scriptId } = setup();
  nodes = approveProductionScripts(completed(nodes, scriptId), scheduleId, [scriptId], now);
  const changed = normalizeProductionEdits(nodes, nodes.map(node => node.id === scriptId ? { ...node, content: '改写后的脚本' } : node));
  assert.equal(changed[1].production.revision, nodes[1].production.revision + 1);
  assert.equal(changed[1].production.status, 'needs-check');
  assert.equal(changed[1].production.check, undefined);
  assert.deepEqual(collectApprovedScripts(changed), []);
  const taskChanged = normalizeProductionEdits(nodes, nodes.map(node => node.id === scriptId ? {
    ...node, production: { ...node.production, task: { ...node.production.task, sellingPoints: '新卖点' } },
  } : node));
  assert.equal(taskChanged[1].production.approvedRevision, undefined);
  const moved = normalizeProductionEdits(nodes, nodes.map(node => node.id === scriptId ? { ...node, x: 300, labelColor: 'purple', title: '新名称' } : node));
  assert.equal(isScriptApproved(moved[1]), true);
});

test('export rejects stale body content even if an editor write missed normalization', () => {
  let { nodes, scheduleId, scriptId } = setup();
  nodes = approveProductionScripts(completed(nodes, scriptId), scheduleId, [scriptId], now);
  nodes = nodes.map(node => node.id === scriptId ? { ...node, content: '尚未自检的新内容' } : node);
  assert.equal(canApproveScript(nodes[1]), false);
  assert.deepEqual(collectApprovedScripts(nodes), []);
});

test('valid generation results are not mistaken for user edits by normalization', () => {
  let { nodes, scriptId } = setup();
  nodes = markScriptRunning(nodes, scriptId, 'a');
  const result = applyScriptGeneration(nodes, scriptId, { attemptId: 'a', inputRevision: 1, body: '生成正文', skillKey: 'mock' });
  const settled = normalizeProductionEdits(nodes, result);
  assert.equal(settled[1].production.revision, 2);
  assert.equal(settled[1].production.status, 'checking');
  assert.equal(settled[1].production.attemptId, 'a');
});

test('old generations, old checks, and deleted-node responses are discarded', () => {
  let { nodes, scriptId } = setup();
  nodes = markScriptRunning(nodes, scriptId, 'old');
  nodes = markScriptRunning(nodes, scriptId, 'new');
  const stale = applyScriptGeneration(nodes, scriptId, { attemptId: 'old', inputRevision: 1, body: '旧结果' });
  assert.equal(stale[1], nodes[1]);
  nodes = applyScriptGeneration(nodes, scriptId, { attemptId: 'new', inputRevision: 1, body: '新结果' });
  const edited = normalizeProductionEdits(nodes, nodes.map(node => node.id === scriptId ? { ...node, content: '用户编辑' } : node));
  const oldCheck = applyScriptCheck(edited, scriptId, { attemptId: 'new', inputRevision: 2, result: { passed: true } });
  assert.equal(oldCheck[1], edited[1]);
  const deleted = nodes.filter(node => node.id !== scriptId);
  assert.deepEqual(applyScriptGeneration(deleted, scriptId, { attemptId: 'new', inputRevision: 1, body: '结果' }), deleted);
});

test('partial failures do not prevent approval of other scripts; retry reuses node', () => {
  let { nodes, scriptId, scheduleId } = setup();
  nodes = completed(nodes, scriptId);
  const second = nodes[2].id;
  nodes = markScriptRunning(nodes, second, 'bad');
  nodes = failProductionScript(nodes, second, { attemptId: 'bad', inputRevision: 1, error: Error('临时失败') });
  nodes = approveProductionScripts(nodes, scheduleId, undefined, now);
  assert.equal(collectApprovedScripts(nodes).length, 1);
  assert.equal(nodes[2].production.error, '临时失败');
  const count = nodes.length;
  nodes = completed(nodes, second, 'retry');
  assert.equal(nodes.length, count);
  nodes = approveProductionScripts(nodes, scheduleId, undefined, now);
  assert.equal(collectApprovedScripts(nodes).length, 2);
});

test('blocking check failures cannot be approved, while a later successful check can', () => {
  let { nodes, scriptId, scheduleId } = setup();
  nodes = markScriptRunning(nodes, scriptId, 'a');
  nodes = applyScriptGeneration(nodes, scriptId, { attemptId: 'a', inputRevision: 1, body: '正文' });
  nodes = applyScriptCheck(nodes, scriptId, { attemptId: 'a', inputRevision: 2,
    result: { passed: true, issues: [{ message: '缺少卖点', severity: 'blocking' }] } });
  assert.equal(nodes[1].production.check.passed, false);
  assert.equal(canApproveScript(nodes[1]), false);
  assert.equal(collectApprovedScripts(approveProductionScripts(nodes, scheduleId)).length, 0);
  nodes = markScriptChecking(nodes, scriptId, 'check-2');
  nodes = applyScriptCheck(nodes, scriptId, { attemptId: 'check-2', inputRevision: 2,
    result: { status: 'passed', issues: [{ message: '可优化', severity: 'warning' }] } });
  assert.equal(canApproveScript(nodes[1]), true);
});

test('reload interrupts only unfinished requests and preserves completed work and old nodes', () => {
  let { nodes, scriptId, scheduleId } = setup();
  nodes = approveProductionScripts(completed(nodes, scriptId), scheduleId, [scriptId], now);
  nodes = markScriptRunning(nodes, nodes[2].id, 'unfinished');
  const legacy = { id: 'old', kind: '文本', content: '原有节点', x: 0, y: 0 };
  nodes.push(legacy);
  const recovered = recoverProductionNodes(JSON.parse(JSON.stringify(nodes)));
  assert.equal(isScriptApproved(recovered[1]), true);
  assert.equal(recovered[2].production.status, 'interrupted');
  assert.equal(recovered[3].production.status, 'interrupted');
  assert.equal(recovered[2].production.attemptId, undefined);
  assert.deepEqual(recovered.at(-1), legacy);
});

test('summary groups approvals and failures by content type', () => {
  let { nodes, scriptId, scheduleId } = setup();
  nodes = approveProductionScripts(completed(nodes, scriptId), scheduleId, [scriptId], now);
  const summary = productionSummary(nodes, scheduleId);
  assert.deepEqual(Object.keys(summary.byType), CONTENT_TYPES);
  assert.equal(summary.total, 4);
  assert.equal(summary.approved, 1);
  assert.equal(summary.active, 3);
  assert.deepEqual(summary.byType['数字人口播'], { total: 2, approved: 1 });
});

test('copied scripts become ordinary text and schedule copies contain a readable snapshot', () => {
  let { nodes, scriptId, scheduleId } = setup();
  nodes = approveProductionScripts(completed(nodes, scriptId), scheduleId, [scriptId], now);
  const scriptCopy = detachProductionCopy(nodes[1]);
  assert.equal(scriptCopy.production, undefined);
  assert.equal(scriptCopy.content, nodes[1].content);
  assert.equal(scriptCopy.kind, '文本');
  assert.equal(isScriptApproved(scriptCopy), false);
  const scheduleCopy = detachProductionCopy(nodes[0]);
  assert.equal(scheduleCopy.production, undefined);
  assert.match(scheduleCopy.content, /排期快照：2026-12-10/);
  assert.match(scheduleCopy.content, /已选择 4 条/);
  assert.match(scheduleCopy.content, /数字人口播 × 2/);
  assert.match(scheduleCopy.content, /宽敞座舱、静谧舒适/);
  assert.match(scheduleCopy.content, /此副本为普通文本/);
  assert.equal(nodes[1].production.status, 'approved');
  const plain = { id: 'plain', kind: '文本', content: '原有文本' };
  assert.equal(detachProductionCopy(plain), plain);
});

test('history recovery interrupts only orphan active requests and preserves live work and queued tasks', () => {
  let { nodes, scriptId } = setup();
  const second = nodes[2].id;
  nodes = markScriptRunning(nodes, scriptId, 'live');
  nodes = markScriptRunning(nodes, second, 'finished-before-undo');
  nodes = applyScriptGeneration(nodes, second, { attemptId: 'finished-before-undo', inputRevision: 1, body: '旧自检中的正文' });
  const liveAttempts = new Map([[scriptId, 'live']]);
  const next = recoverOrphanProductionNodes(nodes, liveAttempts);
  assert.equal(next[1], nodes[1]);
  assert.equal(next[1].production.status, 'generating');
  assert.equal(next[2].production.status, 'interrupted');
  assert.equal(next[2].production.attemptId, undefined);
  assert.equal(next[3], nodes[3]);
  assert.equal(next[3].production.status, 'queued');
  assert.equal(recoverOrphanProductionNodes(next, liveAttempts), next);
  const wrongAttempt = recoverOrphanProductionNodes(nodes, new Map([[scriptId, 'another-request']]));
  assert.equal(wrongAttempt[1].production.status, 'interrupted');
});

test('rebuilding a removed task card updates changed task snapshots and invalidates old approvals', () => {
  let state = setup();
  state.nodes = approveProductionScripts(completed(state.nodes, state.scriptId), state.scheduleId, [state.scriptId], now);
  const originalScript = state.nodes[1];
  state.nodes = state.nodes.filter(node => node.id !== state.scheduleId);
  const replacement = { ...row('talk', '数字人口播', 2), theme: '更新后的主题', sellingPoints: '新的已核实卖点' };
  state = { ...state, ...appendProductionSchedule(state, { rows: [replacement, row('image', '图文讲解')], date }) };
  const unchanged = state.nodes.find(node => node.production?.task?.sourceRowId === 'image');
  const next = confirmProductionTasks(state.nodes, state.scheduleId, now + 1);
  const updated = next.find(node => node.id === state.scriptId);
  assert.equal(updated.production.task.theme, '更新后的主题');
  assert.equal(updated.production.task.sellingPoints, '新的已核实卖点');
  assert.equal(updated.production.revision, originalScript.production.revision + 1);
  assert.equal(updated.production.approvedRevision, undefined);
  assert.equal(updated.production.check, undefined);
  assert.equal(updated.production.status, 'needs-check');
  assert.equal(updated.content, originalScript.content);
  assert.equal(next.find(node => node.id === unchanged.id), unchanged);
  assert.deepEqual(collectApprovedScripts(next), []);
});

test('handoff deduplicates an approved task even if a legacy copy retained its business fields', () => {
  let { nodes, scriptId, scheduleId } = setup();
  nodes = approveProductionScripts(completed(nodes, scriptId), scheduleId, [scriptId], now);
  const legacyCopy = { ...nodes[1], id: 'old-business-copy' };
  const output = collectApprovedScripts([...nodes, legacyCopy]);
  assert.equal(output.length, 1);
  assert.equal(output[0].task.id, nodes[1].production.task.id);
});

test('a rebuilt schedule only summarizes and hands off currently selected tasks', () => {
  let state = setup();
  for (const script of state.nodes.filter(node => node.production.role === 'script')) {
    state.nodes = completed(state.nodes, script.id, 'complete-' + script.id);
  }
  state.nodes = approveProductionScripts(state.nodes, state.scheduleId, undefined, now);
  assert.equal(collectApprovedScripts(state.nodes).length, 4);
  state.nodes = state.nodes.filter(node => node.id !== state.scheduleId);
  state = { ...state, ...appendProductionSchedule(state, { rows: [row('talk', '数字人口播', 2), row('image', '图文讲解'), row('mix', '产品混剪')], date }) };
  assert.deepEqual(productionScriptsForSchedule(state.nodes, state.scheduleId), []);
  assert.deepEqual(collectApprovedScripts(state.nodes), []);
  state.nodes = setProductionSelection(state.nodes, state.scheduleId, 'image', false);
  state.nodes = setProductionSelection(state.nodes, state.scheduleId, 'mix', false);
  state.nodes = confirmProductionTasks(state.nodes, state.scheduleId, now + 1);
  assert.equal(productionScriptsForSchedule(state.nodes, state.scheduleId).length, 2);
  assert.equal(productionSummary(state.nodes, state.scheduleId).total, 2);
  assert.equal(productionSummary(state.nodes, state.scheduleId).approved, 2);
  assert.equal(collectApprovedScripts(state.nodes).length, 2);
  assert(collectApprovedScripts(state.nodes).every(item => item.task.contentType === '数字人口播'));
});

test('schedule membership excludes out-of-quantity sequences and mismatched task snapshots', () => {
  let state = setup([row('talk', '数字人口播', 2)]);
  state.nodes = state.nodes.filter(node => node.id !== state.scheduleId);
  state = { ...state, ...appendProductionSchedule(state, { rows: [row('talk', '数字人口播', 1)], date }) };
  state.nodes = confirmProductionTasks(state.nodes, state.scheduleId, now);
  const scripts = productionScriptsForSchedule(state.nodes, state.scheduleId);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].production.task.sequence, 1);
  const mismatched = state.nodes.map(node => node.id === scripts[0].id ? { ...node,
    production: { ...node.production, task: { ...node.production.task, sellingPoints: '过期的其他卖点' } },
  } : node);
  assert.deepEqual(productionScriptsForSchedule(mismatched, state.scheduleId), []);
  assert.equal(productionSummary(mismatched, state.scheduleId).total, 0);
  assert.deepEqual(collectApprovedScripts(mismatched), []);
});
