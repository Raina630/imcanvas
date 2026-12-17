import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { mixcutEditSignature, commitMixcutDraft } from './im-canvas-mixcut-edit-draft.js';
import { isResetProductionJob } from './im-canvas-daily-reset.js';
import { ensureDailyTask, confirmProductionTasks, productionScriptsForSchedule } from './im-canvas-production-workflow.js';

const require = createRequire(import.meta.url), reactPath = require.resolve('react');
const directory = await mkdtemp(join(tmpdir(), 'mixcut-stage-draft-')), output = join(directory, 'ui.cjs');
const bundled = await build({ stdin: { contents: `export {MixcutProductionWorkbench} from './im-canvas-production-mixcut.jsx'; export {setHarness} from 'react';`,
  resolveDir: fileURLToPath(new URL('.', import.meta.url)) }, bundle: true, platform: 'node', format: 'cjs', write: false, outfile: output,
  plugins: [{ name: 'shallow-hooks', setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'shallow-hooks' }));
    builder.onLoad({ filter: /.*/, namespace: 'shallow-hooks' }, () => ({ loader: 'js', resolveDir: fileURLToPath(new URL('.', import.meta.url)), contents: `
      import React from ${JSON.stringify(reactPath)}; export * from ${JSON.stringify(reactPath)}; export default React;
      let harness; export const setHarness = value => { harness = value; };
      export const useState = value => harness.useState(value);
      export const useRef = value => harness.useRef(value);
      export const useId = () => harness.useRef('test-tabs').current;
      export const useEffect = (callback, deps) => harness.useEffect(callback, deps);
    ` }));
  } }] });
await writeFile(output, bundled.outputFiles[0].contents);
const { MixcutProductionWorkbench, setHarness } = require(output);
after(() => rm(directory, { recursive: true, force: true }));

function shallow(Component, initialProps) {
  const slots = []; let cursor, dirty, queued, tree, props = initialProps;
  const hooks = {
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => { const next = typeof value === 'function' ? value(slots[index]) : value;
        if (!Object.is(next, slots[index])) { slots[index] = next; dirty = true; } }]; },
    useRef(initial) { const index = cursor++; return slots[index] ||= { current: initial }; },
    useEffect(callback, deps) { const index = cursor++, previous = slots[index];
      if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps?.[i]))) {
        slots[index] = { deps }; queued.push(() => { previous?.cleanup?.(); slots[index].cleanup = callback(); }); } },
  };
  const render = (nextProps = props) => { props = nextProps; let count = 0;
    do { cursor = 0; dirty = false; queued = []; setHarness(hooks); tree = Component(props); for (const effect of queued) effect();
      assert.ok(++count < 10, 'workbench state should settle'); } while (dirty); return tree; };
  render(); return { render, unmount: () => slots.forEach(slot => slot?.cleanup?.()), get tree() { return tree; } };
}
function component(tree, name) {
  if (Array.isArray(tree)) return tree.map(item => component(item, name)).find(Boolean);
  if (!tree?.props) return;
  return tree.type?.name === name ? tree : component(tree.props.children, name);
}
function fixture(id = 'mixcut-draft') {
  const task = ensureDailyTask({}, { row: { id, date: '2026-12-11', contentType: '产品混剪', quantity: 1, theme: 'LS8', sellingPoints: '空间' } });
  const nodes = confirmProductionTasks(task.state.nodes, task.runId), script = productionScriptsForSchedule(nodes, task.runId)[0];
  const plan = { ready: true, shots: [{ id: 'shot', duration: 3 }], variants: [{ variantId: 'group', materials: [{ shotId: 'shot', assetId: 'old-asset', src: '/old.mp4' }] }] };
  const mixcut = { scriptId: script.id, scriptRevision: script.production.revision, plan,
    presentation: { titles: ['原花字'], notes: { left: '', right: '' }, voiceId: 'warm-female' },
    flowerText: '原花字', jobs: [{ id: 'old-job', rows: [{ status: 'completed', result: { src: '/completed.mp4' } }] }] };
  return { scheduleId: task.runId, projectId: 'project', nodes, scripts: [script], stage: 2, mixcut };
}

test('polling, selection and playback do not make an unchanged mixcut dirty', () => {
  const baseline = { count:3, configRevision:2, presentation:{ titles:['花字'], coverEnabled:false }, jobs:[{ id:'old' }] };
  const latest = { ...baseline, stage:2, previewVariantId:'group-2', selectedRows:{ old:['one'] },
    presentation:{ ...baseline.presentation, coverEnabled:true }, jobs:[{ id:'old', progress:100 }] };
  assert.equal(mixcutEditSignature(baseline), mixcutEditSignature(latest));
  assert.notEqual(mixcutEditSignature(baseline), mixcutEditSignature({ ...baseline, targetModel:'LS9' }));
});

test('confirmed drafts preserve unrelated runtime updates and retire the old output monotonically', () => {
  const baseline = { count:3, configRevision:2, presentation:{ titles:['花字'], coverEnabled:false }, jobs:[{ id:'old' }] };
  const latest = { ...baseline, archived:{ file:{ id:'archived' } }, jobs:[{ id:'old', progress:100 }],
    presentation:{ ...baseline.presentation, coverEnabled:true } };
  const draft = { ...baseline, count:4, configRevision:3 };
  const next = commitMixcutDraft(latest, baseline, draft, true);
  assert.equal(next.count, 4);
  assert.equal(next.presentation.coverEnabled, true);
  assert.equal(next.archived, latest.archived);
  assert.equal(next.configRevision, 4);
  assert.deepEqual(next.jobs, []);
  assert.equal(isResetProductionJob(next, { id:'old' }), true);
  assert.equal(latest.jobs[0].progress, 100);
  assert.throws(() => commitMixcutDraft({ ...latest, count:5 }, baseline, draft, true), /配置已更新/);
});

test('mixcut preview replacements and copy drafts survive step round trips without changing saved output', async () => {
  const f = fixture(), other = fixture('other-mixcut'), writes = [];
  const props = { ...f, onChange: value => writes.push(value), actions: { preview: async (_id, run) => ({ ...run,
    materialOverrides: [{ variantId: 'group', shotId: 'shot', assetId: 'new-asset' }],
    plan: { ...run.plan, variants: [{ variantId: 'group', materials: [{ shotId: 'shot', assetId: 'new-asset', src: '/new.mp4' }] }] } }) } };
  const page = shallow(MixcutProductionWorkbench, props);
  await component(page.tree, 'MaterialPage').props.actions.replace(f.scheduleId, {}); page.render();
  const plan = component(page.tree, 'MaterialPage').props.plan;
  page.render({ ...props, stage: 1 });
  component(page.tree, 'CopyPage').props.setPresentation({ titles: ['新花字'] }); page.render();
  page.render(props);
  assert.equal(component(page.tree, 'MaterialPage').props.plan, plan);
  assert.equal(plan.variants[0].materials[0].assetId, 'new-asset');
  page.render(other);
  assert.equal(component(page.tree, 'MaterialPage').props.plan, other.mixcut.plan);
  page.render(props);
  assert.equal(component(page.tree, 'MaterialPage').props.plan, plan);
  page.render({ ...props, stage: 1 });
  assert.equal(component(page.tree, 'CopyPage').props.presentation.titles[0], '新花字');
  assert.deepEqual(writes, []);
  assert.equal(f.mixcut.plan.variants[0].materials[0].assetId, 'old-asset');
  assert.equal(f.mixcut.jobs[0].rows[0].result.src, '/completed.mp4');
});

test('task-owned mixcut drafts survive remount and restore clears only the current step', async () => {
  const f = fixture(), draftStore = {}, writes = [];
  const props = { ...f, draftStore, onChange: value => writes.push(value), actions: { preview: async (_id, run) => ({ ...run,
    materialOverrides: [{ variantId: 'group', shotId: 'shot', assetId: 'uploaded-asset' }] }) } };
  let page = shallow(MixcutProductionWorkbench, { ...props, stage: 1 });
  component(page.tree, 'CopyPage').props.setPresentation({ titles: ['保留花字'] }); page.render();
  page.render(props);
  await component(page.tree, 'MaterialPage').props.actions.upload(f.scheduleId, {}); page.render();
  page.unmount(); page = shallow(MixcutProductionWorkbench, props);
  assert.equal(component(page.tree, 'MaterialPage').props.mixcut.materialOverrides[0].assetId, 'uploaded-asset');
  component(page.tree, 'MaterialPage').props.onStart(); page.render();
  component(page.tree, 'DailyResetDialog').props.onCancel(); page.render();
  assert.equal(component(page.tree, 'MaterialPage').props.mixcut.materialOverrides, undefined);
  page.render({ ...props, stage: 1 });
  assert.equal(component(page.tree, 'CopyPage').props.presentation.titles[0], '保留花字');
  assert.deepEqual(Object.keys(draftStore), [f.projectId + ':' + f.scheduleId + ':1']);
  assert.deepEqual(writes, []);
});
