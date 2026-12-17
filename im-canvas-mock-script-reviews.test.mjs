import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createProductionAdapters, pendingMockScriptReviews, MOCK_SCRIPT_REVIEW_EXAMPLES,
} from './im-canvas-production-adapters.js';
import {
  normalizeScheduleRows, ensureDailyTask, confirmProductionTasks,
  markScriptRunning, applyScriptGeneration, applyScriptCheck, approveProductionScripts,
} from './im-canvas-production-workflow.js';

const day = '2026-12-10';
const api = () => createProductionAdapters({ now: () => day + 'T12:00:00Z', delayMs: 0 });

async function fixture({ mock = true } = {}) {
  const adapters = api();
  const schedule = await adapters.schedule.read({ date: day });
  const rows = normalizeScheduleRows(schedule.rows, day).rows.map((row, index) =>
    mock ? row : { ...row, id: 'real-calendar-row-' + index });
  let state = { version: 1, nodes: [] };
  const scheduleIds = [];
  for (const row of rows) {
    const initial = ensureDailyTask(state, { row });
    state = initial.state;
    scheduleIds.push(initial.runId);
    state = { ...state, nodes: confirmProductionTasks(state.nodes, initial.runId) };
  }
  let nodes = state.nodes;
  for (const script of nodes.filter(node => node.production?.role === 'script')) {
    const attemptId = 'fixture-' + script.id;
    const generated = await adapters.skills.generate({ task: script.production.task });
    nodes = markScriptRunning(nodes, script.id, attemptId);
    nodes = applyScriptGeneration(nodes, script.id, {
      ...generated, attemptId, inputRevision: script.production.revision,
    });
    const checking = nodes.find(node => node.id === script.id);
    const result = await adapters.quality.checkScript({
      task: checking.production.task, body: checking.content, revision: checking.production.revision,
    });
    assert.equal(result.passed, true, 'fixture starts with unmodified, passing generated scripts');
    nodes = applyScriptCheck(nodes, script.id, {
      attemptId, inputRevision: checking.production.revision, result,
    });
  }
  return { nodes, scheduleIds, rows, adapters };
}

function seed(nodes, candidate) {
  const source = nodes.find(node => node.id === candidate.id);
  const attemptId = 'mock-review-' + candidate.id;
  let next = markScriptRunning(nodes, candidate.id, attemptId);
  next = applyScriptGeneration(next, candidate.id, {
    attemptId, inputRevision: source.production.revision, body: candidate.body,
    skillKey: source.production.skillKey,
  });
  const checking = next.find(node => node.id === candidate.id);
  next = applyScriptCheck(next, candidate.id, {
    attemptId, inputRevision: checking.production.revision, result: candidate.result,
  });
  return next.map(node => node.id === candidate.scheduleId ? {
    ...node, production: { ...node.production, mockScriptReviewSeeded: true },
  } : node);
}

test('each of the five daily sample tasks gets exactly one actionable failed review', async () => {
  const f = await fixture();
  const before = JSON.stringify(f.nodes);
  const candidates = pendingMockScriptReviews(f.nodes);
  assert.equal(candidates.length, 5);
  assert.equal(new Set(candidates.map(item => item.scheduleId)).size, 5);
  assert.deepEqual(new Set(candidates.map(item => item.scheduleId)), new Set(f.scheduleIds));
  assert.equal(JSON.stringify(f.nodes), before, 'selecting examples must not mutate saved nodes');
  let seeded = f.nodes;
  for (const candidate of candidates) {
    assert.equal(candidate.result.passed, false);
    assert.equal(candidate.result.revision, 3);
    assert.deepEqual(candidate.result.issues.map(issue => issue.code),
      MOCK_SCRIPT_REVIEW_EXAMPLES.map(issue => issue.code));
    for (const issue of candidate.result.issues) {
      assert.equal(candidate.body.slice(issue.ranges[0].start, issue.ranges[0].end), issue.quote);
    }
    seeded = seed(seeded, candidate);
  }
  for (const scheduleId of f.scheduleIds) {
    const scripts = seeded.filter(node => node.production?.scheduleId === scheduleId);
    const mixcut = seeded.find(node => node.id === scheduleId).production.rows[0].contentType === '产品混剪';
    assert.equal(scripts.length, mixcut ? 1 : 3);
    assert.equal(scripts.filter(node => node.production.check?.passed === false).length, 1);
    assert.equal(scripts.filter(node => node.production.status === 'ready').length, mixcut ? 0 : 2);
    const failed = scripts.find(node => node.production.status === 'needs-check');
    assert.equal(failed.production.revision, 3);
    assert.equal(failed.production.check.inputRevision, 3);
  }
  assert.deepEqual(pendingMockScriptReviews(seeded), [], 'saved seed markers prevent repeated examples');
});

test('optimizing every reported example issue passes review without reintroducing the demo failure', async () => {
  const f = await fixture();
  for (const candidate of pendingMockScriptReviews(f.nodes)) {
    const seeded = seed(f.nodes, candidate);
    const source = seeded.find(node => node.id === candidate.id);
    const optimized = await f.adapters.skills.optimize({
      task: source.production.task, body: source.content, issues: source.production.check.issues,
    });
    const result = await f.adapters.quality.checkScript({
      task: source.production.task, body: optimized.body, revision: source.production.revision + 1,
    });
    assert.equal(result.passed, true);
    assert.deepEqual(result.issues, []);
    for (const example of MOCK_SCRIPT_REVIEW_EXAMPLES) assert.ok(!optimized.body.includes(example.quote));
    assert.ok(!pendingMockScriptReviews(seeded).some(item => item.scheduleId === candidate.scheduleId));
  }
});

test('manual regeneration returns clean content after a seeded failure', async () => {
  const f = await fixture();
  const candidate = pendingMockScriptReviews(f.nodes)[0];
  const seeded = seed(f.nodes, candidate);
  const source = seeded.find(node => node.id === candidate.id);
  const generated = await f.adapters.skills.generate({ task: source.production.task });
  const result = await f.adapters.quality.checkScript({
    task: source.production.task, body: generated.body, revision: source.production.revision + 1,
  });
  assert.equal(result.passed, true);
  assert.ok(!pendingMockScriptReviews(seeded).some(item => item.scheduleId === candidate.scheduleId));
});

test('real calendar tasks and seeded schedules are never modified for a mock review', async () => {
  const real = await fixture({ mock: false });
  assert.deepEqual(pendingMockScriptReviews(real.nodes), []);
  const f = await fixture();
  const seeded = f.nodes.map(node => node.production.role === 'schedule' ? {
    ...node, production: { ...node.production, mockScriptReviewSeeded: true },
  } : node);
  assert.deepEqual(pendingMockScriptReviews(seeded), []);
});

test('edited, later-revision, non-mock checked, approved and locked scripts remain untouched', async () => {
  const f = await fixture();
  const transformScripts = transform => f.nodes.map(node => node.production.role === 'script' ? transform(node) : node);
  const protectedVariants = [
    transformScripts(node => ({ ...node, content: node.content + '\n人工补充内容。' })),
    transformScripts(node => ({ ...node, production: { ...node.production, revision: 3 } })),
    transformScripts(node => ({ ...node, production: { ...node.production,
      check: { ...node.production.check, mode: 'api', provider: 'api' } } })),
    transformScripts(node => ({ ...node, locked: true })),
    f.nodes.map(node => node.production.role === 'schedule' ? { ...node, locked: true } : node),
    f.scheduleIds.reduce((nodes, scheduleId) => approveProductionScripts(nodes, scheduleId), f.nodes),
  ];
  for (const nodes of protectedVariants) {
    const before = JSON.stringify(nodes);
    assert.deepEqual(pendingMockScriptReviews(nodes), []);
    assert.equal(JSON.stringify(nodes), before);
  }
});
