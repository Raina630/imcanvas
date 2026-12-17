import test from 'node:test';
import assert from 'node:assert/strict';
import { connectedAssets, cleanDisconnectedAssets } from './im-canvas-connected-assets.js';

const target = { id: 'target', kind: '视频' };
const link = (from, to = target.id) => ({ from, to, id: from + ':' + to });
const input = (id, kind, data) => ({ id, kind, ...data });

test('previews only direct, distinct upstream nodes and never exposes a creation prompt as a media result', () => {
  const nodes = [target, input('text', '文本', { textPrompt: '原始提示', generatedPreview: { text: '脚本正文' } }),
    input('image', '图片', { content: '渲染车辆' }), input('other', '文本', { content: '间接引用' })];
  const edges = [link('image'), link('image'), link('text'), link('other', 'text'), link(target.id, 'other'), link('missing')];
  const results = connectedAssets(nodes, edges, target.id);
  assert.deepEqual(results.map(item => item.id), ['image', 'text']);
  assert.equal(results[0].available, false);
  assert.equal(results[0].text, '');
  assert.equal(results[1].text, '脚本正文');
  assert.deepEqual(connectedAssets(nodes, edges, 'missing'), []);
});

test('resolves the selected generation page, resets outdated pages and keeps persistent media identity', () => {
  const blob = new Blob(['sample'], { type: 'audio/wav' });
  const video = input('v', '视频', { generatedPreview: { revision: 4, items: [
    { source: 'demo', id: 'ls8-family' }, { source: 'project', projectId: 'p2', id: 'same' }
  ] } });
  const audio = input('a', '音频', { media: { source: 'project', projectId: 'p1', id: 'same' } });
  const catalog = [{ ...audio.media, blob }, { source: 'project', projectId: 'p2', id: 'same', src: 'blob:video', poster: 'video.jpg' }];
  const nodes = [target, video, audio], edges = [link('v'), link('a')];
  const [picture, recording] = connectedAssets(nodes, edges, target.id, { catalog, previewPages: { v: { revision: 4, index: 1 } } });
  assert.equal(picture.src, 'blob:video');
  assert.equal(picture.poster, 'video.jpg');
  assert.equal(picture.media, video.generatedPreview.items[1]);
  assert.equal(recording.blob, blob);
  assert.equal(recording.available, true);
  assert.match(connectedAssets(nodes, edges, target.id, { previewPages: { v: { revision: 3, index: 1 } } })[0].src, /ls8-family\.mp4$/);
});

test('reads storyboard results, older briefs, manually edited text, and compact node copy', () => {
  const sources = [
    input('board', '分镜', { storyboardForm: { idea:'旧创意' }, storyboardPlan:{ shots:[{ number:1, title:'开场', description:'新画面', start:0, end:2 }] } }),
    input('script', '分镜', { storyboardForm: { mode:'script', script:'原始脚本' } }),
    input('brief', '分镜', { storyboardForm: { idea:'故事创意' } }),
    input('edited', '文本', { content:'手动编辑后的正文', textPrompt:'写文案' }),
    input('clip', '剪辑', { content:'剪辑段落' }),
    input('empty', '剪辑', { content:'新建剪辑节点' })
  ];
  const results = connectedAssets([...sources, target], sources.map(node => link(node.id)), target.id);
  assert.deepEqual(results.map(item => item.text), ['镜头01 · 开场（0–2 秒）\n新画面', '原始脚本', '故事创意', '手动编辑后的正文', '剪辑段落', '']);
  assert.equal(results[4].type, 'text');
  assert.equal(results[5].available, false);
});

test('retargeting removes repeated linked tags, shifts a manual tag and leaves unrelated links and prose intact', () => {
  const content = '🏁@蓝/@蓝/@蓝/@蓝';
  const ref = { source: 'canvas-node', id: 's', name: '蓝' };
  const library = { source: 'public', id: 's', name: '蓝' };
  const legacy = { ...library, nodeId: 's' };
  const node = { ...target, content, references: [ref, library, legacy],
    promptMentions: [{ ...ref, start: 2, end: 4 }, { ...library, start: 5, end: 7 }, { ...ref, start: 8, end: 10 }] };
  const untouched = { ...node, id: 'elsewhere' };
  const nodes = [input('s','文本',{}), node, untouched];
  const before = [link('s')], after = [link('s','elsewhere')];
  const cleaned = cleanDisconnectedAssets(nodes, after, before);
  assert.equal(cleaned[1].content, '🏁/@蓝//@蓝');
  assert.deepEqual(cleaned[1].references, [library]);
  assert.deepEqual(cleaned[1].promptMentions, [{ ...library, start: 3, end: 5 }]);
  assert.equal(cleaned[2], untouched);
  assert.equal(cleanDisconnectedAssets(nodes, [...before, ...after], before), nodes);
});

test('deletion cleans only verified tags in the target text editor and storyboard brief', () => {
  const ref = { source: 'canvas-node', id: 'old', name: '同名', start: 0, end: 3 };
  const nodes = [
    { id: 'script', kind:'文本', content: '@同名旁白', contentMentions:[ref], textPrompt:'手写的@同名', promptMentions:[ref] },
    { id: 'board', kind:'分镜', storyboardForm: { idea:'@同名夜晚', ideaMentions:[ref] } }
  ];
  const edges = [link('old','script'), link('old','board')];
  const result = cleanDisconnectedAssets(nodes, [], edges);
  assert.equal(result[0].content, '旁白');
  assert.equal(result[0].textPrompt, '手写的@同名');
  assert.deepEqual(result[0].promptMentions, []);
  assert.deepEqual(result[1].storyboardForm, { idea:'夜晚', ideaMentions:[] });
});
