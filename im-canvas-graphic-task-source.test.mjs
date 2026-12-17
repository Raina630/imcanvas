import test from 'node:test';
import assert from 'node:assert/strict';
import { collectGraphicTasks, regenerateDailyGraphicTask, isDailyGraphicScript } from './im-canvas-graphic-task-source.js';
import { ensureDailyTask, confirmProductionTasks, markScriptRunning, applyScriptGeneration,
  applyScriptCheck, approveProductionScripts, productionScriptsForSchedule } from './im-canvas-production-workflow.js';

const now = Date.parse('2026-12-10T12:00:00Z');
const brief = { quantity: 3, sellingPoints: '座舱空间；舒适体验' };
const row = (id = 'graphic', contentType = '图文讲解') => ({ id, contentType, date: '2026-12-10',
  quantity: 3, theme: '多车型对比', sellingPoints: '' });
const fixture = () => ensureDailyTask({}, { row: row() });

test('confirming graphic briefs prepares stable production entries without creating scripts', () => {
  const { state, runId } = fixture();
  assert.deepEqual(collectGraphicTasks(state.nodes), []);
  const nodes = regenerateDailyGraphicTask(state.nodes, runId, brief, now);
  assert.equal(nodes.length, 1);
  assert.equal(productionScriptsForSchedule(nodes, runId).length, 0);
  assert.equal(nodes[0].production.tasksConfirmedAt, new Date(now).toISOString());
  const entries = collectGraphicTasks(nodes);
  assert.equal(entries.length, 3);
  assert.deepEqual(entries.map(entry => entry.task.sequence), [1, 2, 3]);
  assert.equal(new Set(entries.map(entry => entry.script.id)).size, 3);
  assert.deepEqual(collectGraphicTasks(JSON.parse(JSON.stringify(nodes))), entries);
  assert.ok(entries.every(entry => entry.sourceType === 'task-brief' && entry.task.sellingPoints === brief.sellingPoints && !entry.script.check && !entry.script.approvedAt));
});

test('reconfirming a graphic brief changes production identities and isolates other tasks', () => {
  const { state, runId } = fixture();
  const other = ensureDailyTask(state, { row: row('oral', '数字人口播') }).state.nodes.at(-1);
  let nodes = regenerateDailyGraphicTask([...state.nodes, other], runId, brief, now);
  const oldIds = collectGraphicTasks(nodes).map(entry => entry.script.id);
  nodes = regenerateDailyGraphicTask(nodes, runId, { quantity: 1, sellingPoints: ' 新卖点 ' }, now + 1000);
  const entries = collectGraphicTasks(nodes);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].task.sellingPoints, '新卖点');
  assert.ok(!oldIds.includes(entries[0].script.id));
  assert.equal(nodes.find(node => node.id === other.id), other);
  assert.equal(nodes.filter(node => node.production.role === 'script').length, 0);
});

test('graphic brief confirmation respects task locks, child locks, invalid counts and content types', () => {
  const { state, runId } = fixture();
  const locked = state.nodes.map(node => ({ ...node, locked: true }));
  assert.equal(regenerateDailyGraphicTask(locked, runId, brief, now), locked);
  const childLocked = [...state.nodes, { id: 'legacy', locked: true, production: { role: 'script', scheduleId: runId } }];
  assert.equal(regenerateDailyGraphicTask(childLocked, runId, brief, now), childLocked);
  assert.equal(regenerateDailyGraphicTask(state.nodes, runId, { ...brief, quantity: 0 }, now), state.nodes);
  const other = ensureDailyTask({}, { row: row('oral', '数字人口播') });
  assert.equal(regenerateDailyGraphicTask(other.state.nodes, other.runId, brief, now), other.state.nodes);
});

test('approved historical scripts retain their IDs, revisions and bodies without mutation', () => {
  const { state, runId } = fixture();
  let nodes = confirmProductionTasks(state.nodes, runId, now);
  const legacy = productionScriptsForSchedule(nodes, runId)[0];
  nodes = markScriptRunning(nodes, legacy.id, 'old-attempt');
  nodes = applyScriptGeneration(nodes, legacy.id, { attemptId: 'old-attempt', inputRevision: 1, body: '旧图文脚本正文' });
  nodes = applyScriptCheck(nodes, legacy.id, { attemptId: 'old-attempt', inputRevision: 2, result: { passed: true, issues: [] } });
  nodes = approveProductionScripts(nodes, runId, [legacy.id], now);
  const snapshot = JSON.stringify(nodes);
  const entries = collectGraphicTasks(nodes);
  assert.equal(entries.length, 3);
  assert.equal(entries[0].script.id, legacy.id);
  assert.equal(entries[0].script.revision, 2);
  assert.equal(entries[0].script.body, '旧图文脚本正文');
  assert.ok(entries.slice(1).every(entry => entry.sourceType === 'task-brief'));
  assert.equal(JSON.stringify(nodes), snapshot);
  assert.equal(isDailyGraphicScript(nodes, nodes.find(node => node.id === legacy.id)), true);
});

test('locked graphic tasks remain viewable and unselected task rows are not produced', () => {
  const { state, runId } = fixture();
  const nodes = regenerateDailyGraphicTask(state.nodes, runId, brief, now);
  const locked = nodes.map(node => ({ ...node, locked: true }));
  assert.equal(collectGraphicTasks(locked).length, 3);
  const unselected = nodes.map(node => ({ ...node, production: { ...node.production, selectedRowIds: [] } }));
  assert.deepEqual(collectGraphicTasks(unselected), []);
});
