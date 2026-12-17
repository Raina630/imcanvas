import test from 'node:test';
import assert from 'node:assert/strict';
import { mixcutCollectionAssets, mixcutCollectionIds, visibleMixcutPlan, mixcutSectionGallery, moveMixcutMaterial, mixcutMaterialDropTarget, mixcutSectionReplacements, mixcutPlanOrderReplacements, mixcutMaterialKey, mixcutSectionAvailableAssets, matchMixcutSection } from './im-canvas-mixcut-material-state.js';
import { buildMixcutPlan } from './im-canvas-mixcut-plan.js';
import { updateMixcutConfig } from './im-canvas-mixcut-jobs.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';

async function fixture() {
  const api = createProductionAdapters({ delayMs: 0 });
  const task = (await api.schedule.read()).rows.find(row => row.contentType === '视频混剪');
  const script = await api.skills.generate({ task });
  return buildMixcutPlan({ script, config: { count: 3 } });
}

test('user-supplied LS9 videos fill real playable slots and default collections include every selected material', async () => {
  const plan = await fixture();
  assert.equal(plan.ready, true);
  assert.equal(plan.variants.length, 3);
  for (const variant of plan.variants) for (const material of variant.materials) {
    assert.match(material.src, /^assets\/mixcut\/user-presets\/.+\.mp4$/u);
    assert.ok(material.duration >= material.shotDuration);
    assert.ok(mixcutCollectionIds(plan, variant, material.shotId).includes(material.assetId));
    assert.ok(mixcutCollectionAssets(plan, variant, material.shotId).some(asset => asset.assetId === material.assetId));
  }
  assert.equal(visibleMixcutPlan(plan).ready, true);
});

test('removing a selected video clears only that version and shot, persists through reopening and blocks output', async () => {
  const plan = await fixture(), variant = plan.variants[0], selected = variant.materials[0];
  const collections = { [variant.variantId]: { [selected.shotId]: [] } };
  const restored = JSON.parse(JSON.stringify({ plan, materialCollections: collections }));
  const visible = visibleMixcutPlan(restored.plan, restored.materialCollections);
  assert.equal(visible.ready, false);
  assert.deepEqual(visible.missing, [{ variantId: variant.variantId, shotId: selected.shotId, label: plan.shots[0].label }]);
  assert.equal(visible.variants[0].materials.length, variant.materials.length - 1);
  assert.deepEqual(visible.variants[1].materials, plan.variants[1].materials);
  assert.equal(plan.variants[0].materials[0], selected, 'candidate data remains available for adding back');
  collections[variant.variantId][selected.shotId] = [selected.assetId];
  assert.equal(visibleMixcutPlan(plan, collections).ready, true);
});

test('removing an unselected alternative preserves the chosen clip; presentation edits retain collections', async () => {
  const plan = await fixture(), variant = plan.variants[0], selected = variant.materials[1];
  const ids = mixcutCollectionIds(plan, variant, selected.shotId);
  const collections = { [variant.variantId]: { [selected.shotId]: ids.filter(id => id === selected.assetId) } };
  assert.equal(visibleMixcutPlan(plan, collections).ready, true);
  const run = { plan, materialCollections: collections, configRevision: 1 };
  assert.equal(updateMixcutConfig(run, { presentation: { guideArrow: true } }).materialCollections, collections);
  assert.equal(updateMixcutConfig(run, { scriptRevision: 2 }).materialCollections, undefined);
});

function galleryFixture() {
  const assets = Object.fromEntries(['opening', 'other-opening', 'shared', 'alternative', 'detail', 'middle-end', 'ending'].map(assetId =>
    [assetId, { assetId, name: assetId, duration: 12, src: '/assets/' + assetId + '.mp4' }]));
  const shots = ['start', 'middle-a', 'middle-b', 'end'].map(id => ({ id, label: id, duration: 3 }));
  const materials = ids => ids.map((assetId, index) => ({ ...assets[assetId], shotId: shots[index].id, shotDuration: 3 }));
  const plan = { ready: true, shots, candidates: [
    { shotId: 'start', assets: [assets.opening, assets['other-opening']] },
    { shotId: 'middle-a', assets: [assets.shared, assets.alternative, assets.detail] },
    { shotId: 'middle-b', assets: [assets.alternative, assets['middle-end'], assets.shared] },
    { shotId: 'end', assets: [assets.ending] },
  ], variants: [
    { variantId: 'group-1', materials: materials(['opening', 'shared', 'middle-end', 'ending']) },
    { variantId: 'group-2', materials: materials(['other-opening', 'alternative', 'detail', 'ending']) },
  ] };
  return { plan, shots, first: plan.variants[0], second: plan.variants[1] };
}

test('section galleries keep opening and ending separate and merge middle assets with shot provenance', () => {
  const { plan, shots, first } = galleryFixture();
  const ids = entries => entries.map(entry => entry.asset.assetId);
  assert.deepEqual(ids(mixcutSectionGallery(plan, first, shots.slice(0, 1))), ['opening']);
  assert.deepEqual(ids(mixcutSectionGallery(plan, first, shots.slice(-1))), ['ending']);
  const middle = mixcutSectionGallery(plan, first, shots.slice(1, -1));
  assert.deepEqual(ids(middle), ['shared', 'alternative', 'detail', 'middle-end']);
  assert.deepEqual(middle[0].shotIds, ['middle-a', 'middle-b']);
  assert.deepEqual(middle[0].selectedShotIds, ['middle-a']);
  assert.deepEqual(middle[1].shotIds, ['middle-a', 'middle-b']);
  assert.deepEqual(middle[1].selectedShotIds, []);
  assert.deepEqual(middle.at(-1).selectedShotIds, ['middle-b']);
  assert.equal(middle[0].asset, plan.candidates[1].assets[0], 'the first matching asset keeps its original reference');
});

test('section collections retain remaining provenance when the same asset is removed from one shot', () => {
  const { plan, shots, first, second } = galleryFixture();
  const collections = { [first.variantId]: { start: [], 'middle-a': ['alternative'] } };
  const middle = mixcutSectionGallery(plan, first, shots.slice(1, -1), collections);
  const shared = middle.find(entry => entry.asset.assetId === 'shared');
  assert.deepEqual(shared.shotIds, ['middle-b']);
  assert.deepEqual(shared.selectedShotIds, [], 'the removed selected slot no longer marks the unified card as selected');
  assert.deepEqual(middle.find(entry => entry.asset.assetId === 'alternative').shotIds, ['middle-a', 'middle-b']);
  assert.deepEqual(mixcutSectionGallery(plan, first, shots.slice(0, 1), collections), []);
  assert.deepEqual(mixcutSectionGallery(plan, second, shots.slice(0, 1), collections).map(entry => entry.asset.assetId), ['other-opening']);
  const emptied = { [first.variantId]: { 'middle-a': [], 'middle-b': [] } };
  assert.deepEqual(mixcutSectionGallery(plan, first, shots.slice(1, -1), emptied), []);
  assert.deepEqual(mixcutSectionGallery(plan, first, shots.slice(-1), emptied).map(entry => entry.asset.assetId), ['ending']);
});

test('section order prioritizes known ids and keeps unseen assets stable without changing the plan', () => {
  const { plan, shots, first, second } = galleryFixture();
  const order = ['middle-end', 'removed-id', 'middle-end', 'alternative'];
  const collections = { [first.variantId]: { 'middle-a': ['shared', 'alternative', 'detail'] } };
  const before = JSON.stringify({ plan, collections, order });
  const ordered = mixcutSectionGallery(plan, first, shots.slice(1, -1), collections, order);
  assert.deepEqual(ordered.map(entry => entry.asset.assetId), ['middle-end', 'alternative', 'shared', 'detail']);
  assert.deepEqual(ordered.find(entry => entry.asset.assetId === 'shared').shotIds, ['middle-a', 'middle-b']);
  const other = mixcutSectionGallery(plan, second, shots.slice(1, -1), collections, ['detail']);
  assert.equal(other[0].asset.assetId, 'detail');
  assert.deepEqual(mixcutSectionGallery(plan, first, shots.slice(1, -1)).map(entry => entry.asset.assetId),
    ['shared', 'alternative', 'detail', 'middle-end'], 'another group or order does not change the default projection');
  assert.equal(JSON.stringify({ plan, collections, order }), before);
  assert.deepEqual(mixcutSectionGallery(undefined, undefined, []), []);
});

test('gallery order ignores removed assets while new materials append in source order', () => {
  const { plan, shots, first } = galleryFixture();
  const collections = { [first.variantId]: { 'middle-a': ['alternative', 'detail'], 'middle-b': ['middle-end'] } };
  const ordered = mixcutSectionGallery(plan, first, shots.slice(1, -1), collections, ['shared', 'middle-end']);
  assert.deepEqual(ordered.map(entry => entry.asset.assetId), ['middle-end', 'alternative', 'detail']);
  assert.deepEqual(ordered.find(entry => entry.asset.assetId === 'alternative').shotIds, ['middle-a']);
});

test('moving a material uses the original target index and preserves invalid or duplicate inputs', () => {
  const ids = ['opening', 'middle', 'ending'];
  assert.deepEqual(moveMixcutMaterial(ids, 'opening', 'ending'), ['middle', 'ending', 'opening']);
  assert.deepEqual(moveMixcutMaterial(ids, 'ending', 'opening'), ['ending', 'opening', 'middle']);
  assert.deepEqual(ids, ['opening', 'middle', 'ending']);
  for (const [from, to] of [['middle', 'middle'], ['missing', 'ending'], ['opening', 'missing']])
    assert.equal(moveMixcutMaterial(ids, from, to), ids);
  const duplicates = ['opening', 'middle', 'opening'];
  assert.equal(moveMixcutMaterial(duplicates, 'opening', 'middle'), duplicates);
  const invalid = ['opening', null, 'ending'];
  assert.equal(moveMixcutMaterial(invalid, 'opening', 'ending'), invalid);
  assert.equal(moveMixcutMaterial(undefined, 'opening', 'ending'), undefined);
  assert.equal(moveMixcutMaterial(null, 'opening', 'ending'), null);
});

test('explicit drop edges insert before or after a target in both directions and at the gallery ends', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveMixcutMaterial(ids, 'a', 'c', 'before'), ['b', 'a', 'c', 'd']);
  assert.deepEqual(moveMixcutMaterial(ids, 'a', 'c', 'after'), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveMixcutMaterial(ids, 'd', 'b', 'before'), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveMixcutMaterial(ids, 'd', 'b', 'after'), ['a', 'b', 'd', 'c']);
  assert.deepEqual(moveMixcutMaterial(ids, 'b', 'a', 'before'), ['b', 'a', 'c', 'd']);
  assert.deepEqual(moveMixcutMaterial(ids, 'b', 'd', 'after'), ['a', 'c', 'd', 'b']);
  assert.deepEqual(ids, ['a', 'b', 'c', 'd']);
});

test('unchanged drop edges and invalid placement preserve the original order reference', () => {
  const ids = ['a', 'b', 'c'];
  for (const [source, target, edge] of [['a', 'b', 'before'], ['b', 'a', 'after'], ['b', 'c', 'before'],
    ['c', 'b', 'after'], ['b', 'b', 'before'], ['b', 'b', 'after'], ['a', 'c', 'unknown'], ['a', 'c', null],
    ['missing', 'c', 'before'], ['a', 'missing', 'after']])
    assert.equal(moveMixcutMaterial(ids, source, target, edge), ids);
  const invalid = ['a', null, 'c'], duplicate = ['a', 'b', 'a'];
  assert.equal(moveMixcutMaterial(invalid, 'a', 'c', 'after'), invalid);
  assert.equal(moveMixcutMaterial(duplicate, 'a', 'b', 'before'), duplicate);
});

const dropCards = [
  { assetId: 'a', left: 10, top: 10, right: 110, bottom: 90 },
  { assetId: 'b', left: 130, top: 10, right: 230, bottom: 90 },
  { assetId: 'c', left: 10, top: 130, right: 110, bottom: 210 },
  { assetId: 'd', left: 130, top: 130, right: 230, bottom: 210 },
];

test('gallery drop targets split card faces at their horizontal midpoint and support outer edges', () => {
  const before = JSON.stringify(dropCards);
  for (const [x, y, assetId, placement] of [[35, 40, 'a', 'before'], [85, 40, 'a', 'after'],
    [60, 40, 'a', 'after'], [155, 40, 'b', 'before'], [205, 40, 'b', 'after'],
    [-40, -20, 'a', 'before'], [400, 260, 'd', 'after']])
    assert.deepEqual(mixcutMaterialDropTarget(dropCards, x, y), { assetId, placement });
  assert.equal(JSON.stringify(dropCards), before, 'geometry remains unchanged');
});

test('card gaps, row gaps and the add-material area resolve to the nearest row and edge', () => {
  const shuffled = [dropCards[3], dropCards[0], dropCards[2], dropCards[1]];
  for (const cards of [dropCards, shuffled]) {
    for (const [x, y, assetId, placement] of [[116, 40, 'a', 'after'], [124, 40, 'b', 'before'],
      [40, 105, 'a', 'before'], [40, 115, 'c', 'before'], [205, 105, 'b', 'after'],
      [205, 115, 'd', 'after'], [350, 170, 'd', 'after'], [120, 110, 'a', 'after']])
      assert.deepEqual(mixcutMaterialDropTarget(cards, x, y), { assetId, placement });
  }
});

test('drop target geometry rejects empty, inverted and non-finite rectangles and invalid pointer positions', () => {
  const bad = [null, {}, { ...dropCards[0], right: 10 }, { ...dropCards[0], bottom: 9 },
    { ...dropCards[0], left: NaN }, { ...dropCards[0], top: Infinity }, { ...dropCards[0], assetId: '' },
    { ...dropCards[0], assetId: ' ' }];
  for (const cards of [undefined, null, {}, [], bad]) assert.equal(mixcutMaterialDropTarget(cards, 40, 40), null);
  for (const [x, y] of [[NaN, 40], [40, Infinity], ['40', 40], [40, undefined]])
    assert.equal(mixcutMaterialDropTarget(dropCards, x, y), null);
  assert.deepEqual(mixcutMaterialDropTarget([...bad, dropCards[0]], 40, 40), { assetId: 'a', placement: 'before' });
});

test('section reordering remaps selected clips to their original shot slots without crossing groups or sections', () => {
  const { plan, first, shots } = galleryFixture();
  const before = JSON.stringify(plan);
  assert.deepEqual(mixcutSectionReplacements(plan, first.variantId, shots.slice(1, -1),
    ['opening', 'alternative', 'middle-end', 'ending', 'shared']), [
    { variantId: first.variantId, shotId: 'middle-a', assetId: 'middle-end' },
    { variantId: first.variantId, shotId: 'middle-b', assetId: 'shared' },
  ]);
  assert.deepEqual(mixcutSectionReplacements(plan, first.variantId, shots.slice(0, 1), ['ending', 'opening']), []);
  assert.deepEqual(mixcutSectionReplacements(plan, first.variantId, shots.slice(-1), ['shared', 'ending']), []);
  assert.deepEqual(mixcutSectionReplacements(plan, 'missing-group', shots, ['middle-end']), []);
  assert.deepEqual(mixcutSectionReplacements(plan, first.variantId, [], ['middle-end']), []);
  assert.equal(JSON.stringify(plan), before);
});

test('hidden or unlisted selected materials stay in their relative tail order and gallery alternatives stay unselected', () => {
  const { plan, first, shots } = galleryFixture();
  const middleShots = [...shots.slice(1, -1), { id: 'middle-c', duration: 3 }];
  const extended = { ...plan, variants: plan.variants.map(variant => variant !== first ? variant : { ...variant,
    materials: [...variant.materials, { assetId: 'third-selected', name: '第三段', shotId: 'middle-c', duration: 12 }] }) };
  assert.deepEqual(mixcutSectionReplacements(extended, first.variantId, middleShots,
    ['alternative', 'third-selected', 'removed-id', 'third-selected']), [
    { variantId: first.variantId, shotId: 'middle-a', assetId: 'third-selected' },
    { variantId: first.variantId, shotId: 'middle-b', assetId: 'shared' },
    { variantId: first.variantId, shotId: 'middle-c', assetId: 'middle-end' },
  ]);
  assert.deepEqual(mixcutSectionReplacements(plan, first.variantId, shots.slice(1, -1), ['alternative', 'detail']), []);
  const withMissingSlot = [shots[1], { id: 'empty-middle-slot', duration: 20 }, shots[2]];
  assert.equal(mixcutSectionReplacements(plan, first.variantId, withMissingSlot, ['middle-end']).length, 2,
    'a slot without raw material does not consume a selected clip');
});

test('section reordering rejects a clip shorter than its new target without mutating the plan', () => {
  const { plan, first, shots } = galleryFixture();
  const targets = [{ ...shots[1], duration: 8 }, shots[2]];
  const shortPlan = { ...plan, variants: plan.variants.map(variant => variant !== first ? variant : { ...variant,
    materials: variant.materials.map(material => material.shotId !== 'middle-b' ? material : { ...material, duration: 4 }) }) };
  const before = JSON.stringify(shortPlan);
  assert.throws(() => mixcutSectionReplacements(shortPlan, first.variantId, targets, ['middle-end', 'shared']),
    /短于.*middle-a.*所需时长/u);
  assert.equal(JSON.stringify(shortPlan), before);
  assert.equal(mixcutSectionReplacements(plan, first.variantId, [{ ...shots[1], duration: 12 }, shots[2]],
    ['middle-end', 'shared']).length, 2, 'a clip exactly as long as its target is valid');
});

test('plan ordering applies only configured array orders in their own variant and section', () => {
  const { plan, first, second } = galleryFixture();
  const orders = { [first.variantId]: { 1: ['middle-end', 'shared'] },
    [second.variantId]: { 0: ['ending', 'other-opening'], 1: 'invalid-order', 2: ['shared'] } };
  const before = JSON.stringify({ plan, orders });
  assert.deepEqual(mixcutPlanOrderReplacements(plan, orders), [
    { variantId: first.variantId, shotId: 'middle-a', assetId: 'middle-end' },
    { variantId: first.variantId, shotId: 'middle-b', assetId: 'shared' },
  ]);
  const both = { ...orders, [second.variantId]: { 1: ['detail', 'alternative'] } };
  assert.deepEqual(mixcutPlanOrderReplacements(plan, both).slice(2), [
    { variantId: second.variantId, shotId: 'middle-a', assetId: 'detail' },
    { variantId: second.variantId, shotId: 'middle-b', assetId: 'alternative' },
  ]);
  assert.deepEqual(mixcutPlanOrderReplacements(plan), []);
  assert.deepEqual(mixcutPlanOrderReplacements(plan, { [first.variantId]: { 1: [] } }), []);
  assert.deepEqual(mixcutPlanOrderReplacements(undefined), []);
  assert.equal(JSON.stringify({ plan, orders }), before);
});

function distinctSectionFixture() {
  const assets = ['opening', 'middle', 'ending', 'extra-a', 'extra-b'].map((assetId, index) => ({ assetId,
    src:'/videos/' + assetId + '.mp4', duration:20, contentFingerprint:'file-' + index }));
  const alias = { ...assets[0], assetId:'renamed-opening', src:'/videos/renamed.mp4' };
  const shots = ['start', 'middle', 'end'].map(id => ({ id, shotId:id, duration:3, label:id }));
  const variant = { variantId:'group', materials:shots.map((shot, index) => ({ ...assets[index], shotId:shot.id })) };
  const plan = { ready:true, shots, variants:[variant], candidates:shots.map(shot => ({ shotId:shot.id, assets:[...assets, alias] })) };
  return { plan, variant, shots, assets, alias };
}

test('opening, middle and ending galleries cannot repeat videos, including renamed aliases', () => {
  const { plan, variant, shots } = distinctSectionFixture();
  const visible = shots.map(shot => mixcutSectionGallery(plan, variant, [shot]));
  const keys = visible.flatMap(entries => entries.map(entry => mixcutMaterialKey(entry.asset)));
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(visibleMixcutPlan(plan).ready, true, 'every valid frozen shot stays assigned');
  assert.deepEqual(visible.map(entries => entries[0].asset.assetId), ['opening', 'middle', 'ending']);
});

test('restored duplicate collections retain one section owner and preserve other groups', () => {
  const { plan, variant, shots } = distinctSectionFixture();
  const collections = { group:{ start:['opening', 'extra-a'], middle:['middle', 'opening', 'renamed-opening', 'extra-a'], end:['ending', 'extra-a'] } };
  const before = JSON.stringify({ plan, collections });
  const galleries = shots.map(shot => mixcutSectionGallery(plan, variant, [shot], collections));
  assert.deepEqual(galleries.map(entries => entries.map(entry => entry.asset.assetId)), [['opening', 'extra-a'], ['middle'], ['ending']]);
  assert.equal(JSON.stringify({ plan, collections }), before);
  const available = mixcutSectionAvailableAssets(plan, variant, 'middle', collections);
  assert.ok(!available.some(asset => ['opening', 'renamed-opening', 'ending', 'extra-a'].includes(asset.assetId)));
  assert.ok(available.some(asset => asset.assetId === 'extra-b'));
});

test('section matching backtracks to a unique assignment and never falls back to duplicated content', () => {
  const { plan, variant, assets } = distinctSectionFixture();
  plan.shots = ['start','middle-a','middle-b','end'].map(id => ({ id, shotId:id, duration:3 }));
  variant.materials = [{ ...assets[0], shotId:'start' }, { ...assets[2], shotId:'end' }];
  plan.candidates = [{ shotId:'start', assets:[assets[0]] }, { shotId:'middle-a', assets:[assets[3],assets[4]] },
    { shotId:'middle-b', assets:[assets[3]] }, { shotId:'end', assets:[assets[2]] }];
  const matching = matchMixcutSection(plan, variant, plan.shots.slice(1,-1));
  assert.deepEqual(matching.map(item => item.assetId), ['extra-b','extra-a']);
  plan.candidates[1].assets = [assets[3]];
  plan.candidates[2].assets = [{ ...assets[3], assetId:'same-file-another-name' }];
  const before = JSON.stringify(plan);
  assert.throws(() => matchMixcutSection(plan, variant, plan.shots.slice(1,-1)), /不重复素材/u);
  assert.equal(JSON.stringify(plan), before, 'a shortage does not alter any selection');
});
