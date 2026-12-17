import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setImmediate } from 'node:timers/promises';
import { build } from 'esbuild';
import { graphicSharedContent, reduceGraphicSharedContent } from './im-canvas-graphic-shared-content.js';
import { editGraphicCopy } from './im-canvas-graphic-workflow.js';
import { createGraphicQueue, settleGraphicJobs } from './im-canvas-graphic-execution.js';
import { createGraphicRun, reconcileGraphicRun, setGraphicTemplate } from './im-canvas-graphic-workflow.js';
import { GRAPHIC_TEMPLATES } from './im-canvas-graphic-adapters.js';
import { comparisonDemoWiki } from './im-canvas-graphic-mock.js';
import { generateGraphicContent } from './im-canvas-graphic-adapters.js';
import { appendProductionSchedule, confirmProductionTasks, markScriptRunning, applyScriptGeneration,
  applyScriptCheck, approveProductionScripts, collectApprovedScripts } from './im-canvas-production-workflow.js';

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('failed graphic batches wait for running and queued siblings before rejecting', async () => {
  const queue = createGraphicQueue(1), gate = deferred(), firstFailure = Error('first page failed');
  const completed = [];
  const jobs = [queue.enqueue('failed', () => { throw firstFailure; }),
    queue.enqueue('slow', async () => { await gate.promise; completed.push('slow'); return 'slow'; }),
    queue.enqueue('queued', () => { completed.push('queued'); return 'queued'; })];
  let settled = false;
  const batch = settleGraphicJobs(jobs).finally(() => { settled = true; });
  const outcome = assert.rejects(batch, error => error === firstFailure);
  await setImmediate();
  assert.equal(settled, false);
  assert.deepEqual(completed, []);
  gate.resolve();
  await outcome;
  assert.deepEqual(completed, ['slow', 'queued']);
  assert.equal(settled, true);
  assert.equal(queue.size, 0);
  assert.deepEqual(await settleGraphicJobs([Promise.resolve('a'), Promise.resolve('b')]), ['a', 'b']);
  queue.dispose();
});

test('queue starts at most two jobs and drains waiting work as capacity becomes available', async () => {
  const queue = createGraphicQueue(2), gates = Array.from({ length: 5 }, deferred), started = [];
  let active = 0, peak = 0;
  const jobs = gates.map((gate, index) => queue.enqueue('page-' + index, async () => {
    started.push(index); active++; peak = Math.max(peak, active);
    try { await gate.promise; return index; } finally { active--; }
  }));
  await setImmediate();
  assert.deepEqual(started, [0, 1]);
  assert.equal(queue.size, 5);
  gates[1].resolve(); await setImmediate();
  assert.deepEqual(started, [0, 1, 2]);
  gates[0].resolve(); await setImmediate();
  assert.deepEqual(started, [0, 1, 2, 3]);
  gates[2].resolve(); await setImmediate();
  assert.deepEqual(started, [0, 1, 2, 3, 4]);
  gates[3].resolve(); gates[4].resolve();
  assert.deepEqual(await Promise.all(jobs), [0, 1, 2, 3, 4]);
  await setImmediate();
  assert.equal(peak, 2);
  assert.equal(queue.size, 0);
  queue.dispose();
});

test('pending keys deduplicate without calling the replacement work', async () => {
  const queue = createGraphicQueue(2), gate = deferred(); let firstCalls = 0, duplicateCalls = 0;
  const first = queue.enqueue('same-page', async () => { firstCalls++; return gate.promise; });
  const duplicate = queue.enqueue('same-page', () => { duplicateCalls++; return 'wrong'; });
  assert.equal(first, duplicate);
  await setImmediate(); gate.resolve('generated');
  assert.equal(await first, 'generated');
  assert.equal(firstCalls, 1);
  assert.equal(duplicateCalls, 0);
  queue.dispose();
});

test('a failed key can be retried immediately after the caller receives its rejection', async () => {
  const queue = createGraphicQueue(2), failure = Error('temporary failure'); let calls = 0;
  const first = queue.enqueue('retry-page', () => { calls++; throw failure; });
  await assert.rejects(first, error => error === failure);
  const retry = queue.enqueue('retry-page', () => { calls++; return 'recovered'; });
  assert.notEqual(retry, first);
  assert.equal(await retry, 'recovered');
  assert.equal(calls, 2);
  queue.dispose();
});

test('a fulfilled key can be regenerated immediately and failed pages do not stop siblings', async () => {
  const queue = createGraphicQueue(2);
  const first = queue.enqueue('page', () => 'first');
  assert.equal(await first, 'first');
  const next = queue.enqueue('page', () => 'second');
  assert.notEqual(next, first);
  assert.equal(await next, 'second');
  const results = await Promise.allSettled([
    queue.enqueue('bad', () => { throw Error('one page failed'); }),
    queue.enqueue('good', () => 'good page'), queue.enqueue('waiting', () => 'waiting page'),
  ]);
  assert.deepEqual(results.map(result => result.status), ['rejected', 'fulfilled', 'fulfilled']);
  assert.equal(results[2].value, 'waiting page');
  queue.dispose();
});

test('disposing cancels running signals, rejects queued work and prevents late restarts', async () => {
  const queue = createGraphicQueue(2), gates = [deferred(), deferred()], signals = []; let waitingCalls = 0;
  const jobs = gates.map((gate, index) => queue.enqueue('active-' + index, signal => { signals.push(signal); return gate.promise; }));
  jobs.push(queue.enqueue('waiting', () => { waitingCalls++; }));
  const settled = Promise.allSettled(jobs);
  await setImmediate(); queue.dispose();
  const results = await settled;
  assert.ok(results.every(result => result.status === 'rejected' && result.reason.name === 'AbortError'));
  assert.ok(signals.every(signal => signal.aborted));
  assert.equal(queue.size, 0);
  gates.forEach(gate => gate.resolve('late provider result')); await setImmediate();
  assert.equal(waitingCalls, 0);
  await assert.rejects(queue.enqueue('after-close', () => 'never'), { name: 'AbortError' });
});

// Only React's storage/effect machinery and raster output are replaced. The
// production hook, queue, adapters and immutable reducers run unchanged.
const directory = await mkdtemp(join(tmpdir(), 'im-graphic-execution-'));
const compiled = await build({ entryPoints: [fileURLToPath(new URL('./im-canvas-graphic-jobs.jsx', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', write: false, plugins: [{ name: 'graphic-hook-host', setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'graphic-test' }));
    builder.onLoad({ filter: /^react$/, namespace: 'graphic-test' }, () => ({ contents:
      'export const useRef = value => globalThis.__imGraphicHook.useRef(value); export const useState = value => globalThis.__imGraphicHook.useState(value); export const useEffect = (callback,deps) => globalThis.__imGraphicHook.useEffect(callback,deps);' }));
    builder.onResolve({ filter: /im-canvas-graphic-render\.js$/ }, () => ({ path: 'render', namespace: 'graphic-test' }));
    builder.onLoad({ filter: /^render$/, namespace: 'graphic-test' }, () => ({ contents:
      'export const renderGraphicPage = input => globalThis.__imGraphicHook.renderPage(input); export const createGraphicPlaceholder = async () => new Blob(["mock image"], {type:"image/png"}); export const wrapGraphicText = () => { throw new Error("Browser text rendering is not expected in the graphic hook harness"); };' }));
  } }] });
const entry = join(directory, 'jobs.mjs'); await writeFile(entry, compiled.outputFiles[0].contents);
const { useGraphicProduction } = await import(pathToFileURL(entry));
after(() => rm(directory, { recursive: true, force: true }));

function fixture(quantity = 1) {
  const state = { nodes: [], nodeEdges: [], lastNodeNumbers: {} }, date = '2026-12-10';
  Object.assign(state, appendProductionSchedule(state, { date, rows: [{ id: 'graphic', date, contentType: '图文讲解', quantity,
    theme: 'LS8 座舱体验', sellingPoints: '座椅细节' }] }));
  const scheduleId = state.nodes[0].id;
  let nodes = confirmProductionTasks(state.nodes, scheduleId), id = nodes[1].id;
  for (const script of nodes.filter(node => node.production?.role === 'script')) {
    nodes = markScriptRunning(nodes, script.id, 'script-attempt');
    nodes = applyScriptGeneration(nodes, script.id, { attemptId: 'script-attempt', inputRevision: 1, body: '已确认的图文脚本。', skillKey: 'graphic-script' });
    nodes = applyScriptCheck(nodes, script.id, { attemptId: 'script-attempt', inputRevision: 2, result: { passed: true, issues: [] } });
    nodes = approveProductionScripts(nodes, scheduleId, [script.id]);
  }
  const approved = collectApprovedScripts(nodes);
  assert.equal(approved.length, quantity);
  let run = reconcileGraphicRun(createGraphicRun(), approved);
  run = setGraphicTemplate(run, [id], GRAPHIC_TEMPLATES[1]);
  return { scheduleId, scriptId: id, daily: { nodes, graphic: { [scheduleId]: run } } };
}

function hookHost({ providers = {}, readOnly = false, quantity = 1 } = {}) {
  const initial = fixture(quantity), slots = [], effects = [], pending = []; let cursor = 0, alive = true, defer = false;
  let daily = initial.daily, actions, scopeKey = 'account:project-1', writes = 0;
  const props = { projectId: 'project-1', readOnly, catalog: [], providers, isCurrent: () => alive };
  const harness = {
    useRef(value) { const index = cursor++; return slots[index] ||= { current: value }; },
    useState(value) { const index = cursor++; if (!slots[index]) slots[index] = { value: typeof value === 'function' ? value() : value };
      return [slots[index].value, next => { slots[index].value = typeof next === 'function' ? next(slots[index].value) : next; }]; },
    useEffect(callback, deps) { const index = cursor++, previous = slots[index];
      if (previous && deps.every((value, at) => Object.is(value, previous.deps[at]))) return;
      const record = { deps, cleanup: previous?.cleanup }; slots[index] = record;
      effects.push(() => { record.cleanup?.(); record.cleanup = callback(); }); },
    renderPage: async () => new Blob(['rendered PNG'], { type: 'image/png' }),
  };
  function apply(id, update) { writes++; daily = { ...daily, graphic: { ...daily.graphic, [id]: update(daily.graphic[id]) } }; render(); }
  props.onChange = (id, update) => { if (defer) pending.push(() => apply(id, update)); else apply(id, update); };
  function render(changes) { Object.assign(props, changes); cursor = 0; globalThis.__imGraphicHook = harness;
    actions = useGraphicProduction({ ...props, scopeKey, dailyCreation: daily });
    while (effects.length) effects.shift()();
    return actions;
  }
  render();
  return { ...initial, get actions() { return actions; }, get daily() { return daily; }, get writes() { return writes; },
    get row() { return daily.graphic[initial.scheduleId].rows[initial.scriptId]; },
    edit(update) { daily = update(daily); render(); }, setReadOnly(value) { render({ readOnly: value }); },
    setDeferred(value) { defer = value; }, flush() { pending.splice(0).forEach(action => action()); },
    leave() { alive = false; render(); },
    switchProject() { scopeKey = 'account:project-2'; render({ projectId: 'project-2' }); },
    dispose() { alive = false; for (const record of slots) record?.cleanup?.(); if (globalThis.__imGraphicHook === harness) delete globalThis.__imGraphicHook; },
  };
}

function prepareImagePage(host, { ready = false, uploaded = false } = {}) {
  host.edit(daily => {
    const run = daily.graphic[host.scheduleId], row = run.rows[host.scriptId];
    const version = { id: 'original-version', ref: { source: 'project', projectId: 'project-1', id: 'original-image' } };
    const page = { id: 'page-1', order: 1, copy: { title: '座舱体验', body: '已确认的正文' }, imageBrief: 'LS8 座舱细节',
      status: ready ? 'ready' : 'draft', versions: ready ? [version] : [],
      ...(ready && { currentVersionId: version.id }), review: ready ? { status: 'approved', versionId: version.id } : { status: 'pending' },
      assets: [{ slotId: 'product', status: uploaded ? 'uploaded' : 'missing', ...(uploaded && { name: '人工上传.png',
        ref: { source: 'project', projectId: 'project-1', id: 'manual-image' } }) }] };
    return { ...daily, graphic: { ...daily.graphic, [host.scheduleId]: { ...run, rows: { ...run.rows,
      [host.scriptId]: { ...row, copyConfirmedRevision: row.configRevision, status: 'assets', pages: [page] } } } } };
  });
}

function prepareUnreviewedPage(host) {
  prepareImagePage(host, { ready: true });
  host.edit(daily => {
    const run = daily.graphic[host.scheduleId], row = run.rows[host.scriptId];
    return { ...daily, graphic: { ...daily.graphic, [host.scheduleId]: { ...run, rows: { ...run.rows,
      [host.scriptId]: { ...row, pages: row.pages.map(page => ({ ...page, review: { status: 'pending' } })) } } } } };
  });
}

test('graphic approval is immediate, persisted and never invokes a review provider', async () => {
  let calls = 0;
  const host = hookHost({ providers:{ reviewGraphic:async () => { calls++; return { decision:'approved' }; } } });
  try {
    prepareUnreviewedPage(host);
    await setImmediate();
    host.actions.review(host.scheduleId, host.scriptId, 'page-1', 'approved', '', 'original-version');
    const review = host.row.pages[0].review;
    assert.equal(review.status, 'approved');
    assert.equal(review.versionId, 'original-version');
    host.actions.review(host.scheduleId, host.scriptId, 'page-1', 'approved');
    assert.deepEqual(host.row.pages[0].review, review);
    host.edit(daily => structuredClone(daily));
    await setImmediate();
    assert.deepEqual(host.row.pages[0].review, review);
    assert.equal(calls, 0);
  } finally { host.dispose(); }
});

test('legacy graphic submissions and rejections wait for manual confirmation', async () => {
  let calls = 0;
  const host = hookHost({ providers:{ reviewGraphic:async () => { calls++; return { decision:'approved' }; } } });
  try {
    prepareUnreviewedPage(host);
    for (const status of ['submitted', 'rejected', 'pending']) {
      host.edit(daily => {
        const run = daily.graphic[host.scheduleId], row = run.rows[host.scriptId];
        return { ...daily, graphic:{ ...daily.graphic, [host.scheduleId]:{ ...run, rows:{ ...run.rows,
          [host.scriptId]:{ ...row, pages:row.pages.map(page => ({ ...page,
            review:{ status, submissionId:'old', versionId:page.currentVersionId, reason:'旧原因', error:'旧异常' } })) } } } } };
      });
      await setImmediate();
      assert.equal(host.row.pages[0].review.status, status);
      host.actions.review(host.scheduleId, host.scriptId, 'page-1', 'approved');
      assert.equal(host.row.pages[0].review.status, 'approved');
      assert.equal(host.row.pages[0].review.reason, undefined);
      assert.equal(host.row.pages[0].review.error, undefined);
    }
    assert.equal(calls, 0);
  } finally { host.dispose(); }
});

test('manual graphic approval rejects changed versions, read-only and locked tasks', () => {
  const host = hookHost();
  try {
    prepareUnreviewedPage(host);
    assert.throws(() => host.actions.review(host.scheduleId, host.scriptId, 'page-1', 'approved', '', 'old'), /成图版本/u);
    host.setReadOnly(true);
    assert.throws(() => host.actions.review(host.scheduleId, host.scriptId, 'page-1', 'approved'), /只读/u);
    host.setReadOnly(false);
    host.edit(daily => ({ ...daily, nodes:daily.nodes.map(node => node.id === host.scheduleId ? { ...node, locked:true } : node) }));
    assert.throws(() => host.actions.review(host.scheduleId, host.scriptId, 'page-1', 'approved'), /锁定/u);
    assert.equal(host.row.pages[0].review.status, 'pending');
  } finally { host.dispose(); }
});

test('hook discards late content after a template change or undo removes the attempt', async () => {
  for (const change of ['template', 'undo']) {
    const started = deferred(), output = deferred();
    const host = hookHost({ providers: { wiki: { read: input => { started.resolve(input); return output.promise; } },
      skills: { generateGraphic: async () => ({ pages: [{ id: 'late-page', order: 1, copy: { title: '旧内容', body: '旧正文' } }] }) } } });
    try {
      const before = host.daily.graphic[host.scheduleId];
      const pending = host.actions.generateContent(host.scheduleId, [host.scriptId]);
      await started.promise;
      if (change === 'template') host.actions.applyTemplate(host.scheduleId, [host.scriptId], GRAPHIC_TEMPLATES[2].id);
      else host.edit(daily => ({ ...daily, graphic: { ...daily.graphic, [host.scheduleId]: before } }));
      output.resolve({ records: [], missingFacts: [] }); await pending;
      assert.deepEqual(host.row.pages, []);
      assert.equal(host.row.status, 'template');
    } finally { host.dispose(); }
  }
});

test('hook prevents starting or settling content in a read-only or departed scope', async () => {
  let calls = 0;
  const readonly = hookHost({ readOnly: true, providers: { wiki: { read: () => { calls++; } } } });
  try { await assert.rejects(readonly.actions.generateContent(readonly.scheduleId, [readonly.scriptId]), /只读/u); assert.equal(calls, 0); }
  finally { readonly.dispose(); }
  for (const change of ['readonly', 'leave', 'switch']) {
    const started = deferred(), output = deferred();
    const host = hookHost({ providers: { wiki: { read: () => { started.resolve(); return output.promise; } },
      skills: { generateGraphic: async () => ({ pages: [{ id: 'late-page' }] }) } } });
    try {
      const pending = host.actions.generateContent(host.scheduleId, [host.scriptId]), settled = Promise.allSettled([pending]);
      await started.promise;
      if (change === 'readonly') host.setReadOnly(true);
      else if (change === 'leave') host.leave();
      else host.switchProject();
      const before = host.writes;
      output.resolve({ records: [], missingFacts: [] }); await settled;
      assert.equal(host.writes, before);
      assert.deepEqual(host.row.pages, []);
    } finally { host.dispose(); }
  }
});

test('locking a task while its content provider is running prevents late result writes', async () => {
  const started = deferred(), output = deferred();
  const host = hookHost({ providers: { wiki: { read: () => { started.resolve(); return output.promise; } },
    skills: { generateGraphic: async () => ({ pages: [{ id: 'locked-late-page', order: 1 }] }) } } });
  try {
    const pending = host.actions.generateContent(host.scheduleId, [host.scriptId]), settled = Promise.allSettled([pending]);
    await started.promise;
    host.edit(daily => ({ ...daily, nodes: daily.nodes.map(node => node.id === host.scheduleId ? { ...node, locked: true } : node) }));
    const before = host.writes;
    output.resolve({ records: [], missingFacts: [] }); await settled;
    assert.equal(host.writes, before);
    assert.deepEqual(host.row.pages, []);
    await assert.rejects(host.actions.generateContent(host.scheduleId, [host.scriptId]), /锁定/u);
  } finally { host.dispose(); }
});

test('already dispatched reducer callbacks cannot settle after a switch to read-only', async () => {
  const host = hookHost({ providers: { wiki: { read: async () => ({ records: [], missingFacts: [] }) },
    skills: { generateGraphic: async () => ({ pages: [{ id: 'late-page', order: 1 }] }) } } });
  try {
    host.setDeferred(true);
    await host.actions.generateContent(host.scheduleId, [host.scriptId]);
    host.setReadOnly(true); host.flush();
    assert.deepEqual(host.row.pages, []);
  } finally { host.dispose(); }
});

test('image jobs deduplicate and discard output after confirmed copy changes', async () => {
  const started = deferred(), output = deferred(); let calls = 0;
  const host = hookHost({ providers: {
    assets: { match: async () => ({ assets: [{ slotId: 'product', status: 'missing' }] }) },
    images: { generate: () => { calls++; started.resolve(); return output.promise; } },
  } });
  try {
    prepareImagePage(host);
    const pending = host.actions.generateImages(host.scheduleId, host.scriptId), settled = Promise.allSettled([pending]);
    await started.promise;
    await host.actions.generateImages(host.scheduleId, host.scriptId, ['page-1']);
    assert.equal(calls, 1);
    host.actions.editCopy(host.scheduleId, host.scriptId, 'page-1', { title: '人工修改的新标题', body: '已确认的正文' });
    output.resolve({ ref: { source: 'project', id: 'late-generated-image' }, mode: 'api' });
    assert.equal((await settled)[0].status, 'rejected');
    assert.equal(host.row.pages[0].copy.title, '人工修改的新标题');
    assert.equal(host.row.pages[0].currentVersionId, undefined);
    assert.equal(host.row.pages[0].assets[0].ref, undefined);
    assert.equal(host.row.pages[0].attemptId, undefined);
  } finally { host.dispose(); }
});

test('replacing an asset while image generation is pending retires the old image attempt', async () => {
  const started = deferred(), output = deferred();
  const host = hookHost({ providers: {
    assets: { match: async () => ({ assets: [{ slotId: 'product', status: 'missing' }] }) },
    images: { generate: () => { started.resolve(); return output.promise; } },
  } });
  try {
    prepareImagePage(host);
    const pending = host.actions.generateImages(host.scheduleId, host.scriptId), settled = Promise.allSettled([pending]);
    await started.promise;
    await host.actions.replaceAsset(host.scheduleId, host.scriptId, 'page-1', 'product',
      { source: 'project', projectId: 'project-1', id: 'user-selected', name: '用户选择.png' });
    output.resolve({ ref: { source: 'project', id: 'late-generated-image' } });
    assert.equal((await settled)[0].status, 'rejected');
    assert.equal(host.row.pages[0].assets[0].ref.id, 'user-selected');
    assert.equal(host.row.pages[0].assets[0].status, 'uploaded');
    assert.equal(host.row.pages[0].currentVersionId, undefined);
    assert.equal(host.row.pages[0].attemptId, undefined);
  } finally { host.dispose(); }
});

test('matching new assets retires approved output while manual images survive rematching', async () => {
  for (const uploaded of [false, true]) {
    const host = hookHost({ providers: { assets: { match: async () => ({ assets: [{ slotId: 'product', status: 'matched',
      name: '匹配图.png', ref: { source: 'project', projectId: 'project-1', id: 'new-match' } }] }) } } });
    try {
      prepareImagePage(host, { ready: true, uploaded });
      await host.actions.matchAssets(host.scheduleId, host.scriptId);
      const page = host.row.pages[0];
      if (uploaded) {
        assert.equal(page.assets[0].ref.id, 'manual-image');
        assert.equal(page.status, 'ready');
        assert.equal(page.review.status, 'approved');
      } else {
        assert.equal(page.assets[0].ref.id, 'new-match');
        assert.equal(page.status, 'stale');
        assert.equal(page.review.status, 'pending');
      }
      assert.equal(page.currentVersionId, 'original-version');
    } finally { host.dispose(); }
  }
});

test('four-car jobs generate every dynamic slot, including slots omitted by the matcher', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => { if (original) Object.defineProperty(globalThis, 'window', original); else delete globalThis.window; });
  let saves = 0;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { IMCanvasProjectFiles: {
    addIfAbsent: async () => { saves++; },
  } } });
  const generated = [], host = hookHost({ providers: {
    assets: { match: async () => ({ assets: [] }) },
    images: { generate: async ({ slot }) => { generated.push(slot.id); return { ref: { source: 'project', id: 'generated-' + slot.id } }; } },
  } });
  try {
    const template = GRAPHIC_TEMPLATES[0], wiki = comparisonDemoWiki();
    const theme = '竞品对比（理想i6、小鹏 G9L、腾势N8）';
    const { pages } = generateGraphicContent({ row: { theme }, template, wiki });
    host.edit(daily => {
      const run = daily.graphic[host.scheduleId], row = run.rows[host.scriptId];
      return { ...daily, graphic: { ...daily.graphic, [host.scheduleId]: { ...run, rows: { ...run.rows,
        [host.scriptId]: { ...row, theme, template, templateId: template.id, wiki, pages, copyConfirmedRevision: row.configRevision } } } } };
    });
    await host.actions.generateImages(host.scheduleId, host.scriptId);
    assert.deepEqual(generated, ['product', 'competitor', 'competitor-2', 'competitor-3']);
    assert.equal(host.row.pages[0].assets.length, 4);
    assert.equal(host.row.pages[0].status, 'ready');
    assert.equal(saves, 1);
  } finally { host.dispose(); }
});

test('comparison demo seeds, matches and generates all four cars without external image calls', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => { if (original) Object.defineProperty(globalThis, 'window', original); else delete globalThis.window; });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { IMCanvasProjectFiles: { addIfAbsent: async () => {} } } });
  const host = hookHost({ providers: {
    assets: { match: () => { throw Error('demo must use local vehicle mapping'); } },
    images: { generate: () => { throw Error('demo must not request new AI images'); } },
  } });
  try {
    host.edit(daily => {
      const run = daily.graphic[host.scheduleId], row = run.rows[host.scriptId], template = GRAPHIC_TEMPLATES.find(item => item.id === 'graphic-suv-finance');
      return { ...daily, nodes: daily.nodes.map(node => node.id === host.scheduleId ? { ...node, production: {
        ...node.production, dailyRowId: 'mock-2026-12-10-competitor-comparison' } } : node),
        graphic: { ...daily.graphic, [host.scheduleId]: { ...run, rows: { ...run.rows,
          [host.scriptId]: { ...row, theme: '竞品对比（理想i6、小鹏 G9L、腾势N8）', templateId: template.id, template, pages: [] } } } } };
    });
    assert.equal(graphicSharedContent(host.daily.graphic[host.scheduleId]).pages.length, 1);
    const copy = host.actions.generateSharedContent(host.scheduleId, 'graphic-suv-finance');
    await setImmediate();
    t.mock.timers.tick(999); await setImmediate();
    assert.equal(graphicSharedContent(host.daily.graphic[host.scheduleId]).status, 'generating');
    t.mock.timers.tick(1); await copy;
    const shared = graphicSharedContent(host.daily.graphic[host.scheduleId]);
    assert.equal(shared.pages[0].copy.comparisonRows.length, 7);
    assert.equal(shared.pages[0].copy.comparisonModels.length, 4);
    assert.ok(shared.pages[0].copy.comparisonRows.every(item => item.values.every(value => value && !/待补充/.test(value))));
    assert.equal(shared.pages[0].assets.filter(asset => asset.status === 'matched').length, 4);
    host.actions.confirmSharedContent(host.scheduleId, 1);
    // Generate directly, exercising the matching fallback inside the render job.
    const poster = host.actions.generateImages(host.scheduleId, host.scriptId);
    await setImmediate();
    t.mock.timers.tick(500); await setImmediate();
    t.mock.timers.tick(499); await setImmediate();
    assert.equal(host.row.pages[0].status, 'generating');
    t.mock.timers.tick(1); await poster;
    assert.equal(new Set(host.row.pages[0].assets.map(asset => asset.src)).size, 4);
    assert.equal(host.row.pages[0].status, 'ready');
    const oldVersion = host.row.pages[0].currentVersionId;
    await host.actions.matchAssets(host.scheduleId, host.scriptId);
    assert.equal(host.row.pages[0].currentVersionId, oldVersion);
    assert.equal(host.row.pages[0].status, 'ready');
  } finally { host.dispose(); }
});

test('editing copy or adopting a different image during archive prevents the old ZIP download', async t => {
  const descriptors = new Map(['window', 'document'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => { for (const [key, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
  } });
  for (const change of ['copy', 'adoption']) {
    const enteredArchive = deferred(), archive = deferred(); let downloads = 0;
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { IMCanvasProjectFiles: {
      get: async () => ({ blob: new Blob(['approved PNG'], { type: 'image/png' }) }),
      addIfAbsent: async () => { enteredArchive.resolve(); return archive.promise; },
    } } });
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { body: { append() {} },
      createElement: () => ({ click: () => { downloads++; }, remove() {} }) } });
    const host = hookHost();
    try {
      prepareImagePage(host, { ready: true });
      const pending = host.actions.export(host.scheduleId, [host.scriptId]), settled = Promise.allSettled([pending]);
      await enteredArchive.promise;
      if (change === 'copy') host.actions.editCopy(host.scheduleId, host.scriptId, 'page-1', { title: '归档期间修改', body: '新正文' });
      else host.actions.adopt(host.scheduleId, host.scriptId, 'page-1', { baseVersionId: 'original-version', mode: 'whole',
        textValues: {}, candidate: { id: 'new-candidate', ref: { source: 'project', id: 'new-image' } } });
      archive.resolve();
      assert.equal((await settled)[0].status, 'rejected');
      assert.equal(downloads, 0);
      assert.equal(host.daily.graphic[host.scheduleId].exports.length, 0);
      assert.equal(host.daily.graphic[host.scheduleId].exportStatus, 'failed');
    } finally { host.dispose(); }
  }
});

test('shared production generates and matches once, then creates independent snapshots for three outputs', async () => {
  let generated = 0, matched = 0;
  const host = hookHost({ quantity: 3, providers: {
    wiki: { read: async () => ({ missingFacts: [], records: [] }) },
    skills: { generateGraphic: async () => { generated++; return { pages: [{ id: 'one-shared-page', order: 1,
      copy: { title: '一组共享文案', body: '所有产出共用这份内容' }, status: 'draft', versions: [], assets: [] }] }; } },
    assets: { match: async () => { matched++; return { assets: [{ slotId: 'product', status: 'matched', ref: { id: 'shared-photo' } }] }; } },
  } });
  try {
    const first = host.actions.generateSharedContent(host.scheduleId);
    const duplicate = host.actions.generateSharedContent(host.scheduleId);
    await Promise.all([first, duplicate]);
    assert.equal(generated, 1); assert.equal(matched, 1);
    assert.equal(Object.values(host.daily.graphic[host.scheduleId].rows).every(row => !row.pages.length), true);
    const submitted = host.actions.confirmSharedContent(host.scheduleId, 3);
    const rows = Object.values(submitted.rows);
    assert.equal(new Set(rows.map(row => row.pages[0].id)).size, 3);
    assert.equal(rows.every(row => row.pages[0].copy.title === '一组共享文案'), true);
    assert.equal(rows.every(row => row.pages[0].assets[0].ref.id === 'shared-photo'), true);
  } finally { host.dispose(); }
});

test('shared generation errors retain inputs and can be retried', async () => {
  let calls = 0;
  const host = hookHost({ providers: { skills: { generateGraphic: async () => { if (++calls === 1) throw Error('暂时不可用');
    return { pages: [{ id: 'recovered-page', order: 1, copy: { title: '恢复文案', body: '恢复正文' }, assets: [], versions: [] }] }; } } } });
  try {
    await assert.rejects(host.actions.generateSharedContent(host.scheduleId), /暂时不可用/);
    const failed = host.daily.graphic[host.scheduleId].sharedContent;
    assert.equal(failed.templateId, GRAPHIC_TEMPLATES[1].id);
    assert.equal(failed.status, 'failed'); assert.equal(failed.contentAttempt, undefined);
    await host.actions.generateSharedContent(host.scheduleId);
    assert.equal(host.daily.graphic[host.scheduleId].sharedContent.pages[0].copy.title, '恢复文案');
    assert.equal(host.daily.graphic[host.scheduleId].sharedContent.error, undefined);
  } finally { host.dispose(); }
});

test('late shared generation cannot overwrite a changed input revision', async () => {
  const entered = deferred(), gate = deferred();
  const host = hookHost({ providers: { skills: { generateGraphic: async () => { entered.resolve(); await gate.promise;
    return { pages: [{ id: 'late-page', order: 1, copy: { title: '过期文案' }, assets: [], versions: [] }] }; } } } });
  try {
    const pending = host.actions.generateSharedContent(host.scheduleId), result = Promise.allSettled([pending]);
    await entered.promise;
    host.edit(daily => {
      const run = daily.graphic[host.scheduleId], shared = graphicSharedContent(run);
      return { ...daily, graphic: { ...daily.graphic, [host.scheduleId]: { ...run,
        sharedContent: { ...shared, configRevision: shared.configRevision + 1, contentAttempt: undefined, status: 'copy',
          pages: [{ id: 'new-page', copy: { title: '较新的输入' }, assets: [], versions: [] }] } } } };
    });
    gate.resolve();
    assert.equal((await result)[0].status, 'rejected');
    assert.equal(host.daily.graphic[host.scheduleId].sharedContent.pages[0].copy.title, '较新的输入');
  } finally { host.dispose(); }
});


test('shared generation applies the first-step template and replaces content on each request', async () => {
  let revision = 0;
  const host = hookHost({ providers: {
    wiki: { read: async () => ({ records: [], missingFacts: [] }) },
    skills: { generateGraphic: async () => ({ pages: [{ copy: { title: '生成 ' + (++revision), body: '内容' } }] }) },
    assets: { match: async () => ({ assets: [] }) },
  } });
  try {
    for (const template of [GRAPHIC_TEMPLATES[1], GRAPHIC_TEMPLATES[2]]) {
      await host.actions.generateSharedContent(host.scheduleId, template.id);
      const shared = graphicSharedContent(host.daily.graphic[host.scheduleId]);
      assert.equal(shared.templateId, template.id);
      assert.equal(shared.pages[0].copy.title, '生成 ' + revision);
      assert.equal(shared.status, 'copy');
    }
    assert.equal(revision, 2);
  } finally { host.dispose(); }
});

test('mock posters show loading then persist current-copy previews without calling generation or matching services', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => { if (original) Object.defineProperty(globalThis, 'window', original); else delete globalThis.window; });
  let saved = 0, rendered;
  Object.defineProperty(globalThis, 'window', { configurable:true, value:{ IMCanvasProjectFiles:{ addIfAbsent:async () => { saved++; } } } });
  const forbidden = async () => assert.fail('mock output must not invoke real services');
  const host = hookHost({ providers:{ assets:{ match:forbidden }, images:{ generate:forbidden } } });
  try {
    prepareImagePage(host);
    const copy = structuredClone(host.row.pages[0].copy);
    globalThis.__imGraphicHook.renderPage = async input => { rendered = input; return new Blob(['local mock PNG'], {type:'image/png'}); };
    const pending = host.actions.mockImages(host.scheduleId, host.scriptId);
    assert.equal(host.row.pages[0].status, 'queued');
    assert.equal(host.row.pages[0].progress, 0);
    await host.actions.mockImages(host.scheduleId, host.scriptId);
    t.mock.timers.tick(500); await setImmediate();
    assert.equal(host.row.pages[0].progress, 35);
    t.mock.timers.tick(499); await setImmediate();
    assert.equal(saved, 0);
    t.mock.timers.tick(1);
    await pending;
    assert.equal(rendered.mock, true);
    assert.deepEqual(rendered.page.copy, copy);
    assert.equal(saved, 1);
    const page = host.row.pages[0];
    assert.equal(page.status, 'ready'); assert.equal(page.progress, 100);
    assert.equal(page.versions.at(-1).mode, 'mock');
    assert.deepEqual(page.versions.at(-1).copy, copy);
    assert.equal(page.review.status, 'pending');
    assert.equal(page.error, undefined);
  } finally { host.dispose(); }
});
