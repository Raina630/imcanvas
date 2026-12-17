import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStoryboard, resolveStoryboardPlan } from './im-canvas-storyboard.js';
import { storyboardExampleFields, storyboardExampleScript } from './im-canvas-storyboard-example.js';
import { finishStoryboardWorkflows } from './im-canvas-storyboard-workflow.js';
import { canvasHistoryReducer, createCanvasHistory } from './im-canvas-history.js';

const reference = { source: 'public', type: 'image', id: 'asset1', name: '参考图', start: 2, end: 6 };
const form = { idea: '参考@参考图，城市夜景', ideaMentions: [reference], tone: '电影感', duration: 15 };
const board = { id: 'board', kind: '分镜', x: 10, y: 50, storyboardPending: { form, readyAt: 100 } };
const initial = { nodes: [board], nodeEdges: [], lastNodeNumbers: {}, groupNames: { byId: {}, nextNumber: 1, nextManualNumber: 1 } };

test('settling a brief publishes an editable plan without expanding the canvas', () => {
  assert.equal(finishStoryboardWorkflows(initial, 99), initial);
  const state = finishStoryboardWorkflows(initial, 100);
  assert.equal(state.nodes.length, 1);
  assert.equal(state.nodeEdges, initial.nodeEdges);
  assert.equal(state.groupNames, initial.groupNames);
  const result = state.nodes[0];
  assert.equal(result.storyboardPending, undefined);
  assert.equal(result.storyboardLastExpansion, undefined);
  const plan = result.storyboardPlan;
  assert.equal(plan.revision, 1);
  assert.equal(plan.shots.length, 8);
  assert.equal(plan.sections.length, 1);
  assert.equal(plan.brief.tone, '电影感');
  const [scene] = plan.assets;
  assert.equal(scene.type, 'scene');
  assert.equal(scene.source, 'ai');
  assert.match(scene.prompt, /参考@参考图，城市夜景/u);
  for (const mention of scene.promptMentions) assert.equal(scene.prompt.slice(mention.start, mention.end), '@参考图');
  assert.equal(finishStoryboardWorkflows(state, 200), state);
});

test('script mode uses the submitted script and deduplicates named characters, places and props', () => {
  const script = '镜头1：街角两人交谈。人物：阿禾、小易；场景：茶馆；道具：茶杯\n镜头2：茶馆里，小易站起。人物：小易；场景：茶馆';
  const result = finishStoryboardWorkflows({ ...initial, nodes: [{ ...board, storyboardPlan: { revision: 2 },
    storyboardPending: { form: { mode: 'script', idea: '其他创意', script, tone: '水墨' }, readyAt: 100 } }] }, 100);
  const plan = result.nodes[0].storyboardPlan;
  assert.equal(plan.revision, 3);
  assert.equal(plan.mode, 'script');
  assert.equal(plan.style, '水墨');
  assert.equal(plan.shots.length, 2);
  assert.deepEqual(plan.assets.map(asset => asset.name), ['阿禾', '小易', '茶馆', '茶杯']);
  assert.deepEqual(plan.shots[1].assetIds, [plan.assets[1].id, plan.assets[2].id]);
});

test('authored reference prompts and complete storyboard instructions survive parsing, shot edits and uploads', () => {
  const plan = buildStoryboard({ mode: 'script', script: storyboardExampleScript });
  assert.equal(plan.title, '巷口糖香');
  assert.deepEqual(plan.assets.map(asset => [asset.type, asset.name]), [['character', '阿柚'], ['character', '陈婆'], ['scene', '老巷口']]);
  const blocks = storyboardExampleScript.trim().split(/^#[^#\n]+#\s*$/mu).slice(1).map(block => block.trim());
  assert.deepEqual(plan.assets.map(asset => asset.prompt), blocks.slice(0, 3));
  assert.equal(plan.sections[0].compositePrompt, blocks[3]);
  assert.equal(plan.shots.length, 8);
  assert.match(plan.shots[4].description, /小朋友，吃糖吗/u);
  assert.equal(plan.shots[7].description, '全景，拉远，夕阳下阿柚剥开糖塞进嘴里，对着陈婆笑出梨涡');
  const media = { source: 'project', projectId: 'test', id: 'face', name: '定妆图.png' };
  const shots = plan.shots.map(shot => shot.number === 4 ? { ...shot, description: '糖纸特写。' } : shot);
  const assets = plan.assets.map((asset, index) => index === 0 ? { ...asset, source: 'upload', media } : asset);
  const revised = resolveStoryboardPlan({ storyboardPlan: { ...plan, shots, assets } });
  assert.equal(revised.assets[0].media, media);
  assert.equal(revised.sections[0].compositePrompt, blocks[3].replace(plan.shots[3].description, '糖纸特写。'));
  assert.equal(resolveStoryboardPlan({storyboardPlan: revised}), revised);
  const withTone = buildStoryboard({ mode: 'script', script: storyboardExampleScript.replace(/^#([^#]+)#$/gmu, '**#$1#**'), tone: '铅笔素描' });
  assert.equal(withTone.shots.length, 8);
  assert.ok(withTone.assets.every(asset => asset.prompt.includes('风格：铅笔素描')));
  assert.match(withTone.sections[0].compositePrompt, /整体风格：铅笔素描。迷路的小阿柚/u);
  const again = { ...board, storyboardPlan: revised, storyboardPending: { form: plan.brief, readyAt: 100 } };
  assert.equal(finishStoryboardWorkflows({ ...initial, nodes: [again] }, 100).nodes[0].storyboardPlan.assets[0].media, media);
});

test('legacy plans acquire metadata without regenerating saved shot descriptions', () => {
  assert.equal(resolveStoryboardPlan({}), null);
  const brief = { idea: '小狗在海边奔跑', tone: '轻松' };
  const { shots, mode, duration, model } = buildStoryboard(brief);
  const node = { storyboardForm: brief, storyboardPlan: { revision: 5, mode, duration, model, shots } };
  const plan = resolveStoryboardPlan(node);
  assert.equal(plan.revision, 5);
  assert.deepEqual(plan.shots.map(shot => shot.description), shots.map(shot => shot.description));
  assert.deepEqual(plan.assets.map(asset => asset.name), ['小狗','海边']);
});

test('the 15-second example idea keeps its submitted form while using the authored images and eight-shot sheet', () => {
  const expected = buildStoryboard({ mode: 'script', script: storyboardExampleScript });
  const examples = [{ idea: storyboardExampleFields.idea }, { ...storyboardExampleFields, script: '另一份未启用的脚本', model: 'GVLM 3.1' }];
  for (const form of examples) {
    const plan = buildStoryboard(form);
    assert.equal(plan.mode, 'auto');
    assert.equal(plan.brief.idea, form.idea);
    assert.equal(plan.brief.script, form.script || '');
    assert.equal(plan.brief.genre, form.genre || '');
    if (form.model) assert.equal(plan.model, form.model);
    assert.equal(plan.title, '巷口糖香');
    assert.equal(plan.style, expected.style);
    assert.deepEqual(plan.assets, expected.assets);
    assert.deepEqual(plan.shots, expected.shots);
    assert.deepEqual(plan.sections, expected.sections);
  }
  const matchingTone = buildStoryboard({ mode: 'script', script: storyboardExampleScript, tone: storyboardExampleFields.tone });
  assert.deepEqual(matchingTone.assets, expected.assets);
  assert.equal(matchingTone.sections[0].compositePrompt, expected.sections[0].compositePrompt);
  for (const key of ['idea', 'genre', 'tone', 'characters', 'requirements']) {
    const modified = buildStoryboard({ ...storyboardExampleFields, [key]: storyboardExampleFields[key] + '，自定义修改' });
    assert.equal(modified.sections[0].compositePrompt, undefined);
  }
  const longer = buildStoryboard({ ...storyboardExampleFields, duration: 30 });
  assert.equal(longer.shots.length, 16);
  assert.equal(longer.sections[0].compositePrompt, undefined);
});

test('an undone or removed pending board cannot create late nodes', () => {
  const before = { ...initial, nodes: [{ id: 'board', kind: '分镜', x: 10, y: 50 }] };
  let history = createCanvasHistory(before);
  history = canvasHistoryReducer(history, { type: 'edit', update: () => ({ nodes: [board] }) });
  history = canvasHistoryReducer(history, { type: 'undo' });
  history = canvasHistoryReducer(history, { type: 'settle', update: state => finishStoryboardWorkflows(state, 100) });
  assert.equal(history.present.nodes.length, 1);
  assert.equal(history.present.nodeEdges.length, 0);
  assert.equal(finishStoryboardWorkflows({ ...initial, nodes: [] }, 100).nodes.length, 0);
});
