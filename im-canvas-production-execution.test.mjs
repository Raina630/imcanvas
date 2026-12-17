import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setImmediate } from 'node:timers/promises';
import { build } from 'esbuild';
import { createProductionAdapters, MOCK_SCRIPT_REVIEW_EXAMPLES } from './im-canvas-production-adapters.js';
import { appendProductionSchedule, ensureDailyTask, confirmProductionTasks, normalizeProductionEdits,
  markScriptRunning, isCurrentDailyMixcutScript } from './im-canvas-production-workflow.js';

// Exercise the same controller used by the React hook, including React-style
// deferred reducer callbacks, without introducing a browser/test-renderer dependency.
const directory = await mkdtemp(join(tmpdir(), 'im-production-execution-'));
const compiled = await build({ entryPoints: [fileURLToPath(new URL('./im-canvas-production-execution.jsx', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', write: false });
const entry = join(directory, 'execution.mjs');
await writeFile(entry, compiled.outputFiles[0].contents);
const { createProductionExecution } = await import(pathToFileURL(entry));
after(() => rm(directory, { recursive: true, force: true }));

const date = '2026-12-10';
function fixture(quantity = 1) {
  const state = { nodes: [], nodeEdges: [], lastNodeNumbers: {}, groupNames: { byId: {} } };
  Object.assign(state, appendProductionSchedule(state, { date, rows: [{ id: 'talk', date,
    contentType: '数字人口播', quantity, theme: '周末出行', sellingPoints: '座舱空间、装载演示' }] }));
  return confirmProductionTasks(state.nodes, state.nodes[0].id);
}
const scriptNodes = nodes => nodes.filter(node => node.production?.role === 'script');
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function host(initial, { defer = false, adapters = createProductionAdapters({ delayMs: 0 }), isEligible } = {}) {
  let nodes = initial, current = true, serial = 0, writes = 0;
  const pending = [];
  const apply = update => { writes++; nodes = normalizeProductionEdits(nodes, update(nodes)); };
  const dispatch = update => { if (defer) pending.push(update); else apply(update); };
  const executor = createProductionExecution({ getNodes: () => nodes, onEdit: dispatch, onSettle: dispatch,
    isCurrent: () => current, isEligible, adapters, newAttemptId: () => 'attempt-' + ++serial });
  return { executor, get nodes() { return nodes; }, get writes() { return writes; }, get pending() { return pending.length; },
    flush() { pending.splice(0).forEach(apply); }, edit(update) { apply(update); }, leave() { current = false; } };
}

// Old confirmed daily tasks can contain several scripts. Build them through the
// ordinary canvas path before adding their daily identity, as persisted history
// did before the daily mixcut workflow became single-script.
function legacyMixcutFixture(daily = true) {
  return fixture(3).map(node => node.production.role === 'schedule' ? { ...node,
    production: { ...node.production, ...(daily && { dailyRowId: 'talk' }),
      rows: node.production.rows.map(row => ({ ...row, contentType: '产品混剪' })) } } : { ...node,
    production: { ...node.production, task: { ...node.production.task, contentType: '产品混剪' } } });
}

const passingQuality = { checkScript: async () => ({ passed: true, issues: [] }) };

test('daily mixcut automatically generates and prefills every script group', async () => {
  const nodes = legacyMixcutFixture(), generated = [], checked = [];
  const state = host(nodes, {
    isEligible: (currentNodes, node) => isCurrentDailyMixcutScript(currentNodes, node),
    adapters: { skills: { generate: async input => { generated.push(input.task.sequence); return { body: '第 ' + input.task.sequence + ' 份脚本', skillKey: 'test' }; } },
      quality: { checkScript: async input => { checked.push(input.task.sequence); return { passed: true, issues: [] }; } } },
  });
  state.executor.syncNodes(); await setImmediate();
  assert.deepEqual(generated, [1, 2, 3]); assert.deepEqual(checked, [1, 2, 3]);
  assert.deepEqual(scriptNodes(state.nodes).map(node => node.content), ['第 1 份脚本', '第 2 份脚本', '第 3 份脚本']);
  assert.ok(scriptNodes(state.nodes).every(node => node.production.status === 'ready'));
  state.executor.dispose();
});

test('switching script groups keeps independent in-flight generation alive', async () => {
  const nodes = legacyMixcutFixture();
  const [, selected, next] = scriptNodes(nodes);
  const runs = { [selected.production.scheduleId]: { scriptId: selected.id } };
  const pending = deferred();
  let oldSignal;
  const calls = [];
  const state = host(nodes, {
    isEligible: (currentNodes, node) => isCurrentDailyMixcutScript(currentNodes, node, runs),
    adapters: { skills: { generate: input => {
      calls.push(input.task.sequence);
      if (input.task.sequence === 2) { oldSignal = input.signal; return pending.promise; }
      return Promise.resolve({ body: '当前主脚本', skillKey: 'test' });
    } }, quality: passingQuality },
  });
  const running = state.executor.generate(selected.id);
  runs[selected.production.scheduleId].scriptId = next.id;
  state.executor.syncNodes();
  assert.equal(oldSignal.aborted, false);
  pending.resolve({ body: '已失效脚本的迟到内容', skillKey: 'test' });
  await running;
  // Recovering the aborted attempt happens first; a later sync starts the new
  // eligible queue entry, just as the hook does after recovery changes nodes.
  state.executor.syncNodes();
  await setImmediate();
  assert.equal(state.nodes.find(node => node.id === selected.id).content, '已失效脚本的迟到内容');
  assert.equal(state.nodes.find(node => node.id === next.id).content, '当前主脚本');
  assert.deepEqual(calls, [2, 1, 3]);
  state.executor.dispose();
});

test('changing the viewed group allows the original group generation to finish', async () => {
  const nodes = legacyMixcutFixture();
  const [, selected, next] = scriptNodes(nodes);
  const runs = { [selected.production.scheduleId]: { scriptId: selected.id } };
  const pending = deferred();
  let checks = 0;
  const state = host(nodes, {
    isEligible: (currentNodes, node) => isCurrentDailyMixcutScript(currentNodes, node, runs),
    adapters: { skills: { generate: () => pending.promise },
      quality: { checkScript: async () => { checks++; return { passed: true, issues: [] }; } } },
  });
  const running = state.executor.generate(selected.id);
  runs[selected.production.scheduleId].scriptId = next.id;
  pending.resolve({ body: '不能写入的旧结果', skillKey: 'test' });
  await running;
  assert.equal(state.nodes.find(node => node.id === selected.id).content, '不能写入的旧结果');
  assert.equal(checks, 1);
  state.executor.dispose();
});

test('each script group keeps its self-check result when viewing another group', async () => {
  const nodes = legacyMixcutFixture();
  const [, selected, next] = scriptNodes(nodes);
  const runs = { [selected.production.scheduleId]: { scriptId: selected.id } };
  const pending = deferred();
  const state = host(nodes, {
    isEligible: (currentNodes, node) => isCurrentDailyMixcutScript(currentNodes, node, runs),
    adapters: { skills: { generate: async () => ({ body: '原主脚本的正文', skillKey: 'test' }) },
      quality: { checkScript: () => pending.promise } },
  });
  const running = state.executor.generate(selected.id);
  await setImmediate();
  assert.equal(state.nodes.find(node => node.id === selected.id).production.status, 'checking');
  runs[selected.production.scheduleId].scriptId = next.id;
  pending.resolve({ passed: true, issues: [] });
  await running;
  const old = state.nodes.find(node => node.id === selected.id);
  assert.equal(old.production.check.passed, true);
  assert.equal(old.production.approvedAt, undefined);
  state.executor.dispose();
});

test('group navigation does not invalidate deferred script generation reducers', async () => {
  const nodes = legacyMixcutFixture();
  const [, selected, next] = scriptNodes(nodes);
  const runs = { [selected.production.scheduleId]: { scriptId: selected.id } };
  const state = host(nodes, { defer: true,
    isEligible: (currentNodes, node) => isCurrentDailyMixcutScript(currentNodes, node, runs),
    adapters: { skills: { generate: async () => ({ body: '已经失效的待提交正文', skillKey: 'test' }) },
      quality: passingQuality },
  });
  await state.executor.generate(selected.id);
  assert.equal(state.pending, 3);
  runs[selected.production.scheduleId].scriptId = next.id;
  state.flush();
  assert.deepEqual(scriptNodes(state.nodes).map(node => node.production.status), ['queued', 'ready', 'queued']);
  assert.equal(state.nodes.find(node => node.id === selected.id).content, '已经失效的待提交正文');
  state.executor.dispose();
});

test('daily mixcut eligibility leaves oral and ordinary canvas mixcut quantities executable', async () => {
  for (const nodes of [fixture(3), legacyMixcutFixture(false)]) {
    const calls = [];
    const state = host(nodes, {
      isEligible: (currentNodes, node) => isCurrentDailyMixcutScript(currentNodes, node),
      adapters: { skills: { generate: async input => {
        calls.push(input.task.sequence);
        return { body: '脚本 ' + input.task.sequence, skillKey: 'test' };
      } }, quality: passingQuality },
    });
    state.executor.syncNodes();
    await setImmediate();
    assert.deepEqual(calls, [1, 2, 3]);
    assert.ok(scriptNodes(state.nodes).every(node => node.production.status === 'ready'));
    state.executor.dispose();
  }
});

test('mock review recovery cannot rewrite an inactive legacy mixcut script', async () => {
  const ordinary = host(legacyMixcutFixture(false));
  ordinary.executor.syncNodes();
  await setImmediate();
  const nodes = ordinary.nodes.map(node => node.production.role === 'schedule' ? { ...node,
    production: { ...node.production, dailyRowId: 'mock-2026-12-10-mixcut' } } : node);
  ordinary.executor.dispose();
  const selected = scriptNodes(nodes)[1];
  const runs = { [selected.production.scheduleId]: { scriptId: selected.id } };
  const state = host(nodes, {
    isEligible: (currentNodes, node) => isCurrentDailyMixcutScript(currentNodes, node, runs),
  });
  state.executor.syncNodes();
  await setImmediate();
  assert.deepEqual(state.nodes, nodes, 'the mock backfill candidate is an inactive script and must stay untouched');
  assert.equal(state.writes, 0);
  state.executor.dispose();
});

test('deferred reducers retain each stage revision and complete generation plus self-check', async () => {
  const state = host(fixture(), { defer: true });
  const id = scriptNodes(state.nodes)[0].id;
  await state.executor.generate(id);
  assert.equal(state.pending, 3);
  assert.equal(scriptNodes(state.nodes)[0].production.status, 'queued');
  state.flush();
  const script = scriptNodes(state.nodes)[0];
  assert.equal(script.production.status, 'ready');
  assert.equal(script.production.revision, 2);
  assert.equal(script.production.check.inputRevision, 2);
  assert.match(script.content, /周末出行/);
  state.executor.dispose();
});

test('duplicate generate is ignored while a request is running', async () => {
  const generated = deferred(); let calls = 0;
  const state = host(fixture(), { adapters: createProductionAdapters({ delayMs: 0, providers: {
    skills: { generate: () => { calls++; return generated.promise; } },
  } }) });
  const script = scriptNodes(state.nodes)[0];
  const first = state.executor.generate(script.id);
  await state.executor.generate(script.id);
  await setImmediate();
  assert.equal(calls, 1);
  generated.resolve(await createProductionAdapters({ delayMs: 0 }).skills.generate({ task: script.production.task }));
  await first;
  assert.equal(scriptNodes(state.nodes)[0].production.status, 'ready');
  state.executor.dispose();
});

test('editing a running script cancels its attempt and cannot be overwritten by its late provider', async () => {
  const generated = deferred(); let signal;
  const state = host(fixture(), { adapters: { skills: { generate: input => { signal = input.signal; return generated.promise; } },
    quality: { checkScript: async () => ({ passed: true }) } } });
  const id = scriptNodes(state.nodes)[0].id;
  const running = state.executor.generate(id);
  state.edit(nodes => nodes.map(node => node.id === id ? { ...node, content: '人工编辑的新正文' } : node));
  state.executor.syncNodes();
  assert.equal(signal.aborted, true);
  generated.resolve({ body: '旧结果', skillKey: 'old' });
  await running;
  const script = scriptNodes(state.nodes)[0];
  assert.equal(script.content, '人工编辑的新正文');
  assert.equal(script.production.status, 'needs-check');
  state.executor.dispose();
});

test('deleted scripts cannot be revived by a late request', async () => {
  const generated = deferred();
  const state = host(fixture(), { adapters: { skills: { generate: () => generated.promise },
    quality: { checkScript: async () => ({ passed: true }) } } });
  const id = scriptNodes(state.nodes)[0].id;
  const running = state.executor.generate(id);
  state.edit(nodes => nodes.filter(node => node.id !== id));
  state.executor.syncNodes();
  generated.resolve({ body: '已删除任务的旧结果' });
  await running;
  assert.equal(scriptNodes(state.nodes).length, 0);
  state.executor.dispose();
});

test('parallel tasks retain successful results when another task fails', async () => {
  const mock = createProductionAdapters({ delayMs: 0 });
  const state = host(fixture(2), { adapters: { skills: { generate: input => {
    if (input.task.sequence === 1) throw new Error('单条生成失败');
    return mock.skills.generate(input);
  } }, quality: mock.quality } });
  const [first, second] = scriptNodes(state.nodes);
  await Promise.all([state.executor.generate(first.id), state.executor.generate(second.id)]);
  assert.deepEqual(scriptNodes(state.nodes).map(node => node.production.status), ['failed', 'ready']);
  assert.match(scriptNodes(state.nodes)[0].production.error, /单条生成失败/);
  state.executor.dispose();
});

test('checking an edited script only uses quality provider and preserves its revision', async () => {
  const generated = createProductionAdapters({ delayMs: 0 });
  let generationCalls = 0;
  const state = host(fixture(), { adapters: { skills: { generate: input => { generationCalls++; return generated.skills.generate(input); } },
    quality: generated.quality } });
  const id = scriptNodes(state.nodes)[0].id;
  await state.executor.generate(id);
  state.edit(nodes => nodes.map(node => node.id === id ? { ...node, content: node.content + '\n人工修改。' } : node));
  const revision = scriptNodes(state.nodes)[0].production.revision;
  await state.executor.check(id);
  assert.equal(generationCalls, 1);
  assert.equal(scriptNodes(state.nodes)[0].production.revision, revision);
  assert.equal(scriptNodes(state.nodes)[0].production.status, 'ready');
  state.executor.dispose();
});

test('optimizing one finding preserves the other finding and manually edited text, then rechecks the new revision', async () => {
  const state = host(fixture());
  const id = scriptNodes(state.nodes)[0].id;
  await state.executor.generate(id);
  state.edit(nodes => nodes.map(node => node.id === id ? { ...node,
    content: node.content.replace('朋友们，看完全新智己LS9的实车，我现在有点纠结！到底先坐后排，还是先抢驾驶席？', MOCK_SCRIPT_REVIEW_EXAMPLES[0].quote)
      .replace('全新智己LS9 2.0 坐着有排面，开着也有技术底气！', MOCK_SCRIPT_REVIEW_EXAMPLES[1].quote) + '\n保留人工补充。' } : node));
  await state.executor.check(id);
  const before = scriptNodes(state.nodes)[0];
  assert.equal(before.production.check.issues.length, 2);
  await state.executor.optimize(id, [0]);
  const partial = scriptNodes(state.nodes)[0];
  assert.equal(partial.production.check.issues.length, 1);
  assert.equal(partial.production.check.issues[0].code, 'mock_brand_claim');
  assert.ok(partial.content.endsWith('保留人工补充。'));
  assert.equal(partial.content.includes(MOCK_SCRIPT_REVIEW_EXAMPLES[0].quote), false);
  assert.equal(partial.production.revision, before.production.revision + 1);
  assert.equal(partial.production.check.inputRevision, partial.production.revision);
  await state.executor.optimize(id, [0]);
  const complete = scriptNodes(state.nodes)[0];
  assert.equal(complete.production.status, 'ready');
  assert.deepEqual(complete.production.check.issues, []);
  assert.ok(complete.content.endsWith('保留人工补充。'));
  state.executor.dispose();
});

test('an optimization without a replacement preserves the original text and review findings', async () => {
  const state = host(fixture());
  const id = scriptNodes(state.nodes)[0].id;
  await state.executor.generate(id);
  state.edit(nodes => nodes.map(node => node.id === id ? { ...node, content: '没有结构的原文。' } : node));
  await state.executor.check(id);
  const before = scriptNodes(state.nodes)[0];
  await state.executor.optimize(id, [0]);
  const failed = scriptNodes(state.nodes)[0];
  assert.equal(failed.content, before.content);
  assert.deepEqual(failed.production.check, before.production.check);
  assert.equal(failed.production.status, 'needs-check');
  assert.match(failed.production.error, /暂未提供优化建议/);
  state.executor.dispose();
});

test('scope departure guards even callbacks already dispatched but not applied', async () => {
  const state = host(fixture(), { defer: true });
  const id = scriptNodes(state.nodes)[0].id;
  await state.executor.generate(id);
  state.leave();
  state.flush();
  assert.equal(scriptNodes(state.nodes)[0].production.status, 'queued');
  assert.equal(scriptNodes(state.nodes)[0].content, '');
  state.executor.dispose();
});

test('sync restores orphan active history without changing idle records or looping', () => {
  const original = fixture();
  const id = scriptNodes(original)[0].id;
  const state = host(markScriptRunning(original, id, 'old-history-attempt'));
  state.executor.syncNodes();
  assert.equal(scriptNodes(state.nodes)[0].production.status, 'interrupted');
  const writes = state.writes;
  state.executor.syncNodes();
  assert.equal(state.writes, writes);
  state.executor.dispose();
});

test('automatic queue processes each script without manual edits and does not restart completed work', async () => {
  const state = host(fixture(2));
  state.executor.syncNodes();
  await setImmediate();
  assert.deepEqual(scriptNodes(state.nodes).map(node => node.production.status), ['ready', 'ready']);
  const writes = state.writes;
  state.executor.syncNodes();
  assert.equal(state.writes, writes);
  state.executor.dispose();
});

test('historical daily graphic scripts never invoke script generation or self-check', async () => {
  const graphic = ensureDailyTask({}, { row: { id: 'graphic-direct', date,
    contentType: '图文讲解', quantity: 2, theme: '车型对比', sellingPoints: '' } });
  let calls = 0;
  const state = host(confirmProductionTasks(graphic.state.nodes, graphic.runId), { adapters: {
    skills: { generate: () => { calls++; }, optimize: () => { calls++; } },
    quality: { checkScript: () => { calls++; } },
  } });
  state.executor.syncNodes();
  const id = scriptNodes(state.nodes)[0].id;
  await state.executor.generate(id);
  await state.executor.check(id);
  await setImmediate();
  assert.equal(calls, 0);
  assert.ok(scriptNodes(state.nodes).every(node => node.production.status === 'queued'));
  state.executor.dispose();
});

test('mock daily tasks seed one review failure once and manual regeneration clears it', async () => {
  const mock = ensureDailyTask({}, { row: { id: 'mock-2026-12-10-review', date,
    contentType: '数字人口播', quantity: 3, theme: '周末出行', sellingPoints: '座舱空间' } });
  const state = host(confirmProductionTasks(mock.state.nodes, mock.runId));
  state.executor.syncNodes();
  await setImmediate();
  state.executor.syncNodes();
  const scripts = scriptNodes(state.nodes);
  assert.equal(scripts.filter(node => node.production.check?.passed === false).length, 1);
  assert.equal(scripts.filter(node => node.production.check?.passed === true).length, 2);
  const failed = scripts.find(node => node.production.check?.passed === false);
  assert.equal(failed.production.status, 'needs-check');
  assert.equal(failed.production.check.inputRevision, failed.production.revision);
  const writes = state.writes;
  state.executor.syncNodes();
  assert.equal(state.writes, writes);
  await state.executor.generate(failed.id);
  state.executor.syncNodes();
  assert.ok(scriptNodes(state.nodes).every(node => node.production.check?.passed === true));
  state.executor.dispose();
});

test('read-only or disposed executions cannot start or settle requests', async () => {
  let calls = 0;
  const state = host(fixture(), { adapters: { skills: { generate: () => { calls++; } }, quality: {} } });
  const id = scriptNodes(state.nodes)[0].id;
  state.leave();
  state.executor.syncNodes();
  await state.executor.generate(id);
  assert.equal(calls, 0);
  state.executor.dispose();
  await state.executor.check(id);
  assert.equal(state.writes, 0);
});
