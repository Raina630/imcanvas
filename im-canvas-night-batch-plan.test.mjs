import test from 'node:test';
import assert from 'node:assert/strict';
import { applyNightBatchCandidate, buildNightBatchPlan, composeShotPrompt, getBatchCandidates, matchAsset, prepareNightBatchScripts } from './im-canvas-night-batch-plan.js';
import { batchImageConfigured, generateBatchReferenceImage } from './night-batch-image.mjs';

test('editing reuses the original stored image files without decoding them in the browser', async () => {
  const job = '3dbfd757-82cc-411e-abc5-03ed02626ae0';
  const assets = ['asset-0-0.png', 'board-0-1.jpg'].map((file, i) => ({
    id: 'reference-' + i, src: 'api/night-batches/' + job + '/' + file
  }));
  const scripts = [{ id: 'script-1', name: '外观', assets }];
  assert.deepEqual(await prepareNightBatchScripts(scripts, job), scripts);
});

const candidates = getBatchCandidates([
  { id: 'one', source: 'public', type: 'image', name: 'LS8_外观.jpg', src: 'assets/covers-real/ls8-hero.jpg' },
  { id: 'two', source: 'project', projectId: 'mine', type: 'image', name: '私拍LS9.jpg', src: 'assets/covers-real/ls9-hero.jpg' },
  { id: 'street', source: 'public', type: 'video', name: '城市街道_运镜.mp4', poster: 'assets/covers-real/ls8-side.jpg' },
  { id: 'voice', source: 'public', type: 'audio', name: '司机.mp3', src: 'assets/audio/dh-sample-voice.mp3' }
]);

test('preserves marked-up shots and their fields, deduplicates per-script asset identities', () => {
  const text = '全局风格：写实夜景\n镜头1：LS8 驶入地下车库。\n时长：6 秒 | 景别：远景 | 运镜：俯拍 | 旁白：今晚出发。\n镜头2：城市道路上，司机在 LS8 中看向前方。\n时长：2.5秒 | 最终提示词：司机看向镜头。';
  const plan = buildNightBatchPlan({ id: 'a', name: '归家', text }, candidates);
  assert.equal(plan.shots.length, 2);
  assert.deepEqual(plan.shots.map(({duration}) => duration), [6, 2.5]);
  assert.equal(plan.shots[0].framing, '远景');
  assert.equal(plan.shots[0].camera, '俯拍');
  assert.equal(plan.shots[0].dialogue, '今晚出发。');
  assert.equal(plan.shots[1].prompt, '司机看向镜头。');
  assert.equal(plan.style, '写实夜景');
  assert.equal(plan.assets.filter(a => a.name === 'LS8').length, 1);
  const ls8 = plan.assets.find(a => a.name === 'LS8');
  assert.equal(ls8.source, 'public');
  assert.ok(plan.shots.every(shot => shot.assetIds.includes(ls8.id)));
  assert.equal(plan.assets.find(a => a.name === '城市道路').src, 'assets/covers-real/ls8-side.jpg');
  assert.match(plan.assets.find(a => a.name === '司机').src, /^assets\/digital-humans\/previews\//);
  assert.ok(composeShotPrompt({...plan.shots[0], framing:'特写'}, plan).includes('景别：特写'));
});

test('plain-language scripts split into shots, match public models and allow manually selecting a personal model', async () => {
  const plan = buildNightBatchPlan({ id: 'a', name: '新车', text: 'LS9 驶出。LS8 停在路口。' }, candidates);
  assert.deepEqual(plan.assets.map(a => [a.name, a.source]), [['LS9', ''], ['LS8', 'public']]);
  assert.equal(candidates.length, 3);
  const missing = plan.assets[0];
  assert.equal(matchAsset(missing, candidates), missing);
  await assert.rejects(prepareNightBatchScripts([plan]), /LS9/u);
  const selected = await applyNightBatchCandidate(missing, candidates.find(item => item.source === 'personal'));
  assert.equal(selected.src, 'assets/covers-real/ls9-hero.jpg');
  assert.equal(selected.source, 'personal');
  assert.equal(matchAsset(selected, candidates), selected);
  plan.assets[0] = selected;
  assert.deepEqual(await prepareNightBatchScripts([plan]), [plan]);
  assert.equal(matchAsset({ name: 'LS6', kind: 'prop', src: '' }, candidates).src, '');
});

test('only public directory entries suggest subjects and match, even if the same file is in a project', () => {
  const street = { id: 'street', key: 'street-ref', source: 'public', type: 'image', name: '城市街道.jpg', src: 'assets/covers-real/ls8-side.jpg' };
  const choices = getBatchCandidates([
    { ...street, id: 'private', key: 'private-ref', source: 'project', src: 'assets/covers-real/ls8-exterior.jpg' },
    { ...street, sourceGroup: 'mine' },
    { id: 'vase', source: 'night-batch', sourceGroup: 'mine', type: 'image', name: '小蓝瓶.jpg', src: 'assets/covers-real/ls8-interior.jpg' },
    { ...street, sourceGroup: 'public' }
  ]);
  const plan = buildNightBatchPlan({ id: 's', name: '街景', text: '城市街道边立着一个小蓝瓶。' }, choices);
  assert.deepEqual(plan.assets.map(a => [a.name, a.source, a.src]), [['城市街道', 'public', street.src]]);
  assert.equal(choices.filter(item => item.source === 'personal').length, 3);
  assert.equal(plan.assets[0].candidateId, 'street-ref');
});

test('explicit subjects support character and place names outside the built-in vocabulary', async () => {
  const plan = buildNightBatchPlan({ id: 'b', name: '考察', text: '镜头1：画面：两人观测星轨；角色：阿禾、小易；场景：月球观测站；道具：星图' });
  assert.deepEqual(plan.assets.map(a => a.name), ['阿禾', '小易', '月球观测站', '星图']);
  assert.deepEqual(plan.shots[0].assetIds, plan.assets.map(a => a.id));
  assert.ok(plan.assets.filter(a => a.kind === 'character').every(a => a.src));
  await assert.rejects(prepareNightBatchScripts([plan]), /考察.*月球观测站/u);
});

test('generation adapter requires configured credentials and passes the confirmed asset brief', async () => {
  const asset = { kind: 'scene', name: '雨夜', style: '写实', description: '积水中的霓虹灯倒影' };
  assert.equal(batchImageConfigured({}), false);
  await assert.rejects(generateBatchReferenceImage(asset, {env:{}}), /尚未配置/u);
  const encoded = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 0xff, 0xd9]).toString('base64');
  const env = { IM_CANVAS_IMAGE_API_URL: 'https://image.example/v1/images/generations', IM_CANVAS_IMAGE_API_KEY: 'local-test-key', IM_CANVAS_IMAGE_MODEL: 'test-model' };
  assert.equal(batchImageConfigured(env), true);
  let called = 0;
  const result = await generateBatchReferenceImage(asset, {env, fetchImpl: async (url, req) => {
    called++;
    assert.equal(url, env.IM_CANVAS_IMAGE_API_URL);
    assert.equal(req.headers.Authorization, 'Bearer local-test-key');
    const body = JSON.parse(req.body);
    assert.equal(body.model, 'test-model');
    for (const value of [asset.name, asset.style, asset.description]) assert.ok(body.prompt.includes(value));
    return { ok: true, json: async () => ({ data: [{ b64_json: encoded }] }) };
  }});
  assert.equal(called, 1);
  assert.equal(result.src, 'data:image/jpeg;base64,' + encoded);
  assert.equal(batchImageConfigured({IM_CANVAS_IMAGE_API_URL:env.IM_CANVAS_IMAGE_API_URL, OPENAI_API_KEY:'other-key'}), false);
  await assert.rejects(generateBatchReferenceImage(asset, {env,fetchImpl: async () => ({ok:true, json:async () => ({data:[{b64_json:'bm90IGFuIGltYWdl'}]})})}), /有效的图片/u);
});
