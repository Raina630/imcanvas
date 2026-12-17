import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import './im-canvas-operations-data.js';

const model = globalThis.IMOperationsModel;
const profile = { id:'demo-admin', name:'演示管理员' };
const act = (records, method, input = {}, id, can = () => true) => model.operate({
  resource:'feedback', method, input, id, profile, departments:[], can, records,
});

test('new feedback types retain their material in detail and expose a preview action in summaries', () => {
  for (const [category, label] of [['digital-human','数字人口播'], ['graphic','图文讲解'], ['mixcut','视频混剪']]) {
    const records = [];
    assert.equal(model.categories[category], label);
    const material = { type:category === 'graphic' ? 'image' : 'video', name:'反馈素材',
      src:category === 'graphic' ? 'assets/graphic-templates/multi-car-comparison.jpg' : 'assets/mixcut/film-ls8-cute.mp4' };
    const { id } = act(records, 'POST', { category, detail:'请核对字幕和素材内容。', material });
    assert.deepEqual(act(records, 'GET', {}, id).material, material);
    const [summary] = act(records, 'GET');
    assert.equal(summary.category, category); assert.equal(summary.hasMaterial, true);
    assert.equal(summary.material, undefined, 'the list only receives preview availability');
  }
});

test('six demo feedback rows cover all new types and statuses with bundled preview media', async () => {
  const records = model.mockFeedbackRecords(Date.parse('2026-12-12T12:00:00Z'));
  assert.equal(records.length, 6); assert.equal(new Set(records.map(row => row.id)).size, 6);
  assert.deepEqual(new Set(records.map(row => row.category)), new Set(['digital-human','graphic','mixcut']));
  assert.deepEqual(new Set(records.map(row => row.status)), new Set(['pending','processing','resolved']));
  for (const row of records) {
    assert.equal(row.mock, true); assert.equal(model.feedbackSummary(row).hasMaterial, true);
    assert.equal(model.feedbackSummary(row).hasLog, true);
    await access(new URL(row.material.src, import.meta.url));
  }
});

test('demo processing uses revision checks and retains the material and feedback text', () => {
  const records = model.mockFeedbackRecords();
  const before = structuredClone(records[0]);
  act(records, 'PATCH', { status:'processing', note:'正在核对字幕。', revision:0 }, before.id);
  assert.equal(records[0].status, 'processing'); assert.equal(records[0].revision, 1);
  assert.deepEqual(records[0].material, before.material); assert.equal(records[0].detail, before.detail);
  assert.throws(() => act(records, 'PATCH', { status:'resolved', revision:0 }, before.id), /反馈已更新/);
});

test('material previews reject remote and traversing paths and feedback detail still requires admin access', () => {
  for (const src of ['https://example.com/video.mp4', 'javascript:alert(1)', 'assets/../private.png', 'assets/%2e%2e/private.png']) {
    assert.throws(() => act([], 'POST', { category:'mixcut', detail:'反馈', material:{ type:'video', src } }), /素材地址无效/);
  }
  const records = model.mockFeedbackRecords();
  assert.throws(() => act(records, 'GET', {}, records[0].id, () => false), /没有权限/);
});
