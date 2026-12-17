import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { ensureDailyTask, confirmProductionTasks, markScriptRunning, applyScriptGeneration,
  applyScriptCheck, approveProductionScripts, collectApprovedScripts } from './im-canvas-production-workflow.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';
import { reconcileOralRun, setHumanSelection, setOralAudio, approveOralAudio, updateOralAsset, setOralAssetItems, oralAssetItems } from './im-canvas-production-assets.js';

const require = createRequire(import.meta.url), reactPath = require.resolve('react');
const directory = await mkdtemp(join(tmpdir(), 'oral-edit-state-')), output = join(directory, 'ui.cjs');
const bundled = await build({ stdin: { contents: `export {OralProductionWorkbench} from './im-canvas-production-oral.jsx'; export {AssetDrawer} from './im-canvas-night-batch-review.jsx'; export {OralAssetSection} from './im-canvas-oral-asset-section.jsx'; export {setHarness} from 'react';`,
  resolveDir: fileURLToPath(new URL('.', import.meta.url)) }, bundle: true, platform: 'node', format: 'cjs', write: false, outfile: output,
  plugins: [{ name: 'shallow-hooks', setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'shallow-hooks' }));
    builder.onLoad({ filter: /.*/, namespace: 'shallow-hooks' }, () => ({ loader: 'js', resolveDir: fileURLToPath(new URL('.', import.meta.url)), contents: `
      import React from ${JSON.stringify(reactPath)}; export * from ${JSON.stringify(reactPath)}; export default React;
      let harness; export const setHarness = value => { harness = value; };
      export const useState = value => harness.useState(value);
      export const useRef = value => harness.useRef(value);
      export const useEffect = (callback, deps) => harness.useEffect(callback, deps);
      export const useId = () => harness.useId();
    ` }));
  } }] });
await writeFile(output, bundled.outputFiles[0].contents);
const { OralProductionWorkbench, AssetDrawer, OralAssetSection, setHarness } = require(output);
const originalDocument = globalThis.document, originalWindow = globalThis.window;
globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
globalThis.window = { addEventListener() {}, removeEventListener() {} };
after(async () => { globalThis.document = originalDocument; globalThis.window = originalWindow; await rm(directory, { recursive: true, force: true }); });

function shallow(Component, initialProps, { runEffects = true } = {}) {
  const slots = []; let cursor, dirty, queued, tree, props = initialProps;
  const hooks = {
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => { const next = typeof value === 'function' ? value(slots[index]) : value;
        if (!Object.is(next, slots[index])) { slots[index] = next; dirty = true; } }]; },
    useRef(initial) { const index = cursor++; return slots[index] ||= { current: initial }; },
    useId() { const index = cursor++; return slots[index] ||= 'test-id-' + index; },
    useEffect(callback, deps) { const index = cursor++, previous = slots[index];
      if (!runEffects) return;
      if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps?.[i]))) {
        slots[index] = { deps }; queued.push(() => { previous?.cleanup?.(); slots[index].cleanup = callback(); }); } },
  };
  const render = (nextProps = props) => { props = nextProps; let count = 0;
    do { cursor = 0; dirty = false; queued = []; setHarness(hooks); tree = Component(props); for (const effect of queued) effect();
      assert.ok(++count < 10, 'workbench state should settle'); } while (dirty); return tree; };
  render(); return { render, unmount: () => slots.forEach(slot => slot?.cleanup?.()), get tree() { return tree; } };
}
function elements(tree, predicate) {
  const found = []; const visit = value => { if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object' || !value.props) return; if (predicate(value)) found.push(value); visit(value.props.children); };
  visit(tree); return found;
}
const component = (tree, name) => elements(tree, item => item.type?.name === name)[0];
const primary = tree => elements(tree, item => item.type === 'button' && item.props.className === 'dc-primary')[0];
const label = value => typeof value === 'string' || typeof value === 'number' ? String(value) : Array.isArray(value) ? value.map(label).join('') : value?.props ? label(value.props.children) : '';
async function fixture(id = 'oral-edit', quantity = 1) {
  const source = { id, date: '2026-12-11', contentType: '数字人口播', quantity, theme: 'LS8 家庭出行', sellingPoints: '座舱空间' };
  const task = ensureDailyTask({}, { row: source }); let nodes = confirmProductionTasks(task.state.nodes, task.runId);
  const adapter = createProductionAdapters({ delayMs: 0 });
  for (const script of nodes.filter(node => node.production?.role === 'script')) {
    nodes = markScriptRunning(nodes, script.id, 'edit-test');
    nodes = applyScriptGeneration(nodes, script.id, { ...await adapter.skills.generate({ task: script.production.task }), attemptId: 'edit-test', inputRevision: 1 });
    nodes = applyScriptCheck(nodes, script.id, { attemptId: 'edit-test', inputRevision: 2, result: { passed: true, issues: [] } });
  }
  nodes = approveProductionScripts(nodes, task.runId); const approved = collectApprovedScripts(nodes);
  let oral = setHumanSelection(reconcileOralRun(undefined, approved), Array(quantity).fill('person-casual'), approved, quantity);
  const entry = approved[0], row = oral.rows[entry.script.id];
  const audio = await adapter.audio.generate({ script: entry.script, row });
  oral = approveOralAudio(setOralAudio(oral, row.scriptId, { ...audio, check: { passed: true } }), row.scriptId);
  const prepared = oral.rows[row.scriptId];
  const job = { id: 'completed-job', createdAt: '2026-12-11T12:00:00Z', strategy: 'separate', rows: [{ id: 'output-1', scriptId: row.scriptId,
    status: 'completed', snapshot: { config: prepared, task: entry.task }, result: { src: 'assets/old-output.mp4' } }] };
  oral = { ...oral, humanSelectionInitialized: true, humansConfirmedAt: 'confirmed', jobs: [job], archived: { 'old-output': 'project-file-1' } };
  return { oral, job, row: prepared, props: { scheduleId: task.runId, nodes, oral, requiredCount: quantity, onPrevious() {} } };
}

test('completed human and asset steps remain editable while unchanged next preserves outputs', async () => {
  const f = await fixture(), writes = [], navigation = [];
  for (const stage of ['humans', 'assets']) {
    const page = shallow(OralProductionWorkbench, { ...f.props, stage, onChange: value => writes.push(value),
      onContinue: () => navigation.push('assets'), onViewOutput: () => navigation.push('output') });
    const next = primary(page.tree); assert.equal(next.props.disabled, false); assert.equal(label(next), '下一步');
    next.props.onClick(); page.render();
    assert.equal(component(page.tree, 'DailyResetDialog'), undefined);
    assert.deepEqual(writes, []);
    if (stage === 'assets') assert.equal(component(page.tree, 'AudioCell').props.disabled, false);
    else assert.equal(elements(page.tree, item => item.props['aria-label'] === '移除脚本 1 的数字人')[0].props.disabled, false);
  }
  assert.deepEqual(navigation, ['assets', 'output']);
});

test('oral generated audio and replacement assets survive round trips and remain isolated by task and step', async () => {
  const f = await fixture(), other = await fixture('oral-other'), writes = [];
  const props = { ...f.props, stage: 'assets', onChange: value => writes.push(value) };
  const page = shallow(OralProductionWorkbench, props);
  const scene = () => elements(page.tree, item => item.type?.name === 'OralAssetSection' && item.props.kind === 'scene')[0];
  scene().props.onChange(run => updateOralAsset(run, f.row.scriptId, 'scene', { ...f.row.assets.scene, id: 'new-scene' }));
  page.render();
  component(page.tree, 'AudioCell').props.onChange(run => approveOralAudio(setOralAudio(run, f.row.scriptId,
    { ...f.row.audio, id: 'new-audio', src: '/new-audio.mp3', check: { passed: true } }), f.row.scriptId));
  page.render();
  const audio = component(page.tree, 'AudioCell').props.row.audio;
  page.render({ ...props, stage: 'humans' });
  elements(page.tree, item => item.props['aria-label'] === '移除脚本 1 的数字人')[0].props.onClick(); page.render();
  page.render(props);
  assert.equal(scene().props.row.assets.scene.id, 'new-scene');
  assert.equal(component(page.tree, 'AudioCell').props.row.audio, audio);
  page.render({ ...other.props, stage: 'assets' });
  assert.equal(scene().props.row.assets.scene.id, other.row.assets.scene.id);
  assert.equal(component(page.tree, 'AudioCell').props.row.audio.src, other.row.audio.src);
  page.render(props);
  assert.equal(scene().props.row.assets.scene.id, 'new-scene');
  assert.equal(component(page.tree, 'AudioCell').props.row.audio, audio);
  page.render({ ...props, stage: 'humans' });
  assert.ok(elements(page.tree, item => item.props['aria-label'] === '为脚本 1 添加数字人')[0]);
  assert.deepEqual(writes, [], 'navigation never commits or resets saved outputs');
  assert.equal(f.oral.jobs[0], f.job);
});

test('task-owned oral drafts survive workbench remount and cancel clears only that step', async () => {
  const f = await fixture(), draftStore = {}, writes = [];
  const props = { ...f.props, stage: 'assets', draftStore, onChange: value => writes.push(value) };
  let page = shallow(OralProductionWorkbench, props);
  component(page.tree, 'AudioCell').props.onChange(run => approveOralAudio(setOralAudio(run, f.row.scriptId,
    { ...f.row.audio, id: 'regenerated', src: '/regenerated.mp3', check: { passed: true } }), f.row.scriptId));
  page.render(); page.unmount();
  page = shallow(OralProductionWorkbench, props);
  assert.equal(component(page.tree, 'AudioCell').props.row.audio.src, '/regenerated.mp3');
  primary(page.tree).props.onClick(); page.render();
  component(page.tree, 'DailyResetDialog').props.onCancel(); page.render();
  assert.equal(component(page.tree, 'AudioCell').props.row.audio.src, f.row.audio.src);
  assert.deepEqual(draftStore, {});
  assert.deepEqual(writes, []);
});

test('changed human selection stays a draft until reset confirmation and retains archived media', async () => {
  const f = await fixture(), writes = [];
  const page = shallow(OralProductionWorkbench, { ...f.props, stage: 'humans', onChange: next => writes.push(next) });
  elements(page.tree, item => item.props['aria-label'] === '移除脚本 1 的数字人')[0].props.onClick(); page.render();
  elements(page.tree, item => item.props['aria-label'] === '为脚本 1 添加数字人')[0].props.onClick(); page.render();
  component(page.tree, 'HumanSlotPicker').props.onSelect('person-sport'); page.render();
  primary(page.tree).props.onClick(); page.render(); assert.deepEqual(writes, []);
  component(page.tree, 'DailyResetDialog').props.onCancel(); page.render(); assert.deepEqual(writes, []);
  assert.equal(label(primary(page.tree)), '下一步');
  const restoredPortrait = elements(page.tree, item => item.type === 'img' && item.props.className === 'oral-slot-portrait')[0];
  const originalPage = shallow(OralProductionWorkbench, { ...f.props, stage: 'humans' });
  assert.equal(restoredPortrait.props.src, elements(originalPage.tree, item => item.type === 'img' && item.props.className === 'oral-slot-portrait')[0].props.src);
  elements(page.tree, item => item.props['aria-label'] === '移除脚本 1 的数字人')[0].props.onClick(); page.render();
  elements(page.tree, item => item.props['aria-label'] === '为脚本 1 添加数字人')[0].props.onClick(); page.render();
  component(page.tree, 'HumanSlotPicker').props.onSelect('person-sport'); page.render();
  primary(page.tree).props.onClick(); page.render(); component(page.tree, 'DailyResetDialog').props.onConfirm(); page.render();
  assert.equal(writes.length, 1); const saved = writes[0];
  assert.equal(saved.selectedHumanIds[0], 'person-sport'); assert.deepEqual(saved.jobs, []);
  assert.ok(saved.ignoredJobIds.includes(f.job.id)); assert.deepEqual(saved.archived, f.oral.archived);
  assert.equal(saved.rows[f.row.scriptId].audio, undefined); assert.ok(saved.rows[f.row.scriptId].configRevision > f.row.configRevision);
  assert.deepEqual(f.oral.jobs, [f.job]);
});

test('asset edits request confirmation before replacing outputs and starting the new configuration', async () => {
  const f = await fixture(), writes = [], starts = [];
  const props = { ...f.props, stage: 'assets', onChange: next => writes.push(next), actions: { start: id => starts.push(id) } };
  const page = shallow(OralProductionWorkbench, props);
  const scene = elements(page.tree, item => item.type?.name === 'OralAssetSection' && item.props.kind === 'scene')[0];
  scene.props.onChange(run => updateOralAsset(run, f.row.scriptId, 'scene', { ...f.row.assets.scene, id: 'new-scene', name: '新场景' })); page.render();
  assert.equal(primary(page.tree).props.disabled, false);
  primary(page.tree).props.onClick(); page.render(); assert.deepEqual(writes, []); assert.deepEqual(starts, []);
  component(page.tree, 'DailyResetDialog').props.onCancel(); page.render(); assert.deepEqual(writes, []);
  assert.equal(label(primary(page.tree)), '下一步');
  assert.equal(component(page.tree, 'DailyResetDialog'), undefined);
  const restoredScene = elements(page.tree, item => item.type?.name === 'OralAssetSection' && item.props.kind === 'scene')[0];
  assert.deepEqual(restoredScene.props.row.assets.scene, f.row.assets.scene);
  assert.deepEqual(starts, []);
  restoredScene.props.onChange(run => updateOralAsset(run, f.row.scriptId, 'scene', { ...f.row.assets.scene, id: 'new-scene', name: '新场景' })); page.render();
  primary(page.tree).props.onClick(); page.render(); component(page.tree, 'DailyResetDialog').props.onConfirm(); page.render();
  assert.equal(writes.length, 1); assert.deepEqual(starts, []);
  const next = writes[0]; assert.deepEqual(next.jobs, []); assert.ok(next.ignoredJobIds.includes(f.job.id));
  assert.deepEqual(next.archived, f.oral.archived); assert.equal(next.rows[f.row.scriptId].assets.scene.id, 'new-scene');
  page.render({ ...props, oral: next }); assert.deepEqual(starts, [f.props.scheduleId]);
});

test('output regeneration and footer retain the current output controls after merging preparation', async () => {
  const f = await fixture(), calls = [];
  const page = shallow(OralProductionWorkbench, { ...f.props, stage: 'output', actions: { regenerate: (...args) => calls.push(args) } });
  assert.ok(label(page.tree).includes('已选择 1 条 · 审核通过 0 条'));
  const cardElement = component(page.tree, 'ResultCard'), card = shallow(cardElement.type, cardElement.props);
  const regenerate = elements(card.tree, item => item.type === 'button' && item.props['aria-label'] === '重新生成脚本 1 成片')[0];
  assert.equal(regenerate.props.disabled, false);
  await regenerate.props.onClick();
  assert.deepEqual(calls, [[f.job.id, 'output-1']]);
  for (const status of ['queued', 'failed']) {
    const oral = { ...f.oral, jobs: [{ ...f.job, rows: [{ ...f.job.rows[0], status, result: undefined }] }] };
    const pending = shallow(OralProductionWorkbench, { ...f.props, oral, stage: 'output' });
    assert.ok(label(pending.tree).includes('已选择 0 条 · 审核通过 0 条'));
  }
});

test('merged confirmation keeps text local, blocks output and restores it when reset is cancelled', async () => {
  const f = await fixture(); let saves = 0, writes = 0;
  const page = shallow(OralProductionWorkbench, { ...f.props, stage: 'confirmation',
    onPrepareScript: async () => { saves++; return () => {}; }, onChange: () => { writes++; } });
  const input = () => { const body = component(page.tree, 'ScriptBody'); return { props: { value: body.props.node.content, onChange: event => body.props.onEdit(body.props.node.id, event.target.value) } }; };
  input().props.onChange({ target: { value: '修改后的口播脚本' } }); page.render();
  assert.equal(saves, 0); assert.equal(writes, 0);
  assert.equal(component(page.tree, 'AudioCell').props.disabled, true);
  assert.equal(component(page.tree, 'AudioCell').props.stale, true);
  assert.equal(primary(page.tree).props.disabled, true);
  const save = elements(page.tree, item => item.type === 'button' && label(item) === '确认并合成口播')[0];
  save.props.onClick(); page.render();
  const dialog = component(page.tree, 'DailyResetDialog');
  assert.ok(dialog); assert.equal(saves, 0);
  dialog.props.onCancel(); page.render();
  assert.equal(input().props.value, f.props.nodes.find(node => node.production?.role === 'script').content);
  assert.equal(writes, 0); assert.equal(saves, 0);
});

test('merged save checks before clearing completed outputs and requests only the saved audio', async () => {
  const f = await fixture(); let oral = f.oral, commits = 0;
  const page = shallow(OralProductionWorkbench, { ...f.props, stage: 'confirmation',
    onChange: update => { oral = typeof update === 'function' ? update(oral) : update; },
    onPrepareScript: async (id, body) => { assert.ok(body.includes('修改')); assert.equal(oral.jobs.length, 1); return () => { commits++; }; } });
  (body => body.props.onEdit(body.props.node.id, '修改脚本正文'))(component(page.tree, 'ScriptBody')); page.render();
  elements(page.tree, item => item.type === 'button' && label(item) === '确认并合成口播')[0].props.onClick(); page.render();
  component(page.tree, 'DailyResetDialog').props.onConfirm();
  await new Promise(resolve => setTimeout(resolve, 0)); page.render();
  assert.equal(commits, 1); assert.equal(oral.jobs.length, 0);
  assert.ok(oral.ignoredJobIds.includes(f.job.id));
  assert.equal(component(page.tree, 'AudioCell').props.refresh, 1);
});

test('failed merged script saves preserve existing video and edited text for retry', async () => {
  const f = await fixture(); let writes = 0;
  const page = shallow(OralProductionWorkbench, { ...f.props, stage: 'confirmation', onChange: () => { writes++; },
    onPrepareScript: async () => { throw Error('脚本自检未通过'); } });
  (body => body.props.onEdit(body.props.node.id, '保留这段修改'))(component(page.tree, 'ScriptBody')); page.render();
  elements(page.tree, item => item.type === 'button' && label(item) === '确认并合成口播')[0].props.onClick(); page.render();
  component(page.tree, 'DailyResetDialog').props.onConfirm();
  await new Promise(resolve => setTimeout(resolve, 0)); page.render();
  assert.equal(writes, 0);
  assert.equal(component(page.tree, 'ScriptBody').props.node.content, '保留这段修改');
  assert.ok(label(page.tree).includes('脚本自检未通过'));
  assert.equal(primary(page.tree).props.disabled, true);
});

test('merged audio reuses valid recordings and discards late audio after a script revision changes', async () => {
  const f = await fixture();
  const workbench = shallow(OralProductionWorkbench, { ...f.props, stage: 'confirmation' });
  const audioElement = component(workbench.tree, 'AudioCell');
  let state = f.oral, pending = [], tasks = [];
  const props = { ...audioElement.props, adapters: {
    audio: { generate: ({ row }) => new Promise(resolve => pending.push(() => resolve({ ...f.row.audio, scriptRevision: row.scriptRevision }))) },
    quality: { checkAudio: async () => ({ passed: true }) },
  }, run: (key, action) => { tasks.push(action()); }, onChange: update => { state = update(state); } };
  const audio = shallow(audioElement.type, props);
  assert.equal(pending.length, 0, 'opening a saved task must reuse valid audio');
  const old = { ...props, autoGenerate: true, row: { ...f.row, audio: undefined } };
  audio.render(old);
  assert.equal(pending.length, 1);
  const latest = { ...old, row: { ...old.row, scriptRevision: old.row.scriptRevision + 1 }, busy: true };
  state = { ...state, rows: { ...state.rows, [f.row.scriptId]: latest.row } };
  audio.render(latest); pending[0](); await Promise.all(tasks);
  assert.equal(state.rows[f.row.scriptId].audio, undefined, 'old response is ignored');
  audio.render({ ...latest, busy: false });
  assert.equal(pending.length, 2);
  pending[1](); await Promise.all(tasks);
  assert.equal(state.rows[f.row.scriptId].audio.scriptRevision, latest.row.scriptRevision);
  assert.ok(state.rows[f.row.scriptId].audio.approvedAt);
});

test('merged audio does not submit requests while script text is unsaved or after unmount', async () => {
  const f = await fixture(); const workbench = shallow(OralProductionWorkbench, { ...f.props, stage: 'confirmation' });
  const element = component(workbench.tree, 'AudioCell'); let resolveAudio, requests = 0, writes = 0, task;
  const props = { ...element.props, row: { ...f.row, audio: undefined }, disabled: true, stale: true,
    adapters: { audio: { generate: () => { requests++; return new Promise(resolve => { resolveAudio = resolve; }); } }, quality: { checkAudio: async () => ({ passed: true }) } },
    run: (key, action) => { task = action(); }, onChange: () => { writes++; } };
  const audio = shallow(element.type, props); assert.equal(requests, 0);
  audio.render({ ...props, disabled: false, stale: false, autoGenerate: true }); assert.equal(requests, 1);
  audio.unmount(); resolveAudio(f.row.audio); await task; assert.equal(writes, 0);
});

test('merged generation waits for final script approval and committed human configuration', async () => {
  const f = await fixture(); let oral = { ...f.oral, jobs: [] }, approvals = 0, starts = 0;
  const unapproved = f.props.nodes.map(node => node.production?.role === 'script'
    ? { ...node, production: { ...node.production, status: 'ready', approvedRevision: undefined, approvedAt: undefined } } : node);
  const props = { ...f.props, nodes: unapproved, oral, stage: 'confirmation',
    onChange: update => { oral = typeof update === 'function' ? update(oral) : update; },
    onConfirmScripts: () => { approvals++; }, actions: { start: async () => { starts++; } } };
  const page = shallow(OralProductionWorkbench, props);
  assert.equal(primary(page.tree).props.disabled, false);
  primary(page.tree).props.onClick(); page.render();
  assert.equal(approvals, 1); assert.equal(starts, 0, 'do not start using an uncommitted script');
  page.render({ ...props, oral, nodes: approveProductionScripts(unapproved, f.props.scheduleId) });
  await new Promise(resolve => setTimeout(resolve, 0)); page.render({ ...props, oral, nodes: approveProductionScripts(unapproved, f.props.scheduleId) });
  assert.equal(starts, 1);
});

test('mock confirmation marks an unrecorded script and preserves manual fixes when returning to the step', async () => {
  const f = await fixture('mock-2026-12-12-oral-review');
  f.props.oral = { ...f.oral, jobs: [], rows: { ...f.oral.rows, [f.row.scriptId]: { ...f.row, audio: undefined } } };
  let saves = 0, writes = 0;
  const props = { ...f.props, stage: 'confirmation',
    onPrepareScript: async () => { saves++; return () => {}; }, onChange: () => { writes++; } };
  const page = shallow(OralProductionWorkbench, props);
  const body = () => component(page.tree, 'ScriptBody');
  const confirm = () => elements(page.tree, item => item.type === 'button' && label(item) === '确认并合成口播')[0];
  assert.equal(body().props.issues.length, 2);
  assert.equal(confirm().props['aria-disabled'], true);
  assert.equal(component(page.tree, 'AudioCell').props.disabled, true);
  confirm().props.onClick(); page.render();
  assert.ok(label(page.tree).includes('请根据提示修改脚本后再试'));
  assert.equal(saves, 0); assert.equal(writes, 0);
  const flawed = body().props.node.content;
  body().props.onEdit(body().props.node.id, flawed + '\n补充说明'); page.render();
  assert.equal(body().props.issues.length, 2, 'unrelated edits must not hide the errors');
  const original = f.props.nodes.find(node => node.production?.role === 'script').content;
  body().props.onEdit(body().props.node.id, original); page.render();
  assert.equal(body().props.issues.length, 0);
  assert.equal(confirm().props.disabled, false);
  page.render({ ...props, stage: 'output' });
  page.render(props);
  assert.equal(body().props.issues.length, 0, 'returning to step two preserves the corrected draft');
  assert.equal(f.props.nodes.find(node => node.production?.role === 'script').content, original, 'demo edits stay local');
  page.unmount();
});

test('unconfirmed audio stays empty until the script is explicitly confirmed', async () => {
  const f = await fixture();
  const workbench = shallow(OralProductionWorkbench, { ...f.props, stage: 'confirmation' });
  const element = component(workbench.tree, 'AudioCell');
  let requests = 0;
  const audio = shallow(element.type, { ...element.props, row: { ...f.row, audio: undefined },
    run: () => { requests++; } });
  assert.equal(requests, 0);
  assert.ok(label(audio.tree).includes('口播音频'));
  assert.ok(label(audio.tree).includes('待确认脚本后合成'));
  const regenerate = elements(audio.tree, item => item.type === 'button' && label(item) === '重新生成')[0];
  assert.equal(regenerate.props.disabled, true);
  audio.unmount(); workbench.unmount();
});

test('oral script optimization fixes selected findings and enables the primary confirm action when all are resolved', async () => {
  const f = await fixture('mock-2026-12-12-oral-optimize');
  f.props.oral = { ...f.oral, jobs: [], rows: { ...f.oral.rows, [f.row.scriptId]: { ...f.row, audio: undefined } } };
  let writes = 0;
  const page = shallow(OralProductionWorkbench, { ...f.props, stage: 'confirmation', onChange: () => { writes++; } });
  const body = () => component(page.tree, 'ScriptBody');
  const confirm = () => elements(page.tree, item => item.type === 'button' && label(item) === '确认并合成口播')[0];
  assert.equal(typeof body().props.onOptimize, 'function');
  assert.equal(body().props.readOnly, false);
  assert.equal(body().props.issues.length, 2);
  assert.match(confirm().props.className, /dc-primary/u);
  assert.equal(confirm().props['aria-disabled'], true);
  assert.ok(!label(page.tree).includes('请修改脚本并通过自检后合成'));
  body().props.onEdit(body().props.node.id, body().props.node.content + '\n保留人工补充。'); page.render();
  const original = body().props.node.content;
  const firstIssue = body().props.issues[1];
  await body().props.onOptimize(body().props.node.id, [1]); page.render();
  assert.equal(body().props.node.content, original.replace(firstIssue.quote, firstIssue.replacement));
  assert.equal(body().props.issues.length, 1);
  assert.equal(body().props.issues[0].code, 'mock_fluency');
  assert.ok(body().props.node.content.includes('活动信息以已确认的品牌政策和门店公示为准。'));
  assert.equal(confirm().props['aria-disabled'], true);
  await body().props.onOptimize(body().props.node.id, [0]); page.render();
  assert.equal(body().props.issues.length, 0);
  assert.equal(confirm().props['aria-disabled'], undefined);
  assert.equal(confirm().props.disabled, false);
  assert.match(primary(page.tree).props.className, /dc-primary/u);
  assert.ok(body().props.node.content.endsWith('保留人工补充。'));
  assert.equal(writes, 2, 'only the resolved-demo flags are saved; edited narration stays in its draft');
  assert.ok(!f.props.nodes.find(node => node.production?.role === 'script').content.includes('保留人工补充。'));
  page.unmount();
});

test('confirm action shows synthesis in progress while the request is pending', async () => {
  const f = await fixture(); let finish;
  const oral = { ...f.oral, jobs: [], rows: { ...f.oral.rows, [f.row.scriptId]: { ...f.row, audio: undefined } } };
  const page = shallow(OralProductionWorkbench, { ...f.props, oral, stage: 'confirmation',
    onPrepareScript: () => new Promise(resolve => { finish = () => resolve(() => {}); }) });
  const confirm = elements(page.tree, item => item.type === 'button' && label(item) === '确认并合成口播')[0];
  confirm.props.onClick(); page.render();
  const pending = elements(page.tree, item => item.type === 'button' && label(item) === '合成中...')[0];
  assert.ok(pending); assert.equal(pending.props.disabled, true);
  finish(); await new Promise(resolve => setTimeout(resolve, 0)); page.render();
  assert.ok(elements(page.tree, item => item.type === 'button' && label(item) === '确认并合成口播')[0]);
  page.unmount();
});

test('manuscript regeneration waits for output reset approval and discards only the accepted text draft', async () => {
  const f = await fixture(); let state = f.oral; const generated = [];
  const page = shallow(OralProductionWorkbench, { ...f.props, stage: 'confirmation', onGenerateScript: id => generated.push(id),
    onChange: update => { state = typeof update === 'function' ? update(state) : update; } });
  const regenerate = () => elements(page.tree, item => item.type === 'button' && item.props['aria-label'] === '重新生成口播稿 1')[0];
  const original = component(page.tree, 'ScriptBody').props.node.content;
  const body = component(page.tree, 'ScriptBody'); body.props.onEdit(body.props.node.id, original + '\n保留修改'); page.render();
  assert.equal(regenerate().props.disabled, false);
  regenerate().props.onClick(); page.render();
  assert.deepEqual(generated, []); assert.equal(state.jobs, f.oral.jobs);
  component(page.tree, 'DailyResetDialog').props.onCancel(); page.render();
  assert.ok(component(page.tree, 'ScriptBody').props.node.content.endsWith('保留修改'));
  regenerate().props.onClick(); page.render();
  component(page.tree, 'DailyResetDialog').props.onConfirm(); page.render();
  assert.deepEqual(generated, [f.props.nodes.find(node => node.production?.role === 'script').id]);
  assert.equal(component(page.tree, 'ScriptBody').props.node.content, original);
  assert.equal(state.jobs.length, 0);
  assert.ok(state.ignoredJobIds.includes(f.job.id));
  assert.equal(component(page.tree, 'AudioCell').props.autoGenerate, false);
  page.unmount();
});

test('confirmation locks presenter details and keeps presentation preferences outside video resets', async () => {
  const f = await fixture(); let state = f.oral;
  const page = shallow(OralProductionWorkbench, { ...f.props, stage: 'confirmation',
    onChange: update => { state = typeof update === 'function' ? update(state) : update; } });
  const human = component(page.tree, 'PublicHumanCard');
  assert.equal(human.props.selectable, false);
  assert.equal(typeof human.props.onPreviewVoice, 'function');
  assert.equal(typeof human.props.onPreview, 'function');
  assert.equal(human.props.onToggle, undefined);
  assert.ok(label(page.tree).includes('口播配置'));
  assert.equal(elements(page.tree, item => item.type?.name === 'OralAssetSection' && item.props.kind === 'scene').length, 0);
  assert.equal(elements(page.tree, item => item.type?.name === 'OralAssetSection' && item.props.kind === 'broll').length, 1);
  const fields = component(page.tree, 'OralPresentationFields');
  fields.props.onChange({ template: null }); page.render();
  assert.equal(component(page.tree, 'DailyResetDialog'), undefined);
  assert.equal(state.rows[f.row.scriptId].presentation.template, null);
  assert.equal(state.jobs, f.oral.jobs);
  assert.equal(state.rows[f.row.scriptId].audio, f.row.audio);
  assert.equal(state.rows[f.row.scriptId].configRevision, f.row.configRevision);
  assert.ok(label(page.tree).includes('口播稿'));
  page.unmount();
});

test('oral group tabs block unfinished drafts and retain independent choices after completion', async () => {
  const f = await fixture('oral-tabs', 3), draftStore = {};
  let state = f.oral;
  const props = { ...f.props, stage: 'confirmation', draftStore,
    onChange: update => { state = typeof update === 'function' ? update(state) : update; } };
  const page = shallow(OralProductionWorkbench, props);
  const tabs = () => elements(page.tree, item => item.props.role === 'tab');
  const visible = () => elements(page.tree, item => item.props.role === 'tabpanel' && !item.props.hidden);
  const body = () => component(visible()[0], 'ScriptBody');
  assert.deepEqual(tabs().map(label), ['第 1 组', '第 2 组', '第 3 组']);
  assert.equal(visible().length, 1);
  assert.equal(tabs()[0].props['aria-selected'], true);
  assert.equal(tabs()[0].props['aria-controls'], visible()[0].props.id);
  assert.equal(elements(page.tree, item => item.props.className === 'oral-script-assets-heading').length, 3);
  assert.equal(elements(page.tree, item => item.type === 'button' && item.props['aria-label']?.startsWith('匹配素材：')).length, 0);
  const original = body().props.node.content;
  body().props.onEdit(body().props.node.id, original + '\n第一组独立修改'); page.render();
  assert.equal(tabs()[1].props.disabled, true);
  tabs()[1].props.onClick(); page.render();
  assert.ok(body().props.node.content.endsWith('第一组独立修改'));
  body().props.onEdit(body().props.node.id, original); page.render();
  component(visible()[0], 'OralPresentationFields').props.onChange({ template: null }); page.render({ ...props, oral: state });
  tabs()[1].props.onClick(); page.render();
  assert.equal(visible().length, 1);
  assert.ok(!body().props.node.content.includes('第一组独立修改'));
  assert.ok(component(visible()[0], 'OralPresentationFields').props.row.presentation.template);
  tabs()[0].props.onClick(); page.render();
  assert.equal(body().props.node.content, original);
  assert.equal(component(visible()[0], 'OralPresentationFields').props.row.presentation.template, null);
  tabs()[1].props.onClick(); page.render();
  page.unmount();
  const reopened = shallow(OralProductionWorkbench, { ...props, oral: state });
  const selected = elements(reopened.tree, item => item.props.role === 'tab' && item.props['aria-selected']);
  assert.equal(label(selected[0]), '第 2 组');
  reopened.unmount();
});

test('oral groups cannot advance while synthesis is in flight', async () => {
  const f = await fixture('oral-tabs-busy', 2); let finish;
  const page = shallow(OralProductionWorkbench, { ...f.props, oral: { ...f.oral, jobs: [] }, stage: 'confirmation',
    onPrepareScript: () => new Promise(resolve => { finish = () => resolve(() => {}); }) });
  const firstBody = component(page.tree, 'ScriptBody');
  firstBody.props.onEdit(firstBody.props.node.id, firstBody.props.node.content + '\n修改文案'); page.render();
  elements(page.tree, item => item.type === 'button' && label(item) === '确认并合成口播')[0].props.onClick(); page.render();
  const tabs = elements(page.tree, item => item.props.role === 'tab');
  assert.equal(tabs[1].props.disabled, true);
  tabs[1].props.onClick(); page.render();
  let active = elements(page.tree, item => item.props.role === 'tabpanel' && !item.props.hidden)[0];
  assert.equal(component(active, 'ScriptBody').props.node.production.task.sequence, 1);
  finish(); await new Promise(resolve => setTimeout(resolve, 0)); page.render();
  const panels = elements(page.tree, item => item.props.role === 'tabpanel');
  assert.equal(panels[1].props.hidden, true);
  assert.equal(component(panels[0], 'AudioCell').props.refresh, 1);
  assert.equal(component(panels[1], 'AudioCell').props.refresh, 0);
  elements(page.tree, item => item.props.role === 'tab')[1].props.onClick(); page.render();
  assert.equal(elements(page.tree, item => item.props.role === 'tabpanel')[1].props.hidden, false);
  page.unmount();
});

test('oral footer advances to the next group and offers batch output only at the end', async () => {
  const f = await fixture('oral-footer', 2);
  const page = shallow(OralProductionWorkbench, { ...f.props, oral: { ...f.oral, jobs: [] }, stage: 'confirmation' });
  assert.equal(label(primary(page.tree)), '查看下一组');
  assert.equal(primary(page.tree).props.disabled, false);
  primary(page.tree).props.onClick(); page.render();
  assert.equal(label(primary(page.tree)), '批量生成视频');
  assert.equal(primary(page.tree).props.disabled, true, 'the second manuscript still needs audio');
  assert.equal(elements(page.tree, item => item.props.role === 'tab')[1].props['aria-selected'], true);
  elements(page.tree, item => item.type === 'button' && label(item) === '上一步')[0].props.onClick(); page.render();
  assert.equal(label(primary(page.tree)), '查看下一组');
  page.unmount();
});

test('broll drawer previews library and uploaded videos in place, locks replacement, and unlocks after deletion', async () => {
  let controls; const saves = [], uploadCalls = [];
  const asset = { kind: 'broll', name: '', description: '', src: '', status: 'missing' };
  const selected = { ...asset, id: 'selected', name: '所选视频', src: '/selected.mp4', status: 'matched', ref: { id: 'selected', type: 'video' } };
  const drawer = shallow(AssetDrawer, { asset, isNew: true, compactModal: true, script: { shots: [] }, candidates: [], kindLabel: '空镜',
    mediaType: 'video', actionsInsidePreview: true, lockMediaSelection: true, videoFullscreen: true,
    canSaveDraft: draft => Boolean(draft.src), onSave: draft => saves.push(draft),
    onUpload: async (draft, file) => { uploadCalls.push(file); return { ...selected, id: 'uploaded', name: file.name, src: '/uploaded.mp4' }; },
    renderImageActions: value => { controls = value; return '添加素材 / 上传素材'; } }, { runEffects: false });
  const preview = () => elements(drawer.tree, item => item.props.className?.startsWith('nbr-drawer-image'))[0];
  const actions = () => elements(preview(), item => item.props.className === 'nbr-image-actions')[0];
  assert.equal(actions().props.hidden, false);
  await controls.replace('正在读取素材…', async () => selected); drawer.render();
  assert.equal(elements(preview(), item => item.type === 'video')[0].props.src, selected.src);
  assert.equal(elements(preview(), item => item.type === 'video')[0].props.controls, true);
  assert.equal(elements(preview(), item => item.props['aria-label'] === '全屏查看视频').length, 1);
  assert.equal(actions().props.hidden, true);
  let replacements = 0;
  await controls.replace('替换', async () => { replacements++; return { ...selected, src: '/wrong.mp4' }; }); drawer.render();
  assert.equal(replacements, 0);
  elements(drawer.tree, item => item.props['aria-label'] === '删除预览视频')[0].props.onClick(); drawer.render();
  assert.equal(actions().props.hidden, false);
  const file = { name: '上传视频.mp4' };
  elements(drawer.tree, item => item.props.type === 'file')[0].props.onChange({ target: { files: [file], value: 'video' } });
  await new Promise(resolve => setTimeout(resolve, 0)); drawer.render();
  assert.deepEqual(uploadCalls, [file]);
  assert.equal(elements(preview(), item => item.type === 'video')[0].props.src, '/uploaded.mp4');
  elements(drawer.tree, item => item.type === 'button' && label(item) === '保存')[0].props.onClick();
  await new Promise(resolve => setTimeout(resolve, 0)); drawer.render();
  assert.equal(saves[0].src, '/uploaded.mp4');
  drawer.unmount();
});

test('broll matching lives on the section heading and its add dialog exposes only library and upload controls', async () => {
  const f = await fixture();
  const row = { ...f.row, assets: { ...f.row.assets, brolls: [] } };
  let state = { ...f.oral, rows: { ...f.oral.rows, [row.scriptId]: row } };
  const section = shallow(OralAssetSection, { kind: 'broll', row, entry: { task: { sequence: 1, theme: 'LS8' }, script: { id: row.scriptId } }, catalog: [],
    onChange: update => { state = update(state); } }, { runEffects: false });
  const heading = elements(section.tree, item => item.type === 'h4')[0];
  const match = component(heading, 'MatchAssetsButton'); assert.ok(match);
  match.props.onMatchAssets(); section.render();
  assert.equal(state.rows[row.scriptId].assets.brolls.length, 1);
  elements(section.tree, item => item.props['aria-label'] === '添加空镜')[0].props.onClick(); section.render();
  const dialog = component(section.tree, 'AssetDrawer');
  assert.equal(dialog.props.actionsInsidePreview, true);
  assert.equal(dialog.props.lockMediaSelection, true);
  const actions = dialog.props.renderImageActions({ draft: {}, busy: '', replace() {}, upload() {} });
  assert.equal(component(actions, 'MatchAssetsButton'), undefined);
  assert.ok(label(actions).includes('添加素材')); assert.ok(label(actions).includes('上传素材'));
  section.unmount();
});

test('generated speech blocks repeat synthesis until the script changes and stays generated on return', async () => {
  const f = await fixture(); let saves = 0, writes = 0;
  const props = { ...f.props, stage: 'confirmation', onPrepareScript: async () => { saves++; return () => {}; },
    onChange: () => { writes++; } };
  const page = shallow(OralProductionWorkbench, props);
  const confirm = () => elements(page.tree, item => item.type === 'button' && item.props.className?.includes('oral-script-confirm'))[0];
  assert.equal(label(confirm()), '已生成口播');
  assert.equal(confirm().props.disabled, true);
  confirm().props.onClick(); page.render();
  assert.equal(component(page.tree, 'DailyResetDialog'), undefined);
  assert.equal(saves, 0); assert.equal(writes, 0);

  const body = component(page.tree, 'ScriptBody');
  body.props.onEdit(body.props.node.id, body.props.node.content + '\n补充空间体验。'); page.render();
  assert.equal(label(confirm()), '确认并合成口播');
  assert.equal(confirm().props.disabled, false);
  body.props.onEdit(body.props.node.id, body.props.node.content); page.render();
  assert.equal(label(confirm()), '已生成口播');
  assert.equal(confirm().props.disabled, true);

  page.render({ ...props, stage: 'output' }); page.render(props);
  assert.equal(label(confirm()), '已生成口播'); assert.equal(confirm().props.disabled, true);
  page.unmount();
  const reopened = shallow(OralProductionWorkbench, props);
  const generated = elements(reopened.tree, item => item.type === 'button' && label(item) === '已生成口播')[0];
  assert.equal(generated.props.disabled, true);
  reopened.unmount();
});


test('oral broll drag and keyboard moves save order and preserve generated audio', async () => {
  const f = await fixture('oral-sort');
  const clips = ['A', 'B', 'C'].map(name => ({ ...f.row.assets.broll, id: name, name, src: 'assets/' + name + '.mp4', status: 'matched', ignored: false, ref: { source: 'demo', id: name, type: 'video', name } }));
  let state = setOralAssetItems(f.oral, f.row.scriptId, 'broll', clips), writes = 0;
  const props = () => ({ kind: 'broll', row: state.rows[f.row.scriptId], entry: { task: {} },
    onChange: update => { ++writes; state = update(state); } });
  const page = shallow(OralAssetSection, props());
  const cards = () => elements(page.tree, item => item.type?.name === 'MixcutMaterialCard');
  const event = { clientX: 90, preventDefault() {}, stopPropagation() {}, dataTransfer: { setData() {} }, currentTarget: { getBoundingClientRect: () => ({ left: 0, right: 100 }) } };
  assert.ok(label(page.tree).includes('拖动视频以调整空镜顺序'));
  cards()[0].props.onDragStart(event); page.render();
  cards()[2].props.onDragOver(event); page.render();
  assert.equal(cards()[2].props.dropPosition, 'after');
  cards()[2].props.onDrop(event); page.render(props());
  assert.deepEqual(oralAssetItems(state.rows[f.row.scriptId], 'broll').map(item => item.name), ['B', 'C', 'A']);
  assert.equal(state.rows[f.row.scriptId].audio, f.row.audio);
  assert.ok(label(page.tree).includes('A已移至第 3 位'));
  cards()[0].props.onMove(-1); assert.equal(writes, 1);
  cards()[0].props.onMove(1); page.render(props());
  assert.deepEqual(oralAssetItems(state.rows[f.row.scriptId], 'broll').map(item => item.name), ['C', 'B', 'A']);
  const restored = JSON.parse(JSON.stringify(state));
  assert.deepEqual(oralAssetItems(restored.rows[f.row.scriptId], 'broll').map(item => item.name), ['C', 'B', 'A']);
  page.render({ ...props(), disabled: true });
  assert.ok(cards().every(card => card.props.draggableDisabled && !card.props.onMove && !card.props.onRemove));
  page.unmount();
});

test('oral broll drag rejects other groups and stale selections', async () => {
  const f = await fixture('oral-sort-scope');
  const clips = ['A', 'B', 'C'].map(name => ({ ...f.row.assets.broll, id: name, name, src: 'assets/' + name + '.mp4', status: 'matched', ignored: false, ref: { source: 'demo', id: name, type: 'video', name } }));
  const state = setOralAssetItems(f.oral, f.row.scriptId, 'broll', clips), row = state.rows[f.row.scriptId];
  let pending, writes = 0;
  const first = shallow(OralAssetSection, { kind: 'broll', row, onChange: update => { pending = update; } });
  const second = shallow(OralAssetSection, { kind: 'broll', row: { ...row, scriptId: 'other-group' }, onChange: () => { ++writes; } });
  const cards = page => elements(page.tree, item => item.type?.name === 'MixcutMaterialCard');
  const event = { clientX: 90, preventDefault() {}, stopPropagation() {}, dataTransfer: { setData() {} }, currentTarget: { getBoundingClientRect: () => ({ left: 0, right: 100 }) } };
  cards(first)[0].props.onDragStart(event); first.render();
  cards(second)[2].props.onDrop(event); assert.equal(writes, 0);
  cards(first)[2].props.onDrop(event); assert.equal(typeof pending, 'function');
  const changed = setOralAssetItems(state, row.scriptId, 'broll', clips.slice(1));
  assert.equal(pending(changed), changed);
  first.unmount(); second.unmount();
});
