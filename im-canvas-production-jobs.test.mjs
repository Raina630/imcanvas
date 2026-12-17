import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureDailyTask, confirmProductionTasks, markScriptRunning, applyScriptGeneration,
  applyScriptCheck, approveProductionScripts, normalizeProductionEdits, collectApprovedScripts } from './im-canvas-production-workflow.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';
import { reconcileOralRun, setHumanSelection, updateOralAsset, setOralStrategy, setOralAudio, approveOralAudio, oralGenerationOutputs, oralGenerationState } from './im-canvas-production-assets.js';
import { productionPollInterval, productionCandidates, productionConfig, mergeProductionJob, productionTimeline, clearLegacyOralSyncError, registerConfirmedProductionConfig, productionJobAction, applyRegisteredOralConfig } from './im-canvas-production-jobs.js';

test('only queued and running generations use the short polling interval', () => {
  assert.equal(productionPollInterval(), 2000);
  for (const status of ['queued', 'running', 'awaiting-keyframes', 'completed', 'failed', 'partial']) {
    const runs = { existing: { jobs: [{ status:'completed' }] }, latest: { jobs: [{ status }] } };
    assert.equal(productionPollInterval(runs), ['queued', 'running'].includes(status) ? 250 : 2000);
  }
});

test('passive registration removes only its legacy conflict banner and preserves action failures', () => {
  const message = '资产配置版本早于服务端记录，请刷新当前任务。';
  const rows = { script: { configRevision: 3 } }, jobs = [{ id: 'job' }];
  const legacy = { rows, jobs, serviceError: message };
  const cleared = clearLegacyOralSyncError(legacy);
  assert.equal(cleared.serviceError, undefined);
  assert.equal(cleared.rows, rows);
  assert.equal(cleared.jobs, jobs);
  assert.equal(legacy.serviceError, message);
  assert.equal(clearLegacyOralSyncError(cleared), cleared);
  for (const serviceError of [message, '视频生成服务暂不可用，请稍后重试。']) {
    const action = { rows, serviceError, serviceErrorSource: 'action' };
    assert.equal(clearLegacyOralSyncError(action), action);
  }
  const other = { rows, serviceError: '上传素材失败，请重试。' };
  assert.equal(clearLegacyOralSyncError(other), other);
});

test('legacy script and mixcut sync conflicts are cleared without hiding explicit failures', () => {
  for (const serviceError of ['脚本版本早于服务端记录，请刷新当前任务。', '混剪配置版本早于服务端记录，请刷新当前任务。']) {
    const run = { serviceError, rows: {}, jobs: [{ id: 'completed' }] };
    const cleared = clearLegacyOralSyncError(run);
    assert.equal(cleared.serviceError, undefined);
    assert.equal(cleared.jobs, run.jobs);
    assert.equal(cleared.rows, run.rows);
    const action = { ...run, serviceErrorSource: 'action' };
    assert.equal(clearLegacyOralSyncError(action), action);
    if (serviceError.startsWith('脚本版本')) assert.equal(clearLegacyOralSyncError(action, true).serviceError, undefined);
    else assert.equal(clearLegacyOralSyncError(action), action);
  }
});

async function fixture(quantity = 2) {
  const row = { id: 'talk', date: '2026-12-10', contentType: '数字人口播', quantity, theme: 'LS8 出行', sellingPoints: '座舱空间' };
  const task = ensureDailyTask(undefined, { row });
  let nodes = confirmProductionTasks(task.state.nodes, task.runId);
  const adapters = createProductionAdapters({ delayMs: 0 });
  for (const node of nodes.filter(item => item.production?.role === 'script')) {
    nodes = markScriptRunning(nodes, node.id, node.id);
    let current = nodes.find(item => item.id === node.id);
    nodes = applyScriptGeneration(nodes, node.id, { ...await adapters.skills.generate({ task: node.production.task }),
      attemptId: node.id, inputRevision: current.production.revision });
    current = nodes.find(item => item.id === node.id);
    nodes = applyScriptCheck(nodes, node.id, { attemptId: node.id, inputRevision: current.production.revision,
      result: await adapters.quality.checkScript({ task: current.production.task, body: current.content, revision: current.production.revision }) });
  }
  nodes = approveProductionScripts(nodes, task.runId);
  const approved = collectApprovedScripts(nodes);
  let run = setHumanSelection(reconcileOralRun(undefined, approved), Array.from({ length:quantity }, (_, index) => index % 2 ? 'person-sport' : 'person-casual'), approved, quantity);
  for (const entry of approved) {
    const row = run.rows[entry.script.id];
    const audio = await adapters.audio.generate({ script: entry.script, row });
    const check = await adapters.quality.checkAudio({ audio, row });
    run = approveOralAudio(setOralAudio(run, entry.script.id, { ...audio, check }), entry.script.id);
  }
  return { nodes, run, scheduleId: task.runId, approved };
}

test('configuration exports current approved rows but one revocation blocks new batch submissions', async () => {
  const { nodes, run, scheduleId } = await fixture();
  assert.equal(productionCandidates(nodes, scheduleId, run).length, 2);
  const target = nodes.find(item => item.production?.role === 'script');
  const changed = normalizeProductionEdits(nodes, nodes.map(node => node.id === target.id ? { ...node, content: node.content + '\n新增正文' } : node));
  assert.equal(productionConfig('p', scheduleId, changed, run).rows.length, 1);
  assert.equal(productionCandidates(changed, scheduleId, run).length, 0);
});

test('completed and failed submissions are not resubmitted; new configuration can create history', async () => {
  const { nodes, run, scheduleId, approved } = await fixture();
  const row = run.rows[approved[0].script.id];
  const job = { id: 'job', strategy: 'separate', createdAt: 1, rows: [{ scriptId: row.scriptId, status: 'failed',
    snapshot: { scriptRevision: row.scriptRevision, configRevision: row.configRevision } }] };
  const submitted = mergeProductionJob(run, job);
  assert.equal(productionCandidates(nodes, scheduleId, submitted).length, 1);
  const changed = { ...submitted, rows: { ...submitted.rows, [row.scriptId]: { ...row, configRevision: row.configRevision + 1 } } };
  assert.equal(productionCandidates(nodes, scheduleId, changed).length, 2);
  assert.equal(changed.jobs[0], job);
});

test('a missing scene blocks only its own row and restoring it makes that row executable again', async () => {
  const { nodes, run, scheduleId, approved } = await fixture();
  const id = approved[0].script.id, scene = run.rows[id].assets.scene;
  const missing = updateOralAsset(run, id, 'scene', { ...scene, status: 'missing', src: '', ignored: false });
  assert.deepEqual(productionCandidates(nodes, scheduleId, missing).map(row => row.scriptId), [approved[1].script.id]);
  const ignored = { ...run, rows: { ...run.rows, [id]: { ...run.rows[id], assets: {
    ...run.rows[id].assets, scene: { ...scene, ignored: true } } } } };
  assert.deepEqual(productionCandidates(nodes, scheduleId, ignored).map(row => row.scriptId), [approved[1].script.id]);
  const restored = updateOralAsset(missing, id, 'scene', scene);
  assert.equal(productionCandidates(nodes, scheduleId, restored).length, 2);
  assert.equal(restored.rows[approved[1].script.id], run.rows[approved[1].script.id]);
});

test('submission requires a human per script and always prepares audio first', async () => {
  const { nodes, run, scheduleId, approved } = await fixture();
  assert.equal(productionCandidates(nodes, scheduleId, { ...run, selectedHumanIds: ['person-casual'] }).length, 0);
  assert.equal(productionCandidates(nodes, scheduleId, { ...run, selectedHumanIds: ['person-casual', 'person-sport', 'person-moto'] }).length, 0);
  const noAudio = { ...run, rows: Object.fromEntries(Object.entries(run.rows).map(([id, row]) => [id, { ...row, audio: undefined }])) };
  const legacy = { ...setOralStrategy(noAudio, 'combined'), keyframeReview: true };
  assert.equal(productionCandidates(nodes, scheduleId, legacy).length, 0);
  const config = productionConfig('p', scheduleId, nodes, legacy);
  assert.equal(config.strategy, 'separate');
  assert.equal(config.keyframeReview, false);
  assert.ok(config.rows.every(row => row.confirmedRevision === undefined));
  const partial = normalizeProductionEdits(nodes, nodes.map(node => node.id === approved[0].script.id ? { ...node, content: node.content + '\n修改' } : node));
  assert.equal(productionCandidates(partial, scheduleId, { ...run, selectedHumanIds: ['person-sport'] }).length, 0);
});
test('two scripts can submit the same human while their audio remains independently approved', async () => {
  const { nodes, run, scheduleId, approved } = await fixture();
  let repeated = setHumanSelection(run, ['person-casual', 'person-casual'], approved, 2);
  assert.equal(productionCandidates(nodes, scheduleId, repeated).length, 1); // Changed row needs new audio.
  const entry = approved[1], row = repeated.rows[entry.script.id];
  const adapters = createProductionAdapters({ delayMs: 0 });
  const audio = await adapters.audio.generate({ script: entry.script, row });
  const check = await adapters.quality.checkAudio({ audio, row });
  repeated = approveOralAudio(setOralAudio(repeated, entry.script.id, { ...audio, check }), entry.script.id);
  const candidates = productionCandidates(nodes, scheduleId, repeated);
  assert.equal(candidates.length, 2);
  assert.deepEqual(candidates.map(item => item.humanId), ['person-casual', 'person-casual']);
  assert.notEqual(candidates[0].scriptId, candidates[1].scriptId);
});

test('generation recovers asset conflicts once and stops when the active configuration changes', async t => {
  const { nodes, run, scheduleId } = await fixture();
  const payload = productionConfig('p', scheduleId, nodes, run), original = structuredClone(payload);
  const oldFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = oldFetch; });
  const requests = [];
  globalThis.fetch = async (path, options) => {
    const input = JSON.parse(options.body); requests.push(input);
    return input.rebaseToken ? new Response(JSON.stringify({ configToken:'renewed',
      configRevisions:Object.fromEntries(input.rows.map(row => [row.scriptId, row.configRevision + 3])) }))
      : new Response(JSON.stringify({ message:'配置冲突', conflict:{ kind:'oral-assets', configToken:'current' } }), { status:409 });
  };
  const result = await registerConfirmedProductionConfig(payload);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].rebaseToken, 'current');
  assert.equal(result.configToken, 'renewed');
  assert.deepEqual(payload, original);
  for (const [index, row] of result.payload.rows.entries()) {
    assert.equal(row.configRevision, payload.rows[index].configRevision + 3);
    assert.deepEqual(row.assets, payload.rows[index].assets);
    assert.deepEqual(row.audio, payload.rows[index].audio);
    assert.equal(row.confirmedRevision, undefined);
  }
  requests.length = 0;
  await assert.rejects(registerConfirmedProductionConfig(payload, () => false), { statusCode:409 });
  assert.equal(requests.length, 1);
  globalThis.fetch = async () => new Response(JSON.stringify({ message:'脚本过期' }), { status:409 });
  await assert.rejects(registerConfirmedProductionConfig(payload), /脚本过期/);
});

test('late polling cannot replace a newer review and unchanged polls retain identity', () => {
  const job = { id: 'job', updatedAt: '2026-12-10T10:00:00Z', createdAt: '2026-12-10T09:00:00Z', rows: [{ review: { decision: 'approved' } }] };
  const run = { jobs: [job], archived: { media: { id: 'media' } } };
  assert.equal(mergeProductionJob(run, { ...job, updatedAt: '2026-12-10T09:59:00Z', rows: [] }), run);
  assert.equal(mergeProductionJob(run, structuredClone(job)), run);
  const next = mergeProductionJob(run, { ...job, updatedAt: '2026-12-10T10:01:00Z' });
  assert.equal(next.archived, run.archived);
  assert.equal(next.jobs.length, 1);
});

test('editing group five preserves or recovers the other four outputs and only submits the changed group', async () => {
  const { nodes, run, scheduleId, approved } = await fixture(5);
  const old = { id:'all-five', strategy:'separate', createdAt:'2026-12-12T12:00:00Z', rows:approved.map(entry => ({
    scriptId:entry.script.id, status:'completed', snapshot:{ ...structuredClone(run.rows[entry.script.id]), task:entry.task }, result:{ src:'/old.mp4' } })) };
  const last = approved[4].script.id;
  const changed = updateOralAsset({ ...run, jobs:[old] }, last, 'scene', { ...run.rows[last].assets.scene, name:'新场景' });
  assert.equal(oralGenerationOutputs(changed).length, 4);
  assert.deepEqual(productionCandidates(nodes, scheduleId, changed).map(row => row.scriptId), [last]);
  const next = { id:'fifth-only', strategy:'separate', createdAt:'2026-12-12T12:02:00Z', rows:[{
    scriptId:last, status:'completed', snapshot:{ ...structuredClone(changed.rows[last]), task:approved[4].task }, result:{ src:'/new.mp4' } }] };
  const recovered = mergeProductionJob({ ...changed, jobs:[next], resetAt:'2026-12-12T12:01:00Z', ignoredJobIds:[old.id] }, old);
  const state = oralGenerationState(recovered, false, 5);
  assert.equal(state.outputs.length, 5);
  assert.equal(state.title, '已完成');
  assert.equal(state.missingCount, 0);
  assert.equal(state.outputs[4].job.id, next.id);
  assert.equal(productionCandidates(nodes, scheduleId, recovered).length, 0);
  const incomplete = oralGenerationState({ ...changed, jobs:[next] }, false, 5);
  assert.equal(incomplete.title, '待生成剩余视频');
  assert.equal(incomplete.missingCount, 4);
  const reset = { ...changed, jobs:[], resetAt:'2026-12-12T12:01:00Z', ignoredJobIds:[old.id],
    rows:Object.fromEntries(Object.entries(changed.rows).map(([id, row]) => [id, { ...row, configRevision:row.configRevision + 1 }])) };
  assert.equal(mergeProductionJob(reset, old), reset);
});

test('script conflicts recover through the real registry and atomically persist matching local revisions', async t => {
  const { openProductionJobs } = await import('./production-jobs.mjs');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const root = await mkdtemp(join(tmpdir(), 'oral-sync-'));
  const oldFetch = globalThis.fetch;
  t.after(async () => { globalThis.fetch = oldFetch; await rm(root, { recursive:true, force:true }); });
  const jobs = await openProductionJobs({ root });
  const { nodes, run, scheduleId } = await fixture();
  const payload = productionConfig('p', scheduleId, nodes, run);
  const newer = structuredClone(payload);
  newer.nodes = normalizeProductionEdits(newer.nodes, newer.nodes.map(node => node.production?.role === 'script'
    ? { ...node, content:node.content + ' 新版本' } : node));
  newer.rows = [];
  await jobs.sync('owner', newer);
  const requests = [];
  globalThis.fetch = async (path, options) => {
    const input = JSON.parse(options.body); requests.push(input);
    try { return new Response(JSON.stringify(await jobs.sync('owner', input))); }
    catch (error) { return new Response(JSON.stringify({ message:error.message, conflict:error.conflict }), { status:error.statusCode }); }
  };
  const registered = await registerConfirmedProductionConfig(payload);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].restoreScripts, true);
  const daily = { nodes, oral:{ [scheduleId]:run }, graphic:{ preserved:true } };
  const synced = applyRegisteredOralConfig(daily, scheduleId, payload, registered.payload);
  assert.equal(synced.graphic, daily.graphic);
  assert.equal(synced.oral[scheduleId].jobs, run.jobs);
  assert.equal(synced.oral[scheduleId].serviceError, undefined);
  for (const row of registered.payload.rows) {
    const node = synced.nodes.find(node => node.production?.scriptId === row.scriptId);
    assert.equal(node.production.revision, row.scriptRevision);
    assert.equal(synced.oral[scheduleId].rows[row.scriptId].audio.scriptRevision, row.scriptRevision);
  }
  const job = await jobs.create('owner', { ...productionConfig('p', scheduleId, synced.nodes, synced.oral[scheduleId]),
    configToken:registered.configToken });
  assert.equal(job.rows.length, payload.rows.length);
  const edited = { ...daily, nodes:normalizeProductionEdits(nodes, nodes.map(node => node.production?.role === 'script'
    ? { ...node, content:node.content + ' 本地编辑' } : node)) };
  assert.equal(applyRegisteredOralConfig(edited, scheduleId, payload, registered.payload), edited);
});

test('regenerate action posts a single row and merges its new job without replacing prior downloads', async t => {
  const oldFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = oldFetch; });
  const previous = { id:'original', createdAt:'2026-12-10T10:00:00Z', rows:[{ id:'row', result:{ src:'/original.mp4' } }] };
  const job = { id:'regenerated', createdAt:'2026-12-10T10:01:00Z', rows:[{ id:'row', status:'queued', previousResult:previous.rows[0].result }] };
  globalThis.fetch = async (path, options) => {
    assert.equal(path, 'api/production-jobs/job%2Fencoded/regenerate');
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'same-origin');
    assert.deepEqual(JSON.parse(options.body), { rowId:'row' });
    return new Response(JSON.stringify(job));
  };
  const result = await productionJobAction('regenerate', 'job/encoded', 'row');
  const run = mergeProductionJob({ jobs:[previous] }, result);
  assert.deepEqual(run.jobs, [job, previous]);
  assert.equal(run.jobs[0].rows[0].result, undefined);
  assert.equal(run.jobs[0].rows[0].previousResult.src, '/original.mp4');
});

test('mixed timelines reference durable project clips using the existing editor reference keys', () => {
  const row = { result: { assetId: 'final', timeline: { version: 1, items: [
    { clipId: 'opening', duration: 3, ref: { source: 'production', id: 'old-human' } },
    { clipId: 'product', duration: 4, ref: { source: 'demo', id: 'old-broll' } },
    { clipId: 'closing', duration: 2, ref: { source: 'production', id: 'old-human' } },
  ] } } };
  const timeline = productionTimeline({ projectId: 'canvas' }, row);
  assert.deepEqual(timeline.items.map(item => item.ref.id), ['final-human', 'final-broll', 'final-human']);
  assert.equal(timeline.items[1].key, JSON.stringify(['project', 'canvas', 'final-broll']));
  assert.equal(timeline.items.reduce((sum, item) => sum + item.duration, 0), 9);
  assert.equal(row.result.timeline.items[0].ref.source, 'production');
});
