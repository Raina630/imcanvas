import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { primaryReference } from './night-batch-frame.mjs';
import { openNightBatches } from './night-batches.mjs';

test('scheduled batches survive midnight, restarts and concurrent review without skipping approval', async t => {
  const root = await mkdtemp(join(tmpdir(), 'canvas-night-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let now = Date.UTC(2026, 11, 2, 23, 58);
  const calls = [];
  const options = { root, now: () => now, boards: async (_, script) => calls.push('board ' + script.name),
    video: async (_, script) => calls.push('video ' + script.name) };
  let queue = await openNightBatches(options);
  const input = { id: randomUUID(), project: 'p', runAt: now + 3 * 60000,
    files: [{ name: 'A.txt', text: '镜头1：车侧\n镜头2：内饰' }, { name: 'B.md', text: '开灯' }] };
  const [first, same] = await Promise.all([queue.create('u', input), queue.create('u', input)]);
  assert.equal(first.id, same.id);
  assert.equal(queue.list('u', 'p').length, 1);
  assert.deepEqual(queue.list('v', 'p'), []);
  await assert.rejects(queue.approve('u', first.id), { statusCode: 409 });
  await queue.tick();
  assert.deepEqual(calls, []);
  now = input.runAt;
  await queue.tick();
  queue = await openNightBatches(options);
  await Promise.all([queue.tick(), queue.tick()]);
  assert.equal(queue.detail('u', first.id).status, 'review');
  assert.throws(() => queue.detail('v', first.id), { statusCode: 404 });
  assert.throws(() => queue.media('u', first.id, 'video-0.mp4'), { statusCode: 404 });
  now += 86400000;
  await queue.tick();
  assert.deepEqual(calls, ['board A.txt', 'board B.md']);
  const due = now + 86400000;
  await Promise.all([queue.approve('u', first.id, due), queue.approve('u', first.id, now)]);
  queue = await openNightBatches(options);
  await queue.tick();
  assert.equal(queue.detail('u', first.id).runAt, due);
  assert.equal(calls.length, 2);
  now = due;
  await queue.tick(); await queue.tick();
  assert.equal(queue.detail('u', first.id).status, 'done');
  assert.deepEqual(calls, ['board A.txt', 'board B.md', 'video A.txt', 'video B.md']);
  assert.equal(queue.detail('u', first.id).scripts[0].shots.length, 2);
  assert.throws(() => queue.media('v', first.id, 'video-0.mp4'), { statusCode: 404 });
});

test('invalid scripts do not create a partial batch and a retry keeps finished work', async t => {
  const root = await mkdtemp(join(tmpdir(), 'canvas-night-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const calls = [];
  let fail = true;
  const queue = await openNightBatches({ root, boards: async () => {}, video: async (_, script) => {
    calls.push(script.name);
    if (script.name === 'B.txt' && fail) { fail = false; throw Error('render interrupted'); }
  } });
  const input = { id: randomUUID(), project: 'p', files: [{ name: 'A.txt', text: '座舱' }, { name: 'B.txt', text: ' ' }] };
  await assert.rejects(queue.create('u', input), /缺少/);
  assert.deepEqual(queue.list('u', 'p'), []);
  input.files[1].text = '外观';
  await queue.create('u', input);
  await queue.tick(); await queue.tick();
  await queue.approve('u', input.id);
  await queue.tick(); await queue.tick();
  assert.equal(queue.detail('u', input.id).status, 'failed');
  assert.equal(queue.detail('u', input.id).videoCount, 1);
  await queue.retry('u', input.id); await queue.tick();
  assert.equal(queue.detail('u', input.id).status, 'done');
  assert.deepEqual(calls, ['A.txt', 'B.txt', 'B.txt']);
});

test('legacy bookings can change execution time before either stage without losing approved boards', async t => {
  const root = await mkdtemp(join(tmpdir(), 'canvas-legacy-reschedule-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let time = 1000;
  const calls = [];
  const options = { root, now: () => time, boards: async () => calls.push('boards'), video: async () => calls.push('video') };
  let queue = await openNightBatches(options);
  const id = randomUUID();
  await queue.create('u', { project: 'p', id, runAt: 2000, files: [{ name: '车灯.txt', text: '前灯亮起。' }] });
  await queue.edit('u', id, { project: 'p', runAt: 3000 });
  time = 2000;
  await queue.tick();
  assert.deepEqual(calls, []);
  time = 3000;
  await queue.tick();
  const approved = await queue.approve('u', id, 4000);
  const moved = await queue.edit('u', id, { project: 'p', runAt: 5000 });
  assert.equal(moved.status, 'videos');
  assert.equal(moved.approvedAt, approved.approvedAt);
  assert.deepEqual(moved.scripts, approved.scripts);
  queue = await openNightBatches(options);
  time = 4000;
  await queue.tick();
  assert.deepEqual(calls, ['boards']);
  time = 5000;
  await assert.rejects(queue.edit('u', id, { project: 'p', runAt: 6000 }), { statusCode: 409 });
  await queue.tick();
  assert.deepEqual(calls, ['boards', 'video']);
  assert.equal(queue.detail('u', id).status, 'done');
});

test('legacy scheduled scripts retain the uploaded text and accept reviewed shot changes under the same ID', async t => {
  const root = await mkdtemp(join(tmpdir(), 'canvas-legacy-script-edit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const options = { root, now: () => 1000, imageEnv: {} };
  const queue = await openNightBatches(options);
  const id = randomUUID();
  const text = '镜头1：LS9 车身侧面。\r\n\r\n镜头2：展示座舱。';
  const booked = await queue.create('u', { project: 'p', id, runAt: 2000, files: [{ name: '甲.md', text }] });
  const [script] = booked.scripts;
  assert.equal(script.text, text);
  assert.equal(script.shots[1].duration, 3);
  assert.equal(script.assets[1].src, 'assets/covers-real/ls9-interior.jpg');
  assert.equal(script.shots[1].assetIds[0], script.assets[1].id);
  script.name = '修改稿';
  script.text += '\n片尾落版。';
  script.shots[1].duration = 5;
  script.shots[1].prompt = '近景展示中控屏';
  const saved = await queue.edit('u', id, { project: 'p', runAt: 4000, scripts: [script] });
  assert.equal(saved.id, booked.id);
  assert.equal(saved.createdAt, booked.createdAt);
  assert.equal(saved.workflowVersion, 2);
  const restored = await openNightBatches(options);
  assert.equal(restored.list('u', 'p').length, 1);
  const result = restored.detail('u', id).scripts[0];
  assert.equal(result.text, script.text);
  assert.equal(result.name, '修改稿');
  assert.equal(result.shots[1].id, script.shots[1].id);
  assert.equal(result.shots[1].end, 8);
  assert.equal(result.shots[1].prompt, '近景展示中控屏');
});

test('historical reviews reconstruct missing text, reuse their board bytes and cannot replace an active run', async t => {
  const root = await mkdtemp(join(tmpdir(), 'canvas-historical-batch-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let time = 1000;
  const reference = await readFile(new URL('./assets/night-batch-examples/ls8-front.jpg', import.meta.url));
  const options = { root, imageEnv: {}, now: () => time, boards: async (dir) => writeFile(join(dir, 'board-0-0.jpg'), reference), video: async () => {} };
  let queue = await openNightBatches(options);
  const id = randomUUID();
  await queue.create('u', { project: 'p', id, runAt: 2000, files: [{ name: '乙.txt', text: '前脸特写' }] });
  const path = join(root, id, 'batch.json');
  const historical = JSON.parse(await readFile(path, 'utf8'));
  delete historical.scripts[0].text;
  await writeFile(path, JSON.stringify(historical));
  queue = await openNightBatches(options);
  time = 2000;
  const { scripts } = queue.detail('u', id);
  assert.equal(scripts[0].text, '镜头1：前脸特写');
  await assert.rejects(queue.edit('u', id, { project: 'p', scripts }), { statusCode: 409 });
  await queue.tick();
  const review = queue.detail('u', id);
  assert.equal(review.status, 'review');
  assert.equal(review.scripts[0].id, scripts[0].id);
  const source = review.scripts[0].assets[0];
  assert.equal(source.src, review.scripts[0].shots[0].image);
  const payload = { project: 'p', runAt: 5000, scripts: review.scripts };
  const invalid = structuredClone(payload);
  invalid.scripts[0].assets[0].src = source.src.replace(id, randomUUID());
  await assert.rejects(queue.edit('u', id, invalid), { statusCode: 400 });
  assert.equal(queue.detail('u', id).workflowVersion, 1);
  const saved = await queue.edit('u', id, payload);
  assert.equal(saved.workflowVersion, 2);
  assert.equal(saved.status, 'boards');
  assert.equal(saved.boardCount, 0);
  assert.deepEqual(await readFile(queue.media('u', id, 'asset-0-0.jpg')), reference);
  await queue.edit('u', id, { ...payload, scripts: saved.scripts });
  assert.deepEqual(await readFile(queue.media('u', id, 'asset-0-0.jpg')), reference);
  time = 5000;
  await queue.tick();
  await assert.rejects(queue.edit('u', id, payload), { statusCode: 409 });
  await queue.tick();
  await assert.rejects(queue.edit('u', id, payload), { statusCode: 409 });
});

const hasMediaTools = ['ffmpeg', 'ffprobe'].every(tool => spawnSync(tool, ['-version']).status === 0);
test('MP4 keeps the full duration of the reviewed shots across different reference photos', { skip: !hasMediaTools }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'canvas-night-render-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const queue = await openNightBatches({ root, imageEnv: {} });
  const id = randomUUID();
  await queue.create('u', { id, project: 'p', files: [{ name: '外观.txt', text: '镜头1：从侧面观察 LS8 车身。\n镜头2：车灯特写。' }] });
  await queue.tick();
  assert.equal(queue.detail('u', id).scripts[0].shots.length, 2);
  await queue.approve('u', id);
  await queue.tick();
  const file = queue.media('u', id, 'video-0.mp4');
  const { streams } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,nb_frames,duration', '-of', 'json', file]));
  assert.deepEqual(streams.map(stream => stream.codec_name), ['h264', 'mov_text']);
  assert.equal(Number(streams[0].nb_frames), 144);
  assert.equal(Number(streams[0].duration), 6);
});

function reviewedScript(name) {
  const asset = { id: 'car', name: '车侧', kind: 'prop', source: 'public', description: '蓝色车身', src: 'assets/covers-real/ls8-side.jpg' };
  return { id: name, name, text: '车身驶过，车灯亮起。', style: '夜景', assets: [asset],
    shots: [
      { id: 'first', description: '从侧面拍摄车身', duration: 1, framing: '全景', lighting: '冷色霓虹', dialogue: '',
        sound: '风声', camera: '固定', prompt: '夜景中的固定车侧全景', assetIds: ['car'] },
      { id: 'second', description: '车灯亮起', duration: 2, dialogue: '', camera: '拉远', prompt: '逐渐拉远', assetIds: ['car'] }
    ] };
}

test('editing a booked task preserves its identity and publishes only validated replacement assets', async t => {
  const root = await mkdtemp(join(tmpdir(), 'canvas-batch-edit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const options = { root, now: () => 1000, imageEnv: {}, boards: async () => {}, video: async () => {} };
  const queue = await openNightBatches(options);
  const id = randomUUID();
  const original = reviewedScript('外观');
  const replacement = reviewedScript('座舱');
  const image = async angle => 'data:image/jpeg;base64,' +
    (await readFile(new URL('./assets/covers-real/ls8-' + angle + '.jpg', import.meta.url))).toString('base64');
  original.assets[0].src = await image('side');
  replacement.assets[0].src = await image('interior');
  await queue.create('u', { project: 'p', id, runAt: 2000, scripts: [original] });
  const payload = { project: 'p', runAt: 3000, scripts: [replacement] };
  await assert.rejects(queue.edit('other', id, payload), { statusCode: 404 });
  await assert.rejects(queue.edit('u', id, { ...payload, project: 'other' }), { statusCode: 404 });
  const invalid = structuredClone(payload);
  invalid.scripts[0].shots[0].assetIds = ['unavailable'];
  await assert.rejects(queue.edit('u', id, invalid), { statusCode: 400 });
  assert.equal(queue.detail('u', id).name, '外观');
  assert.equal('data:image/jpeg;base64,' + (await readFile(queue.media('u', id, 'asset-0-0.jpg'))).toString('base64'), original.assets[0].src);
  const updated = await queue.edit('u', id, payload);
  assert.equal(updated.id, id);
  assert.equal(updated.name, '座舱');
  assert.equal(updated.runAt, 3000);
  const restored = await openNightBatches(options);
  assert.equal(restored.list('u', 'p').length, 1);
  assert.equal('data:image/jpeg;base64,' + (await readFile(restored.media('u', id, 'asset-0-0.jpg'))).toString('base64'), replacement.assets[0].src);
  await restored.edit('u', id, { ...payload, runAt: null });
  await restored.tick();
  await assert.rejects(restored.edit('u', id, payload), { statusCode: 409 });
  await restored.tick();
  assert.equal(restored.detail('u', id).status, 'done');
});

test('sample tasks are opt-in per local canvas, idempotent and editable through the normal queue', async t => {
  const root = await mkdtemp(join(tmpdir(), 'canvas-batch-examples-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const options = { root, now: () => Date.UTC(2030, 5, 4, 12), imageEnv: {}, boards: async () => {}, video: async () => {} };
  const queue = await openNightBatches(options);
  const owner = 'local.example';
  await assert.rejects(queue.loadExamples('feishu.example', 'p'), { statusCode: 403 });
  await Promise.all([queue.loadExamples(owner, 'p'), queue.loadExamples(owner, 'p')]);
  const list = queue.list(owner, 'p');
  assert.equal(list.length, 6);
  assert.ok(list.every(job => job.sample));
  assert.deepEqual(list.map(job => job.status), ['boards', 'videos', 'failed', 'failed', 'failed', 'done']);
  assert.equal(list[1].videoCount, 1);
  assert.equal(list[1].count, 2);
  assert.equal(queue.list(owner, 'other').length, 0);
  assert.equal(queue.list('local.other', 'p').length, 0);
  const { id } = list[2];
  await queue.edit(owner, id, { project: 'p', runAt: null, scripts: [reviewedScript('新脚本')] });
  await queue.tick();
  await queue.tick();
  const restored = await openNightBatches(options);
  const loaded = await restored.loadExamples(owner, 'p');
  assert.equal(loaded.length, 6);
  assert.equal(restored.detail(owner, id).name, '新脚本');
  assert.equal(restored.detail(owner, id).status, 'done');
  assert.equal(restored.detail(owner, list[1].id).videoCount, 1);
});

test('reviewed scripts run automatically at the saved time and resume the failed stage after a restart', async t => {
  const root = await mkdtemp(join(tmpdir(), 'canvas-reviewed-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const id = randomUUID(), runAt = 2000;
  let time = 1000, failOnce = true;
  const calls = [];
  const options = { root, imageEnv: {}, now: () => time,
    boards: async (_, script) => {
      calls.push('board ' + script.name);
      if (script.id === 'B' && failOnce) { failOnce = false; throw Error('interrupted'); }
    }, video: async (_, script) => calls.push('video ' + script.name) };
  let queue = await openNightBatches(options);
  const input = { project: 'p', id, runAt, scripts: [reviewedScript('A'), reviewedScript('B')] };
  await Promise.all([queue.create('u', input), queue.create('u', input)]);
  assert.equal(queue.list('u', 'p')[0].workflowVersion, 2);
  await queue.tick();
  assert.deepEqual(calls, []);
  time = runAt;
  await queue.tick();
  await queue.tick();
  assert.equal(queue.detail('u', id).status, 'failed');
  queue = await openNightBatches(options);
  assert.equal((await queue.retry('u', id)).status, 'boards');
  await Promise.all([queue.tick(), queue.tick()]);
  queue = await openNightBatches(options);
  assert.equal(queue.detail('u', id).status, 'videos');
  assert.throws(() => queue.media('u', id, 'voice-0-0.wav'), { statusCode: 404 });
  await queue.tick();
  await queue.tick();
  assert.deepEqual(calls, ['board A', 'board B', 'board B', 'video A', 'video B']);
  const result = queue.detail('u', id);
  assert.equal(result.status, 'done');
  assert.deepEqual(result.scripts[1].shots.map(shot => [shot.start, shot.end]), [[0, 1], [1, 3]]);
  assert.equal(result.scripts[1].shots[0].lighting, input.scripts[1].shots[0].lighting);
  for (const field of ['image', 'audio', 'video']) {
    const file = result.scripts[1].shots[0][field].split('/').at(-1);
    assert.equal(queue.media('u', id, file), join(root, id, file));
    assert.throws(() => queue.media('another user', id, file), { statusCode: 404 });
  }
});

test('a reviewed batch snapshots uploaded images atomically and rejects unknown asset references', async t => {
  const root = await mkdtemp(join(tmpdir(), 'canvas-reviewed-assets-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const id = randomUUID();
  const input = { project: 'p', id, scripts: [reviewedScript('A')] };
  const jpg = await readFile(new URL('./assets/covers-real/ls8-side.jpg', import.meta.url));
  const script = input.scripts[0];
  script.assets[0].src = 'data:image/jpeg;base64,' + jpg.toString('base64');
  script.shots[1].assetIds = ['missing'];
  const queue = await openNightBatches({ root, imageEnv: {} });
  await assert.rejects(queue.create('u', input), { statusCode: 400 });
  assert.deepEqual(await readdir(root), []);
  script.shots[1].assetIds = ['car'];
  await queue.create('u', input);
  const restored = await openNightBatches({ root, imageEnv: {} });
  const asset = restored.detail('u', id).scripts[0].assets[0];
  assert.equal(asset.src, 'api/night-batches/' + id + '/asset-0-0.jpg');
  assert.deepEqual(await readFile(restored.media('u', id, 'asset-0-0.jpg')), jpg);
  assert.throws(() => restored.media('u', id, 'asset-0-0.png'), { statusCode: 404 });
});

test('reviewed durations, references and separate soundtracks are rendered into playable shot clips and the final MP4',
  { skip: !hasMediaTools }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'canvas-reviewed-media-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const queue = await openNightBatches({ root, imageEnv: {} });
    const id = randomUUID(), script = reviewedScript('A');
    script.assets.push({ ...script.assets[0], id: 'detail', src: 'assets/covers-real/ls8-exterior.jpg' });
    script.shots[1].assetIds = ['detail'];
    await queue.create('u', { id, project: 'p', scripts: [script] });
    await queue.tick();
    await queue.tick();
    assert.equal(queue.detail('u', id).status, 'done');
    const streams = name => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
      'stream=codec_name,nb_frames,duration,start_time', '-of', 'json', queue.media('u', id, name)])).streams;
    assert.deepEqual(streams('video-0.mp4').map(stream => stream.codec_name), ['h264', 'aac', 'mov_text']);
    const picture = streams('video-0.mp4')[0];
    assert.equal(Number(picture.nb_frames), 72);
    assert.equal(Number(picture.start_time), 0);
    assert.equal(Number(picture.duration), 3);
    assert.equal(Number(streams('voice-0-1.wav')[0].duration), 2);
    assert.equal(Number(streams('clip-0-0.mp4')[0].duration), 1);
    assert.equal(Number(streams('clip-0-1.mp4')[0].duration), 2);
    const board = j => readFile(queue.media('u', id, 'board-0-' + j + '.jpg'));
    assert.notDeepEqual(await board(0), await board(1));
  });

test('reference-photo frames favor the visual subject of each shot', () => {
  const refs = [
    { id: 'human', kind: 'character', name: '驾驶员', src: 'portrait.jpg' },
    { id: 'garage', kind: 'scene', name: '地下车库', src: 'garage.jpg' },
    { id: 'vehicle', kind: 'prop', name: 'LS8', src: 'ls8-hero.jpg' }
  ];
  assert.equal(primaryReference({ description: '驾驶员开着 LS8 驶出地下车库，镜头跟随车身。' }, refs).id, 'vehicle');
  assert.equal(primaryReference({ description: '驾驶员坐进 LS8，切到人物面部特写。' }, refs).id, 'human');
  assert.equal(primaryReference({ description: '地下车库空镜，交代斜坡和车位。' }, refs).id, 'garage');
});

test('AI batches send every selected image plus the reviewed prompt to the edits endpoint and retain their mode after restart',
  { skip: !hasMediaTools }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'canvas-reviewed-ai-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const id = randomUUID(), script = reviewedScript('夜行');
    script.assets.push({ ...script.assets[0], id: 'interior', name: '座舱布局', src: 'assets/covers-real/ls8-interior.jpg' });
    script.shots[0].assetIds = ['interior', 'car'];
    script.shots[1].assetIds = [];
    const imageEnv = { IM_CANVAS_IMAGE_API_KEY: 'test', IM_CANVAS_IMAGE_API_URL: 'https://generator.example/v1/images/generations' };
    const jpg = await readFile(new URL('./assets/covers-real/ls8-side.jpg', import.meta.url));
    const interior = await readFile(new URL('./assets/covers-real/ls8-interior.jpg', import.meta.url));
    const endpoints = [];
    async function fetchImpl(url, req) {
      endpoints.push(url);
      if (url.endsWith('/edits')) {
        assert.equal(req.body.get('size'), '1536x864');
        assert(req.body.get('prompt').includes(script.shots[0].prompt));
        assert(req.body.get('prompt').includes('参考图 1：座舱布局'));
        const files = req.body.getAll('image[]');
        assert.equal(files.length, 2);
        assert.deepEqual(Buffer.from(await files[0].arrayBuffer()), interior);
        assert.deepEqual(Buffer.from(await files[1].arrayBuffer()), jpg);
      } else {
        assert(JSON.parse(req.body).prompt.includes(script.shots[1].prompt));
      }
      return Response.json({ data: [{ b64_json: jpg.toString('base64') }] });
    }
    let queue = await openNightBatches({ root, imageEnv, fetchImpl });
    const job = await queue.create('u', { id, project: 'p', scripts: [script] });
    assert.equal(job.boardMode, 'ai');
    queue = await openNightBatches({ root, imageEnv: {}, fetchImpl });
    await queue.tick();
    assert.equal(queue.detail('u', id).status, 'failed');
    assert.match(queue.detail('u', id).error, /恢复模型配置/);
    assert.deepEqual(endpoints, []);
    queue = await openNightBatches({ root, imageEnv, fetchImpl });
    await queue.retry('u', id);
    await queue.tick(); await queue.tick();
    assert.equal(queue.detail('u', id).status, 'done');
    assert.deepEqual(endpoints, ['https://generator.example/v1/images/edits', imageEnv.IM_CANVAS_IMAGE_API_URL]);
  });

test('cancelling reservations persists across restart; deletion checks ownership and removes saved media', async t => {
  const root=await mkdtemp(join(tmpdir(),'canvas-cancel-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const options={root,now:()=>1000,boards:async()=>{throw Error('cancelled task must not render');}};
  let queue=await openNightBatches(options);
  const id=randomUUID();
  await queue.create('owner',{id,project:'p',runAt:2000,files:[{name:'夜归.txt',text:'镜头1：城市夜景。'}]});
  await assert.rejects(queue.cancel('other',id),{statusCode:404});
  const cancelled=await queue.cancel('owner',id);
  assert.equal(cancelled.status,'cancelled');
  assert.equal((await queue.cancel('owner',id)).status,'cancelled');
  queue=await openNightBatches({...options,now:()=>3000});
  await queue.tick();
  assert.equal(queue.detail('owner',id).status,'cancelled');
  await assert.rejects(queue.remove('other',id),{statusCode:404});
  assert.deepEqual(await queue.remove('owner',id),{id,deleted:true});
  assert.deepEqual(queue.list('owner','p'),[]);
  assert.deepEqual(await readdir(root),[]);
  assert.throws(()=>queue.detail('owner',id),{statusCode:404});
});

for (const fails of [false,true]) test('in-flight '+(fails?'failure':'success')+' cannot revive a cancelled batch',async t=>{
  const root=await mkdtemp(join(tmpdir(),'canvas-cancel-race-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  let release,started;
  const ready=new Promise(resolve=>{started=resolve;});
  const rendering=new Promise(resolve=>{release=resolve;});
  const queue=await openNightBatches({root,now:()=>1000,boards:async()=>{started();await rendering;if(fails)throw Error('interrupted');}});
  const id=randomUUID();
  await queue.create('u',{id,project:'p',files:[{name:'A.txt',text:'镜头1：城市夜景。'}]});
  const tick=queue.tick();await ready;
  await assert.rejects(queue.remove('u',id),{statusCode:409});
  await queue.cancel('u',id);
  await assert.rejects(queue.remove('u',id),{statusCode:409});
  release();await tick;
  assert.equal(queue.detail('u',id).status,'cancelled');
  assert.equal(queue.detail('u',id).boardCount,0);
  await queue.tick();
  await queue.remove('u',id);
  assert.deepEqual(await readdir(root),[]);
});

test('reviewed prompt fields and synthesis settings survive saving, editing and restart',async t=>{
  const root=await mkdtemp(join(tmpdir(),'canvas-prompt-fields-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const options={root,now:()=>1000,imageEnv:{}};
  let queue=await openNightBatches(options);
  const id=randomUUID();
  const script=reviewedScript('提示词设置');
  Object.assign(script.shots[0],{motionPrompt:'@车侧 缓慢推进，保持车身比例。',promptModel:'GVLM 3.1',synthesisMode:'smart'});
  let result=await queue.create('u',{id,project:'p',runAt:2000,scripts:[script]});
  assert.equal(result.scripts[0].shots[0].motionPrompt,script.shots[0].motionPrompt);
  const edited=result.scripts;
  Object.assign(edited[0].shots[0],{motionPrompt:'@车侧 固定镜头，车灯亮起。',promptModel:'doubao-seed-2-1-pro',synthesisMode:'concat'});
  await queue.edit('u',id,{project:'p',runAt:3000,scripts:edited});
  queue=await openNightBatches(options);
  result=queue.detail('u',id);
  for(const key of ['motionPrompt','promptModel','synthesisMode'])assert.equal(result.scripts[0].shots[0][key],edited[0].shots[0][key]);
});

test('adding one failure example is idempotent and does not render or add other sample states',async t=>{
 const root=await mkdtemp(join(tmpdir(),'canvas-one-failure-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const options={root,now:()=>Date.UTC(2026,11,9),boards:async()=>{throw Error('must not render');},video:async()=>{throw Error('must not render');}};
 const queue=await openNightBatches(options);
 await assert.rejects(queue.loadFailureExample('remote.user','p'),{statusCode:403});
 const first=await queue.loadFailureExample('local.user','p');const second=await queue.loadFailureExample('local.user','p');
 assert.equal(first.id,second.id);assert.equal(first.status,'failed');assert.ok(first.error);assert.ok(first.scripts[0].shots.length);
 assert.equal(queue.list('local.user','p').length,1);await queue.tick();
 const restored=await openNightBatches(options);assert.equal(restored.detail('local.user',first.id).status,'failed');
});
