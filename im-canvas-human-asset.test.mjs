import test from 'node:test';
import assert from 'node:assert/strict';
import { composeLegacyHumanViews, createHumanAssetGroup } from './im-canvas-human-asset.js';

const view = { x: 0, y: 0, width: 1138 };
const ref = { source: 'project', projectId: 'source', id: 'canvas-person:original', type: 'person' };

test('adding a canvas person keeps the original previews and editable drafts without copying generation jobs', () => {
  const nodesByRole = {
    portrait: { id: 'old-portrait', content: '沿用原有发型', creationSettings: { aspectRatio: '3:4' },
      generatedPreview: { revision: 2, items: [{ source: 'project', id: 'photo' }, { source: 'demo', id: 'digital-human-front' }] },
      agentTask: { status: 'done' } },
    views: { id: 'old-views', content: '使用@原正面生成三视图',
      promptMentions: [{ source: 'canvas-node', id: 'old-portrait', name: '原正面', start: 2, end: 6 }] },
    voice: { id: 'old-voice', content: '轻声问候', pendingGeneration: { readyAt: 1 } },
  };
  const file = { name: '原角色', ref, person: { nodesByRole } };
  const { nodes, edges } = createHumanAssetGroup(file, { groupId: 'copy', view });
  const [portrait, views, voice] = nodes;
  assert.deepEqual(nodes.map(node => node.humanRole), ['portrait', 'views', 'voice']);
  assert.deepEqual(edges.map(edge => [edge.from, edge.to]), [[portrait.id, views.id], [portrait.id, voice.id]]);
  assert.deepEqual(portrait.generatedPreview.items[0], { source: 'project', projectId: 'source', id: 'photo' });
  assert.deepEqual(portrait.generatedPreview.items[1], nodesByRole.portrait.generatedPreview.items[1]);
  assert.equal(portrait.creationSettings.aspectRatio, '3:4');
  assert.deepEqual(portrait.humanAssetRef, ref);
  assert.equal(views.promptMentions[0].id, portrait.id);
  assert.equal(voice.content, '轻声问候');
  assert.equal(voice.media, undefined);
  assert.equal(voice.generatedPreview, undefined);
  assert.ok(nodes.every(node => !node.agentTask && !node.pendingGeneration));
  assert.equal(nodesByRole.views.promptMentions[0].id, 'old-portrait');
});

test('a partial legacy view remains an input to a single three-view draft', async () => {
  const side = { source: 'demo', id: 'digital-human-side-full' };
  const file = { name: '旧角色', ref, person: { faceRef: { source: 'demo', id: 'digital-human-front' },
    viewRefs: { side } } };
  const combinedViews = await composeLegacyHumanViews(file);
  const { nodes, edges } = createHumanAssetGroup(file, { groupId: 'legacy', view, combinedViews });
  assert.deepEqual(nodes.map(node => node.humanRole), ['portrait', 'views', 'voice']);
  assert.deepEqual(nodes[1].references, [side]);
  assert.equal(nodes[1].media, undefined);
  assert.match(nodes[1].content, /一张完整的角色三视图/);
  assert.equal(edges.length, 2);
});

test('three legacy demo crops re-use the complete image within one views node', async () => {
  const viewRefs = Object.fromEntries(['front', 'side', 'back'].map(angle =>
    [angle, { source: 'demo', id: 'digital-human-' + angle + '-full' }]));
  const file = { name: '旧角色', ref, person: { viewRefs } };
  const combinedViews = await composeLegacyHumanViews(file);
  const { nodes } = createHumanAssetGroup(file, { groupId: 'legacy', view, combinedViews });
  assert.equal(nodes.length, 3);
  assert.equal(nodes[1].humanRole, 'views');
  assert.equal(nodes[1].media.id, 'digital-human-views');
  assert.deepEqual(nodes[1].references, Object.values(viewRefs));
});
