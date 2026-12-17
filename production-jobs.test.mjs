import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openProductionJobs } from './production-jobs.mjs';
import { renderOralDemo } from './production-oral-demo.mjs';
import { ORAL_DEMO } from './im-canvas-oral-demo.js';
import { productionSource, prepareProductionFrames, renderProductionVideo } from './production-render.mjs';
import { ensureDailyTask, confirmProductionTasks, markScriptRunning, applyScriptGeneration, applyScriptCheck,
  approveProductionScripts, collectApprovedScripts, normalizeProductionEdits } from './im-canvas-production-workflow.js';
import { DIGITAL_HUMANS, ORAL_VOICES, reconcileOralRun, setHumanSelection, oralGenerationOutputs } from './im-canvas-production-assets.js';
import { createFeishuRoutes } from './feishu-http.mjs';
import { createProductionRoutes } from './production-http.mjs';
import { Readable } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const clone = value => JSON.parse(JSON.stringify(value));
function fixture(quantity = 2, strategy = 'separate') {
  const ensured = ensureDailyTask(undefined, { row:{ id:'oral', date:'2026-12-10', contentType:'数字人口播', quantity, theme:'LS8 周末出行', sellingPoints:'座舱空间' } });
  let nodes = confirmProductionTasks(ensured.state.nodes, ensured.runId);
  for (const node of nodes.filter(node => node.production?.role === 'script')) {
    const id = node.id, attemptId = id + '-a', revision = node.production.revision;
    nodes = markScriptRunning(nodes, id, attemptId);
    nodes = applyScriptGeneration(nodes, id, { attemptId, inputRevision:revision, body:'【开场】LS8 周末出行【卖点讲解】座舱空间【收尾】欢迎到店', skillKey:'mock' });
    nodes = applyScriptCheck(nodes, id, { attemptId, inputRevision:revision + 1, result:{ passed:true, mode:'mock', issues:[] } });
    nodes = approveProductionScripts(nodes, ensured.runId, [id]);
  }
  const approved = collectApprovedScripts(nodes);
  let run = setHumanSelection(reconcileOralRun(undefined, approved), DIGITAL_HUMANS.slice(0, quantity).map(human => human.id), approved, quantity);
  const rows = Object.values(run.rows);
  if (strategy === 'separate') for (const row of rows) row.audio = { id:'sample-' + row.scriptId, src:ORAL_VOICES.find(voice => voice.id === row.voiceId).src,
    scriptRevision:row.scriptRevision, humanId:row.humanId, voiceId:row.voiceId, check:{ passed:true, mode:'mock' }, approvedAt:new Date().toISOString() };
  return { projectId:'project', scheduleId:ensured.runId, nodes, rows, strategy, keyframeReview:false };
}
async function setup(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'im-production-'));
  t.after(() => rm(root, { recursive:true, force:true }));
  return { root, jobs:await openProductionJobs({ root, ...options }) };
}
async function submit(jobs, input, selectedScriptIds) {
  const { configToken } = await jobs.sync('owner', input);
  return jobs.create('owner', { ...input, configToken, ...(selectedScriptIds && { selectedScriptIds }) });
}
const fakeProviders = () => ({ prepare:async () => ({ file:'keyframe.jpg' }), render:async () => ({ file:'final.mp4', duration:9, timeline:{ items:[] } }) });
async function assertPortraitMedia(path) {
  const { stdout } = await promisify(execFile)('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,sample_aspect_ratio', '-of', 'json', path]);
  const video = JSON.parse(stdout).streams[0];
  assert.ok(video.width > 0 && video.height > 0);
  assert.equal(video.width * 16, video.height * 9, 'encoded media must be portrait 9:16');
  assert.equal(video.sample_aspect_ratio, '1:1');
}

test('oral demo simulates one second of generation without shortening the video', async t => {
  const root = await mkdtemp(join(tmpdir(), 'oral-demo-'));
  t.after(() => rm(root, { recursive:true, force:true }));
  await mkdir(join(root, 'assets/oral-demo'), { recursive:true });
  await writeFile(join(root, ORAL_DEMO.src), 'fixture');
  t.mock.timers.enable({ apis:['setTimeout'] });
  let start, progress;
  const started = new Promise(resolve => { start = resolve; });
  const pending = renderOralDemo(root, {}, { root, assetId:'test', onProgress:value => { progress = value; start(); } });
  await Promise.race([started, pending]);
  for (let i = 0; i < 9; i++) t.mock.timers.tick(100);
  t.mock.timers.tick(99);
  assert.ok(progress > 0 && progress < 100);
  t.mock.timers.tick(1);
  assert.equal(progress, 100);
  const result = await pending;
  assert.equal(result.duration, ORAL_DEMO.duration);
  assert.equal(result.timeline.items[0].end, ORAL_DEMO.duration);
});

test('progress updates are visible to polling without writing a queue snapshot per callback', async t => {
  let report, release, started;
  const ready = new Promise(resolve => { started = resolve; });
  const done = new Promise(resolve => { release = resolve; });
  const { jobs, root } = await setup(t, { providers:{ ...fakeProviders(), render:async (dir, row, options) => {
    report = options.onProgress;
    started();
    await done;
    return { file:'final.mp4', duration:9 };
  } } });
  const job = await submit(jobs, fixture(1));
  const running = jobs.tick();
  try {
    await Promise.race([ready, running]);
    const saved = () => readFile(join(root, 'production-jobs.json'), 'utf8');
    const before = await saved();
    report(77); report(60);
    assert.equal(jobs.detail('owner', job.id).progress, 77);
    report(100);
    assert.equal(jobs.detail('owner', job.id).progress, 99);
    assert.equal(await saved(), before);
  } finally { release(); await running; }
  assert.equal(jobs.detail('owner', job.id).progress, 100);
  const restored = await openProductionJobs({ root });
  assert.equal(restored.detail('owner', job.id).progress, 100);
});

test('execution gate rechecks approvals, both strategies and mandatory assets', async t => {
  const { jobs } = await setup(t, { providers:fakeProviders() });
  const input = fixture();
  const rowId = input.rows[0].scriptId;
  const invalid = clone(input); invalid.rows[0].assets.broll.ignored = true;
  const withoutBroll = await submit(jobs, invalid, [rowId]);
  assert.equal(withoutBroll.rows.length, 1);
  const ignoredScene = clone(input); ignoredScene.projectId = 'ignored-scene'; ignoredScene.rows[0].assets.scene.ignored = true;
  await assert.rejects(submit(jobs, ignoredScene, [rowId]), /场景/);
  const separate = fixture(2, 'separate'); separate.projectId = 'invalid-separate'; delete separate.rows[0].audio.approvedAt;
  separate.rows[0].configRevision += 1;
  await assert.rejects(submit(jobs, separate, [rowId]), /试听并确认/);
  const unapproved = fixture(); unapproved.projectId = 'unapproved'; unapproved.nodes = unapproved.nodes.map(node => node.production?.role === 'script' ? { ...node, production:{ ...node.production, approvedRevision:undefined } } : node);
  unapproved.rows = [];
  const { configToken } = await jobs.sync('owner', unapproved);
  await assert.rejects(jobs.create('owner', { ...unapproved, configToken }), /没有可执行/);
  // Independent projects can run their valid strategies without sharing a gate.
  const validSeparate = fixture(1, 'separate'); validSeparate.projectId = 'separate';
  const job = await submit(jobs, validSeparate);
  assert.equal(job.rows.length, 1); assert.equal(job.strategy, 'separate');
  const legacyCombined = fixture(1, 'combined'); legacyCombined.projectId = 'legacy-combined';
  assert.equal((await submit(jobs, legacyCombined)).strategy, 'combined');
});

test('shared validation accepts all eleven public human and voice bindings with independent audio', async t => {
  const { jobs } = await setup(t, { providers:fakeProviders() });
  const input = fixture(11);
  assert.equal(new Set(input.rows.map(row => row.humanId)).size, 11);
  const registered = await jobs.sync('owner', input);
  assert.deepEqual(registered.issues, []);
  const job = await jobs.create('owner', { ...input, configToken:registered.configToken });
  assert.equal(job.rows.length, 11);
  assert.equal(job.strategy, 'separate');
  assert.equal(job.keyframeReview, false);
});
test('execution accepts the same public human for multiple scripts', async t => {
  const { jobs } = await setup(t, { providers:fakeProviders() });
  const input = fixture(2);
  const human = input.rows[0];
  input.rows[1] = { ...input.rows[1], humanId:human.humanId, voiceId:human.voiceId,
    assets:{ ...input.rows[1].assets, human:clone(human.assets.human) },
    audio:{ ...input.rows[1].audio, humanId:human.humanId, voiceId:human.voiceId, src:human.audio.src } };
  const job = await submit(jobs, input);
  assert.equal(job.rows.length, 2);
  assert.deepEqual(job.rows.map(row => row.snapshot.humanId), [human.humanId, human.humanId]);
});

test('stale token and stale re-registration cannot revive older script/config revisions', async t => {
  const { jobs } = await setup(t);
  const input = fixture(1);
  const old = await jobs.sync('owner', input);
  const changed = clone(input); changed.rows[0].configRevision++;
  changed.rows[0].assets.scene.name += '（更新）';
  await jobs.sync('owner', changed);
  await assert.rejects(jobs.create('owner', { ...input, ...old }), { statusCode:409 });
  await assert.rejects(jobs.sync('owner', input), /配置版本/);
  const newer = clone(changed);
  newer.nodes = normalizeProductionEdits(newer.nodes, newer.nodes.map(node => node.production?.role === 'script' ? { ...node, content:node.content + ' 修改' } : node));
  newer.rows = [];
  await jobs.sync('owner', newer);
  await assert.rejects(jobs.sync('owner', changed), /脚本版本/);
});

test('explicit confirmation renews restored assets while retaining script and concurrent-update gates', async t => {
  const { jobs } = await setup(t, { providers:fakeProviders() });
  const restored = fixture(1), newer = clone(restored);
  newer.rows[0].configRevision += 4;
  newer.rows[0].assets.scene.name += ' 更新';
  const registered = await jobs.sync('owner', newer);
  let conflict;
  await assert.rejects(jobs.sync('owner', restored), error => {
    conflict = error.conflict;
    return error.statusCode === 409 && conflict.kind === 'oral-assets';
  });
  assert.equal(conflict.configToken, registered.configToken);
  await assert.rejects(jobs.sync('other', { ...restored, rebaseToken:conflict.configToken }), { statusCode:409 });
  const renewed = await jobs.sync('owner', { ...restored, rebaseToken:conflict.configToken });
  const current = clone(restored);
  current.rows[0].configRevision = renewed.configRevisions[restored.rows[0].scriptId];
  assert.equal(current.rows[0].configRevision, newer.rows[0].configRevision + 1);
  const job = await jobs.create('owner', { ...current, configToken:renewed.configToken });
  assert.equal(job.rows[0].snapshot.configRevision, current.rows[0].configRevision);
  assert.deepEqual(job.rows[0].snapshot.assets, restored.rows[0].assets);
  await assert.rejects(jobs.sync('owner', { ...restored, rebaseToken:conflict.configToken }), { statusCode:409 });
  await assert.rejects(jobs.sync('owner', restored), { statusCode:409 });
  const changedScript = clone(current);
  changedScript.nodes = normalizeProductionEdits(changedScript.nodes, changedScript.nodes.map(node => node.production?.role === 'script'
    ? { ...node, content:node.content + ' 新脚本' } : node));
  changedScript.rows = [];
  const latest = await jobs.sync('owner', changedScript);
  await assert.rejects(jobs.sync('owner', { ...current, rebaseToken:latest.configToken }), /脚本版本/);
});

test('confirmed script restoration rebases checked content and its audio, rejects concurrent changes and keeps frozen jobs', async t => {
  const { jobs } = await setup(t, { providers:fakeProviders() });
  const restored = fixture(1), newer = clone(restored);
  for (const node of newer.nodes.filter(node => node.production?.role === 'script')) {
    node.production.revision += 4;
    node.production.approvedRevision = node.production.revision;
    node.production.check.inputRevision = node.production.revision;
    node.content += ' 服务端较新文案';
  }
  // A background registration can record newer work before it is approved.
  newer.rows = [];
  const registered = await jobs.sync('owner', newer);
  let conflict;
  await assert.rejects(jobs.sync('owner', restored), error => {
    conflict = error.conflict;
    return error.statusCode === 409 && conflict.kind === 'oral-scripts';
  });
  assert.equal(conflict.configToken, registered.configToken);
  await assert.rejects(jobs.sync('owner', { ...restored, restoreScripts:true }), { statusCode:409 });
  const unchecked = clone(restored);
  unchecked.nodes.find(node => node.production?.role === 'script').production.check.passed = false;
  await assert.rejects(jobs.sync('owner', { ...unchecked, rebaseToken:registered.configToken, restoreScripts:true }), { statusCode:409 });
  const renewed = await jobs.sync('owner', { ...restored, rebaseToken:registered.configToken, restoreScripts:true });
  const resolved = renewed.resolvedConfig, row = resolved.rows[0];
  const node = resolved.nodes.find(node => node.production?.scriptId === row.scriptId);
  assert.equal(row.scriptRevision, restored.rows[0].scriptRevision + 5);
  assert.equal(row.audio.scriptRevision, row.scriptRevision);
  assert.equal(node.production.check.inputRevision, row.scriptRevision);
  assert.equal(node.production.approvedRevision, row.scriptRevision);
  assert.equal(node.content, restored.nodes.find(item => item.id === node.id).content);
  assert.deepEqual(row.assets, restored.rows[0].assets);
  const job = await jobs.create('owner', { ...resolved, configToken:renewed.configToken });
  assert.equal(job.rows[0].snapshot.scriptRevision, row.scriptRevision);
  await assert.rejects(jobs.sync('owner', { ...restored, rebaseToken:registered.configToken, restoreScripts:true }), { statusCode:409 });
  assert.equal(jobs.detail('owner', job.id).rows[0].snapshot.scriptRevision, row.scriptRevision);
});

test('partial submissions do not wait for problem items and overlapping submissions deduplicate rows', async t => {
  const { jobs } = await setup(t, { providers:fakeProviders() });
  const input = fixture();
  const originalScene = clone(input.rows[1].assets.scene);
  input.rows[1].assets.scene = { ...originalScene, src: '', status: 'missing', ignored: false };
  await assert.rejects(submit(jobs, input, [input.rows[1].scriptId]), /场景/);
  const [first, second] = await Promise.all([submit(jobs, input, [input.rows[0].scriptId]), submit(jobs, input, [input.rows[0].scriptId])]);
  assert.equal(first.id, second.id); assert.equal(first.rows.length, 1);
  const confirmed = clone(input); confirmed.rows[0].confirmedRevision = confirmed.rows[0].configRevision; confirmed.rows[0].confirmedAt = new Date().toISOString();
  const afterConfirmation = await submit(jobs, confirmed, [confirmed.rows[0].scriptId]);
  assert.equal(afterConfirmation.id, first.id);
  const fixed = clone(input); fixed.rows[1].configRevision++; fixed.rows[1].assets.scene = originalScene;
  const next = await submit(jobs, fixed, fixed.rows.map(row => row.scriptId));
  assert.equal(next.rows.length, 1); assert.equal(next.rows[0].scriptId, fixed.rows[1].scriptId);
  assert.equal(jobs.list('owner', 'project').length, 2);
  assert.deepEqual(jobs.list('other', 'project'), []);
  assert.throws(() => jobs.detail('other', first.id), { statusCode:404 });
});

test('legacy keyframe jobs still review frames, preserve retries and retry notifications independently', async t => {
  const calls = [], notifyCalls = [];
  let failRender = true, failNotify = true;
  const providers = { ...fakeProviders(), render:async (_, snapshot) => {
    calls.push(snapshot.script.id);
    if (snapshot.task.sequence === 2 && failRender) { failRender = false; throw Error('mock render failure'); }
    return { file:'final.mp4', duration:9 };
  }, notify:async ({ key }) => { notifyCalls.push(key); if (failNotify) { failNotify = false; throw Error('mock notify failure'); } return { mode:'mock' }; } };
  const { root, jobs } = await setup(t, { providers });
  const input = fixture(); input.keyframeReview = true;
  const job = await submit(jobs, input);
  await Promise.all([jobs.tick(), jobs.tick()]);
  assert.equal(jobs.detail('owner', job.id).rows[0].status, 'awaiting-keyframes'); assert.equal(calls.length, 0);
  await jobs.keyframes('owner', job.id, job.rows[0].id);
  await jobs.tick();
  let detail = jobs.detail('owner', job.id);
  assert.equal(detail.rows[0].status, 'completed'); assert.equal(detail.rows[0].notification.status, 'failed');
  const beforeNotification = detail.updatedAt;
  await jobs.notify('owner', job.id, job.rows[0].id);
  assert.ok(jobs.detail('owner', job.id).updatedAt > beforeNotification);
  await jobs.notify('owner', job.id, job.rows[0].id);
  assert.equal(calls.length, 1); assert.equal(notifyCalls.length, 2);
  await jobs.tick(); await jobs.keyframes('owner', job.id, job.rows[1].id); await jobs.tick();
  detail = jobs.detail('owner', job.id); assert.equal(detail.rows[1].status, 'failed');
  await jobs.retry('owner', job.id); await jobs.tick();
  detail = jobs.detail('owner', job.id); assert.equal(detail.status, 'completed');
  assert.deepEqual(calls, [input.rows[0].scriptId, input.rows[1].scriptId, input.rows[1].scriptId]);
  await jobs.review('owner', job.id, { rowId:job.rows[0].id, decision:'approved' });
  const restored = await openProductionJobs({ root, providers }); await restored.tick();
  detail = restored.detail('owner', job.id);
  assert.equal(detail.rows[0].review.decision, 'approved'); assert.equal(calls.length, 3);
  assert.equal(detail.rows[0].snapshot.scriptRevision, input.rows[0].scriptRevision);
});

test('oral reviews require rejection reasons and persist for the owned generated version', async t => {
  const { root, jobs } = await setup(t, { providers:fakeProviders() });
  const job = await submit(jobs, fixture(1)), rowId = job.rows[0].id;
  await assert.rejects(jobs.review('owner', job.id, { rowId, decision:'approved' }), { statusCode:409 });
  await jobs.tick();
  assert.equal(jobs.detail('owner', job.id).rows[0].review, undefined);
  for (const decision of ['pending', 'rejected', 'returned', 'passed'])
    await assert.rejects(jobs.review('owner', job.id, { rowId, decision }), { statusCode:400 });
  for (const reason of ['   \n ', null, 123])
    await assert.rejects(jobs.review('owner', job.id, { rowId, decision:'rejected', reason }), /请填写不通过原因/);
  await assert.rejects(jobs.review('other', job.id, { rowId, decision:'rejected', reason:'修改字幕' }), { statusCode:404 });
  const rejected = await jobs.review('owner', job.id, { rowId, decision:'rejected', reason:'  字幕需要修改\n' });
  assert.equal(rejected.rows[0].review.decision, 'rejected');
  assert.equal(rejected.rows[0].review.reason, '字幕需要修改');
  assert.equal(rejected.rows[0].review.resultAssetId, rejected.rows[0].result.assetId);
  assert.ok(rejected.rows[0].review.at);
  assert.deepEqual(await jobs.review('owner', job.id, { rowId, decision:'rejected', reason:'字幕需要修改' }), rejected);
  const rejectedRestored = await openProductionJobs({ root, providers:fakeProviders() });
  assert.deepEqual(rejectedRestored.detail('owner', job.id).rows[0].review, rejected.rows[0].review);
  await assert.rejects(jobs.review('other', job.id, { rowId, decision:'approved' }), { statusCode:404 });
  const approved = await jobs.review('owner', job.id, { rowId, decision:'approved' });
  assert.equal(approved.rows[0].review.decision, 'approved');
  assert.equal(approved.rows[0].review.resultAssetId, approved.rows[0].result.assetId);
  assert.ok(approved.rows[0].review.at);
  assert.equal(approved.rows[0].review.submissionId, undefined);
  assert.equal(approved.rows[0].review.reason, undefined);
  assert.deepEqual(await jobs.review('owner', job.id, { rowId, decision:'approved' }), approved);
  const restored = await openProductionJobs({ root, providers:fakeProviders() });
  await restored.tick();
  assert.deepEqual(restored.detail('owner', job.id).rows[0].review, approved.rows[0].review);
  const regenerated = await restored.regenerate('owner', job.id, rowId);
  assert.equal(regenerated.rows[0].review, undefined);
  assert.deepEqual(restored.detail('owner', job.id).rows[0].review, approved.rows[0].review);
});

test('legacy oral reviews stay unconfirmed until the owner approves, without invoking review providers', async t => {
  let calls = 0;
  const providers = { ...fakeProviders(), reviewOral:async () => { calls++; return { decision:'approved' }; } };
  const { root, jobs } = await setup(t, { providers });
  const job = await submit(jobs, fixture(1)), rowId = job.rows[0].id;
  await jobs.tick();
  const file = join(root, 'production-jobs.json'), stored = JSON.parse(await readFile(file, 'utf8'));
  for (const review of [{ decision:'pending', submittedAt:'old', submissionId:'old' },
    { decision:'rejected', reason:'old rejection' }, { decision:'returned' }, { error:'old provider error' }]) {
    stored.jobs[0].rows[0].review = review;
    await writeFile(file, JSON.stringify(stored));
    const restored = await openProductionJobs({ root, providers });
    await restored.tick();
    assert.deepEqual(restored.detail('owner', job.id).rows[0].review, review);
    const approved = await restored.review('owner', job.id, { rowId, decision:'approved' });
    assert.equal(approved.rows[0].review.decision, 'approved');
    assert.equal(approved.rows[0].review.reason, undefined);
    assert.equal(approved.rows[0].review.error, undefined);
  }
  assert.equal(calls, 0);
});

test('oral downloads include the selected completed versions with owner and selection validation', async t => {
  const { jobs } = await setup(t, { providers:{ ...fakeProviders(), render:async (dir, snapshot) => {
    await writeFile(join(dir, 'final.mp4'), 'video-for-' + snapshot.script.id);
    return { file:'final.mp4', duration:9, timeline:{ items:[] } };
  } } });
  const job = await submit(jobs, fixture(2)), rowIds = job.rows.map(row => row.id);
  await assert.rejects(jobs.download('owner', job.id, { rowIds }), { statusCode:409 });
  await jobs.tick(); await jobs.tick();
  const selected = await jobs.download('owner', job.id, { rowIds });
  assert.equal(selected.manifest.kind, 'oral');
  assert.deepEqual(selected.manifest.rows.map(row => row.rowId), rowIds);
  assert.equal(selected.entries.filter(entry => entry.path).length, 2);
  assert.match(selected.filename, /selected\.zip$/u);
  assert.equal(await readFile(selected.entries[0].path, 'utf8'), 'video-for-' + job.rows[0].scriptId);
  await assert.rejects(jobs.download('other', job.id, { rowIds }), { statusCode:404 });
  await assert.rejects(jobs.download('owner', job.id, { rowIds:[rowIds[0], rowIds[0]] }), { statusCode:400 });
  await assert.rejects(jobs.download('owner', job.id, { rowIds:['unknown-row'] }), { statusCode:404 });
  await assert.rejects(jobs.download('owner', job.id, { rowIds:[] }), { statusCode:400 });
  await assert.rejects(jobs.download('owner', job.id), /至少一条/u);
  await jobs.review('owner', job.id, { rowId:rowIds[0], decision:'approved' });
  const approved = await jobs.download('owner', job.id);
  assert.deepEqual(approved.manifest.rows.map(row => row.rowId), [rowIds[0]]);
  const regenerated = await jobs.regenerate('owner', job.id, rowIds[0]);
  await assert.rejects(jobs.download('owner', regenerated.id, { rowIds:[rowIds[0]] }), { statusCode:409 });
  assert.equal(await readFile(approved.entries[0].path, 'utf8'), 'video-for-' + job.rows[0].scriptId);
});

test('restart recovers in-flight jobs and keeps successful outputs plus notification dedup records', async t => {
  const { root, jobs } = await setup(t, { providers:fakeProviders() });
  const job = await submit(jobs, fixture()); await jobs.tick();
  const file = join(root, 'production-jobs.json');
  const state = JSON.parse(await readFile(file, 'utf8')); state.jobs[0].rows[1].status = 'rendering';
  await writeFile(file, JSON.stringify(state));
  let renders = 0, notifications = 0;
  const restored = await openProductionJobs({ root, providers:{ ...fakeProviders(), render:async () => { renders++; return { file:'final.mp4' }; }, notify:async () => { notifications++; return { mode:'mock' }; } } });
  await restored.tick();
  assert.equal(restored.detail('owner', job.id).status, 'completed'); assert.equal(renders, 1); assert.equal(notifications, 1);
});

test('single regeneration uses a new output directory and keeps the original download plus other scripts', async t => {
  const rendered = [];
  const providers = { ...fakeProviders(), render:async (dir, snapshot) => {
    await assert.rejects(readFile(join(dir, 'final.mp4')), { code:'ENOENT' });
    rendered.push({ dir, scriptId:snapshot.script.id });
    await writeFile(join(dir, 'final.mp4'), 'version-' + rendered.length);
    return { file:'final.mp4', duration:9 };
  } };
  const { jobs } = await setup(t, { providers, now:() => Date.parse('2026-12-10T12:00:00Z') });
  const input = fixture(), original = await submit(jobs, input);
  await jobs.tick();
  const before = jobs.detail('owner', original.id), source = before.rows[0], untouched = before.rows[1];
  const originalFile = jobs.media('owner', original.id, source.id, 'final.mp4');
  const next = await jobs.regenerate('owner', original.id, source.id);
  assert.notEqual(next.id, original.id);
  assert.ok(next.createdAt > original.createdAt);
  assert.equal(next.rows.length, 1);
  assert.equal(next.rows[0].status, 'queued');
  assert.equal(next.rows[0].result, undefined);
  assert.deepEqual(next.rows[0].snapshot, source.snapshot);
  assert.deepEqual(next.rows[0].previousResult, source.result);
  assert.notEqual(next.rows[0].executionKey, source.executionKey);
  assert.deepEqual(jobs.detail('owner', original.id), before);
  assert.equal(await readFile(originalFile, 'utf8'), 'version-1');
  const outputs = oralGenerationOutputs({ strategy:'separate', rows:Object.fromEntries(input.rows.map(row => [row.scriptId, row])), jobs:[before, next] });
  assert.equal(outputs.length, 2);
  assert.equal(outputs.find(({ row }) => row.scriptId === source.scriptId).job.id, next.id);
  await assert.rejects(jobs.regenerate('owner', original.id, source.id), { statusCode:409 });
  await jobs.tick();
  assert.equal(jobs.detail('owner', original.id).rows.find(row => row.id === untouched.id).status, 'completed');
  await jobs.tick();
  const generated = jobs.detail('owner', next.id).rows[0];
  assert.equal(generated.status, 'completed');
  assert.notEqual(generated.result.src, source.result.src);
  assert.equal(await readFile(jobs.media('owner', next.id, generated.id, 'final.mp4'), 'utf8'), 'version-3');
  assert.equal(await readFile(originalFile, 'utf8'), 'version-1');
  assert.equal(new Set(rendered.map(item => item.dir)).size, 3);
});

test('failed regeneration retains the latest successful file across further attempts and restart', async t => {
  let attempts = 0;
  const providers = { ...fakeProviders(), render:async dir => {
    if (++attempts > 1) throw Error('重新生成失败');
    await writeFile(join(dir, 'final.mp4'), 'successful-original');
    return { file:'final.mp4', duration:9 };
  } };
  const { root, jobs } = await setup(t, { providers });
  const original = await submit(jobs, fixture(1)); await jobs.tick();
  const success = jobs.detail('owner', original.id).rows[0];
  const next = await jobs.regenerate('owner', original.id, success.id); await jobs.tick();
  const failed = jobs.detail('owner', next.id).rows[0];
  assert.equal(failed.status, 'failed');
  assert.equal(failed.result, undefined);
  assert.equal(failed.previousResult.src, success.result.src);
  const restored = await openProductionJobs({ root, providers });
  const again = await restored.regenerate('owner', next.id, failed.id);
  assert.equal(again.rows[0].previousResult.src, success.result.src);
  assert.equal(again.rows[0].result, undefined);
  assert.equal(await readFile(restored.media('owner', original.id, success.id, 'final.mp4'), 'utf8'), 'successful-original');
});

test('a first failed video can regenerate without inventing a previous download', async t => {
  let attempts = 0;
  const { jobs } = await setup(t, { providers:{ ...fakeProviders(), render:async () => {
    if (++attempts === 1) throw Error('首次生成失败');
    return { file:'final.mp4', duration:9 };
  } } });
  const original = await submit(jobs, fixture(1)); await jobs.tick();
  assert.equal(jobs.detail('owner', original.id).rows[0].status, 'failed');
  const next = await jobs.regenerate('owner', original.id, original.rows[0].id);
  assert.equal(next.rows[0].previousResult, undefined);
  assert.equal(next.rows[0].result, undefined);
  await jobs.tick();
  assert.equal(jobs.detail('owner', next.id).rows[0].status, 'completed');
  assert.equal(attempts, 2);
});

test('regeneration rejects active, stale, unowned and changed configurations', async t => {
  const { jobs } = await setup(t, { providers:fakeProviders() });
  const input = fixture(1), original = await submit(jobs, input), row = original.rows[0];
  await assert.rejects(jobs.regenerate('owner', original.id, row.id), { statusCode:409 });
  await jobs.tick();
  await assert.rejects(jobs.regenerate('other', original.id, row.id), { statusCode:404 });
  await assert.rejects(jobs.regenerate('owner', original.id), { statusCode:400 });
  const next = await jobs.regenerate('owner', original.id, row.id); await jobs.tick();
  await assert.rejects(jobs.regenerate('owner', original.id, row.id), /已产生新版本/u);
  const changed = clone(input); changed.rows[0].configRevision++;
  await jobs.sync('owner', changed);
  await assert.rejects(jobs.regenerate('owner', next.id, next.rows[0].id), /配置已变化/u);
});

test('uploads persist stable owned references and source resolution rejects traversal and remote URLs', async t => {
  const { root, jobs } = await setup(t);
  const image = await readFile(fileURLToPath(new URL('./assets/covers-real/ls8-hero.jpg', import.meta.url)));
  const input = { kind:'scene', name:'上传场景.jpg', src:'data:image/jpeg;base64,' + image.toString('base64') };
  const first = await jobs.upload('owner', input), same = await jobs.upload('owner', input);
  assert.equal(first.id, same.id); assert.equal(first.ref.id, first.id); assert.ok(!first.src.startsWith('data:'));
  assert.throws(() => jobs.assetMedia('other', first.id, first.file), { statusCode:404 });
  const restored = await openProductionJobs({ root }); assert.equal((await readFile(restored.assetMedia('owner', first.id, first.file))).length, image.length);
  for (const src of ['https://example.com/media.mp4', 'file:///etc/passwd', 'assets/../../package.json', 'assets/%2e%2e/%2e%2e/etc/passwd', 'blob:unsafe']) {
    await assert.rejects(productionSource(root, src, 'bad'));
  }
});

test('oral template uploads persist owner-scoped references without changing production configuration', async t => {
  const { root, jobs } = await setup(t);
  const image = await readFile(fileURLToPath(new URL('./assets/oral-templates/截图-01.png', import.meta.url)));
  const input = { kind: 'oral-template', name: '自定义口播模版.png', src: 'data:image/png;base64,' + image.toString('base64') };
  const saved = await jobs.upload('owner', input);
  assert.equal(saved.kind, 'oral-template');
  assert.equal(saved.ref.type, 'image');
  assert.ok(saved.src.startsWith('/IM_Canvas/api/production-jobs/assets/'));
  assert.equal((await jobs.upload('owner', input)).id, saved.id);
  assert.throws(() => jobs.assetMedia('other', saved.id, saved.file), { statusCode: 404 });
  const restored = await openProductionJobs({ root });
  assert.deepEqual(await readFile(restored.assetMedia('owner', saved.id, saved.file)), image);
  await assert.rejects(jobs.upload('owner', { ...input, src: 'data:video/mp4;base64,AAAA' }), { statusCode: 400 });
  await assert.rejects(jobs.upload('owner', { ...input, src: 'data:image/gif;base64,AAAA' }), { statusCode: 400 });
  await assert.rejects(jobs.upload('owner', { ...input, src: 'data:image/png;base64,' + Buffer.alloc(12 * 1024 * 1024 + 1).toString('base64') }), { statusCode: 413 });
});

test('HTTP routes register/create/list/action/media, with same-origin local owner scope', async t => {
  const { jobs } = await setup(t, { providers:fakeProviders() });
  const route = createFeishuRoutes({ config:null, productionApi:createProductionRoutes({ jobs, serveFile:async (req, res) => { res.writeHead(206); res.end('media'); } }) });
  async function request(path, { method = 'GET', cookie = '', origin, body } = {}) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.method = method; req.headers = { host:'localhost:4175', cookie, ...(origin && { origin }), ...(body && { 'content-type':'application/json' }) };
    const headers = {}; let output = '', status;
    const res = { setHeader:(key, value) => { headers[key.toLowerCase()] = value; }, writeHead:(code, values = {}) => { status = code; Object.assign(headers, values); }, end:value => { output = value || ''; } };
    const url = new URL(path, 'http://localhost:4175'); await route(req, res, url.pathname, url.searchParams);
    return { status, headers, data:output.startsWith('{') ? JSON.parse(output) : output };
  }
  const first = await request('/api/production-jobs'); assert.equal(first.status, 200); assert.deepEqual(first.data.jobs, []);
  const cookie = first.headers['set-cookie'].split(';')[0];
  const input = fixture(1);
  const rejected = await request('/api/production-jobs/config', { method:'POST', cookie, origin:'https://evil.example', body:input });
  assert.equal(rejected.status, 403);
  const accepted = await request('/api/production-jobs/config', { method:'POST', cookie, origin:'http://localhost:4175', body:input });
  assert.equal(accepted.status, 200); assert.ok(accepted.data.configToken);
  const created = await request('/api/production-jobs', { method:'POST', cookie, origin:'http://localhost:4175', body:{ ...input, configToken:accepted.data.configToken } });
  assert.equal(created.status, 200); assert.ok(created.data.id);
  const id = created.data.id, rowId = created.data.rows[0].id;
  const listed = await request('/api/production-jobs?project=project', { cookie }); assert.equal(listed.data.jobs.length, 1);
  const denied = await request('/api/production-jobs/' + id); assert.equal(denied.status, 404);
  const detail = await request('/api/production-jobs/' + id, { cookie }); assert.equal(detail.data.id, id);
  const action = await request('/api/production-jobs/' + id + '/retry', { method:'POST', cookie, origin:'http://localhost:4175', body:{ rowId } });
  assert.equal(action.status, 200);
  await jobs.tick();
  const media = await request('/api/production-jobs/' + id + '/' + rowId + '/final.mp4', { cookie }); assert.equal(media.status, 206);
  const notice = await request('/api/production-jobs/' + id + '/notify', { method:'POST', cookie, origin:'http://localhost:4175', body:{ rowId } }); assert.equal(notice.status, 200);
  const blankReason = await request('/api/production-jobs/' + id + '/review', { method:'POST', cookie, origin:'http://localhost:4175', body:{ rowId, decision:'rejected', reason:'  ' } });
  assert.equal(blankReason.status, 400);
  const rejectedReview = await request('/api/production-jobs/' + id + '/review', { method:'POST', cookie, origin:'http://localhost:4175', body:{ rowId, decision:'rejected', reason:'  字幕错字  ' } });
  assert.equal(rejectedReview.status, 200); assert.equal(rejectedReview.data.rows[0].review.reason, '字幕错字');
  const reviewed = await request('/api/production-jobs/' + id + '/review', { method:'POST', cookie, origin:'http://localhost:4175', body:{ rowId, decision:'approved' } }); assert.equal(reviewed.data.rows[0].review.decision, 'approved');
  const regenerated = await request('/api/production-jobs/' + id + '/regenerate', { method:'POST', cookie, origin:'http://localhost:4175', body:{ rowId } });
  assert.equal(regenerated.status, 200); assert.notEqual(regenerated.data.id, id);
  assert.equal(regenerated.data.rows.length, 1); assert.equal(regenerated.data.rows[0].status, 'queued');
  assert.equal(regenerated.data.rows[0].previousResult.src, reviewed.data.rows[0].result.src);
  const image = await readFile(fileURLToPath(new URL('./assets/covers-real/ls8-hero.jpg', import.meta.url)));
  const uploaded = await request('/api/production-jobs/assets', { method:'POST', cookie, origin:'http://localhost:4175', body:{ kind:'scene', name:'test.jpg', src:'data:image/jpeg;base64,' + image.toString('base64') } }); assert.equal(uploaded.status, 200);
  const uploadMedia = await request(uploaded.data.src.replace('/IM_Canvas', ''), { cookie }); assert.equal(uploadMedia.status, 206);
  const deniedMedia = await request(uploaded.data.src.replace('/IM_Canvas', '')); assert.equal(deniedMedia.status, 404);
});

test('real FFmpeg mock generates a playable human/product mixed MP4 and preserved separate audio', { timeout:60000 }, async t => {
  const { root } = await setup(t);
  const input = fixture(1, 'separate'); const snapshot = { ...input.rows[0], script:collectApprovedScripts(input.nodes)[0].script, strategy:'separate' };
  snapshot.assets.brolls = [snapshot.assets.broll, { ...snapshot.assets.broll, id:'second-video', src:'assets/videos/film-ls8-store.mp4' }];
  await prepareProductionFrames(root, snapshot);
  const result = await renderProductionVideo(root, snapshot, { assetId:'render-test', projectId:'project' });
  assert.equal(result.timeline.items.length, 3); assert.deepEqual(result.timeline.items[1].ref, { source:'project', projectId:'project', id:'render-test-broll', type:'video', name:snapshot.assets.broll.name });
  assert.equal(result.timeline.items[0].ref.id, 'render-test-human');
  assert.equal(result.timeline.items[0].ref.source, 'project');
  assert.equal(result.audioCheck.passed, true); assert.equal(result.mode, 'mock');
  assert.ok((await readFile(join(root, result.file))).length > 1000);
  for (const file of [result.file, result.humanFile, result.brollFile, 'keyframe.jpg']) await assertPortraitMedia(join(root, file));
});

test('submission freezes multiple scenes, permits empty broll and validates every selected source', async t => {
  const { jobs } = await setup(t, { providers:fakeProviders() });
  const input = fixture(1, 'separate');
  input.rows[0].assets.scenes = [input.rows[0].assets.scene, { ...input.rows[0].assets.scene, id:'second', src:'assets/covers-real/ls8-hero.jpg' }];
  input.rows[0].assets.brolls = [];
  const job = await submit(jobs, input);
  assert.equal(job.rows[0].snapshot.assets.scenes.length, 2);
  assert.deepEqual(job.rows[0].snapshot.assets.brolls, []);
  input.rows[0].assets.scenes.pop();
  assert.equal(job.rows[0].snapshot.assets.scenes.length, 2);
  const broken = fixture(1, 'separate'); broken.projectId = 'broken-second-scene';
  broken.rows[0].assets.scenes = [broken.rows[0].assets.scene, { ...broken.rows[0].assets.scene, src:'assets/missing-second-scene.jpg' }];
  await assert.rejects(submit(jobs, broken), /素材不可用/u);
});

test('FFmpeg renders multiple scenes without product shots as a playable oral video', { timeout:60000 }, async t => {
  const { root } = await setup(t);
  const input = fixture(1, 'separate');
  const row = input.rows[0];
  row.assets.scenes = [row.assets.scene, { ...row.assets.scene, id:'second', src:'assets/covers-real/ls8-hero.jpg' }];
  row.assets.brolls = [];
  const snapshot = { ...row, script:collectApprovedScripts(input.nodes)[0].script, strategy:'separate' };
  const result = await renderProductionVideo(root, snapshot, { assetId:'no-broll', projectId:'project' });
  assert.equal(result.timeline.items.length, 1);
  assert.equal(result.timeline.items[0].ref.id, 'no-broll-human');
  assert.equal(result.brollFile, undefined);
  assert.ok((await readFile(join(root, result.file))).length > 1000);
  assert.equal(result.audioCheck.passed, true);
  for (const file of [result.file, result.humanFile]) await assertPortraitMedia(join(root, file));
});

test('five oral groups freeze four independent draw slots and regenerate only the requested slot', async t => {
  const { jobs, root } = await setup(t, { providers:fakeProviders() });
  const input = fixture(5);
  input.nodes.find(node => node.id === input.scheduleId).production.rows[0].drawCount = 4;
  const registered = await jobs.sync('owner', input);
  const job = await jobs.create('owner', { ...input, ...registered });
  assert.equal(job.rows.length, 20);
  assert.equal(new Set(job.rows.map(row => row.executionKey)).size, 20);
  assert.equal(new Set(job.rows.map(row => row.id)).size, 20);
  for (const script of input.rows) assert.deepEqual(job.rows.filter(row => row.scriptId === script.scriptId).map(row => row.drawIndex), [1,2,3,4]);
  assert.equal((await jobs.create('owner', { ...input, ...registered })).id, job.id);
  for (let index = 0; index < 20; index++) await jobs.tick();
  const completed = jobs.detail('owner', job.id);
  assert.ok(completed.rows.every(row => row.status === 'completed'));
  const target = completed.rows[1];
  const regenerated = await jobs.regenerate('owner', job.id, target.id);
  assert.equal(regenerated.rows.length, 1);
  assert.equal(regenerated.rows[0].drawIndex, 2);
  const current = oralGenerationOutputs({ rows:Object.fromEntries(input.rows.map(row => [row.scriptId,row])), jobs:[regenerated,completed] });
  assert.equal(current.length, 20);
  assert.equal(current.filter(({ row }) => row.status === 'queued').length, 1);
  await jobs.tick();
  const restored = await openProductionJobs({ root, providers:fakeProviders() });
  assert.equal(restored.detail('owner', regenerated.id).rows[0].drawIndex, 2);
  assert.equal(restored.detail('owner', job.id).rows.length, 20);
});

test('oral registry rejects invalid draw counts before registering a config', async t => {
  const { jobs } = await setup(t);
  for (const drawCount of [0,-1,1.5,'4',null]) {
    const input = fixture(1);
    input.nodes.find(node => node.id === input.scheduleId).production.rows[0].drawCount = drawCount;
    await assert.rejects(jobs.sync('owner', input), /每组抽卡份数/);
  }
});
