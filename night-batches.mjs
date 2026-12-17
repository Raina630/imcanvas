import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { buildStoryboard } from './im-canvas-storyboard.js';
import { composeShotPrompt } from './im-canvas-night-batch-plan.js';
import { canEditNightBatch } from './im-canvas-night-batch-status.js';
import { failure } from './feishu-client.mjs';
import { batchImageConfigured } from './night-batch-image.mjs';
import { prepareReviewedScripts } from './night-batch-plan.mjs';
import { legacyReferenceImages, renderBoards, renderVideo } from './night-batch-render.mjs';
import { batchExamples } from './night-batch-examples.mjs';

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
function schedule(value, now) {
  if (value == null) return now;
  if (!Number.isSafeInteger(value) || !Number.isFinite(new Date(value).getTime())) throw failure(400, '请选择有效的执行时间。');
  return Math.max(now, value);
}

function parseScripts(files) {
  if (!Array.isArray(files) || !files.length) throw failure(400, '请先上传脚本。');
  return files.map(file => {
    if (typeof file?.name !== 'string' || !/\.(txt|md)$/i.test(file.name) || typeof file.text !== 'string') {
      throw failure(400, '请上传 TXT 或 Markdown 格式的脚本。');
    }
    const plan = buildStoryboard({ mode: 'script', script: file.text });
    if (!plan) throw failure(400, file.name + ' 缺少可生成分镜的正文。');
    return { name: file.name, text: file.text, shots: plan.shots.map(({ description }, i) => ({ description, start: i * 3, end: (i + 1) * 3 })),
      boardsReady: false, videoReady: false };
  });
}

// Old manifests kept the rendered shot descriptions and timing, but not the uploaded text.
function legacyScriptDetail(script, index, url) {
  const fallbackImages = legacyReferenceImages(script);
  const assets = script.shots.map((shot, i) => ({
    id: 'reference-' + (i + 1), name: '镜头 ' + (i + 1) + ' 参考图', kind: 'scene', description: shot.description,
    source: script.boardsReady ? 'personal' : 'public', src: script.boardsReady ? url(`board-${index}-${i}.jpg`) : fallbackImages[i]
  }));
  const detail = { id: 'script-' + (index + 1), name: script.name, style: '', assets,
    text: script.text ?? script.shots.map((shot, i) => '镜头' + (i + 1) + '：' + shot.description).join('\n') };
  const shots = script.shots.map((shot, i) => {
    const item = { ...shot, id: 'shot-' + (i + 1), number: i + 1, duration: shot.end - shot.start, assetIds: [assets[i].id],
      framing: '', lighting: '', camera: '', dialogue: '', sound: '' };
    return { ...item, prompt: composeShotPrompt(item, { assets: [assets[i]] }) };
  });
  return { ...detail, shots };
}

function summary(job) {
  const { id, status, createdAt, runAt, approvedAt, error } = job;
  return { id, workflowVersion: job.workflowVersion || 1, ...(job.workflowVersion === 2 && { boardMode: job.boardMode || 'reference' }),
    ...(job.sample && { sample: true }), ...(job.progressSnapshot && { progressSnapshot: true }),
    status, createdAt, runAt, approvedAt, error, count: job.scripts.length, name: job.scripts[0].name,
    boardCount: job.scripts.filter(script => script.boardsReady).length,
    videoCount: job.scripts.filter(script => script.videoReady).length };
}

export async function openNightBatches({ root, boards = renderBoards, video = renderVideo, now = Date.now,
  imageEnv = process.env, fetchImpl = globalThis.fetch }) {
  await mkdir(root, { recursive: true });
  const jobs = new Map();
  for (const id of await readdir(root)) {
    if (!uuid.test(id)) continue;
    try { jobs.set(id, JSON.parse(await readFile(join(root, id, 'batch.json'), 'utf8'))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  // Only publish a transition after its manifest is on disk. Rendering happens outside the lock.
  let writes = Promise.resolve();
  function serialize(operation) {
    const pending = writes.then(operation);
    writes = pending.catch(() => {});
    return pending;
  }
  const mediaDir = job => join(root, job.id, job.mediaVersion || '');
  function change(id, update, mode) {
    async function commit() {
      const current = jobs.get(id);
      const dir = join(root, id);
      const creating = mode === 'create' && !current;
      const editing = mode === 'edit' && current;
      const staging = creating ? await mkdtemp(join(root, '.pending-')) : editing ? await mkdtemp(join(dir, 'media-')) : null;
      let published = false;
      try {
        const next = await update(current, staging);
        if (current === next) return current;
        if (creating) {
          await writeFile(join(staging, 'batch.json'), JSON.stringify(next));
          await rename(staging, dir);
        } else {
          await writeFile(join(dir, 'batch.tmp'), JSON.stringify(next));
          await rename(join(dir, 'batch.tmp'), join(dir, 'batch.json'));
        }
        jobs.set(id, next);
        published = true;
        if (editing && current.mediaVersion) await rm(mediaDir(current), { recursive: true, force: true });
        return next;
      } finally {
        if (staging && !published) await rm(staging, { recursive: true, force: true });
      }
    }
    return serialize(commit);
  }
  function owned(job, owner) {
    if (!job || job.owner !== owner) throw failure(404, '找不到该跑批任务。');
    return job;
  }
  let working = false;
  let workingId = null;
  async function tick() {
    if (working) return;
    working = true;
    try {
      const job = await serialize(() => [...jobs.values()].find(item =>
        !item.progressSnapshot && ['boards', 'videos'].includes(item.status) && item.runAt <= now()));
      if (!job) return;
      workingId = job.id;
      const isVideo = job.status === 'videos';
      if (isVideo && job.approvedAt == null) throw Error('视频任务缺少分镜确认记录');
      const field = isVideo ? 'videoReady' : 'boardsReady';
      const index = job.scripts.findIndex(script => !script[field]);
      try {
        await (isVideo ? video : boards)(mediaDir(job), job.scripts[index], index, { batchId: job.id, boardMode: job.boardMode, env: imageEnv, fetchImpl });
      } catch (error) {
        const message = error.userMessage || (error.statusCode ? error.message : null) || (error.code === 'ENOENT' ? '生成服务缺少 FFmpeg 或素材文件，请检查后重试。'
          : (isVideo ? '视频合成失败' : '分镜图生成失败') + '，可从中断处重试。');
        await change(job.id, current => current !== job ? current : ({ ...current, status: 'failed', failedStage: job.status, error: message }));
        return;
      }
      await change(job.id, current => {
        if (current !== job) return current;
        const scripts = current.scripts.map((script, i) => i === index ? { ...script, [field]: true } : script);
        const status = scripts.every(script => script[field]) ? (isVideo ? 'done' : current.workflowVersion === 2 ? 'videos' : 'review') : current.status;
        return { ...current, scripts, status };
      });
    } finally { workingId = null; working = false; }
  }
  async function reviewed(input, dir, id, existingImage) {
    const boardMode = batchImageConfigured(imageEnv) ? 'ai' : 'reference';
    if (input.boardMode && input.boardMode !== boardMode) throw failure(409, '生成服务配置已更改，请返回分镜并重新打开时间设置。');
    return { boardMode, scripts: await prepareReviewedScripts(input.scripts, dir, id, boardMode, existingImage) };
  }
  return {
    tick,
    list(owner, project) {
      return [...jobs.values()].filter(job => job.owner === owner && job.project === project)
        .sort((a, b) => b.createdAt - a.createdAt).map(summary);
    },
    detail(owner, id) {
      const job = owned(jobs.get(id), owner);
      const url = file => 'api/night-batches/' + id + '/' + file;
      return { ...summary(job), scripts: job.scripts.map((script, i) => {
        const plan = job.workflowVersion === 2 ? script : legacyScriptDetail(script, i, url);
        return { id: plan.id, name: plan.name, text: plan.text, style: plan.style, assets: plan.assets, shotCount: plan.shots.length,
          shots: plan.shots.map((shot, j) => ({ ...shot, image: script.boardsReady ? url(`board-${i}-${j}.jpg`) : null,
            ...(job.workflowVersion === 2 && { audio: script.videoReady ? url(`voice-${i}-${j}.wav`) : null,
              video: script.videoReady ? url(`clip-${i}-${j}.mp4`) : null }) })),
          video: script.videoReady ? url(`video-${i}.mp4`) : null };
      }) };
    },
    async create(owner, input) {
      const { id, project } = input || {};
      if (typeof id !== 'string' || !uuid.test(id) || typeof project !== 'string' || !project.trim()) throw failure(400, '项目或批次信息无效。');
      await change(id, async (current, staging) => {
        if (current) {
          if (current.owner !== owner || current.project !== project) throw failure(409, '批次编号冲突，请重新提交。');
          return current;
        }
        const createdAt = now();
        const runAt = schedule(input.runAt, createdAt);
        if ('scripts' in input) {
          return { id, project, owner, createdAt, runAt, workflowVersion: 2, approvedAt: createdAt, status: 'boards',
            ...await reviewed(input, staging, id) };
        }
        return { id, project, owner, createdAt, runAt, status: 'boards', scripts: parseScripts(input.files) };
      }, 'create');
      return this.detail(owner, id);
    },
    async edit(owner, id, input) {
      const withScripts = input && Object.hasOwn(input, 'scripts');
      await change(id, async (current, staging) => {
        owned(current, owner);
        if (current.project !== input?.project) throw failure(404, '找不到该跑批任务。');
        if (workingId === id) throw failure(409, '任务正在停止，请稍后再编辑。');
        const approvedAt = now();
        if (!withScripts) {
          if (!Object.hasOwn(input, 'runAt')) throw failure(400, '请选择执行时间。');
          if (!['boards', 'videos'].includes(current.status) || current.runAt <= approvedAt) throw failure(409, '该任务已开始，无法修改预约时间。');
          return { ...current, runAt: schedule(input.runAt, approvedAt) };
        }
        if (!canEditNightBatch(current, approvedAt)) {
          throw failure(409, '任务状态已更新，请返回任务列表查看进度。');
        }
        const existingImage = src => {
          const name = src.split('/').at(-1);
          if (src !== 'api/night-batches/' + id + '/' + name || !/^(?:asset-\d+-\d+\.(?:jpg|png|webp)|board-\d+-\d+\.jpg)$/u.test(name)) {
            throw failure(400, '请选择本任务可用的参考图。');
          }
          return this.media(owner, id, name);
        };
        return { ...current, ...await reviewed(input, staging, id, existingImage), workflowVersion: 2, mediaVersion: basename(staging), approvedAt,
          runAt: schedule(input.runAt, approvedAt), status: 'boards', failedStage: null, error: null, sample: false, progressSnapshot: false };
      }, withScripts ? 'edit' : undefined);
      return this.detail(owner, id);
    },
    async loadFailureExample(owner,project) {
      if(!owner.startsWith('local.')) throw failure(403,'示例任务仅供本地画布使用。');
      if(typeof project!=='string' || !project.trim()) throw failure(400,'缺少画布项目信息。');
      const example=batchExamples(owner,project,now()).find(job=>job.status==='failed');
      await change(example.id,current=>current || example,'create');
      return this.detail(owner,example.id);
    },
    async loadExamples(owner, project) {
      if (!owner.startsWith('local.')) throw failure(403, '示例任务仅供本地画布使用。');
      if (typeof project !== 'string' || !project.trim()) throw failure(400, '缺少画布项目信息。');
      for (const example of batchExamples(owner, project, now())) {
        await change(example.id, async (current, staging) => {
          if (current) return owned(current, owner);
          for (const [i, script] of example.scripts.entries()) {
            if (script.boardsReady) await boards(staging, script, i, { boardMode: 'reference' });
            if (script.videoReady) await video(staging, script, i);
          }
          return example;
        }, 'create');
      }
      return this.list(owner, project);
    },
    async approve(owner, id, runAt) {
      await change(id, current => {
        owned(current, owner);
        if (current.approvedAt != null) return current;
        if (current.status !== 'review') throw failure(409, '请等待本批全部分镜图生成，再确认生成视频。');
        const approvedAt = now();
        return { ...current, status: 'videos', approvedAt, runAt: schedule(runAt, approvedAt) };
      });
      return this.detail(owner, id);
    },
    async cancel(owner, id) {
      await change(id, current => {
        owned(current, owner);
        if (current.status === 'cancelled') return current;
        return { ...current, status: 'cancelled', cancelledAt: now(), error: null };
      });
      return this.detail(owner, id);
    },
    async remove(owner, id) {
      const trash = await serialize(async () => {
        const job = owned(jobs.get(id), owner);
        if (workingId === id || (['boards', 'videos'].includes(job.status) && job.runAt <= now())) {
          throw failure(409, '请先取消正在执行的任务，待停止后再删除。');
        }
        const target = join(root, '.deleted-' + id);
        await rename(join(root, id), target);
        jobs.delete(id);
        return target;
      });
      await rm(trash, { recursive: true, force: true });
      return { id, deleted: true };
    },
    async retry(owner, id) {
      await change(id, current => {
        owned(current, owner);
        return current.status === 'failed' ? { ...current, status: current.failedStage || (current.approvedAt != null ? 'videos' : 'boards'),
          failedStage: null, error: null, sample: false, progressSnapshot: false } : current;
      });
      return this.detail(owner, id);
    },
    media(owner, id, filename) {
      const job = owned(jobs.get(id), owner);
      if (job.workflowVersion === 2) {
        const shot = /^(?:voice-(\d+)-(\d+)\.wav|clip-(\d+)-(\d+)\.mp4)$/.exec(filename);
        if (shot) {
          const script = job.scripts[shot[1] ?? shot[3]];
          if (script?.videoReady && script.shots[shot[2] ?? shot[4]]) return join(mediaDir(job), filename);
        }
        const asset = /^asset-(\d+)-(\d+)\.(?:jpg|png|webp)$/.exec(filename);
        if (asset && job.scripts[asset[1]]?.assets[asset[2]]?.src === 'api/night-batches/' + id + '/' + filename) return join(mediaDir(job), filename);
      }
      const board = /^board-(\d+)-(\d+)\.jpg$/.exec(filename);
      const movie = /^video-(\d+)\.mp4$/.exec(filename);
      if (!(board && job.scripts[board[1]]?.boardsReady && job.scripts[board[1]].shots[board[2]]) &&
          !(movie && job.scripts[movie[1]]?.videoReady)) throw failure(404, '此素材尚不可用。');
      return join(mediaDir(job), filename);
    }
  };
}
