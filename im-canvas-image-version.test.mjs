import test from 'node:test';
import assert from 'node:assert/strict';
import { imageNodeVersion, adoptNodeRepaint } from './im-canvas-image-version.js';
import { canvasHistoryReducer, createCanvasHistory } from './im-canvas-history.js';
import { canvasNodeOutput } from './im-canvas-connected-assets.js';
import { referencedUploads } from './im-canvas-share-refs.js';

test('adoption fixes a durable image output independently of candidate browsing and survives serialization', () => {
  const first = { source: 'project', projectId: 'p', id: 'first', type: 'image' }, second = { ...first, id: 'second' };
  const node = { id: 'node', kind: '图片', generatedPreview: { revision: 7, items: [first, second] } };
  const page = { revision: 7, index: 1 }, baseVersionId = imageNodeVersion(node, page);
  const snapshot = { baseVersionId, candidates: [{ ref: { ...first, id: 'unused-candidate' } }] };
  const source = { ...node, repaintDraft: snapshot };
  const adopted = adoptNodeRepaint(source, { baseVersionId, candidate: { ref: { ...first, id: 'accepted' } } }, page);
  const restored = JSON.parse(JSON.stringify(adopted));
  assert.equal(restored.generatedPreview, undefined);
  assert.equal(restored.repaintDraft, undefined);
  assert.equal(canvasNodeOutput(restored).media.id, 'accepted');
  assert.equal(imageNodeVersion(restored), restored.imageRevision.currentVersionId);
  assert.equal(restored.imageRevision.history.at(-1).candidateBatch.candidates[0].ref.id, 'unused-candidate');
  assert.ok([...referencedUploads('p', { nodes: [restored] }).values()].some(ref => ref.id === 'unused-candidate'));
  assert.throws(() => adoptNodeRepaint(restored, { baseVersionId, candidate: { ref: first } }), /源图版本/u);
});

test('changing the viewed source or locking the node rejects its old repaint', () => {
  const node = { id: 'node', kind: '图片', generatedPreview: { revision: 1, items: [{ id: 'a' }, { id: 'b' }] } };
  const payload = { baseVersionId: imageNodeVersion(node, { revision: 1, index: 0 }), candidate: { ref: { id: 'new', source: 'project' } } };
  assert.throws(() => adoptNodeRepaint(node, payload, { revision: 1, index: 1 }), /源图版本/u);
  assert.throws(() => adoptNodeRepaint({ ...node, locked: true }, payload), /锁定/u);
});

test('a canvas adoption is one undoable edit while daily task execution remains intact', () => {
  const node = { id: 'node', kind: '图片', media: { id: 'original', source: 'sample' } }, dailyCreation = { version: 1, nodes: [] };
  let history = createCanvasHistory({ nodes: [node], dailyCreation });
  const updated = adoptNodeRepaint(node, { baseVersionId: imageNodeVersion(node), candidate: { ref: { id: 'candidate', source: 'project' } } });
  history = canvasHistoryReducer(history, { type: 'edit', update: () => ({ nodes: [updated] }) });
  const undone = canvasHistoryReducer(history, { type: 'undo' });
  assert.equal(undone.present.nodes[0].media.id, 'original');
  assert.equal(undone.present.dailyCreation, dailyCreation);
  assert.equal(canvasHistoryReducer(undone, { type: 'redo' }).present.nodes[0].media.id, 'candidate');
});


test('batch adoption uses selection order, retains every version and undoes in one edit', () => {
  const node = { id: 'node', kind: '图片', media: { id: 'original', source: 'sample' } };
  const baseVersionId = imageNodeVersion(node);
  const candidates = ['third', 'first'].map(id => ({ id, status: 'ready', ref: { id, source: 'project' },
    context: { baseVersionId, mode: 'local', regions: [{ id: 'area', rect: { x: 0, y: 0, width: .5, height: .5 }, instruction: id }] } }));
  const payload = { baseVersionId, candidate: candidates[0], candidates };
  const adopted = adoptNodeRepaint(node, payload);
  assert.equal(adopted.media.id, 'third');
  assert.deepEqual(adopted.imageRevision.history.slice(-2).map(version => version.ref.id), ['third', 'first']);
  assert.deepEqual(adopted.imageRevision.history.at(-1).regions, candidates[1].context.regions);
  assert.equal(adopted.imageRevision.currentVersionId, adopted.imageRevision.history.at(-2).id);
  const history = canvasHistoryReducer(createCanvasHistory({ nodes: [node] }), { type: 'edit', update: () => ({ nodes: [adopted] }) });
  assert.equal(canvasHistoryReducer(history, { type: 'undo' }).present.nodes[0], node);
  assert.equal(canvasHistoryReducer(canvasHistoryReducer(history, { type: 'undo' }), { type: 'redo' }).present.nodes[0], adopted);
  assert.throws(() => adoptNodeRepaint(node, { ...payload, candidates: [...candidates, { status: 'failed', ref: { id: 'bad' } }] }), /尚未保存/u);
  assert.throws(() => adoptNodeRepaint(node, { ...payload, candidates: [candidates[0], { ...candidates[1], context: { baseVersionId: 'stale' } }] }), /源图版本/u);
  assert.throws(() => adoptNodeRepaint(node, { ...payload, candidates: [candidates[0], candidates[0]] }), /重复/u);
  assert.equal(node.media.id, 'original');
});
