import test from 'node:test';
import assert from 'node:assert/strict';
import { createProductionAdapters, DEFAULT_PRODUCTION_SOURCE, productionSkillKeys } from './im-canvas-production-adapters.js';
import { normalizeProductionType, productionTypeLabel } from './im-canvas-production-types.js';
import { mixcutMockCopy, mixcutSectionGroups, mixcutNarrationDuration } from './im-canvas-mixcut-input.js';
import { LS9_MIXCUT_THEME, LS9_MIXCUT_PARAGRAPHS } from './im-canvas-mixcut-brief.js';
import { normalizeMixcutConfig } from './im-canvas-mixcut-plan.js';

const instant = '2026-12-10T15:59:00Z';
const adapters = () => createProductionAdapters({ now: () => instant, delayMs: 0 });
const task = (contentType = '数字人口播') => ({ id: 'task-1', contentType, theme: '周末出行体验',
  sellingPoints: '座舱空间展示；后备厢装载演示', sequence: 1 });

test('demo script generation takes one second including the automatic check', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const api = createProductionAdapters();
  const input = task('产品混剪');
  let done = false;
  const pending = api.skills.generate({ task: input }).then(async ({ body }) => {
    await api.quality.checkScript({ task: input, body });
    done = true;
  });
  t.mock.timers.tick(999);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(done, false);
  t.mock.timers.tick(1);
  await pending;
  assert.equal(done, true);
});

test('mixcut generation fills every copy section and presentation field for the current task', async () => {
  const api = adapters();
  const rows = (await api.schedule.read()).rows.filter(row => row.contentType === '视频混剪');
  for (const row of rows) {
    const { body } = await api.skills.generate({ task: row });
    const groups = mixcutSectionGroups(body);
    assert.equal(groups.length, 3);
    assert.ok(groups.every(group => group.text.trim().length > 20));
    assert.ok(groups[0].text.includes('LS9'));
    assert.ok(groups[2].text.includes('LS9'));
    assert.ok(mixcutNarrationDuration(body) >= 18);
    const copy = mixcutMockCopy(row);
    assert.equal(copy.titles.length, 3);
    assert.ok(copy.titles.every(title => title.trim()));
    assert.ok(copy.notes.left.trim());
    assert.ok(copy.notes.right.trim());
    assert.equal((await api.quality.checkScript({ task: row, body })).passed, true);
  }
});

test('LS9 presale preserves the supplied multiline content through presentation serialization', async () => {
  const row = (await adapters().schedule.read()).rows.find(row => row.theme === LS9_MIXCUT_THEME);
  const copy = mixcutMockCopy(row);
  assert.equal(copy.titles[0], '近5米3的大六座一把掉头，这就是线控的魔法\n旦用难回！全新智己LS9全系标配全线控底盘');
  assert.equal(copy.titles[1], '上汽旗舰｜全新智己LS9 2.0，预售价33.98万元');
  assert.equal(copy.titles[2], LS9_MIXCUT_PARAGRAPHS[0]);
  const generated = await adapters().skills.generate({ task:row });
  const narration = mixcutSectionGroups(generated.body).map(group => group.text);
  assert.equal(narration[0], LS9_MIXCUT_PARAGRAPHS[1].replace(/\n/gu, ' '));
  assert.equal(narration[1], LS9_MIXCUT_PARAGRAPHS.slice(2, -1).map(paragraph => paragraph.replace(/\n/gu, ' ')).join('\n\n'));
  assert.equal(narration[2], LS9_MIXCUT_PARAGRAPHS.at(-1).replace(/\n/gu, ' '));
  const saved = JSON.parse(JSON.stringify(normalizeMixcutConfig({ presentation: { titles: copy.titles } })));
  assert.deepEqual(saved.presentation.titles, copy.titles);
});

test('schedule mock follows Beijing day, preserves the source as metadata, and is stable', async () => {
  const api = adapters();
  const first = await api.schedule.read();
  const second = await api.schedule.read();
  assert.equal(first.date, '2026-12-10');
  assert.equal(first.timeZone, 'Asia/Shanghai');
  assert.equal(first.sourceUrl, DEFAULT_PRODUCTION_SOURCE);
  assert.equal(first.mode, 'mock');
  assert.deepEqual(first.rows, second.rows);
  const today = first.rows.filter(row => row.date === first.date);
  assert.deepEqual(today.map(row => [row.theme, row.projectName, row.contentType, row.quantity]), [
    ['LS9超级增程家族 双十二促销', 'LS9预热炒作', '数字人口播', 5],
    ['LS6纯电 双十二促销', 'LS6纯电预热炒作', '数字人口播', 5],
    ['竞品对比（理想i6、小鹏 G9L 、腾势N8）', '新LS8纯电-长尾', '图文讲解', 5],
    [LS9_MIXCUT_THEME, 'LS9预热炒作', '视频混剪', 5],
    [LS9_MIXCUT_THEME, 'LS9预热炒作', '视频混剪', 5],
  ]);
  assert.equal(today.reduce((sum, row) => sum + row.quantity, 0), 25);
  assert.equal(new Set(today.map(row => row.id)).size, 5);
  for (const row of today) {
    assert.ok(row.sellingPoints.trim());
    assert.ok(!['digital-human', 'graphic', 'montage'].some(key => row.id === `mock-${first.date}-${key}`));
  }
  assert.equal(first.rows.at(-2).date, '2026-12-09');
  assert.equal(first.rows.at(-1).date, '2026-12-11');
  assert.equal(first.rows.at(-2).quantity, 1);
  assert.equal(first.rows.at(-1).quantity, 1);
});

test('Beijing midnight changes mock dates independently of the computer timezone', async () => {
  const api = createProductionAdapters({ now: () => '2026-12-10T16:00:00Z', delayMs: 0 });
  assert.equal((await api.schedule.read()).date, '2026-12-11');
  const explicit = await api.schedule.read({ date: '2027-01-01', sourceUrl: 'configured-sheet' });
  assert.equal(explicit.rows[0].date, '2027-01-01');
  assert.equal(explicit.rows.at(-2).date, '2026-12-31');
  assert.equal(explicit.sourceUrl, 'configured-sheet');
  await assert.rejects(api.schedule.read({ date: '2026-02-30' }), /有效/u);
});

test('each content type gets its own Skill and structured script covering the task', async () => {
  const api = adapters();
  for (const contentType of [...Object.keys(productionSkillKeys), '数字人讲车', '视频混剪']) {
    const current = task(contentType);
    const result = await api.skills.generate({ task: current });
    assert.equal(result.skillKey, productionSkillKeys[normalizeProductionType(contentType)]);
    assert.equal(result.mode, 'mock');
    assert.ok(result.body.includes('内容类型：' + productionTypeLabel(contentType)));
    assert.match(result.body, /周末出行体验/u);
    assert.match(result.body, /座舱空间展示/u);
    assert.match(result.body, /后备厢装载演示/u);
    const check = await api.quality.checkScript({ task: current, body: result.body, revision: 7 });
    assert.equal(check.status, 'passed');
    assert.equal(check.passed, true);
    assert.equal(check.revision, 7);
    assert.deepEqual(check.issues, []);
    assert.equal(check.label, 'mock/规则自检');
  }
  const a = await api.skills.generate({ task: task() });
  const b = await api.skills.generate({ task: { ...task(), sequence: 2 } });
  assert.notEqual(a.body, b.body);
});

test('all three task types generate and pass checks with optional selling points omitted', async () => {
  const api = adapters();
  for (const contentType of ['数字人讲车', '图文讲解', '视频混剪']) {
    for (const sellingPoints of [undefined, '', '  ', []]) {
      const current = { ...task(contentType), sellingPoints };
      const result = await api.skills.generate({ task: current });
      assert.ok(result.body.includes(current.theme));
      assert.equal(result.skillKey, productionSkillKeys[normalizeProductionType(contentType)]);
      const check = await api.quality.checkScript({ task: current, body: result.body, revision: 1 });
      assert.equal(check.passed, true, contentType);
      assert.deepEqual(check.issues, []);
      const missingTheme = await api.quality.checkScript({ task: current,
        body: result.body.replaceAll(current.theme, '其他主题'), revision: 1 });
      assert.equal(missingTheme.passed, false);
      assert.ok(missingTheme.issues.some(issue => issue.code === 'theme_not_covered'));
    }
  }
});

test('edited script must still cover the theme, selling points and its type structure', async () => {
  const api = adapters();
  const original = await api.skills.generate({ task: task() });
  const missingTheme = await api.quality.checkScript({ task: task(), body: original.body.replaceAll('周末出行体验', '别的主题') });
  assert.equal(missingTheme.passed, false);
  assert.ok(missingTheme.issues.some(issue => issue.code === 'theme_not_covered'));
  const missingPoint = await api.quality.checkScript({ task: task(), body: original.body.replaceAll('后备厢装载演示', '未知内容') });
  assert.ok(missingPoint.issues.some(issue => issue.code === 'selling_point_not_covered'));
  const badStructure = await api.quality.checkScript({ task: task(), body: '周末出行体验，座舱空间展示，后备厢装载演示。' });
  assert.ok(badStructure.issues.some(issue => issue.code === 'invalid_structure'));
  assert.ok(badStructure.issues.every(issue => issue.severity === 'blocking'));
});

test('mixcut accepts plain narration without relaxing explicit storyboard or oral checks', async () => {
  const api = adapters();
  const body = '周末出行体验，先看座舱空间展示，再看后备厢装载演示。';
  const prose = await api.quality.checkScript({ task: task('产品混剪'), body, revision: 3 });
  assert.equal(prose.passed, true);
  assert.equal(prose.revision, 3);
  const malformed = await api.quality.checkScript({ task: task('产品混剪'), body: '镜头1：' + body });
  assert.equal(malformed.passed, false);
  assert.ok(malformed.issues.some(issue => issue.code === 'invalid_structure'));
  assert.equal((await api.quality.checkScript({ task: task(), body })).passed, false);
  assert.equal((await api.quality.checkScript({ task: task('产品混剪'), body: '没有当前主题与卖点的旁白。' })).passed, false);
});

test('empty scripts and unsupported or incomplete tasks cannot pass', async () => {
  const api = adapters();
  const empty = await api.quality.checkScript({ task: task(), body: '   ' });
  assert.equal(empty.passed, false);
  assert.ok(empty.issues.some(issue => issue.code === 'empty_script'));
  await assert.rejects(api.skills.generate({ task: task('直播') }), /不支持/u);
  await assert.rejects(api.skills.generate({ task: { ...task(), theme: '' } }), /补齐任务主题/u);
  const missing = await api.quality.checkScript({ task: { contentType: '直播' }, body: '任意文案' });
  assert.equal(missing.status, 'failed');
  assert.ok(missing.issues.some(issue => issue.code === 'unsupported_type'));
});

test('array selling points and punctuation-normalized coverage work without changing the contract', async () => {
  const api = adapters();
  const current = { ...task(), theme: 'LS8 · 周末出行', sellingPoints: ['座舱空间展示', '后备厢装载演示'] };
  const result = await api.skills.generate({ task: current });
  const check = await api.quality.checkScript({ task: current, body: result.body.replaceAll('LS8 · 周末出行', 'ls8周末出行') });
  assert.equal(check.passed, true);
});

test('injected providers use the same interface and propagate failures for per-task retry', async () => {
  const failure = new Error('测试：Skill 暂时不可用');
  const observed = [];
  const api = createProductionAdapters({ delayMs: 0, providers: {
    schedule: { read: async input => ({ rows: [], mode: 'api', sourceUrl: input.sourceUrl }) },
    skills: { generate: async input => { observed.push(input.task.id); throw failure; } },
    quality: { checkScript: async input => ({ passed: true, revision: input.revision, mode: 'api' }) },
  } });
  assert.equal((await api.schedule.read({ sourceUrl: 'test-source' })).mode, 'api');
  await assert.rejects(api.skills.generate({ task: task() }), error => error === failure);
  assert.deepEqual(observed, ['task-1']);
  assert.equal((await api.quality.checkScript({ revision: 3 })).revision, 3);
});

test('abort prevents work before start and while waiting in mock latency', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(adapters().schedule.read({ signal: controller.signal }), { name: 'AbortError' });
  let called = false;
  const api = createProductionAdapters({ delayMs: 1000, providers: { skills: { generate: async () => { called = true; } } } });
  const during = new AbortController();
  const pending = api.skills.generate({ task: task(), signal: during.signal });
  during.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(called, false);
});

test('abort rejects an in-flight provider even when that provider does not implement cancellation', async () => {
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  let finish;
  const api = createProductionAdapters({ delayMs: 0, providers: { skills: { generate: () => {
    started();
    return new Promise(resolve => { finish = resolve; });
  } } } });
  const controller = new AbortController();
  const pending = api.skills.generate({ task: task(), signal: controller.signal });
  await ready;
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  finish({ body: 'stale result' });
});


test('the two LS9 mixing tasks share brief, titles, narration and notes with independent task IDs', async () => {
  const api = adapters();
  const rows = (await api.schedule.read()).rows.filter(row => row.contentType === '视频混剪');
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0].id, rows[1].id);
  assert.equal(rows[1].theme, rows[0].theme);
  assert.equal(rows[1].sellingPoints, rows[0].sellingPoints);
  assert.deepEqual(mixcutMockCopy(rows[1]), mixcutMockCopy(rows[0]));
  const [first, second] = await Promise.all(rows.map(row => api.skills.generate({ task:{ ...row, sequence:1 } })));
  assert.equal(second.body, first.body);
});
