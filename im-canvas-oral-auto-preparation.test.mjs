import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { createOralAutoPreparation } from './im-canvas-oral-auto-preparation.js';
import { createProductionAdapters, MOCK_SCRIPT_REVIEW_EXAMPLES } from './im-canvas-production-adapters.js';
import { ORAL_DEMO_COPY, ORAL_DEMO_PREFILL_VERSION } from './im-canvas-oral-demo-copy.js';
import { prefillMockOralTasks } from './im-canvas-oral-demo-prefill.js';
import { scriptReviewSegments } from './im-canvas-script-review.js';
import { ensureDailyTask, confirmProductionTasks, productionScriptsForSchedule, markScriptRunning,
  applyScriptGeneration, applyScriptCheck, collectOralPreparationScripts } from './im-canvas-production-workflow.js';
import { setOralPresenter, reconcileOralRun, audioMatchesRow, oralAssetItems } from './im-canvas-production-assets.js';

async function fixture(quantity = 5, providers = {}) {
  const api = createProductionAdapters({ delayMs: 0, providers });
  const row = { id: 'mock-2026-12-12-auto-oral', date: '2026-12-12', contentType: '数字人口播',
    quantity, theme: '全新LS9', sellingPoints: '科技座舱' };
  const task = ensureDailyTask({}, { row });
  let nodes = confirmProductionTasks(task.state.nodes, task.runId);
  for (const script of productionScriptsForSchedule(nodes, task.runId)) {
    const generated = await api.skills.generate({ task: script.production.task });
    nodes = markScriptRunning(nodes, script.id, script.id);
    nodes = applyScriptGeneration(nodes, script.id, { ...generated, attemptId: script.id, inputRevision: 1 });
    nodes = applyScriptCheck(nodes, script.id, { attemptId: script.id, inputRevision: 2,
      result: { passed: true, issues: [] } });
  }
  const entries = collectOralPreparationScripts(nodes);
  nodes = nodes.map(node => node.id === task.runId ? { ...node, production: { ...node.production,
    oralDemoPrefillVersion: ORAL_DEMO_PREFILL_VERSION, oralDemoPrefillGeneration: 0 } } : node);
  const catalog = [{ id: 'public-ls9-shot-01', name: 'LS9 座舱空镜', source: 'public', type: 'video',
    src: 'assets/videos/ls9-shots/ls9-shot-01.mp4', keywords: ['LS9', '科技座舱'] }];
  const oral = reconcileOralRun({ ...setOralPresenter(undefined, 'oral-caige', entries, quantity), autoPrepare: true }, entries, catalog);
  const context = { scopeKey: 'account:project', readOnly: false, isCurrent: () => true, adapters: api,
    dailyCreation: { nodes, oral: { [task.runId]: oral } },
    onChange(id, update) { this.dailyCreation.oral[id] = update(this.dailyCreation.oral[id]); } };
  const worker = createOralAutoPreparation(() => context);
  return { context, worker, id: task.runId, entries,
    get run() { return context.dailyCreation.oral[task.runId]; } };
}

test('every script receives matched materials and approved audio without opening its group', async t => {
  const f = await fixture(); t.after(() => f.worker.dispose());
  f.worker.sync(); f.worker.sync(); await setImmediate();
  assert.equal(Object.keys(f.run.audioPreparation).length, 5);
  for (const row of Object.values(f.run.rows)) {
    assert.equal(f.run.audioPreparation[row.scriptId].status, 'ready');
    assert.ok(audioMatchesRow(row.audio, row)); assert.ok(row.audio.approvedAt);
    assert.equal(oralAssetItems(row, 'scene').length, 1);
    assert.ok(oralAssetItems(row, 'broll').length);
    assert.ok(row.presentation.outfitId); assert.ok(row.presentation.template);
  }
  const audio = Object.values(f.run.rows).map(row => row.audio);
  f.worker.sync(); await setImmediate();
  assert.deepEqual(Object.values(f.run.rows).map(row => row.audio), audio, 'reopening reuses prepared audio');
});

test('saved reference preview upgrades to script narration once while keeping external audio', async t => {
  const f = await fixture(2); t.after(() => f.worker.dispose());
  f.worker.sync(); await setImmediate();
  const [first, second] = Object.values(f.run.rows);
  f.context.dailyCreation.oral[f.id] = { ...f.run, rows: { ...f.run.rows,
    [first.scriptId]: { ...first, audio: { ...first.audio, src: 'assets/oral-presenters/财哥/直男财经.mp3', synthesis: undefined } },
    [second.scriptId]: { ...second, audio: { ...second.audio, src: 'assets/external.mp3', mode: 'api' } },
  } };
  const external = f.run.rows[second.scriptId].audio;
  f.worker.sync(); await setImmediate();
  assert.equal(f.run.rows[first.scriptId].audio.src, 'assets/oral-audio/caige-ls9-demo-v1.mp3');
  assert.equal(f.run.rows[second.scriptId].audio, external);
  const updated = f.run.rows[first.scriptId].audio;
  f.worker.sync(); await setImmediate();
  assert.equal(f.run.rows[first.scriptId].audio, updated);
});

test('pending scripts and local self-check findings block audio independently', async t => {
  const f = await fixture(2); t.after(() => f.worker.dispose());
  const [first, second] = f.entries;
  f.context.dailyCreation.nodes = f.context.dailyCreation.nodes.map(node => node.id === first.script.id
    ? { ...node, production: { ...node.production, status: 'checking' } }
    : node.id === second.script.id ? { ...node, production: { ...node.production, status: 'needs-check',
      check: { passed: false, issues: [{ code: 'mock_fluency' }] } } } : node);
  f.worker.sync(); await setImmediate();
  assert.equal(f.run.rows[first.script.id].audio, undefined);
  assert.equal(f.run.rows[second.script.id].audio, undefined);
  f.context.dailyCreation.nodes = f.context.dailyCreation.nodes.map(node => node.id === first.script.id
    ? { ...node, production: { ...node.production, status: 'ready' } } : node);
  f.worker.sync(); await setImmediate(); assert.ok(f.run.rows[first.script.id].audio);
});

test('an independent audio failure retains other successes and does not retry in a render loop', async t => {
  const calls = new Map();
  const f = await fixture(3, { audio: { generate: async ({ script, row }) => {
    calls.set(script.id, (calls.get(script.id) || 0) + 1);
    if (script.id.includes('-2-script')) throw Error('本条音频服务失败');
    return { src: 'audio.mp3', duration: 10, scriptRevision: script.revision, humanId: row.humanId, voiceId: row.voiceId };
  } } });
  t.after(() => f.worker.dispose()); f.worker.sync(); await setImmediate();
  assert.deepEqual(Object.values(f.run.audioPreparation).map(item => item.status), ['ready', 'failed', 'ready']);
  f.worker.sync(); await setImmediate(); assert.deepEqual([...calls.values()], [1, 1, 1]);
});

test('a regenerated script rejects the former in-flight audio before preparing its new revision', async t => {
  let resolveOld;
  const f = await fixture(1, { audio: { generate: ({ script, row }) => script.revision === 2
    ? new Promise(resolve => { resolveOld = () => resolve({ src: 'old.mp3', duration: 10,
      scriptRevision: 2, humanId: row.humanId, voiceId: row.voiceId }); })
    : { src: 'new.mp3', duration: 10, scriptRevision: script.revision, humanId: row.humanId, voiceId: row.voiceId } } });
  t.after(() => f.worker.dispose()); f.worker.sync(); await setImmediate();
  const script = f.context.dailyCreation.nodes.find(node => node.id === f.entries[0].script.id);
  let revised = markScriptRunning(f.context.dailyCreation.nodes, script.id, 'revised');
  revised = applyScriptGeneration(revised, script.id, { attemptId: 'revised', inputRevision: 2, body: script.content + '\n更新文案' });
  f.context.dailyCreation.nodes = applyScriptCheck(revised, script.id, { attemptId: 'revised', inputRevision: 3,
    result: { passed: true, issues: [] } });
  f.context.dailyCreation.oral[f.id] = reconcileOralRun(f.run, collectOralPreparationScripts(f.context.dailyCreation.nodes));
  f.worker.sync(); resolveOld(); await setImmediate();
  assert.equal(f.run.rows[f.entries[0].script.id].audio.src, 'new.mp3');
  assert.equal(f.run.rows[f.entries[0].script.id].audio.scriptRevision, 3);
});

test('read-only and departed project scopes cannot save late audio results', async t => {
  let finish;
  const f = await fixture(1, { audio: { generate: ({ script, row }) => new Promise(resolve => {
    finish = () => resolve({ src: 'late.mp3', duration: 10, scriptRevision: script.revision,
      humanId: row.humanId, voiceId: row.voiceId });
  }) } });
  t.after(() => f.worker.dispose());
  f.context.readOnly = true; f.worker.sync(); await setImmediate(); assert.equal(finish, undefined);
  f.context.readOnly = false; f.worker.sync(); await setImmediate();
  f.context.scopeKey = 'other-account:other-project'; finish(); await setImmediate();
  assert.equal(f.run.rows[f.entries[0].script.id].audio, undefined);
});

test('existing sample groups receive one common prefill, only the first gets local findings and no audio', async t => {
  const f = await fixture(5); t.after(() => f.worker.dispose());
  f.context.dailyCreation.nodes = f.context.dailyCreation.nodes.map(node => node.id === f.id
    ? { ...node, production: { ...node.production, oralDemoPrefillVersion: undefined } } : node);
  const next = prefillMockOralTasks(f.context.dailyCreation);
  f.context.dailyCreation = next;
  const scripts = productionScriptsForSchedule(next.nodes, f.id);
  const [first, ...normal] = scripts;
  assert.equal(first.content.split('\n\n').filter(paragraph => !MOCK_SCRIPT_REVIEW_EXAMPLES.some(issue => issue.quote === paragraph)).join('\n\n'), ORAL_DEMO_COPY);
  const paragraphs = ORAL_DEMO_COPY.split('\n\n');
  assert.ok(first.content.indexOf(MOCK_SCRIPT_REVIEW_EXAMPLES[0].quote) > first.content.indexOf(paragraphs[1]));
  assert.ok(first.content.indexOf(MOCK_SCRIPT_REVIEW_EXAMPLES[0].quote) < first.content.indexOf(paragraphs[2]));
  assert.ok(first.content.indexOf(MOCK_SCRIPT_REVIEW_EXAMPLES[1].quote) > first.content.indexOf(paragraphs[3]));
  assert.ok(first.content.indexOf(MOCK_SCRIPT_REVIEW_EXAMPLES[1].quote) < first.content.indexOf(paragraphs[4]));
  assert.deepEqual(first.production.check.issues.map(issue => issue.code), ['mock_fluency', 'mock_brand_claim']);
  assert.equal(scriptReviewSegments(first.content, first.production.check.issues).segments.filter(item => item.issues.length).length, 2);
  for (const script of normal) { assert.equal(script.content, ORAL_DEMO_COPY); assert.equal(script.production.check.passed, true); }
  assert.equal(prefillMockOralTasks(next), next, 'reopening must preserve saved edits and review state');
  f.worker.sync(); await setImmediate();
  assert.equal(f.run.rows[first.id].audio, undefined);
  assert.equal(f.run.audioPreparation[first.id], undefined);
  for (const script of normal) assert.ok(audioMatchesRow(f.run.rows[script.id].audio, f.run.rows[script.id]));
});

test('uninitialized sample groups do not start audio before their local review is applied', async t => {
  let calls = 0;
  const f = await fixture(5, { audio: { generate() { calls++; throw Error('must not start'); } } });
  t.after(() => f.worker.dispose());
  f.context.dailyCreation.nodes = f.context.dailyCreation.nodes.map(node => node.id === f.id
    ? { ...node, production: { ...node.production, oralDemoPrefillVersion: undefined } } : node);
  f.worker.sync(); await setImmediate(); assert.equal(calls, 0);
});

test('moving legacy findings changes only the first prefill and preserves other groups and their audio', async t => {
  const f = await fixture(5); t.after(() => f.worker.dispose());
  f.worker.sync(); await setImmediate();
  const first = productionScriptsForSchedule(f.context.dailyCreation.nodes, f.id)[0];
  const oldBody = MOCK_SCRIPT_REVIEW_EXAMPLES.map(issue => issue.quote).join('\n') + '\n\n' + ORAL_DEMO_COPY;
  let nodes = markScriptRunning(f.context.dailyCreation.nodes, first.id, 'legacy');
  nodes = applyScriptGeneration(nodes, first.id, { attemptId: 'legacy', inputRevision: first.production.revision, body: oldBody });
  nodes = applyScriptCheck(nodes, first.id, { attemptId: 'legacy', inputRevision: first.production.revision + 1,
    result: { passed: false, issues: MOCK_SCRIPT_REVIEW_EXAMPLES } });
  f.context.dailyCreation.nodes = nodes;
  const otherRows = f.entries.slice(1).map(entry => f.run.rows[entry.script.id]);
  const next = prefillMockOralTasks(f.context.dailyCreation);
  const moved = next.nodes.find(node => node.id === first.id);
  assert.ok(moved.content.startsWith('朋友们，'));
  assert.equal(moved.production.check.issues.length, 2);
  assert.equal(next.oral[f.id].rows[first.id].audio, undefined);
  for (const [index, entry] of f.entries.slice(1).entries()) {
    assert.equal(next.oral[f.id].rows[entry.script.id], otherRows[index]);
  }
  assert.equal(prefillMockOralTasks(next), next);
});
