import assert from 'node:assert/strict';
import test from 'node:test';
import { createSimulatedPreview, getPreviewFile } from './im-canvas-media-preview.js';
import { createGenerationDraft, draftFromNode, withConnectedInputs } from './im-canvas-generation-draft.js';
import { connectedAssets } from './im-canvas-connected-assets.js';
import { expandStoryboardShots } from './im-canvas-storyboard-expansion.js';
import { buildStoryboard } from './im-canvas-storyboard.js';
import { storyboardExampleScript } from './im-canvas-storyboard-example.js';

test('portrait and four-view nodes display their own local images', () => {
  const [front] = createSimulatedPreview({ kind: '图片', humanRole: 'portrait' }).items;
  const [views] = createSimulatedPreview({ kind: '图片', humanRole: 'views',
    references: [{ ...front, type: 'image/jpeg' }] }).items;
  assert.equal(getPreviewFile('图片', front.id).src, 'assets/digital-human-front.jpg');
  assert.equal(getPreviewFile('图片', views.id).src, 'assets/digital-human-three-views.jpg');
});

test('general image previews continue cycling through their original images', () => {
  const draft = { kind: '图片', quantity: 4 };
  const first = createSimulatedPreview(draft);
  const next = createSimulatedPreview(draft, first);
  assert.deepEqual(next.items.map(item => item.id), [...first.items.slice(1), first.items[0]].map(item => item.id));
  assert.ok(first.items.every(item => !getPreviewFile('图片', item.id).humanRole));
});

test('image drafts and previews support up to fifteen results', () => {
  const node = { id: 'image', kind: '图片', content: '外观主视觉' };
  for (const quantity of [1, 4, 5, 14, 15]) {
    const draft = draftFromNode({ ...node, generationQuantity: quantity });
    assert.equal(draft.quantity, quantity);
    assert.equal(createSimulatedPreview(draft).items.length, quantity);
  }
  assert.equal(createGenerationDraft({ node, prompt: node.content, quantity: 16 }), null);
  assert.equal(draftFromNode({ ...node, generationQuantity: 16 }).quantity, 15);
  assert.equal(createSimulatedPreview({ kind: '图片', quantity: 16 }).items.length, 15);
});

test('the unchanged example resolves its four supplied images on the first group run and through connected outputs after reload', () => {
  const board = { id: 'board', kind: '分镜', x: 0, y: 0, storyboardPlan: buildStoryboard({ mode: 'script', script: storyboardExampleScript }) };
  const { additions, edges } = expandStoryboardShots(board, [board]);
  const images = additions.filter(node => node.kind === '图片');
  const expected = ['girl.png', 'grandma.png', 'alley.png', 'storyboard.jpg'];
  const composite = images.at(-1);
  const draftFor = (node, nodes) => draftFromNode(withConnectedInputs(node, connectedAssets(nodes, edges, node.id)), node.creationSettings);
  const rendered = images.map((node, index) => {
    const draft = draftFor(node, additions);
    const preview = createSimulatedPreview(draft);
    const [item] = preview.items;
    assert.equal(item.source, 'demo');
    assert.equal(getPreviewFile('图片', item.id).src, 'assets/storyboard-example/' + expected[index]);
    return { ...node, generatedPreview: preview };
  });
  const restored = JSON.parse(JSON.stringify(rendered));
  const inputs = connectedAssets(restored, edges, composite.id);
  assert.deepEqual(inputs.map(item => item.src.split('/').at(-1)), expected.slice(0, 3));
  assert.ok(inputs.every(item => item.available));
  assert.equal(createSimulatedPreview(draftFor(composite, restored)).items[0].id, 'story-orange-board');
  for (const edit of [
    { content: '改为新的人物' }, { creationSettings: { aspectRatio: '9:16' } },
    { media: { source: 'project', projectId: 'p', id: 'uploaded', name: '用户参考图', type: 'image' } }
  ]) {
    const nodes = images.map((node, index) => index ? node : { ...node, ...edit });
    assert.equal(draftFor(nodes[0], nodes).storyboardExamplePreviewId, undefined);
    assert.equal(draftFor(composite, nodes).storyboardExamplePreviewId, undefined);
  }
  assert.equal(draftFor({ ...composite, content: composite.content + '改为水墨。' }, rendered).storyboardExamplePreviewId, undefined);
  assert.equal(draftFor(composite, images.slice(1)).storyboardExamplePreviewId, undefined);
  assert.equal(draftFor({ ...composite, references: [{ source: 'project', id: 'extra', projectId: 'p', type: 'image' }] },
    rendered).storyboardExamplePreviewId, undefined);
});
