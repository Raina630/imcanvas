import test from 'node:test';
import assert from 'node:assert/strict';
import { appendNightBatch } from './im-canvas-night-batch-graph.js';
import { humanGroupFrames, groupBounds, nodeBounds, nodeSize } from './im-canvas-human-nodes.js';

test('editing drafts expand their saved scripts without requiring generated media or duplicating existing groups', () => {
  const state = { nodes: [], lastNodeNumbers: {}, nodeEdges: [], groupNames: { byId: {} } };
  const job = { id: 'editing', status: 'draft', snapshot: { inputs: [
    { id: 'script', name: '夜归草稿', text: '镜头1：驾驶者走向 LS8。\n镜头2：汽车驶出车库。' }
  ], scripts: [] } };
  const graph = { ...state, ...appendNightBatch(state, job) };
  const board = graph.nodes[0];
  assert.equal(board.kind, '分镜');
  // The draft opens as the whole chain: board, segment script, shot images and the segment video.
  assert.deepEqual(graph.nodes.map(node => node.kind), ['分镜', '图片', '图片', '文本', '视频']);
  assert.equal(graph.nodeEdges.length, 5);
  assert.equal(board.nightBatchId, job.id);
  assert.equal(board.storyboardPlan.shots.length, 2);
  assert.equal(board.storyboardPlan.duration, 6);
  assert.ok(board.storyboardPlan.shots.every(shot => Number.isFinite(shot.start) && Number.isFinite(shot.end)));
  assert.deepEqual(appendNightBatch(graph, job), {});
  assert.equal(graph.groupNames.byId[board.groupId], '夜归草稿 · 夜间跑批');
});

test('completed scripts keep their approved shots and playable files in separate linked groups', () => {
  const state = { nodes: [{ id: 'existing', kind: '图片', x: 116, y: 112 }], lastNodeNumbers: {}, nodeEdges: [], groupNames: { byId: {} } };
  const script = (name, count) => ({ name, text: name, video: name + '.mp4', shots: Array.from({ length: count }, (_, i) => ({
    description: name + i, prompt: '确认提示词' + i, dialogue: '旁白' + i, start: i, end: i + 1,
    image: name + i + '.jpg', video: name + i + '.mp4', audio: name + i + '.wav'
  })) });
  const job = { id: 'test', status: 'done', workflowVersion: 2, scripts: [script('第一组',9),script('第二组',1)] };
  assert.deepEqual(appendNightBatch(state, { ...job, status: 'videos' }), {});
  const graph = { ...state, ...appendNightBatch(state, job) };
  assert.deepEqual(appendNightBatch(graph, job), {});
  assert.equal(graph.nodes[0], state.nodes[0]);
  assert.deepEqual(Object.values(graph.groupNames.byId), ['第一组','第二组']);
  const frames = humanGroupFrames(graph.nodes).map(groupBounds);
  assert.equal(frames.length, 2);
  assert.ok(frames[0].y >= nodeBounds(state.nodes[0]).y + nodeBounds(state.nodes[0]).height);
  assert.ok(frames[1].y >= frames[0].y + frames[0].height);
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  assert.equal(byId.size, graph.nodes.length);
  assert.equal(graph.nodes.filter(n => n.kind === '分镜').length, 3);
  assert.equal(graph.nodes.filter(n => n.kind === '音频').length, 10);
  assert.equal(graph.nodeEdges.length, 50);
  for (const edge of graph.nodeEdges) assert.equal(byId.get(edge.to).groupId, byId.get(edge.from).groupId);
  assert.equal(byId.get('night-test-0-clip-9').content, '确认提示词8');
  for (const node of graph.nodes.slice(1).filter(node => node.kind !== '分镜')) {
    assert.deepEqual(nodeSize(node), { width: 300, height: 169 });
  }
  const boxes = graph.nodes.slice(1).map(nodeBounds);
  for (const [index, a] of boxes.entries()) {
    for (const b of boxes.slice(index + 1)) {
      assert.ok(a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height);
    }
  }
  assert.equal(byId.get('night-test-0-board-8').storyboardPlan.shots[0].number, 9);
  assert.equal(byId.get('night-test-0-final').media.src, '第一组.mp4');
});

test('earlier completed batches link their available storyboard stills to the finished video', () => {
  const state = { nodes: [], lastNodeNumbers: {}, nodeEdges: [], groupNames: { byId: {} } };
  const job = { id: 'legacy', workflowVersion: 1, status: 'done', scripts: [{
    name: '车型介绍.txt', video: 'video-0.mp4', shots: [
      { description: '车身外观', start: 0, end: 3, image: 'board-0-0.jpg' }
    ]
  }] };
  const graph = { ...state, ...appendNightBatch(state, job) };
  assert.deepEqual(graph.nodes.map(node => node.kind).sort(), ['分镜', '图片', '视频']);
  assert.equal(graph.nodes.find(node => node.kind === '分镜').storyboardForm.script, '车身外观');
  assert.ok(graph.nodeEdges.some(edge => edge.from === 'night-legacy-0-image-1' && edge.to === 'night-legacy-0-final'));
  assert.deepEqual(appendNightBatch(graph, job), {});
});

test('opening an unfinished task adds only available results and completion fills in its canvas group', () => {
  const state = { nodes: [], lastNodeNumbers: {}, nodeEdges: [], groupNames: { byId: {} } };
  const shot = { description: '夜景车身', start: 0, end: 3 };
  const job = { id: 'partial', status: 'failed', workflowVersion: 2, scripts: [{ name: '城市夜归', shots: [shot] }] };
  const options = { includeIncomplete: true };
  const failed = { ...state, ...appendNightBatch(state, job, options) };
  const [board] = failed.nodes;
  assert.equal(failed.nodes.length, 1);
  assert.equal(board.kind, '分镜');
  assert.deepEqual(appendNightBatch(failed, job, options), {});

  const rendering = { ...job, status: 'videos', scripts: [{ ...job.scripts[0], shots: [{ ...shot, image: 'board.jpg' }] }] };
  const preview = { ...failed, ...appendNightBatch(failed, rendering, options) };
  assert.equal(preview.nodes.length, 2);
  assert.equal(preview.nodeEdges.length, 1);
  assert.deepEqual(appendNightBatch(preview, rendering, options), {});

  const done = { ...job, status: 'done', scripts: [{ ...job.scripts[0], video: 'final.mp4',
    shots: [{ ...shot, image: 'board.jpg', audio: 'voice.wav', video: 'clip.mp4' }] }] };
  const completed = { ...preview, ...appendNightBatch(preview, done) };
  assert.equal(completed.nodes.length, 5);
  assert.equal(completed.nodes.filter(node => node.kind === '分镜').length, 1);
  assert.equal(completed.nodes[0], board);
  assert.equal(completed.nodeEdges.length, 5);
  assert.deepEqual(appendNightBatch(completed, done), {});
});

test('expansion preserves per-shot approved references and backfills existing cards only once', () => {
  const state = { nodes: [], lastNodeNumbers: {}, nodeEdges: [], groupNames: { byId: {} } };
  const job = { id:'refs', status:'done', scripts:[{name:'参考图.txt', video:'final.mp4', assets:[
    {id:'car',name:'LS8 外观',src:'assets/covers-real/ls8-hero.jpg'},
    {id:'scene',name:'城市',src:'assets/covers-real/ls8-side.jpg'},
    {id:'unused',name:'未使用',src:'unused.jpg'}
  ], shots:[
    {description:'第一镜',prompt:'已确认的画面',image:'first.jpg',video:'first.mp4',audio:'first.wav',start:0,end:3,assetIds:['car','car']},
    {description:'第二镜',image:'second.jpg',start:3,end:6,assetIds:['scene','deleted']}
  ]}] };
  const graph = { ...state, ...appendNightBatch(state,job) };
  const first = graph.nodes.find(n => n.id === 'night-refs-0-image-1');
  assert.deepEqual(first.references.map(ref => ref.name), ['LS8 外观']);
  assert.equal(first.references[0].source, 'night-batch');
  assert.equal(first.references[0].id, 'assets/covers-real/ls8-hero.jpg');
  assert.deepEqual(graph.nodes.find(n => n.kind === '分镜').references.map(ref => ref.name), ['LS8 外观','城市']);
  assert.deepEqual(graph.nodes.find(n => n.id === 'night-refs-0-image-2').references.map(ref => ref.name), ['城市']);
  assert.deepEqual(graph.nodes.find(n => n.kind === '音频').references, []);
  const old = { ...graph, nodes:graph.nodes.map(({nightBatchReferenceVersion, references, ...node}) => ({...node,content:'用户编辑的提示词',references:[{source:'sample',id:'manual',name:'手动添加'}]})) };
  const restored = { ...old, ...appendNightBatch(old,job) };
  const updated = restored.nodes.find(n => n.id === first.id);
  assert.equal(updated.content, '用户编辑的提示词');
  assert.deepEqual(updated.references.map(ref => ref.name), ['LS8 外观','手动添加']);
  updated.references = [];
  assert.deepEqual(appendNightBatch(restored,job), {});
});
