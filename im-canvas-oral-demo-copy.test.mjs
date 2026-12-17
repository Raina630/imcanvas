import test from 'node:test';
import assert from 'node:assert/strict';
import { createProductionAdapters, MOCK_SCRIPT_REVIEW_EXAMPLES } from './im-canvas-production-adapters.js';
import { ORAL_DEMO_COPY } from './im-canvas-oral-demo-copy.js';
import { scriptReviewSegments } from './im-canvas-script-review.js';

const task = { sourceRowId: 'mock-2026-12-12-ls8-neo-pure-electric', contentType: '数字人口播',
  theme: 'AI项-导购主播-LS8 NEO纯电传播', sellingPoints: 'LS8 NEO纯电传播', sequence: 1 };
const expected = `朋友们，看完全新智己LS9的实车，我现在有点纠结！到底先坐后排，还是先抢驾驶席？

上汽旗舰｜全新智己LS9 2.0，这套全新科技奢华座舱，温润木纹、精致绗缝，还有恰到好处的光影，老钱新贵的氛围感可太有了！

30英寸6K大屏融进内饰，全新UI加上智能交互，光看展示就想亲手划两下！

光是座舱就够让我心动了，没想到全球TOP级车评人哈蒙德的底盘实测也这么有看头！5米3的大六座，转弯半径仅4.77米，连转向比都能在屏幕上调！而且，他单手就把全新智己LS9开上了山，全程直呼"It's an amazing car！"

全新智己LS9 2.0 坐着有排面，开着也有技术底气！

12月10日预售亮相！这台LS9，我是真想把前后排都体验一遍！`;

test('regeneration uses the supplied narration while one-click optimization only fixes the selected finding', async () => {
  const api = createProductionAdapters({ delayMs: 0 });
  assert.equal(ORAL_DEMO_COPY, expected);
  const initial = MOCK_SCRIPT_REVIEW_EXAMPLES.map(issue => issue.quote).join('\n') + '\n\n' + expected;
  const review = await api.quality.checkScript({ task, body: initial, revision: 2 });
  assert.deepEqual(review.issues.map(issue => issue.code), ['mock_fluency', 'mock_brand_claim']);
  assert.equal(scriptReviewSegments(initial, review.issues).segments.filter(segment => segment.issues.length).length, 2);
  assert.equal((await api.skills.generate({ task })).body, expected);
  for (const [index, issue] of review.issues.entries()) {
    const output = await api.skills.optimize({ task, body: initial, issues: [issue] });
    const { start, end } = issue.ranges[0];
    assert.equal(output.body, initial.slice(0, start) + issue.replacement + initial.slice(end));
    assert.ok(output.body.includes(review.issues[1 - index].quote));
    const checked = await api.quality.checkScript({ task, body: output.body, revision: 3 });
    assert.equal(checked.passed, false);
    assert.deepEqual(checked.issues.map(item => item.code), [review.issues[1 - index].code]);
  }
  const allFixed = await api.skills.optimize({ task, body: initial, issues: review.issues });
  assert.equal((await api.quality.checkScript({ task, body: allFixed.body, revision: 3 })).passed, true);
});

test('local optimization preserves repeated phrases, whitespace and manually edited copy outside the marked range', async () => {
  const api = createProductionAdapters({ delayMs: 0 });
  const example = MOCK_SCRIPT_REVIEW_EXAMPLES[0];
  const before = '\n朋友们，保留我的开头🙂。\n' + example.quote + '\n\n';
  const after = '\n\n' + ORAL_DEMO_COPY + '\n保留人工补充。  \n';
  const body = before + example.quote + after;
  const issue = { ...example, ranges: [{ start: before.length, end: before.length + example.quote.length }] };
  const output = await api.skills.optimize({ task, body, issues: [issue] });
  assert.equal(output.body, before + example.replacement + after);
  await assert.rejects(api.skills.optimize({ task, body: '文案已重新修改', issues: [issue] }), /问题文本已变化/u);
});

test('edited daily mock prose marks only explicit local flaws', async () => {
  const api = createProductionAdapters({ delayMs: 0 });
  const body = '朋友们，这是手动修改后的开场。\n\n' + MOCK_SCRIPT_REVIEW_EXAMPLES[0].quote + '\n\n保留这段正常文案。';
  const review = await api.quality.checkScript({ task, body, revision: 4 });
  assert.deepEqual(review.issues.map(issue => issue.code), ['mock_fluency']);
  const segments = scriptReviewSegments(body, review.issues);
  assert.equal(segments.unlocated.length, 0);
  assert.deepEqual(segments.segments.filter(segment => segment.issues.length).map(segment => segment.text), [MOCK_SCRIPT_REVIEW_EXAMPLES[0].quote]);
  const fixed = await api.skills.optimize({ task, body, issues: review.issues });
  assert.equal((await api.quality.checkScript({ task, body: fixed.body, revision: 5 })).passed, true);
});
