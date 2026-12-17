import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptReviewSegments } from './im-canvas-script-review.js';
import { createProductionAdapters, MOCK_SCRIPT_REVIEW_EXAMPLES } from './im-canvas-production-adapters.js';

test('overlapping findings retain both reasons and preserve every character', () => {
  const body = '正文：中文🙂，需要检查。\n第二段';
  const review = scriptReviewSegments(body, [
    { type: '文本不通顺', message: '语序需调整', ranges: [{ start: 3, end: 9 }] },
    { type: '内容有误', message: '需要核对', range: { start: 7, end: 12 } },
  ]);
  assert.equal(review.segments.map(segment => segment.text).join(''), body);
  assert.deepEqual(review.segments.find(segment => segment.start === 7).issues.map(issue => issue.type), ['文本不通顺', '内容有误']);
  assert.equal(review.unlocated.length, 0);
});

test('an exact quoted finding marks every occurrence without interpreting HTML', () => {
  const body = '<img>有误文本\n有误文本';
  const review = scriptReviewSegments(body, [{ quote: '有误文本', message: '核对事实' }]);
  assert.equal(review.segments.filter(segment => segment.issues.length).length, 2);
  assert.equal(review.segments.map(segment => segment.text).join(''), body);
});

test('invalid or absent locations remain explicit general findings', () => {
  const review = scriptReviewSegments('保留原文', [
    { ranges: [null, { start: -1, end: 2 }, { start: 2, end: 100 }], message: '无效位置' },
    '没有定位信息', { quote: '原文中不存在的文字', message: '不可定位' },
  ]);
  assert.equal(review.hasAnnotations, false);
  assert.equal(review.unlocated.length, 3);
  assert.equal(review.segments[0].text, '保留原文');
});

test('rule findings point to the changed theme and selling point in untrimmed text', async () => {
  const api = createProductionAdapters({ delayMs: 0 });
  const task = { contentType: '数字人口播', theme: '周末出行体验', sellingPoints: '座舱空间展示；后备厢装载演示' };
  const original = await api.skills.generate({ task });
  const body = '\n  ' + original.body.replaceAll('周末出行体验', '错误主题').replaceAll('后备厢装载演示', '未知卖点') + '\n';
  const check = await api.quality.checkScript({ task, body, revision: 3 });
  const review = scriptReviewSegments(body, check.issues);
  assert.equal(check.passed, false);
  assert.ok(review.segments.some(segment => segment.issues.some(issue => issue.type === '内容有误') && segment.text.includes('错误主题')));
  assert.ok(review.segments.some(segment => segment.issues.some(issue => issue.type === '不符合品牌卖点') && segment.text.includes('未知卖点')));
  assert.equal(review.unlocated.length, 0);
  assert.equal(review.segments.map(segment => segment.text).join(''), body);
  assert.equal((await api.quality.checkScript({ task, body: original.body, revision: 4 })).passed, true);
});

test('two seeded demo findings disappear after regeneration and a fresh self-check', async () => {
  const api = createProductionAdapters({ delayMs: 0 });
  const task = { contentType: '数字人口播', theme: '周末出行体验', sellingPoints: '座舱空间展示；后备厢装载演示', sequence: 1 };
  const original = await api.skills.generate({ task });
  const body = original.body.replace('朋友们，看完全新智己LS9的实车，我现在有点纠结！到底先坐后排，还是先抢驾驶席？', MOCK_SCRIPT_REVIEW_EXAMPLES[0].quote)
    .replace('全新智己LS9 2.0 坐着有排面，开着也有技术底气！', MOCK_SCRIPT_REVIEW_EXAMPLES[1].quote);
  const failed = await api.quality.checkScript({ task, body, revision: 1 });
  assert.equal(failed.passed, false);
  assert.equal(failed.issues.length, 2);
  const marked = scriptReviewSegments(body, failed.issues).segments.filter(segment => segment.issues.length);
  assert.equal(marked.length, 2);
  assert.deepEqual(marked.map(segment => segment.text), MOCK_SCRIPT_REVIEW_EXAMPLES.map(example => example.quote));
  assert.deepEqual(marked.map(segment => segment.issues[0].type), ['文本不通顺', '不符合品牌卖点']);
  const regenerated = await api.skills.generate({ task });
  const checked = await api.quality.checkScript({ task, body: regenerated.body, revision: 2 });
  assert.equal(checked.passed, true);
  assert.deepEqual(checked.issues, []);
});
