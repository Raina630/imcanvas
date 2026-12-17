import test from 'node:test';
import assert from 'node:assert/strict';
import { dragGeometry, snapDrag } from './im-canvas-alignment.js';
import { groupFrameBounds, humanGroupFrames } from './im-canvas-human-nodes.js';

const bounds = { x: 0, y: 0, width: 100, height: 80 };
const target = { x: 300, y: 260, width: 180, height: 120 };
const geometry = { bounds, targets: [target] };

test('aligns matching edges, centers, and touching edges, using the free pointer delta', () => {
  for (const [x, y] of [[300, 260], [380, 300], [340, 280], [200, 180], [480, 380]]) {
    const snapped = snapDrag(geometry, x + 4, y - 3, 1);
    assert.deepEqual([snapped.dx, snapped.dy], [x, y]);
    assert.equal(snapped.guides.length, 2);
  }
  const centered = snapDrag(geometry, 341, 279, 1);
  assert.deepEqual(centered.guides, [
    { x1: 390, x2: 390, y1: 260, y2: 380 },
    { y1: 320, y2: 320, x1: 300, x2: 480 }
  ]);
  assert.deepEqual(snapDrag(geometry, 347, 288, 1), { dx: 347, dy: 288, guides: [] });
});

test('keeps a five-screen-pixel distance at different zoom levels and releases each axis independently', () => {
  assert.equal(snapDrag(geometry, 308, 30, 0.5).dx, 300);
  assert.equal(snapDrag(geometry, 308, 30, 1).guides.length, 0);
  assert.equal(snapDrag(geometry, 302.6, 30, 2).guides.length, 0);
  const snapped = snapDrag(geometry, 302, 88, 2);
  assert.deepEqual([snapped.dx, snapped.dy], [300, 88]);
  assert.deepEqual(snapped.guides, [{ x1: 300, x2: 300, y1: 88, y2: 380 }]);
});

test('moves the outer selection bounds with no self-snapping and exposes stationary group and card targets', () => {
  const nodes = [
    { id:'a', groupId:'moving', kind:'图片', x:30, y:20 },
    { id:'b', groupId:'moving', kind:'文本', x:260, y:70, width:300, height:270 },
    { id:'c', kind:'文本', x:710, y:400 },
    { id:'d', groupId:'reference', kind:'视频', x:2100, y:900 },
    { id:'e', kind:'分镜', x:3000, y:20 }
  ];
  const frames = humanGroupFrames(nodes);
  const sizes = new Map([['e', { width:190, height:114 }]]);
  const drag = dragGeometry(nodes, new Set(['a','b','c']), frames, sizes);
  assert.deepEqual(drag.bounds, {x:18, y:-33, width:882, height:623});
  assert.deepEqual(drag.targets, [
    {x:2100, y:900, width:240, height:135}, {x:3000, y:20, width:190, height:114}, groupFrameBounds(frames[1])
  ]);
  const frame = drag.targets.at(-1);
  const snapped = snapDrag(drag, frame.x - drag.bounds.x + 2, frame.y - drag.bounds.y + 2, 1);
  assert.equal(drag.bounds.x + snapped.dx, frame.x);
  assert.equal(drag.bounds.y + snapped.dy, frame.y);
  assert.equal(snapDrag(dragGeometry(nodes, new Set(nodes.map(node => node.id)), frames), 2, 3, 1).guides.length, 0);
});
