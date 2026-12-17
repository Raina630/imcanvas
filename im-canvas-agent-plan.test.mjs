import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPlanToCanvas, createAgentPlan, startAgentPlan, advanceAgentTasks, restoreAgentPlanMessage } from './im-canvas-agent-plan.js';
import { createHumanNodePrompts } from './im-canvas-human-brief.js';
import { connectedAssets } from './im-canvas-connected-assets.js';
import { draftFromNode, withConnectedInputs } from './im-canvas-generation-draft.js';
import { nodeBounds, nodeSize } from './im-canvas-human-nodes.js';

const emptyCanvas = { nodes: [], nodeEdges: [], lastNodeNumbers: {}, groupNames: { byId: {} } };
const makePlan = (brief, options) => createAgentPlan({ id: 'plan', brief, mode: 'auto', ...options });
const kinds = brief => makePlan(brief)?.steps.map(step => step.kind);

test('pending historical human plans create one three-view image and remap downstream video inputs', () => {
  const plan = makePlan('制作数字人，再生成一段口播视频', {intent:'digital-human'});
  const oldViews = ['front','side','back'].map(role => ({ id:'plan-' + role, role, kind:'图片',
    title:'数字人' + role, dependencies:['plan-portrait'] }));
  const legacy = { ...plan, steps:plan.steps.flatMap(step => step.role === 'views' ? oldViews :
    step.role === 'video' ? [{ ...step, dependencies:[...oldViews.map(item => item.id), 'plan-voice'] }] : [step]) };
  const proposal = {kind:'agent-plan', plan:legacy};
  const restored = restoreAgentPlanMessage(proposal, new Set());
  assert.deepEqual(restored.plan.steps.map(step => step.role), ['portrait','views','voice','video']);
  assert.deepEqual(restored.plan.steps.at(-1).dependencies, ['plan-views','plan-voice']);
  assert.equal(restoreAgentPlanMessage(restored, new Set()), restored);
  const started = startAgentPlan(emptyCanvas, legacy, undefined, 0);
  assert.deepEqual(started.nodes.map(node => node.id), restored.plan.steps.map(step => step.id));
  assert.equal(started.nodeEdges.filter(edge => edge.from === 'plan-views' && edge.to === 'plan-video').length, 1);

  const queued = { ...proposal, started:true, expanded:true, prepareAt:0 };
  const prepared = restoreAgentPlanMessage(queued, new Set());
  const added = addPlanToCanvas(emptyCanvas, prepared.plan, undefined, {run:'portrait', now:0});
  assert.equal(added.nodes.filter(node => node.agentTask).length, 1);
  assert.ok(added.nodes.some(node => node.humanRole === 'views'));
  const completed = { ...queued, prepareAt:undefined };
  assert.equal(restoreAgentPlanMessage(completed, new Set(['plan-side'])), completed);
  assert.equal(restoreAgentPlanMessage(completed, new Set()), completed);
  assert.deepEqual(restoreAgentPlanMessage(completed, new Set(['plan-views'])).plan.steps, restored.plan.steps);
});
const run = plan => {
  let nodes = startAgentPlan(emptyCanvas, plan, { x: 0, y: 0 }, 0).nodes;
  for (let i = 0; i < plan.steps.length; i++) nodes = advanceAgentTasks(nodes, (i + 1) * 1000);
  return nodes;
};

test('selects deliverables from the brief, distinguishing sources, scripts and exclusions', () => {
  assert.deepEqual(kinds('帮我为产品写宣传文案'), ['文本']);
  assert.deepEqual(kinds('给智己 LS6 写一支 15 秒的竖屏短片脚本，写出画面、旁白和字幕。'), ['文本']);
  assert.deepEqual(kinds('根据视频生成一张海报，不要配音和音乐'), ['图片']);
  assert.deepEqual(kinds('把现有脚本拆成分镜'), ['分镜']);
  assert.deepEqual(kinds('生成音乐'), ['音频']);
  assert.deepEqual(kinds('生成数字人形象'), ['图片', '图片', '音频']);
  assert.deepEqual(kinds('以我引用的车型图片制作一张海报，上方留白方便后续添加标题。'), ['图片']);
  assert.equal(makePlan('你好'), null);
});

test('executes prerequisite stages once, resumes from persisted nodes and transfers concrete results', () => {
  const plan = makePlan('为春日露营制作 15 秒营销视频，先写脚本和规划 6 个分镜，制作关键帧和配音，最后生成视频。',
    { models: { 图片: 'Whee', 视频: 'Seedance 2.0', 音频: '音频测试模型' } });
  const created = startAgentPlan(emptyCanvas, plan, { x: 45, y: 60 }, 0);
  assert.equal(created.nodes[0].agentTask.status, 'running');
  assert.equal(advanceAgentTasks(created.nodes, 999)[0].agentTask.status, 'running');
  assert.ok(created.nodes.slice(1).every(node => node.agentTask.status === 'queued'));
  assert.ok(created.nodeEdges.length >= created.nodes.length - 1);
  assert.deepEqual(startAgentPlan(created, plan), {});
  const resumed = advanceAgentTasks(JSON.parse(JSON.stringify(created.nodes)), 1000);
  assert.equal(resumed[0].agentTask.status, 'done');
  assert.ok(resumed[0].content.includes('春日露营'));
  assert.equal(resumed[1].agentTask.status, 'running');
  assert.equal(resumed[1].agentTask.readyAt, 2000);
  const nodes = run(plan);
  assert.ok(nodes.every(node => node.agentTask.status === 'done'));
  const board = nodes.find(node => node.kind === '分镜');
  assert.equal(board.storyboardPlan.shots.length, 6);
  assert.equal(board.storyboardPlan.shots.at(-1).end, 15);
  const img = nodes.find(node => node.kind === '图片');
  assert.deepEqual(nodeSize(img), { width: 300, height: 169 });
  assert.ok(img.x > board.x + nodeSize(board).width);
  const boxes = nodes.map(nodeBounds);
  for (const [index, a] of boxes.entries()) {
    for (const b of boxes.slice(index + 1)) {
      assert.ok(a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height);
    }
  }
  assert.equal(img.agentTask.draft.settings.model, 'Whee');
  assert.ok(img.content.includes('镜头01'));
  const video = nodes.at(-1);
  assert.equal(video.agentTask.draft.settings.model, 'Seedance 2.0');
  assert.equal(video.agentTask.draft.settings.duration, 15);
  assert.equal(video.agentTask.draft.references.find(ref => ref.nodeId === img.id).id, img.generatedPreview.items[0].id);
  assert.equal(nodes.find(node => node.kind === '音频').agentTask.draft.settings.model, '音频测试模型');
  assert.ok(video.generatedPreview.items.length);
  assert.equal(advanceAgentTasks(nodes, 10000), nodes);
});

test('uses stored references as inputs and leaves a missing first frame for the user to supply', () => {
  const brief = '根据图片生成视频，画幅 9:16，6 秒';
  assert.ok(makePlan(brief).missingInput);
  assert.ok(makePlan('用我引用的车型图片制作一张 3:4 竖版海报。').missingInput);
  assert.equal(makePlan('制作一张 3:4 竖版海报。').missingInput, '');
  const name = '参考视频截图.jpg', prompt = '@' + name + ' ' + brief;
  const plan = makePlan(prompt, { mentions: [{ id: 'img-1', name, type: 'image', source: 'project', projectId: 'p', start: 0, end: name.length + 1 }] });
  assert.equal(plan.missingInput, '');
  assert.deepEqual(plan.steps.map(step => step.kind), ['视频']);
  const [node] = run(plan);
  assert.equal(node.agentTask.draft.settings.referenceMode, '图生视频');
  assert.equal(node.agentTask.draft.settings.aspectRatio, '9:16');
  assert.equal(node.agentTask.draft.references[0].id, 'img-1');
});

test('deletion, replacement and cleared preview data cannot restart or crash dependent tasks', () => {
  const plan = makePlan('做一个数字人');
  const { nodes } = startAgentPlan(emptyCanvas, plan, { x: 0, y: 0 }, 0);
  const [portrait, views] = nodes;
  assert.equal(advanceAgentTasks([views], 1000)[0].agentTask.status, 'failed');
  const done = { ...portrait, agentTask: { ...portrait.agentTask, status: 'done' } };
  assert.equal(advanceAgentTasks([done, views], 1000)[1].agentTask.status, 'failed');
  const media = { id: 'uploaded', source: 'project', projectId: 'p', type: 'image', name: '人像' };
  const changed = advanceAgentTasks([{ ...done, media }, views], 1000);
  assert.equal(changed[1].agentTask.draft.references[0].id, media.id);
});

test('a described character starts its portrait in either mode and leaves dependent nodes ready for manual generation', () => {
  const brief = '生成数字人：戴眼镜的讲解员，服装参考 @工装。';
  const start = brief.indexOf('@');
  const mention = { id: 'uniform', source: 'project', projectId: 'p', type: 'image', name: '工装', start, end: start + 3 };
  const prompts = createHumanNodePrompts(brief, { name: '真人写实' });
  const characterRoles = text => makePlan(text, { humanPrompts: prompts, intent: 'digital-human' }).steps.map(step => step.role);
  assert.deepEqual(characterRoles('一位短发的视频博主，动画风格'), ['portrait', 'views', 'voice']);
  assert.deepEqual(characterRoles('一位短发的视频博主，再制作一条口播短片'), ['portrait', 'views', 'voice', 'video']);
  for (const mode of ['manual', 'auto']) {
    const plan = makePlan(brief, { mode, humanPrompts: prompts, mentions: [mention] });
    const prepared = addPlanToCanvas(emptyCanvas, plan, undefined, { run: 'portrait', now: 0 });
    assert.equal(prepared.nodeEdges.length, 2);
    assert.equal(prepared.nodes[0].agentTask.status, 'running');
    assert.equal(prepared.nodes[0].agentTask.draft.humanRole, 'portrait');
    assert.deepEqual(addPlanToCanvas(prepared, plan, undefined, { run: 'portrait' }), {});
    const nodes = advanceAgentTasks(JSON.parse(JSON.stringify(prepared.nodes)), 1000);
    const [portrait] = nodes;
    assert.equal(portrait.agentTask.status, 'done');
    assert.equal(portrait.generatedPreview.items.length, 1);
    assert.equal(advanceAgentTasks(nodes, 10000), nodes);
    for (const [i, step] of plan.steps.entries()) {
      const node = nodes[i];
      if (step.role === 'views') {
        const portraitRef = node.promptMentions[1];
        assert.equal(portraitRef.id, portrait.id);
        assert.equal(node.content.slice(portraitRef.start, portraitRef.end), '@' + portrait.title);
        assert.ok(node.content.startsWith(prompts.views));
      } else assert.equal(node.content, prompts[step.role]);
      const ref = node.promptMentions[0];
      assert.equal(node.content.slice(ref.start, ref.end), '@工装');
      if (step.role === 'portrait') continue;
      assert.equal(node.agentTask, undefined);
      assert.equal(node.generatedPreview, undefined);
      const inputs = connectedAssets(nodes, prepared.nodeEdges, node.id, {
        catalog: [{ ...mention, src: 'uniform.jpg' }]
      });
      const draft = draftFromNode(withConnectedInputs(node, inputs), {});
      if (step.role === 'views') assert.equal(draft.humanRole, 'views');
      assert.ok(draft.references.some(input => input.id === mention.id));
      assert.ok(draft.references.some(input => input.nodeId === portrait.id && input.id === portrait.generatedPreview.items[0].id));
    }
  }
  const videoPlan = makePlan('制作数字人：一位短发的视频博主，再制作一条口播短片', { humanPrompts: prompts });
  const videoNodes = addPlanToCanvas(emptyCanvas, videoPlan, undefined, { run: 'portrait', now: 0 }).nodes;
  assert.equal(advanceAgentTasks(videoNodes, 1000).at(-1).agentTask, undefined);
});
