import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureDailyTask, appendProductionSchedule, confirmProductionTasks, markScriptRunning, applyScriptGeneration,
  applyScriptCheck, approveProductionScripts, normalizeProductionEdits, dailyMixcutScript } from './im-canvas-production-workflow.js';
import { mixcutApproved, mixcutConfig, updateMixcutConfig, reconcileMixcutRun, mixcutJobSummary,
  mergeMixcutMaterialOverrides, registerConfirmedMixcutConfig, applyRegisteredMixcutConfig } from './im-canvas-mixcut-jobs.js';
import { MIXCUT_DEFAULTS } from './im-canvas-mixcut-plan.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { openProductionJobs } from './production-jobs.mjs';

function fixture(quantity = 1) {
  const row = { id: 'mixcut-daily', date: '2026-12-10', contentType: '产品混剪', quantity,
    theme: 'LS8 产品细节混剪', sellingPoints: '车身外观展示；座舱细节呈现' };
  let nodes, scheduleId;
  if (quantity > 1) {
    // Existing confirmed daily tasks retain multiple historical candidates.
    // New daily tasks deliberately no longer provide a way to create them.
    const canvas = { nodes: [], nodeEdges: [], lastNodeNumbers: {}, groupNames: { byId: {} } };
    const schedule = appendProductionSchedule(canvas, { date: row.date, rows: [row] });
    scheduleId = schedule.nodes.find(node => node.production?.role === 'schedule').id;
    nodes = confirmProductionTasks(schedule.nodes, scheduleId).map(node => node.id === scheduleId ? {
      ...node, production: { ...node.production, dailyRowId: row.id },
    } : node);
  } else {
    const task = ensureDailyTask(undefined, { row });
    scheduleId = task.runId;
    nodes = confirmProductionTasks(task.state.nodes, scheduleId);
  }
  for (const node of nodes.filter(item => item.production?.role === 'script')) {
    const attemptId = 'attempt-' + node.id;
    nodes = markScriptRunning(nodes, node.id, attemptId);
    nodes = applyScriptGeneration(nodes, node.id, { attemptId, inputRevision: node.production.revision,
      body: '镜头1｜车身外观展示\n画面：LS8车身外观展示\n旁白：从车身外观展示了解LS8 产品细节混剪。\n\n镜头2｜座舱细节呈现\n画面：LS8座舱细节呈现\n旁白：看看座舱细节呈现。' });
    const current = nodes.find(item => item.id === node.id);
    nodes = applyScriptCheck(nodes, node.id, { attemptId, inputRevision: current.production.revision,
      result: { passed: true, issues: [] } });
  }
  nodes = approveProductionScripts(nodes, scheduleId);
  const run = reconcileMixcutRun(undefined, nodes, scheduleId);
  return { nodes, run, scheduleId };
}

test('multiple approved scripts still submit exactly one script with an independent variant count', () => {
  const { nodes, run, scheduleId } = fixture(3);
  assert.equal(mixcutApproved(nodes, scheduleId).length, 3);
  const payload = mixcutConfig('project', scheduleId, nodes, run);
  assert.equal(payload.scriptId, mixcutApproved(nodes, scheduleId)[0].script.id);
  assert.equal(payload.count, MIXCUT_DEFAULTS.count);
  const configured = mixcutConfig('project', scheduleId, nodes, { ...run, count: 7 });
  assert.equal(configured.count, 7, 'output quantity remains independent of the three approved scripts');
  assert.equal(configured.scriptId, payload.scriptId);
  assert.equal(payload.configRevision, 1);
  assert.equal(payload.narration, '');
  assert.equal(Object.hasOwn(payload, 'selectedScriptIds'), false);
  assert.equal(Object.hasOwn(payload, 'rows'), false);
});

test('resolving a saved second script preserves the exact configuration signature and historical run', () => {
  const { nodes, run, scheduleId } = fixture(3);
  const second = nodes.find(node => node.production?.role === 'script' && node.production.task.sequence === 2);
  assert.ok(second);
  const plan = { ready: true, planToken: 'existing-frozen-plan', variants: [{ variantId: 'group-1', materials: [] }] };
  const jobs = [{ id: 'existing-batch', rows: [{ id: 'existing-video', scriptId: second.id,
    status: 'completed', result: { src: '/existing.mp4' } }] }];
  const saved = { ...run, scriptId: second.id, scriptRevision: second.production.revision,
    count: 3, plan, jobs, requestId: 'existing-request' };
  const before = mixcutConfig('project', scheduleId, nodes, saved);
  saved.planSignature = JSON.stringify(before);
  const snapshot = JSON.stringify({ nodes, run: saved });

  assert.equal(dailyMixcutScript(nodes, scheduleId, saved.scriptId), second);
  const after = mixcutConfig('project', scheduleId, nodes, saved);
  assert.deepEqual(after, before);
  assert.equal(JSON.stringify(after), saved.planSignature);
  assert.equal(after.scriptId, second.id);
  assert.equal(after.nodes.filter(node => node.production?.role === 'script').length, 1);
  const reconciled = reconcileMixcutRun(saved, nodes, scheduleId);
  assert.equal(reconciled, saved);
  assert.equal(reconciled.plan, plan);
  assert.equal(reconciled.jobs, jobs);
  assert.equal(reconciled.requestId, 'existing-request');
  assert.equal(JSON.stringify({ nodes, run: saved }), snapshot, 'selection is a pure read of persisted history');
});

test('empty, fractional and out-of-range quantity input is preserved for validation rather than defaulted', () => {
  const { nodes, run, scheduleId } = fixture();
  for (const count of ['', 0, 1.5, 51]) {
    const changed = updateMixcutConfig(run, { count });
    assert.equal(mixcutConfig('p', scheduleId, nodes, changed).count, count);
  }
});

test('text styling invalidates submission while keeping material previews and historical outputs', () => {
  const { run } = fixture();
  const job = { id: 'older-job', rows: [{ id: 'variant-1', review: { decision: 'approved' } }] };
  const prepared = { ...run, jobs: [job], plan: { ready: true, planToken: 'old-token' }, planSignature: 'old', requestId: 'old-request' };
  const changed = updateMixcutConfig(prepared, { flowerText: '外观细节' });
  assert.equal(changed.configRevision, prepared.configRevision + 1);
  assert.equal(changed.plan, prepared.plan);
  assert.equal(changed.planSignature, undefined);
  assert.equal(changed.requestId, undefined);
  assert.equal(changed.jobs[0], job);
  assert.equal(updateMixcutConfig(changed, { flowerText: '外观细节' }), changed);
  assert.equal(updateMixcutConfig(prepared, { count: 2 }).plan, undefined);
});

test('presentation changes retain manual materials but changing source or quantity clears them', () => {
  const { run } = fixture();
  const manual = [{ variantId: 'v1', shotId: 'shot-1', assetId: 'upload' }];
  const initial = { ...run, materialOverrides: manual, plan: { ready: true }, planSignature: 'signed' };
  const next = updateMixcutConfig(initial, { presentation: { guideArrow: true } });
  assert.equal(next.materialOverrides, manual);
  assert.equal(next.plan, initial.plan);
  assert.equal(next.planSignature, undefined);
  assert.equal(updateMixcutConfig(initial, { count: 2 }).materialOverrides, undefined);
  assert.equal(updateMixcutConfig(initial, { scriptRevision: run.scriptRevision + 1 }).materialOverrides, undefined);
});

test('a different candidate script finishing does not invalidate the selected script input', () => {
  const { nodes, run, scheduleId } = fixture(2);
  const previous = mixcutConfig('p', scheduleId, nodes, run);
  const changed = nodes.map(node => node.production?.role === 'script' && node.id !== run.scriptId
    ? { ...node, content: '其他候选脚本的新版本' } : node);
  assert.deepEqual(mixcutConfig('p', scheduleId, changed, run), previous);
});

test('revoked or edited script is excluded from eligible inputs and its old plan cannot match the current payload', () => {
  const { nodes, run, scheduleId } = fixture();
  const oldPayload = mixcutConfig('p', scheduleId, nodes, run);
  const prepared = { ...run, plan: { ready: true, planToken: 'old' }, planSignature: JSON.stringify(oldPayload) };
  const changedNodes = normalizeProductionEdits(nodes, nodes.map(node => node.id === run.scriptId ? { ...node, content: node.content + '\n用户新输入的旁白' } : node));
  assert.equal(mixcutApproved(changedNodes, scheduleId).length, 0);
  assert.notEqual(JSON.stringify(mixcutConfig('p', scheduleId, changedNodes, prepared)), prepared.planSignature);
  const changed = reconcileMixcutRun(prepared, changedNodes, scheduleId);
  assert.equal(changed.plan, undefined);
  assert.equal(changed.scriptId, run.scriptId);
  assert.equal(changed.scriptRevision, run.scriptRevision + 1);
});

test('reconciliation does not switch away from a revoked selection or rewrite stable configuration', () => {
  const { nodes, run, scheduleId } = fixture(2);
  assert.equal(reconcileMixcutRun(run, nodes, scheduleId), run);
  const changedNodes = normalizeProductionEdits(nodes, nodes.map(node => node.id === run.scriptId ? { ...node, content: '已编辑的脚本' } : node));
  const next = reconcileMixcutRun(run, changedNodes, scheduleId);
  assert.equal(next.scriptId, run.scriptId);
  assert.equal(mixcutApproved(changedNodes, scheduleId).length, 1);
  assert.notEqual(mixcutApproved(changedNodes, scheduleId)[0].script.id, next.scriptId);
});

test('batch counts use variant rows even though all outputs share one script', () => {
  const row = (id, extra = {}) => ({ id, scriptId: 'one-script', status: 'completed', result: { src: 'demo.mp4' }, ...extra });
  const job = { rows: [row('v1', { review: { decision: 'approved' } }), row('v2', { review: { decision: 'rejected' } }), row('v3'),
    row('v4', { status: 'failed', result: undefined }), row('v5', { status: 'rendering', result: undefined })] };
  assert.deepEqual(mixcutJobSummary(job), { total: 5, completed: 3, approved: 1, rejected: 1, failed: 1, active: 1 });
});

test('single and batch material replacements merge into flat group/shot assignments', () => {
  const first = { variantId: 'group-1', shotId: 'shot-1', assetId: 'a' };
  const untouched = { variantId: 'group-2', shotId: 'shot-1', assetId: 'b' };
  const previous = [first, untouched];
  const single = mergeMixcutMaterialOverrides(previous, { ...first, assetId: 'c', extra: 'not persisted' });
  assert.deepEqual(single, [untouched, { ...first, assetId: 'c' }]);
  const batch = mergeMixcutMaterialOverrides(single, { replacements: [
    { variantId: 'group-1', shotId: 'shot-1', assetId: 'd' },
    { variantId: 'group-1', shotId: 'shot-2', assetId: 'c' },
    { variantId: 'group-1', shotId: 'shot-1', assetId: 'e' },
  ] });
  assert.deepEqual(batch, [untouched,
    { variantId: 'group-1', shotId: 'shot-2', assetId: 'c' },
    { variantId: 'group-1', shotId: 'shot-1', assetId: 'e' },
  ]);
  assert.equal(batch[0], untouched, 'a different group with the same shot stays untouched');
  assert.equal(batch.some(item => Object.hasOwn(item, 'replacements')), false);
  assert.deepEqual(previous, [first, untouched], 'the saved replay list is not mutated');
});

test('empty or invalid replacement input does not change saved material overrides', () => {
  const saved = [{ variantId: 'group-1', shotId: 'shot-1', assetId: 'a' }];
  for (const replacement of [undefined, null, {}, { replacements: [] }, { replacements: null },
    { replacements: 'invalid' }, { variantId: 'group-1', shotId: 'shot-1', assetId: ' ' },
    { replacements: [{ variantId: 'group-1', shotId: 'shot-1', assetId: 'b' }, { shotId: 'shot-2', assetId: 'c' }] }]) {
    assert.equal(mergeMixcutMaterialOverrides(saved, replacement), saved);
  }
  assert.deepEqual(mergeMixcutMaterialOverrides(undefined, undefined), []);
});

test('explicit confirmed matching renews stale versions while a changed task cannot retry registration', async t => {
  const previousFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = previousFetch; });
  const f = fixture(), payload = mixcutConfig('cv6', f.scheduleId, f.nodes, f.run);
  for (const kind of ['mixcut-config', 'mixcut-scripts']) {
    const calls = [];
    globalThis.fetch = async (_path, options) => {
      calls.push(JSON.parse(options.body));
      return { ok:calls.length > 1, status:calls.length > 1 ? 200 : 409, json:async () => calls.length > 1
        ? { configToken:'renewed', resolvedConfig:{ ...payload, configRevision:14 } }
        : { message:'旧版本', conflict:{ kind, configToken:'current' } } };
    };
    const registered = await registerConfirmedMixcutConfig(payload);
    assert.equal(registered.resolvedConfig.configRevision, 14);
    assert.deepEqual(calls[1], JSON.parse(JSON.stringify({ ...payload, rebaseToken:'current', restoreScripts:true })));
    calls.length = 0;
    await assert.rejects(registerConfirmedMixcutConfig(payload, () => false), /旧版本/u);
    assert.equal(calls.length, 1);
  }
});

test('registered matching versions preserve narration and historical output, and reject concurrent edits', () => {
  const f = fixture(), original = mixcutConfig('cv6', f.scheduleId, f.nodes, f.run);
  const jobs = [{ id:'historical', rows:[{ result:{ src:'/saved.mp4' } }] }];
  const daily = { nodes:f.nodes, mixcut:{ [f.scheduleId]:{ ...f.run, jobs } } };
  const resolved = { ...original, configRevision:14, scriptRevision:original.scriptRevision + 1,
    nodes:original.nodes.map(node => node.id === original.scriptId ? { ...node, production:{ ...node.production,
      revision:node.production.revision + 1, approvedRevision:node.production.revision + 1,
      check:{ ...node.production.check, inputRevision:node.production.revision + 1 } } } : node) };
  const next = applyRegisteredMixcutConfig(daily, f.scheduleId, original, resolved);
  assert.equal(next.mixcut[f.scheduleId].configRevision, 14);
  assert.equal(next.mixcut[f.scheduleId].jobs, jobs);
  assert.deepEqual(next.nodes.map(node => node.content), daily.nodes.map(node => node.content));
  assert.equal(next.nodes.find(node => node.id === original.scriptId).production.approvedRevision, resolved.scriptRevision);
  const changed = { ...daily, mixcut:{ [f.scheduleId]:{ ...daily.mixcut[f.scheduleId], flowerText:'用户新编辑' } } };
  assert.equal(applyRegisteredMixcutConfig(changed, f.scheduleId, original, resolved), changed);
});

test('confirmed matching restores old versions, synchronizes the hook and submits the normalized server token', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'mixcut-restored-plan-'));
  t.after(() => rm(directory, { recursive:true, force:true }));
  const output = join(directory, 'hook.cjs');
  const bundled = await build({ stdin:{ contents:`
    export {useMixcutProduction} from './im-canvas-mixcut-jobs.js';
    export {resetCursor} from 'react';`, resolveDir:fileURLToPath(new URL('.', import.meta.url)) },
    bundle:true, platform:'node', format:'cjs', write:false,
    plugins:[{ name:'restored-hooks', setup(builder) {
      builder.onResolve({ filter:/^react$/ }, () => ({ path:'react', namespace:'restored-hooks' }));
      builder.onLoad({ filter:/.*/, namespace:'restored-hooks' }, () => ({ contents:`
        const refs = []; let cursor = 0;
        export const resetCursor = () => { cursor = 0; };
        export const useRef = initial => refs[cursor++] ||= {current:initial};
        export const useEffect = () => {};
        export const useCallback = callback => callback;
      ` }));
    } }] });
  await writeFile(output, bundled.outputFiles[0].contents);
  const { useMixcutProduction, resetCursor } = createRequire(import.meta.url)(output);
  const f = fixture(), projectId = 'cv6', scriptId = f.run.scriptId;
  let daily = { nodes:f.nodes, mixcut:{ [f.scheduleId]:{ ...f.run, stage:1, configRevision:4, scriptGroupsEnabled:true, count:1,
    presentation:{ titles:['产品细节'], notes:{ left:'', right:'' } } } } };
  const original = mixcutConfig(projectId, f.scheduleId, daily.nodes, daily.mixcut[f.scheduleId]);
  const jobs = await openProductionJobs({ root:join(directory, 'server') });
  // A second local document submitted different text at the same script version.
  const serverNodes = normalizeProductionEdits(f.nodes, f.nodes.map(node => node.id === scriptId
    ? { ...node, content:node.content + '\n服务端已确认的补充。' } : node)).map(node => node.id !== scriptId ? node : { ...node,
      production:{ ...node.production, revision:original.scriptRevision, approvedRevision:original.scriptRevision,
        status:'approved', check:{ passed:true, inputRevision:original.scriptRevision, issues:[] } } });
  const serverRun = { ...daily.mixcut[f.scheduleId], configRevision:13 };
  await jobs.sync('owner', mixcutConfig(projectId, f.scheduleId, serverNodes, serverRun));
  let api, synchronized = 0;
  const render = () => {
    resetCursor();
    api = useMixcutProduction({ projectId, scopeKey:'account:cv6', dailyCreation:daily,
      onChange:(_id, update) => {
        daily = { ...daily, mixcut:{ ...daily.mixcut, [f.scheduleId]:update(daily.mixcut[f.scheduleId]) } }; render();
      },
      onSyncConfig:(scheduleId, input, registered) => {
        synchronized++;
        daily = applyRegisteredMixcutConfig(daily, scheduleId, input, registered);
        render(); // Same synchronous visibility guaranteed by the editor's flushSync.
      } });
  };
  render();
  const calls = [], previousFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (path, options) => {
    const input = JSON.parse(options.body), call = { path, input };
    calls.push(call);
    try {
      let result;
      if (path.endsWith('/config')) result = await jobs.sync('owner', input);
      else {
        assert.equal(synchronized, 1);
        assert.equal(input.configRevision, 14);
        assert.equal(input.scriptRevision, original.scriptRevision + 1);
        assert.deepEqual(input.scriptGroups.map(group => group.scriptRevision), [original.scriptRevision + 1]);
        // Real server normalization validates configToken against this exact payload.
        result = await jobs.mixcutPlan('owner', input);
      }
      call.status = 200;
      return new Response(JSON.stringify(result), { status:200 });
    } catch (error) {
      if (!error.statusCode) throw error;
      call.status = error.statusCode;
      return new Response(JSON.stringify({ message:error.message, conflict:error.conflict }), { status:error.statusCode });
    }
  };
  const plan = await api.plan(f.scheduleId, { restoreVersions:true });
  assert.deepEqual(calls.map(call => call.status), [409,200,200]);
  assert.equal(calls[1].input.restoreScripts, true);
  assert.ok(calls[1].input.rebaseToken);
  assert.equal(plan.ready, true);
  assert.equal(daily.mixcut[f.scheduleId].stage, 2);
  assert.equal(daily.mixcut[f.scheduleId].configRevision, 14);
  assert.equal(daily.mixcut[f.scheduleId].scriptRevision, original.scriptRevision + 1);
  assert.deepEqual(daily.nodes.map(node => node.content), f.nodes.map(node => node.content));
  assert.equal(daily.mixcut[f.scheduleId].planSignature,
    JSON.stringify(mixcutConfig(projectId, f.scheduleId, daily.nodes, daily.mixcut[f.scheduleId])));
});

test('result actions call the scoped service and retain original videos when regeneration creates a new job', async t => {
  // Skip passive effects so this exercises action callbacks without starting polling.
  const directory = await mkdtemp(join(tmpdir(), 'mixcut-result-actions-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const output = join(directory, 'hook.cjs');
  const bundled = await build({ stdin: { contents: `
    export {useMixcutProduction} from './im-canvas-mixcut-jobs.js';
    export {resetCursor} from 'react';`, resolveDir: fileURLToPath(new URL('.', import.meta.url)) },
    bundle: true, platform: 'node', format: 'cjs', write: false,
    plugins: [{ name: 'action-hooks', setup(builder) {
      builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'action-hooks' }));
      builder.onLoad({ filter: /.*/, namespace: 'action-hooks' }, () => ({ contents: `
        const refs = []; let cursor = 0;
        export const resetCursor = () => { cursor = 0; };
        export const useRef = initial => refs[cursor++] ||= {current: initial};
        export const useEffect = () => {};
        export const useCallback = callback => callback;
      ` }));
    } }] });
  await writeFile(output, bundled.outputFiles[0].contents);
  const { useMixcutProduction, resetCursor } = createRequire(import.meta.url)(output);
  const original = { id: 'batch', scheduleId: 'schedule', kind: 'mixcut', createdAt: 1, updatedAt: 1,
    rows: [{ id: 'video', status: 'completed', result: { src: '/original.mp4' } }] };
  let saved = { count: 3, jobs: [original] }, writes = 0;
  const props = { projectId: 'project', scopeKey: 'account:project',
    dailyCreation: { nodes: [], mixcut: { schedule: saved } },
    onChange: (_id, update) => { saved = update(saved); writes++; } };
  const render = patch => { resetCursor(); return useMixcutProduction({ ...props, ...patch }); };
  let api = render();
  const calls = [], previousFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = previousFetch; });
  const regenerated = { ...original, id: 'new-batch', createdAt: 2, updatedAt: 2,
    regeneratedFrom: { jobId: 'batch', rowId: 'video' }, rows: [{ id: 'new-video', status: 'queued' }] };
  let reply = regenerated;
  globalThis.fetch = async (path, options) => {
    calls.push({ path, body: JSON.parse(options.body) });
    return { ok: true, json: async () => reply };
  };
  assert.equal(await api.regenerate('batch', 'video'), regenerated);
  assert.deepEqual(calls.pop(), { path: 'api/production-jobs/batch/regenerate', body: { rowId: 'video' } });
  assert.deepEqual(saved.jobs.map(job => job.id), ['new-batch', 'batch']);
  assert.equal(saved.jobs[1], original);
  assert.equal(saved.jobs[1].rows[0].result.src, '/original.mp4');
  assert.equal(saved.count, 3);

  reply = { ...original, updatedAt: 3, rows: [{ ...original.rows[0], cover: { src: '/cover.jpg' } }] };
  await api.cover('batch', 'video');
  assert.deepEqual(calls.pop(), { path: 'api/production-jobs/batch/cover', body: { rowId: 'video' } });
  assert.equal(saved.jobs.find(job => job.id === 'batch').rows[0].cover.src, '/cover.jpg');
  await api.cover('batch', 'video', { regenerate:true });
  assert.deepEqual(calls.pop(), { path:'api/production-jobs/batch/cover', body:{ rowId:'video', regenerate:true } });
  reply = { ...reply, updatedAt:3.5, rows:[{ ...original.rows[0] }] };
  await api.deleteCover('batch', 'video');
  assert.deepEqual(calls.pop(), { path:'api/production-jobs/batch/cover-delete', body:{ rowId:'video' } });
  assert.equal(saved.jobs.find(job => job.id === 'batch').rows[0].cover, undefined);
  reply = { ...reply, updatedAt: 4, rows: [{ ...reply.rows[0], review: { decision: 'approved' } }] };
  await api.review('batch', 'video', 'approved');
  assert.deepEqual(calls.pop(), { path: 'api/production-jobs/batch/review', body: { rowId: 'video', decision: 'approved' } });
  assert.equal(saved.jobs.find(job => job.id === 'batch').rows[0].review.decision, 'approved');
  reply = { ...reply, updatedAt: 5, rows: [{ ...reply.rows[0], review: { decision: 'rejected', reason: '字幕需要修改' } }] };
  await api.review('batch', 'video', 'rejected', '字幕需要修改');
  assert.deepEqual(calls.pop(), { path: 'api/production-jobs/batch/review', body: { rowId: 'video', decision: 'rejected', reason: '字幕需要修改' } });
  assert.deepEqual(saved.jobs.find(job => job.id === 'batch').rows[0].review, { decision: 'rejected', reason: '字幕需要修改' });

  let finish;
  globalThis.fetch = async (path, options) => {
    calls.push({ path, body: JSON.parse(options.body) });
    return new Promise(resolve => { finish = () => resolve({ ok: true, json: async () => reply }); });
  };
  const pending = api.cover('batch', 'video');
  await api.cover('batch', 'video');
  assert.equal(calls.length, 1, 'duplicate in-flight requests are ignored');
  const writesBeforeSwitch = writes;
  api = render({ scopeKey: 'other-account:project' });
  finish(); await pending;
  assert.equal(writes, writesBeforeSwitch, 'a stale response cannot write into the new account');
  calls.length = 0;
  api = render({ readOnly: true });
  await api.regenerate('batch', 'video'); await api.cover('batch', 'video');
  await api.deleteCover('batch', 'video');
  await api.review('batch', 'video', 'approved');
  assert.equal(calls.length, 0, 'read-only results never submit mutations');

  const previousDocument = globalThis.document, previousTimeout = globalThis.setTimeout;
  const previousCreateURL = URL.createObjectURL, previousRevokeURL = URL.revokeObjectURL;
  let downloads = 0;
  try {
    globalThis.document = { createElement: () => ({ click: () => downloads++, remove() {} }), body: { append() {} } };
    URL.createObjectURL = () => 'blob:download'; URL.revokeObjectURL = () => {};
    globalThis.setTimeout = callback => { callback(); return 0; };
    globalThis.fetch = async (path, options) => {
      calls.push({ path, body: JSON.parse(options.body) });
      return { ok: true, blob: async () => new Blob(['zip']) };
    };
    for (const coverEnabled of [false, true]) {
      api = render({ dailyCreation: { nodes: [], mixcut: { schedule: { ...saved, presentation: { coverEnabled } } } } });
      await api.download('batch', ['video']);
      assert.deepEqual(calls.pop(), { path: 'api/production-jobs/batch/download', body: { rowIds: ['video'] } },
        'downloads use generated covers automatically regardless of the legacy preference');
    }
    assert.equal(downloads, 2);
  } finally {
    globalThis.document = previousDocument; globalThis.setTimeout = previousTimeout;
    URL.createObjectURL = previousCreateURL; URL.revokeObjectURL = previousRevokeURL;
  }
});

test('successful material matching saves the third step with the plan; failure preserves the script step', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'mixcut-plan-navigation-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const output = join(directory, 'hook.cjs');
  const bundled = await build({ stdin:{ contents:"export {useMixcutProduction} from './im-canvas-mixcut-jobs.js';", resolveDir:fileURLToPath(new URL('.', import.meta.url)) },
    bundle:true, platform:'node', format:'cjs', write:false,
    plugins:[{ name:'action-hooks', setup(builder) {
      builder.onResolve({ filter:/^react$/ }, () => ({ path:'react', namespace:'action-hooks' }));
      builder.onLoad({ filter:/.*/, namespace:'action-hooks' }, () => ({ contents:`
        export const useRef = initial => ({current:initial});
        export const useEffect = () => {};
        export const useCallback = callback => callback;
      ` }));
    } }] });
  await writeFile(output, bundled.outputFiles[0].contents);
  const { useMixcutProduction } = createRequire(import.meta.url)(output);
  const previousFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = previousFetch; });
  for (const fail of [false, true]) {
    const { nodes, run, scheduleId } = fixture();
    let saved = { ...run, stage:1 }, finish;
    const plan = { ready:true, planToken:'matched-plan', variants:[] };
    const api = useMixcutProduction({ projectId:'project', scopeKey:'account:project',
      dailyCreation:{ nodes, mixcut:{ [scheduleId]:saved } }, onChange:(_id, update) => { saved = update(saved); } });
    globalThis.fetch = async path => path.endsWith('/config')
      ? { ok:true, json:async () => ({ configToken:'confirmed-config' }) }
      : new Promise(resolve => { finish = () => resolve({ ok:!fail, json:async () => fail ? { message:'素材匹配失败' } : plan }); });
    const pending = api.plan(scheduleId);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(saved.stage, 1, 'stay on scripts while matching');
    assert.equal(saved.plan, undefined);
    finish();
    if (fail) {
      await assert.rejects(pending, /素材匹配失败/u);
      assert.equal(saved.stage, 1);
      assert.equal(saved.plan, undefined);
    } else {
      assert.equal(await pending, plan);
      assert.equal(saved.stage, 2, 'reopening resumes at material matching');
      assert.equal(saved.plan, plan);
      assert.ok(saved.planSignature);
    }
  }
});

test('passive version conflicts clear legacy banners and preserve explicit action feedback', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'mixcut-passive-sync-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const output = join(directory, 'hook.cjs');
  const bundled = await build({ stdin: { contents: `
    export {useMixcutProduction} from './im-canvas-mixcut-jobs.js';
    export {effects, reset} from 'react';`, resolveDir: fileURLToPath(new URL('.', import.meta.url)) },
    bundle: true, platform: 'node', format: 'cjs', write: false,
    plugins: [{ name: 'passive-hooks', setup(builder) {
      builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'passive-hooks' }));
      builder.onLoad({ filter: /.*/, namespace: 'passive-hooks' }, () => ({ contents: `
        export let effects = [];
        export const reset = () => { effects.length = 0; };
        export const useRef = initial => ({current: initial});
        export const useEffect = (callback, deps) => effects.push({callback, deps});
        export const useCallback = callback => callback;
      ` }));
    } }] });
  await writeFile(output, bundled.outputFiles[0].contents);
  const hook = createRequire(import.meta.url)(output);
  const previousFetch = globalThis.fetch, previousTimeout = globalThis.setTimeout, previousClear = globalThis.clearTimeout;
  t.after(() => { globalThis.fetch = previousFetch; globalThis.setTimeout = previousTimeout; globalThis.clearTimeout = previousClear; });
  const message = '脚本版本早于服务端记录，请刷新当前任务。';
  for (const source of [undefined, 'action']) {
    let saved = { serviceError: message, serviceErrorSource: source, jobs: [{id:'completed'}] };
    const jobs = saved.jobs;
    hook.reset();
    hook.useMixcutProduction({ projectId:'project', scopeKey:'account:project',
      dailyCreation:{ nodes:[], mixcut:{schedule:saved} }, onChange: (_id, update) => { saved = update(saved); } });
    let scheduled;
    globalThis.setTimeout = callback => { scheduled = callback; return 1; };
    globalThis.clearTimeout = () => {};
    globalThis.fetch = async () => new Response(JSON.stringify({message}), {status:409});
    const registration = hook.effects.find(effect => effect.deps?.length === 3 && effect.deps[0]?.startsWith?.('{'));
    const cleanup = registration.callback();
    await scheduled();
    assert.equal(saved.serviceError, source === 'action' ? message : undefined);
    assert.equal(saved.jobs, jobs);
    cleanup();
  }
});
