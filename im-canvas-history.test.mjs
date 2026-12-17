import assert from 'node:assert/strict';
import test from 'node:test';
import { canvasHistoryReducer, createCanvasHistory } from './im-canvas-history.js';

const undo = state => canvasHistoryReducer(state, { type: 'undo' });
const redo = state => canvasHistoryReducer(state, { type: 'redo' });
const edit = (state, changes, editGroup) => canvasHistoryReducer(state, { type: 'edit', editGroup, update: () => changes });

test('a workflow edit restores its nodes, names, edges, counters and colors together', () => {
  const empty = { nodes: [], nodeEdges: [], lastNodeNumbers: {}, groupNames: {}, groupColors: {} };
  const initial = createCanvasHistory(empty);
  const flow = { nodes: [{ id: 'a', groupId: 'g' }, { id: 'b', groupId: 'g' }], nodeEdges: [{ from: 'a', to: 'b' }],
    lastNodeNumbers: { 图片: 1 }, groupNames: { g: '测试' }, groupColors: { g: 'blue' } };
  const added = edit(initial, flow);
  assert.deepEqual(undo(added).present, empty);
  assert.deepEqual(redo(undo(added)).present, flow);
  const undone = undo(added);
  assert.equal(edit(undone, { nodes: [] }), undone);
  const branched = edit(undone, { nodes: [{ id: 'c' }] });
  assert.equal(redo(branched), branched);
});

test('drag, resize and text edits coalesce only within the same gesture or focus session', () => {
  const initial = createCanvasHistory({ value: 0 });
  const drag = Symbol(), resize = Symbol();
  const moved = edit(edit(initial, { value: 1 }, drag), { value: 8 }, drag);
  const resized = edit(edit(moved, { value: 10 }, resize), { value: 12 }, resize);
  assert.equal(undo(resized).present.value, 8);
  assert.equal(undo(undo(resized)).present.value, 0);
  assert.equal(redo(undo(resized)).present.value, 12);
});

test('a gesture returning to its starting value preserves the old redo branch', () => {
  const initial = createCanvasHistory({ node: { text: '' } });
  const undone = undo(edit(initial, { node: { text: 'restorable' } }));
  const typing = Symbol();
  const typed = edit(undone, { node: { text: 'draft' } }, typing);
  const reverted = edit(typed, { node: { text: '', preview: undefined } }, typing);
  assert.deepEqual(reverted, undone);
  assert.equal(redo(reverted).present.node.text, 'restorable');
});

test('asynchronous completion belongs to its submission and cannot restore an undone node', () => {
  const initial = createCanvasHistory({ nodes: [{ id: 'a' }] });
  const pending = edit(initial, { nodes: [{ id: 'a', pending: true }] });
  const completion = { type: 'settle', update: ({ nodes }) => ({
    nodes: nodes.map(node => node.pending ? { id: node.id, result: true } : node),
  }) };
  const finished = canvasHistoryReducer(pending, completion);
  assert.deepEqual(undo(finished).present, initial.present);
  assert.deepEqual(redo(undo(finished)).present, finished.present);
  const cancelled = undo(pending);
  assert.equal(canvasHistoryReducer(cancelled, completion), cancelled);
});

test('canvas undo and redo preserve current daily task versions, jobs and approvals', () => {
  const original = { nodes: [{ id: 'canvas', x: 0 }], dailyCreation: { nodes: [], oral: {} } };
  const moved = edit(createCanvasHistory(original), { nodes: [{ id: 'canvas', x: 80 }] });
  const dailyCreation = { nodes: [{ id: 'script', production: { revision: 4, approvedRevision: 4 } }],
    oral: { task: { rows: { script: { configRevision: 9 } }, jobs: [{ id: 'accepted-job' }] } } };
  const prepared = edit(moved, { dailyCreation });
  const undone = undo(undo(prepared));
  assert.equal(undone.present.nodes[0].x, 0);
  assert.equal(undone.present.dailyCreation, dailyCreation);
  const restored = redo(redo(undone));
  assert.equal(restored.present.nodes[0].x, 80);
  assert.equal(restored.present.dailyCreation, dailyCreation);
});
