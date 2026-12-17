import test from 'node:test';
import assert from 'node:assert/strict';
import { graphicStageState, graphicPageAssetsReady } from './im-canvas-graphic-stages.js';
import { graphicSharedContent, snapshotGraphicSharedContent } from './im-canvas-graphic-shared-content.js';
const page = (patch = {}) => ({ id: 'page', order: 1, status: 'draft', copy: { title: '有效文案' }, versions: [], matchedAt: 'matched',
  assets: [{ slotId: 'product', status: 'uploaded', ref: { id: 'photo' } }], ...patch });
const row = (patch = {}) => ({ scriptId: 'source', scriptRevision: 1, approvalActive: true, configRevision: 2,
  templateId: 'template', template: { id: 'template', imageSlots: [{ id: 'product' }], textSlots: [{ id: 'title', label: '标题', maxChars: 32 }] },
  pages: [page()], ...patch });
const state = (rows, patch = {}) => graphicStageState({ confirmed: true, requiredCount: rows.length, rows, ...patch });

test('unconfirmed tasks stay at the editing step', () => {
  assert.equal(state([row()], { confirmed: false }).defaultStep, 0);
});
test('template, copy and asset preparation all reopen in the same confirmation step', () => {
  for (const item of [row({ pages: [] }), row({ pages: [page({ assets: [] })] }), row()]) {
    const result = state([item]);
    assert.equal(result.defaultStep, 1); assert.equal(result.availableStep, 1);
    assert.equal(result.templatesReady, true); assert.equal(result.configuredCount, 1);
  }
});
test('only one shared template and copy is needed for multiple output rows', () => {
  const rows = [row(), row({ scriptId: 'second', sequence: 2, template: undefined, templateId: undefined, pages: [] })];
  const sharedContent = graphicSharedContent({ rows: Object.fromEntries(rows.map(item => [item.scriptId, item])) });
  const result = state(rows, { sharedContent });
  assert.equal(result.contentReady, true); assert.equal(result.assetsReady, true);
  assert.equal(result.defaultStep, 1, 'assets alone do not submit output');
});
test('quantity mismatch, missing facts and invalid shared copy block readiness', () => {
  assert.equal(state([row()], { requiredCount: 2 }).templatesReady, false);
  for (const sharedContent of [row({ wiki: { missingFacts: ['未核实参数'] } }), row({ pages: [page({ copy: { title: '' } })] })]) {
    assert.equal(state([row()], { sharedContent }).contentReady, false);
  }
});
test('each required image slot must be filled, including references without an inline URL', () => {
  for (const assets of [[], [{ slotId: 'product', status: 'missing' }], [{ slotId: 'product', status: 'uploaded', ref: {} }]]) {
    const item = row({ pages: [page({ assets })] });
    assert.equal(state([item]).assetsReady, false); assert.equal(graphicPageAssetsReady(item.pages[0], item), false);
  }
  assert.equal(state([row()]).assetsReady, true);
});
test('submitted snapshots open output before the first render finishes', () => {
  const item = row(), run = snapshotGraphicSharedContent({ rows: { source: item } }, 1);
  const result = state(Object.values(run.rows), { sharedContent: run.sharedContent });
  assert.equal(result.outputAvailable, true); assert.equal(result.defaultStep, 2); assert.equal(result.availableStep, 2);
});
test('legacy ready and failed images remain available for independent review and retry', () => {
  for (const status of ['ready', 'failed', 'generating']) {
    const item = row({ copyConfirmedRevision: 2, pages: [page({ status, currentVersionId: 'v1', versions: [{ id: 'v1', ref: { id: 'image' } }] })] });
    const result = state([item]); assert.equal(result.defaultStep, 2);
    assert.equal(result.imageBusy, status === 'generating');
  }
});
test('shared generation and unconfirmed changes keep editing on confirmation despite historical output', () => {
  const item = row({ copyConfirmedRevision: 2, pages: [page({ status: 'ready', currentVersionId: 'v1', versions: [{ id: 'v1', ref: { id: 'image' } }] })] });
  const sharedContent = { ...graphicSharedContent({ rows: { source: item } }), copyConfirmedRevision: undefined, contentAttempt: 'running', status: 'generating' };
  const result = state([item], { sharedContent });
  assert.equal(result.contentBusy, true); assert.equal(result.defaultStep, 1); assert.equal(result.outputAvailable, false);
});
