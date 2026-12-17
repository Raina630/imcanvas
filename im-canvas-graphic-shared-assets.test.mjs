import test from 'node:test';
import assert from 'node:assert/strict';
import { reuseGraphicAssets } from './im-canvas-graphic-shared-assets.js';
const row = (id, models, assets) => ({ scriptId: id, template: {}, pages: [{ id: id + '-page', matchedAt: 'now', copy: { comparisonModels: models }, assets }] });
test('shared assets follow vehicle identity across reordered groups and remain independently editable after expansion', () => {
  const photo = { slotId: 'competitor', status: 'uploaded', ref: { id: 'photo' } };
  const run = { rows: { a: row('a', ['本品', '竞品A', '竞品B'], [photo]), b: row('b', ['本品', '竞品B', '竞品A'], []) } };
  const shared = reuseGraphicAssets(run);
  assert.equal(shared.rows.b.pages[0].assets[0].slotId, 'competitor-2');
  assert.equal(shared.rows.b.pages[0].assets[0].ref.id, 'photo');
  assert.deepEqual(run.rows.b.pages[0].assets, []);
  assert.equal(reuseGraphicAssets(shared), shared);
  const deleted = { ...shared, rows: { ...shared.rows, a: row('a', ['本品', '竞品A', '竞品B'], []) } };
  assert.deepEqual(reuseGraphicAssets(deleted).rows.b.pages[0].assets, []);
  assert.equal(shared.rows.b.pages[0].assets.length, 1);
});
