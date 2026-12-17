import assert from 'node:assert/strict';
import test from 'node:test';
import { appendCanvasNodes } from './im-canvas-node-names.js';

test('restoring unnamed nodes reserves existing titles and numbers each kind independently', () => {
  const nodes = [{ kind: '文本' }, { kind: '图片' }, { kind: '文本', title: '文本1' },
    { kind: '图片', humanPromptTitle: '数字人正面照' }, { kind: '图片' }];
  const restored = appendCanvasNodes({ nodes: [] }, nodes);
  assert.deepEqual(restored.nodes.map(node => node.title || node.humanPromptTitle),
    ['文本2', '图片1', '文本1', '数字人正面照', '图片2']);
});

test('renaming and deleting nodes preserve the next number after reopening', () => {
  const state = appendCanvasNodes({ nodes: [] }, [{ kind: '音频' }, { kind: '音频' }]);
  const edited = { ...state, nodes: [{ ...state.nodes[0], title: '试驾旁白' }] };
  const saved = JSON.parse(JSON.stringify(edited));
  const reopened = appendCanvasNodes({ nodes: [], lastNodeNumbers: saved.lastNodeNumbers }, saved.nodes);
  const next = appendCanvasNodes(reopened, [{ kind: '视频' }, { kind: '音频' }]);
  assert.deepEqual(next.nodes.map(node => node.title), ['试驾旁白', '视频1', '音频3']);
});
