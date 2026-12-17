import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { buildMixcutPlan, parseMixcutShots, normalizeMixcutConfig, searchMixcutAssets,
  mixcutOverlap, mixcutCombinationSignature, MIXCUT_CATALOG } from './im-canvas-mixcut-plan.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';
import { singleMixcut, MIXCUT_STAGES } from './im-canvas-single-mixcut.js';
import { MIXCUT_TEMPLATES } from './im-canvas-mixcut-templates.js';

const catalogOf = count => Array.from({ length: count }, (_, index) => ({
  assetId: 'asset-' + index, contentFingerprint: 'file-' + index,
  name: 'LS8 产品外观座舱', duration: 60, src: 'assets/sample-' + index + '.mp4',
  metadata: { model: 'LS8', tags: ['外观', '座舱', '产品'] },
}));
const twoShots = '镜头1｜外观\n画面：LS8 产品外观\n旁白：看看外观。\n\n镜头2｜座舱\n画面：LS8 产品座舱\n旁白：看看座舱。';

test('default production script plans exactly three distinct, bounded-overlap variants', async () => {
  const generated = await createProductionAdapters({ delayMs: 0 }).skills.generate({ task: {
    contentType: '产品混剪', theme: 'LS8 产品细节混剪', sellingPoints: '车身外观展示；座舱细节呈现',
  } });
  const plan = buildMixcutPlan({ script: generated, config: { count:3 } });
  assert.equal(plan.ready, true);
  assert.equal(plan.variants.length, 3);
  assert.equal(new Set(plan.variants.map(item => item.variantId)).size, 3);
  assert.equal(new Set(plan.variants.map(item => item.signature)).size, 3);
  for (const [index, variant] of plan.variants.entries()) {
    assert.equal(new Set(variant.materials.map(item => item.contentFingerprint)).size, plan.shots.length);
    assert.ok(variant.materials.every(item => item.duration >= item.shotDuration && item.score >= .7));
    assert.ok(plan.variants.slice(0, index).every(previous => mixcutOverlap(variant.materials, previous.materials) <= .5));
  }
});

test('catalog fingerprints correspond to actual different files and measured media paths', async () => {
  assert.equal(new Set(MIXCUT_CATALOG.map(item => item.contentFingerprint)).size, MIXCUT_CATALOG.length);
  for (const asset of MIXCUT_CATALOG) {
    const bytes = await readFile(new URL(asset.src, import.meta.url));
    assert.equal(asset.contentFingerprint, 'sha256:' + createHash('sha256').update(bytes).digest('hex'));
    assert.ok(asset.duration > 0);
  }
});

test('different IDs for identical content do not inflate capacity; missing fingerprints are excluded', () => {
  const catalog = catalogOf(2);
  catalog.push({ ...catalog[0], assetId: 'other-id' });
  catalog.push({ ...catalog[0], assetId: 'unidentified', contentFingerprint: '' });
  const shot = parseMixcutShots(twoShots)[0];
  assert.equal(searchMixcutAssets({ shot, catalog }).length, 2);
  const plan = buildMixcutPlan({ script: twoShots, catalog, config: { count: 2, maxOverlap: 1 } });
  assert.equal(plan.ready, false);
  assert.equal(plan.readyCount, 1);
  assert.match(plan.shortages[0].message, /1\/2/u);
});

test('combination identity ignores order and never treats permutation as a new version', () => {
  const materials = catalogOf(2);
  assert.equal(mixcutCombinationSignature(materials), mixcutCombinationSignature([...materials].reverse()));
  const plan = buildMixcutPlan({ script: twoShots, catalog: materials, config: { count: 2, maxOverlap: 1 } });
  assert.equal(plan.variants.length, 1);
});

test('used-material penalty favors unused assets while the zero-penalty rule remains deterministic', () => {
  const catalog = catalogOf(4);
  const penalized = buildMixcutPlan({ script: twoShots, catalog, config: { count: 2, usedPenalty: .5, maxOverlap: 1 } });
  const unpenalized = buildMixcutPlan({ script: twoShots, catalog, config: { count: 2, usedPenalty: 0, maxOverlap: 1 } });
  assert.equal(mixcutOverlap(...penalized.variants.map(item => item.materials)), 0);
  assert.ok(mixcutOverlap(...unpenalized.variants.map(item => item.materials)) > 0);
  assert.deepEqual(penalized, buildMixcutPlan({ script: twoShots, catalog, config: { count: 2, usedPenalty: .5, maxOverlap: 1 } }));
});

test('strict batch overlap, empty candidates and too-short clips return actionable shortages', () => {
  const strict = buildMixcutPlan({ script: twoShots, catalog: catalogOf(4), config: { count: 3, maxOverlap: 0 } });
  assert.equal(strict.readyCount, 2);
  assert.equal(strict.ready, false);
  const short = buildMixcutPlan({ script: twoShots, catalog: catalogOf(4).map(item => ({ ...item, duration: 1 })), config: { count: 1 } });
  assert.equal(short.readyCount, 0);
  assert.equal(short.shortages.length, 2);
  assert.match(short.shortages[0].message, /时长/u);
  const otherModel = buildMixcutPlan({ script: twoShots.replaceAll('LS8', 'LS9'), catalog: catalogOf(4), config: { count: 1, minScore: 0 } });
  assert.equal(otherModel.ready, false);
});

test('the LS9 target offered in the workbench plans with the preloaded user videos', () => {
  assert.equal(normalizeMixcutConfig({ targetModel: 'ls9' }).targetModel, 'LS9');
  const plan = buildMixcutPlan({ script: twoShots.replaceAll('LS8', 'LS9'), config: { count: 3, targetModel: 'LS9' } });
  assert.equal(plan.ready, true);
  assert.equal(plan.variants.length, 3);
  assert.ok(plan.variants.every(variant => variant.materials.every(asset =>
    asset.metadata.model === 'LS9' && asset.src.startsWith('assets/mixcut/user-presets/'))));
  assert.throws(() => normalizeMixcutConfig({ targetModel: 'LS10' }), /目标车型/u);
});

test('mock relevance is stable tag coverage and cannot become nonzero without recognized terms', () => {
  const shot = { query: 'LS8 外观 座舱', duration: 3 };
  const catalog = catalogOf(2);
  catalog[1] = { ...catalog[1], name: 'LS8 外观', metadata: { model: 'LS8', tags: ['外观'] } };
  const matches = searchMixcutAssets({ shot, catalog, minScore: .5 });
  assert.deepEqual(matches.map(item => item.score), [1, .5]);
  assert.equal(searchMixcutAssets({ shot, catalog, minScore: .7 }).length, 1);
  assert.deepEqual(searchMixcutAssets({ shot: { query: '未知文字', duration: 3 }, catalog, minScore: 0 }), []);
});

test('plain narration splits without paraphrasing; structured explicit durations survive an identical narration snapshot', () => {
  const plain = 'LS8 产品外观亮眼。\n座舱细节清晰！';
  assert.deepEqual(parseMixcutShots(plain).map(item => item.narration), ['LS8 产品外观亮眼。', '座舱细节清晰！']);
  const body = twoShots.replace('画面：LS8 产品外观', '时长：12秒\n画面：LS8 产品外观');
  const plan = buildMixcutPlan({ script: { body }, config: { count: 1, narration: body }, catalog: catalogOf(3) });
  assert.equal(plan.shots[0].duration, 12);
  assert.equal(plan.shots[1].duration, 3);
  assert.throws(() => buildMixcutPlan({ script: twoShots, config: { narration: '一段旁白。' } }), /段落数量/u);
  assert.throws(() => buildMixcutPlan({ script: twoShots.replace('画面：', '时长：0秒\n画面：'), config: {} }), /时长/u);
});

test('settings accept API aliases but reject invalid counts, thresholds and templates', () => {
  assert.equal(normalizeMixcutConfig({ variantCount: 3, subtitleText: '字幕' }).count, 3);
  assert.equal(normalizeMixcutConfig({ subtitleText: '字幕' }).subtitles, '字幕');
  assert.equal(normalizeMixcutConfig({ templateVersion: 999 }).templateVersion, MIXCUT_TEMPLATES[0].version);
  const plan = buildMixcutPlan({ script: twoShots, config: { count: 1, templateVersion: 999 }, catalog: catalogOf(2) });
  assert.equal(plan.template.version, MIXCUT_TEMPLATES[0].version);
  assert.equal(plan.config.templateVersion, plan.template.version);
  assert.equal(plan.template.subtitleStyle.id, 'white-outline-bottom');
  for (const count of [0, 51, 1.2, true, '', 'NaN']) assert.throws(() => normalizeMixcutConfig({ count }));
  for (const field of ['minScore', 'maxOverlap']) for (const value of [-.1, 1.1, NaN]) assert.throws(() => normalizeMixcutConfig({ [field]: value }));
  assert.throws(() => normalizeMixcutConfig({ templateId: 'missing' }));
  assert.equal(MIXCUT_TEMPLATES.length, 9);
  assert.equal(MIXCUT_TEMPLATES.some(item => item.sourceName === 'image (7).png'), false);
  assert.ok(MIXCUT_TEMPLATES.every(item => item.subtitleStyle.id === 'white-outline-bottom'));
});

test('presentation settings normalize optional defaults without changing legacy configuration shape', () => {
  assert.equal(normalizeMixcutConfig({}).presentation, undefined);
  const input = { titles:[' 产品细节 ', '空间'], notes:{ left:' 测试小字 ' }, voiceId:'voice-1', guideArrow:true };
  const config = normalizeMixcutConfig({ presentation:input });
  assert.deepEqual(config.presentation, { titles:['产品细节', '空间'], notes:{ left:'测试小字', right:'' },
    voiceId:'voice-1', aspectRatio:'9:16', bgmId:'', guideArrow:true, coverEnabled:false });
  input.titles[0] = '改变原对象';
  assert.equal(config.presentation.titles[0], '产品细节');
  for (const presentation of [null, [], { titles:['a', 'b', 'c', 'd'] }, { titles:[42] },
    { aspectRatio:'16:9' }, { guideArrow:'yes' }, { notes:[] }]) assert.throws(() => normalizeMixcutConfig({ presentation }));
  const plan = buildMixcutPlan({ script:twoShots, config:{ count:1 }, catalog:catalogOf(3) });
  assert.equal(plan.candidates[0].assets.length, plan.candidates[0].candidateCount);
  assert.ok(plan.candidates[0].assets.every(asset => asset.contentFingerprint && asset.src));
});

test('manual candidate assignments are bounded and remain unscored while identical content cannot increase capacity', () => {
  assert.equal(normalizeMixcutConfig({}).uploadedMaterials, undefined);
  assert.deepEqual(normalizeMixcutConfig({ uploadedMaterials:{ 'shot-1':['asset-1', 'asset-1'] } }).uploadedMaterials,
    { 'shot-1':['asset-1'] });
  for (const uploadedMaterials of [null, [], { unknown:['asset-1'] }, { 'shot-51':['asset-1'] },
    { 'shot-1':[123] }, { 'shot-1':Array(51).fill('asset-1') }]) assert.throws(() => normalizeMixcutConfig({ uploadedMaterials }));
  const [first, second] = catalogOf(2).map(({ score, ...asset }) => asset);
  const alias = { ...first, assetId:'alias' };
  const insufficient = buildMixcutPlan({ script:twoShots, catalog:[], config:{ count:1 },
    manualCandidates:{ 'shot-1':[first, alias], 'shot-2':[first] } });
  assert.equal(insufficient.ready, false);
  assert.equal(insufficient.candidates[0].assets.length, 1);
  const ready = buildMixcutPlan({ script:twoShots, catalog:[], config:{ count:1 },
    manualCandidates:{ 'shot-1':[first], 'shot-2':[second] } });
  assert.equal(ready.ready, true);
  assert.ok(ready.variants[0].materials.every(asset => asset.score === undefined));
  const short = buildMixcutPlan({ script:twoShots, catalog:[], config:{ count:1 },
    manualCandidates:{ 'shot-1':[{ ...first, duration:1 }], 'shot-2':[second] } });
  assert.equal(short.ready, false);
  assert.throws(() => buildMixcutPlan({ script:twoShots, manualCandidates:{ 'shot-3':[first] } }), /镜头已不存在/);
});

test('shared single mock reports completion, forwards the frozen snapshot and is cancellable', async () => {
  const progress = [];
  const result = await singleMixcut({ snapshot: { variantId: 'v1', templateId: 'style-2', materials: catalogOf(2) },
    durationMs: 0, onProgress: value => progress.push(value) });
  assert.deepEqual(progress, [0, 100]);
  assert.equal(result.mode, 'mock');
  assert.equal(result.src, 'assets/mixcut/demo.mp4');
  assert.equal(result.variantId, 'v1');
  assert.equal(result.plannedMaterials.length, 2);
  assert.match(result.label, /未执行真实拼接/u);
  const controller = new AbortController();
  const pending = singleMixcut({ signal: controller.signal, durationMs: 1000 });
  controller.abort();
  await assert.rejects(pending, error => error.name === 'AbortError');
  const snapshot = { variantId: 'v2' };
  assert.equal(await singleMixcut({ snapshot, provider: input => input.snapshot }), snapshot);
  assert.equal(MIXCUT_STAGES.at(-1).end, 100);
});

test('default mock generation remains pending for one second with intermediate progress', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const progress = []; let completed = false;
  const pending = singleMixcut({ onProgress: value => progress.push(value) }).then(() => { completed = true; });
  for (let index = 0; index < 8; index++) t.mock.timers.tick(100);
  await Promise.resolve();
  assert.equal(completed, false);
  assert.equal(progress.at(-1), 80);
  for (let index = 0; index < 2; index++) t.mock.timers.tick(100);
  await pending;
  assert.equal(completed, true);
  assert.equal(progress.at(-1), 100);
});
