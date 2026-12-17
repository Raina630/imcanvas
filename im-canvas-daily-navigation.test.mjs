import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { ensureDailyTask, confirmProductionTasks, productionScriptsForSchedule, markScriptRunning,
  applyScriptGeneration, applyScriptCheck, approveProductionScripts, collectApprovedScripts } from './im-canvas-production-workflow.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';
import { reconcileOralRun, setOralPresenter } from './im-canvas-production-assets.js';
import { DEFAULT_DRAW_COUNT } from './im-canvas-production-draws.js';
import { DEFAULT_GRAPHIC_PALETTE_IDS } from './im-canvas-graphic-palettes.js';
import { collectGraphicTasks, regenerateDailyGraphicTask } from './im-canvas-graphic-task-source.js';

const require = createRequire(import.meta.url), reactPath = require.resolve('react');
const directory = await mkdtemp(join(tmpdir(), 'daily-navigation-')), output = join(directory, 'ui.cjs');
const bundled = await build({ stdin: { contents: `export {DailyCreationPage} from './im-canvas-daily-creation.jsx';
  export {setHarness} from 'react';`, resolveDir: fileURLToPath(new URL('.', import.meta.url)) },
  bundle: true, platform: 'node', format: 'cjs', write: false, outfile: output,
  plugins: [{ name: 'shallow-hooks', setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'shallow-hooks' }));
    builder.onLoad({ filter: /.*/, namespace: 'shallow-hooks' }, () => ({ loader: 'js', resolveDir: fileURLToPath(new URL('.', import.meta.url)), contents: `
      import React from ${JSON.stringify(reactPath)}; export * from ${JSON.stringify(reactPath)}; export default React;
      let harness; export const setHarness = value => { harness = value; };
      export const useState = value => harness.useState(value);
      export const useRef = value => harness.useRef(value);
      export const useEffect = (callback, deps) => harness.useEffect(callback, deps);
    ` }));
  } }] });
await writeFile(output, bundled.outputFiles[0].contents);
const { DailyCreationPage, setHarness } = require(output);
after(() => rm(directory, { recursive: true, force: true }));

function shallow(Component, initialProps) {
  const slots = []; let cursor, dirty, effects, tree, props = initialProps;
  const hooks = {
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => { const next = typeof value === 'function' ? value(slots[index]) : value;
        if (!Object.is(next, slots[index])) { slots[index] = next; dirty = true; } }]; },
    useRef(initial) { const index = cursor++; return slots[index] ||= { current: initial }; },
    useEffect(callback, deps) { const index = cursor++, previous = slots[index];
      if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps?.[i]))) {
        slots[index] = { deps }; effects.push(() => { previous?.cleanup?.(); slots[index].cleanup = callback(); }); } },
  };
  const render = (nextProps = props) => { props = nextProps; let count = 0;
    do { cursor = 0; dirty = false; effects = []; setHarness(hooks); tree = Component(props);
      for (const effect of effects) effect(); assert.ok(++count < 10, 'navigation state should settle'); } while (dirty);
    return tree; };
  render(); return { render, get tree() { return tree; } };
}
function elements(tree, predicate) {
  const found = []; const visit = value => { if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object' || !value.props) return;
    if (predicate(value)) found.push(value); visit(value.props.children); };
  visit(tree); return found;
}
const component = (tree, name) => elements(tree, item => item.type?.name === name)[0];
const day = '2026-12-11';
const unexpected = name => () => assert.fail('navigation must not ' + name);

async function fixture(contentType) {
  const row = { id: 'navigation-task', date: day, contentType, quantity: 1, theme: 'LS8 空间体验', sellingPoints: '座舱空间',
    ...(contentType === '数字人口播' && { drawCount: DEFAULT_DRAW_COUNT }) };
  const initial = ensureDailyTask({}, { row });
  let nodes = contentType === '图文讲解'
    ? regenerateDailyGraphicTask(initial.state.nodes, initial.runId, { quantity: 1, sellingPoints: row.sellingPoints,
      graphicPaletteIds: [DEFAULT_GRAPHIC_PALETTE_IDS[0]] })
    : confirmProductionTasks(initial.state.nodes, initial.runId);
  if (contentType !== '图文讲解') {
    const adapter = createProductionAdapters({ delayMs: 0 });
    for (const script of productionScriptsForSchedule(nodes, initial.runId)) {
      nodes = markScriptRunning(nodes, script.id, 'navigation');
      nodes = applyScriptGeneration(nodes, script.id, { ...await adapter.skills.generate({ task: script.production.task }),
        attemptId: 'navigation', inputRevision: 1 });
      nodes = applyScriptCheck(nodes, script.id, { attemptId: 'navigation', inputRevision: 2, result: { passed: true, issues: [] } });
      nodes = approveProductionScripts(nodes, initial.runId, [script.id]);
    }
  }
  let collection, run, workbench, last;
  if (contentType === '数字人口播') {
    collection = 'oral'; workbench = 'OralProductionWorkbench'; last = 2;
    const approved = collectApprovedScripts(nodes);
    run = setOralPresenter(reconcileOralRun(undefined, approved), 'person-casual', approved, row.quantity);
    run = { ...run, humanSelectionInitialized: true, humansConfirmedAt: 'confirmed',
      rows: Object.fromEntries(Object.entries(run.rows).map(([id, row]) => [id, { ...row,
        audio: { src: '/saved.mp3', scriptRevision: row.scriptRevision, humanId: row.humanId, voiceId: row.voiceId } }])) };
    run.jobs = [{ id: 'saved-job', strategy: 'separate', rows: Object.values(run.rows).flatMap(input =>
      Array.from({ length: row.drawCount }, (_, index) => ({
        id: index ? 'saved-output-' + index : 'saved-output', drawIndex: index + 1, scriptId: input.scriptId,
        status: 'completed', snapshot: { ...input, task: { sequence: 1 } }, result: { src: '/saved-' + index + '.mp4' },
      }))) }];
  } else if (contentType === '图文讲解') {
    collection = 'graphic'; workbench = 'GraphicProductionWorkbench'; last = 2;
    const source = collectGraphicTasks(nodes)[0];
    run = { rows: { [source.script.id]: { scriptId: source.script.id, scriptRevision: source.script.revision,
      taskId: source.task.id, sequence: 1, theme: row.theme, approvalActive: true, configRevision: 3,
      copyConfirmedRevision: 3, templateId: 'comparison', template: { id: 'comparison' }, status: 'assets',
      pages: [{ id: 'saved-page', order: 1, status: 'ready', copy: { title: '空间体验', body: '已确认文案' }, matchedAt: 'matched',
        assets: [{ slotId: 'product', status: 'matched', ref: { id: 'saved-photo' } }],
        currentVersionId: 'saved-version', versions: [{ id: 'saved-version', ref: { id: 'saved-image' } }] }],
    } }, exports: [{ id: 'saved-export', ref: { id: 'archive-image' } }] };
  } else {
    collection = 'mixcut'; workbench = 'MixcutProductionWorkbench'; last = 3;
    const script = productionScriptsForSchedule(nodes, initial.runId)[0];
    run = { scriptId: script.id, scriptRevision: script.production.revision, configRevision: 3, count: 1, stage: 3,
      plan: { ready: true, variants: [{ variantId: 'saved-group', shots: [{ shotId: 'saved-shot', assetId: 'saved-clip' }] }] },
      uploadedMaterials: [{ id: 'saved-upload', src: '/saved-clip.mp4' }],
      jobs: [{ id: 'saved-job', rows: [{ id: 'saved-output', status: 'completed', result: { src: '/saved.mp4' } }] }] };
  }
  run.archived = { 'saved-output': 'saved-project-file' };
  let saved = run;
  const props = () => ({ project: { id: 'navigation-project' }, rows: [row], nodes, date: day, entry: { date: day, rowId: row.id },
    graphicActions: { templates: [{ id: 'comparison' }], generateSharedContent: unexpected('regenerate graphic content') },
    [collection]: { [initial.runId]: saved }, onMixcutChange: (_id, update) => { saved = typeof update === 'function' ? update(saved) : update; },
    onConfirm: unexpected('regenerate a task'), onCommitScripts: unexpected('commit scripts'),
    onGenerate: unexpected('generate scripts'), onApprove: unexpected('reapprove scripts'), onOralChange: unexpected('replace oral assets') });
  return { collection, workbench, last, props, get nodes() { return nodes; }, get run() { return saved; },
    replaceRun: next => { saved = next; }, replaceNodes: next => { nodes = next; } };
}
function navigate(page, f, stage) {
  component(page.tree, 'StepNavigation').props.onChange(stage); page.render(f.props());
  assert.equal(component(page.tree, 'StepNavigation').props.current, stage);
  assert.equal(component(page.tree, 'DailyResetDialog'), undefined);
}

test('all three completed tasks retain saved materials, outputs and revisions through backward/forward navigation and reopen', async () => {
  for (const type of ['数字人口播', '图文讲解', '产品混剪']) {
    const f = await fixture(type), nodesBefore = JSON.stringify(f.nodes), { stage: ignored, ...before } = f.run;
    let page = shallow(DailyCreationPage, f.props());
    const draftStore = component(page.tree, f.workbench).props.draftStore;
    assert.ok(draftStore, type + ' has task-owned draft storage');
    for (const stage of [...Array.from({ length: f.last + 1 }, (_, i) => f.last - i),
      ...Array.from({ length: f.last + 1 }, (_, i) => i)]) {
      navigate(page, f, stage);
      const bench = component(page.tree, f.workbench);
      if (bench) {
        assert.equal(bench.props[f.collection === 'oral' ? 'oral' : f.collection === 'graphic' ? 'run' : 'mixcut'], f.run);
        assert.equal(bench.props.draftStore, draftStore, type + ' restores the same draft store after earlier steps unmount the workbench');
      }
      const { stage: changedStage, ...after } = f.run;
      assert.deepEqual(after, before, type + ' keeps all saved content when changing steps');
      assert.equal(JSON.stringify(f.nodes), nodesBefore, type + ' keeps saved script revisions');
    }
    page = shallow(DailyCreationPage, f.props());
    assert.equal(component(page.tree, 'StepNavigation').props.current, f.last, type + ' reopens with its saved output');
    assert.equal(component(page.tree, 'StepNavigation').props.outputComplete, true);
  }
});

test('accepted task and input revisions replace the draft store instead of restoring obsolete materials', async () => {
  for (const type of ['数字人口播', '图文讲解', '产品混剪']) {
    const f = await fixture(type), page = shallow(DailyCreationPage, f.props());
    const before = component(page.tree, f.workbench).props.draftStore;
    f.replaceRun({ ...f.run, resetAt: '2026-12-11T13:00:00Z' }); page.render(f.props());
    const reset = component(page.tree, f.workbench).props.draftStore;
    assert.notEqual(reset, before, type + ' discards drafts after an accepted reset');
    if (type === '图文讲解') {
      f.replaceRun({ ...f.run, rows: Object.fromEntries(Object.entries(f.run.rows).map(([id, row]) => [id, { ...row,
        pages: row.pages.map(page => ({ ...page, progress: 100 })) }])) });
      page.render(f.props());
      assert.equal(component(page.tree, f.workbench).props.draftStore, reset, 'graphic progress does not discard stage drafts');
      f.replaceRun({ ...f.run, rows: Object.fromEntries(Object.entries(f.run.rows).map(([id, row]) => [id, { ...row,
        configRevision: row.configRevision + 1, copyConfirmedRevision: undefined }])) });
      page.render(f.props()); navigate(page, f, 1);
      assert.notEqual(component(page.tree, f.workbench).props.draftStore, reset, 'committed graphic copy/template revisions discard obsolete downstream drafts');
    } else {
      f.replaceNodes(f.nodes.map(node => node.production?.role === 'script'
        ? { ...node, production: { ...node.production, revision: node.production.revision + 1,
          approvedRevision: node.production.revision + 1,
          check: { ...node.production.check, inputRevision: node.production.revision + 1 } } } : node));
      page.render(f.props());
      // Changed approvals may move the page back to script confirmation.
      navigate(page, f, 1);
      assert.notEqual(component(page.tree, f.workbench).props.draftStore, reset, type + ' discards drafts for an earlier script revision');
    }
  }
});

test('unchanged completed task briefs continue through the actual primary action without resetting generated work', async () => {
  for (const type of ['数字人口播', '图文讲解', '产品混剪']) {
    const f = await fixture(type), nodesBefore = JSON.stringify(f.nodes);
    const page = shallow(DailyCreationPage, f.props()); navigate(page, f, 0);
    const before = JSON.stringify(f.run);
    const brief = component(page.tree, 'TaskBriefForm'), form = shallow(brief.type, brief.props);
    const next = elements(form.tree, item => item.type === 'button' && /(?:^| )dc-primary(?: |$)/u.test(item.props.className || ''))[0];
    assert.ok(next); assert.equal(next.props.disabled, false);
    if (next.props.onClick) next.props.onClick();
    else { assert.equal(next.props.type, 'submit'); form.tree.props.onSubmit({ preventDefault() {} }); }
    page.render(f.props());
    assert.equal(component(page.tree, 'DailyResetDialog'), undefined, type + ' continuing is navigation');
    assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
    assert.equal(JSON.stringify(f.run), before);
    assert.equal(JSON.stringify(f.nodes), nodesBefore);
  }
});

test('saved material matching completion advances an explicitly selected script step without a workbench callback', async () => {
  const f = await fixture('产品混剪');
  f.replaceRun({ ...f.run, stage:1, plan:undefined, jobs:[] });
  const page = shallow(DailyCreationPage, f.props());
  component(page.tree, 'MixcutProductionWorkbench').props.onStageChange(1); page.render(f.props());
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
  const plan = { ready:true, planToken:'new-match', variants:[] };
  // The service saves a successful result before the async workbench callback runs.
  f.replaceRun({ ...f.run, stage:2, plan }); page.render(f.props());
  assert.equal(component(page.tree, 'StepNavigation').props.current, 2);
  assert.equal(component(page.tree, 'MixcutProductionWorkbench').props.stage, 2);
  assert.equal(component(page.tree, 'MixcutProductionWorkbench').props.mixcut.plan, plan);
  // Going back remains possible; keeping the saved plan must not push us forward again.
  component(page.tree, 'MixcutProductionWorkbench').props.onStageChange(1); page.render(f.props());
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
  page.render(f.props());
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
  const nextPlan = { ...plan, planToken:'rematched' };
  f.replaceRun({ ...f.run, stage:2, plan:nextPlan }); page.render(f.props());
  assert.equal(component(page.tree, 'StepNavigation').props.current, 2);
});

test('failed matching and stale results from a different task never advance the script step', async () => {
  const f = await fixture('产品混剪');
  f.replaceRun({ ...f.run, stage:1, plan:undefined, jobs:[] });
  const page = shallow(DailyCreationPage, f.props());
  component(page.tree, 'MixcutProductionWorkbench').props.onStageChange(1); page.render(f.props());
  f.replaceRun({ ...f.run, serviceError:'匹配失败' }); page.render(f.props());
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
  const props = f.props(), otherId = 'different-task';
  page.render({ ...props, mixcut:{ ...props.mixcut, [otherId]:{ stage:2, plan:{ ready:true } } } });
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
});

test('graphics keep inputs, image versions and archive records throughout the merged three-step navigation', async () => {
  const f = await fixture('图文讲解'), before = JSON.stringify(f.run), nodesBefore = JSON.stringify(f.nodes);
  const page = shallow(DailyCreationPage, f.props());
  for (const stage of [1, 0, 1, 2, 0, 2]) navigate(page, f, stage);
  assert.equal(JSON.stringify(f.run), before);
  assert.equal(JSON.stringify(f.nodes), nodesBefore);
  const reopened = shallow(DailyCreationPage, f.props());
  assert.equal(component(reopened.tree, 'StepNavigation').props.current, 2);
});

test('graphics retain drafts during output progress and invalidate them only after accepted input revisions', async () => {
  const f = await fixture('图文讲解'), page = shallow(DailyCreationPage, f.props());
  const before = component(page.tree, f.workbench).props.draftStore;
  f.replaceRun({ ...f.run, rows: Object.fromEntries(Object.entries(f.run.rows).map(([id, row]) => [id, { ...row,
    pages: row.pages.map(page => ({ ...page, progress: 75 })) }])) });
  page.render(f.props());
  assert.equal(component(page.tree, f.workbench).props.draftStore, before);
  f.replaceRun({ ...f.run, rows: Object.fromEntries(Object.entries(f.run.rows).map(([id, row]) => [id, { ...row,
    configRevision: row.configRevision + 1, copyConfirmedRevision: undefined }])) });
  page.render(f.props());
  assert.notEqual(component(page.tree, f.workbench).props.draftStore, before);
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
});
