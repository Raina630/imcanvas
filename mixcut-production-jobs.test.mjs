import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { Writable } from 'node:stream';
import { openProductionJobs } from './production-jobs.mjs';
import { productionZip } from './production-zip.mjs';
import { createProductionProviders } from './production-providers.mjs';
import { createProductionRoutes } from './production-http.mjs';
import { uploadedMixcutTemplate } from './im-canvas-mixcut-templates.js';
import { ensureDailyTask, confirmProductionTasks, markScriptRunning, applyScriptGeneration, applyScriptCheck,
  approveProductionScripts, collectApprovedScripts, normalizeProductionEdits } from './im-canvas-production-workflow.js';

const run = promisify(execFile);
const clone = value => JSON.parse(JSON.stringify(value));
const body = '镜头1｜LS8 外观\n画面：LS8 外观\n旁白：看外观。\n时长：3秒\n\n镜头2｜座舱\n画面：座舱\n旁白：看座舱。\n时长：3秒\n\n镜头3｜储物\n画面：储物\n旁白：看储物。\n时长：3秒';
function fixture(count = 3) {
  const ensured = ensureDailyTask(undefined, { row:{ id:'mixcut', date:'2026-12-10', contentType:'产品混剪', quantity:1, theme:'LS8 产品', sellingPoints:'外观、座舱、储物' } });
  let nodes = confirmProductionTasks(ensured.state.nodes, ensured.runId);
  const node = nodes.find(item => item.production?.role === 'script');
  const attemptId = 'generated', inputRevision = node.production.revision;
  nodes = markScriptRunning(nodes, node.id, attemptId);
  nodes = applyScriptGeneration(nodes, node.id, { attemptId, inputRevision, body, skillKey:'mock' });
  nodes = applyScriptCheck(nodes, node.id, { attemptId, inputRevision:inputRevision + 1, result:{ passed:true, mode:'mock', issues:[] } });
  nodes = approveProductionScripts(nodes, ensured.runId, [node.id]);
  const script = collectApprovedScripts(nodes)[0].script;
  return { kind:'mixcut', projectId:'project', scheduleId:ensured.runId, nodes, scriptId:script.id,
    scriptRevision:script.revision, configRevision:1, narration:script.body, count, templateId:'style-1',
    flowerText:'产品细节', subtitles:'看外观，看座舱，看储物。', minScore:.7, usedPenalty:.5, maxOverlap:.5 };
}
async function setup(t, providers = {}) {
  const root = await mkdtemp(join(tmpdir(), 'mixcut-production-'));
  t.after(() => rm(root, { recursive:true, force:true }));
  return { root, jobs:await openProductionJobs({ root, providers }) };
}
async function preflight(jobs, input = fixture(), owner = 'owner') {
  const { configToken } = await jobs.sync(owner, input);
  const plan = await jobs.mixcutPlan(owner, { projectId:input.projectId, scheduleId:input.scheduleId, configToken });
  return { ...plan, input:{ kind:'mixcut', projectId:input.projectId, scheduleId:input.scheduleId,
    configToken, planToken:plan.planToken, requestId:'request-1' } };
}
async function fakeRender(dir, snapshot) {
  await mkdir(dir, { recursive:true });
  await writeFile(join(dir, 'final.mp4'), 'mock video ' + snapshot.variantId);
  return { file:'final.mp4', mode:'mock', duration:9, label:'test mock' };
}

test('uploaded mixcut templates persist, participate in plans and remain owned by the uploader', async t => {
  const { jobs, root } = await setup(t);
  const image = await readFile(new URL('./assets/mixcut-frame-templates/frame-04.png', import.meta.url));
  const asset = await jobs.upload('owner', { kind:'mixcut-template', name:'自定义混剪.png', src:'data:image/png;base64,' + image.toString('base64') });
  const template = uploadedMixcutTemplate(asset);
  assert.ok(template);
  const input = { ...fixture(1), templateId:template.id, template };
  const plan = await preflight(jobs, input);
  assert.equal(plan.ready, true);
  assert.deepEqual(plan.template, template);
  await assert.rejects(jobs.sync('other', input), { statusCode:404 });
  await assert.rejects(jobs.sync('owner', { ...input, template:{ ...template, name:'伪造模板' } }), { statusCode:404 });
  const restored = await openProductionJobs({ root });
  assert.deepEqual(await readFile(restored.assetMedia('owner', asset.id, asset.file)), image);
});

test('preflight freezes independent variants; submissions are owner-scoped and idempotent', async t => {
  const { jobs } = await setup(t, { renderMixcut:fakeRender });
  const planned = await preflight(jobs);
  assert.equal(planned.ready, true); assert.equal(planned.variants.length, 3);
  planned.variants[0].materials[0].assetId = 'tampered-client-plan';
  const [first, repeated] = await Promise.all([jobs.create('owner', planned.input), jobs.create('owner', planned.input)]);
  assert.equal(first.id, repeated.id); assert.equal(first.kind, 'mixcut');
  assert.equal(new Set(first.rows.map(row => row.id)).size, 3);
  assert.equal(new Set(first.rows.map(row => row.scriptId)).size, 1);
  assert.notEqual(first.rows[0].snapshot.materials[0].assetId, 'tampered-client-plan');
  assert.equal(first.rows[0].snapshot.template.version, 2);
  assert.equal(new Set(first.rows.map(row => row.snapshot.signature)).size, 3);
  assert.deepEqual(jobs.list('owner', 'project'), []);
  assert.equal(jobs.list('owner', 'project', 'mixcut').length, 1);
  assert.deepEqual(jobs.list('other', 'project', 'mixcut'), []);
  assert.throws(() => jobs.detail('other', first.id), { statusCode:404 });
  await assert.rejects(jobs.create('other', planned.input), { statusCode:409 });
  await assert.rejects(jobs.review('owner', first.id, { rowId:first.rows[0].scriptId, decision:'approved' }), { statusCode:404 });
  await assert.rejects(jobs.create('owner', { ...planned.input, planToken:'different-plan' }), { statusCode:409 });
});

test('stale preflight, stale configuration and unconfirmed narration cannot enter the queue', async t => {
  const { jobs } = await setup(t);
  const input = fixture(), planned = await preflight(jobs, input);
  const changed = { ...clone(input), configRevision:2, count:2 };
  await jobs.sync('owner', changed);
  await assert.rejects(jobs.create('owner', planned.input), /配置已变化/);
  await assert.rejects(jobs.sync('owner', input), /配置版本/);
  const unconfirmed = { ...changed, configRevision:3, narration:'未确认的新旁白' };
  const registration = await jobs.sync('owner', unconfirmed);
  assert.match(registration.issues[0].issues.join(), /旁白/);
  await assert.rejects(jobs.mixcutPlan('owner', { projectId:'project', scheduleId:input.scheduleId, ...registration }), /旁白/);
  const revised = { ...unconfirmed, configRevision:4, narration:'' };
  revised.nodes = normalizeProductionEdits(revised.nodes, revised.nodes.map(node => node.production?.role === 'script' ? { ...node, content:node.content + '\n修改脚本' } : node));
  await jobs.sync('owner', revised);
  await assert.rejects(jobs.sync('owner', changed), /脚本版本/);
  assert.deepEqual(jobs.list('owner', 'project', 'mixcut'), []);
});

test('explicit matching restores an old mixcut config only with the current token and confirmed task inputs', async t => {
  const { jobs } = await setup(t);
  const old = { ...fixture(1), projectId:'cv6', configRevision:4 };
  const current = await jobs.sync('owner', { ...old, configRevision:13, flowerText:'服务端当前花字' });
  await assert.rejects(jobs.sync('owner', old), error => {
    assert.equal(error.statusCode, 409);
    assert.deepEqual(error.conflict, { kind:'mixcut-config', configToken:current.configToken });
    return true;
  });
  await assert.rejects(jobs.sync('owner', { ...old, configRevision:13 }), error => error.conflict?.kind === 'mixcut-config',
    'different inputs at the same version remain a conflict');
  const restore = { ...old, rebaseToken:current.configToken, restoreScripts:true };
  await assert.rejects(jobs.sync('owner', { ...restore, rebaseToken:'stale-token' }), /再次变化/);
  await assert.rejects(jobs.sync('other', restore), /再次变化/);
  await assert.rejects(jobs.sync('owner', { ...restore, projectId:'other-project' }), /再次变化/);
  const unconfirmed = clone(restore);
  unconfirmed.nodes.find(node => node.production?.role === 'script').production.approvedRevision = undefined;
  await assert.rejects(jobs.sync('owner', unconfirmed), /确认.*全部脚本/);
  const foreignTask = clone(restore);
  foreignTask.nodes.find(node => node.id === old.scheduleId).production.rows[0].id = 'other-row';
  await assert.rejects(jobs.sync('owner', foreignTask), /所属排期/);
  const restored = await jobs.sync('owner', restore);
  assert.equal(restored.configRevision, 14);
  assert.equal(restored.resolvedConfig.configRevision, 14);
  assert.equal(restored.resolvedConfig.flowerText, old.flowerText);
  assert.deepEqual(restored.resolvedConfig.nodes, clone(old.nodes), 'restoring a configuration leaves narration and approvals intact');
  const plan = await jobs.mixcutPlan('owner', { ...restored.resolvedConfig, configToken:restored.configToken });
  assert.equal(plan.ready, true);
  await assert.rejects(jobs.sync('owner', old), error => error.conflict?.kind === 'mixcut-config');
  await assert.rejects(jobs.sync('owner', restore), /再次变化/);
});

test('explicit matching rebases stale grouped script approvals and all revision references without changing the text', async t => {
  const { jobs } = await setup(t);
  const ensured = ensureDailyTask(undefined, { row:{ id:'restore-groups', date:'2026-12-10', contentType:'产品混剪', quantity:2,
    theme:'LS8 产品', sellingPoints:'外观、座舱、储物' } });
  let nodes = confirmProductionTasks(ensured.state.nodes, ensured.runId);
  const scripts = nodes.filter(node => node.production?.role === 'script');
  for (const node of scripts) {
    nodes = markScriptRunning(nodes, node.id, 'initial');
    nodes = applyScriptGeneration(nodes, node.id, { attemptId:'initial', inputRevision:1, body, skillKey:'mock' });
    nodes = applyScriptCheck(nodes, node.id, { attemptId:'initial', inputRevision:2, result:{ passed:true, issues:[] } });
  }
  nodes = approveProductionScripts(nodes, ensured.runId);
  const old = { ...fixture(2), scheduleId:ensured.runId, nodes, scriptId:scripts[0].id, scriptRevision:2, narration:'',
    scriptGroups:scripts.map(script => ({ scriptId:script.id, scriptRevision:2, flowerText:'花字', subtitles:'字幕' })) };
  const newer = clone(old); newer.configRevision = 13;
  for (const script of newer.nodes.filter(node => node.production?.role === 'script')) {
    script.production.revision = script.production.approvedRevision = script.production.check.inputRevision = 5;
  }
  newer.scriptRevision = 5;
  newer.scriptGroups.forEach(group => { group.scriptRevision = 5; });
  const current = await jobs.sync('owner', newer);
  await assert.rejects(jobs.sync('owner', old), error => {
    assert.deepEqual(error.conflict, { kind:'mixcut-scripts', configToken:current.configToken }); return true;
  });
  await assert.rejects(jobs.sync('owner', { ...old, restoreScripts:true }), /需要当前任务版本/);
  await assert.rejects(jobs.sync('owner', { ...old, rebaseToken:current.configToken }), error => error.conflict?.kind === 'mixcut-scripts');
  const restored = await jobs.sync('owner', { ...old, rebaseToken:current.configToken, restoreScripts:true });
  const resolved = restored.resolvedConfig;
  assert.equal(resolved.configRevision, 14);
  assert.equal(resolved.scriptRevision, 6);
  assert.deepEqual(resolved.scriptGroups.map(group => group.scriptRevision), [6,6]);
  assert.deepEqual(Object.values(restored.scriptRevisions), [6,6]);
  for (const script of resolved.nodes.filter(node => node.production?.role === 'script')) {
    assert.equal(script.content, body);
    assert.equal(script.production.revision, 6);
    assert.equal(script.production.approvedRevision, 6);
    assert.equal(script.production.check.inputRevision, 6);
  }
  const plan = await jobs.mixcutPlan('owner', { ...resolved, configToken:restored.configToken });
  assert.equal(plan.ready, true);
  assert.equal(plan.variants.length, 2);
  await assert.rejects(jobs.sync('owner', newer), error => error.conflict?.kind === 'mixcut-scripts');
});

test('same-version script text conflicts require explicit confirmed restoration as a newer revision', async t => {
  const { jobs } = await setup(t), original = fixture(1);
  const current = await jobs.sync('owner', original);
  const collision = { ...original, configRevision:2, narration:body.replace('看外观。', '重新确认的外观旁白。') };
  collision.nodes = normalizeProductionEdits(original.nodes, original.nodes.map(node => node.id === original.scriptId
    ? { ...node, content:collision.narration } : node)).map(node => node.id !== original.scriptId ? node : { ...node,
      production:{ ...node.production, revision:2, approvedRevision:2, status:'approved', check:{ passed:true, inputRevision:2, issues:[] } } });
  await assert.rejects(jobs.sync('owner', collision), error => error.conflict?.kind === 'mixcut-scripts');
  const restored = await jobs.sync('owner', { ...collision, rebaseToken:current.configToken, restoreScripts:true });
  assert.equal(restored.resolvedConfig.scriptRevision, 3);
  const script = restored.resolvedConfig.nodes.find(node => node.id === original.scriptId);
  assert.equal(script.content, collision.narration);
  assert.equal(script.production.approvedRevision, 3);
  assert.equal(script.production.check.inputRevision, 3);
});

test('insufficient material yields shortages and cannot issue an executable plan token', async t => {
  const { jobs } = await setup(t);
  const input = fixture(50); input.maxOverlap = 0;
  const planned = await preflight(jobs, input);
  assert.equal(planned.ready, false); assert.ok(planned.readyCount < 50);
  assert.ok(planned.shortages.length); assert.equal(planned.planToken, undefined);
  await assert.rejects(jobs.create('owner', planned.input), /素材计划不存在/);
  assert.equal(jobs.list('owner', 'project', 'mixcut').length, 0);
});

test('replacing materials issues a fresh frozen token, rejects stale tokens and preserves presentation', async t => {
  const { jobs } = await setup(t, { renderMixcut:fakeRender });
  const input = { ...fixture(1), presentation:{ titles:['LS8', '产品细节'], notes:{ left:'以实车为准' }, voiceId:'voice-1', coverEnabled:true } };
  const planned = await preflight(jobs, input), variant = planned.variants[0], shot = planned.shots[0];
  const chosen = planned.candidates[0].assets.find(asset => !variant.materials.some(item => item.contentFingerprint === asset.contentFingerprint));
  assert.ok(chosen);
  const selection = { projectId:input.projectId, scheduleId:input.scheduleId, planToken:planned.planToken,
    variantId:variant.variantId, shotId:shot.id, assetId:chosen.assetId };
  await assert.rejects(jobs.replaceMixcutMaterial('other', selection), { statusCode:409 });
  await assert.rejects(jobs.replaceMixcutMaterial('owner', { ...selection, assetId:'untrusted-client-asset', src:chosen.src }), { statusCode:404 });
  const replaced = await jobs.replaceMixcutMaterial('owner', selection);
  assert.notEqual(replaced.planToken, planned.planToken);
  assert.equal(replaced.configToken, planned.configToken);
  await assert.rejects(jobs.create('owner', planned.input), /素材计划不存在/);
  await assert.rejects(jobs.replaceMixcutMaterial('owner', selection), /素材计划不存在/);
  replaced.variants[0].materials[0].src = 'https://untrusted.example/video.mp4';
  const job = await jobs.create('owner', { ...planned.input, planToken:replaced.planToken });
  assert.equal(job.rows[0].snapshot.materials[0].assetId, chosen.assetId);
  assert.equal(job.rows[0].snapshot.materials[0].src, chosen.src);
  assert.deepEqual(job.rows[0].snapshot.presentation.titles, ['LS8', '产品细节']);
  assert.equal(job.rows[0].snapshot.presentation.notes.right, '');
  assert.equal(job.rows[0].snapshot.presentation.coverEnabled, true);
  await jobs.sync('owner', { ...input, configRevision:2, flowerText:'配置已修改' });
  await assert.rejects(jobs.replaceMixcutMaterial('owner', { ...selection, planToken:replaced.planToken }), /配置已变化/);
});

test('replacement enforces cross-version overlap and leaves rejected plans usable', async t => {
  const { jobs } = await setup(t, { renderMixcut:fakeRender });
  const planned = await preflight(jobs, fixture(2)), [target, other] = planned.variants;
  const selection = { projectId:planned.input.projectId, scheduleId:planned.input.scheduleId, planToken:planned.planToken,
    variantId:target.variantId, shotId:other.materials[0].shotId, assetId:other.materials[0].assetId };
  const first = await jobs.replaceMixcutMaterial('owner', selection);
  await assert.rejects(jobs.replaceMixcutMaterial('owner', { ...selection, planToken:first.planToken,
    shotId:other.materials[1].shotId, assetId:other.materials[1].assetId }), /过于相似/);
  const created = await jobs.create('owner', { ...planned.input, planToken:first.planToken });
  assert.equal(created.rows.length, 2);
});

test('atomic replacement batches validate the final plan and roll back conflicts without invalidating the token', async t => {
  const { jobs } = await setup(t, { renderMixcut:fakeRender });
  const planned = await preflight(jobs, fixture(2)), [target, other] = planned.variants;
  const context = { projectId:planned.input.projectId, scheduleId:planned.input.scheduleId, planToken:planned.planToken };
  const changes = [
    { variantId:target.variantId, shotId:target.materials[0].shotId, assetId:other.materials[0].assetId },
    { variantId:target.variantId, shotId:target.materials[1].shotId, assetId:other.materials[1].assetId },
    { variantId:other.variantId, shotId:other.materials[0].shotId, assetId:target.materials[0].assetId },
    { variantId:other.variantId, shotId:other.materials[1].shotId, assetId:target.materials[1].assetId },
  ];
  await assert.rejects(jobs.replaceMixcutMaterial('owner', { ...context, replacements:[changes[0], changes[0]] }), { statusCode:400 });
  await assert.rejects(jobs.replaceMixcutMaterial('owner', { ...context, replacements:changes.slice(0, 2) }), /过于相似/);
  // Two swaps temporarily overlap but the complete exchange has distinct final sets.
  const exchanged = await jobs.replaceMixcutMaterial('owner', { ...context, replacements:changes });
  assert.notEqual(exchanged.planToken, context.planToken);
  assert.deepEqual(exchanged.variants[0].materials.slice(0, 2).map(asset => asset.assetId), other.materials.slice(0, 2).map(asset => asset.assetId));
  assert.deepEqual(exchanged.variants[1].materials.slice(0, 2).map(asset => asset.assetId), target.materials.slice(0, 2).map(asset => asset.assetId));
  await assert.rejects(jobs.create('owner', planned.input), /素材计划不存在/);
  const created = await jobs.create('owner', { ...planned.input, planToken:exchanged.planToken });
  assert.deepEqual(created.rows.map(row => row.snapshot.signature), exchanged.variants.map(variant => variant.signature));
});

test('owned uploads are probed and fingerprinted before they enter a frozen material plan', async t => {
  const { jobs } = await setup(t, { renderMixcut:fakeRender });
  const planned = await preflight(jobs, fixture(1)), variant = planned.variants[0];
  const source = planned.candidates[0].assets.find(asset => !variant.materials.some(item => item.contentFingerprint === asset.contentFingerprint));
  const bytes = await readFile(new URL(source.src, import.meta.url));
  const upload = await jobs.upload('owner', { kind:'broll', name:'自有素材', src:'data:video/mp4;base64,' + bytes.toString('base64') });
  const foreign = await jobs.upload('other', { kind:'broll', name:'其他用户素材', src:'data:video/mp4;base64,' + bytes.toString('base64') });
  const selection = { projectId:planned.input.projectId, scheduleId:planned.input.scheduleId,
    planToken:planned.planToken, variantId:variant.variantId, shotId:planned.shots[0].id, assetId:upload.id };
  await assert.rejects(jobs.replaceMixcutMaterial('owner', { ...selection, assetId:foreign.id }), { statusCode:404 });
  const invalid = await jobs.upload('owner', { kind:'broll', src:'data:video/mp4;base64,' + Buffer.from('invalid media').toString('base64') });
  await assert.rejects(jobs.replaceMixcutMaterial('owner', { ...selection, assetId:invalid.id }), /有效视频/);
  const replaced = await jobs.replaceMixcutMaterial('owner', selection);
  assert.equal(replaced.uploadedAsset.contentFingerprint, source.contentFingerprint);
  assert.ok(replaced.uploadedAsset.duration >= planned.shots[0].duration);
  assert.equal(replaced.uploadedAsset.score, undefined);
  const job = await jobs.create('owner', { ...planned.input, planToken:replaced.planToken });
  assert.equal(job.rows[0].snapshot.materials[0].assetId, upload.id);
});

test('missing material plans can be completed by explicitly assigned owned uploads without inflating duplicate capacity', async t => {
  const { jobs } = await setup(t, { renderMixcut:fakeRender });
  const input = { ...fixture(1), targetModel:'LS7' };
  const initial = await preflight(jobs, input);
  assert.equal(initial.ready, false);
  assert.equal(initial.planToken, undefined);
  assert.equal(initial.variants.length, 0);
  const sources = ['seg-01.mp4', 'seg-02.mp4', 'seg-03.mp4'];
  const uploads = [];
  for (const name of sources) {
    const bytes = await readFile(new URL('assets/mixcut/' + name, import.meta.url));
    uploads.push(await jobs.upload('owner', { kind:'broll', name, src:'data:video/mp4;base64,' + bytes.toString('base64') }));
  }
  const repeatedBytes = await readFile(new URL('assets/mixcut/seg-01.mp4', import.meta.url));
  const repeated = await jobs.upload('owner', { kind:'broll', src:'data:video/mp4;base64,' + repeatedBytes.toString('base64') });
  assert.equal(repeated.id, uploads[0].id);
  const repeatedInput = { ...input, configRevision:2, uploadedMaterials:{
    'shot-1':[uploads[0].id, repeated.id], 'shot-2':[uploads[0].id], 'shot-3':[uploads[0].id] } };
  const inadequate = await preflight(jobs, repeatedInput);
  assert.equal(inadequate.ready, false);
  assert.equal(inadequate.candidates[0].candidateCount, 1);
  assert.equal(inadequate.planToken, undefined);
  const completeInput = { ...input, configRevision:3,
    uploadedMaterials:Object.fromEntries(uploads.map((asset, index) => ['shot-' + (index + 1), [asset.id]])) };
  const completed = await preflight(jobs, completeInput);
  assert.equal(completed.ready, true);
  assert.ok(completed.planToken);
  assert.ok(completed.variants[0].materials.every(asset => asset.metadata.source === 'production-upload' && asset.score === undefined));
  const job = await jobs.create('owner', completed.input);
  assert.deepEqual(job.rows[0].snapshot.uploadedMaterials, completeInput.uploadedMaterials);
  assert.equal(new Set(job.rows[0].snapshot.materials.map(asset => asset.contentFingerprint)).size, 3);
  const foreign = await jobs.upload('other', { kind:'broll', src:'data:video/mp4;base64,' + repeatedBytes.toString('base64') });
  await assert.rejects(preflight(jobs, { ...completeInput, configRevision:4,
    uploadedMaterials:{ ...completeInput.uploadedMaterials, 'shot-1':[foreign.id] } }), { statusCode:404 });
});

test('mixcut claims at most three concurrent rows and sends one notification after every row ends', async t => {
  let active = 0, peak = 0, renderCount = 0, releaseFirst, signalStarted;
  const barrier = new Promise(resolve => { releaseFirst = resolve; });
  const firstStarted = new Promise(resolve => { signalStarted = resolve; });
  const notifications = [];
  t.after(() => releaseFirst());
  const { jobs } = await setup(t, { renderMixcut:async (dir, snapshot, options) => {
    active++; peak = Math.max(peak, active); renderCount++;
    options.onProgress(62);
    if (renderCount === 3) signalStarted();
    if (snapshot.sequence <= 3) await barrier;
    try { return await fakeRender(dir, snapshot); } finally { active--; }
  }, notify:async payload => { notifications.push(payload); return { mode:'mock' }; } });
  const planned = await preflight(jobs, fixture(5)), job = await jobs.create('owner', planned.input);
  const ticking = jobs.tick();
  await firstStarted;
  await jobs.tick();
  const inFlight = jobs.detail('owner', job.id);
  assert.equal(active, 3); assert.equal(renderCount, 3);
  assert.equal(inFlight.rows.filter(row => row.status === 'rendering').length, 3);
  assert.equal(inFlight.rows.filter(row => row.status === 'queued').length, 2);
  assert.equal(notifications.length, 0);
  releaseFirst(); await ticking;
  assert.equal(notifications.length, 0);
  const partial = jobs.detail('owner', job.id);
  assert.equal(partial.rows.filter(row => row.status === 'completed').length, 3);
  await jobs.tick(); await jobs.tick();
  assert.equal(peak, 3); assert.equal(renderCount, 5);
  assert.equal(jobs.detail('owner', job.id).status, 'completed');
  assert.equal(notifications.length, 1);
});

test('single-row failure and restart preserve frozen plans, successes and batch notification identity', async t => {
  const renders = [], notifications = [];
  let rejectSecond = true, rejectNotification = true;
  const providers = { renderMixcut:async (dir, snapshot) => {
    renders.push(clone(snapshot));
    if (snapshot.sequence === 2 && rejectSecond) { rejectSecond = false; throw Error('single variant failure'); }
    return fakeRender(dir, snapshot);
  }, notify:async payload => {
    notifications.push(payload);
    if (rejectNotification) { rejectNotification = false; throw Error('notification failure'); }
    return { mode:'mock', key:payload.key };
  } };
  const { root, jobs } = await setup(t, providers);
  const planned = await preflight(jobs), job = await jobs.create('owner', planned.input);
  await jobs.tick();
  let current = jobs.detail('owner', job.id);
  assert.equal(current.status, 'partial'); assert.equal(current.notification.status, 'failed');
  assert.deepEqual(notifications[0].summary, { total:3, completed:2, failed:1 });
  assert.ok(current.rows.every(row => !row.notification));
  await jobs.tick(); assert.equal(notifications.length, 1);
  await jobs.notify('owner', job.id); await jobs.notify('owner', job.id);
  assert.equal(notifications.length, 2); assert.equal(notifications[0].key, notifications[1].key);
  const successfulAsset = current.rows[0].result.assetId;
  await jobs.retry('owner', job.id, job.rows[1].id);
  // Simulate process death while the one retried row is active.
  const file = join(root, 'production-jobs.json');
  const stored = JSON.parse(await readFile(file, 'utf8'));
  stored.jobs[0].rows[1].status = 'rendering'; await writeFile(file, JSON.stringify(stored));
  const restored = await openProductionJobs({ root, providers });
  await restored.tick(); current = restored.detail('owner', job.id);
  assert.equal(current.status, 'completed'); assert.equal(renders.length, 4);
  assert.equal(current.rows[0].result.assetId, successfulAsset);
  const retriedRenders = renders.filter(snapshot => snapshot.variantId === job.rows[1].variantId);
  assert.equal(retriedRenders.length, 2);
  assert.deepEqual(retriedRenders[0], retriedRenders[1]);
  assert.equal(current.rows[1].variantId, job.rows[1].variantId);
  assert.equal(notifications.length, 2); assert.equal(current.notification.status, 'sent');
  assert.ok(!current.rows[0].result.humanSrc && !current.rows[0].result.brollSrc);
  assert.throws(() => restored.media('owner', job.id, current.rows[0].id, 'human.mp4'), { statusCode:404 });
});

test('explicit selections download completed outputs directly while omitted selections retain approved-only downloads', async t => {
  const { root, jobs } = await setup(t, { renderMixcut:fakeRender });
  const planned = await preflight(jobs), job = await jobs.create('owner', planned.input);
  await assert.rejects(jobs.download('owner', job.id), /至少一条/);
  for (let index = 0; index < 3; index++) await jobs.tick();
  await jobs.review('owner', job.id, { rowId:job.rows[0].id, decision:'approved' });
  const selected = await jobs.download('owner', job.id, { rowIds:[job.rows[0].id, job.rows[1].id, job.rows[2].id] });
  assert.equal(selected.manifest.rows.length, 3);
  assert.equal(selected.manifest.rows[2].review, undefined);
  assert.match(selected.filename, /selected-mock/);
  const covered = await jobs.download('owner', job.id, { rowIds:[job.rows[2].id], includeCover:true });
  assert.equal(covered.entries.length, 2, 'no cover is invented for a video without a generated cover');
  assert.equal(covered.manifest.rows[0].cover, undefined);
  assert.equal(selected.manifest.rows[0].cover, undefined);
  await assert.rejects(jobs.download('owner', job.id, { rowIds:[job.rows[0].id], includeCover:'yes' }), { statusCode:400 });
  await assert.rejects(jobs.download('other', job.id), { statusCode:404 });
  await assert.rejects(jobs.download('owner', job.id, { rowIds:[job.rows[0].id, job.rows[0].id] }), { statusCode:400 });
  const archive = await jobs.download('owner', job.id);
  assert.equal(archive.entries.length, 2); assert.equal(archive.manifest.mode, 'mock');
  assert.equal(archive.manifest.rows.length, 1); assert.equal(archive.manifest.rows[0].rowId, job.rows[0].id);
  assert.match(archive.manifest.notice, /预制混剪示例效果片.*尚未按实时配置动态渲染/u);
  const chunks = []; for await (const chunk of productionZip(archive.entries)) chunks.push(chunk);
  const path = join(root, 'download.zip'); await writeFile(path, Buffer.concat(chunks));
  const result = await run('unzip', ['-t', path]); assert.match(result.stdout, /No errors detected/);
  const manifest = await run('unzip', ['-p', path, 'manifest.json']);
  assert.equal(JSON.parse(manifest.stdout).rows[0].review.decision, 'approved');
  await assert.rejects(jobs.review('owner', job.id, { rowId:job.rows[0].id, decision:'rejected' }), { statusCode:400 });
  assert.equal((await jobs.download('owner', job.id)).manifest.rows.length, 1);
});

test('default provider reuses shared single-video mock and materializes an owned playable file', { timeout:15000 }, async t => {
  const { root } = await setup(t);
  const provider = createProductionProviders();
  const snapshot = { ...fixture(1), variantId:'variant-1', materials:[] };
  const result = await provider.renderMixcut(root, snapshot, { durationMs: 0 });
  assert.equal(result.mode, 'mock'); assert.match(result.notice, /同一示例视频/);
  assert.ok((await readFile(join(root, result.file))).length > 1000);
  const info = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(root, result.file)]);
  assert.ok(Number(info.stdout) > 0);
});

test('completed mixcut rows regenerate into isolated jobs without changing old media or review records', async t => {
  const { jobs } = await setup(t, { renderMixcut:fakeRender });
  const planned = await preflight(jobs, fixture(2)), original = await jobs.create('owner', planned.input);
  await assert.rejects(jobs.regenerate('owner', original.id, original.rows[0].id), { statusCode:409 });
  await jobs.tick();
  const source = jobs.detail('owner', original.id).rows[1];
  await jobs.review('owner', original.id, { rowId:source.id, decision:'approved' });
  const before = jobs.detail('owner', original.id), oldFile = jobs.media('owner', original.id, source.id, 'final.mp4');
  const oldBytes = await readFile(oldFile);
  await assert.rejects(jobs.regenerate('other', original.id, source.id), { statusCode:404 });
  const next = await jobs.regenerate('owner', original.id, source.id);
  assert.notEqual(next.id, original.id);
  assert.equal(next.rows.length, 1);
  assert.equal(next.rows[0].sequence, 2);
  assert.equal(next.rows[0].variantId, source.variantId);
  assert.deepEqual(next.rows[0].snapshot, source.snapshot);
  assert.equal(next.rows[0].review, undefined);
  assert.equal(next.rows[0].cover, undefined);
  assert.deepEqual(next.regeneratedFrom, { jobId:original.id, rowId:source.id });
  assert.deepEqual(jobs.detail('owner', original.id), before);
  await assert.rejects(jobs.regenerate('owner', original.id, source.id), { statusCode:409 });
  await jobs.tick();
  const current = jobs.detail('owner', next.id);
  assert.equal(current.status, 'completed');
  assert.notEqual(jobs.media('owner', next.id, current.rows[0].id, 'final.mp4'), oldFile);
  assert.deepEqual(await readFile(oldFile), oldBytes);
  await assert.rejects(jobs.regenerate('owner', original.id, source.id), /已产生新版本/);
  assert.equal((await jobs.regenerate('owner', next.id, current.rows[0].id)).status, 'queued');
});

test('mixcut reviews persist rejection reasons and clear them when approved', async t => {
  const { root, jobs } = await setup(t, { renderMixcut:fakeRender });
  const planned = await preflight(jobs, fixture(1)), job = await jobs.create('owner', planned.input), rowId = job.rows[0].id;
  await assert.rejects(jobs.review('owner', job.id, { rowId, decision:'approved' }), { statusCode:409 });
  await jobs.tick();
  for (const decision of ['pending', 'rejected', 'returned'])
    await assert.rejects(jobs.review('owner', job.id, { rowId, decision }), { statusCode:400 });
  await assert.rejects(jobs.review('owner', job.id, { rowId, decision:'rejected', reason:' \n ' }), /请填写不通过原因/);
  const rejected = await jobs.review('owner', job.id, { rowId, decision:'rejected', reason:'  产品镜头不符  ' });
  assert.equal(rejected.rows[0].review.decision, 'rejected');
  assert.equal(rejected.rows[0].review.reason, '产品镜头不符');
  assert.equal(rejected.rows[0].review.resultAssetId, rejected.rows[0].result.assetId);
  const rejectedRestored = await openProductionJobs({ root });
  assert.deepEqual(rejectedRestored.detail('owner', job.id).rows[0].review, rejected.rows[0].review);
  await assert.rejects(rejectedRestored.review('other', job.id, { rowId, decision:'rejected', reason:'修改镜头' }), { statusCode:404 });
  const approved = await jobs.review('owner', job.id, { rowId, decision:'approved' });
  assert.equal(approved.rows[0].review.decision, 'approved');
  assert.equal(approved.rows[0].review.resultAssetId, approved.rows[0].result.assetId);
  assert.equal(approved.rows[0].review.reason, undefined);
  assert.deepEqual(await jobs.review('owner', job.id, { rowId, decision:'approved' }), approved);
  const restored = await openProductionJobs({ root });
  await restored.tick();
  assert.deepEqual(restored.detail('owner', job.id).rows[0].review, approved.rows[0].review);
  await assert.rejects(restored.review('other', job.id, { rowId, decision:'approved' }), { statusCode:404 });
});

test('legacy mixcut reviews never resume automated decisions and can be manually approved', async t => {
  let calls = 0;
  const providers = { renderMixcut:fakeRender, reviewMixcut:async () => { calls++; return { decision:'approved' }; } };
  const { root, jobs } = await setup(t, providers);
  const planned = await preflight(jobs, fixture(1)), job = await jobs.create('owner', planned.input), rowId = job.rows[0].id;
  await jobs.tick();
  const file = join(root, 'production-jobs.json'), stored = JSON.parse(await readFile(file, 'utf8'));
  for (const review of [{ decision:'pending', submittedAt:'old', submissionId:'old' },
    { decision:'rejected', reason:'old rejection' }, { error:'old provider error' }]) {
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

test('cover endpoint extracts and serves an owned video frame and downloads that exact generated cover', async t => {
  const bytes = await readFile(new URL('assets/mixcut/seg-01.mp4', import.meta.url));
  const { jobs, root } = await setup(t, { renderMixcut:async dir => {
    await mkdir(dir, { recursive:true }); await writeFile(join(dir, 'final.mp4'), bytes);
    return { file:'final.mp4', mode:'mock' };
  } });
  const planned = await preflight(jobs, fixture(1)), job = await jobs.create('owner', planned.input), rowId = job.rows[0].id;
  await assert.rejects(jobs.cover('owner', job.id, rowId), { statusCode:409 });
  assert.throws(() => jobs.media('owner', job.id, rowId, 'cover.jpg'), { statusCode:404 });
  await jobs.tick();
  let response, served;
  const route = createProductionRoutes({ jobs, serveFile:async (_req, _res, file, type) => { served = { file, type }; } });
  const res = { writeHead() {}, end(value) { response = JSON.parse(value); } };
  await route({ method:'POST' }, res, '/api/production-jobs/' + job.id + '/cover', new URLSearchParams(), 'owner', async () => ({ rowId }));
  assert.equal(response.rows[0].cover.mode, 'frame');
  const cover = response.rows[0].cover;
  assert.match(cover.src, /cover\.jpg\?v=/);
  const file = jobs.media('owner', job.id, rowId, 'cover.jpg');
  assert.equal((await readFile(file)).readUInt16BE(0), 0xffd8);
  await route({ method:'GET' }, res, '/api/production-jobs/' + job.id + '/' + rowId + '/cover.jpg', new URLSearchParams(), 'owner', async () => ({}));
  assert.deepEqual(served, { file, type:'image/jpeg' });
  assert.deepEqual((await jobs.cover('owner', job.id, rowId)).rows[0].cover, cover);
  const archive = await jobs.download('owner', job.id, { rowIds:[rowId], includeCover:false });
  assert.equal(archive.entries.find(item => item.name === archive.manifest.rows[0].cover).path, file);
  await assert.rejects(jobs.cover('other', job.id, rowId), { statusCode:404 });
  assert.throws(() => jobs.media('other', job.id, rowId, 'cover.jpg'), { statusCode:404 });
  await rm(file);
  await assert.rejects(jobs.download('owner', job.id, { rowIds:[rowId] }), /封面文件不可用/);
  const regenerated = await jobs.cover('owner', job.id, rowId);
  assert.ok(regenerated.rows[0].cover.src);
  assert.equal((await readFile(file)).readUInt16BE(0), 0xffd8);

  const originalBytes = await readFile(file);
  await route({ method:'POST' }, res, '/api/production-jobs/' + job.id + '/cover', new URLSearchParams(), 'owner', async () => ({ rowId, regenerate:true }));
  assert.notEqual(response.rows[0].cover.src, regenerated.rows[0].cover.src, 'each generation has a fresh image URL');
  assert.ok(response.rows[0].cover.frameTime > 0, 'regeneration selects another video frame');
  assert.notDeepEqual(await readFile(file), originalBytes, 'the new cover contains a different video frame');
  await assert.rejects(jobs.cover('owner', job.id, rowId, { regenerate:'yes' }), { statusCode:400 });
  await assert.rejects(jobs.deleteCover('other', job.id, rowId), { statusCode:404 });
  const video = response.rows[0].result;
  await route({ method:'POST' }, res, '/api/production-jobs/' + job.id + '/cover-delete', new URLSearchParams(), 'owner', async () => ({ rowId }));
  assert.equal(response.rows[0].cover, undefined);
  assert.deepEqual(response.rows[0].result, video);
  assert.throws(() => jobs.media('owner', job.id, rowId, 'cover.jpg'), { statusCode:404 });
  await assert.rejects(readFile(file), { code:'ENOENT' });
  assert.equal((await jobs.download('owner', job.id, { rowIds:[rowId] })).entries.length, 2, 'download contains video and manifest after deletion');
  const restored = await openProductionJobs({ root });
  assert.equal(restored.detail('owner', job.id).rows[0].cover, undefined, 'deletion survives a restart');
  const replacement = await restored.cover('owner', job.id, rowId, { regenerate:true });
  assert.ok(replacement.rows[0].cover.src);
  assert.equal((await readFile(file)).readUInt16BE(0), 0xffd8);
});

test('HTTP mixcut plan/create/kind filter/review/download execute through the existing routes', async t => {
  const { jobs } = await setup(t, { renderMixcut:fakeRender });
  const route = createProductionRoutes({ jobs, serveFile:async () => {} });
  async function request(path, data, { owner = 'owner', method = 'POST' } = {}) {
    const chunks = [], headers = {}; let status;
    const response = new Writable({ write(chunk, _encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
    response.writeHead = (code, values = {}) => { status = code; Object.assign(headers, values); };
    const url = new URL(path, 'http://localhost');
    await route({ method }, response, url.pathname, url.searchParams, owner, async () => data);
    const bytes = Buffer.concat(chunks);
    return { status, headers, bytes, data:headers['Content-Type']?.includes('json') ? JSON.parse(bytes.toString()) : undefined };
  }
  const input = fixture(1);
  const registered = await request('/api/production-jobs/config', input);
  assert.equal(registered.status, 200);
  let planned = await request('/api/production-jobs/mixcut-plan', { ...input, configToken:registered.data.configToken });
  assert.equal(planned.data.ready, true); assert.ok(planned.data.planToken);
  const variant = planned.data.variants[0];
  const replacement = planned.data.candidates[0].assets.find(asset => !variant.materials.some(item => item.contentFingerprint === asset.contentFingerprint));
  planned = await request('/api/production-jobs/mixcut-plan/replace', { projectId:'project', scheduleId:input.scheduleId,
    planToken:planned.data.planToken, replacements:[{ variantId:variant.variantId, shotId:planned.data.shots[0].id, assetId:replacement.assetId }] });
  assert.equal(planned.status, 200);
  const created = await request('/api/production-jobs', { kind:'mixcut', projectId:'project', scheduleId:input.scheduleId,
    configToken:registered.data.configToken, planToken:planned.data.planToken, requestId:'http-request' });
  const job = created.data;
  const oral = await request('/api/production-jobs?project=project', undefined, { method:'GET' });
  assert.equal(oral.data.jobs.length, 0);
  const mixed = await request('/api/production-jobs?project=project&kind=mixcut', undefined, { method:'GET' });
  assert.equal(mixed.data.jobs[0].id, job.id);
  await jobs.tick();
  const reviewed = await request('/api/production-jobs/' + job.id + '/review', { rowId:job.rows[0].id, decision:'approved' });
  assert.equal(reviewed.data.rows[0].review.decision, 'approved');
  await jobs.tick();
  assert.equal(jobs.detail('owner', job.id).rows[0].review.decision, 'approved');
  const archive = await request('/api/production-jobs/' + job.id + '/download', { rowIds:[job.rows[0].id] });
  assert.equal(archive.status, 200); assert.equal(archive.headers['Content-Type'], 'application/zip');
  assert.equal(archive.bytes.readUInt32LE(0), 0x04034b50);
  await assert.rejects(request('/api/production-jobs/' + job.id + '/download', {}, { owner:'another' }), { statusCode:404 });
  const regenerated = await request('/api/production-jobs/' + job.id + '/regenerate', { rowId:job.rows[0].id });
  assert.equal(regenerated.data.kind, 'mixcut');
  assert.equal(regenerated.data.rows[0].status, 'queued');
});

test('material previews isolate configuration versions and cannot submit until explicitly committed', async t => {
  const { jobs } = await setup(t, { renderMixcut:fakeRender });
  const input = fixture(1), planned = await preflight(jobs, input);
  const preview = await jobs.mixcutPlan('owner', { ...input, configRevision:20,
    flowerText:'预览花字', preview:true, configToken:planned.configToken });
  assert.equal(preview.ready, true);
  assert.notEqual(preview.planToken, planned.planToken);
  // A preview must not advance the persistent monotonic version or config token.
  assert.equal((await jobs.sync('owner', input)).configToken, planned.configToken);
  await assert.rejects(jobs.create('owner', { ...planned.input, requestId:'preview-submit',
    planToken:preview.planToken, configToken:preview.configToken }), /请先确认修改/);
  // Restoring keeps the original executable plan usable.
  const original = await jobs.create('owner', planned.input);
  assert.equal(original.rows[0].snapshot.flowerText, input.flowerText);
  assert.equal(original.rows[0].snapshot.configRevision, 1);
  const committed = { ...input, flowerText:'确认后的花字', configRevision:2 };
  const fresh = await preflight(jobs, committed);
  const output = await jobs.create('owner', { ...fresh.input, requestId:'confirmed-submit' });
  assert.equal(output.rows[0].snapshot.flowerText, '确认后的花字');
});

test('replacing preview clips preserves the saved plan and rejects another owner or stale baseline', async t => {
  const { jobs } = await setup(t);
  const input = fixture(1), saved = await preflight(jobs, input);
  const preview = await jobs.mixcutPlan('owner', { ...input, preview:true, configToken:saved.configToken });
  const variant = preview.variants[0], shot = preview.shots[0];
  const candidate = preview.candidates.find(item => item.shotId === shot.id).assets.find(asset =>
    !variant.materials.some(material => material.assetId === asset.assetId));
  assert.ok(candidate);
  const selection = { projectId:input.projectId, scheduleId:input.scheduleId, planToken:preview.planToken,
    variantId:variant.variantId, shotId:shot.id, assetId:candidate.assetId };
  await assert.rejects(jobs.replaceMixcutMaterial('other', selection), { statusCode:409 });
  const replaced = await jobs.replaceMixcutMaterial('owner', selection);
  assert.equal(replaced.variants[0].materials[0].assetId, candidate.assetId);
  const original = await jobs.create('owner', saved.input);
  assert.equal(original.rows[0].snapshot.materials[0].assetId, saved.variants[0].materials[0].assetId);
  await jobs.sync('owner', { ...input, count:2, configRevision:2 });
  await assert.rejects(jobs.replaceMixcutMaterial('owner', { ...selection, planToken:replaced.planToken }), /配置已变化/);
});

test('material groups map one-to-one to scripts and freeze each group copy in its output', async t => {
  const { jobs } = await setup(t, { renderMixcut:fakeRender });
  const ensured = ensureDailyTask(undefined, { row:{ id:'shared-mixcut', date:'2026-12-10', contentType:'产品混剪', quantity:3, theme:'LS8 产品', sellingPoints:'外观、座舱、储物' } });
  let nodes = confirmProductionTasks(ensured.state.nodes, ensured.runId);
  const scripts = nodes.filter(node => node.production?.role === 'script');
  for (const [index, node] of scripts.entries()) {
    const attemptId = 'group-' + index, inputRevision = node.production.revision;
    nodes = markScriptRunning(nodes, node.id, attemptId);
    nodes = applyScriptGeneration(nodes, node.id, { attemptId, inputRevision, body:body.replace('看外观。', '第' + (index + 1) + '组看外观。'), skillKey:'mock' });
    nodes = applyScriptCheck(nodes, node.id, { attemptId, inputRevision:inputRevision + 1, result:{ passed:true, mode:'mock', issues:[] } });
  }
  nodes = approveProductionScripts(nodes, ensured.runId, scripts.map(script => script.id));
  const input = { ...fixture(3), scheduleId:ensured.runId, nodes, scriptId:scripts[0].id, scriptRevision:2, narration:'',
    scriptGroups:scripts.map((script, index) => ({ scriptId:script.id, scriptRevision:2, flowerText:'花字 ' + (index + 1), subtitles:'字幕 ' + (index + 1),
      presentation:{ titles:['花字 ' + (index + 1)], notes:{ left:'备注 ' + (index + 1), right:'' }, voiceId:'voice-' + index, bgmId:'auto' } })) };
  const planned = await preflight(jobs, input);
  assert.equal(planned.ready, true);
  assert.equal(planned.variants.length, 3);
  assert.deepEqual(planned.variants.map(variant => variant.scriptId), scripts.map(script => script.id));
  assert.ok(planned.variants.every(variant => variant.shots.length === 3 && variant.candidates.length === 3));
  const job = await jobs.create('owner', planned.input);
  assert.equal(job.rows.length, 3);
  assert.equal(new Set(job.rows.map(row => row.variantId)).size, 3);
  for (const [index, row] of job.rows.entries()) {
    assert.equal(row.scriptId, scripts[index].id);
    assert.ok(row.snapshot.script.body.includes('第' + (index + 1) + '组看外观。'));
    assert.equal(row.snapshot.presentation.titles[0], '花字 ' + (index + 1));
    assert.equal(row.snapshot.presentation.notes.left, '备注 ' + (index + 1));
    assert.equal(row.snapshot.presentation.voiceId, 'voice-' + index);
    assert.equal(row.snapshot.flowerText, '花字 ' + (index + 1));
    assert.deepEqual(row.snapshot.materials.map(material => material.assetId), planned.variants[index].materials.map(material => material.assetId));
  }
  await jobs.tick();
  assert.ok(jobs.detail('owner', job.id).rows.every(row => row.status === 'completed'));

  const changed = clone(input); changed.configRevision++;
  changed.nodes = normalizeProductionEdits(nodes, nodes.map(node => node.id === scripts[1].id ? { ...node, content:node.content + '\n修改第二组。' } : node));
  const registration = await jobs.sync('owner', changed);
  assert.ok(registration.issues.some(issue => issue.scriptId === scripts[1].id));
  await assert.rejects(jobs.mixcutPlan('owner', { projectId:input.projectId, scheduleId:input.scheduleId, ...registration }), /确认/);
  await assert.rejects(jobs.create('owner', { ...planned.input, requestId:'stale-group-input' }), /配置已变化/);
});

test('five mixcut material groups create twenty draw slots with independent retries, reviews and filenames', async t => {
  let failOnce = true;
  const { jobs } = await setup(t, { renderMixcut:async (dir,snapshot) => {
    if (snapshot.drawIndex === 2 && snapshot.sequence === 1 && failOnce) { failOnce = false; throw Error('one draw failed'); }
    return fakeRender(dir,snapshot);
  } });
  const input = fixture(5);
  input.nodes.find(node => node.id === input.scheduleId).production.rows[0].drawCount = 4;
  const planned = await preflight(jobs, input);
  assert.equal(planned.variants.length, 5, 'the material plan is still per group');
  const job = await jobs.create('owner', planned.input);
  assert.equal(job.rows.length, 20);
  assert.equal(new Set(job.rows.map(row => row.id)).size,20);
  assert.equal(new Set(job.rows.map(row => row.executionKey)).size,20);
  assert.equal((await jobs.create('owner', planned.input)).id,job.id);
  for (let index = 0; index < 10; index++) await jobs.tick();
  let completed = jobs.detail('owner',job.id);
  assert.equal(completed.rows.filter(row => row.status === 'failed').length,1);
  const failed = completed.rows.find(row => row.status === 'failed');
  await jobs.retry('owner',job.id,failed.id); await jobs.tick();
  completed = jobs.detail('owner',job.id);
  assert.equal(completed.rows.filter(row => row.status === 'completed').length,20);
  await jobs.review('owner',job.id,{ rowId:failed.id,decision:'approved' });
  const archive = await jobs.download('owner',job.id,{ rowIds:completed.rows.map(row => row.id) });
  const names = archive.entries.filter(entry => entry.name.endsWith('.mp4')).map(entry => entry.name);
  assert.equal(new Set(names).size,20);
  assert.ok(names.some(name => name.startsWith('group-01-draw-02-')));
  const regenerated = await jobs.regenerate('owner',job.id,failed.id);
  assert.equal(regenerated.rows[0].drawIndex,2);
  assert.equal(regenerated.rows[0].variantId,failed.variantId);
  assert.equal(jobs.detail('owner',job.id).rows.find(row => row.id === failed.id).review.decision,'approved');
});

test('preset PNG covers publish with each video, ready for review and download during a running batch', async t => {
  const provider = createProductionProviders();
  const { jobs } = await setup(t, { renderMixcut:(dir, snapshot, options) =>
    provider.renderMixcut(dir, snapshot, { ...options, durationMs:0 }) });
  const planned = await preflight(jobs, fixture(4));
  const job = await jobs.create('owner', planned.input);
  await jobs.tick();
  const [first, second, third, queued] = jobs.detail('owner', job.id).rows;
  assert.equal(queued.status, 'queued');
  assert.equal(queued.cover, undefined);
  for (const row of [first,second,third]) {
    assert.equal(row.status,'completed');
    assert.equal(row.cover.file,'cover.png');
  }
  const file = jobs.media('owner', job.id, first.id, 'cover.png');
  assert.deepEqual(await readFile(file), await readFile(new URL('assets/mixcut/ls9-cover.png',import.meta.url)));
  const single = await jobs.download('owner', job.id, { rowIds:[first.id] });
  assert.deepEqual(single.manifest.rows.map(row => row.rowId), [first.id]);
  const [item] = single.manifest.rows;
  assert.deepEqual(single.entries.map(entry => entry.name), [item.file, item.cover, 'manifest.json']);
  assert.equal(single.entries[0].path, jobs.media('owner', job.id, first.id, 'final.mp4'));
  assert.equal(single.entries[1].path, file);
  assert.throws(() => jobs.media('other', job.id, first.id, 'cover.png'), {statusCode:404});
  await jobs.review('owner',job.id,{rowId:first.id,decision:'approved'});
  await jobs.review('owner',job.id,{rowId:second.id,decision:'rejected',reason:'修改字幕'});
  await assert.rejects(jobs.review('owner',job.id,{rowId:queued.id,decision:'approved'}),{statusCode:409});
  const archive = await jobs.download('owner',job.id);
  assert.equal(archive.manifest.rows.length,1);
  assert.equal(archive.entries.find(entry => entry.name.endsWith('-cover.png')).path,file);
  await jobs.deleteCover('owner',job.id,third.id);
  assert.throws(() => jobs.media('owner',job.id,third.id,'cover.png'),{statusCode:404});
  await jobs.tick();
  const done = jobs.detail('owner',job.id);
  assert.equal(done.rows[0].review.decision,'approved');
  assert.equal(done.rows[1].review.decision,'rejected');
  assert.equal(done.rows[2].cover,undefined);
  assert.equal(done.rows[3].cover.file,'cover.png');
});

test('LS9 demo keeps its designated PNG in preview and single-video ZIP after regeneration or deletion and recreation', async t => {
  const provider = createProductionProviders();
  const { jobs } = await setup(t, { renderMixcut:(dir, snapshot, options) =>
    provider.renderMixcut(dir, snapshot, { ...options, durationMs:0 }) });
  const planned = await preflight(jobs, fixture(1));
  const job = await jobs.create('owner', planned.input);
  const rowId = job.rows[0].id;
  const preset = await readFile(new URL('assets/mixcut/ls9-cover.png', import.meta.url));
  const seen = new Set();
  async function checkPreset({ rows }) {
    const { cover } = rows[0];
    assert.equal(cover.mode, 'preset');
    assert.equal(cover.file, 'cover.png');
    assert.match(cover.src, /\/cover\.png\?v=.+$/u);
    assert.ok(!seen.has(cover.src), 'each new cover gets a fresh preview URL');
    seen.add(cover.src);
    const file = jobs.media('owner', job.id, rowId, cover.file);
    assert.deepEqual(await readFile(file), preset);
    const archive = await jobs.download('owner', job.id, { rowIds:[rowId] });
    const [entry] = archive.manifest.rows;
    assert.match(entry.cover, /-cover\.png$/u);
    assert.equal(archive.entries.find(item => item.name === entry.cover).path, file);
  }
  await jobs.tick();
  await checkPreset(jobs.detail('owner', job.id));
  await checkPreset(await jobs.cover('owner', job.id, rowId, { regenerate:true }));
  await jobs.deleteCover('owner', job.id, rowId);
  assert.throws(() => jobs.media('owner', job.id, rowId, 'cover.png'), { statusCode:404 });
  await checkPreset(await jobs.cover('owner', job.id, rowId));
});

test('an older LS9 demo with a frame cover can recover the preset through the cover endpoint', async t => {
  const provider = createProductionProviders();
  const { jobs, root } = await setup(t, { renderMixcut:(dir, snapshot, options) =>
    provider.renderMixcut(dir, snapshot, { ...options, durationMs:0 }) });
  const planned = await preflight(jobs, fixture(1));
  const job = await jobs.create('owner', planned.input);
  await jobs.tick();
  const file = join(root, 'production-jobs.json');
  const state = JSON.parse(await readFile(file, 'utf8')), row = state.jobs[0].rows[0];
  delete row.result.coverPreset;
  row.cover = { mode:'frame', file:'cover.jpg', src:'cover.jpg', frameTime:0 };
  await writeFile(join(root, job.id, row.id, 'cover.jpg'), 'previous frame');
  await writeFile(file, JSON.stringify(state));
  const restored = await openProductionJobs({ root });
  const route = createProductionRoutes({ jobs:restored });
  let updated;
  const res = { writeHead() {}, end(value) { updated = JSON.parse(value); } };
  await route({ method:'POST' }, res, '/api/production-jobs/' + job.id + '/cover', new URLSearchParams(), 'owner', async () => ({rowId:row.id}));
  assert.equal(updated.rows[0].cover.mode, 'preset');
  assert.deepEqual(updated.rows[0].result, row.result);
  assert.deepEqual(await readFile(restored.media('owner', job.id, row.id, 'cover.png')),
    await readFile(new URL('assets/mixcut/ls9-cover.png', import.meta.url)));
});
