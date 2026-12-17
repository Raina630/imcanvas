import assert from 'node:assert/strict';
import test from 'node:test';
import { createGenerationDraft, defaultVideoMode, draftFromNode, estimateGenerationCredits, nodePromptMentions, withConnectedInputs, withHumanImageRole } from './im-canvas-generation-draft.js';

test('portrait image generation survives node rename, ungrouping, and restoration of a previously submitted draft', () => {
  const inputs = { kind: '图片', title: '已改名', content: '新的人物描述' };
  for (const node of [
    { ...inputs, id: 'n1', agentTask: { role: 'portrait' } },
    { ...inputs, id: 'n2', humanRole: 'portrait' },
    { ...inputs, id: 'agent-abc-portrait' },
    { ...inputs, id: 'human-abc-option-0-portrait', groupId: null }
  ]) {
    const draft = draftFromNode(node, {});
    assert.equal(draft.humanRole, 'portrait');
    const saved = { ...draft, prompt: '上次提交的描述' };
    delete saved.humanRole;
    assert.deepEqual(withHumanImageRole(saved, node), { ...saved, humanRole: 'portrait' });
    assert.equal(withHumanImageRole(draft, node), draft);
  }
  assert.equal(draftFromNode({ ...inputs, id: 'agent-abc-views' }, {}).humanRole, 'views');
  for (const id of ['ordinary-image', 'ordinary-portrait']) {
    assert.equal(draftFromNode({ ...inputs, id }, {}).humanRole, undefined);
  }
});

test('a saved draft retains the submitted parameters and portable media references after subsequent edits', () => {
  const node = { id: 'n1', title: '道路镜头', kind: '视频', media: {
    source: 'project', projectId: 'ls8', id: 'input', name: '运镜.mp4', src: 'blob:old' } };
  const references = [{ source: 'public-person', id: 'actor', type: 'person', name: '演员', src: 'blob:portrait' }];
  const settings = { model: 'Seedance 2.0 Mini', camera: { angle: '俯视' }, sound: false };
  const draft = createGenerationDraft({ node, prompt: '  沿山路行驶  ', references, settings, quantity: 2 });
  node.title = '新镜头'; node.media.name = '变更.mp4'; references[0].name = '新演员'; settings.camera.angle = '平视';
  assert.equal(draft.status, 'draft');
  assert.equal(draft.quantity, 2);
  assert.equal(draft.nodeTitle, '道路镜头');
  assert.equal(draft.prompt, '沿山路行驶');
  assert.deepEqual(draft.media, { source: 'project', projectId: 'ls8', id: 'input', name: '运镜.mp4', type: 'video' });
  assert.deepEqual(draft.references, [{ source: 'public-person', id: 'actor', type: 'person', name: '演员' }]);
  assert.equal(draft.settings.camera.angle, '俯视');
  assert.equal(draft.settings.sound, false);
  assert.equal(JSON.stringify(draft).includes('blob:'), false);
});

test('supports reference-only drafts and rejects empty or invalid requests', () => {
  const node = { id: 'n2', kind: '图片' };
  const reference = { source: 'sample', id: 'sample1', name: '示例', type: 'image' };
  const request = { node, references: [reference] };
  assert.equal(createGenerationDraft(request).quantity, 1);
  assert.equal(createGenerationDraft({ node, prompt: '   ' }), null);
  assert.equal(createGenerationDraft({ node, references: [{ src: 'blob:detached' }] }), null);
  assert.equal(createGenerationDraft({ ...request, quantity: -1 }), null);
  assert.equal(createGenerationDraft({ ...request, node: { id: 'n3', kind: '分镜' } }), null);
});

test('preview credits are zero for empty inputs and fixed per valid submission', () => {
  for (const kind of ['文本', '图片', '视频', '音频']) {
    const node = { id: 'node', kind };
    assert.equal(estimateGenerationCredits({ node, prompt: '  ' }), 0);
    for (const quantity of [1, 2, 4]) {
      const request = { node, prompt: '写一段开场白', quantity };
      assert.equal(estimateGenerationCredits(request), 160);
      assert.equal(createGenerationDraft(request).estimatedCredits, 160);
    }
  }
  const node = { id: 'image', kind: '图片' };
  assert.equal(estimateGenerationCredits({ node, references: [{ id: 'ref', source: 'sample' }] }), 160);
  assert.equal(estimateGenerationCredits({ node, references: [{ src: 'blob:missing' }] }), 0);
});

test('the text creation panel uses its own prompt and preserves the node body', () => {
  const node = { id: 'text', kind: '文本', content: '已编辑的正文' };
  assert.equal(draftFromNode(node), null);
  const draft = draftFromNode({ ...node, textPrompt: '新的创作提示' }, { model: 'GVLM 3.1', language: '中文' });
  assert.equal(draft.prompt, '新的创作提示');
  assert.equal(draft.estimatedCredits, 160);
  assert.equal(draft.settings.model, 'GVLM 3.1');
  assert.equal('language' in draft.settings, false);
  assert.equal(node.content, '已编辑的正文');
});

test('generation takes a portable snapshot of the exact mentions still present in the prompt', () => {
  const shared = { source: 'project', id: 'file', type: 'text', name: '脚本', projectId: 'p1' };
  const other = { ...shared, projectId: 'p2' };
  const node = { id: 'text', kind: '文本', textPrompt: '@脚本及@脚本', references: [shared], promptMentions: [
    { ...shared, start: 0, end: 3 }, { ...other, start: 4, end: 7 },
    { ...other, id: 'deleted', start: 8, end: 11 }
  ] };
  assert.deepEqual(draftFromNode(node).references, [shared, other]);
  assert.deepEqual(draftFromNode({ ...node, promptMentions: [] }).references, [shared]);
});

test('older video prompts resolve unambiguous mentions from their saved reference list', () => {
  const ref = { source: 'sample', id: 'img', name: 'car.jpg', type: 'image' };
  const node = { id: 'video', kind: '视频', content: '看@car.jpg ', references: [ref] };
  assert.deepEqual(nodePromptMentions(node), [{ ...ref, start: 1, end: 9 }]);
  assert.equal(nodePromptMentions({ ...node, references: [ref, { ...ref, id: 'other' }] }).length, 0);
  assert.equal(nodePromptMentions({ ...node, promptMentions: [] }).length, 0);
});

test('a linked mention submits the current upstream output once and keeps the original node intact', () => {
  const node = { id: 'video', kind: '视频', content: '@首帧', references: [
    { source: 'sample', id: 'previous', nodeId: 'image', type: 'image' }
  ], promptMentions: [{ source: 'canvas-node', id: 'image', type: 'image', name: '首帧', start: 0, end: 3 }] };
  const picture = { id: 'image', name: '首帧', type: 'image', available: true,
    media: { source: 'project', projectId: 'p', id: 'current' }, src: 'blob:preview' };
  const input = withConnectedInputs(node, [picture]);
  assert.equal(defaultVideoMode(input), '图生视频');
  assert.deepEqual(draftFromNode(input, { referenceMode: '图生视频' }).references, [
    { source: 'project', projectId: 'p', id: 'current', nodeId: 'image', name: '首帧', type: 'image' }
  ]);
  assert.equal(node.references[0].id, 'previous');
});

test('video modes submit only the applicable frames without changing the node references', () => {
  const start = { id: 'opening', source: 'public', name: '开场', type: 'image' };
  const end = { ...start, id: 'closing', name: '收尾' };
  const clip = { id: 'clip', source: 'sample', name: '短片', type: 'video' };
  const node = { id: 'video', kind: '视频', content: '转场', references: [start, clip, end], generationQuantity: 3 };
  const draft = referenceMode => draftFromNode(node, { referenceMode });
  assert.deepEqual(draft('文生视频').references, []);
  assert.deepEqual(draft('图生视频').references, [start]);
  assert.deepEqual(draft('首尾帧').references, [start, end]);
  assert.deepEqual(draft('参考生视频').references, node.references);
  assert.equal(draft('首尾帧').quantity, 1);
  assert.equal(draftFromNode({ ...node, references: [start, start] }, { referenceMode: '首尾帧' }), null);
});

test('audio prompt limit counts Unicode characters for both individual and group generation', () => {
  const node = { id: 'audio', kind: '音频', content: '🎵'.repeat(2000) };
  assert.ok(draftFromNode(node, {}));
  assert.equal(draftFromNode({ ...node, content: node.content + '音' }, {}), null);
});

test('approved batch assets remain durable generation inputs after canvas expansion', () => {
  const ref = {source:'night-batch',id:'api/night-batches/12345678-1234-1234-1234-123456789abc/asset-0-0.jpg',name:'车辆参考',type:'image',src:'temporary-preview'};
  const node = {id:'batch-image',kind:'图片',references:[ref],content:''};
  const draft = draftFromNode(node,{model:'image-model'});
  assert.equal(draft.references[0].source,'night-batch');
  assert.equal(draft.references[0].id,ref.id);
  assert.equal('src' in draft.references[0],false);
});
