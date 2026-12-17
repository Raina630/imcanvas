import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import { build } from 'esbuild';
import { ensureDailyTask, confirmProductionTasks, productionScriptsForSchedule, markScriptRunning,
  applyScriptGeneration, applyScriptCheck, approveProductionScripts, collectApprovedScripts,
  normalizeProductionEdits, regenerateDailyTask, isScriptApproved } from './im-canvas-production-workflow.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';
import { createOralRun, reconcileOralRun, setHumanSelection, setOralPresenter, DIGITAL_HUMANS, updateOralAsset } from './im-canvas-production-assets.js';
import { collectGraphicTasks, regenerateDailyGraphicTask } from './im-canvas-graphic-task-source.js';
import { commitDailyScriptDraft, resetDailyDownstream } from './im-canvas-daily-reset.js';
import { mixcutConfig } from './im-canvas-mixcut-jobs.js';
import { commitGraphicDraft } from './im-canvas-graphic-edit-draft.js';
import { graphicSharedContent, commitGraphicSharedDraft, snapshotGraphicSharedContent } from './im-canvas-graphic-shared-content.js';
import { confirmGraphicCopy } from './im-canvas-graphic-workflow.js';
import { ORAL_DEMO_COPY } from './im-canvas-oral-demo-copy.js';
import { GRAPHIC_PALETTES, DEFAULT_GRAPHIC_PALETTE_IDS } from './im-canvas-graphic-palettes.js';

// Render the page boundary without a DOM so navigation and async lifecycle
// callbacks can be exercised while inspecting the real child component props.
const require = createRequire(import.meta.url);
const reactPath = require.resolve('react');
const directory = await mkdtemp(join(tmpdir(), 'daily-state-'));
const output = join(directory, 'ui.cjs');
const built = await build({ stdin: { contents: `export {DailyCreationPage, DailyCreationList} from './im-canvas-daily-creation.jsx';
  export {GraphicProductionWorkbench, GraphicTemplateField} from './im-canvas-production-graphic.jsx';
  export {OralProductionWorkbench} from './im-canvas-production-oral.jsx';
  export {setHarness} from 'react';`, resolveDir: fileURLToPath(new URL('.', import.meta.url)) },
  bundle: true, platform: 'node', format: 'cjs', write: false, outfile: output,
  plugins: [{ name: 'shallow-hooks', setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'shallow-hooks' }));
    builder.onLoad({ filter: /.*/, namespace: 'shallow-hooks' }, () => ({ loader: 'js', resolveDir: fileURLToPath(new URL('.', import.meta.url)), contents: `
      import React from ${JSON.stringify(reactPath)};
      export * from ${JSON.stringify(reactPath)};
      export default React;
      let harness;
      export const setHarness = value => { harness = value; };
      export const useState = value => harness.useState(value);
      export const useRef = value => harness.useRef(value);
      export const useEffect = (callback, deps) => harness.useEffect(callback, deps);
    ` }));
  } }] });
await writeFile(output, built.outputFiles[0].contents);
const { DailyCreationPage, DailyCreationList, GraphicProductionWorkbench, GraphicTemplateField, OralProductionWorkbench, setHarness } = require(output);
after(() => rm(directory, { recursive: true, force: true }));

function shallow(Component, initialProps) {
  const slots = []; let cursor, dirty, queued, tree, props = initialProps;
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => {
        const next = typeof value === 'function' ? value(slots[index]) : value;
        if (!Object.is(next, slots[index])) { slots[index] = next; dirty = true; }
      }];
    },
    useRef(initial) { const index = cursor++; return slots[index] ||= { current: initial }; },
    useEffect(callback, deps) {
      const index = cursor++, previous = slots[index];
      if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps?.[i]))) {
        slots[index] = { deps }; queued.push(() => { previous?.cleanup?.(); slots[index].cleanup = callback(); });
      }
    },
  };
  const render = (nextProps = props) => {
    props = nextProps;
    let count = 0;
    do {
      cursor = 0; dirty = false; queued = []; setHarness(hooks);
      tree = Component(props);
      for (const effect of queued) effect();
      assert.ok(++count < 10, 'page state should settle');
    } while (dirty);
    return tree;
  };
  render();
  return { render, get tree() { return tree; } };
}

function elements(tree, predicate) {
  const found = [];
  const visit = value => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object' || !value.props) return;
    if (predicate(value)) found.push(value);
    visit(value.props.children);
  };
  visit(tree); return found;
}
const component = (tree, name) => elements(tree, item => item.type?.name === name)[0];
const day = '2026-12-10';
async function fixture(contentType = '数字人口播', quantity = 1) {
  const row = { id: 'state-task', date: day, contentType, quantity, theme: '生成状态验证', sellingPoints: '空间体验' };
  const initial = ensureDailyTask({}, { row });
  let nodes = confirmProductionTasks(initial.state.nodes, initial.runId);
  const adapter = createProductionAdapters({ delayMs: 0 });
  for (const script of productionScriptsForSchedule(nodes, initial.runId)) {
    const generated = await adapter.skills.generate({ task: script.production.task });
    nodes = markScriptRunning(nodes, script.id, 'state-test');
    nodes = applyScriptGeneration(nodes, script.id, { ...generated, attemptId: 'state-test', inputRevision: 1 });
    nodes = applyScriptCheck(nodes, script.id, { attemptId: 'state-test', inputRevision: 2, result: { passed: true, issues: [] } });
    nodes = approveProductionScripts(nodes, initial.runId, [script.id]);
  }
  const approved = collectApprovedScripts(nodes);
  let run = setHumanSelection(reconcileOralRun(createOralRun(), approved), Array(quantity).fill(DIGITAL_HUMANS[0].id), approved, quantity);
  run = { ...run, humansConfirmedAt: '2026-12-10T12:00:00Z' };
  return { row, nodes, scheduleId: initial.runId, run,
    props: { project: { id: 'state-project' }, rows: [row], nodes, date: day, entry: { date: day, rowId: row.id }, oral: { [initial.runId]: run } } };
}
function jobFor(f, statuses) {
  return { id: 'state-job', strategy: 'separate', rows: Object.values(f.run.rows).slice(0, statuses.length).map((row, index) => ({
    id: 'state-output-' + index, scriptId: row.scriptId, status: statuses[index],
    snapshot: { scriptRevision: row.scriptRevision, configRevision: row.configRevision, task: { sequence: index + 1 } },
    ...(['completed', 'rejected'].includes(statuses[index]) && { result: { src: '/state.mp4' }, review: { decision: 'returned' } }),
  })) };
}
function navigate(page, step) { component(page.tree, 'StepNavigation').props.onChange(step); page.render(); }

async function legacyMixcutFixture(quantity = 3) {
  const f = await fixture('产品混剪');
  const original = productionScriptsForSchedule(f.nodes, f.scheduleId)[0];
  const nodes = f.nodes.map(node => node.id !== f.scheduleId ? node : { ...node,
    production: { ...node.production, rows: node.production.rows.map(row => ({ ...row, quantity })) } });
  for (let sequence = 2; sequence <= quantity; sequence++) {
    const id = original.id + '-legacy-' + sequence;
    nodes.push({ ...original, id, production: { ...original.production, scriptId: id,
      task: { ...original.production.task, id: original.production.task.id + '-legacy-' + sequence, sequence } } });
  }
  return { ...f, nodes, props: { ...f.props, nodes } };
}

function directGraphicFixture(quantity = 1, graphicPaletteIds) {
  const row = { id: 'direct-graphic-task', date: day, contentType: '图文讲解', quantity,
    theme: '竞品对比（车型 A、车型 B、车型 C）', sellingPoints: '空间体验' };
  const initial = ensureDailyTask({}, { row });
  const nodes = regenerateDailyGraphicTask(initial.state.nodes, initial.runId, { quantity, sellingPoints: row.sellingPoints, ...(graphicPaletteIds && { graphicPaletteIds }) });
  const source = collectGraphicTasks(nodes)[0];
  return { row, nodes, source, scheduleId: initial.runId,
    props: { project: { id: 'direct-graphic-project' }, rows: [row], nodes, date: day,
      entry: { date: day, rowId: row.id } } };
}

function navigationItems(page) {
  const navigation = component(page.tree, 'StepNavigation');
  return elements(navigation.type(navigation.props), item => item.type === 'li');
}

function completedGraphicRun(f, statuses = ['ready']) {
  return { rows: { [f.source.script.id]: {
    scriptId: f.source.script.id, scriptRevision: f.source.script.revision, taskId: f.source.task.id,
    sequence: 1, theme: f.row.theme, approvalActive: true, configRevision: 2,
    templateId: 'comparison', template: { id: 'comparison' }, status: 'assets', copyConfirmedRevision: 2,
    pages: statuses.map((status, index) => ({ id: 'page-' + index, order: index + 1, status,
      copy: { title: '空间体验', body: '空间体验文案' }, matchedAt: 'matched',
      assets: [{ slotId: 'product', status: 'matched', ref: { id: 'asset-' + index } }],
      currentVersionId: 'version-' + index,
      versions: [{ id: 'version-' + index, ref: { id: 'output-' + index } }],
    })),
  } } };
}

test('all three completed generation steps keep the shared check icon when viewing earlier steps', async () => {
  const oral = await fixture('数字人口播', 2), graphic = directGraphicFixture(), mixcut = await fixture('产品混剪');
  const examples = [
    { props: { ...oral.props, oral: { [oral.scheduleId]: { ...oral.run, jobs: [jobFor(oral, ['completed', 'rejected'])] } } }, last: 2 },
    { props: { ...graphic.props, graphic: { [graphic.scheduleId]: completedGraphicRun(graphic) } }, last: 2 },
    { props: { ...mixcut.props, mixcut: { [mixcut.scheduleId]: { jobs: [{ id: 'finished', rows: [
      { id: 'video', status: 'completed', result: { src: '/final.mp4' } },
    ] }] } } }, last: 3 },
  ];
  for (const example of examples) {
    const page = shallow(DailyCreationPage, example.props);
    assert.equal(navigationItems(page)[example.last].props['data-complete'], false, 'the selected final step retains its current-step number');
    for (let step = 0; step < example.last; step++) {
      navigate(page, step);
      const items = navigationItems(page), final = items[example.last];
      assert.equal(final.props['data-complete'], true, 'completed output remains marked when another step is selected');
      assert.equal(final.props.children.props.children[0].props.children.props['aria-hidden'], 'true');
      if (step > 0) assert.equal(final.props.children.props.children[0].props.children.type,
        items[0].props.children.props.children[0].props.children.type, 'the final step reuses the existing completion icon');
    }
    navigate(page, example.last);
    const last = navigationItems(page)[example.last];
    assert.equal(last.props['data-complete'], false);
    assert.equal(last.props.children.props['aria-current'], 'step');
    assert.equal(last.props.children.props.children[0].props.children, example.last + 1);
  }
});

test('partial, active, failed and outdated outputs do not mark generation complete', async () => {
  const oral = await fixture('数字人口播', 2), graphic = directGraphicFixture(), mixcut = await fixture('产品混剪');
  const oralCases = [['completed'], ['completed', 'queued'], ['completed', 'failed'], ['completed', 'waiting_keyframes']];
  const oralProps = oralCases.map(statuses => ({ ...oral.props, oral: { [oral.scheduleId]: { ...oral.run, jobs: [jobFor(oral, statuses)] } } }));
  const stale = jobFor(oral, ['completed', 'completed']);
  stale.rows[1].snapshot.scriptRevision++;
  oralProps.push({ ...oral.props, oral: { [oral.scheduleId]: { ...oral.run, jobs: [stale] } } });
  const graphicProps = [['ready', 'generating'], ['ready', 'failed']].map(statuses => ({ ...graphic.props,
    graphic: { [graphic.scheduleId]: completedGraphicRun(graphic, statuses) } }));
  const incompleteGraphics = completedGraphicRun(graphic);
  incompleteGraphics.rows[graphic.source.script.id].scriptRevision++;
  graphicProps.push({ ...graphic.props, graphic: { [graphic.scheduleId]: incompleteGraphics } });
  const oldCompleted = { id: 'old', rows: [{ id: 'old-video', status: 'completed', result: { src: '/old.mp4' } }] };
  const mixcutProps = ['queued', 'failed', 'cancelled', 'completed'].map(status => ({ ...mixcut.props,
    mixcut: { [mixcut.scheduleId]: { jobs: [{ id: 'new', rows: [{ id: 'new-video', status }] }, oldCompleted] } } }));
  for (const props of [...oralProps, ...graphicProps, ...mixcutProps]) {
    const page = shallow(DailyCreationPage, props);
    navigate(page, 0);
    assert.equal(navigationItems(page).at(-1).props['data-complete'], false);
  }
});

test('mixcut output titles reflect the current generation state', async () => {
  const f = await fixture('产品混剪');
  for (const [status, expected] of [['queued', '批量生成中...'], ['rendering', '批量生成中...'], ['completed', '已完成'], ['failed', '混剪出片']]) {
    const row = { id: 'video', status, ...(status === 'completed' && { result: { src: '/final.mp4' } }) };
    const page = shallow(DailyCreationPage, { ...f.props, mixcut: { [f.scheduleId]: { jobs: [{ id: 'batch', rows: [row] }] } } });
    assert.equal(component(page.tree, 'TaskSummary').props.title, expected);
  }
});

test('mixcut completion replaces the local generating title after starting from the material step', async () => {
  const f = await fixture('产品混剪');
  let saved = { stage: 2, plan: { ready: true } };
  const props = { ...f.props, onMixcutChange: (_id, update) => { saved = update(saved); } };
  const page = shallow(DailyCreationPage, { ...props, mixcut: { [f.scheduleId]: saved } });
  component(page.tree, 'MixcutProductionWorkbench').props.onStageChange(3);
  page.render({ ...props, mixcut: { [f.scheduleId]: saved } });
  assert.equal(component(page.tree, 'TaskSummary').props.title, '批量生成中...');
  saved = { ...saved, jobs: [{ id: 'new-batch', rows: [{ id: 'video', status: 'rendering', progress: 50 }] }] };
  page.render({ ...props, mixcut: { [f.scheduleId]: saved } });
  assert.equal(component(page.tree, 'TaskSummary').props.title, '批量生成中...');
  saved = { ...saved, jobs: [{ ...saved.jobs[0], rows: [{ id: 'video', status: 'completed', progress: 100, result: { src: '/final.mp4' } }] }] };
  page.render({ ...props, mixcut: { [f.scheduleId]: saved } });
  assert.equal(component(page.tree, 'TaskSummary').props.title, '已完成');
  assert.equal(component(page.tree, 'StepNavigation').props.outputComplete, true);
});

test('mixcut uses four steps and a single merged script workbench', async () => {
  const f = await fixture('产品混剪', 3);
  const page = shallow(DailyCreationPage, f.props);
  const navigation = component(page.tree, 'StepNavigation');
  assert.equal(navigation.props.mixcut, true);
  assert.equal(navigation.props.current, 1);
  assert.equal(navigation.props.available, 1, 'script approvals alone do not skip material matching');
  const buttons = elements(navigation.type(navigation.props), item => item.type === 'button');
  assert.deepEqual(buttons.map(button => button.props.children[1]), ['编辑任务', '生成脚本', '匹配素材', '混剪出片']);
  assert.deepEqual(buttons.map(button => button.props.disabled), [false, false, true, true]);
  const workbench = component(page.tree, 'MixcutProductionWorkbench');
  assert.equal(workbench.props.stage, 1);
  assert.equal(workbench.props.task, f.nodes.find(node => node.id === f.scheduleId).production.rows[0]);
  assert.deepEqual(workbench.props.scripts.map(script => script.id), productionScriptsForSchedule(f.nodes, f.scheduleId).map(script => script.id));
  assert.equal(typeof workbench.props.onConfirmScript, 'function');
  assert.equal(component(page.tree, 'TaskSummary').props.title, '生成脚本');
  assert.equal(component(page.tree, 'ScriptCard'), undefined);
  assert.equal(component(page.tree, 'DailyProgressBar'), undefined);
  assert.equal(elements(page.tree, item => item.props['aria-label'] === '脚本确认').length, 0);
  assert.equal(elements(page.tree, item => item.props.className === 'dc-auto-save').length, 0);
  navigate(page, 3);
  assert.equal(component(page.tree, 'MixcutProductionWorkbench').props.stage, 1, 'unavailable steps remain gated');
});

test('mixcut brief submits the output count as its script group count', async () => {
  const f = await fixture('产品混剪', 3);
  let savedRun = {};
  const page = shallow(DailyCreationPage, { ...f.props, mixcut: { [f.scheduleId]: savedRun },
    onMixcutChange: (scheduleId, update) => { assert.equal(scheduleId, f.scheduleId); savedRun = update(savedRun); } });
  navigate(page, 0);
  const brief = component(page.tree, 'TaskBriefForm');
  assert.equal(brief.props.mixcut, true);
  assert.equal(brief.props.outputQuantity, 5);
  const quantityChanges = [], briefChanges = [];
  let submitted;
  const form = shallow(brief.type, { ...brief.props, confirmed: false, onNext: undefined,
    onChange: value => briefChanges.push(value),
    onOutputQuantityChange: count => { quantityChanges.push(count); brief.props.onOutputQuantityChange(count); },
    onSubmit: value => { submitted = value; } });
  const quantityInput = () => elements(form.tree, item => item.type === 'input' && item.props.id === 'dc-script-quantity')[0];
  assert.equal(quantityInput().props['aria-label'], '不同视频数量');
  assert.equal(quantityInput().props.value, '5');
  quantityInput().props.onChange({ target: { value: '3' } }); form.render();
  assert.equal(quantityInput().props.value, '3');
  assert.equal(savedRun.count, 3, 'output quantity is saved to the independent mixcut group count');
  assert.deepEqual(quantityChanges, [3]);
  elements(form.tree, item => item.type === 'textarea')[0].props.onChange({ target: { value: '补充卖点' } });
  form.render();
  assert.deepEqual(briefChanges.at(-1), { quantity: 3, drawCount:1, sellingPoints: '补充卖点' });
  const generate = elements(form.tree, item => item.type === 'button' && item.props.type === 'submit')[0];
  assert.equal(generate.props.children[0], '生成脚本');
  let prevented = false;
  generate.props.onClick({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true, 'the click submits directly and cancels a duplicate native submission');
  assert.deepEqual(submitted, { quantity: 3, drawCount:1, sellingPoints: '补充卖点' });
});

test('focus refresh does not swallow the first generate click on an initialized task', async () => {
  const f = await fixture('产品混剪');
  const nodes = ensureDailyTask({}, { row: f.row }).state.nodes;
  const submissions = [];
  const page = shallow(DailyCreationPage, { ...f.props, nodes, loading: true,
    onConfirm: (...args) => submissions.push(args) });
  const brief = component(page.tree, 'TaskBriefForm');
  assert.equal(Boolean(brief.props.disabled), false, 'background schedule refresh must not disable an existing task snapshot');
  const form = shallow(brief.type, brief.props);
  const generate = elements(form.tree, item => item.type === 'button' && item.props.type === 'submit')[0];
  assert.equal(Boolean(generate.props.disabled), false);
  generate.props.onClick({ preventDefault() {} });
  assert.equal(submissions.length, 1);
  assert.equal(submissions[0][0], f.scheduleId);
  page.render({ ...f.props, nodes, loading: false });
  assert.equal(submissions.length, 1, 'the refresh completing does not repeat the submission');
});

test('initial task loading without a control still blocks script submission', async () => {
  const f = await fixture('产品混剪');
  const submissions = [];
  const page = shallow(DailyCreationPage, { ...f.props, nodes: [], loading: true,
    onConfirm: (...args) => submissions.push(args) });
  const brief = component(page.tree, 'TaskBriefForm');
  assert.equal(brief.props.disabled, true);
  const form = shallow(brief.type, brief.props);
  const generate = elements(form.tree, item => item.type === 'button' && item.props.type === 'submit')[0];
  assert.equal(generate.props.disabled, true);
  generate.props.onClick({ preventDefault() {} });
  assert.equal(submissions.length, 0);
});

test('mixcut script generation stays on the brief button until every group settles', async () => {
  const f = await fixture('产品混剪', 2);
  let nodes = ensureDailyTask({}, { row: f.row }).state.nodes;
  let submissions = 0;
  const props = { ...f.props, nodes, onConfirm(id, brief) {
    submissions++;
    nodes = regenerateDailyTask(nodes, id, brief);
  } };
  const page = shallow(DailyCreationPage, props);
  const initialBrief = component(page.tree, 'TaskBriefForm');
  const initialForm = shallow(initialBrief.type, initialBrief.props);
  elements(initialForm.tree, item => item.type === 'input' && item.props.id === 'dc-script-quantity')[0].props.onChange({ target: { value: '2' } });
  initialForm.render();
  const generate = elements(initialForm.tree, item => item.type === 'button' && item.props.type === 'submit')[0];
  generate.props.onClick({ preventDefault() {} });
  page.render({ ...props, nodes });
  const brief = component(page.tree, 'TaskBriefForm');
  assert.equal(component(page.tree, 'StepNavigation').props.current, 0);
  assert.equal(component(page.tree, 'StepNavigation').props.available, 0);
  assert.equal(component(page.tree, 'MixcutProductionWorkbench'), undefined);
  assert.equal(brief.props.generatingScripts, true);
  const form = shallow(brief.type, brief.props);
  const button = elements(form.tree, item => item.type === 'button')[0];
  assert.equal(button.props['aria-busy'], 'true');
  assert.equal(button.props.disabled, true);
  assert.equal(button.props.children[1], '脚本生成中…');
  form.tree.props.onSubmit({ preventDefault() {} });
  brief.props.onSubmit({ quantity: 2, sellingPoints: f.row.sellingPoints });
  assert.equal(submissions, 1);
  let scripts = productionScriptsForSchedule(nodes, f.scheduleId);
  nodes = nodes.map(node => node.id === scripts[0].id ? { ...node, content: '脚本一', production: { ...node.production, status: 'ready' } } : node);
  page.render({ ...props, nodes });
  assert.equal(component(page.tree, 'TaskBriefForm').props.generatingScripts, true);
  nodes = nodes.map(node => node.id === scripts[1].id ? { ...node, content: '脚本二', production: { ...node.production, status: 'ready' } } : node);
  page.render({ ...props, nodes });
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
  assert.equal(component(page.tree, 'TaskBriefForm'), undefined);
  assert.ok(component(page.tree, 'MixcutProductionWorkbench'));
});

test('mixcut reuses the graphic template card and saves the selected template with its output count', async () => {
  const f = await fixture('产品混剪');
  const page = shallow(DailyCreationPage, f.props); navigate(page, 0);
  const brief = component(page.tree, 'TaskBriefForm');
  let selected = 'style-1', submitted;
  const props = { ...brief.props, confirmed: false, mixcutTemplateId: selected,
    onMixcutTemplateChange: id => { selected = id; }, onSubmit: (...args) => { submitted = args; } };
  const form = shallow(brief.type, props);
  const field = () => component(form.tree, 'GraphicTemplateField');
  assert.equal(field().props.label, '混剪模板');
  assert.equal(field().props.templates.length, 9);
  assert.ok(elements(form.tree, item => item.props.className?.includes('dc-brief-copy--oral')).length);
  field().props.onChange(''); form.render({ ...props, mixcutTemplateId: selected });
  form.tree.props.onSubmit({ preventDefault() {} });
  assert.equal(submitted, undefined);
  field().props.onChange('style-9'); form.render({ ...props, mixcutTemplateId: selected });
  form.tree.props.onSubmit({ preventDefault() {} });
  assert.equal(submitted[0].quantity, 5);
  assert.deepEqual(submitted[1], { outputQuantity: 5, templateId: 'style-9' });
});

test('mixcut exposes all script groups and requires every group approval', async () => {
  const f = await legacyMixcutFixture(), all = productionScriptsForSchedule(f.nodes, f.scheduleId);
  const selected = all[1];
  const nodes = f.nodes.map(node => node.id !== all[0].id ? node : { ...node, production: {
    ...node.production, status: 'failed', approvedRevision: undefined, approvedAt: undefined, error: '旧候选失败',
  } });
  const before = JSON.stringify(nodes);
  const mixcut = { [f.scheduleId]: { scriptId: selected.id, count: 3, stage: 1 } };
  const page = shallow(DailyCreationPage, { ...f.props, nodes, mixcut });
  const workbench = component(page.tree, 'MixcutProductionWorkbench');
  assert.deepEqual(workbench.props.scripts.map(script => script.id), all.map(script => script.id));
  assert.equal(component(page.tree, 'StepNavigation').props.scriptComplete, false);
  await assert.rejects(workbench.props.onConfirmScript('removed-script'), /当前脚本已变化/u);
  const list = shallow(DailyCreationList, { rows: [f.row], nodes, date: day, mixcutBySchedule: mixcut });
  assert.equal(component(list.tree, 'StatusBadge').props.status.label, '编辑中');
  assert.equal(JSON.stringify(nodes), before, 'opening the old task preserves all snapshots');
});

test('an unsaved legacy script choice stays pinned while its draft loses approval and is confirmed again', async () => {
  const f = await legacyMixcutFixture(), all = productionScriptsForSchedule(f.nodes, f.scheduleId);
  const selected = all[1];
  const nodes = normalizeProductionEdits(f.nodes, f.nodes.map(node => node.id !== all[0].id ? node : { ...node, content: '' }));
  const page = shallow(DailyCreationPage, { ...f.props, nodes, mixcut: {} });
  let workbench = component(page.tree, 'MixcutProductionWorkbench');
  assert.equal(workbench.props.scripts.find(script => script.id === selected.id).id, selected.id);
  workbench.props.onEditScript(selected.id, selected.content + '\n补充空间细节。');
  page.render();
  workbench = component(page.tree, 'MixcutProductionWorkbench');
  assert.equal(workbench.props.scripts.find(script => script.id === selected.id).id, selected.id);
  assert.equal(isScriptApproved(workbench.props.scripts.find(script => script.id === selected.id)), false);
  const prepared = await workbench.props.onConfirmScript(selected.id);
  assert.equal(prepared.scriptId, selected.id);
  assert.ok(prepared.nodes.find(node => node.id === selected.id).content.includes('补充空间细节。'));
});

test('mixcut confirmation checks and commits only the chosen script while preserving older batches', async () => {
  const f = await legacyMixcutFixture();
  const scripts = productionScriptsForSchedule(f.nodes, f.scheduleId);
  const selected = scripts[0];
  const nodes = normalizeProductionEdits(f.nodes, f.nodes.map(node => scripts.slice(1).some(script => script.id === node.id)
    ? { ...node, content: node.content + '\n尚未确认的候选脚本。' } : node));
  assert.equal(collectApprovedScripts(nodes).filter(entry => entry.scheduleId === f.scheduleId).length, 1);
  const oldJob = { id: 'older-mixcut-batch', rows: [{ id: 'older-video', status: 'completed', result: { src: '/older.mp4' } }] };
  let savedRun = { stage: 1, count: 7, configRevision: 4, jobs: [oldJob] };
  const commits = [];
  const page = shallow(DailyCreationPage, { ...f.props, nodes, mixcut: { [f.scheduleId]: savedRun },
    onCommitScripts: (...args) => commits.push(args),
    onMixcutChange: (scheduleId, update) => { assert.equal(scheduleId, f.scheduleId); savedRun = update(savedRun); },
  });
  const prepared = await component(page.tree, 'MixcutProductionWorkbench').props.onConfirmScript(selected.id);
  assert.equal(prepared.scriptId, selected.id);
  assert.equal(prepared.scriptRevision, selected.production.revision);
  assert.deepEqual(collectApprovedScripts(prepared.nodes).map(entry => entry.script.id), [selected.id]);
  assert.equal(commits.length, 1);
  assert.equal(commits[0][0], f.scheduleId);
  assert.deepEqual(commits[0][2], [selected.id]);
  assert.equal(commits[0][3], false, 'confirming a new input does not discard historical batches');
  assert.equal(savedRun.count, 7, 'variant quantity remains independent of candidate script count');
  assert.equal(savedRun.jobs[0], oldJob);
  assert.equal(savedRun.scriptId, selected.id);
});

test('mixcut planning and persisted script confirmation use the same approval snapshot', async () => {
  const f = await legacyMixcutFixture();
  const candidates = productionScriptsForSchedule(f.nodes, f.scheduleId);
  const selectedId = candidates[0].id;
  const nodes = normalizeProductionEdits(f.nodes, f.nodes.map(node => candidates.some(script => script.id === node.id)
    ? { ...node, content: node.content + '\n补充产品细节。' } : node));
  assert.equal(collectApprovedScripts(nodes).length, 0, 'editing revokes every earlier candidate approval');
  let savedDaily = { nodes, mixcut: { [f.scheduleId]: { count: 5, configRevision: 3 } } };
  let committed = false;
  const page = shallow(DailyCreationPage, { ...f.props, nodes, mixcut: savedDaily.mixcut,
    onCommitScripts: (scheduleId, draftNodes, scriptIds, resetDownstream) => {
      // Commit under a later clock to expose separate approvals even when both
      // calls would otherwise happen within the same millisecond.
      const originalNow = Date.now;
      const commitTime = originalNow() + 60000;
      Date.now = () => commitTime;
      try { savedDaily = commitDailyScriptDraft(savedDaily, scheduleId, draftNodes, scriptIds, resetDownstream); }
      finally { Date.now = originalNow; }
      committed = true;
    },
    onMixcutChange: (scheduleId, update) => {
      savedDaily = { ...savedDaily, mixcut: { ...savedDaily.mixcut, [scheduleId]: update(savedDaily.mixcut[scheduleId]) } };
    },
  });
  const prepared = await component(page.tree, 'MixcutProductionWorkbench').props.onConfirmScript(selectedId);
  assert.equal(committed, true);
  const preparedScript = prepared.nodes.find(node => node.id === selectedId);
  const persistedScript = savedDaily.nodes.find(node => node.id === selectedId);
  assert.ok(preparedScript.production.approvedAt);
  assert.deepEqual(persistedScript.production, preparedScript.production, 'the stored approval, including approvedAt, equals the input signed for planning');
  assert.deepEqual(collectApprovedScripts(savedDaily.nodes).map(entry => entry.script.id), [selectedId]);
  assert.deepEqual(mixcutConfig(f.props.project.id, f.scheduleId, prepared.nodes, prepared.run),
    mixcutConfig(f.props.project.id, f.scheduleId, savedDaily.nodes, savedDaily.mixcut[f.scheduleId]),
    'the prepared and persisted payloads have an identical plan signature');
});

test('mixcut restores saved script, material and output stages without an approval gate on completed videos', async () => {
  const f = await fixture('产品混剪');
  const plan = { ready: true, planToken: 'frozen-plan', variants: [{ variantId: 'version-1', materials: [] }] };
  const completed = { id: 'completed-batch', rows: [{ id: 'version-1', status: 'completed', result: { src: '/final.mp4' } }] };
  const queued = { id: 'queued-batch', rows: [{ id: 'version-1', status: 'queued', progress: 0 }] };
  const cases = [
    { run: { plan }, current: 2, available: 2 },
    { run: { stage: 1, plan }, current: 1, available: 1 },
    { run: { jobs: [completed] }, current: 3, available: 3 },
    { run: { jobs: [queued] }, current: 3, available: 3 },
    { run: { stage: 2, plan, jobs: [completed] }, current: 2, available: 3 },
    { run: { stage: 3 }, current: 1, available: 1 },
  ];
  for (const example of cases) {
    let saved = example.run;
    const page = shallow(DailyCreationPage, { ...f.props, mixcut: { [f.scheduleId]: saved },
      onMixcutChange: (scheduleId, update) => { assert.equal(scheduleId, f.scheduleId); saved = update(saved); },
    });
    const navigation = component(page.tree, 'StepNavigation');
    assert.equal(navigation.props.current, example.current);
    assert.equal(navigation.props.available, example.available);
    const workbench = component(page.tree, 'MixcutProductionWorkbench');
    assert.equal(workbench.props.stage, example.current);
    assert.equal(workbench.props.mixcut, example.run);
    assert.equal(component(page.tree, 'DailyProgressBar'), undefined);
    workbench.props.onStageChange(1);
    page.render();
    assert.equal(saved.stage, 1, 'step changes are persisted for refresh recovery');
    assert.equal(saved.jobs, example.run.jobs);
    assert.equal(saved.plan, example.run.plan);
  }
});

test('completed task briefs continue without regeneration and regenerate only after confirmation', async () => {
  const f = await fixture();
  for (const readOnly of [false, true]) {
    const calls = [];
    const page = shallow(DailyCreationPage, { ...f.props, readOnly, onConfirm: (...args) => calls.push(args) });
    navigate(page, 0);
    const brief = component(page.tree, 'TaskBriefForm');
    const form = shallow(brief.type, brief.props);
    const buttons = elements(form.tree, item => item.type === 'button');
    assert.deepEqual(buttons.map(button => button.props.children[0]), ['重新生成资产', '下一步']);
    const [regenerate, next] = buttons;
    assert.equal(regenerate.props.type, 'submit');
    assert.equal(regenerate.props.disabled, readOnly);
    assert.equal(next.props.type, 'button');
    assert.equal(next.props.disabled, false, 'read-only tasks can still view the next step');
    next.props.onClick(); page.render();
    assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
    assert.equal(component(page.tree, 'DailyResetDialog'), undefined);
    assert.deepEqual(calls, [], 'continuing preserves the existing scripts and downstream work');
    navigate(page, 0);
    component(page.tree, 'TaskBriefForm').props.onSubmit({ quantity: 1, sellingPoints: '新卖点' }); page.render();
    assert.deepEqual(calls, [], 'regeneration waits for the existing reset confirmation');
    component(page.tree, 'DailyResetDialog').props.onCancel(); page.render();
    assert.equal(component(page.tree, 'StepNavigation').props.current, 0);
    assert.deepEqual(calls, []);
    if (!readOnly) {
      component(page.tree, 'TaskBriefForm').props.onSubmit({ quantity: 1, sellingPoints: '新卖点' }); page.render();
      component(page.tree, 'DailyResetDialog').props.onConfirm(); page.render();
      assert.deepEqual(calls, [[f.scheduleId, { quantity: 1, sellingPoints: '新卖点' }]]);
      assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
    }
  }
});

test('confirmed graphics enter template selection without creating or rendering script records', () => {
  const f = directGraphicFixture();
  assert.equal(productionScriptsForSchedule(f.nodes, f.scheduleId).length, 0);
  assert.equal(f.source.sourceType, 'task-brief');
  const page = shallow(DailyCreationPage, f.props);
  const navigation = component(page.tree, 'StepNavigation');
  assert.equal(navigation.props.graphic, true);
  assert.equal(navigation.props.current, 1);
  assert.equal(navigation.props.available, 1);
  const workbench = component(page.tree, 'GraphicProductionWorkbench');
  assert.equal(workbench.props.stage, 1);
  assert.equal(workbench.props.requiredCount, 1);
  assert.equal(workbench.props.scheduleId, f.scheduleId);
  assert.equal(component(page.tree, 'TaskSummary').props.title, '请确认图文内容');
  assert.equal(component(page.tree, 'ScriptCard'), undefined);
  assert.equal(component(page.tree, 'DailyProgressBar'), undefined, 'the script approval footer is absent');
  assert.equal(elements(page.tree, item => item.props['aria-label'] === '脚本确认').length, 0);
  const renderedNavigation = navigation.type(navigation.props);
  const buttons = elements(renderedNavigation, item => item.type === 'button');
  assert.deepEqual(buttons.map(button => button.props.children[1]), ['编辑任务', '内容确认', '生成图文']);
  assert.deepEqual(buttons.map(button => button.props.disabled), [false, false, true]);
  navigate(page, 4);
  assert.equal(component(page.tree, 'GraphicProductionWorkbench').props.stage, 1, 'unavailable stages stay gated');
});

test('graphic brief continues to saved templates and submits only after its inputs change', async () => {
  const f = directGraphicFixture(1, [DEFAULT_GRAPHIC_PALETTE_IDS[0]]);
  const page = shallow(DailyCreationPage, { ...f.props, graphicActions: { templates: [{ id: 'template' }], generateSharedContent: async () => {} } });
  navigate(page, 0);
  const brief = component(page.tree, 'TaskBriefForm');
  assert.equal(brief.props.graphic, true);
  const form = shallow(brief.type, brief.props);
  const actions = elements(form.tree, item => item.type === 'button');
  const next = actions.find(action => action.props.className === 'dc-primary');
  assert.equal(next.props.type, 'button');
  assert.equal(next.props.children[0], '下一步');
  next.props.onClick(); page.render();
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
  assert.equal(component(page.tree, 'DailyResetDialog'), undefined);
  const actionLabels = actions.map(action => [].concat(action.props.children).filter(child => typeof child === 'string').join(''));
  assert.equal(actionLabels.some(label => /生成脚本/u.test(label)), false);
  assert.equal(elements(form.tree, item => item.type === 'input' && item.props.inputMode === 'numeric' && !item.props.disabled).length, 1);
  await setImmediate(); page.render(); navigate(page, 0);
  form.render(component(page.tree, 'TaskBriefForm').props);
  elements(form.tree, item => item.type === 'textarea')[0].props.onChange({ target: { value: '修改后的卖点' } }); form.render();
  const submit = elements(form.tree, item => item.type === 'button' && item.props.className === 'dc-primary')[0];
  assert.equal(submit.props.type, 'submit');
  assert.equal(submit.props.children[0], '批量生成内容');
});

test('graphic palette cards update a disabled output quantity field with five defaults', () => {
  const f = directGraphicFixture(), changes = [], submitted = [];
  const page = shallow(DailyCreationPage, f.props); navigate(page, 0);
  const brief = component(page.tree, 'TaskBriefForm');
  const form = shallow(brief.type, { ...brief.props, confirmed: false, disabled: false, graphicTemplateId: 'template',
    onChange: value => changes.push(value), onSubmit: value => submitted.push(value) });
  let field = component(form.tree, 'GraphicPaletteField');
  assert.deepEqual(field.props.paletteIds, DEFAULT_GRAPHIC_PALETTE_IDS);
  const quantity = () => elements(form.tree, item => item.type === 'input' && item.props['aria-label'] === '不同图片数量')[0];
  assert.equal(quantity().props.value, 5);
  assert.equal(quantity().props.disabled, true);
  assert.equal(quantity().props.readOnly, true);
  assert.equal(quantity().props.onChange, undefined);
  assert.ok(quantity().props.className.includes('dc-brief-static'));
  const view = shallow(field.type, field.props);
  let cards = elements(view.tree, item => item.props.role === 'checkbox');
  assert.equal(cards.length, 8);
  assert.equal(cards.filter(card => card.props['aria-checked']).length, 5);
  assert.ok(cards.every(card => card.type === 'button' && card.props.type === 'button'));
  assert.equal(elements(view.tree, item => ['select', 'details'].includes(item.type)).length, 0);
  cards[0].props.onClick(); form.render();
  field = component(form.tree, 'GraphicPaletteField');
  assert.deepEqual(field.props.paletteIds, DEFAULT_GRAPHIC_PALETTE_IDS.slice(1));
  assert.equal(quantity().props.value, 4);
  assert.deepEqual(changes.at(-1), { quantity: 4, drawCount:4, sellingPoints: f.row.sellingPoints,
    graphicPaletteIds: DEFAULT_GRAPHIC_PALETTE_IDS.slice(1) });
  view.render(field.props); cards = elements(view.tree, item => item.props.role === 'checkbox');
  cards[5].props.onClick(); form.render();
  form.tree.props.onSubmit({ preventDefault() {} });
  assert.deepEqual(submitted, [{ quantity: 5, drawCount:4, sellingPoints: f.row.sellingPoints,
    graphicPaletteIds: [...DEFAULT_GRAPHIC_PALETTE_IDS.slice(1), GRAPHIC_PALETTES[5].id] }]);
});

test('empty graphic palette drafts disable generation and never submit an invalid quantity', () => {
  const f = directGraphicFixture(), submitted = [], changes = [];
  const page = shallow(DailyCreationPage, f.props); navigate(page, 0);
  const brief = component(page.tree, 'TaskBriefForm');
  const form = shallow(brief.type, { ...brief.props, confirmed: false, disabled: false, graphicTemplateId: 'template',
    onChange: value => changes.push(value), onSubmit: value => submitted.push(value) });
  component(form.tree, 'GraphicPaletteField').props.onChange([]); form.render();
  assert.deepEqual(component(form.tree, 'GraphicPaletteField').props.paletteIds, []);
  const submit = elements(form.tree, item => item.type === 'button' && item.props.className === 'dc-primary')[0];
  assert.equal(submit.props.disabled, true);
  form.tree.props.onSubmit({ preventDefault() {} });
  assert.deepEqual(submitted, []);
  assert.deepEqual(changes, [], 'empty selection stays local instead of replacing a valid persisted brief');
});

test('persisted palettes restore and a same-count palette change regenerates confirmed graphics', () => {
  const saved = [GRAPHIC_PALETTES[0].id, GRAPHIC_PALETTES[2].id];
  const changed = [GRAPHIC_PALETTES[1].id, GRAPHIC_PALETTES[3].id];
  const f = directGraphicFixture(2, saved), submitted = [], continued = [];
  const page = shallow(DailyCreationPage, f.props); navigate(page, 0);
  const brief = component(page.tree, 'TaskBriefForm');
  const form = shallow(brief.type, { ...brief.props, disabled: false, graphicTemplateId: 'template',
    onSubmit: value => submitted.push(value), onNext: () => continued.push(true) });
  assert.deepEqual(component(form.tree, 'GraphicPaletteField').props.paletteIds, saved);
  assert.equal(elements(form.tree, item => item.type === 'button' && item.props.className === 'dc-primary')[0].props.type, 'button');
  component(form.tree, 'GraphicPaletteField').props.onChange(changed); form.render();
  assert.equal(elements(form.tree, item => item.type === 'button' && item.props.className === 'dc-primary')[0].props.type, 'submit');
  form.tree.props.onSubmit({ preventDefault() {} });
  assert.deepEqual(submitted, [{ quantity: 2, drawCount:1, sellingPoints: f.row.sellingPoints, graphicPaletteIds: changed }]);
  assert.deepEqual(continued, []);
  const reopened = shallow(brief.type, { ...brief.props, row: { ...brief.props.row, graphicPaletteIds: changed },
    disabled: false, graphicTemplateId: 'template' });
  assert.deepEqual(component(reopened.tree, 'GraphicPaletteField').props.paletteIds, changed);
});

test('changing legacy graphic palette defaults preserves output until reset confirmation', () => {
  const f = directGraphicFixture(3), run = completedGraphicRun(f), submitted = [];
  const before = structuredClone(run);
  const page = shallow(DailyCreationPage, { ...f.props, graphic: { [f.scheduleId]: run },
    onConfirm: (...args) => submitted.push(args), graphicActions: { templates: [{ id: 'template' }], generateSharedContent: async () => {} } });
  navigate(page, 0);
  const brief = component(page.tree, 'TaskBriefForm'), form = shallow(brief.type, brief.props);
  assert.deepEqual(component(form.tree, 'GraphicPaletteField').props.paletteIds, DEFAULT_GRAPHIC_PALETTE_IDS);
  assert.equal(elements(form.tree, item => item.type === 'button' && item.props.className === 'dc-primary')[0].props.type, 'submit');
  assert.deepEqual(run, before);
  assert.deepEqual(submitted, []);
  form.tree.props.onSubmit({ preventDefault() {} }); page.render();
  assert.ok(component(page.tree, 'DailyResetDialog'));
  assert.deepEqual(submitted, []);
  component(page.tree, 'DailyResetDialog').props.onConfirm(); page.render();
  assert.deepEqual(submitted, [[f.scheduleId, { quantity: 5, drawCount:1, sellingPoints: f.row.sellingPoints,
    graphicPaletteIds: DEFAULT_GRAPHIC_PALETTE_IDS }]]);
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
  assert.deepEqual(run, before);
});

test('direct graphic task rows restore the unified template, copy, assets and output stages', () => {
  const f = directGraphicFixture();
  const base = { scriptId: f.source.script.id, scriptRevision: f.source.script.revision, taskId: f.source.task.id,
    sequence: 1, theme: f.row.theme, approvalActive: true, configRevision: 2,
    templateId: 'comparison', template: { id: 'comparison' }, status: 'template', pages: [] };
  const draftPage = { id: 'direct-page', order: 1, status: 'draft', copy: { title: '空间体验', body: '待确认的文案' }, assets: [], versions: [] };
  const cases = [
    { stage: 1, available: 1, row: base },
    { stage: 1, available: 1, row: { ...base, status: 'copy', pages: [draftPage] } },
    { stage: 1, available: 1, row: { ...base, status: 'assets', copyConfirmedRevision: 2, pages: [draftPage] } },
    { stage: 1, available: 1, row: { ...base, status: 'assets', copyConfirmedRevision: 2, pages: [{ ...draftPage, matchedAt: 'matched', assets: [{ slotId: 'product', status: 'matched', ref: { id: 'asset-1' } }] }] } },
    { stage: 2, available: 2, row: { ...base, status: 'assets', copyConfirmedRevision: 2, pages: [{ ...draftPage,
      matchedAt: 'matched', assets: [{ slotId: 'product', status: 'matched', ref: { id: 'asset-1' } }], status: 'generating', progress: 45 }] } },
    { stage: 2, available: 2, row: { ...base, status: 'assets', copyConfirmedRevision: 2, pages: [{ ...draftPage,
      matchedAt: 'matched', assets: [{ slotId: 'product', status: 'matched', ref: { id: 'asset-1' } }], status: 'ready', currentVersionId: 'version-1', versions: [{ id: 'version-1', ref: { id: 'image-1' } }] }] } },
    { stage: 2, available: 2, row: { ...base, status: 'assets', copyConfirmedRevision: 2, pages: [{ ...draftPage, matchedAt: 'matched', assets: [{ slotId: 'product', status: 'matched', ref: { id: 'asset-1' } }], status: 'failed', error: '生成失败' }] } },
  ];
  for (const example of cases) {
    const run = { version: 1, rows: { [f.source.script.id]: example.row }, exports: [] };
    const page = shallow(DailyCreationPage, { ...f.props, graphic: { [f.scheduleId]: run } });
    const navigation = component(page.tree, 'StepNavigation');
    assert.equal(navigation.props.current, example.stage);
    assert.equal(navigation.props.available, example.available);
    assert.equal(component(page.tree, 'GraphicProductionWorkbench').props.stage, example.stage);
    if (example.stage === 2 && example.row.pages.some(page => page.status === 'generating')) assert.equal(component(page.tree, 'TaskSummary').props.title, '批量生成中...');
    if (example.stage === 2 && example.row.pages.every(page => page.status === 'ready')) assert.equal(component(page.tree, 'TaskSummary').props.title, '已完成');
    assert.equal(component(page.tree, 'ScriptCard'), undefined);
    assert.equal(component(page.tree, 'DailyProgressBar'), undefined);
  }
});

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function workbenchFixture(quantity = 1) {
  const f = directGraphicFixture(quantity);
  const rows = collectGraphicTasks(f.nodes).map(entry => ({ scriptId: entry.script.id, scriptRevision: entry.script.revision,
    taskId: entry.task.id, sequence: entry.task.sequence, theme: entry.task.theme, approvalActive: true, configRevision: 2,
    templateId: 'comparison', template: { id: 'comparison', name: '对比模板', imageSlots: [{ id: 'product' }],
      textSlots: [{ id: 'title', label: '标题', required: true, maxChars: 32 }, { id: 'body', label: '正文', required: true, maxChars: 150 }] },
    status: 'template', pages: [] }));
  return { ...f, rows,
    props: { scheduleId: f.scheduleId, nodes: f.nodes, requiredCount: quantity,
      run: { version: 1, rows: Object.fromEntries(rows.map(row => [row.scriptId, row])), exports: [] } } };
}
const draftGraphicPage = (id, patch = {}) => ({ id, order: 1, status: 'draft', copy: { title: '空间体验', body: '已核实的图文内容' },
  assets: [{ slotId: 'product', status: 'missing' }], versions: [], ...patch });
const workbenchPrimary = tree => elements(component(tree, 'DailyActionBar')?.props.children,
  item => item.type === 'button' && item.props.className === 'dc-primary')[0];

const sharedStage = page => component(page.tree, 'SharedContentStage');
function readySharedFixture(quantity = 1) {
  const f = workbenchFixture(quantity);
  f.rows[0].pages = [draftGraphicPage('shared-page', { matchedAt: 'matched', assets: [{ slotId: 'product', status: 'uploaded', ref: { id: 'shared-photo' } }] })];
  return f;
}

test('merged confirmation generates one shared draft without changing steps and blocks duplicate clicks', async () => {
  const f = workbenchFixture(3), gate = deferred(), events = [];
  const page = shallow(GraphicProductionWorkbench, { ...f.props, stage: 1,
    onStageChange: step => events.push(['navigate', step]),
    actions: { generateSharedContent: id => { events.push(['generate', id]); return gate.promise; } } });
  sharedStage(page).props.actions.generateContent(); page.render();
  assert.deepEqual(events, [['generate', f.scheduleId]]);
  sharedStage(page).props.actions.generateContent();
  assert.equal(events.length, 1);
  assert.equal(workbenchPrimary(page.tree).props.disabled, true);
  gate.resolve(); await setImmediate(); page.render();
  assert.equal(sharedStage(page).props.requiredCount, 3);
});

test('confirmation snapshots shared inputs and keeps the previous step editable during independent renders', async () => {
  const f = readySharedFixture(2), gates = [deferred(), deferred()], events = [];
  const page = shallow(GraphicProductionWorkbench, { ...f.props, stage: 1, onStageChange: step => events.push(['navigate', step]),
    actions: {
      confirmSharedContent: (_id, count) => { events.push(['confirm', count]); return snapshotGraphicSharedContent(f.props.run, count); },
      generateImages: (id, scriptId) => { const i = f.rows.findIndex(row => row.scriptId === scriptId); events.push(['generate', i]); return gates[i].promise; },
    } });
  assert.equal(workbenchPrimary(page.tree).props.disabled, false);
  workbenchPrimary(page.tree).props.onClick(); await setImmediate(); page.render();
  assert.deepEqual(events, [['confirm', 2], ['navigate', 2], ['generate', 0], ['generate', 1]]);
  gates[0].reject(Error('第一组失败')); await setImmediate(); page.render();
  assert.equal(workbenchPrimary(page.tree).props.disabled, false);
  gates[1].resolve(); await setImmediate(); page.render();
  assert.equal(elements(page.tree, item => item.type?.name === 'Notice' && item.props.error)[0].props.children, '第一组失败');
});

test('failed shared confirmation retains inputs and never navigates or generates', async () => {
  const f = readySharedFixture(), events = [];
  const page = shallow(GraphicProductionWorkbench, { ...f.props, stage: 1, onStageChange: step => events.push(step),
    actions: { confirmSharedContent: () => { throw Error('内容版本已变化'); }, generateImages: () => events.push('generate') } });
  workbenchPrimary(page.tree).props.onClick(); await setImmediate(); page.render();
  assert.deepEqual(events, []);
  assert.equal(sharedStage(page).props.row.pages[0].id, 'shared-page');
  assert.equal(elements(page.tree, item => item.type?.name === 'Notice' && item.props.error)[0].props.children, '内容版本已变化');
});

test('shared edits tolerate background result updates and archive the latest output on confirmation', async () => {
  const f = readySharedFixture(), row = f.rows[0], events = [];
  row.copyConfirmedRevision = row.configRevision;
  row.pages[0] = { ...row.pages[0], status: 'ready', currentVersionId: 'old', versions: [{ id: 'old', ref: { id: 'output' } }] };
  let current = f.props.run;
  const actions = {
    commitSharedDraft: (_id, baseline, draft) => { current = commitGraphicSharedDraft(current, baseline, draft); },
    confirmSharedContent: (_id, count) => { current = snapshotGraphicSharedContent(current, count); return current; },
    generateImages: () => events.push('generate'),
  };
  const page = shallow(GraphicProductionWorkbench, { ...f.props, stage: 1, actions });
  sharedStage(page).props.actions.editCopy(f.scheduleId, row.scriptId, 'shared-page', { title: '更新标题', body: '已核实的图文内容' });
  page.render(); workbenchPrimary(page.tree).props.onClick(); page.render();
  current = structuredClone(current); current.rows[row.scriptId].pages[0].review = { status: 'approved', versionId: 'old' };
  component(page.tree, 'DailyResetDialog').props.onConfirm(); await setImmediate(); page.render();
  assert.deepEqual(events, ['generate']);
  assert.equal(current.sharedContent.pages[0].copy.title, '更新标题');
  assert.equal(current.rows[row.scriptId].history.at(-1).pages[0].review.status, 'approved');
});

test('output combines review and export without a second navigation or duplicate page footer', () => {
  const f = workbenchFixture();
  f.rows[0].copyConfirmedRevision = f.rows[0].configRevision;
  f.rows[0].pages = [draftGraphicPage('page-1', { status: 'ready', currentVersionId: 'v1', versions: [{ id: 'v1', ref: { id: 'image-1' } }], review: { status: 'approved', versionId: 'v1' } })];
  const page = shallow(GraphicProductionWorkbench, { ...f.props, stage: 2 });
  const reviewStage = component(page.tree, 'ReviewStage');
  assert.ok(reviewStage);
  const reviewPage = shallow(reviewStage.type, reviewStage.props);
  const exportStage = component(reviewPage.tree, 'ExportStage');
  assert.ok(exportStage);
  for (const child of ['TemplateStage', 'CopyStage', 'AssetsStage', 'DailyProgressBar']) assert.equal(component(page.tree, child), undefined);
  assert.equal(elements(page.tree, item => item.type === 'nav').length, 0);
  const exportPage = shallow(exportStage.type, exportStage.props);
  assert.equal(elements(exportPage.tree, item => item.type?.name === 'DailyActionBar').length, 1, 'export owns the single output footer');
  const exportButton = elements(exportPage.tree, item => item.type === 'button' && item.props.children?.includes('下载已通过图片'))[0];
  assert.equal(Boolean(exportButton.props.disabled), true, 'export requires an available action');
  assert.equal(exportStage.props.completedCount, 1);
  assert.equal(exportStage.props.approvedCount, 1);
});

test('graphic footer reports generated current pages and approvals with the full output denominator', () => {
  const f = workbenchFixture(), row = f.rows[0];
  row.copyConfirmedRevision = row.configRevision;
  row.pages = Array.from({ length:5 }, (_, index) => draftGraphicPage('page-' + index, { order:index + 1,
    status:index < 4 ? 'ready' : 'generating', currentVersionId:'current-' + index,
    versions:[{ id:'old-' + index, ref:{ id:'old-image' } }, { id:'current-' + index, ref:{ id:'new-image-' + index } }],
    review:{ status:index < 3 ? 'approved' : index === 3 ? 'rejected' : 'pending', versionId:'current-' + index } }));
  row.history = [{ pages:row.pages.map(page => ({ ...page, review:{ status:'approved', versionId:page.currentVersionId } })) }];
  const footerText = () => {
    const workbench = shallow(GraphicProductionWorkbench, { ...f.props, stage:2 });
    const stage = component(workbench.tree, 'ReviewStage'), output = shallow(stage.type, stage.props);
    const footer = component(output.tree, 'ExportStage'), view = shallow(footer.type, footer.props);
    return reviewText(elements(view.tree, item => item.props.className === 'dc-progress-count')[0]);
  };
  assert.equal(footerText(), '已生成 4 / 5，审核通过 3 条');
  row.pages[3].review = { status:'approved', versionId:'current-3' };
  assert.equal(footerText(), '已生成 4 / 5，审核通过 4 条');
  row.pages[0].review = { status:'approved', versionId:'old-0' };
  assert.equal(footerText(), '已生成 4 / 5，审核通过 3 条');
});

test('graphic continuation is disabled for read-only tasks, incomplete suite counts and missing copy facts', () => {
  const f = workbenchFixture(), calls = [];
  for (const patch of [{ readOnly: true }, { requiredCount: 2 }]) {
    const page = shallow(GraphicProductionWorkbench, { ...f.props, stage: 1, ...patch,
      onStageChange: () => calls.push('navigate'), actions: { generateContent: () => calls.push('generate') } });
    assert.equal(workbenchPrimary(page.tree).props.disabled, true);
    workbenchPrimary(page.tree).props.onClick();
  }
  f.rows[0].pages = [draftGraphicPage('page-1')];
  f.rows[0].wiki = { missingFacts: ['车型参数尚未核实'] };
  const blocked = shallow(GraphicProductionWorkbench, { ...f.props, stage: 1,
    onStageChange: () => calls.push('navigate'), actions: { confirmCopy: () => calls.push('confirm'), matchAssets: () => calls.push('match') } });
  assert.equal(workbenchPrimary(blocked.tree).props.disabled, true);
  workbenchPrimary(blocked.tree).props.onClick();
  assert.deepEqual(calls, []);
});

test('generation and completed output keep earlier steps editable with explicit task permissions', async () => {
  const f = await fixture(); let changes = 0;
  const page = shallow(DailyCreationPage, { ...f.props, onOralChange: () => changes++ });
  changes = 0; // Presenter initialization is independent of the permission checks below.
  const assets = component(page.tree, 'OralProductionWorkbench');
  assets.props.onGenerate(); page.render();
  assets.props.onGenerateDone(); page.render();
  for (const step of [0, 1, 2]) {
    navigate(page, step);
    if (step === 0) assert.equal(component(page.tree, 'TaskBriefForm').props.readOnly, false);
    else {
      const workbench = component(page.tree, 'OralProductionWorkbench');
      assert.equal(workbench.props.readOnly, false);
      assert.equal(workbench.props.viewOnlyNavigation, false);
      workbench.props.onChange({});
    }
  }
  assert.equal(changes, 2);
  const completed = { ...f.props, oral: { [f.scheduleId]: { ...f.run, jobs: [jobFor(f, ['completed'])] } } };
  const reopened = shallow(DailyCreationPage, completed);
  assert.equal(component(reopened.tree, 'OralProductionWorkbench').props.stage, 'output');
  navigate(reopened, 0);
  assert.equal(component(reopened.tree, 'TaskBriefForm').props.readOnly, false);
  const brief = component(reopened.tree, 'TaskBriefForm');
  const form = shallow(brief.type, brief.props);
  const regenerate = elements(form.tree, item => item.type === 'button' && item.props.type === 'submit')[0];
  assert.equal(regenerate.props.disabled, false);
  const restricted = shallow(DailyCreationPage, { ...completed, readOnly: true, onOralChange: () => changes++ });
  navigate(restricted, 0);
  assert.equal(component(restricted.tree, 'TaskBriefForm').props.readOnly, true);
  navigate(restricted, 2);
  assert.equal(component(restricted.tree, 'OralProductionWorkbench').props.readOnly, true);
  component(restricted.tree, 'OralProductionWorkbench').props.onChange({});
  assert.equal(changes, 2, 'explicit task permissions still block edits');
});

test('oral brief presets one presenter, uses it for every script and retains it through task regeneration', async () => {
  const f = await fixture('数字人口播', 3);
  let run = f.run;
  const props = { ...f.props, onOralChange: (id, update) => { run = typeof update === 'function' ? update(run) : update; } };
  const page = shallow(DailyCreationPage, props);
  assert.equal(run.presenterId, DIGITAL_HUMANS[0].id);
  assert.deepEqual(run.selectedHumanIds, Array(3).fill(run.presenterId));
  page.render({ ...props, oral: { [f.scheduleId]: run } });
  navigate(page, 0);
  let brief = component(page.tree, 'TaskBriefForm');
  assert.equal(brief.props.oral, true);
  const submissions = [];
  const form = shallow(brief.type, { ...brief.props, confirmed: false, onNext: undefined,
    onChange() {}, onSubmit: value => submissions.push(value) });
  const briefInput = () => elements(form.tree, item => item.type === 'textarea')[0];
  assert.equal(briefInput().props['aria-label'], 'Brief');
  assert.equal(briefInput().props.required, true);
  for (const value of ['', '  \n  ']) {
    briefInput().props.onChange({ target: { value } }); form.render();
    assert.equal(elements(form.tree, item => item.type === 'button' && item.props.type === 'submit')[0].props.disabled, true);
    form.tree.props.onSubmit({ preventDefault() {} });
    assert.equal(submissions.length, 0, 'empty or whitespace-only Brief must not start script generation');
  }
  briefInput().props.onChange({ target: { value: f.row.sellingPoints } }); form.render();
  assert.equal(elements(form.tree, item => item.type === 'button' && item.props.type === 'submit')[0].props.disabled, false);
  form.tree.props.onSubmit({ preventDefault() {} });
  assert.deepEqual(submissions, [{ quantity: 5, drawCount:4, sellingPoints: f.row.sellingPoints }]);
  brief.props.onPresenterChange(DIGITAL_HUMANS[1].id);
  assert.equal(run.presenterId, DIGITAL_HUMANS[1].id);
  assert.ok(Object.values(run.rows).every(row => row.humanId === run.presenterId && row.voiceId === DIGITAL_HUMANS[1].voiceId));
  const reset = resetDailyDownstream({ oral: { [f.scheduleId]: run } }, f.scheduleId).oral[f.scheduleId];
  assert.equal(reset.presenterId, run.presenterId);
  const restored = reconcileOralRun(reset, collectApprovedScripts(f.nodes));
  assert.ok(Object.values(restored.rows).every(row => row.humanId === run.presenterId));
  page.render({ ...props, oral: { [f.scheduleId]: run } });
  navigate(page, 1);
  const nextStep = component(page.tree, 'OralProductionWorkbench');
  assert.ok(Object.values(nextStep.props.oral.rows).every(row => row.humanId === run.presenterId));
  page.render({ ...props, oral: { [f.scheduleId]: setOralPresenter(run, '', collectApprovedScripts(f.nodes), 3) } });
  navigate(page, 0);
  const emptyBrief = component(page.tree, 'TaskBriefForm');
  const emptyForm = shallow(emptyBrief.type, emptyBrief.props);
  assert.equal(elements(emptyForm.tree, item => item.type === 'button' && item.props.children?.some?.(child => child === '下一步'))[0].props.disabled, true);
});

test('regenerating a completed task waits for confirmation and clears the previous output navigation', async () => {
  const f = await fixture();
  const original = { nodes: f.nodes, oral: { [f.scheduleId]: { ...f.run, jobs: [jobFor(f, ['completed'])] } } };
  let daily = original;
  const page = shallow(DailyCreationPage, { ...f.props, oral: daily.oral, onConfirm: (id, brief) => {
    daily = { ...resetDailyDownstream(daily, id), nodes: regenerateDailyTask(daily.nodes, id, brief) };
  } });
  // Retain a submitted flag as well as the recovered completed job.
  component(page.tree, 'OralProductionWorkbench').props.onGenerateDone(); page.render();
  navigate(page, 0);
  const submit = () => { component(page.tree, 'TaskBriefForm').props.onSubmit({ quantity: 2, sellingPoints: '更新卖点' }); page.render(); };
  submit();
  assert.equal(daily, original, 'no saved content changes before confirmation');
  component(page.tree, 'DailyResetDialog').props.onCancel(); page.render();
  assert.equal(daily, original);
  submit();
  component(page.tree, 'DailyResetDialog').props.onConfirm();
  page.render({ ...f.props, nodes: daily.nodes, oral: daily.oral });
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
  assert.equal(component(page.tree, 'StepNavigation').props.available, 1);
  assert.equal(productionScriptsForSchedule(daily.nodes, f.scheduleId).length, 2);
  assert.equal(daily.oral[f.scheduleId].jobs, undefined);
  assert.equal(original.oral[f.scheduleId].jobs.length, 1, 'the old snapshot remains intact');
});

test('oral task status errors are limited to final generation failures', async () => {
  const f = await fixture('数字人口播', 2);
  const status = (oral, nodes = f.nodes) => {
    const list = shallow(DailyCreationList, { rows: [f.row], date: day, nodes, oralBySchedule: { [f.scheduleId]: oral } });
    return component(list.tree, 'StatusBadge').props.status.label;
  };
  assert.equal(status(undefined, []), '待开始');
  assert.equal(status(f.run), '编辑中');
  assert.equal(status({ ...f.run, jobs: [jobFor(f, ['completed'])] }), '编辑中');
  assert.equal(status({ ...f.run, jobs: [jobFor(f, ['failed'])] }), '异常');
  assert.equal(status({ ...f.run, jobs: [jobFor(f, ['queued', 'rendering'])] }), '生成中');
  assert.equal(status({ ...f.run, jobs: [jobFor(f, ['completed', 'rejected'])] }), '已完成');
  assert.equal(status({ ...f.run, jobs: [jobFor(f, ['completed', 'failed'])] }), '异常');
});

test('graphic and mixcut only report final generation failures as task errors', async () => {
  for (const type of ['图文讲解', '产品混剪']) {
    const f = await fixture(type);
    const script = productionScriptsForSchedule(f.nodes, f.scheduleId)[0];
    for (const [state, expected] of [['ready', '已完成'], ['generating', '生成中'], ['failed', type === '图文讲解' ? '异常' : '异常'], ['template', '编辑中']]) {
      const run = type === '图文讲解' ? { rows: { suite: { scriptId: script.id, scriptRevision: script.production.revision,
        status: state === 'template' ? 'template' : 'assets', pages: state === 'template' ? [] : [{ status: state, currentVersionId: 'v1', versions: [{ id: 'v1', ref: { id: 'image' } }], review: { status: 'pending' } }] } } }
        : { jobs: [{ rows: state === 'template' ? [] : [{ status: state === 'ready' ? 'completed' : state, ...(state === 'ready' && { result: { src: '/mix.mp4' } }) }] }] };
      const list = shallow(DailyCreationList, { rows: [f.row], date: day, nodes: f.nodes,
        [type === '图文讲解' ? 'graphicBySchedule' : 'mixcutBySchedule']: { [f.scheduleId]: run } });
      assert.equal(component(list.tree, 'StatusBadge').props.status.label, expected, type + ': ' + state);
    }
    if (type === '产品混剪') {
      const script = productionScriptsForSchedule(f.nodes, f.scheduleId)[0];
      script.production.status = 'failed';
      const list = shallow(DailyCreationList, { rows: [f.row], date: day, nodes: f.nodes,
        mixcutBySchedule: { [f.scheduleId]: {} } });
      assert.equal(component(list.tree, 'StatusBadge').props.status.label, '编辑中');
    }
  }
});

test('sidebar filters match the exact task status labels', async () => {
  const f = await fixture();
  const list = shallow(DailyCreationList, { rows: [f.row], date: day, nodes: f.nodes, variant: 'sidebar',
    oralBySchedule: { [f.scheduleId]: { ...f.run, jobs: [jobFor(f, ['completed'])] } } });
  for (const label of ['全部', '待开始', '编辑中', '生成中', '已完成', '异常']) {
    const filter = elements(list.tree, item => item.type === 'button' && item.props.children === label)[0];
    filter.props.onClick(); list.render();
    const hasTasks = ['全部', '已完成'].includes(label);
    assert.equal(elements(list.tree, item => item.props.className === 'dc-task').length, hasTasks ? 1 : 0);
    if (!hasTasks) assert.deepEqual(component(list.tree, 'EmptyMessage').props, { title: '暂无内容' });
  }
});

test('reopening confirmation preserves every legacy suite and returns to output without generation', () => {
  const f = readySharedFixture(2), before = JSON.stringify(f.props.run), steps = [];
  for (const row of f.rows) {
    row.copyConfirmedRevision = row.configRevision;
    row.pages = [draftGraphicPage('page-' + row.sequence, { status: 'ready', matchedAt: 'matched',
      assets: [{ slotId: 'product', status: 'uploaded', ref: { id: 'photo-' + row.sequence } }],
      currentVersionId: 'version', versions: [{ id: 'version', ref: { id: 'output-' + row.sequence } }] })];
  }
  const saved = JSON.stringify(f.props.run), store = {};
  const page = shallow(GraphicProductionWorkbench, { ...f.props, stage: 1, draftStore: store, onStageChange: step => steps.push(step),
    actions: { confirmSharedContent: () => assert.fail('unchanged input'), generateImages: () => assert.fail('unchanged result') } });
  workbenchPrimary(page.tree).props.onClick();
  assert.deepEqual(steps, [2]); assert.deepEqual(store, {});
  assert.equal(JSON.stringify(f.props.run), saved);
});

test('combined copy and asset drafts survive unmount and cancel restores all shared inputs', async () => {
  const f = readySharedFixture(), row = f.rows[0], store = {}, writes = [];
  row.copyConfirmedRevision = row.configRevision;
  row.pages[0] = { ...row.pages[0], status: 'ready', currentVersionId: 'version', versions: [{ id: 'version', ref: { id: 'output' } }] };
  const props = { ...f.props, stage: 1, draftStore: store, actions: {
    commitSharedDraft: (...args) => writes.push(args), confirmSharedContent: () => f.props.run, generateImages() {},
  } };
  const page = shallow(GraphicProductionWorkbench, props);
  sharedStage(page).props.actions.editCopy(f.scheduleId, row.scriptId, 'shared-page', { title: '修改标题', body: '已核实的图文内容' });
  page.render();
  await sharedStage(page).props.actions.replaceAsset(f.scheduleId, row.scriptId, 'shared-page', 'product', { id: 'new-photo' });
  page.render({ ...props, stage: 2 }); page.render(props);
  const remounted = shallow(GraphicProductionWorkbench, props);
  assert.equal(sharedStage(remounted).props.row.pages[0].copy.title, '修改标题');
  assert.equal(sharedStage(remounted).props.row.pages[0].assets[0].ref.id, 'new-photo');
  assert.equal(row.pages[0].assets[0].ref.id, 'shared-photo'); assert.deepEqual(writes, []);
  workbenchPrimary(remounted.tree).props.onClick(); remounted.render();
  component(remounted.tree, 'DailyResetDialog').props.onCancel(); remounted.render();
  assert.equal(sharedStage(remounted).props.row.pages[0].copy.title, '空间体验');
  assert.equal(sharedStage(remounted).props.row.pages[0].assets[0].ref.id, 'shared-photo');
  assert.deepEqual(writes, []);
});

test('editing a completed mixcut brief replaces next with one primary regenerate action and waits for confirmation', async () => {
  for (const field of ['quantity', 'sellingPoints']) {
    const f = await fixture('产品混剪', 1);
    let daily = { nodes:f.nodes, mixcut:{ [f.scheduleId]:{ count:3, stage:0, plan:{ ready:true },
      jobs:[{ id:'old', rows:[{ status:'completed', result:{ src:'/old.mp4' } }] }] } } };
    const original = JSON.stringify(daily), confirms = [], countChanges = [];
    const props = { ...f.props, mixcut:daily.mixcut,
      onConfirm:(id, brief) => {
        confirms.push(brief);
        daily = { ...resetDailyDownstream(daily, id), nodes:regenerateDailyTask(daily.nodes, id, brief) };
      },
      onMixcutChange:(id, update) => {
        countChanges.push('write');
        daily = { ...daily, mixcut:{ ...daily.mixcut, [id]:update(daily.mixcut[id]) } };
      } };
    const page = shallow(DailyCreationPage, props); navigate(page, 0); countChanges.length = 0;
    let brief = component(page.tree, 'TaskBriefForm');
    let form = shallow(brief.type, brief.props);
    const edit = () => {
      if (field === 'quantity') elements(form.tree, item => item.type === 'input' && item.props.id === 'dc-script-quantity')[0].props.onChange({ target:{ value:'4' } });
      else elements(form.tree, item => item.type === 'textarea')[0].props.onChange({ target:{ value:'新的核心卖点' } });
      form.render();
    };
    edit();
    const buttons = elements(form.tree, item => item.type === 'button');
    assert.equal(buttons.length, 1);
    assert.equal(buttons[0].props.children[0], '重新生成脚本');
    assert.ok(buttons[0].props.className.includes('dc-primary'));
    assert.equal(buttons[0].props.type, 'submit');
    assert.deepEqual(countChanges, [], 'confirmed quantity edits must stay in the form draft');
    assert.equal(JSON.stringify(daily), original);
    form.tree.props.onSubmit({ preventDefault() {} }); page.render();
    assert.ok(component(page.tree, 'DailyResetDialog'));
    assert.deepEqual(confirms, []);
    component(page.tree, 'DailyResetDialog').props.onClose(); page.render();
    form.render(component(page.tree, 'TaskBriefForm').props);
    assert.equal(elements(form.tree, item => item.type === 'button').length, 1, 'closing retains the edited draft');
    form.tree.props.onSubmit({ preventDefault() {} }); page.render();
    component(page.tree, 'DailyResetDialog').props.onCancel(); page.render();
    const restored = component(page.tree, 'TaskBriefForm');
    assert.notEqual(restored.key, brief.key, 'restore remounts the form with the saved baseline');
    brief = restored; form = shallow(brief.type, brief.props);
    assert.deepEqual(elements(form.tree, item => item.type === 'button').map(button => button.props.children[0]), ['重新生成脚本', '下一步']);
    assert.equal(JSON.stringify(daily), original);
    edit(); form.tree.props.onSubmit({ preventDefault() {} }); page.render();
    component(page.tree, 'DailyResetDialog').props.onConfirm();
    assert.deepEqual(confirms, [{ drawCount:1, quantity:field === 'quantity' ? 4 : 3, sellingPoints:field === 'sellingPoints' ? '新的核心卖点' : f.row.sellingPoints }]);
    assert.equal(daily.mixcut[f.scheduleId].count, field === 'quantity' ? 4 : 3);
    assert.equal(daily.mixcut[f.scheduleId].jobs, undefined);
    assert.equal(productionScriptsForSchedule(daily.nodes, f.scheduleId).length, field === 'quantity' ? 4 : 3);
    page.render({ ...props, nodes:daily.nodes, mixcut:daily.mixcut });
    assert.equal(component(page.tree, 'StepNavigation').props.current, 0);
    assert.equal(component(page.tree, 'TaskBriefForm').props.generatingScripts, true);
  }
});


const reviewText = tree => Array.isArray(tree) ? tree.map(reviewText).join('') : tree?.props ? reviewText(tree.props.children) : typeof tree === 'string' || typeof tree === 'number' ? String(tree) : '';
const reviewButton = (tree, label) => elements(tree, item => item.type === 'button' && reviewText(item) === label)[0];

test('graphic output reviews one current image at a time and retries failed rejections', async () => {
  const f = workbenchFixture();
  const row = f.rows[0]; row.copyConfirmedRevision = row.configRevision;
  row.pages = ['pending', 'submitted', 'approved', 'rejected', 'pending'].map((status,index) => draftGraphicPage('review-' + index, {
    order:index + 1, status:'ready', currentVersionId:'v' + index, versions:[{ id:'v' + index, ref:{ id:'image-' + index } }],
    review:{ status, versionId:'v' + index, reason:'旧原因', error:'旧异常' },
  }));
  const calls = [], gate = deferred(); let fail = true;
  const props = { ...f.props, stage:4, actions:{ review:async (...args) => {
    calls.push(args);
    if (args[2] === 'review-0') await gate.promise;
    if (args[2] === 'review-1' && fail) throw Error('保存失败');
    row.pages.find(page => page.id === args[2]).review = { status:args[3], versionId:args[5], ...(args[3] === 'rejected' && { reason:args[4] }) };
    return f.props.run;
  } } };
  const workbench = shallow(GraphicProductionWorkbench, props);
  const stage = component(workbench.tree, 'ReviewStage');
  const output = shallow(stage.type, stage.props);
  const sync = () => { workbench.render(props); output.render(component(workbench.tree, 'ReviewStage').props); };
  const cards = () => elements(output.tree, item => item.type?.name === 'ReviewPage');
  const view = shallow(cards()[0].type, cards()[0].props);
  const review = () => component(view.tree, 'ProductionReviewActions');
  const refresh = (index = 0) => { sync(); view.render(cards()[index].props); };
  const footer = component(output.tree, 'ExportStage');
  const bar = shallow(footer.type, footer.props);
  assert.equal(reviewButton(bar.tree, '批量通过'), undefined);
  assert.equal(review().props.label, '图文讲解 1 · 第 1 页');
  assert.equal(Boolean(review().props.disabled), false);
  assert.equal(elements(output.tree, item => item.type === 'input' && item.props.type === 'checkbox').length, 0);
  const approve = review().props.onReview;
  const pending = approve('approved', ''); refresh();
  assert.equal(review().props.busy, true);
  await approve('approved', '');
  assert.equal(calls.length, 1);
  gate.resolve(); await pending; refresh();
  assert.deepEqual(calls, [[f.scheduleId, row.scriptId, 'review-0', 'approved', '', 'v0']]);
  assert.equal(review().props.decision, 'approved');
  assert.equal(row.pages[1].review.status, 'submitted', 'a single approval leaves every other image unchanged');
  refresh(1);
  await assert.rejects(review().props.onReview('rejected', '产品图与车型不符'), /保存失败/);
  refresh(1);
  assert.equal(review().props.decision, 'submitted');
  assert.equal(Boolean(review().props.busy), false);
  fail = false;
  await review().props.onReview('rejected', '产品图与车型不符'); refresh(1);
  assert.deepEqual(calls.at(-1), [f.scheduleId, row.scriptId, 'review-1', 'rejected', '产品图与车型不符', 'v1']);
  assert.equal(review().props.decision, 'rejected');
  assert.equal(review().props.reason, '产品图与车型不符');
  assert.equal(row.pages[2].review.status, 'approved');
  row.pages[0] = { ...row.pages[0], currentVersionId:'v-new', versions:[...row.pages[0].versions, { id:'v-new', ref:{ id:'new-image' } }] };
  refresh();
  assert.equal(review().props.decision, undefined, 'a new version does not inherit the previous approval');
  assert.equal(Boolean(review().props.disabled), false);
});

test('oral output reviews single videos and retries failed rejections without selection controls', async t => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  t.after(() => { globalThis.document = oldDocument; globalThis.window = oldWindow; });
  const f = await fixture('数字人口播', 5);
  const job = jobFor(f, Array(5).fill('completed'));
  job.rows.forEach((row,index) => { row.review = { decision:[undefined,'pending','approved','rejected',undefined][index], reason:'旧原因', error:'旧异常' }; });
  const calls = [], gate = deferred(); let fail = true;
  const props = { scheduleId:f.scheduleId, nodes:f.nodes, stage:'output', oral:{ ...f.run, jobs:[job] },
    actions:{ review:async (...args) => {
      calls.push(args); await gate.promise;
      if (args[1] === job.rows[1].id && fail) throw Error('保存失败');
      job.rows.find(row => row.id === args[1]).review = { decision:args[2], ...(args[2] === 'rejected' && { reason:args[3] }) };
      return job;
    } } };
  const page = shallow(OralProductionWorkbench, props);
  const cards = () => elements(page.tree, item => item.type?.name === 'ResultCard');
  const view = shallow(cards()[0].type, cards()[0].props);
  const review = () => component(view.tree, 'ProductionReviewActions');
  const refresh = (index = 0) => { page.render(); view.render(cards()[index].props); };
  assert.equal(reviewButton(page.tree, '批量通过'), undefined);
  assert.equal(review().props.label, '脚本 1 成片');
  assert.equal(cards()[0].props.onSelect, undefined);
  assert.equal(elements(view.tree, item => item.type === 'input' && item.props.type === 'checkbox').length, 0);
  const approve = review().props.onReview;
  const pending = approve('approved', ''); refresh();
  assert.equal(review().props.busy, true);
  await approve('approved', '');
  assert.equal(calls.length, 1);
  gate.resolve(); await pending; refresh();
  assert.deepEqual(calls, [[job.id, job.rows[0].id, 'approved', '']]);
  assert.equal(review().props.decision, 'approved');
  assert.equal(job.rows[1].review.decision, 'pending', 'other videos keep their original decisions');
  refresh(1);
  await assert.rejects(review().props.onReview('rejected', '字幕有错字'), /保存失败/);
  refresh(1);
  assert.equal(review().props.decision, 'pending');
  assert.equal(Boolean(review().props.busy), false);
  fail = false;
  await review().props.onReview('rejected', '字幕有错字'); refresh(1);
  assert.deepEqual(calls.at(-1), [job.id, job.rows[1].id, 'rejected', '字幕有错字']);
  assert.equal(review().props.decision, 'rejected');
  assert.equal(review().props.reason, '字幕有错字');
  assert.equal(job.rows[2].review.decision, 'approved');
  assert.equal(reviewButton(page.tree, '批量通过'), undefined);
});

test('oral bulk download includes only approved current videos across jobs and ignores legacy selections', async t => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  t.after(() => { globalThis.document = oldDocument; globalThis.window = oldWindow; });
  const f = await fixture('数字人口播', 5);
  const source = jobFor(f, Array(5).fill('completed'));
  source.rows.forEach((row, index) => { row.review = { decision: [undefined, 'approved', 'rejected', 'approved', 'pending'][index] }; });
  const first = { id: 'first', createdAt: 1, rows: source.rows.slice(0, 3) };
  const second = { id: 'second', createdAt: 2, rows: source.rows.slice(3) };
  const calls = [], gate = deferred();
  const props = { scheduleId: f.scheduleId, nodes: f.nodes, stage: 'output', oral: { ...f.run, jobs: [first, second] },
    draftStore: { ['oral-output-selection:' + f.scheduleId]: Object.fromEntries(source.rows.map(row => [row.scriptId, false])) },
    actions: { download: async (jobId, ids) => { calls.push([jobId, ids]); await gate.promise; } } };
  const page = shallow(OralProductionWorkbench, props);
  const download = () => reviewButton(page.tree, '下载已通过视频');
  assert.equal(Boolean(download().props.disabled), false);
  assert.equal(elements(page.tree, item => item.type === 'input' && item.props.type === 'checkbox').length, 0);
  assert.equal(reviewButton(page.tree, '批量下载'), undefined);
  const handler = download().props.onClick;
  const pending = handler(); page.render();
  assert.equal(reviewButton(page.tree, '正在下载…').props.disabled, true);
  await handler(); assert.equal(calls.length, 1, 'duplicate clicks cannot start another archive');
  gate.resolve(); await pending; page.render();
  assert.deepEqual(calls.sort((a,b) => a[0].localeCompare(b[0])), [
    ['first', [source.rows[1].id]], ['second', [source.rows[3].id]],
  ]);
  source.rows.forEach(row => { row.review = { decision: 'rejected' }; }); page.render();
  assert.equal(download().props.disabled, true, 'no approved outputs means no bulk download');
});

test('oral video cards replace title rows with numbering and independent AI self-check badges', async t => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  t.after(() => { globalThis.document = oldDocument; globalThis.window = oldWindow; });
  const f = await fixture('数字人口播', 2), job = jobFor(f, ['completed', 'completed']);
  job.rows[0].snapshot.script = { check: { passed: true } };
  job.rows[0].review = { decision: 'rejected' };
  job.rows[1].snapshot.script = { check: { passed: true } };
  job.rows[1].result.check = { passed: false };
  job.rows[1].review = { decision: 'approved' };
  const page = shallow(OralProductionWorkbench, { scheduleId: f.scheduleId, nodes: f.nodes,
    stage: 'output', oral: { ...f.run, jobs: [job] }, actions: {} });
  const cards = elements(page.tree, item => item.type?.name === 'ResultCard');
  for (const [index, card] of cards.entries()) {
    const view = shallow(card.type, card.props);
    assert.equal(elements(view.tree, item => item.props.className === 'oral-output-number')[0].props.children,
      index + 1);
    assert.equal(elements(view.tree, item => item.props.className === 'oral-output-check')[0].props['aria-label'],
      index ? 'AI自检未通过' : 'AI自检通过');
    assert.equal(elements(view.tree, item => item.props.className === 'oral-result-heading').length, 0);
    assert.equal(elements(view.tree, item => item.type === 'input' && item.props.type === 'checkbox').length, 0);
    assert.equal(view.tree.props['data-selected'], undefined);
  }
});

test('merged oral script save commits just the checked row and leaves approval for final generation', async () => {
  const f = await fixture('数字人口播', 2);
  let daily = { nodes: f.nodes, oral: f.props.oral };
  const scripts = productionScriptsForSchedule(f.nodes, f.scheduleId);
  const page = shallow(DailyCreationPage, { ...f.props, onCommitScripts: (id, draftNodes, ids, reset) => {
    assert.equal(reset, false); assert.equal(draftNodes.length, 1); assert.deepEqual(ids, []);
    daily = commitDailyScriptDraft(daily, id, draftNodes, ids, reset);
  } });
  const bench = component(page.tree, 'OralProductionWorkbench');
  assert.equal(bench.props.stage, 'confirmation');
  const groupKey = 'oral-group:' + f.scheduleId, textKey = 'oral-script-text:' + f.scheduleId;
  bench.props.draftStore[groupKey] = scripts[0].id;
  bench.props.draftStore[textKey] = { [scripts[0].id]: { body: '已修改的旧稿' }, [scripts[1].id]: { body: '另一组的草稿' } };
  const commit = await bench.props.onPrepareScript(scripts[0].id, scripts[0].content + '\n欢迎了解更多空间体验。');
  assert.equal(daily.nodes, f.nodes, 'self checking alone must not write the saved task');
  commit();
  const edited = daily.nodes.find(node => node.id === scripts[0].id);
  assert.ok(edited.content.endsWith('欢迎了解更多空间体验。'));
  assert.equal(edited.production.check.passed, true);
  assert.equal(isScriptApproved(edited), false);
  assert.equal(daily.nodes.find(node => node.id === scripts[1].id), scripts[1]);
  assert.equal(daily.oral, f.props.oral, 'saving copy must not reset other prepared assets');
  page.render({ ...f.props, nodes: daily.nodes });
  const saved = component(page.tree, 'OralProductionWorkbench').props.draftStore;
  assert.equal(saved[groupKey], scripts[0].id);
  assert.deepEqual(saved[textKey], { [scripts[1].id]: { body: '另一组的草稿' } });
});

test('sample oral copy keeps annotated review, optimizes locally and regenerates the approved text', async t => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  t.after(() => { globalThis.document = oldDocument; globalThis.window = oldWindow; });
  for (const action of ['optimize', 'regenerate']) {
    const f = await fixture();
    const sourceRowId = 'mock-2026-12-10-ls8-neo-pure-electric';
    let nodes = f.nodes.map(node => ({ ...node, production: node.id === f.scheduleId
      ? { ...node.production, dailyRowId: sourceRowId, selectedRowIds: [sourceRowId],
        rows: node.production.rows.map(row => ({ ...row, id: sourceRowId })) }
      : { ...node.production, task: { ...node.production.task, sourceRowId } } }));
    let saved = f.run;
    const draftStore = {};
    const props = () => ({ scheduleId: f.scheduleId, nodes, oral: saved, stage: 'confirmation', requiredCount: 1,
      draftStore, onChange: update => { saved = update(saved); }, onGenerateScript: id => {
        nodes = nodes.map(node => node.id === id ? { ...node, content: ORAL_DEMO_COPY,
          production: { ...node.production, status: 'ready', revision: node.production.revision + 1 } } : node);
      } });
    const view = shallow(OralProductionWorkbench, props());
    let body = component(view.tree, 'ScriptBody');
    assert.equal(body.props.issues.length, 2, 'first opening retains both actionable underlines');
    for (const issue of body.props.issues) {
      assert.equal(body.props.node.content.slice(issue.ranges[0].start, issue.ranges[0].end), issue.quote);
    }
    const initialBody = body.props.node.content, issue = body.props.issues[0];
    const expected = action === 'optimize' ? initialBody.replace(issue.quote, issue.replacement) : ORAL_DEMO_COPY;
    if (action === 'optimize') {
      await body.props.onOptimize(body.props.node.id, [0]);
    } else {
      elements(view.tree, item => item.props['aria-label'] === '重新生成口播稿 1')[0].props.onClick();
    }
    view.render(props());
    body = component(view.tree, 'ScriptBody');
    assert.equal(body.props.node.content, expected, action);
    assert.equal(body.props.issues.length, action === 'optimize' ? 1 : 0);
    const reopened = shallow(OralProductionWorkbench, props());
    assert.equal(component(reopened.tree, 'ScriptBody').props.node.content, expected,
      'reopening the step must not reinsert resolved sample findings');
  }
});


test('graphic and mixcut briefs preserve paragraphs, require content and regenerate after confirmed edits', async () => {
  const f = await fixture();
  const page = shallow(DailyCreationPage, f.props); navigate(page, 0);
  const Brief = component(page.tree, 'TaskBriefForm').type;
  for (const type of ['graphic','mixcut']) {
    const submitted = [], continued = [];
    const original = '旗舰进阶｜上汽旗舰全面进化\n\n核心信息：保留完整段落';
    const props = { row:{ ...f.row, sellingPoints:original }, [type]:true, confirmed:true, outputQuantity:5, graphicTemplateId:'template',
      onSubmit:(...args) => submitted.push(args), onNext:() => continued.push(true) };
    const form = shallow(Brief, props);
    const textarea = () => elements(form.tree, item => item.type === 'textarea')[0];
    assert.equal(textarea().props['aria-label'], 'Brief');
    assert.equal(textarea().props.required, true);
    assert.equal(textarea().props.value, original);
    textarea().props.onChange({ target:{ value:'  ' } }); form.render();
    form.tree.props.onSubmit({ preventDefault() {} });
    assert.equal(submitted.length, 0); assert.equal(continued.length, 0);
    assert.equal(textarea().props['aria-invalid'], true);
    const changed = original + '\n\n新增：座舱科技';
    textarea().props.onChange({ target:{ value:changed } }); form.render();
    const submit = elements(form.tree, item => item.type === 'button' && item.props.type === 'submit')[0];
    assert.equal(Boolean(submit.props.disabled), false);
    form.tree.props.onSubmit({ preventDefault() {} });
    assert.equal(submitted.length, 1);
    assert.equal(submitted[0][0].sellingPoints, changed);
    assert.equal(continued.length, 0, 'changed confirmed briefs regenerate instead of continuing with stale content');
  }
});

test('graphic output badges belong to the current image and remain separate from human review', () => {
  const f = workbenchFixture();
  const row = f.rows[0]; row.copyConfirmedRevision = row.configRevision;
  row.pages = [true,false].map((passed,index) => draftGraphicPage('page-' + index, {
    order:index + 1, status:'ready', currentVersionId:'v' + index,
    versions:[{ id:'v' + index, ref:{ id:'image-' + index }, check:{ passed } }],
    review:{ status:passed ? 'rejected' : 'approved', versionId:'v' + index },
  }));
  const workbench = shallow(GraphicProductionWorkbench, { ...f.props, stage:2 });
  const stage = component(workbench.tree, 'ReviewStage');
  const output = shallow(stage.type, stage.props);
  assert.equal(elements(output.tree, item => item.type === 'input' && item.props.type === 'checkbox').length, 0);
  const cards = elements(output.tree, item => item.type?.name === 'ReviewPage');
  for (const [index, card] of cards.entries()) {
    const view = shallow(card.type, card.props);
    assert.equal(elements(view.tree, item => item.props.className === 'oral-output-check')[0].props['aria-label'], index ? 'AI自检未通过' : 'AI自检通过');
    assert.equal(elements(view.tree, item => item.props.className?.includes('graphic-output-palette'))[0].props.children, '默认配色');
    assert.equal(elements(view.tree, item => item.props['aria-label']?.startsWith('图片编号')).length, 0);
    assert.equal(view.tree.props['data-selected'], undefined);
  }
});


test('graphic brief generates the selected template on every next and navigates to content confirmation', async () => {
  const f = directGraphicFixture(), calls = [];
  const page = shallow(DailyCreationPage, { ...f.props, graphicActions: {
    templates: [{ id: 'first' }, { id: 'second' }],
    generateSharedContent: async (...args) => { calls.push(args); },
  } });
  for (const templateId of ['second', 'first']) {
    navigate(page, 0);
    component(page.tree, 'TaskBriefForm').props.onGraphicTemplateChange(templateId); page.render();
    const brief = component(page.tree, 'TaskBriefForm');
    assert.equal(brief.props.graphicTemplateId, templateId);
    brief.props.onNext(); page.render();
    assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
    await setImmediate(); page.render();
    assert.deepEqual(calls.at(-1), [f.scheduleId, templateId]);
  }
  assert.equal(calls.length, 2);
});


test('graphic template uses clear, empty add and modal selection without a dropdown', () => {
  const templates = [{ id: 'first', name: '对比模板' }, { id: 'second', name: '讲解模板' }];
  let templateId = 'first';
  const props = () => ({ templates, templateId, onChange: id => { templateId = id; } });
  const field = shallow(GraphicTemplateField, props());
  assert.equal(elements(field.tree, item => item.type === 'select').length, 0);
  elements(field.tree, item => item.props['aria-label'] === '清空图文模板')[0].props.onClick();
  assert.equal(templateId, ''); field.render(props());
  assert.equal(component(field.tree, 'TemplatePreview'), undefined);
  elements(field.tree, item => item.props['aria-label'] === '添加图文模板')[0].props.onClick(); field.render();
  assert.equal(component(field.tree, 'OralChoiceDialog').props.title, '选择图文模板');
  elements(field.tree, item => item.props['aria-label'] === '选择模板：讲解模板')[0].props.onChange(); field.render(props());
  assert.equal(templateId, 'second');
  assert.equal(component(field.tree, 'OralChoiceDialog'), undefined);
  assert.equal(component(field.tree, 'TemplatePreview').props.template.id, 'second');
});

test('mixcut template selection stays pending until confirmed and cancel restores the original choice', () => {
  const templates = [{ id:'first', name:'模板一' }, { id:'second', name:'模板二' }], changes = [];
  const field = shallow(GraphicTemplateField, { templates, templateId:'', confirmSelection:true, label:'混剪模板', onChange:id => changes.push(id) });
  const open = () => { elements(field.tree, item => item.props['aria-label'] === '添加混剪模板')[0].props.onClick(); field.render(); };
  const dialog = () => component(field.tree, 'OralChoiceDialog');
  const footerButton = label => elements(dialog().props.footer, item => item.type === 'button' && item.props.children === label)[0];
  open();
  assert.equal(footerButton('确认').props.disabled, true);
  elements(field.tree, item => item.props['aria-label'] === '选择模板：模板二')[0].props.onChange(); field.render();
  assert.deepEqual(changes, []);
  assert.ok(dialog());
  footerButton('取消').props.onClick(); field.render();
  open();
  assert.equal(footerButton('确认').props.disabled, true, 'a cancelled selection is discarded');
  elements(field.tree, item => item.props['aria-label'] === '选择模板：模板一')[0].props.onChange(); field.render();
  footerButton('确认').props.onClick(); field.render();
  assert.deepEqual(changes, ['first']);
  assert.equal(dialog(), undefined);
});

test('mixcut template upload selects the uploaded image without applying it before confirmation and reports failures', async () => {
  let templates = [{ id:'first', name:'模板一' }], fail = true;
  const changes = [], uploaded = { id:'uploaded', name:'上传模板' };
  const props = () => ({ templates, templateId:'', label:'混剪模板', confirmSelection:true, onChange:id => changes.push(id),
    onUpload:async () => { if (fail) throw Error('请上传 PNG、JPEG 或 WebP 图片。'); templates = [...templates, uploaded]; return uploaded; } });
  const field = shallow(GraphicTemplateField, props());
  elements(field.tree, item => item.props['aria-label'] === '添加混剪模板')[0].props.onClick(); field.render();
  const dialog = () => component(field.tree, 'OralChoiceDialog');
  const upload = () => elements(dialog().props.footer, item => item.type === 'input' && item.props.type === 'file')[0];
  upload().props.onChange({ target:{ files:[{ name:'invalid.gif' }], value:'invalid.gif' } });
  await setImmediate(); field.render(props());
  assert.ok(elements(field.tree, item => item.props.role === 'alert').length);
  fail = false;
  upload().props.onChange({ target:{ files:[{ name:'uploaded.png' }], value:'uploaded.png' } });
  await setImmediate(); field.render(props());
  assert.equal(elements(field.tree, item => item.props['aria-label'] === '选择模板：上传模板')[0].props.checked, true);
  assert.deepEqual(changes, []);
  elements(dialog().props.footer, item => item.type === 'button' && item.props.children === '确认')[0].props.onClick();
  assert.deepEqual(changes, ['uploaded']);
});

test('cleared first-step template remains empty and blocks content generation', () => {
  const f = directGraphicFixture(), generated = [];
  const page = shallow(DailyCreationPage, { ...f.props, graphicActions: {
    templates: [{ id: 'first' }], generateSharedContent: (...args) => generated.push(args),
  } });
  navigate(page, 0);
  component(page.tree, 'TaskBriefForm').props.onGraphicTemplateChange(''); page.render();
  const brief = component(page.tree, 'TaskBriefForm');
  assert.equal(brief.props.graphicTemplateId, '');
  const form = shallow(brief.type, brief.props);
  assert.equal(elements(form.tree, item => item.props.className === 'dc-primary')[0].props.disabled, true);
  form.tree.props.onSubmit({ preventDefault() {} }); page.render();
  assert.equal(component(page.tree, 'StepNavigation').props.current, 0);
  assert.equal(generated.length, 0);
});

test('confirmation table fields cap pasted text at sixteen characters and retain other cells', () => {
  const f=readySharedFixture(), row=f.rows[0];
  row.pages[0].copy={title:'金融对比',comparisonModels:['本品','竞品'],comparisonRows:[{dimension:'月供',values:['原文','保持不变']}],comparisonValues:['原文','保持不变']};
  const page=shallow(GraphicProductionWorkbench,{...f.props,stage:1});
  const stage=sharedStage(page), view=shallow(stage.type,stage.props);
  const field=elements(view.tree,item => item.type==='textarea')[0];
  assert.equal(field.props.maxLength,16);
  field.props.onChange({target:{value:'一二三四五六七八九十一二三四五六七八九十'}}); page.render();
  assert.deepEqual(sharedStage(page).props.row.pages[0].copy.comparisonRows[0].values,['一二三四五六七八九十一二三四五六','保持不变']);
});

test('primary and secondary poster headlines are editable, limited and saved independently', () => {
  const f=readySharedFixture(), row=f.rows[0];
  row.pages[0].copy={title:'金融对比',comparisonModels:['本品','竞品'],comparisonRows:[{dimension:'月供',values:['100元','200元']}],comparisonValues:['100元','200元']};
  const page=shallow(GraphicProductionWorkbench,{...f.props,stage:1});
  const stage=sharedStage(page), view=shallow(stage.type,stage.props);
  const headline=component(view.tree,'GraphicHeadlineFields');
  const form=shallow(headline.type,headline.props);
  const inputs=()=>elements(form.tree,item=>item.type==='input');
  assert.deepEqual(inputs().map(input=>[input.props['aria-label'],input.props.value,input.props.maxLength]),[
    ['一级标题','热门SUV金融优惠大比拼',16],['二级标题','同样贷10万，谁家月供更低',16],
  ]);
  inputs()[0].props.onChange({target:{value:'一二三四五六七八九十一二三四五六七八九十'}}); page.render();
  view.render(sharedStage(page).props); form.render(component(view.tree,'GraphicHeadlineFields').props);
  assert.equal(inputs()[0].props.value,'一二三四五六七八九十一二三四五六');
  inputs()[1].props.onChange({target:{value:'自定义二级标题'}}); page.render();
  const copy=sharedStage(page).props.row.pages[0].copy;
  assert.equal(copy.primaryTitle,'一二三四五六七八九十一二三四五六');
  assert.equal(copy.secondaryTitle,'自定义二级标题');
  assert.equal(copy.comparisonRows[0].values[1],'200元');
});


test('mixcut step navigation cannot bypass unconfirmed copy or a workbench draft', async () => {
  const f = await fixture('产品混剪');
  const plan = { ready:true, variants:[] };
  const props = { ...f.props, mixcut:{ [f.scheduleId]:{ stage:1, plan } } };
  const page = shallow(DailyCreationPage, props);
  let navigation = component(page.tree, 'StepNavigation');
  assert.equal(navigation.props.available, 1);
  navigation.props.onChange(2); page.render();
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1);
  const script = productionScriptsForSchedule(f.nodes, f.scheduleId)[0];
  const presentation = { titles:['已确认文案'], notes:{} };
  const confirmed = { stage:1, plan, presentation, scriptCopies:{ [script.id]:{ presentation, flowerConfirmedFor:JSON.stringify(presentation.titles) } } };
  page.render({ ...props, mixcut:{ [f.scheduleId]:confirmed } });
  navigation = component(page.tree, 'StepNavigation');
  assert.equal(navigation.props.available, 2);
  const bench = component(page.tree, 'MixcutProductionWorkbench');
  bench.props.onScriptNavigationBlocked(true); page.render();
  assert.equal(component(page.tree, 'StepNavigation').props.available, 1, 'local workbench changes update the navigation immediately');
  bench.props.onScriptNavigationBlocked(false); page.render();
  const store = component(page.tree, 'MixcutProductionWorkbench').props.draftStore;
  store[f.props.project.id + ':' + f.scheduleId + ':1'] = { run:confirmed };
  component(page.tree, 'StepNavigation').props.onChange(2); page.render();
  assert.equal(component(page.tree, 'StepNavigation').props.current, 1, 'live drafts are checked even before a parent rerender');
});

test('invalid video counts are never rewritten, saved or submitted', async () => {
  for (const [type, limit] of [['数字人口播', 99], ['产品混剪', 50]]) {
    const f = await fixture(type);
    const page = shallow(DailyCreationPage, f.props);
    navigate(page, 0);
    const brief = component(page.tree, 'TaskBriefForm');
    const changes = [], counts = [], submissions = [];
    const form = shallow(brief.type, { ...brief.props, confirmed:false, disabled:false, onNext:undefined,
      onChange:value => changes.push(value), onOutputQuantityChange:value => counts.push(value),
      onSubmit:value => submissions.push(value) });
    const input = () => elements(form.tree, item => item.props.id === 'dc-script-quantity')[0];
    const submit = () => elements(form.tree, item => item.type === 'button' && item.props.type === 'submit')[0];
    assert.equal(input().props.maxLength, undefined);
    for (const value of ['', '0', '-1', '1.5', '100', '1e1', '5条', String(limit + 1)]) {
      input().props.onChange({ target:{ value } }); form.render();
      assert.equal(input().props.value, value);
      assert.equal(input().props['aria-invalid'], true);
      assert.equal(submit().props.disabled, true);
      form.tree.props.onSubmit({ preventDefault() {} });
    }
    assert.deepEqual([changes, counts, submissions], [[], [], []]);
    input().props.onChange({ target:{ value:String(limit) } }); form.render();
    assert.ok(!submit().props.disabled);
    form.tree.props.onSubmit({ preventDefault() {} });
    assert.equal(changes[0].quantity, limit);
    assert.equal(submissions[0].quantity, limit);
    assert.deepEqual(counts, type === '产品混剪' ? [limit] : []);
  }
});

test('task briefs use type-specific draw defaults, validate them and save custom counts', async () => {
  for (const type of ['数字人口播','图文讲解','产品混剪']) {
    const f = type === '图文讲解' ? directGraphicFixture() : await fixture(type);
    const page = shallow(DailyCreationPage,f.props); navigate(page,0);
    const brief = component(page.tree,'TaskBriefForm');
    const submitted = [], changes = [];
    const form = shallow(brief.type,{ ...brief.props, confirmed:false, disabled:false, graphicTemplateId:'template', onNext:undefined,
      onSubmit:value => submitted.push(value),onChange:value => changes.push(value) });
    const input = () => elements(form.tree,item => item.type === 'input' && item.props.id === 'dc-draw-count')[0];
    if (type === '产品混剪') {
      assert.equal(input(), undefined);
      form.tree.props.onSubmit({ preventDefault() {} });
      assert.equal(submitted[0].drawCount, 1);
      continue;
    }
    assert.equal(input().props['aria-label'], type === '图文讲解' ? '每张图版本数' : '每个视频版本数');
    assert.equal(input().props.value, '4');
    assert.equal(input().props.maxLength, undefined);
    assert.equal(input().props.inputMode, 'numeric');
    for (const value of ['', '0', '00', 'abc', '-1', '1.5', '100', '123', '1e1', '4张']) {
      input().props.onChange({ target:{ value } }); form.render();
      assert.equal(input().props['aria-invalid'],true);
      form.tree.props.onSubmit({ preventDefault() {} });
      assert.equal(submitted.length,0);
    }
    assert.equal(changes.length, 0);
    assert.equal(input().props.value, '4张');
    input().props.onChange({ target:{ value:'3' } }); form.render();
    form.tree.props.onSubmit({ preventDefault() {} });
    assert.equal(submitted[0].drawCount,3);
    assert.equal(changes.at(-1).drawCount,3);
    assert.equal(submitted[0].quantity,5,'draws do not multiply the number of input groups');
    const reopened = shallow(brief.type,{ ...brief.props, row:{ ...brief.props.row,drawCount:3 } });
    assert.equal(elements(reopened.tree,item => item.type === 'input' && item.props.id === 'dc-draw-count')[0].props.value,'3');
  }
});

test('editing the oral version count regenerates the same number of scripts only after confirmation', async () => {
  const f = await fixture('数字人口播', 2);
  let nodes = f.nodes;
  const page = shallow(DailyCreationPage, { ...f.props, onConfirm(id, brief) {
    nodes = regenerateDailyTask(nodes, id, brief);
  } });
  navigate(page, 0);
  const brief = component(page.tree, 'TaskBriefForm');
  const form = shallow(brief.type, brief.props);
  const versions = tree => elements(tree, item => item.props.id === 'dc-draw-count')[0];
  assert.equal(versions(form.tree).props.value, '1', 'legacy confirmed tasks retain their original count');
  versions(form.tree).props.onChange({ target: { value: '3' } });
  form.render();
  form.tree.props.onSubmit({ preventDefault() {} });
  page.render();
  assert.equal(nodes, f.nodes);
  component(page.tree, 'DailyResetDialog').props.onConfirm();
  const scripts = productionScriptsForSchedule(nodes, f.scheduleId);
  assert.deepEqual(scripts.map(script => script.production.task.drawCount), [3, 3]);
  const reopened = shallow(DailyCreationPage, { ...f.props, nodes });
  assert.equal(component(reopened.tree, 'OralProductionWorkbench').props.drawCount, 3);
  navigate(reopened, 0);
  const saved = component(reopened.tree, 'TaskBriefForm');
  assert.equal(versions(shallow(saved.type, saved.props).tree).props.value, '3');
});

test('oral output exposes five freely switchable tabs containing exactly four independent slots', async t => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById() { return null; } };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  t.after(() => { globalThis.document = oldDocument; globalThis.window = oldWindow; });
  const f = await fixture('数字人口播',5);
  const job = jobFor(f,Array(5).fill('completed'));
  job.rows = job.rows.flatMap(row => Array.from({ length:4 },(_,index) => ({ ...row,id:row.id + '-' + index,drawIndex:index + 1 })));
  const page = shallow(OralProductionWorkbench,{ scheduleId:f.scheduleId,nodes:f.nodes,oral:{ ...f.run,jobs:[job] },stage:'output',requiredCount:5,drawCount:4 });
  const tabs = () => elements(page.tree,item => item.props.role === 'tab');
  const panels = () => elements(page.tree,item => item.props.role === 'tabpanel');
  assert.equal(tabs().length,5);
  assert.deepEqual(panels().map(panel => elements(panel,item => item.type?.name === 'ResultCard').length),[4,4,4,4,4]);
  assert.equal(panels().filter(panel => !panel.props.hidden).length,1);
  tabs()[3].props.onClick(); page.render();
  assert.equal(panels()[3].props.hidden,false);
  const cards = elements(panels()[3], item => item.type?.name === 'ResultCard');
  assert.ok(cards.every(card => card.props.row.scriptId === job.rows[12].scriptId));
  assert.deepEqual(cards.map(card => {
    const view = shallow(card.type, card.props);
    return elements(view.tree, item => item.props.className === 'oral-output-number')[0].props.children;
  }), [1,2,3,4]);
  assert.equal(tabs()[3].props['aria-selected'],true);
});

test('oral and graphic output footers navigate both directions and retain bulk export on every group', async t => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = { addEventListener() {},removeEventListener() {} };
  globalThis.window = { addEventListener() {},removeEventListener() {} };
  t.after(() => { globalThis.document = oldDocument; globalThis.window = oldWindow; });
  const exits = [], oral = await fixture('数字人口播',3);
  const oralPage = shallow(OralProductionWorkbench,{ scheduleId:oral.scheduleId,nodes:oral.nodes,stage:'output',oral:{ ...oral.run,jobs:[jobFor(oral,Array(3).fill('completed'))] },onPrevious:() => exits.push('oral') });
  const f = directGraphicFixture(3), workbench = shallow(GraphicProductionWorkbench,{ ...f.props,scheduleId:f.scheduleId,run:completedGraphicRun(f),stage:2,onStageChange:stage => exits.push(stage) });
  const stage = component(workbench.tree,'ReviewStage'), page = shallow(stage.type,stage.props);
  const graphicFooter = () => { const child = component(page.tree,'ExportStage'); return shallow(child.type,child.props).tree; };
  for (const { ui, footer, downloadLabel, exit } of [
    { ui:oralPage,footer:() => component(oralPage.tree,'DailyActionBar'),downloadLabel:'下载已通过视频',exit:'oral' },
    { ui:page,footer:graphicFooter,downloadLabel:'下载已通过图片',exit:1 },
  ]) {
    const labels = () => elements(footer(),item => item.type === 'button').map(reviewText);
    const assertGroup = index => {
      assert.equal(elements(ui.tree,item => item.props.role === 'tab')[index].props['aria-selected'],true);
      assert.deepEqual(labels(),[index ? '上一组' : '上一步',...(index < 2 ? ['下一组'] : []),downloadLabel]);
    };
    assertGroup(0);
    for (let index=1;index<3;index++) {
      reviewButton(footer(),'下一组').props.onClick(); ui.render(); assertGroup(index);
    }
    for (let index=1;index>=0;index--) {
      reviewButton(footer(),'上一组').props.onClick(); ui.render(); assertGroup(index);
    }
    assert.equal(exits.length,0,'group navigation stays on the final workflow step');
    elements(ui.tree,item => item.props.role === 'tab')[2].props.onClick(); ui.render(); assertGroup(2);
    elements(ui.tree,item => item.props.role === 'tab')[0].props.onClick(); ui.render(); assertGroup(0);
    reviewButton(footer(),'上一步').props.onClick(); assert.deepEqual(exits.splice(0),[exit]);
  }
});

test('only final generation states show the exact Feishu notification hint for all three types', async () => {
  const oral = await fixture('数字人口播'), graphic = directGraphicFixture(), mixcut = await fixture('产品混剪');
  const examples = [
    { ...oral.props,oral:{ [oral.scheduleId]:{ ...oral.run,jobs:[jobFor(oral,['queued'])] } } },
    { ...graphic.props,graphic:{ [graphic.scheduleId]:completedGraphicRun(graphic,['queued']) } },
    { ...mixcut.props,mixcut:{ [mixcut.scheduleId]:{ jobs:[{ id:'queued',rows:[{ id:'video',status:'queued',progress:0 }] }] } } },
  ];
  for (const props of examples) {
    const page = shallow(DailyCreationPage,props);
    const notice = () => elements(page.tree,item => item.props.className === 'dc-generation-notice');
    assert.equal(notice().length,1);
    assert.equal(component(page.tree,'TaskSummary').props.title,'批量生成中...');
    assert.equal(reviewText(notice()[0]),'预计生成时间较长，将在全部完成后为您推动飞书通知');
    for (const collection of ['oral','graphic','mixcut']) for (const run of Object.values(props[collection] || {})) {
      for (const job of run.jobs || []) for (const row of job.rows) { row.status='completed'; row.result={ src:'/completed.mp4' }; }
      for (const row of Object.values(run.rows || {})) for (const image of row.pages || []) image.status='ready';
    }
    page.render(props); assert.equal(notice().length,0,'completed output removes the waiting hint');
    navigate(page,0); assert.equal(notice().length,0);
  }
});

test('graphic return editing remains available while old renders run, and footer confirmation starts the new snapshots', async () => {
  const f=readySharedFixture(), gates=[deferred(),deferred()], events=[];
  let current=f.props.run;
  const actions={
    commitSharedDraft:(_id,baseline,draft)=>{ current=commitGraphicSharedDraft(current,baseline,draft); },
    confirmSharedContent:(_id,count)=>{ current=snapshotGraphicSharedContent(current,count); return current; },
    generateImages:()=>{ const gate=gates[events.length]; events.push('render'); return gate.promise; },
  };
  const props={ ...f.props,run:current,stage:1,actions };
  const page=shallow(GraphicProductionWorkbench,props);
  workbenchPrimary(page.tree).props.onClick(); await setImmediate(); page.render({ ...props,run:current });
  assert.deepEqual(events,['render']);
  assert.equal(sharedStage(page).props.readOnly,false);
  sharedStage(page).props.actions.editCopy(f.scheduleId,f.rows[0].scriptId,'shared-page',{ title:'新的标题',body:'已核实的图文内容' }); page.render();
  assert.equal(workbenchPrimary(page.tree).props.disabled,false);
  assert.equal(reviewText(workbenchPrimary(page.tree)),'确认并生成图文');
  workbenchPrimary(page.tree).props.onClick(); page.render();
  assert.ok(component(page.tree,'DailyResetDialog'));
  assert.equal(current.sharedContent.pages[0].copy.title,f.rows[0].pages[0].copy.title);
  component(page.tree,'DailyResetDialog').props.onCancel(); page.render();
  assert.equal(reviewText(workbenchPrimary(page.tree)),'下一步');
  sharedStage(page).props.actions.editCopy(f.scheduleId,f.rows[0].scriptId,'shared-page',{ title:'新的标题',body:'已核实的图文内容' }); page.render();
  workbenchPrimary(page.tree).props.onClick(); page.render();
  component(page.tree,'DailyResetDialog').props.onConfirm(); await setImmediate(); page.render({ ...props,run:current });
  assert.deepEqual(events,['render','render'],'an unfinished older render must not lock a new confirmed generation');
  assert.equal(current.sharedContent.pages[0].copy.title,'新的标题');
  gates.forEach(gate=>gate.resolve()); await setImmediate();
});

test('oral return edits are staged until the enabled footer is confirmed and unchanged multi-draw output continues', async t => {
  const oldDocument=globalThis.document,oldWindow=globalThis.window;
  globalThis.document={ addEventListener(){},removeEventListener(){} }; globalThis.window={ addEventListener(){},removeEventListener(){} };
  t.after(()=>{ globalThis.document=oldDocument;globalThis.window=oldWindow; });
  const f=await fixture('数字人口播');
  for (const row of Object.values(f.run.rows)) row.audio={ id:'audio',src:'/audio.mp3',scriptRevision:row.scriptRevision,humanId:row.humanId,voiceId:row.voiceId,check:{ passed:true },approvedAt:'approved' };
  const source=jobFor(f,['queued']); source.rows=Array.from({ length:4 },(_,i)=>({ ...source.rows[0],id:'out-'+i,drawIndex:i+1 }));
  let saved={ ...f.run,humanSelectionInitialized:true,jobs:[source] }; const events=[];
  const props={ scheduleId:f.scheduleId,nodes:f.nodes,oral:saved,drawCount:4,stage:'confirmation',
    onChange:update=>{ events.push('commit');saved=typeof update==='function'?update(saved):update; },
    onViewOutput:()=>events.push('view'),actions:{ start:async()=>events.push('start') } };
  const page=shallow(OralProductionWorkbench,props);
  const footer=()=>elements(component(page.tree,'DailyProgressBar'),item=>item.type==='button' && item.props.className==='dc-primary')[0];
  assert.equal(reviewText(footer()),'下一步');
  footer().props.onClick(); assert.deepEqual(events,['view']); events.length=0;
  const broll=()=>elements(page.tree,item=>item.type?.name==='OralAssetSection' && item.props.kind==='broll')[0];
  const original=broll().props.row, scene={ ...original.assets.broll,name:'修改空镜' };
  broll().props.onChange(run=>updateOralAsset(run,original.scriptId,'broll',scene)); page.render();
  assert.deepEqual(events,[]); assert.equal(component(page.tree,'DailyResetDialog'),undefined);
  assert.equal(reviewText(footer()),'批量生成视频'); assert.equal(footer().props.disabled,false);
  footer().props.onClick(); page.render(); assert.ok(component(page.tree,'DailyResetDialog'));
  component(page.tree,'DailyResetDialog').props.onCancel(); page.render(); assert.equal(reviewText(footer()),'下一步');
  broll().props.onChange(run=>updateOralAsset(run,original.scriptId,'broll',scene)); page.render();
  footer().props.onClick(); page.render();
  saved={ ...saved,jobs:[{ ...source,progress:75 }] }; page.render({ ...props,oral:saved });
  component(page.tree,'DailyResetDialog').props.onConfirm(); await setImmediate(); page.render({ ...props,oral:saved });
  assert.ok(events.includes('start')); assert.equal(saved.rows[original.scriptId].assets.broll.name,'修改空镜');
  assert.equal(saved.jobs[0].progress,75,'confirmation preserves the latest polled output');
});

test('the oral fixed footer saves edited scripts through the original secondary confirmation', async t => {
  const oldDocument=globalThis.document,oldWindow=globalThis.window;
  globalThis.document={ addEventListener(){},removeEventListener(){} };globalThis.window={ addEventListener(){},removeEventListener(){} };
  t.after(()=>{globalThis.document=oldDocument;globalThis.window=oldWindow;});
  const f=await fixture('数字人口播'),events=[];
  const oral={ ...f.run,humanSelectionInitialized:true,jobs:[jobFor(f,['queued'])] };
  const page=shallow(OralProductionWorkbench,{ scheduleId:f.scheduleId,nodes:f.nodes,oral,stage:'confirmation',
    onPrepareScript:async(_id,body)=>{events.push(body);return ()=>events.push('saved');} });
  const body=component(page.tree,'ScriptBody');
  body.props.onEdit(body.props.node.id,body.props.node.content+'\n欢迎到店了解空间体验。');page.render();
  const footer=elements(component(page.tree,'DailyProgressBar'),item=>item.type==='button' && item.props.className==='dc-primary')[0];
  assert.equal(reviewText(footer),'确认并合成口播');assert.equal(footer.props.disabled,false);
  footer.props.onClick();page.render();assert.ok(component(page.tree,'DailyResetDialog'));assert.deepEqual(events,[]);
  component(page.tree,'DailyResetDialog').props.onConfirm();await setImmediate();page.render();
  assert.equal(events.length,2);assert.equal(events[1],'saved');
});

test('missing draw slots show the numbered dark queue preview immediately instead of a waiting placeholder', async t => {
  const oldDocument=globalThis.document,oldWindow=globalThis.window;
  globalThis.document={ addEventListener(){},removeEventListener(){} };globalThis.window={ addEventListener(){},removeEventListener(){} };
  t.after(()=>{ globalThis.document=oldDocument;globalThis.window=oldWindow; });
  const f=await fixture('数字人口播');
  const page=shallow(OralProductionWorkbench,{ scheduleId:f.scheduleId,nodes:f.nodes,oral:{ ...f.run,humanSelectionInitialized:true },stage:'output',drawCount:4 });
  const slots=elements(page.tree,item=>item.type?.name==='DrawPlaceholder');assert.equal(slots.length,4);
  for (const [index,slot] of slots.entries()) {
    const card=slot.type(slot.props);assert.equal(card.props['data-state'],'generating');assert.equal(card.props['aria-busy'],'true');
    const number=elements(card,item=>item.props.className==='oral-output-number')[0];assert.equal(reviewText(number),String(index+1));
    const state=component(card,'VideoGenerationState');assert.equal(state.props.queued,true);assert.equal(state.props.progress,0);
    assert.equal(elements(card,item=>item.props.className==='oral-output-check').length,0);
    assert.match(reviewText(state.type(state.props)),/排队中0%/u);assert.doesNotMatch(reviewText(card),/待生成/u);
  }
});

test('canvas shows a loading indicator only while waiting for the first daily tasks', () => {
  const props = { variant: 'canvas', date: day, loading: true };
  const list = shallow(DailyCreationList, props);
  const indicator = () => elements(list.tree, item => item.props.role === 'status')[0];
  assert.equal(reviewText(indicator()), '正在加载每日任务…');
  assert.equal(elements(indicator(), item => item.props.className === 'dc-spinner').length, 1);
  list.render({ ...props, rows: [{ id: '1', theme: '已有任务', contentType: '图文讲解' }] });
  assert.equal(indicator(), undefined);
  assert.equal(reviewText(list.tree), '已有任务');
  list.render({ ...props, loading: false });
  assert.equal(reviewText(indicator()), '暂无内容');
  assert.equal(elements(indicator(), item => item.props.className === 'dc-spinner').length, 0);
});

test('canvas cards use type icons without visible labels and open the selected row on its calendar date', () => {
  const rows = ['产品混剪', '图文讲解', '数字人讲车', '视频混剪', '数字人口播'].map((contentType, i) => ({ id: String(i), theme: '任务' + i, contentType, date: day }));
  let opened;
  const { tree } = shallow(DailyCreationList, { variant: 'canvas', rows, date: day, onOpen: (...args) => { opened = args; } });
  const groups = tree.props.children.flat().filter(child => child?.props?.className === 'canvas-daily-row');
  assert.deepEqual(groups.map(group => group.props.children.length), [3, 2]);
  const cards = groups.flatMap(group => group.props.children).filter(child => child?.type === 'button');
  assert.equal(cards.length, rows.length);
  assert.deepEqual(cards.map(card => card.props.children[0].type.displayName), ['Film', 'Image', 'UserRound', 'Film', 'UserRound']);
  assert.equal(cards[0].props['aria-label'], '视频混剪 · 任务0');
  assert.deepEqual(cards.map(card => card.props.children.filter(item => item.type === 'span' && typeof item.props.children === 'string')
    .map(item => item.props.children)), rows.map(row => [row.theme]));
  cards[1].props.onClick();
  assert.deepEqual(opened, [rows[1], day]);
});

test('first step omits previous action and returns directly to canvas for all daily task types', async () => {
  for (const f of [await fixture('数字人口播', 2), directGraphicFixture(), await fixture('产品混剪')]) {
    let returned = false;
    const page = shallow(DailyCreationPage, { ...f.props, onBack: () => { returned = true; } });
    navigate(page, 0);
    const brief = component(page.tree, 'TaskBriefForm');
    for (const confirmed of [false, true]) {
      const form = shallow(brief.type, { ...brief.props, confirmed });
      const buttons = elements(form.tree, item => item.type === 'button');
      assert.ok(buttons.some(item => item.props.className?.includes('dc-primary')));
      assert.ok(buttons.every(item => !item.props.children?.includes('上一步')));
    }
    elements(page.tree, item => item.props.className === 'dc-back')[0].props.onClick();
    assert.equal(returned, true);
  }
});

test('the task form heading names the production type while the first step remains 编辑任务', async () => {
  for (const [type, title] of [['图文讲解', '图文讲解'], ['产品混剪', '视频混剪']]) {
    const f = await fixture(type);
    const page = shallow(DailyCreationPage, { ...f.props, nodes: [] });
    assert.equal(component(page.tree, 'TaskSummary').props.title, title);
    const nav = component(page.tree, 'StepNavigation');
    assert.equal(nav.props.current, 0);
    assert.equal(elements(nav.type(nav.props), item => item.type === 'button')[0].props.children[1], '编辑任务');
  }
});
