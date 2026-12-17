import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { ensureDailyTask, confirmProductionTasks, productionScriptsForSchedule } from './im-canvas-production-workflow.js';

// Exercise the real component callbacks without a browser or rendering media.
const require = createRequire(import.meta.url);
const reactPath = require.resolve('react');
const directory = await mkdtemp(join(tmpdir(), 'mixcut-workbench-'));
const output = join(directory, 'ui.cjs');
const built = await build({ stdin: { contents: `export {MixcutProductionWorkbench} from './im-canvas-production-mixcut.jsx';
  export {setHarness} from 'react';`, resolveDir: fileURLToPath(new URL('.', import.meta.url)) },
  bundle: true, platform: 'node', format: 'cjs', write: false, outfile: output,
  plugins: [{ name: 'shallow-hooks', setup(builder) {
    builder.onResolve({ filter: /^react-dom$/ }, () => ({ path:'react-dom', namespace:'test-portals' }));
    builder.onLoad({ filter: /.*/, namespace:'test-portals' }, () => ({ contents:'export const createPortal = children => children;' }));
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
      export const useId = () => harness.useRef('mixcut-id-' + harness.nextId()).current;
    ` }));
  } }] });
await writeFile(output, built.outputFiles[0].contents);
const { MixcutProductionWorkbench, setHarness } = require(output);
after(() => rm(directory, { recursive: true, force: true }));

function shallow(Component, initialProps) {
  const slots = []; let cursor, dirty, queued, tree, props = initialProps, id = 0;
  const hooks = {
    nextId: () => ++id,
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
      assert.ok(++count < 10, 'component state should settle');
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
const groupPanels = tree => elements(tree, item => item.props.role === 'tabpanel' && !item.props.hidden);
const text = tree => Array.isArray(tree) ? tree.map(text).join('') : tree?.props ? text(tree.props.children) : typeof tree === 'string' || typeof tree === 'number' ? String(tree) : '';
const childPage = (props, name) => {
  const workbench = shallow(MixcutProductionWorkbench, { scheduleId: 'schedule', projectId: 'project', headerTarget:{}, ...props });
  const child = component(workbench.tree, name);
  return { workbench, child, page: shallow(child.type, child.props) };
};

function scriptFixture() {
  const row = { id: 'mixcut-task', date: '2026-12-10', contentType: '视频混剪', quantity: 8, theme: 'LS8 空间体验', sellingPoints: '座舱细节' };
  const initial = ensureDailyTask({}, { row });
  const nodes = confirmProductionTasks(initial.state.nodes, initial.runId);
  const original = productionScriptsForSchedule(nodes, initial.runId)[0];
  const script = { ...original, production: { ...original.production, status: 'ready' }, content: '镜头1｜开头\n旁白：欢迎了解 LS8。\n\n镜头2｜座舱\n旁白：看看舒适的座舱。\n\n镜头3｜结尾\n旁白：欢迎到店体验。' };
  return { scheduleId: initial.runId, nodes: nodes.map(node => node.id === script.id ? script : node), script };
}

function materialFixture(count = 1) {
  const shots = ['开头镜头', '座舱镜头', '结尾镜头'].map((label, index) => ({ id: 'shot-' + (index + 1), shotId: 'shot-' + (index + 1), label, duration: 3 }));
  const variants = Array.from({ length: count }, (_, index) => index + 1).map(sequence => ({ variantId: 'variant-' + sequence, sequence,
    materials: shots.map(shot => ({ assetId: 'asset-' + sequence + '-' + shot.id, shotId: shot.id, src: '/group-' + sequence + '-' + shot.id + '.mp4', name: shot.label + sequence, duration: 6 })) }));
  const plan = { ready: true, shots, variants, shortages: [], candidates: shots.map(shot => ({ shotId: shot.id,
    assets: variants.flatMap(variant => variant.materials.filter(material => material.shotId === shot.id)) })) };
  return { plan, variants, shots };
}

function middleFixture() {
  const shots = ['开头镜头', '座舱镜头', '座椅镜头', '储物镜头', '结尾镜头'].map((label, index) => ({ id: 'shot-' + (index + 1), shotId: 'shot-' + (index + 1), label, duration: 3 }));
  const variants = [1, 2].map(sequence => ({ variantId: 'variant-' + sequence, sequence,
    materials: shots.map(shot => ({ assetId: 'asset-' + sequence + '-' + shot.id, shotId: shot.id, src: '/group-' + sequence + '-' + shot.id + '.mp4', name: shot.label + sequence, duration: 6 })) }));
  const alternatives = [1, 2].map(index => ({ assetId: 'alternative-' + index, src: '/alternative-' + index + '.mp4', name: '备用视频' + index, duration: 6 }));
  const middleAssets = [...variants.flatMap(variant => variant.materials.slice(1, -1)), ...alternatives];
  const plan = { ready: true, shots, variants, shortages: [], candidates: shots.map((shot, index) => ({ shotId: shot.id,
    assets: index === 0 || index === shots.length - 1 ? variants.map(variant => variant.materials[index]) : middleAssets })) };
  const materialCollections = Object.fromEntries(variants.map(variant => [variant.variantId, Object.fromEntries(shots.map((shot, index) => [shot.id,
    index === 0 || index === shots.length - 1 ? [variant.materials[index].assetId] : [...variant.materials.slice(1, -1).map(asset => asset.assetId), ...alternatives.map(asset => asset.assetId)],
  ]))]));
  return { plan, variants, shots, alternatives, run: { count: 2, plan, materialCollections } };
}

const gallery = (tree, section) => elements(tree, item => item.props.className?.includes('mixcut-section-gallery') && item.props['data-section'] === section)[0];
const galleryCards = (tree, section) => elements(gallery(tree, section), item => item.type?.name === 'MixcutMaterialCard');
const primary = tree => elements(tree, item => item.type === 'button' && item.props.className === 'dc-primary')[0];
const previous = tree => elements(tree, item => item.type === 'button' && text(item) === '上一步')[0];

function liveMaterialPage(initialRun, actions = {}, extraProps = {}) {
  let saved = initialRun;
  const writes = [];
  const props = { scheduleId: 'schedule', projectId: 'project', stage: 2, actions, ...extraProps,
    onChange: update => { writes.push(update); saved = update(saved); } };
  const workbench = shallow(MixcutProductionWorkbench, { ...props, mixcut: saved });
  const child = component(workbench.tree, 'MaterialPage');
  const page = shallow(child.type, child.props);
  const sync = () => {
    workbench.render({ ...props, mixcut: saved });
    page.render(component(workbench.tree, 'MaterialPage').props);
  };
  return { page, sync, writes, get saved() { return saved; }, setRun: value => { saved = value; } };
}

function liveOutputPage(initialRun, actions = {}, extraProps = {}) {
  let saved = initialRun;
  const writes = [];
  const props = { scheduleId: 'schedule', projectId: 'project', stage: 3, actions, headerTarget:{}, ...extraProps,
    onChange: update => { writes.push(update); saved = update(saved); } };
  const workbench = shallow(MixcutProductionWorkbench, { ...props, mixcut: saved });
  const child = component(workbench.tree, 'OutputPage');
  const page = shallow(child.type, child.props);
  const sync = () => {
    workbench.render({ ...props, mixcut: saved });
    page.render(component(workbench.tree, 'OutputPage').props);
  };
  return { page, sync, writes, get saved() { return saved; }, setRun: value => { saved = value; } };
}

const outputCards = tree => elements(tree, item => item.type === 'article' && item.props.className?.includes('mixcut-result'));
const checkbox = (tree, label) => elements(tree, item => item.type === 'input' && item.props['aria-label'] === label)[0];
const selectLastOutputGroup = h => {
  const tabs = elements(h.page.tree, item => item.props.role === 'tab');
  tabs.at(-1)?.props.onClick(); h.sync();
};
const downloadSelected = tree => elements(component(tree, 'DailyActionBar'), item => item.type === 'button' && /^(下载已通过视频及封面|正在打包…)$/.test(text(item)))[0];

function replacementPlan(plan, input) {
  const next = structuredClone(plan);
  for (const replacement of input.replacements || [input]) {
    const variant = next.variants.find(item => item.variantId === replacement.variantId);
    const index = variant.materials.findIndex(item => item.shotId === replacement.shotId);
    const candidate = next.candidates.find(item => item.shotId === replacement.shotId).assets.find(item => item.assetId === replacement.assetId);
    variant.materials[index] = { ...candidate, shotId: replacement.shotId, shotDuration: next.shots.find(shot => shot.id === replacement.shotId).duration };
  }
  return next;
}

function dragTransfer() {
  const values = new Map();
  return { setData: (kind, value) => values.set(kind, value), getData: kind => values.get(kind) };
}

async function dragCard(source, destination, pointer = {}) {
  const dataTransfer = dragTransfer();
  source.props.onDragStart({ dataTransfer, preventDefault() {} });
  let allowed = false;
  destination.props.onDragOver({ ...pointer, dataTransfer, preventDefault: () => { allowed = true; } });
  assert.equal(allowed, true);
  await destination.props.onDrop({ ...pointer, dataTransfer, preventDefault() {} });
  source.props.onDragEnd();
}

test('one script has no selector and an independent, described material group count', async () => {
  const f = scriptFixture(), generated = [];
  let saved = {};
  const { child, page } = childPage({ ...f, scripts: [f.script], onChange: update => { saved = update(saved); },
    onGenerateScript: id => generated.push(id) }, 'CopyPage');
  assert.equal(child.props.selected.id, f.script.id);
  assert.equal(elements(page.tree, item => item.type === 'select' && item.props.id === 'mixcut-script').length, 0);
  assert.equal(elements(page.tree, item => item.type?.name === 'Panel' && item.props.title === '固定文案').length, 1);
  assert.equal(elements(page.tree, item => item.props['aria-label'] === '素材组数').length, 0);
  assert.equal(elements(page.tree, item => item.props.className === 'mixcut-template-choice').length, 0);
  assert.equal(saved.scriptId, f.script.id);
  await elements(page.tree, item => item.type === 'button' && text(item) === '重新生成')[0].props.onClick();
  assert.deepEqual(generated, [f.script.id]);
});

test('a missing saved script is repaired while an embedded single draft remains usable', () => {
  const f = scriptFixture();
  let saved = { scriptId: 'removed-script', presentation: { titles: ['LS8'], notes: {} }, subtitles: '已移除脚本的旧字幕' };
  const workbench = shallow(MixcutProductionWorkbench, { ...f, mixcut: saved, onChange: update => { saved = update(saved); } });
  assert.equal(component(workbench.tree, 'CopyPage').props.selected, f.script);
  assert.equal(saved.scriptId, f.script.id);
  assert.ok(saved.subtitles.includes('欢迎了解 LS8。'));
  assert.equal(saved.subtitlesSource, 'script');
  const embedded = childPage({ nodes: [], scripts: [f.script], readOnly: true }, 'CopyPage');
  assert.equal(embedded.child.props.selected, f.script);
  assert.equal(elements(embedded.page.tree, item => item.props['aria-label'] === '素材组数').length, 0);
  const invalid = childPage({ scripts: [f.script], mixcut: { count: 0 }, readOnly: true }, 'CopyPage');
  assert.equal(elements(invalid.page.tree, item => item.props['aria-label'] === '素材组数').length, 0);
});

test('the parent pinned single draft takes precedence over other legacy candidates', () => {
  const f = scriptFixture(), id = f.script.id + '-legacy-2';
  const draft = { ...f.script, id, content: '用户正在编辑的第二份脚本。', production: {
    ...f.script.production, scriptId: id, task: { ...f.script.production.task, sequence: 2 },
  } };
  const nodes = f.nodes.map(node => node.id !== f.scheduleId ? node : { ...node, production: {
    ...node.production, rows: node.production.rows.map(row => ({ ...row, quantity: 3 })),
  } });
  const { child } = childPage({ ...f, nodes: [...nodes, draft], scripts: [draft], readOnly: true }, 'CopyPage');
  assert.equal(child.props.selected, draft);
});

function scriptGroupsFixture(count = 3, readOnly = false, confirmed = true) {
  const f = scriptFixture();
  const scripts = Array.from({ length: count }, (_, index) => ({ ...f.script, id: 'script-' + (index + 1),
    content: f.script.content.replace('欢迎了解 LS8。', '第' + (index + 1) + '组，欢迎了解 LS8。').replace('看看舒适的座舱。', '一家人的舒适出行，离不开宽敞的座舱空间与实用的储物设计。一起走近车辆，体验座椅、空间、配置及更多产品细节，欢迎预约到店了解适合自己的出行方式，让全家人的每一次出发都更从容。'),
    production: { ...f.script.production, task: { ...f.script.production.task, sequence: index + 1 } } }));
  let saved = { sharedMaterials: true, count, scriptId: scripts[0].id, presentation: { titles: ['共享默认花字'], notes: {} },
    scriptCopies: Object.fromEntries(scripts.map((script, index) => [script.id, { ...(confirmed && { flowerConfirmedFor:JSON.stringify(['花字 ' + (index + 1)]) }), presentation: { titles: ['花字 ' + (index + 1)], notes: { left: '备注 ' + (index + 1) } } }])) };
  const writes = [];
  const props = { ...f, scripts, stage: 1, readOnly, onChange: update => { writes.push(update); saved = update(saved); } };
  const ui = shallow(MixcutProductionWorkbench, { ...props, mixcut: saved });
  const sync = () => ui.render({ ...props, mixcut: saved });
  return { ui, sync, scripts, writes, get saved() { return saved; } };
}

test('material matching exposes a tab for each script group and retains replacement controls', () => {
  const f = materialFixture(3);
  const h = liveMaterialPage({ scriptGroupsEnabled: true, count: 3, plan: f.plan });
  assert.equal(elements(h.page.tree, item => item.props.role === 'tab').length, 3);
  assert.equal(elements(h.page.tree, item => item.props.role === 'tablist').length, 1);
  assert.equal(elements(h.page.tree, item => item.type?.name === 'MixcutSequencePreview').length, 1);
  assert.deepEqual(component(h.page.tree, 'MixcutSequencePreview').props.materials, f.variants[0].materials);
  assert.ok(text(h.page.tree).includes('第 1 组：已选 ' + f.variants[0].materials.length + ' 段视频'));
  assert.equal(text(primary(h.page.tree)), '查看下一组');
});

test('script group tabs switch prefilled narration, titles and notes and retain a single panel', () => {
  const h = scriptGroupsFixture();
  assert.deepEqual(elements(h.ui.tree, item => item.props.role === 'tab').map(text), ['第 1 组', '第 2 组', '第 3 组']);
  for (const [index, script] of h.scripts.entries()) {
    elements(h.ui.tree, item => item.props.role === 'tab')[index].props.onClick(); h.sync();
    const copy = component(h.ui.tree, 'CopyPage');
    assert.equal(copy.props.selected.id, script.id);
    assert.equal(copy.props.presentation.titles[0], '花字 ' + (index + 1));
    assert.equal(copy.props.presentation.notes.left, '备注 ' + (index + 1));
    const page = shallow(copy.type, copy.props);
    assert.equal(elements(page.tree, item => item.type === 'textarea' && item.props.id?.startsWith('mixcut-narration-')).length, 3);
    assert.ok(text(groupPanels(h.ui.tree)[0]).includes(''));
    assert.equal(groupPanels(h.ui.tree).length, 1);
  }
  assert.equal(h.saved.previewScriptId, 'script-3');
});

test('fifty script groups support arrow keys, Home and End with one selected keyboard tab', () => {
  const h = scriptGroupsFixture(50);
  assert.equal(elements(h.ui.tree, item => item.props.role === 'tablist')[0].props['aria-label'], '脚本组');
  const press = (from, key, expected) => {
    const tabs = elements(h.ui.tree, item => item.props.role === 'tab');
    const focused = [];
    const domTabs = tabs.map((tab, index) => ({ focus: () => focused.push(index + 1), scrollIntoView() {} }));
    const parentElement = { querySelectorAll: () => domTabs };
    domTabs.forEach(tab => { tab.parentElement = parentElement; });
    tabs[from - 1].props.onKeyDown({ key, currentTarget: domTabs[from - 1], preventDefault() {} }); h.sync();
    const nextTabs = elements(h.ui.tree, item => item.props.role === 'tab');
    assert.deepEqual(focused, [expected]);
    assert.equal(nextTabs.filter(tab => tab.props.tabIndex === 0).length, 1);
    assert.equal(nextTabs[expected - 1].props['aria-selected'], true);
    assert.equal(component(h.ui.tree, 'CopyPage').props.selected.id, 'script-' + expected);
  };
  press(1, 'ArrowRight', 2); press(2, 'End', 50); press(50, 'ArrowRight', 1);
  press(1, 'ArrowLeft', 50); press(50, 'Home', 1);
});

test('read-only viewers can switch script groups without changing saved content', () => {
  const h = scriptGroupsFixture(3, true), before = JSON.stringify(h.saved);
  elements(h.ui.tree, item => item.props.role === 'tab')[2].props.onClick(); h.sync();
  assert.equal(component(h.ui.tree, 'CopyPage').props.selected.id, 'script-3');
  assert.equal(JSON.stringify(h.saved), before);
  assert.deepEqual(h.writes, []);
});

test('material matching without a plan keeps its empty sections and does not invent group tabs', () => {
  const { page } = childPage({ stage: 2 }, 'MaterialPage');
  assert.equal(elements(page.tree, item => item.props.role === 'tablist').length, 0);
  assert.equal(elements(page.tree, item => item.props.role === 'tab').length, 0);
  assert.ok(text(page.tree).includes('此段暂无脚本片段'));
  assert.equal(component(page.tree, 'MixcutSequencePreview').props.materials, undefined);
});

test('a missing shared clip prevents the entire script batch from starting', () => {
  const f = materialFixture();
  const h = liveMaterialPage({ sharedMaterials: true, count: 3, plan: f.plan, materialCollections: { 'variant-1': { 'shot-2': [] } } });
  assert.ok(elements(h.page.tree, item => item.props.role === 'alert').map(text).some(message => message.includes('缺少视频素材')));
  assert.equal(text(primary(h.page.tree)), '批量混剪出片');
  assert.equal(primary(h.page.tree).props.disabled, true);
});

test('three middle shots share one deduplicated gallery and add button, while preview keeps script order', () => {
  const f = middleFixture();
  const h = liveMaterialPage(f.run);
  assert.equal(elements(h.page.tree, item => item.props.className?.includes('mixcut-section-gallery')).length, 3);
  const middle = gallery(h.page.tree, 1), cards = galleryCards(h.page.tree, 1);
  assert.equal(elements(middle, item => item.type === 'button' && item.props['aria-label'] === '添加视频素材：中段').length, 1);
  assert.equal(cards.length, 5);
  assert.equal(new Set(cards.map(card => card.props.asset.assetId)).size, 5);
  assert.deepEqual(cards.map(card => card.props.asset.assetId), ['asset-1-shot-2', 'asset-1-shot-3', 'asset-1-shot-4', 'alternative-1', 'alternative-2']);
  const preview = component(h.page.tree, 'MixcutSequencePreview');
  assert.deepEqual(preview.props.shots.map(shot => shot.id), ['shot-1', 'shot-2', 'shot-3', 'shot-4', 'shot-5']);
  assert.deepEqual(preview.props.materials, f.variants[0].materials);
  const card = shallow(cards[0].type, cards[0].props);
  assert.equal(elements(card.tree, item => item.type === 'small').length, 0);
  assert.equal(text(elements(card.tree, item => item.props.className === 'mixcut-material-duration')[0]), '00:06');
});

test('clicking used middle assets changes only the single active preview and removing candidates stays in its group', async () => {
  const f = middleFixture(), calls = [];
  const h = liveMaterialPage({ ...f.run, previewVariantId: 'variant-1' }, { replace: (...args) => calls.push(args) });
  const chosen = galleryCards(h.page.tree, 1).find(card => card.props.asset.assetId === 'asset-1-shot-4');
  await chosen.props.onSelect(); h.sync();
  assert.deepEqual(calls, []);
  const allCards = elements(h.page.tree, item => item.type?.name === 'MixcutMaterialCard');
  assert.deepEqual(allCards.filter(card => card.props.selected).map(card => card.props.asset.assetId), ['asset-1-shot-4']);
  assert.equal(component(h.page.tree, 'MixcutSequencePreview').props.activeShotId, 'shot-4');
  const otherGroup = structuredClone(h.saved.materialCollections['variant-2']);
  const opening = h.saved.materialCollections['variant-1']['shot-1'], ending = h.saved.materialCollections['variant-1']['shot-5'];
  galleryCards(h.page.tree, 1).find(card => card.props.asset.assetId === 'alternative-1').props.onRemove(); h.sync();
  for (const shotId of ['shot-2', 'shot-3', 'shot-4']) assert.ok(!h.saved.materialCollections['variant-1'][shotId].includes('alternative-1'));
  assert.deepEqual(h.saved.materialCollections['variant-2'], otherGroup);
  assert.equal(h.saved.materialCollections['variant-1']['shot-1'], opening);
  assert.equal(h.saved.materialCollections['variant-1']['shot-5'], ending);
  assert.equal(h.saved.plan, f.plan);
});

test('unused middle assets fill a compatible missing shot before active or first middle slots', async () => {
  for (const scenario of [{ active: 'shot-4', missing: 'shot-3', target: 'shot-3' }, { active: 'shot-4', target: 'shot-4' }, { target: 'shot-2' }]) {
    const f = middleFixture(), calls = [];
    if (scenario.missing) f.run.materialCollections['variant-1'][scenario.missing] = f.run.materialCollections['variant-1'][scenario.missing].filter(id => id !== 'asset-1-' + scenario.missing);
    const h = liveMaterialPage(f.run, { replace: (...args) => calls.push(args) });
    if (scenario.active) {
      await galleryCards(h.page.tree, 1).find(card => card.props.asset.assetId === 'asset-1-' + scenario.active).props.onSelect(); h.sync();
    }
    await galleryCards(h.page.tree, 1).find(card => card.props.asset.assetId === 'alternative-1').props.onSelect();
    assert.deepEqual(calls, [['schedule', { variantId: 'variant-1', shotId: scenario.target, assetId: 'alternative-1' }]]);
  }
});

test('read-only users can preview a middle candidate without changing material assignments', async () => {
  const f = middleFixture(), calls = [];
  const h = liveMaterialPage(f.run, { replace: (...args) => calls.push(args) }, { readOnly: true });
  await galleryCards(h.page.tree, 1).find(card => card.props.asset.assetId === 'alternative-1').props.onSelect(); h.sync();
  const preview = component(h.page.tree, 'MixcutSequencePreview');
  assert.equal(preview.props.activeShotId, 'shot-2');
  assert.equal(preview.props.materials.find(asset => asset.shotId === 'shot-2').assetId, 'alternative-1');
  assert.deepEqual(elements(h.page.tree, item => item.type?.name === 'MixcutMaterialCard' && item.props.selected).map(card => card.props.asset.assetId), ['alternative-1']);
  assert.deepEqual(calls, []);
  assert.equal(h.writes.length, 0);
  assert.equal(h.saved.plan.variants[0].materials[1].assetId, 'asset-1-shot-2');
});

test('dragging middle materials saves a batch replacement whose shot order matches the reordered gallery', async () => {
  const f = middleFixture(), calls = [];
  const orders = { 'variant-1': { 0: ['asset-1-shot-1'], 2: ['asset-1-shot-5'] }, 'variant-2': { 1: ['asset-2-shot-4', 'asset-2-shot-2', 'asset-2-shot-3'] } };
  let h;
  h = liveMaterialPage({ ...f.run, materialOrders: orders }, { replace: async (scheduleId, input) => {
    calls.push([scheduleId, input]);
    const result = replacementPlan(h.saved.plan, input);
    h.setRun({ ...h.saved, plan: result });
    return result;
  } });
  const cards = galleryCards(h.page.tree, 1);
  await dragCard(cards[2], cards[0]); h.sync();
  assert.deepEqual(calls, [['schedule', { replacements: [
    { variantId: 'variant-1', shotId: 'shot-2', assetId: 'asset-1-shot-4' },
    { variantId: 'variant-1', shotId: 'shot-3', assetId: 'asset-1-shot-2' },
    { variantId: 'variant-1', shotId: 'shot-4', assetId: 'asset-1-shot-3' },
  ] }]]);
  const expected = ['asset-1-shot-4', 'asset-1-shot-2', 'asset-1-shot-3', 'alternative-1', 'alternative-2'];
  assert.deepEqual(h.saved.materialOrders['variant-1'][1], expected);
  assert.deepEqual(galleryCards(h.page.tree, 1).map(card => card.props.asset.assetId), expected);
  const preview = component(h.page.tree, 'MixcutSequencePreview').props;
  assert.deepEqual(preview.shots.map(shot => preview.materials.find(asset => asset.shotId === shot.id).assetId), ['asset-1-shot-1', ...expected.slice(0, 3), 'asset-1-shot-5']);
  assert.deepEqual(h.saved.plan.variants[1], f.variants[1]);
  assert.deepEqual(h.saved.materialOrders['variant-2'], orders['variant-2']);
  assert.deepEqual(h.saved.materialOrders['variant-1'][0], orders['variant-1'][0]);
  assert.deepEqual(h.saved.materialOrders['variant-1'][2], orders['variant-1'][2]);
});

test('failed drag reordering preserves plan and gallery order and reports the failure', async () => {
  const f = middleFixture();
  const initialOrders = { 'variant-1': { 1: ['asset-1-shot-2', 'asset-1-shot-3', 'asset-1-shot-4', 'alternative-1', 'alternative-2'] } };
  const h = liveMaterialPage({ ...f.run, materialOrders: initialOrders }, { replace: async () => { throw Error('排序保存失败，请重试。'); } });
  const cards = galleryCards(h.page.tree, 1);
  await dragCard(cards[2], cards[0]); h.sync();
  assert.equal(h.saved.plan, f.plan);
  assert.equal(h.saved.materialOrders, initialOrders);
  assert.deepEqual(galleryCards(h.page.tree, 1).map(card => card.props.asset.assetId), initialOrders['variant-1'][1]);
  assert.ok(elements(h.page.tree, item => item.props.role === 'alert').some(alert => text(alert).includes('排序保存失败')));
});

test('keyboard sorting candidates saves the list without replacing unchanged selected materials', async () => {
  const f = middleFixture(), calls = [];
  const h = liveMaterialPage(f.run, { replace: (...args) => calls.push(args) });
  await galleryCards(h.page.tree, 1).find(card => card.props.asset.assetId === 'alternative-2').props.onMove(-1); h.sync();
  assert.deepEqual(calls, []);
  assert.deepEqual(h.saved.materialOrders['variant-1'][1], ['asset-1-shot-2', 'asset-1-shot-3', 'asset-1-shot-4', 'alternative-2', 'alternative-1']);
  assert.equal(h.saved.plan, f.plan);
  assert.ok(text(h.page.tree).includes('备用视频2已移至第 4 位'));
});

test('incomplete material groups can save gallery order while output stays blocked', async () => {
  const f = middleFixture(), calls = [];
  f.run.materialCollections['variant-1']['shot-3'] = [];
  const h = liveMaterialPage(f.run, { replace: (...args) => calls.push(args) });
  const cards = galleryCards(h.page.tree, 1);
  await dragCard(cards.find(card => card.props.asset.assetId === 'asset-1-shot-4'), cards[0]); h.sync();
  assert.deepEqual(calls, []);
  assert.equal(h.saved.materialOrders['variant-1'][1][0], 'asset-1-shot-4');
  assert.equal(primary(h.page.tree).props.disabled, false);
  assert.equal(text(primary(h.page.tree)), '查看下一组');
  primary(h.page.tree).props.onClick(); h.sync();
  assert.equal(text(primary(h.page.tree)), '批量混剪出片');
  assert.equal(primary(h.page.tree).props.disabled, true);
  assert.equal(elements(h.page.tree, item => item.props.role === 'tab').length, 2);
});

test('editing and navigating script groups retains independent copies without changing the primary script', () => {
  const h = scriptGroupsFixture();
  component(h.ui.tree, 'CopyPage').props.setPresentation({ titles: ['编辑后的第一组'] }); h.sync();
  component(h.ui.tree, 'CopyPage').props.change({ flowerConfirmedFor:JSON.stringify(['编辑后的第一组']) }, false); h.sync();
  elements(h.ui.tree, item => item.props.role === 'tab')[1].props.onClick(); h.sync();
  assert.equal(component(h.ui.tree, 'CopyPage').props.presentation.titles[0], '花字 2');
  component(h.ui.tree, 'CopyPage').props.setPresentation({ notes: { left: '第二组备注', right: '' } }); h.sync();
  elements(h.ui.tree, item => item.props.role === 'tab')[0].props.onClick(); h.sync();
  assert.equal(component(h.ui.tree, 'CopyPage').props.presentation.titles[0], '编辑后的第一组');
  assert.equal(h.saved.scriptCopies['script-2'].presentation.notes.left, '第二组备注');
  assert.equal(h.saved.scriptId, 'script-1');
});

test('material drag uses the pointer half for precise before and after insertion in either direction', async () => {
  for (const { source, target, clientX, expected } of [
    { source: 0, target: 2, clientX: 125, expected: [1, 0, 2, 3, 4] },
    { source: 0, target: 2, clientX: 175, expected: [1, 2, 0, 3, 4] },
    { source: 2, target: 0, clientX: 125, expected: [2, 0, 1, 3, 4] },
    { source: 2, target: 0, clientX: 175, expected: [0, 2, 1, 3, 4] },
  ]) {
    const f = middleFixture();
    let h;
    h = liveMaterialPage(f.run, { replace: async (scheduleId, input) => {
      assert.equal(scheduleId, 'schedule');
      const result = replacementPlan(h.saved.plan, input);
      h.setRun({ ...h.saved, plan: result });
      return result;
    } });
    const cards = galleryCards(h.page.tree, 1), originalIds = cards.map(card => card.props.asset.assetId);
    await dragCard(cards[source], cards[target], { clientX,
      currentTarget: { getBoundingClientRect: () => ({ left: 100, right: 200 }) } });
    h.sync();
    const ordered = expected.map(index => originalIds[index]);
    assert.deepEqual(h.saved.materialOrders['variant-1'][1], ordered);
    assert.deepEqual(galleryCards(h.page.tree, 1).map(card => card.props.asset.assetId), ordered);
    assert.deepEqual(h.saved.plan.variants[0].materials.slice(1, -1).map(asset => asset.assetId), ordered.slice(0, 3));
  }
});

test('material drag feedback tracks the source and insertion edge and clears on leaving or cancelling', () => {
  const h = liveMaterialPage(middleFixture().run), dataTransfer = dragTransfer();
  const beforePreview = component(h.page.tree, 'MixcutSequencePreview').props.activeShotId;
  const sourceId = galleryCards(h.page.tree, 1)[4].props.asset.assetId;
  galleryCards(h.page.tree, 1)[4].props.onDragStart({ dataTransfer }); h.sync();
  assert.equal(dataTransfer.effectAllowed, 'move');
  assert.equal(dataTransfer.getData('text/plain'), sourceId);
  assert.deepEqual(galleryCards(h.page.tree, 1).filter(card => card.props.dragging).map(card => card.props.asset.assetId), [sourceId]);
  assert.ok(elements(h.page.tree, item => item.props.role === 'tab').every(tab => tab.props.disabled));
  const targetId = galleryCards(h.page.tree, 1)[0].props.asset.assetId;
  const hover = () => {
    let prevented = false;
    galleryCards(h.page.tree, 1)[0].props.onDragOver({ dataTransfer, clientX: 25,
      currentTarget: { getBoundingClientRect: () => ({ left: 0, right: 100 }) }, preventDefault: () => { prevented = true; } });
    h.sync();
    assert.equal(prevented, true);
    assert.equal(dataTransfer.dropEffect, 'move');
    assert.deepEqual(galleryCards(h.page.tree, 1).filter(card => card.props.dropPosition).map(card =>
      [card.props.asset.assetId, card.props.dropPosition]), [[targetId, 'before']]);
  };
  hover();
  let grid = elements(gallery(h.page.tree, 1), item => item.props.className === 'mixcut-material-cards nbr-asset-grid')[0];
  grid.props.onDragLeave({ currentTarget: { contains: () => true }, relatedTarget: {} }); h.sync();
  assert.equal(galleryCards(h.page.tree, 1)[0].props.dropPosition, 'before', 'moving inside the grid retains its insertion marker');
  grid.props.onDragLeave({ currentTarget: { contains: () => false }, relatedTarget: null }); h.sync();
  assert.ok(galleryCards(h.page.tree, 1).every(card => !card.props.dropPosition));
  assert.equal(galleryCards(h.page.tree, 1)[4].props.dragging, true, 'leaving the grid does not end the native drag');
  hover();
  galleryCards(h.page.tree, 1)[4].props.onDragEnd(); h.sync();
  assert.ok(galleryCards(h.page.tree, 1).every(card => !card.props.dragging && !card.props.dropPosition));
  assert.ok(elements(h.page.tree, item => item.props.role === 'tab').every(tab => !tab.props.disabled));
  assert.equal(component(h.page.tree, 'MixcutSequencePreview').props.activeShotId, beforePreview);
  assert.equal(h.writes.length, 0, 'cancelled sorting never persists a material change');
});

test('material drag rejects a different section and clears feedback after an invalid drop', async () => {
  const calls = [], h = liveMaterialPage(middleFixture().run, { replace: (...args) => calls.push(args) });
  const dataTransfer = dragTransfer();
  galleryCards(h.page.tree, 1)[4].props.onDragStart({ dataTransfer }); h.sync();
  const destination = galleryCards(h.page.tree, 0)[0];
  let prevented = 0;
  const event = { dataTransfer, clientX: 25, currentTarget: { getBoundingClientRect: () => ({ left: 0, right: 100 }) },
    preventDefault: () => { prevented++; } };
  destination.props.onDragOver(event); h.sync();
  assert.equal(prevented, 0);
  assert.equal(dataTransfer.dropEffect, 'none');
  assert.ok(elements(h.page.tree, item => item.type?.name === 'MixcutMaterialCard').every(card => !card.props.dropPosition));
  await destination.props.onDrop(event); h.sync();
  assert.equal(prevented, 0);
  assert.ok(galleryCards(h.page.tree, 1).every(card => !card.props.dragging));
  assert.deepEqual(calls, []);
  assert.equal(h.writes.length, 0);
});

test('material drag accepts grid gaps and the add-material area using the displayed card rectangles', async () => {
  for (const scenario of [
    { source: 4, clientX: 230, clientY: 40, target: 1, expected: [0, 1, 4, 2, 3] },
    { source: 3, clientX: 330, clientY: 160, target: 4, expected: [0, 1, 2, 4, 3] },
  ]) {
    const f = middleFixture(), calls = [];
    const h = liveMaterialPage(f.run, { replace: (...args) => calls.push(args) }), dataTransfer = dragTransfer();
    const cards = galleryCards(h.page.tree, 1), ids = cards.map(card => card.props.asset.assetId);
    const rectangles = cards.map((card, index) => ({ dataset: { materialId: card.props.asset.assetId },
      getBoundingClientRect: () => ({ left: index % 3 * 120, right: index % 3 * 120 + 100,
        top: Math.floor(index / 3) * 120, bottom: Math.floor(index / 3) * 120 + 80 }) }));
    const gridElement = { querySelectorAll: selector => { assert.equal(selector, '[data-material-id]'); return rectangles; } };
    let prevented = 0;
    const event = { dataTransfer, currentTarget: gridElement, clientX: scenario.clientX, clientY: scenario.clientY,
      preventDefault: () => { prevented++; } };
    cards[scenario.source].props.onDragStart({ dataTransfer }); h.sync();
    let grid = elements(gallery(h.page.tree, 1), item => item.props.className === 'mixcut-material-cards nbr-asset-grid')[0];
    grid.props.onDragEnter(event); h.sync();
    assert.equal(prevented, 1, 'entering an add-button child accepts the drop before the next native dragover');
    assert.equal(galleryCards(h.page.tree, 1)[scenario.target].props.dropPosition, 'after');
    grid = elements(gallery(h.page.tree, 1), item => item.props.className === 'mixcut-material-cards nbr-asset-grid')[0];
    grid.props.onDragOver(event); h.sync();
    assert.equal(galleryCards(h.page.tree, 1)[scenario.target].props.dropPosition, 'after');
    grid = elements(gallery(h.page.tree, 1), item => item.props.className === 'mixcut-material-cards nbr-asset-grid')[0];
    await grid.props.onDrop(event); h.sync();
    assert.equal(prevented, 3);
    assert.deepEqual(h.saved.materialOrders['variant-1'][1], scenario.expected.map(index => ids[index]));
    assert.ok(galleryCards(h.page.tree, 1).every(card => !card.props.dragging && !card.props.dropPosition));
    assert.deepEqual(calls, [], 'moving an alternative does not replace the selected videos');
    assert.equal(h.saved.plan, f.plan);
  }
});

test('material drag is disabled for read-only and each busy action', () => {
  for (const constraint of [{ readOnly: true }, ...['start', 'replace', 'upload', 'match', 'reorder'].map(key => ({ busy: { [key]: true } }))]) {
    const calls = [], { child, page } = childPage({ stage: 2, mixcut: middleFixture().run,
      actions: { replace: (...args) => calls.push(args) } }, 'MaterialPage');
    page.render({ ...child.props, ...constraint });
    for (const card of galleryCards(page.tree, 1)) {
      const rendered = shallow(card.type, card.props).tree;
      assert.equal(rendered.props.draggable, false);
      for (const callback of ['onDragStart', 'onDragOver', 'onDrop', 'onDragEnd']) assert.equal(rendered.props[callback], undefined);
    }
    let prevented = false;
    galleryCards(page.tree, 1)[0].props.onDragStart({ dataTransfer: dragTransfer(), preventDefault: () => { prevented = true; } });
    page.render({ ...child.props, ...constraint });
    assert.equal(prevented, true, 'the parent also rejects a stale or programmatically triggered drag start');
    assert.ok(galleryCards(page.tree, 1).every(card => !card.props.dragging && !card.props.dropPosition));
    assert.deepEqual(calls, []);
  }
});

test('material drag is cancelled when a busy action begins and cannot be committed after it ends', async () => {
  const calls = [], writes = [], { child, page } = childPage({ stage: 2, mixcut: middleFixture().run,
    actions: { replace: (...args) => calls.push(args) }, onChange: update => writes.push(update) }, 'MaterialPage');
  const dataTransfer = dragTransfer();
  galleryCards(page.tree, 1)[4].props.onDragStart({ dataTransfer }); page.render();
  assert.equal(galleryCards(page.tree, 1)[4].props.dragging, true);
  page.render({ ...child.props, busy: { upload: true } });
  assert.ok(galleryCards(page.tree, 1).every(card => !card.props.dragging && !card.props.dropPosition));
  page.render(child.props);
  await galleryCards(page.tree, 1)[0].props.onDrop({ dataTransfer, preventDefault() {} }); page.render();
  assert.deepEqual(calls, []);
  assert.deepEqual(writes, []);
});

test('material reorder hints appear exactly in all three section headings without the old visible paragraph', () => {
  const h = liveMaterialPage(middleFixture().run);
  const sections = elements(h.page.tree, item => item.type === 'section' && item.props.className?.includes('mixcut-material-section'));
  assert.equal(sections.length, 3);
  for (const [index, section] of sections.entries()) {
    const header = elements(section, item => item.type === 'header')[0];
    const [title, match] = header.props.children;
    assert.equal(title.type, 'div');
    assert.equal(title.props.className, 'mixcut-material-section-title');
    assert.equal(text(elements(title, item => item.type === 'h3')[0]), ['开头', '中段', '结尾'][index]);
    const hints = elements(title, item => item.props.className === 'mixcut-material-sort-hint');
    assert.equal(hints.length, 1);
    assert.equal(text(hints[0]), '拖动视频以调整混剪顺序');
    assert.equal(match.type?.name, 'MatchAssetsButton');
    assert.equal(match.props.ariaLabel, '匹配素材：' + ['开头', '中段', '结尾'][index]);
  }
  assert.equal(elements(h.page.tree, item => item.type?.name === 'MatchAssetsButton').length, 3);
  assert.equal(elements(h.page.tree, item => item.props.className === 'mixcut-section-count').length, 0);
  assert.equal(elements(h.page.tree, item => item.type === 'p' && item.props.className === 'mixcut-material-hint').length, 0);
  assert.equal(text(h.page.tree).includes('拖动视频调整顺序，成片将按各分区内的素材顺序播放'), false);
  const keyboardHelp = elements(h.page.tree, item => item.props.className === 'dc-sr-only' && item.props.id?.endsWith('-sort-keys'));
  assert.equal(keyboardHelp.length, 1);
  assert.ok(text(keyboardHelp[0]).includes('Alt 加左右方向键'));
  assert.ok(galleryCards(h.page.tree, 1).every(card => card.props.reorderHintId === keyboardHelp[0].props.id));
});

test('section matching changes only the requested section and preserves ordinary manual adding', async () => {
  const originalFrame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = callback => { callback(); return 1; };
  try {
    for (const section of [0, 1, 2]) {
      const f = materialFixture(), calls = [];
      const h = liveMaterialPage({ count: 2, plan: f.plan }, { replace: async (_, payload) => { calls.push(payload); return f.plan; } });
      const controls = elements(h.page.tree, item => item.type?.name === 'MatchAssetsButton');
      await controls[section].props.onMatchAssets(); h.sync();
      assert.equal(component(h.page.tree, 'MixcutAssetPicker'), undefined);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].replacements[0].shotId, f.shots[section].shotId);
      assert.equal(calls[0].replacements[0].variantId, 'variant-1');
      assert.equal(h.saved.materialCollections['variant-2'], undefined);
      assert.equal(Object.keys(h.saved.materialCollections['variant-1']).length, 1);
      const add = elements(gallery(h.page.tree, section), item => item.type === 'button' && item.props.className?.includes('nbr-add-asset'))[0];
      add.props.onClick({ currentTarget: { focus() {} } }); h.sync();
      assert.equal(component(h.page.tree, 'MixcutAssetPicker').props.autoMatch, false);
    }
  } finally { globalThis.requestAnimationFrame = originalFrame; }
});

test('material matching shared controls disable during read-only, busy actions and an active drag', () => {
  for (const constraint of [{ readOnly: true }, ...['start', 'replace', 'upload', 'match', 'reorder'].map(key => ({ busy: { [key]: true } }))]) {
    const writes = [], { child, page } = childPage({ stage: 2, mixcut: middleFixture().run, onChange: update => writes.push(update) }, 'MaterialPage');
    page.render({ ...child.props, ...constraint });
    const controls = elements(page.tree, item => item.type?.name === 'MatchAssetsButton');
    assert.equal(controls.length, 3);
    for (const control of controls) {
      assert.equal(control.props.disabled, true);
      const button = shallow(control.type, control.props).tree;
      assert.equal(button.props.disabled, true);
      button.props.onClick({ currentTarget: { focus() {} } });
    }
    page.render({ ...child.props, ...constraint });
    assert.equal(component(page.tree, 'MixcutAssetPicker'), undefined);
    assert.deepEqual(writes, []);
  }
  const h = liveMaterialPage(middleFixture().run);
  galleryCards(h.page.tree, 1)[4].props.onDragStart({ dataTransfer: dragTransfer() }); h.sync();
  const controls = elements(h.page.tree, item => item.type?.name === 'MatchAssetsButton');
  assert.ok(controls.every(control => control.props.disabled));
  shallow(controls[0].type, controls[0].props).tree.props.onClick({ currentTarget: { focus() {} } }); h.sync();
  assert.equal(component(h.page.tree, 'MixcutAssetPicker'), undefined);
  assert.equal(h.writes.length, 0);
  galleryCards(h.page.tree, 1)[4].props.onDragEnd(); h.sync();
  assert.ok(elements(h.page.tree, item => item.type?.name === 'MatchAssetsButton').every(control => !control.props.disabled));
});

test('the single material footer returns to scripts and starts the complete batch directly', async () => {
  const stages = [], starts = [];
  const h = liveMaterialPage({ sharedMaterials: true, count: 3, plan: materialFixture().plan },
    { start: async id => { starts.push(id); return { id: 'batch' }; } }, { onStageChange: stage => stages.push(stage) });
  previous(h.page.tree).props.onClick();
  assert.deepEqual(stages, [1]);
  assert.equal(text(primary(h.page.tree)), '批量混剪出片');
  await primary(h.page.tree).props.onClick(); h.sync();
  assert.deepEqual(starts, ['schedule']);
  assert.deepEqual(stages, [1, 3]);
});

test('the shared material footer permits returning to scripts in read-only mode and disables output', () => {
  const stages = [];
  const h = liveMaterialPage({ count: 3, plan: materialFixture().plan }, {}, { readOnly: true, onStageChange: stage => stages.push(stage) });
  assert.equal(text(primary(h.page.tree)), '批量混剪出片');
  assert.equal(primary(h.page.tree).props.disabled, true);
  assert.equal(previous(h.page.tree).props.disabled, false);
  previous(h.page.tree).props.onClick();
  assert.deepEqual(stages, [1]);
  assert.equal(h.writes.length, 0);
});

test('material sections show their script copy, combining every middle narration instead of duration fields', () => {
  const f = middleFixture();
  const narrations = ['一起看看这台车。', '先看座舱空间。', '再看舒适座椅。', '最后看看储物空间。', '欢迎到店体验。'];
  const script = { id: 'copy-script', content: narrations.map((narration, index) => `镜头${index + 1}｜${f.shots[index].label}\n画面：${f.shots[index].label}\n旁白：${narration}`).join('\n\n') };
  const h = liveMaterialPage(f.run, {}, { scripts: [script] });
  const paragraphs = elements(h.page.tree, item => item.props.className === 'mixcut-section-copy');
  assert.deepEqual(paragraphs.map(text), [narrations[0], narrations.slice(1, -1).join('\n\n'), narrations.at(-1)]);
  assert.equal(elements(h.page.tree, item => item.props.className === 'mixcut-section-duration').length, 0);
  assert.ok(!text(h.page.tree).includes('使用 00:'));
  f.plan.shots.forEach((shot, index) => { shot[index % 2 ? 'subtitle' : 'narration'] = narrations[index]; });
  const fallback = liveMaterialPage(f.run);
  assert.deepEqual(elements(fallback.page.tree, item => item.props.className === 'mixcut-section-copy').map(text), paragraphs.map(text));
});

test('the shared material footer reopens existing results without generating another batch', () => {
  const starts = [], stages = [];
  const jobs = [{ id: 'saved-batch', rows: [{ id: 'done', status: 'completed', result: { src: '/completed.mp4' } }] }];
  const h = liveMaterialPage({ count: 3, plan: materialFixture().plan, jobs }, { start: id => starts.push(id) }, { onStageChange: stage => stages.push(stage) });
  assert.equal(text(primary(h.page.tree)), '下一步');
  primary(h.page.tree).props.onClick(); h.sync();
  assert.deepEqual(stages, [3]);
  assert.deepEqual(starts, []);
  assert.equal(h.saved.jobs, jobs);
});

test('output cards, numbered badges, media and retry retain their material group identity', async () => {
  const calls = [];
  const job = { id: 'batch', rows: [
    { id: 'result-two', variantId: 'variant-2', sequence: 2, status: 'completed', result: { src: '/two.mp4' } },
    { id: 'result-five', variantId: 'variant-5', sequence: 5, status: 'failed' },
  ] };
  const { page } = childPage({ stage: 3, mixcut: { jobs: [job] }, actions: { retry: (...args) => calls.push(args) } }, 'OutputPage');
  const cards = elements(page.tree, item => item.type === 'article' && item.props.className.includes('mixcut-result'));
  assert.deepEqual(cards.map(card => card.props['data-variant-id']), ['variant-2', 'variant-5']);
  assert.equal(cards[0].props['aria-label'], '第 2 组成片');
  assert.equal(text(elements(cards[0], item => item.props['aria-label'] === '视频编号 2')[0]), '2');
  assert.equal(elements(cards[0], item => item.type === 'input').length, 0);
  const player = component(cards[0], 'VideoPlayer');
  const video = shallow(player.type, player.props);
  assert.equal(elements(video.tree, item => item.type === 'video')[0].props['aria-label'], '第 2 组成片');
  await elements(cards[1], item => item.type === 'button' && item.props['aria-label'] === '重新生成第 5 组成片')[0].props.onClick();
  assert.deepEqual(calls, [['batch', 'result-five']]);
});

test('each generating video keeps its own card and progress beside completed and failed siblings', () => {
  const job = { id: 'generating', progress: 48, rows: [
    { id: 'done', sequence: 1, status: 'completed', result: { src: '/done.mp4' } },
    { id: 'failed', sequence: 2, status: 'failed', error: '素材不可用' },
    { id: 'queued', sequence: 3, status: 'queued' },
    { id: 'rendering', sequence: 4, status: 'rendering', progress: 60 },
  ] };
  const h = liveOutputPage({ count: 4, jobs: [job] });
  assert.equal(elements(h.page.tree, item => item.props.className === 'oral-generation-status').length, 0);
  const cards = outputCards(h.page.tree);
  assert.deepEqual(cards.map(card => card.props['data-state']), ['complete', 'error', 'generating', 'generating']);
  const pending = elements(h.page.tree, item => item.type?.name === 'VideoGenerationState');
  assert.deepEqual(pending.map(item => [item.props.label, item.props.progress, item.props.queued]), [
    ['第 3 组', undefined, true], ['第 4 组', 60, false],
  ]);
  assert.equal(elements(h.page.tree, item => item.type?.name === 'VideoPlayer').length, 1);
  h.setRun({ jobs: [{ ...job, rows: job.rows.map(row => ({ ...row, status: 'queued', result: undefined })) }] }); h.sync();
  assert.equal(outputCards(h.page.tree).length, 4);
  assert.equal(elements(h.page.tree, item => item.type?.name === 'VideoGenerationState').length, 4);
});

test('completed output has one player per result and keeps metadata on its own card', () => {
  const jobs = [{ id: 'completed', rows: [1, 2, 3].map(sequence => ({ id: 'video-' + sequence, sequence,
    status: 'completed', result: { src: '/final-' + sequence + '.mp4' } })) }];
  const { page } = childPage({ stage: 3, mixcut: { jobs } }, 'OutputPage');
  assert.equal(elements(page.tree, item => item.props.className === 'oral-generation-status').length, 0);
  assert.equal(outputCards(page.tree).length, 3);
  const players = elements(page.tree, item => item.type?.name === 'VideoPlayer');
  assert.deepEqual(players.map(player => player.props.src), jobs[0].rows.map(row => row.result.src));
  players[1].props.onMetadata({ currentTarget: { duration: 31.5, videoWidth: 1080, videoHeight: 1920 } }); page.render();
  const metadata = outputCards(page.tree).map(card => text(elements(card, item => item.props.className === 'mixcut-result-meta')[0]));
  assert.deepEqual(metadata, ['9:16', '32 秒 · 9:16 · 1080 × 1920', '9:16']);
});

test('bulk download includes only approved completed current outputs and ignores legacy selections', async () => {
  const calls = [];
  const job = { id:'batch', rows:[
    { id:'passed', sequence:1, status:'completed', result:{ src:'/a.mp4', assetId:'a' }, review:{ decision:'approved', resultAssetId:'a' } },
    { id:'pending', sequence:2, status:'completed', result:{ src:'/b.mp4' } },
    { id:'rejected', sequence:3, status:'completed', result:{ src:'/c.mp4' }, review:{ decision:'rejected' } },
    { id:'stale-review', sequence:4, status:'completed', result:{ src:'/d.mp4', assetId:'new' }, review:{ decision:'approved', resultAssetId:'old' } },
    { id:'failed', sequence:5, status:'failed', review:{ decision:'approved' } },
  ] };
  const h = liveOutputPage({ jobs:[job], selectedRows:{ batch:['pending','rejected','stale-review','failed'] } }, { download:(...args) => calls.push(args) });
  assert.equal(elements(h.page.tree, item => item.type === 'input' && item.props.type === 'checkbox').length, 0);
  assert.equal(outputCards(h.page.tree).some(card => card.props['data-selected'] !== undefined), false);
  assert.equal(text(downloadSelected(h.page.tree)), '下载已通过视频及封面');
  await downloadSelected(h.page.tree).props.onClick(); h.sync();
  assert.deepEqual(calls, [['batch',['passed']]]);
  assert.equal(h.writes.length, 0);
  h.setRun({ jobs:[{ ...job, rows:job.rows.filter(row => row.id !== 'passed') }] }); h.sync();
  assert.equal(downloadSelected(h.page.tree).props.disabled, true);
});

test('mixcut footer counts current generated results and approvals without historical or stale reviews', () => {
  const rows = Array.from({ length:5 }, (_, index) => ({ id:'row-' + index, variantId:'variant-' + index, sequence:index + 1,
    status:index < 4 ? 'completed' : 'queued', result:index < 4 ? { src:'/new-' + index + '.mp4', assetId:'new-' + index } : undefined,
    review:{ decision:index < 3 ? 'approved' : index === 3 ? 'rejected' : 'pending', resultAssetId:'new-' + index } }));
  const current = { id:'current', createdAt:2, planToken:'current-plan', rows };
  const history = { id:'history', createdAt:1, planToken:'old-plan', rows:rows.map(row => ({ ...row, status:'completed',
    result:{ src:'/old.mp4' }, review:{ decision:'approved' } })) };
  const h = liveOutputPage({ count:5, plan:{ planToken:'current-plan' }, jobs:[current, history] });
  const summary = () => text(elements(h.page.tree, item => item.props.className === 'dc-progress-count')[0]);
  assert.equal(summary(), '已生成 4 / 5，审核通过 3 条');
  rows[3].review = { decision:'approved', resultAssetId:'new-3' }; h.sync();
  assert.equal(summary(), '已生成 4 / 5，审核通过 4 条', 're-review updates the same output once');
  rows[0].result = { src:'/replacement.mp4', assetId:'replacement' }; h.sync();
  assert.equal(summary(), '已生成 4 / 5，审核通过 3 条', 'an old asset review does not approve its replacement');
});

test('mixcut footer counts displayed videos after rematching materials before another output job exists', () => {
  const job = { id:'displayed', planToken:'previous-plan', rows:Array.from({ length:5 }, (_, index) => ({
    id:'video-' + index, sequence:index + 1, status:'completed', result:{ src:'/video.mp4' },
    review:{ decision:index < 3 ? 'approved' : 'pending' } })) };
  const h = liveOutputPage({ count:5, plan:{ planToken:'new-material-plan' }, jobs:[job] });
  assert.equal(text(elements(h.page.tree, item => item.props.className === 'dc-progress-count')[0]),
    '已生成 5 / 5，审核通过 3 条');
});

test('mixcut footer keeps the full denominator when one output is regenerated and counts its latest review once', () => {
  const rows = Array.from({ length:5 }, (_, index) => ({ id:'original-' + index, variantId:'group-' + index, sequence:index + 1,
    status:'completed', result:{ src:'/original.mp4', assetId:'original-' + index }, review:{ decision:'approved' } }));
  const original = { id:'original', createdAt:1, rows };
  const replacement = { id:'replacement', createdAt:2, regeneratedFrom:{ jobId:'original', rowId:'original-0' },
    rows:[{ ...rows[0], id:'replacement-0', status:'queued', result:undefined, review:undefined }] };
  const h = liveOutputPage({ jobs:[replacement, original] });
  const summary = () => text(elements(h.page.tree, item => item.props.className === 'dc-progress-count')[0]);
  assert.equal(summary(), '已生成 4 / 5，审核通过 4 条');
  replacement.rows[0] = { ...replacement.rows[0], status:'completed', result:{ src:'/new.mp4', assetId:'new' }, review:{ decision:'rejected', resultAssetId:'new' } }; h.sync();
  assert.equal(summary(), '已生成 5 / 5，审核通过 4 条');
  replacement.rows[0].review = { decision:'approved', resultAssetId:'new' }; h.sync();
  assert.equal(summary(), '已生成 5 / 5，审核通过 5 条');
});

test('approved bulk download stays single-flight until it finishes', async () => {
  let finish;
  const calls = [];
  const job = { id:'batch', rows:[{ id:'video', status:'completed', result:{ src:'/done.mp4' }, review:{ decision:'approved' } }] };
  const h = liveOutputPage({ jobs:[job] }, { download:(...args) => { calls.push(args); return new Promise(resolve => { finish = resolve; }); } });
  const first = downloadSelected(h.page.tree).props.onClick(); h.sync();
  assert.equal(downloadSelected(h.page.tree).props.disabled, true);
  assert.equal(text(downloadSelected(h.page.tree)), '正在打包…');
  await downloadSelected(h.page.tree).props.onClick();
  assert.deepEqual(calls, [['batch',['video']]]);
  finish(); await first; h.sync();
  assert.equal(downloadSelected(h.page.tree).props.disabled, false);
});

test('read-only output permits approved downloads while retry and review stay disabled', async () => {
  const calls = [];
  const job = { id:'read-only', rows:[
    { id:'done', sequence:1, status:'completed', result:{ src:'/done.mp4' }, review:{ decision:'approved' } },
    { id:'failed', sequence:2, status:'failed' },
  ] };
  const h = liveOutputPage({ jobs:[job] }, { download:(...args) => calls.push(args) }, { readOnly:true });
  selectLastOutputGroup(h);
  await downloadSelected(h.page.tree).props.onClick(); h.sync();
  assert.deepEqual(calls, [['read-only',['done']]]);
  assert.equal(elements(h.page.tree, item => item.type === 'button' && item.props['aria-label'] === '重新生成第 2 组成片')[0].props.disabled, true);
  assert.equal(component(h.page.tree, 'ProductionReviewActions').props.disabled, true);
  assert.equal(h.writes.length, 0);
});

test('approvals stay isolated across jobs with reused result ids', async () => {
  const calls = [];
  const jobs = ['current','history'].map(id => ({ id, rows:[
    { id:'shared', sequence:1, status:'completed', result:{ src:'/' + id + '.mp4' }, review:{ decision:id === 'current' ? 'approved' : 'rejected' } },
    { id:'other', sequence:2, status:'completed', result:{ src:'/other-' + id + '.mp4' }, review:{ decision:id === 'history' ? 'approved' : 'pending' } },
  ] }));
  const h = liveOutputPage({ jobs }, { download:(...args) => calls.push(args) });
  selectLastOutputGroup(h);
  await downloadSelected(h.page.tree).props.onClick(); h.sync();
  assert.deepEqual(calls, [['current',['shared']]], 'a historical approved slot must not replace its latest pending review');
});

test('AI badges are independent of human decisions and preserve the output configuration', () => {
  const jobs = [{ id:'batch', rows:[
    { id:'passed', sequence:1, status:'completed', result:{ src:'/one.mp4', check:{ passed:true } }, review:{ decision:'rejected' } },
    { id:'failed', sequence:2, status:'completed', result:{ src:'/two.mp4', check:{ passed:false } }, review:{ decision:'approved' } },
    { id:'unknown', sequence:3, status:'completed', result:{ src:'/three.mp4' } },
  ] }];
  const saved = { configRevision:7, jobs, presentation:{ titles:['LS9'] } };
  const h = liveOutputPage(saved);
  const cards = outputCards(h.page.tree);
  assert.deepEqual(cards.map(card => elements(card, item => item.props.className === 'oral-output-check')[0].props['aria-label']),
    ['AI自检通过','AI自检未通过','AI自检待完成']);
  assert.equal(elements(h.page.tree, item => item.props.className === 'oral-result-heading').length, 0);
  assert.equal(h.saved, saved);
  assert.equal(h.writes.length, 0);
});

const resultButton = (tree, label) => elements(tree, item => item.type === 'button' && item.props['aria-label'] === label)[0];

test('completed results separate video regeneration, cover and download tools, and review decisions', async () => {
  let finish;
  const calls = [];
  const job = { id: 'completed', rows: [{ id: 'video', sequence: 2, status: 'completed', result: { src: '/final.mp4' } }] };
  const h = liveOutputPage({ jobs: [job] }, { regenerate: (...args) => {
    calls.push(args); return new Promise(resolve => { finish = () => resolve({ id: 'new-job' }); });
  } });
  const card = outputCards(h.page.tree)[0], player = component(card, 'VideoPlayer');
  const regenerate = resultButton(player, '重新生成第 2 组成片');
  assert.ok(regenerate.props.className.includes('mixcut-result-regenerate'));
  const previewActions = elements(player, item => item.props.className === 'mixcut-preview-actions')[0];
  assert.deepEqual(elements(previewActions, item => item.type === 'button').map(button => text(button)), ['重新生成']);
  const tools = elements(card, item => item.props.className === 'mixcut-result-tools')[0];
  assert.deepEqual(elements(tools, item => item.type === 'button').map(button => text(button)), ['生成封面', '下载视频']);
  const actions = elements(card, item => item.props.className?.includes('dc-output-actions'))[0];
  assert.equal(elements(actions, item => item.type === 'button').length, 0);
  assert.equal(component(actions, 'ProductionReviewActions').props.label, '第 2 组成片');
  assert.equal(resultButton(tools, '下载视频：第 2 组').props.title, '下载视频');
  const pending = regenerate.props.onClick(); h.sync();
  assert.equal(text(resultButton(h.page.tree, '重新生成第 2 组成片')), '正在提交…');
  assert.equal(resultButton(h.page.tree, '重新生成第 2 组成片').props.disabled, true);
  await regenerate.props.onClick();
  assert.deepEqual(calls, [['completed', 'video']]);
  assert.equal(component(outputCards(h.page.tree)[0], 'VideoPlayer').props.src, '/final.mp4', 'the original preview remains until the new job arrives');
  finish(); await pending; h.sync();
  assert.equal(Boolean(resultButton(h.page.tree, '重新生成第 2 组成片').props.disabled), false);
});

test('cover modal shows progress, generated image and regeneration', async () => {
  let finish;
  const calls = [];
  const job = { id: 'cover-batch', rows: [{ id: 'video', sequence: 1, status: 'completed', result: { src: '/final.mp4' } }] };
  const h = liveOutputPage({ jobs: [job] }, { cover: (...args) => { calls.push(args); return new Promise(resolve => { finish = () => resolve({ ...job, rows: [{ ...job.rows[0], cover: { src: '/generated-cover.jpg' } }] }); }); } });
  const pending = resultButton(h.page.tree, '生成第 1 组封面').props.onClick(); h.sync();
  let modal = component(h.page.tree, 'Modal');
  assert.ok(modal);
  assert.match(text(modal), /AI 自动生成封面中/);
  assert.equal(elements(modal, item => item.type === 'button')[0].props.disabled, true);
  assert.equal(elements(modal, item => item.type === 'button' && text(item) === '确认封面')[0].props.disabled, true);
  finish(); await pending;
  h.setRun({ jobs: [{ ...job, rows: [{ ...job.rows[0], cover: { src: '/generated-cover.jpg' } }] }] }); h.sync();
  modal = component(h.page.tree, 'Modal');
  assert.deepEqual(elements(modal, item => item.type === 'img').map(image => image.props.src), ['/generated-cover.jpg']);
  assert.equal(elements(modal, item => item.type === 'button' && text(item) === '确认封面')[0].props.disabled, false);
  const preview = elements(modal, item => item.props.className === 'mixcut-cover-preview')[0];
  assert.equal(elements(preview, item => item.type === 'button' && text(item) === '重新生成')[0].props.className, 'dc-secondary mixcut-cover-regenerate');
  const footer = elements(modal, item => item.type === 'footer')[0];
  assert.deepEqual(elements(footer, item => item.type === 'button').map(button => text(button)), ['取消', '确认封面']);
  const retry = elements(modal, item => item.type === 'button' && text(item) === '重新生成')[0];
  const retryPending = retry.props.onClick(); h.sync();
  assert.match(text(component(h.page.tree, 'Modal')), /AI 自动生成封面中/);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], ['cover-batch', 'video', { regenerate: true }]);
  finish(); await retryPending; h.sync();
  elements(component(h.page.tree, 'Modal'), item => item.type === 'button' && text(item) === '确认封面')[0].props.onClick(); h.sync();
  assert.equal(component(h.page.tree, 'Modal'), undefined);
});

test('cover deletion stays in the modal, preserves the video and can regenerate; failures can be retried', async () => {
  let finish, failDelete = true;
  const job = { id:'batch', rows:[{ id:'video', sequence:1, status:'completed', result:{ src:'/final.mp4' }, cover:{ src:'/cover.jpg' } }] };
  const h = liveOutputPage({ jobs:[job] }, {
    deleteCover: () => new Promise((resolve, reject) => { finish = () => failDelete ? reject(Error('删除失败，请重试')) : resolve({ ...job, rows:[{ ...job.rows[0], cover:undefined }] }); }),
    cover: async () => ({ ...job, rows:[{ ...job.rows[0], cover:{ src:'/new.jpg' } }] }),
  });
  resultButton(h.page.tree, '查看第 1 组封面').props.onClick(); h.sync();
  const modal = () => component(h.page.tree, 'Modal');
  const button = label => elements(modal(), item => item.type === 'button' && (text(item) === label || item.props['aria-label'] === label))[0];
  let pending = button('删除封面').props.onClick(); h.sync();
  assert.equal(button('重新生成').props.disabled, true);
  assert.equal(button('删除封面').props.disabled, true);
  finish(); await pending; h.sync();
  assert.match(text(modal()), /删除失败，请重试/);
  assert.deepEqual(elements(modal(), item => item.type === 'img').map(image => image.props.src), ['/cover.jpg']);
  failDelete = false;
  pending = button('删除封面').props.onClick(); h.sync(); finish(); await pending; h.sync();
  assert.deepEqual(elements(modal(), item => item.type === 'img').map(image => image.props.src), []);
  assert.match(text(modal()), /暂无封面/);
  assert.equal(button('删除封面'), undefined);
  assert.equal(button('确认封面').props.disabled, true);
  assert.equal(component(outputCards(h.page.tree)[0], 'VideoPlayer').props.src, '/final.mp4');
  await button('重新生成').props.onClick(); h.sync();
  assert.deepEqual(elements(modal(), item => item.type === 'img').map(image => image.props.src), ['/new.jpg']);
});

test('cover generation failures stay recoverable and late results never reopen a closed modal', async () => {
  let finish, calls = 0;
  const job = { id:'batch', rows:[{ id:'video', sequence:1, status:'completed', result:{ src:'/final.mp4' } }] };
  const h = liveOutputPage({ jobs:[job] }, { cover: () => { calls++; return new Promise((resolve, reject) => { finish = () => reject(Error('生成服务暂不可用')); }); } });
  let pending = resultButton(h.page.tree, '生成第 1 组封面').props.onClick(); h.sync();
  await resultButton(h.page.tree, '生成第 1 组封面').props.onClick();
  assert.equal(calls, 1);
  finish(); await pending; h.sync();
  assert.match(text(component(h.page.tree, 'Modal')), /生成服务暂不可用/);
  const retry = elements(component(h.page.tree, 'Modal'), item => item.type === 'button' && text(item) === '重新生成')[0];
  pending = retry.props.onClick(); h.sync();
  elements(component(h.page.tree, 'Modal'), item => item.type === 'button' && text(item) === '取消')[0].props.onClick(); h.sync();
  finish(); await pending; h.sync();
  assert.equal(component(h.page.tree, 'Modal'), undefined);
});

test('completed outputs keep individual covers and download only approved videos', async () => {
  const downloads = [];
  const job = { id: 'batch', rows: [1, 2].map(sequence => ({ id: 'video-' + sequence, sequence, status: 'completed', result: { src: '/final.mp4' }, review:{ decision:sequence === 1 ? 'approved' : 'pending' } })) };
  const h = liveOutputPage({ jobs: [job] }, { download: async (...args) => downloads.push(args) });
  selectLastOutputGroup(h);
  const button = label => elements(h.page.tree, item => item.type === 'button' && text(item).startsWith(label))[0];
  assert.equal(Boolean(button('下载已通过视频及封面').props.disabled), false);
  await button('下载已通过视频及封面').props.onClick(); h.sync();
  assert.deepEqual(downloads, [['batch', ['video-1']]]);
  assert.equal(button('批量生成封面'), undefined);
  assert.ok(resultButton(h.page.tree, '生成第 1 组封面'));
  assert.ok(resultButton(h.page.tree, '生成第 2 组封面'));
});

test('manual review targets its own output, blocks duplicate submissions and keeps downloads available', async () => {
  let finish;
  const calls = [], downloaded = [];
  const job = { id:'review-batch', rows:[{ id:'video', sequence:1, status:'completed', result:{ src:'/final.mp4' } }] };
  const h = liveOutputPage({ jobs:[job] }, {
    review:(...args) => { calls.push(args); return new Promise(resolve => { finish = () => resolve(job); }); },
    download:(...args) => downloaded.push(args),
  });
  const review = () => component(h.page.tree, 'ProductionReviewActions');
  const pending = review().props.onReview('approved', ''); h.sync();
  assert.equal(review().props.busy, true);
  assert.equal(resultButton(h.page.tree, '重新生成第 1 组成片').props.disabled, true);
  await review().props.onReview('rejected', '字幕需要修改');
  assert.deepEqual(calls, [['review-batch', 'video', 'approved', '']]);
  finish(); await pending; h.sync();
  assert.equal(review().props.busy, false);
  for (const [decision, cover] of [['pending'], ['approved'], ['rejected'], ['rejected', '/cover.jpg']]) {
    h.setRun({ jobs:[{ ...job, rows:[{ ...job.rows[0], review:{ decision, reason:'字幕需要修改' }, ...(cover && { cover:{ src:cover } }) }] }] }); h.sync();
    assert.equal(review().props.decision, decision);
    assert.equal(review().props.reason, '字幕需要修改');
    assert.equal(review().props.statusClassName, 'mixcut-review-status');
    assert.equal(text(resultButton(h.page.tree, (cover ? '查看' : '生成') + '第 1 组封面')), cover ? '查看封面' : '生成封面');
    const label = cover ? '下载视频及封面' : '下载视频';
    const download = resultButton(h.page.tree, label + '：第 1 组');
    assert.equal(text(download), label);
    assert.equal(Boolean(download.props.disabled), false);
    await download.props.onClick(); h.sync();
  }
  assert.deepEqual(downloaded, Array(4).fill(['review-batch', ['video']]));
});

test('read-only completed output disables generation and review but permits existing-cover preview and download', () => {
  const job = { id: 'read-only', rows: [1, 2].map(sequence => ({ id: 'video-' + sequence, sequence,
    status: 'completed', result: { src: '/final-' + sequence + '.mp4' }, ...(sequence === 2 && { cover: { src: '/cover.jpg' } }) })) };
  const h = liveOutputPage({ jobs: [job] }, {}, { readOnly: true });
  assert.equal(resultButton(h.page.tree, '重新生成第 1 组成片').props.disabled, true);
  assert.equal(resultButton(h.page.tree, '生成第 1 组封面').props.disabled, true);
  assert.equal(component(h.page.tree, 'ProductionReviewActions').props.disabled, true);
  assert.equal(Boolean(resultButton(h.page.tree, '查看第 2 组封面').props.disabled), false);
  assert.equal(Boolean(resultButton(h.page.tree, '下载视频：第 1 组').props.disabled), false);
});

test('generated mixcut copy edits stay in a draft and confirmation separates restore from closing', async () => {
  const f = scriptFixture(); f.script.content = f.script.content.replace('看看舒适的座舱。', '一起体验宽敞的座舱空间，感受舒适座椅与实用储物设计，让每一次家庭出行都能从容安排，欢迎到店了解更多产品细节与体验，一起探索适合全家人的出行方式，感受每一处精心设计。'); const plan = materialFixture().plan;
  const presentation = { titles: ['原花字'], notes: { left: '', right: '' }, voiceId: 'warm-female' };
  let saved = { scriptId: f.script.id, scriptRevision: f.script.production.revision, presentation,
    flowerText: '原花字', plan, jobs: [{ id: 'old', rows: [{ status: 'completed', result: { src: '/old.mp4' } }] }] };
  const snapshot = JSON.stringify(saved), stages = [], matched = [], commits = [], restores = [];
  const props = { ...f, projectId: 'project', scripts: [f.script], stage: 1, mixcut: saved,
    onChange: update => { saved = update(saved); }, onRestoreScript: () => restores.push('restore'),
    onConfirmScript: async () => ({ scriptId: f.script.id, scriptRevision: f.script.production.revision,
      nodes: f.nodes, commit: () => commits.push('commit') }),
    onStageChange: stage => stages.push(stage), actions: { plan: async (...args) => { matched.push(args); return plan; } } };
  const ui = shallow(MixcutProductionWorkbench, props);
  let copy = component(ui.tree, 'CopyPage');
  assert.equal(copy.props.canContinue, true);
  copy.props.setPresentation({ titles: ['新花字'] }); ui.render();
  assert.equal(JSON.stringify(saved), snapshot, 'editing does not change saved output or config');
  copy = component(ui.tree, 'CopyPage');
  assert.equal(copy.props.canContinue, false);
  copy.props.change({ flowerConfirmedFor:JSON.stringify(['新花字']) }, false); ui.render();
  component(ui.tree, 'CopyPage').props.onNext(); ui.render();
  let dialog = component(ui.tree, 'DailyResetDialog');
  assert.ok(dialog);
  assert.deepEqual(commits, []);
  dialog.props.onClose(); ui.render();
  assert.equal(component(ui.tree, 'CopyPage').props.presentation.titles[0], '新花字');
  component(ui.tree, 'CopyPage').props.onNext(); ui.render();
  component(ui.tree, 'DailyResetDialog').props.onCancel(); ui.render();
  assert.equal(component(ui.tree, 'CopyPage').props.presentation.titles[0], '原花字');
  assert.equal(component(ui.tree, 'CopyPage').props.canContinue, true);
  assert.deepEqual(restores, ['restore']);
  assert.equal(JSON.stringify(saved), snapshot);
  component(ui.tree, 'CopyPage').props.setPresentation({ titles: ['已确认新花字'] }); ui.render();
  component(ui.tree, 'CopyPage').props.change({ flowerConfirmedFor: JSON.stringify(['已确认新花字']) }, false); ui.render();
  component(ui.tree, 'CopyPage').props.onNext(); ui.render();
  component(ui.tree, 'DailyResetDialog').props.onConfirm();
  await new Promise(resolve => setImmediate(resolve));
  ui.render({ ...props, mixcut:saved });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(commits, ['commit']);
  assert.equal(saved.scriptCopies[f.script.id].presentation.titles[0], '已确认新花字');
  assert.deepEqual(saved.jobs, []);
  assert.deepEqual(saved.ignoredJobIds, ['old']);
  assert.equal(matched.length, 1);
  assert.deepEqual(stages, [2]);
});

test('material changes and preview replacement do not touch old video until generation is confirmed', async () => {
  const f = scriptFixture(), { plan } = materialFixture(1);
  let saved = { scriptId: f.script.id, presentation: { titles: ['LS8'], notes: {} }, plan,
    jobs: [{ id: 'old', rows: [{ status: 'completed', result: { src: '/old.mp4' } }] }] };
  const snapshot = JSON.stringify(saved), starts = [], stages = [], previews = [];
  const props = { ...f, scripts: [f.script], stage: 2, mixcut: saved,
    onChange: update => { saved = update(saved); }, onStageChange: stage => stages.push(stage),
    actions: { preview: async (_schedule, run, command) => {
      previews.push(command);
      return { ...run, plan, materialOverrides: [{ variantId: 'variant-1', shotId: 'shot-1', assetId: 'new' }] };
    }, start: async () => { starts.push('start'); return { id: 'new' }; } } };
  const ui = shallow(MixcutProductionWorkbench, props);
  await component(ui.tree, 'MaterialPage').props.actions.replace(f.scheduleId, { assetId: 'new' }); ui.render();
  assert.deepEqual(previews, ['replace']);
  assert.equal(component(ui.tree, 'DailyResetDialog'), undefined, 'preview operations do not open confirmation');
  assert.equal(JSON.stringify(saved), snapshot);
  assert.equal(component(ui.tree, 'MaterialPage').props.canContinue, false);
  component(ui.tree, 'MaterialPage').props.onStart(); ui.render();
  component(ui.tree, 'DailyResetDialog').props.onClose(); ui.render();
  assert.equal(component(ui.tree, 'MaterialPage').props.canContinue, false);
  component(ui.tree, 'MaterialPage').props.onStart(); ui.render();
  component(ui.tree, 'DailyResetDialog').props.onCancel(); ui.render();
  assert.equal(component(ui.tree, 'MaterialPage').props.canContinue, true);
  assert.equal(JSON.stringify(saved), snapshot);
  component(ui.tree, 'MaterialPage').props.setPresentation({ bgmId: 'warm' }); ui.render();
  component(ui.tree, 'MaterialPage').props.onStart(); ui.render();
  component(ui.tree, 'DailyResetDialog').props.onConfirm();
  assert.deepEqual(starts, [], 'wait until the committed config reaches the service hook');
  assert.deepEqual(saved.jobs, []);
  ui.render({ ...props, mixcut: saved });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(starts, ['start']);
  assert.deepEqual(stages, [3]);
});

test('unchanged generated mixcut stages navigate without planning, resetting or generating again', async () => {
  const f = scriptFixture(); f.script.content = f.script.content.replace('看看舒适的座舱。', '宽敞舒适的座舱让全家人的出行更加从容。'.repeat(5)); const plan = materialFixture(1).plan;
  const calls = [];
  const props = { ...f, scripts: [f.script], mixcut: { scriptId: f.script.id, presentation: { titles: ['LS8'], notes: {} }, scriptCopies:{ [f.script.id]:{ flowerConfirmedFor:JSON.stringify(['LS8']) } }, plan,
    jobs: [{ id: 'old', rows: [{ status: 'completed', result: { src: '/old.mp4' } }] }] },
    onChange: () => calls.push('write'), onStageChange: step => calls.push(step),
    onConfirmScript: () => calls.push('check'), actions: { plan: () => calls.push('plan'), start: () => calls.push('generate') } };
  const ui = shallow(MixcutProductionWorkbench, { ...props, stage: 1 });
  await component(ui.tree, 'CopyPage').props.onNext();
  ui.render({ ...props, stage: 2 });
  await component(ui.tree, 'MaterialPage').props.onStart();
  assert.deepEqual(calls, [2, 3]);
});

test('a preview completed after a task switch cannot write into either task', async () => {
  const f = scriptFixture(), plan = materialFixture(1).plan;
  let finish;
  const writes = [];
  const saved = { scriptId:f.script.id, presentation:{ titles:['LS8'], notes:{} }, plan,
    jobs:[{ id:'old', rows:[{ status:'completed', result:{ src:'/old.mp4' } }] }] };
  const props = { ...f, scripts:[f.script], stage:2, mixcut:saved, onChange:update => writes.push(update),
    actions:{ preview:() => new Promise(resolve => { finish = resolve; }) } };
  const ui = shallow(MixcutProductionWorkbench, props);
  const pending = component(ui.tree, 'MaterialPage').props.actions.replace(f.scheduleId, {});
  ui.render({ ...props, scheduleId:'other-task' });
  finish({ ...saved, materialOrders:{ changed:true } });
  await pending; ui.render();
  assert.deepEqual(writes, []);
  assert.equal(component(ui.tree, 'MaterialPage').props.mixcut, saved);
});

test('editing during an active render stays in a draft until the footer reset confirmation', () => {
  const f = scriptFixture(), plan = materialFixture(1).plan, writes = [];
  const saved = { scriptId:f.script.id, presentation:{ titles:['LS8'], notes:{} }, plan,
    jobs:[{ id:'running', rows:[{ status:'rendering' }] }] };
  const ui = shallow(MixcutProductionWorkbench, { ...f, scripts:[f.script], stage:2, mixcut:saved, onChange:update => writes.push(update) });
  let page = component(ui.tree, 'MaterialPage');
  assert.equal(page.props.readOnly, false);
  page.props.setPresentation({ bgmId:'warm' }); ui.render();
  page = component(ui.tree,'MaterialPage');
  assert.equal(page.props.canContinue,false);
  assert.equal(page.props.presentation.bgmId,'warm');
  page.props.onStart(); ui.render();
  assert.deepEqual(writes, []);
  assert.ok(component(ui.tree, 'DailyResetDialog'));
  component(ui.tree,'DailyResetDialog').props.onCancel(); ui.render();
  assert.equal(component(ui.tree,'MaterialPage').props.canContinue,true);
  assert.equal(saved.jobs[0].rows[0].status,'rendering');
});

test('individual rejection forwards its reason, preserves retryable errors and has no batch approval', async () => {
  const calls = [];
  let failing = true;
  const job = { id:'review-job', rows:[undefined, 'pending', 'approved', 'rejected', undefined].map((decision,index) => ({
    id:'video-' + index, sequence:index + 1, status:'completed', result:{ src:'/final-' + index + '.mp4' }, review:{ decision } })) };
  const h = liveOutputPage({ jobs:[job] }, { review:async (...args) => {
    calls.push(args);
    if (failing) throw Error('保存失败');
    job.rows.find(row => row.id === args[1]).review = { decision:args[2], reason:args[3] };
    return job;
  } });
  selectLastOutputGroup(h);
  const button = label => elements(h.page.tree, item => item.type === 'button' && text(item) === label)[0];
  const review = () => component(outputCards(h.page.tree)[1], 'ProductionReviewActions');
  assert.equal(button('批量通过'), undefined);
  assert.equal(button('下载已通过视频及封面').props.className, 'dc-primary');
  await assert.rejects(review().props.onReview('rejected', '字幕错误'), /保存失败/); h.sync();
  assert.equal(review().props.busy, false);
  assert.equal(job.rows[1].review.decision, 'pending');
  assert.match(text(h.page.tree), /保存失败/);
  failing = false;
  await review().props.onReview('rejected', '字幕错误'); h.sync();
  assert.deepEqual(calls, [['review-job', 'video-1', 'rejected', '字幕错误'], ['review-job', 'video-1', 'rejected', '字幕错误']]);
  assert.deepEqual(job.rows[1].review, { decision:'rejected', reason:'字幕错误' });
  assert.equal(job.rows[0].review.decision, undefined);
  assert.equal(review().props.reason, '字幕错误');
  assert.equal(button('批量通过'), undefined);
});

test('section matching updates its gallery directly and restores the button after success or failure', async () => {
  const originalFrame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = callback => { callback(); return 1; };
  try {
    const f = materialFixture(2);
    const calls = [];
    let fail = false;
    const live = liveMaterialPage({ count: 2, plan: f.plan }, { replace: async (id, payload) => {
      calls.push(payload);
      if (fail) throw Error('匹配失败');
      return f.plan;
    } });
    const match = () => elements(live.page.tree, item => item.type?.name === 'MatchAssetsButton')[0];
    const pending = match().props.onMatchAssets(); live.sync();
    assert.equal(match().props.matchingAssets, true);
    assert.equal(match().props.disabled, true);
    assert.equal(component(live.page.tree, 'MixcutAssetPicker'), undefined);
    await pending; live.sync();
    assert.deepEqual(calls[0].replacements, [{ variantId: 'variant-1', shotId: 'shot-1', assetId: 'asset-2-shot-1' }]);
    assert.deepEqual(live.saved.materialCollections['variant-1']['shot-1'], ['asset-2-shot-1']);
    assert.equal(match().props.matchingAssets, false);
    assert.equal(match().props.disabled, false);
    const before = live.saved;
    fail = true;
    await match().props.onMatchAssets(); live.sync();
    assert.equal(live.saved, before);
    assert.equal(match().props.matchingAssets, false);
    assert.equal(match().props.disabled, false);
  } finally { globalThis.requestAnimationFrame = originalFrame; }
});

test('material tab count equals script count and switching selects that script copy, clips and notes', async () => {
  const { scripts } = scriptGroupsFixture(3), f = materialFixture(3);
  f.plan.variants.forEach((variant, index) => { variant.scriptId = scripts[index].id; variant.shots = f.shots; variant.candidates = f.plan.candidates; });
  const scriptCopies = Object.fromEntries(scripts.map((script, index) => [script.id, { presentation:{ titles:['第' + (index + 1) + '组花字'], notes:{ left:'第' + (index + 1) + '组备注' } } }]));
  const h = liveMaterialPage({ scriptGroupsEnabled:true, count:3, scriptId:scripts[0].id,
    previewScriptId:scripts[2].id, previewVariantId:f.plan.variants[2].variantId,
    presentation:{ titles:['默认花字'], notes:{} }, plan:f.plan, scriptCopies }, {}, { scripts });
  assert.equal(elements(h.page.tree, item => item.props.role === 'tab' && item.props['aria-selected'])[0].props.children, '第 1 组');
  for (let index = 0; index < scripts.length; index++) {
    const tabs = elements(h.page.tree, item => item.props.role === 'tab');
    assert.equal(tabs.length, scripts.length);
    tabs[index].props.onClick(); h.sync();
    const copy = elements(h.page.tree, item => item.props.className === 'mixcut-section-copy').map(text);
    assert.ok(copy[0].includes('第' + (index + 1) + '组'));
    const preview = component(h.page.tree, 'MixcutSequencePreview');
    assert.deepEqual(preview.props.materials, f.variants[index].materials);
    assert.equal(preview.props.presentation.titles[0], '第' + (index + 1) + '组花字');
    assert.equal(preview.props.presentation.notes.left, '第' + (index + 1) + '组备注');
    assert.equal(groupPanels(h.page.tree).length, 1);
  }
  assert.equal(h.saved.previewScriptId, scripts[2].id);
});

test('each group must be completed and confirmed before navigation, and only the final group matches materials', async () => {
  const { scripts } = scriptGroupsFixture(3), f = materialFixture(3), stages = [], confirmations = [], planned = [];
  let saved = { scriptGroupsEnabled:true, scriptId:scripts[0].id, count:3, presentation:{ titles:['预填花字'], notes:{} },
    scriptCopies:Object.fromEntries(scripts.map(script => [script.id, { presentation:{ titles:['预填花字'], notes:{} } }])) };
  let finish;
  const props = { projectId:'project', scheduleId:'schedule', scripts, task:{ quantity:3 }, stage:1, onChange:update => { saved = update(saved); },
    onConfirmScript:async ids => { confirmations.push(ids); return { scriptId:scripts[0].id, scriptRevision:1, nodes:[], commit() {} }; },
    onStageChange:stage => stages.push(stage), actions:{ plan:async (...args) => { planned.push(args); return new Promise(resolve => { finish = resolve; }); } } };
  const ui = shallow(MixcutProductionWorkbench, { ...props, mixcut:saved });
  const sync = () => ui.render({ ...props, mixcut:saved });
  const copy = () => component(ui.tree, 'CopyPage');
  const footer = () => elements(component(shallow(copy().type, copy().props).tree, 'DailyActionBar'), item => item.type === 'button' && item.props.className === 'dc-primary')[0];
  for (let index = 0; index < scripts.length; index++) {
    assert.equal(copy().props.selected.id, scripts[index].id);
    assert.equal(footer().props.disabled, true);
    await copy().props.onNext(); sync();
    assert.deepEqual(confirmations, []);
    const tabs = elements(ui.tree, item => item.props.role === 'tab');
    if (index < 2) {
      assert.equal(tabs[index + 1].props.disabled, true);
      tabs[index + 1].props.onClick(); sync();
      assert.equal(copy().props.selected.id, scripts[index].id);
      const focused = [];
      const domTabs = tabs.map((tab, n) => ({ disabled:tab.props.disabled, focus:() => focused.push(n), scrollIntoView() {} }));
      const parentElement = { querySelectorAll:() => domTabs };
      domTabs.forEach(tab => { tab.parentElement = parentElement; });
      tabs[index].props.onKeyDown({ key:'End', currentTarget:domTabs[index], preventDefault() {} }); sync();
      assert.equal(copy().props.selected.id, scripts[index].id, 'keyboard navigation cannot skip unfinished groups');
    }
    copy().props.change({ flowerConfirmedFor:JSON.stringify(['预填花字']) }, false); sync();
    assert.equal(footer().props.disabled, false);
    assert.equal(text(footer()), index < 2 ? '下一组' : '下一步：匹配素材');
    if (index < 2) {
      await copy().props.onNext(); sync();
      assert.deepEqual(confirmations, []);
      assert.deepEqual(planned, []);
      assert.deepEqual(stages, []);
    }
  }
  const pending = copy().props.onNext();
  await new Promise(resolve => setImmediate(resolve)); sync();
  await new Promise(resolve => setImmediate(resolve)); sync();
  assert.deepEqual(confirmations, [scripts.map(script => script.id)]);
  assert.equal(copy().props.busy.next, true);
  assert.equal(planned.length, 1);
  assert.equal(planned[0][1].run.count, 3);
  await copy().props.onNext();
  assert.equal(planned.length, 1, 'matching stays single-flight');
  finish(f.plan); await pending; await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(stages, [2]);
});

test('first matching after a script edit waits for the committed scripts and config to reach the service render', async () => {
  const f = scriptGroupsFixture(1), stages = [], requests = [];
  const script = f.scripts[0];
  const approved = { ...script, content:script.content + '\n补充已确认的产品细节。', production:{ ...script.production,
    revision:script.production.revision + 1, approvedRevision:script.production.revision + 1, status:'approved' } };
  let saved = f.saved, nodes = [script], persistedNodes = nodes;
  const props = { projectId:'project', scheduleId:'schedule', stage:1, task:{ quantity:1 }, scripts:[approved], scriptChanged:true,
    onChange:update => { saved = update(saved); },
    onConfirmScript:async () => ({ scriptId:approved.id, scriptRevision:approved.production.revision, nodes:[approved],
      commit:() => { persistedNodes = [approved]; } }),
    onStageChange:stage => stages.push(stage), actions:{ plan:async (_id, prepared) => {
      requests.push(prepared);
      assert.equal(nodes[0], approved, 'the service must observe the confirmed script before registering the plan');
      assert.equal(prepared.nodes, nodes);
      assert.equal(prepared.run, saved, 'use the configuration revision actually observed by the service');
      return materialFixture(1).plan;
    } } };
  const ui = shallow(MixcutProductionWorkbench, { ...props, nodes, mixcut:saved });
  component(ui.tree, 'CopyPage').props.onNext();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 0, 'dispatching a commit does not mean React has rendered it');
  nodes = persistedNodes;
  saved = { ...saved, configRevision:(saved.configRevision || 1) + 1 };
  ui.render({ ...props, nodes, mixcut:saved, scriptChanged:false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 1);
  assert.deepEqual(stages, [2]);
});

test('switching tasks while waiting for script confirmation never matches or navigates the replacement task', async () => {
  const f = scriptGroupsFixture(1), stages = [], requests = [];
  let saved = f.saved;
  const props = { projectId:'project', scheduleId:'schedule', stage:1, task:{ quantity:1 }, scripts:f.scripts,
    onChange:update => { saved = update(saved); },
    onConfirmScript:async () => ({ scriptId:f.scripts[0].id, scriptRevision:1, nodes:[], commit() {} }),
    onStageChange:stage => stages.push(stage), actions:{ plan:async () => { requests.push('plan'); return materialFixture(1).plan; } } };
  const ui = shallow(MixcutProductionWorkbench, { ...props, mixcut:saved });
  component(ui.tree, 'CopyPage').props.onNext();
  await new Promise(resolve => setImmediate(resolve));
  ui.render({ ...props, scheduleId:'replacement-task', scripts:[], mixcut:{} });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, []);
  assert.deepEqual(stages, []);
});

test('matching keeps the final group selected during script checks, shows progress only on its button and advances after success', async () => {
  const fixture = scriptGroupsFixture(3), stages = [], plan = materialFixture(3).plan;
  let scripts = fixture.scripts, saved = { ...fixture.saved, previewScriptId:scripts[2].id }, finishCheck, finishPlan;
  const props = { projectId:'project', scheduleId:'schedule', stage:1, task:{ quantity:3 },
    onChange:update => { saved = update(saved); }, onStageChange:stage => stages.push(stage),
    onConfirmScript:() => new Promise(resolve => { finishCheck = resolve; }),
    actions:{ plan:() => new Promise(resolve => { finishPlan = resolve; }) } };
  const ui = shallow(MixcutProductionWorkbench, { ...props, scripts, mixcut:saved });
  const sync = () => ui.render({ ...props, scripts, mixcut:saved });
  const copy = () => component(ui.tree, 'CopyPage');
  copy().props.onNext();
  // The real preflight checks each script in order and temporarily revokes readiness.
  for (const checking of [0, 2]) {
    scripts = fixture.scripts.map((script, index) => index === checking
      ? { ...script, production:{ ...script.production, status:'checking' } } : script);
    sync();
    assert.equal(copy().props.selected.id, fixture.scripts[2].id, 'checking must not jump back to an earlier group');
    const page = shallow(copy().type, copy().props);
    const button = primary(component(page.tree, 'DailyActionBar'));
    assert.equal(text(button), '正在匹配素材…');
    assert.equal(button.props.disabled, true);
    assert.equal(button.props['aria-busy'], true);
    assert.doesNotMatch(text(page.tree), /正在生成并预填写|请等待本组脚本生成完成/u);
    assert.deepEqual(stages, []);
  }
  scripts = fixture.scripts;
  finishCheck({ scriptId:scripts[0].id, scriptRevision:1, nodes:[], commit() {} });
  await new Promise(resolve => setImmediate(resolve)); sync();
  await new Promise(resolve => setImmediate(resolve)); sync();
  assert.equal(copy().props.busy.next, true, 'the same loading state continues through material matching');
  finishPlan(plan);
  await new Promise(resolve => setImmediate(resolve)); sync();
  assert.deepEqual(stages, [2], 'matching automatically enters the third step');
  assert.equal(copy().props.busy.next, false);
});

test('editing confirmed titles locks later groups again and stale preview selection falls back to the unfinished group', () => {
  const h = scriptGroupsFixture();
  component(h.ui.tree, 'CopyPage').props.setPresentation({ titles:['重新修改'] }); h.sync();
  assert.equal(component(h.ui.tree, 'CopyPage').props.copyState.ready, false);
  assert.equal(elements(h.ui.tree, item => item.props.role === 'tab')[1].props.disabled, true);
  component(h.ui.tree, 'CopyPage').props.onNext(); h.sync();
  assert.equal(component(h.ui.tree, 'CopyPage').props.selected.id, 'script-1');
});

test('generating, failed, empty and incomplete scripts cannot advance even with confirmed flower copy', () => {
  const h = scriptGroupsFixture(1), original = h.scripts[0];
  const cases = [
    { ...original, production:{ ...original.production, status:'generating' } },
    { ...original, production:{ ...original.production, status:'failed' } },
    { ...original, content:'' },
    { ...original, content:original.content.replace(/旁白：[^\n]+$/u, '旁白：') },
    { ...original, content:'镜头1｜开头\n旁白：开头\n\n镜头2｜中段\n旁白：中段\n\n镜头3｜结尾\n旁白：结尾' },
  ];
  for (const script of cases) {
    const stages = [], plans = [];
    const { child, page } = childPage({ scripts:[script], mixcut:h.saved, onStageChange:stage => stages.push(stage), actions:{ plan:() => plans.push('plan') } }, 'CopyPage');
    assert.equal(child.props.copyState.ready, false);
    child.props.onNext();
    const button = elements(component(page.tree, 'DailyActionBar'), item => item.type === 'button' && item.props.className === 'dc-primary')[0];
    assert.equal(Boolean(button.props.disabled), true);
    assert.deepEqual(stages, []);
    assert.deepEqual(plans, []);
  }
});

test('adding and matching a section exclude videos already used in the other two sections', async () => {
  const f = materialFixture(1), calls = [];
  const [opening, middle, ending] = f.variants[0].materials;
  const extra = { assetId:'fresh-middle', src:'/fresh-middle.mp4', duration:20, contentFingerprint:'fresh-file' };
  f.plan.candidates = f.shots.map(shot => ({ shotId:shot.id, assets:[opening,middle,ending,extra] }));
  const h = liveMaterialPage({ plan:f.plan, count:1 }, { replace:async (id, payload) => {
    calls.push(payload);
    f.variants[0].materials[1] = { ...extra, shotId:'shot-2', shotDuration:3 };
    return f.plan;
  } });
  const lists = [0,1,2].map(section => galleryCards(h.page.tree, section).map(card => card.props.asset.assetId));
  assert.equal(new Set(lists.flat()).size, lists.flat().length);
  elements(h.page.tree, item => item.props['aria-label'] === '添加视频素材：中段')[0].props.onClick({ currentTarget:{ focus() {} } }); h.sync();
  const picker = component(h.page.tree, 'MixcutAssetPicker');
  assert.ok(!picker.props.assets.some(asset => [opening.assetId,ending.assetId].includes(asset.assetId)));
  await assert.rejects(picker.props.onSave(opening), /已用于其他分区/u);
  assert.deepEqual(calls, []);
  picker.props.onClose(); h.sync();
  const match = elements(h.page.tree, item => item.type?.name === 'MatchAssetsButton' && item.props.ariaLabel === '匹配素材：中段')[0];
  const previousFrame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = callback => setTimeout(callback, 0);
  try { await match.props.onMatchAssets(); h.sync(); }
  finally { globalThis.requestAnimationFrame = previousFrame; }
  assert.deepEqual(calls[0].replacements, [{ variantId:'variant-1', shotId:'shot-2', assetId:'fresh-middle' }]);
  assert.deepEqual(f.variants[0].materials.map(asset => asset.assetId), [opening.assetId,'fresh-middle',ending.assetId]);
});


test('regenerating a group clears its confirmation and a missing group blocks final matching', async () => {
  const h = scriptGroupsFixture(1);
  await component(h.ui.tree, 'CopyPage').props.onGenerateScript(h.scripts[0].id); h.sync();
  assert.equal(component(h.ui.tree, 'CopyPage').props.copyState.ready, false);
  assert.equal(h.saved.scriptCopies[h.scripts[0].id].flowerConfirmedFor, '');
  const stages = [], plans = [];
  const complete = scriptGroupsFixture(1);
  const { child, page } = childPage({ scripts:complete.scripts, mixcut:complete.saved, task:{ quantity:2 },
    onStageChange:stage => stages.push(stage), actions:{ plan:() => plans.push('plan') } }, 'CopyPage');
  assert.equal(child.props.copyState.ready, true);
  assert.equal(elements(component(page.tree, 'DailyActionBar'), item => item.type === 'button' && item.props.className === 'dc-primary')[0].props.disabled, true);
  await child.props.onNext();
  assert.deepEqual(stages, []);
  assert.deepEqual(plans, []);
});

test('submitting a batch immediately shows queued progress in every draw slot before the job arrives', () => {
  const { child, page } = childPage({ stage:3, mixcut:{ count:5 },
    nodes:[{ id:'schedule', production:{ rows:[{ drawCount:4 }] } }] }, 'OutputPage');
  page.render({ ...child.props, submitting:true });
  const cards = outputCards(page.tree);
  assert.equal(cards.length, 20);
  assert.ok(cards.every(card => card.props['data-state'] === 'generating' && card.props['aria-busy']));
  assert.equal(elements(page.tree, item => item.type?.name === 'DrawPlaceholder').length, 0);
  const progress = elements(page.tree, item => item.type?.name === 'VideoGenerationState');
  assert.equal(progress.length, 20);
  assert.ok(progress.every(item => item.props.queued && item.props.progress === 0));
  const queued = shallow(progress[0].type, progress[0].props);
  assert.match(text(queued.tree), /排队中0%/u);
  assert.doesNotMatch(text(page.tree), /暂无混剪成片|待生成/u);
});

test('mixcut output grid preserves four draw slots per group during generation and single-slot replacement', () => {
  const rows = Array.from({ length:5 },(_,index) => Array.from({ length:4 },(_,draw) => ({
    id:'row-' + index + '-' + draw,variantId:'variant-' + index,sequence:index + 1,drawIndex:draw + 1,
    status:draw === 3 ? 'queued' : 'completed',result:draw === 3 ? undefined : { src:'/g' + index + '-d' + draw + '.mp4' },
  }))).flat();
  const h = liveOutputPage({ count:5,jobs:[{ id:'all-draws',rows }] },{}, { nodes:[{ id:'schedule',production:{ rows:[{ drawCount:4 }] } }] });
  const assertSlots = expected => {
    const cards = outputCards(h.page.tree);
    assert.equal(cards.length, 20);
    assert.deepEqual(cards.map(card => card.props['data-variant-id']), expected.map(row => row.variantId));
    assert.deepEqual(cards.map(card => elements(card, item => item.props.className === 'oral-output-number')[0].props.children),
      expected.map((_, index) => index + 1));
    assert.deepEqual(cards.map(card => component(card, 'VideoPlayer')?.props.src), expected.map(row => row.result?.src));
    assert.deepEqual(cards.map(card => Boolean(card.props['aria-busy'])), expected.map(row => row.status === 'queued'));
  };
  assertSlots(rows);
  const old = rows[8];
  h.setRun({ ...h.saved,jobs:[{ id:'replacement',regeneratedFrom:{ jobId:'all-draws',rowId:old.id },rows:[{ ...old,id:'new-row',status:'queued',result:undefined }] },...h.saved.jobs] });
  h.sync();
  const replaced = rows.slice();
  replaced[8] = h.saved.jobs[0].rows[0];
  assertSlots(replaced);
});

test('mixcut grid footer returns to materials and downloads only approved outputs across groups', async () => {
  const exits = [], downloads = [];
  const rows = [1,2,3].map(sequence => ({ id:'result-'+sequence, sequence, status:'queued' }));
  const h = liveOutputPage({ count:3, jobs:[{ id:'outputs', rows }] }, {download:(...args) => downloads.push(args)},
    { onStageChange:stage => exits.push(stage) });
  const buttons = () => elements(component(h.page.tree,'DailyActionBar'),item => item.type === 'button');
  assert.deepEqual(buttons().map(text), ['上一步', '下载已通过视频及封面']);
  assert.equal(downloadSelected(h.page.tree).props.disabled,true);
  h.setRun({ count:3, jobs:[{ id:'outputs', rows:rows.map(row => row.sequence === 2 ? row :
    { ...row, status:'completed', result:{ src:'/' + row.id + '.mp4' }, review:{ decision:'approved' } }) }] });
  h.sync();
  assert.ok(!downloadSelected(h.page.tree).props.disabled);
  await downloadSelected(h.page.tree).props.onClick();
  assert.deepEqual(downloads, [['outputs', ['result-1','result-3']]]);
  assert.deepEqual(exits, []);
  buttons()[0].props.onClick();
  assert.deepEqual(exits, [2]);
});

test('unchanged finished mixcut materials show next and reopen saved output without regeneration', () => {
  for (const readOnly of [false,true]) {
    const calls=[],stages=[],plan={ ...materialFixture(3).plan,planToken:'saved-plan',configToken:'saved-config' };
    const jobs=[{ id:'saved-output',planToken:plan.planToken,configToken:plan.configToken,rows:[{ id:'done',status:'completed' }] }];
    const h=liveMaterialPage({ count:3,plan,jobs },{ start:()=>calls.push('start') },{ readOnly,onStageChange:stage=>stages.push(stage) });
    assert.equal(text(primary(h.page.tree)),'下一步','any unchanged material group can reopen saved results');
    elements(h.page.tree,item => item.props.role === 'tab')[1].props.onClick(); h.sync();
    assert.equal(text(primary(h.page.tree)),'下一步');
    assert.equal(primary(h.page.tree).props.disabled,false);
    primary(h.page.tree).props.onClick(); h.sync();
    assert.deepEqual(stages,[3]); assert.deepEqual(calls,[]); assert.equal(h.saved.jobs,jobs);
  }
});

test('confirming edited materials during an old render commits once and continues through the existing start path', async () => {
  const f=scriptFixture(),plan=materialFixture(1).plan,starts=[],stages=[];
  let saved={ scriptId:f.script.id,presentation:{ titles:['LS8'],notes:{} },plan,jobs:[{ id:'old-running',rows:[{ status:'rendering' }] }] };
  const props={ ...f,scripts:[f.script],stage:2,onChange:update=>{ saved=update(saved); },onStageChange:step=>stages.push(step),actions:{ start:async()=>{ starts.push('start');return { id:'new-job' }; } } };
  const ui=shallow(MixcutProductionWorkbench,{ ...props,mixcut:saved });
  component(ui.tree,'MaterialPage').props.setPresentation({ bgmId:'warm' }); ui.render();
  component(ui.tree,'MaterialPage').props.onStart(); ui.render();
  assert.deepEqual(starts,[]); assert.equal(saved.jobs[0].id,'old-running');
  component(ui.tree,'DailyResetDialog').props.onConfirm(); ui.render({ ...props,mixcut:saved });
  await new Promise(resolve=>setTimeout(resolve,0)); ui.render({ ...props,mixcut:saved });
  assert.deepEqual(starts,['start']); assert.deepEqual(stages,[3]);
  assert.equal(saved.presentation.bgmId,'warm'); assert.deepEqual(saved.jobs,[]);
  assert.ok(saved.ignoredJobIds.includes('old-running'));
});

test('a completed mixcut has a thumbnail and can be reviewed while siblings render', async () => {
  const job = { id:'partial', rows:[
    { id:'done', sequence:1, status:'completed', result:{src:'/video.mp4'}, cover:{file:'cover.png',src:'/cover.png'} },
    { id:'busy', sequence:2, status:'rendering', progress:42 },
  ] };
  const calls = [];
  const h = liveOutputPage({count:2, jobs:[job]}, {review:(...args) => { calls.push(args); return job; }});
  const [ready, pending] = outputCards(h.page.tree);
  assert.equal(component(pending, 'ProductionReviewActions'), undefined);
  const review = component(ready, 'ProductionReviewActions');
  assert.ok(!review.props.disabled);
  assert.ok(!resultButton(ready, '重新生成第 1 组成片').props.disabled);
  await review.props.onReview('rejected', '字幕有误');
  assert.deepEqual(calls, [['partial','done','rejected','字幕有误']]);
  const thumb = resultButton(ready, '查看第 1 组封面');
  const image = elements(thumb, el => el.type === 'img')[0];
  assert.equal(image.props.src, '/cover.png');
  assert.deepEqual([image.props.width, image.props.height], ['48', '64']);
  thumb.props.onClick(); h.sync();
  assert.deepEqual(elements(component(h.page.tree,'Modal'), el => el.type === 'img').map(el => el.props.src), ['/cover.png']);
});
