import assert from 'node:assert/strict';
import test from 'node:test';
import { createHumanGroup, groupBounds, humanGroupFrames, nodeBounds, nodeSize, placeHumanOption, restoreNodeLayout } from './im-canvas-human-nodes.js';

function legacyGroup(id, x, y, stacked) {
  const layout = [
    ['portrait', '图片', x, y + (stacked ? 120 : 60)],
    ['views', '图片', x + (stacked ? 0 : 254), y],
    ['voice', '音频', x + (stacked ? 0 : 254), y + (stacked ? 240 : 120)]
  ];
  return layout.map(([role, kind, x, y]) => ({ id: id + '-' + role, kind, groupId: id, humanOptionId: id, x, y }));
}

test('a digital human has one three-view image node, one portrait and one audio node at each viewport width', () => {
  for (const width of [360, 960]) {
    const { nodes, edges } = createHumanGroup({
      groupId: 'person', view: { x: 178, y: -45, width },
      nodeForRole: (role, kind) => kind === '图片' ? { creationSettings: { aspectRatio: '9:16' } } : {}
    });
    const roles = ['portrait', 'views', 'voice'];
    assert.deepEqual(nodes.map(node => node.humanRole), roles);
    assert.deepEqual(nodes.map(node => node.kind), ['图片', '图片', '音频']);
    assert.equal(nodes[1].title, '数字人三视图');
    assert.equal(edges.length, 2);
    for (const [index, node] of nodes.entries()) {
      assert.equal(node.groupId, 'person');
      assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
      const box = nodeBounds(node);
      assert.ok(box.x >= 178 && box.x + box.width <= 178 + width);
      for (const previous of nodes.slice(0, index).map(nodeBounds)) {
        assert.ok(box.x >= previous.x + previous.width || previous.x >= box.x + box.width ||
          box.y >= previous.y + previous.height || previous.y >= box.y + box.height);
      }
      if (index) {
        const edge = edges[index - 1];
        assert.deepEqual([edge.from, edge.to, edge.directed], [nodes[0].id, node.id, true]);
        if (width === 360) assert.equal(edge.fromSide, edge.toSide);
        else assert.deepEqual([edge.fromSide, edge.toSide], ['right', 'left']);
      }
    }
  }
});

test('an explicit drop anchors the group under the pointer while button adds avoid occupied groups', () => {
  const options = { groupId: 'first', view: { x: -300, y: 240, width: 800 } };
  const frame = nodes => groupBounds(humanGroupFrames(nodes)[0]);
  const original = frame(createHumanGroup(options).nodes);
  const occupied = [original];
  const next = frame(createHumanGroup({ ...options, groupId: 'next', occupied }).nodes);
  assert.ok(next.y >= original.y + original.height);
  const position = { x: -122, y: 530 };
  const dropped = frame(createHumanGroup({ ...options, groupId: 'drop', occupied, position }).nodes);
  assert.equal(dropped.x + dropped.width / 2, position.x);
  assert.equal(dropped.y, position.y);
});

test('old digital human groups retain membership and move apart to fit larger cards', () => {
  for (const stacked of [false, true]) {
    const nodes = [...legacyGroup('first', 104, 225, stacked), ...legacyGroup('next', 104, stacked ? 665 : 510, stacked)];
    const migrated = restoreNodeLayout({ nodes });
    assert.deepEqual(migrated.map(node => node.id), nodes.map(node => node.id));
    assert.equal(migrated[1].x, nodes[1].x);
    assert.equal(migrated[1].y, 225);
    const [first, second] = humanGroupFrames(migrated);
    assert.ok(second.top - first.bottom >= 29);
    assert.equal(first.bottom, migrated[2].y + nodeSize('音频').height);
    assert.ok(nodeBounds(migrated[2]).y > migrated[1].y + nodeSize('图片').height);
    assert.strictEqual(restoreNodeLayout({ nodeLayoutVersion: 2, nodes: migrated }), migrated);
  }
});

test('migration tolerates a deleted portrait and respects hand-positioned or ungrouped nodes', () => {
  const partial = legacyGroup('partial', 104, 108, false).slice(1);
  const result = restoreNodeLayout({nodes: partial});
  assert.equal(result.length, 2);
  assert.ok(nodeBounds(result[1]).y > result[0].y + nodeSize('图片').height);

  const moved = legacyGroup('moved', 104, 108, false);
  moved[1].x += 42;
  assert.strictEqual(restoreNodeLayout({nodes: moved}), moved);
  const ungrouped = moved.map(node => ({ ...node, groupId: null }));
  assert.strictEqual(restoreNodeLayout({nodes: ungrouped}), ungrouped);
});

test('narrow layout stacks card titles and wide layout centers the portrait between its connections', () => {
  for (const width of [320, 390, 570]) {
    const mobile = placeHumanOption(width, 0, []);
    assert.equal(mobile.stacked, true);
    assert.ok(mobile.voice.x + nodeSize('音频').width <= width - 12);
    assert.ok(nodeBounds({kind:'图片', ...mobile.portrait}).y > mobile.views.y + nodeSize('图片').height);
    assert.ok(nodeBounds({kind:'音频', ...mobile.voice}).y > mobile.portrait.y + nodeSize('图片').height);
  }
  const desktop = placeHumanOption(1440, 0, []);
  assert.equal(desktop.stacked, false);
  assert.deepEqual(nodeSize('音频'), { width:240, height:135 });
  assert.deepEqual(nodeSize('音频'), nodeSize('视频'));
  assert.equal(desktop.portrait.y + 95, ((desktop.views.y + 95) + (desktop.voice.y + 67.5)) / 2);
});

test('the wider audio card clears neighboring version 1 groups while preserving hand-positioned layouts', () => {
  function versionOneGroup(id, x, y) {
    const nodes = legacyGroup(id, x, y, false);
    nodes[0].y = y + 96.5;
    nodes[2].y = y + 238;
    return nodes;
  }
  const first = versionOneGroup('A', 120, 130);
  const adjacent = versionOneGroup('B', 120 + 480, 130);
  const free = versionOneGroup('C', 1200, 730);
  const custom = versionOneGroup('D', -560, 230);
  custom[1].x -= 25;
  const migrated = restoreNodeLayout({ nodeLayoutVersion:1, nodes:[...first, ...adjacent, ...free, ...custom] });
  const [a,b] = humanGroupFrames(migrated);
  assert.equal(a.right, first[2].x + 240);
  assert.equal(a.bottom, first[2].y + 135);
  assert.ok(b.top > a.bottom);
  assert.deepEqual(migrated.slice(0,3), first);
  assert.deepEqual(migrated.slice(6), [...free, ...custom]);
  assert.strictEqual(restoreNodeLayout({ nodeLayoutVersion:2, nodes:migrated }), migrated);
});
