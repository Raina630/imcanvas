import test from 'node:test';
import assert from 'node:assert/strict';
import { DIGITAL_HUMANS, createOralRun, reconcileOralRun, setHumanSelection, assignHuman, assignVoice,
  setOralStrategy, ignoreOralAsset, updateOralAsset, setOralAudio, approveOralAudio, validateOralRow,
  confirmOralRows, estimateOralRun, matchOralAssets, generateOralAsset, oralHumanSelection,
  matchOralHumanSelection, initializeOralHumanSelection, setOralHumanSlot, oralAssetItems, setOralAssetItems } from './im-canvas-production-assets.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';
const entry = (id = 'script-1', revision = 2) => ({ scheduleId: 'daily-1', task: { id: 'task-' + id, contentType: '数字人口播', theme: 'LS8 周末出行', sellingPoints: '座舱空间展示' }, script: { id, revision, body: 'LS8 周末出行，体验座舱空间展示。' } });
function prepare(entries = [entry()]) {
  return setHumanSelection(createOralRun(), [DIGITAL_HUMANS[0].id], entries);
}
async function withAudio(run, item = entry()) {
  const adapters = createProductionAdapters({ delayMs: 0 });
  const row = run.rows[item.script.id];
  const audio = await adapters.audio.generate({ script: item.script, row });
  const check = await adapters.quality.checkAudio({ audio, row });
  return approveOralAudio(setOralAudio(run, item.script.id, { ...audio, check }), item.script.id);
}
test('a single approved script matches immediately without waiting for other scripts', () => {
  const run = reconcileOralRun(undefined, [entry()]);
  assert.equal(Object.keys(run.rows).length, 1);
  assert.equal(run.rows['script-1'].assets.scene.status, 'matched');
  assert.equal(run.rows['script-1'].assets.broll.status, 'matched');
  assert.equal(run.rows['script-1'].assets.human.status, 'missing');
  assert.equal(reconcileOralRun(run, [entry()]), run);
});
test('each selected human belongs to one script and an incomplete selection never cycles', () => {
  const approved = Array.from({ length: 5 }, (_, i) => entry('s' + i));
  const run = setHumanSelection(undefined, DIGITAL_HUMANS.slice(0, 2).map(h => h.id), approved);
  assert.equal(Object.keys(run.rows).length, 5);
  assert.deepEqual(Object.values(run.rows).map(row => row.humanId), [...DIGITAL_HUMANS.slice(0, 2).map(human => human.id), '', '', '']);
  assert.equal(oralHumanSelection(run, 5).valid, false);
  assert.equal(oralHumanSelection(run, 5).remaining, 3);
  const ids = DIGITAL_HUMANS.slice(0, 5).map(human => human.id);
  const complete = setHumanSelection(run, ids, approved, 5);
  assert.deepEqual(Object.values(complete.rows).map(row => row.humanId), ids);
  assert.equal(oralHumanSelection(complete, 5).valid, true);
  assert.equal(run.jobs.length, 0);
});
test('selection counts canonical public identities and maps partially approved scripts by sequence', () => {
  const approved = [entry('second'), entry('third')].map((item, index) => ({ ...item, task: { ...item.task, sequence: index + 2 } }));
  const ids = DIGITAL_HUMANS.slice(0, 3).map(human => human.id);
  const run = setHumanSelection(undefined, ids, approved, 3);
  assert.equal(run.rows.second.humanId, ids[1]);
  assert.equal(run.rows.third.humanId, ids[2]);
  assert.equal(oralHumanSelection(run, 3).selected, 3);
  assert.equal(oralHumanSelection(run, 2).excess, 1);
  assert.equal(oralHumanSelection(run, 0).valid, false);
  const aliases = setHumanSelection(undefined, ['dh-jp-casual', 'person-casual'], [entry()], 2);
  assert.deepEqual(aliases.selectedHumanIds, ['person-casual', 'person-casual']);
  assert.equal(oralHumanSelection(aliases, 2).remaining, 0);
  assert.equal(oralHumanSelection(aliases, 2).valid, true);
});
test('matching preserves selections and can reuse the catalog when the script count exceeds it', () => {
  assert.equal(DIGITAL_HUMANS.length, 15); // Four current presenters plus eleven legacy identities.
  const approved = [entry()];
  const initial = setHumanSelection(undefined, ['dh-city'], approved, 5);
  const matched = matchOralHumanSelection(initial, approved, 5);
  assert.equal(matched.selectedHumanIds[0], 'dh-city');
  assert.equal(new Set(matched.selectedHumanIds).size, 5);
  assert.equal(oralHumanSelection(matched, 5).valid, true);
  const exhausted = matchOralHumanSelection(matched, approved, 12);
  assert.equal(exhausted.selectedHumanIds.length, 12);
  assert.equal(oralHumanSelection(exhausted, 12).remaining, 0);
  assert.equal(oralHumanSelection(exhausted, 12).valid, true);
});
test('first entry matches the task count once, preserves existing people and leaves later removals empty after reload', () => {
  const approved = [entry()];
  const initial = setHumanSelection(undefined, ['dh-city'], approved, 3);
  const matched = initializeOralHumanSelection(initial, approved, 3);
  assert.equal(matched.selectedHumanIds[0], 'dh-city');
  assert.equal(oralHumanSelection(matched, 3).valid, true);
  assert.equal(Object.keys(matched.rows).length, 1); // Matching does not invent scripts.
  assert.equal(initializeOralHumanSelection(matched, approved, 3), matched);
  const removed = setOralHumanSlot(matched, 1, '', approved, 3);
  const restored = reconcileOralRun(JSON.parse(JSON.stringify(removed)), approved);
  assert.equal(initializeOralHumanSelection(restored, approved, 3), restored);
  assert.deepEqual(restored.selectedHumanIds, [matched.selectedHumanIds[0], '', matched.selectedHumanIds[2]]);
  assert.equal(oralHumanSelection(restored, 3).remaining, 1);
});
test('removing and replacing a middle slot preserves other scripts, audio and historical jobs', async () => {
  const approved = [entry('first'), entry('second'), entry('third')].map((item, index) => ({ ...item, task: { ...item.task, sequence: index + 1 } }));
  let matched = initializeOralHumanSelection(undefined, approved, 3);
  for (const item of approved) matched = await withAudio(matched, item);
  matched = { ...matched, humansConfirmedAt: 'confirmed', jobs: [{ id: 'historical' }] };
  const removed = setOralHumanSlot(matched, 1, '', approved, 3);
  assert.equal(removed.rows.first, matched.rows.first);
  assert.equal(removed.rows.third, matched.rows.third);
  assert.equal(removed.rows.second.humanId, '');
  assert.equal(removed.rows.second.audio, undefined);
  assert.equal(removed.humansConfirmedAt, undefined);
  assert.equal(removed.jobs, matched.jobs);
  const repeated = setOralHumanSlot(removed, 1, removed.selectedHumanIds[0], approved, 3);
  assert.equal(repeated.rows.second.humanId, matched.rows.first.humanId);
  assert.equal(repeated.rows.first, matched.rows.first);
  assert.equal(repeated.rows.third, matched.rows.third);
  assert.equal(oralHumanSelection(repeated, 3).valid, true);
  const restored = reconcileOralRun(JSON.parse(JSON.stringify(repeated)), approved);
  assert.deepEqual(restored.selectedHumanIds, repeated.selectedHumanIds);
  assert.equal(restored.rows.second.humanId, restored.rows.first.humanId);
  const replacement = DIGITAL_HUMANS.find(human => !removed.selectedHumanIds.includes(human.id));
  const added = setOralHumanSlot(removed, 1, replacement.id, approved, 3);
  assert.equal(added.rows.second.humanId, replacement.id);
  assert.equal(added.rows.second.voiceId, replacement.voiceId);
  assert.equal(added.rows.third, matched.rows.third);
  assert.equal(oralHumanSelection(added, 3).valid, true);
  assert.deepEqual(reconcileOralRun(added, approved).selectedHumanIds, added.selectedHumanIds);
});
test('approval removal disables downstream preparation, next revision archives the prior preparation', async () => {
  let run = await withAudio(prepare());
  run = confirmOralRows(run, ['script-1']);
  const previous = run.rows['script-1'];
  run = reconcileOralRun(run, []);
  assert.equal(run.rows['script-1'].approvalActive, false);
  assert.equal(run.rows['script-1'].confirmedRevision, undefined);
  assert.ok(validateOralRow(run.rows['script-1'], 'separate').some(issue => /脚本已修改/u.test(issue)));
  run = reconcileOralRun(run, [entry('script-1', 3)]);
  assert.equal(run.rows['script-1'].scriptRevision, 3);
  assert.equal(run.rows['script-1'].audio, undefined);
  assert.equal(run.rows['script-1'].history.at(-1).audio.id, previous.audio.id);
});
test('a human switch refreshes only human match, invalidates audio and leaves other assets intact', async () => {
  const run = await withAudio(prepare());
  const row = run.rows['script-1'];
  const next = assignHuman(run, 'script-1', 'person-moto');
  assert.equal(next.rows['script-1'].assets.broll, row.assets.broll);
  assert.equal(next.rows['script-1'].assets.scene, row.assets.scene);
  assert.equal(next.rows['script-1'].assets.human.ref.id, 'person-moto');
  assert.equal(next.rows['script-1'].audio, undefined);
  assert.equal(next.rows['script-1'].voiceId, 'moto-voice');
  assert.equal(assignHuman(next, 'script-1', 'person-moto'), next);
});
test('separate requires current checked and approved audio; combined requires no audio', async () => {
  let run = prepare();
  assert.ok(validateOralRow(run.rows['script-1'], 'separate').some(issue => /音频/u.test(issue)));
  assert.deepEqual(validateOralRow(run.rows['script-1'], 'combined'), []);
  run = await withAudio(run);
  assert.deepEqual(validateOralRow(run.rows['script-1'], 'separate'), []);
  assert.match(run.rows['script-1'].audio.label, /未按正文合成/u);
});
test('a strategy switch renews confirmation but preserves valid reusable audio and immutable jobs', async () => {
  let run = await withAudio(prepare());
  run.jobs = [{ id: 'historical-job', snapshot: { strategy: 'separate' } }];
  run = confirmOralRows(run, ['script-1']);
  const old = run.rows['script-1'];
  const next = setOralStrategy(run, 'combined');
  assert.equal(next.rows['script-1'].audio, old.audio);
  assert.equal(next.rows['script-1'].confirmedRevision, undefined);
  assert.ok(next.rows['script-1'].configRevision > old.configRevision);
  assert.equal(next.jobs, run.jobs);
  assert.equal(setOralStrategy(next, 'combined'), next);
});
test('current workflow migrates old strategies and keyframe review safely while preserving job history', async () => {
  const entries = [entry()];
  let run = await withAudio(prepare(entries));
  run = confirmOralRows(run, ['script-1']);
  const combined = { ...setOralStrategy(run, 'combined'), keyframeReview: true,
    jobs: [{ id: 'old', strategy: 'combined', keyframeReview: true, rows: [] }] };
  const current = reconcileOralRun(combined, entries);
  assert.equal(current.strategy, 'separate');
  assert.equal(current.keyframeReview, false);
  assert.equal(current.rows['script-1'].audio, run.rows['script-1'].audio);
  assert.equal(current.rows['script-1'].confirmedRevision, undefined);
  assert.ok(current.rows['script-1'].configRevision > combined.rows['script-1'].configRevision);
  assert.equal(current.jobs, combined.jobs);
  assert.equal(reconcileOralRun(current, entries), current);
  const invalid = { ...combined, rows: { ...combined.rows, 'script-1': { ...combined.rows['script-1'],
    audio: { ...combined.rows['script-1'].audio, humanId: 'wrong-person' } } } };
  assert.equal(reconcileOralRun(invalid, entries).rows['script-1'].audio, undefined);
});
test('human confirmation resets only when the selection or approved scripts change', () => {
  const entries = [entry()];
  const chosen = setHumanSelection(undefined, ['person-casual'], entries, 1);
  const confirmed = { ...chosen, humansConfirmedAt: 'confirmed' };
  assert.equal(setHumanSelection(confirmed, ['person-casual'], entries, 1).humansConfirmedAt, 'confirmed');
  assert.equal(setHumanSelection(confirmed, ['person-sport'], entries, 1).humansConfirmedAt, undefined);
  assert.equal(reconcileOralRun(confirmed, [entry('script-1', 3)]).humansConfirmedAt, undefined);
  assert.equal(reconcileOralRun(confirmed, []).humansConfirmedAt, undefined);
});
test('late audio for replaced voice or script is discarded', async () => {
  const adapters = createProductionAdapters({ delayMs: 0 });
  const old = prepare();
  const audio = await adapters.audio.generate({ script: entry().script, row: old.rows['script-1'] });
  const voiceChanged = assignVoice(old, 'script-1', 'moto-voice');
  assert.equal(setOralAudio(voiceChanged, 'script-1', audio), voiceChanged);
  const revisionChanged = reconcileOralRun(old, [entry('script-1', 3)]);
  assert.equal(setOralAudio(revisionChanged, 'script-1', audio), revisionChanged);
});
test('required assets cannot be ignored or fulfilled with a still image instead of video', () => {
  const run = prepare();
  assert.throws(() => ignoreOralAsset(run, 'script-1', 'broll'), /不可忽略/u);
  assert.throws(() => ignoreOralAsset(run, 'script-1', 'human'), /不可忽略/u);
  const row = run.rows['script-1'];
  const broken = { ...row, assets: { ...row.assets, broll: { ...row.assets.broll, ref: { ...row.assets.broll.ref, type: 'image' } } } };
  assert.ok(validateOralRow(broken, 'combined').some(issue => /视频/u.test(issue)));
  assert.deepEqual(validateOralRow({ ...row, assets: { ...row.assets, broll: { ...row.assets.broll, ignored: true } } }, 'combined'), []);
});
test('scene replacement invalidates only the affected confirmation while preserving audio', async () => {
  let run = await withAudio(prepare([entry(), entry('script-2')]));
  run = confirmOralRows(run, ['script-1']);
  const other = run.rows['script-2'];
  const audio = run.rows['script-1'].audio;
  const next = updateOralAsset(run, 'script-1', 'scene', generateOralAsset('scene', run.rows['script-1']));
  assert.equal(next.rows['script-1'].audio, audio);
  assert.equal(next.rows['script-1'].confirmedRevision, undefined);
  assert.equal(next.rows['script-2'], other);
  assert.equal(next.rows['script-1'].assets.scene.status, 'generated');
  const ignoredScene = { ...next.rows['script-1'], assets: { ...next.rows['script-1'].assets,
    scene: { ...next.rows['script-1'].assets.scene, ignored: true } } };
  assert.ok(validateOralRow(ignoredScene, 'combined').some(issue => /场景/u.test(issue)));
});

test('human and scene deletion block readiness; product video can be omitted', async () => {
  let run = await withAudio(prepare());
  run = confirmOralRows(run, ['script-1']);
  assert.deepEqual(validateOralRow(run.rows['script-1'], 'separate'), []);
  for (const kind of ['human', 'scene', 'broll']) {
    const original = run.rows['script-1'].assets[kind];
    const removed = updateOralAsset(run, 'script-1', kind, { id: 'missing-' + kind,
      kind, name: '', status: 'missing', ignored: false });
    assert.equal(Boolean(validateOralRow(removed.rows['script-1'], 'combined').length), kind !== 'broll', kind);
    assert.equal(removed.rows['script-1'].confirmedRevision, undefined);
    assert.ok(removed.rows['script-1'].configRevision > run.rows['script-1'].configRevision);
    const restored = updateOralAsset(removed, 'script-1', kind, original);
    assert.deepEqual(validateOralRow(restored.rows['script-1'], 'combined'), [], kind);
    const ignored = { ...run.rows['script-1'], assets: { ...run.rows['script-1'].assets,
      [kind]: { ...original, ignored: true } } };
    assert.equal(Boolean(validateOralRow(ignored, 'combined').length), kind !== 'broll', kind);
  }
});

test('multiple scenes and optional broll persist without changing the human or prepared audio', async () => {
  const initial = await withAudio(prepare([entry(), entry('script-2')]));
  const original = initial.rows['script-1'];
  const scene = original.assets.scene;
  const second = { ...scene, id: 'second-scene', src: 'assets/covers-real/ls8-hero.jpg', ref: { ...scene.ref, id: 'second-scene' } };
  const configured = setOralAssetItems(setOralAssetItems(initial, 'script-1', 'scene', [scene, second]), 'script-1', 'broll', []);
  const restored = reconcileOralRun(JSON.parse(JSON.stringify(configured)), [entry(), entry('script-2')]);
  const row = restored.rows['script-1'];
  assert.equal(oralAssetItems(row, 'scene').length, 2);
  assert.deepEqual(oralAssetItems(row, 'broll'), []);
  assert.equal(row.humanId, original.humanId);
  assert.deepEqual(row.audio, original.audio);
  assert.deepEqual(validateOralRow(row), []);
  assert.equal(configured.rows['script-2'], initial.rows['script-2']);
  assert.ok(row.configRevision > original.configRevision);
  assert.equal(row.confirmedRevision, undefined);
  assert.throws(() => setOralAssetItems(configured, 'script-1', 'scene', []), /至少保留一个场景/u);
  assert.ok(validateOralRow({ ...row, assets: { ...row.assets, scenes: [] } }).some(issue => /场景/u.test(issue)));
  assert.throws(() => setOralAssetItems(configured, 'script-1', 'broll', [scene]), /视频/u);
});

test('legacy prop configuration does not participate in asset readiness', async () => {
  const run = await withAudio(prepare());
  const current = run.rows['script-1'];
  for (const prop of [undefined, { kind: 'prop', status: 'missing', ignored: false },
    { kind: 'prop', status: 'missing', ignored: true }]) {
    assert.deepEqual(validateOralRow({ ...current, assets: { ...current.assets, prop } }, 'separate'), []);
  }
});
test('directory matching reuses keyword metadata and stable project references and rejects other model', () => {
  const catalog = [{ id: 'own-clip', name: '门店试驾', type: 'video', source: 'project', projectId: 'p1', src: 'assets/videos/real-ls8-family.mp4', keywords: ['LS8', '座舱空间展示'] },
    { id: 'wrong-model', name: 'LS9 座舱', type: 'video', source: 'public', src: 'assets/videos/film-ls8-store.mp4', keywords: ['LS9'] }];
  const match = matchOralAssets(entry(), 'person-casual', catalog);
  assert.equal(match.broll.ref.id, 'own-clip');
  assert.equal(match.broll.ref.projectId, 'p1');
  const missing = matchOralAssets({ ...entry(), task: { ...entry().task, theme: 'LS9', sellingPoints: '' }, script: { ...entry().script, body: 'LS9' } }, '', []);
  assert.equal(missing.broll.status, 'matched');
  assert.match(missing.broll.src, /^assets\/mixcut\/user-presets\//u);
});
test('mock estimates depend on strategy, assets and optional keyframe review', () => {
  const run = prepare();
  const a = estimateOralRun(run, [entry()]);
  const b = estimateOralRun({ ...run, strategy: 'combined', keyframeReview: true }, [entry()]);
  assert.ok(b.seconds > a.seconds);
  assert.ok(b.cost > a.cost);
  assert.equal(a.label, 'mock 估算');
});
test('matching skips transient and remote catalog media that cannot restore or render', () => {
  const candidates = ['blob:abc', 'https://example.com/clip.mp4', 'assets/../private/clip.mp4'].map((src, i) => ({
    id: 'unusable-' + i, src, name: 'LS8 产品空镜', type: 'video', source: 'project' }));
  const result = matchOralAssets(entry(), 'person-casual', candidates);
  assert.match(result.broll.ref.id, /^mixcut-/u);
});

test('upload stores only owned stable media and rejects unsupported formats before reading', async () => {
  const { uploadOralAsset } = await import('./im-canvas-production-assets.js');
  await assert.rejects(uploadOralAsset('broll', { size: 10, type: 'video/quicktime' }), /MP4/u);
  await assert.rejects(uploadOralAsset('scene', { size: 10, type: 'image/svg+xml' }), /PNG/u);
  await assert.rejects(uploadOralAsset('scene', { size: 13 * 1024 * 1024, type: 'image/png' }), /12 MB/u);
  const originalReader = globalThis.FileReader, originalFetch = globalThis.fetch;
  try {
    let sent;
    globalThis.FileReader = class {
      readAsDataURL() { this.result = 'data:image/png;base64,c3R1Yg=='; this.onload(); }
    };
    globalThis.fetch = async (path, input) => {
      sent = { path, body: JSON.parse(input.body) };
      return { ok: true, async json() { return { id: 'upload-1', src: '/IM_Canvas/api/production-jobs/assets/upload-1/file.png',
        ref: { source: 'production-upload', id: 'upload-1', type: 'image' } }; } };
    };
    const item = await uploadOralAsset('scene', { name: 'scene.png', type: 'image/png', size: 4 });
    assert.equal(sent.path, 'api/production-jobs/assets');
    assert.equal(sent.body.src, 'data:image/png;base64,c3R1Yg==');
    assert.equal(item.src, '/IM_Canvas/api/production-jobs/assets/upload-1/file.png');
    assert.ok(!JSON.stringify(item).includes('base64'));
    assert.equal(item.status, 'uploaded');
  } finally { globalThis.FileReader = originalReader; globalThis.fetch = originalFetch; }
});

test('editing one oral script preserves chosen collections and other rows but invalidates its audio', async () => {
  const entries = [entry('script-1'), entry('script-2')];
  let run = setHumanSelection(undefined, ['person-casual', 'person-sport'], entries, 2);
  run = await withAudio(run, entries[0]);
  run = setOralAssetItems(run, 'script-1', 'scene', [{ ...run.rows['script-1'].assets.scene, id: 'custom-scene', src: '/custom.jpg', status: 'uploaded' }]);
  run = setOralAssetItems(run, 'script-1', 'broll', []);
  const original = run.rows['script-1'];
  const updated = reconcileOralRun(run, [{ ...entries[0], script: { ...entries[0].script, revision: 3, body: '新脚本' } }, entries[1]]);
  assert.deepEqual(updated.rows['script-1'].assets.scene, original.assets.scene);
  assert.deepEqual(updated.rows['script-1'].assets.scenes, original.assets.scenes);
  assert.deepEqual(oralAssetItems(updated.rows['script-1'], 'broll'), []);
  assert.equal(updated.rows['script-1'].humanId, original.humanId);
  assert.equal(updated.rows['script-1'].audio, undefined);
  assert.equal(updated.rows['script-2'], run.rows['script-2']);
  assert.ok(updated.rows['script-1'].configRevision > original.configRevision);
  assert.equal(setOralAudio(updated, 'script-1', original.audio), updated, 'old audio cannot overwrite the changed script');
});
