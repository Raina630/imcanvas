import test from 'node:test';
import assert from 'node:assert/strict';
import { graphicImageSlots } from './im-canvas-graphic-comparison.js';
import { graphicPageAssetsReady } from './im-canvas-graphic-stages.js';

test('a merged comparison requires one image for the product and every competitor, including after deletion', () => {
  const page = { copy: { comparisonModels: ['智己LS8纯电', '理想i6', '小鹏 G9L', '腾势N8'] }, matchedAt: 'now' };
  const row = { template: { imageSlots: [{ id: 'product' }, { id: 'competitor' }] } };
  const slots = graphicImageSlots(page, row.template);
  assert.deepEqual(slots.map(slot => slot.id), ['product', 'competitor', 'competitor-2', 'competitor-3']);
  assert.deepEqual(slots.map(slot => slot.label), page.copy.comparisonModels);
  page.assets = slots.map(slot => ({ slotId: slot.id, status: 'uploaded', ref: { id: slot.id } }));
  assert.equal(graphicPageAssetsReady(page, row), true);
  const removed = page.assets.pop();
  assert.equal(graphicPageAssetsReady(page, row), false);
  page.assets.push(removed);
  assert.equal(graphicPageAssetsReady(page, row), true);
});
