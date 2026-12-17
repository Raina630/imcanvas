import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failure } from './feishu-client.mjs';

const privateData = fileURLToPath(new URL('./.data/', import.meta.url));
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const kinds = ['图片', '视频', '音频', '文本', '剪辑'];
const digest = value => createHash('sha256').update(value).digest('hex');

async function files(dir) {
  try { return await readdir(dir); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

function preview(input, userId) {
  if (!input || !uuid.test(input.id) || !kinds.includes(input.kind) ||
      !Number.isSafeInteger(input.time) || input.time <= 0 || input.time > Date.now() + 60_000) {
    throw failure(400, '预览记录格式不正确。');
  }
  if (input.userId != null && input.userId !== userId) throw failure(409, '当前账号已切换，请重新提交预览。');
  const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
  const num = (value, max) => Number.isFinite(value) ? Math.max(0, Math.min(value, max)) : 0;
  return { id: input.id, userId, time: input.time, kind: input.kind, model: text(input.model, 120) || '画布预览',
    quantity: Math.max(1, Math.floor(num(input.quantity, 15))), duration: num(input.duration, 3600),
    elapsed: num(input.elapsed, 3600), result: input.result === '失败' ? '失败' : '成功',
    source: input.source === '创作预览' ? '创作预览' : '画布预览', cost: 0, refund: 0,
    request: { node: text(input.request?.node, 160), prompt: text(input.request?.prompt, 4000),
      project: text(input.request?.project, 160) } };
}

async function savePreview(input, userId, root) {
  const task = preview(input, userId);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const dest = join(root, digest(userId) + '.' + task.id + '.json');
  const temp = join(root, '.' + randomUUID() + '.tmp');
  await writeFile(temp, JSON.stringify(task), { flag: 'wx', mode: 0o600 });
  try { await link(temp, dest); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  finally { await unlink(temp); }
  return { ok: true };
}

async function batchTasks(root, identifyOwner, viewer) {
  const tasks = [];
  for (const id of await files(root)) {
    if (!uuid.test(id)) continue;
    let job;
    try { job = JSON.parse(await readFile(join(root, id, 'batch.json'), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (job.sample) continue;
    const userId = identifyOwner(job.owner);
    if (!userId) continue;
    for (const video of [false, true]) {
      if (video && !job.approvedAt) continue;
      const flag = video ? 'videoReady' : 'boardsReady';
      const active = video === Boolean(job.approvedAt);
      const firstIncomplete = job.scripts.findIndex(script => !script[flag]);
      for (const [i, script] of job.scripts.entries()) {
        const result = script[flag] ? '成功' : active && job.status === 'failed' && i === firstIncomplete ? '失败' : '待执行';
        tasks.push({ id: id + '-' + (video ? 'v' : 'i') + i, userId, time: video ? job.approvedAt : job.createdAt,
          kind: video ? '视频' : '图片', model: '本地跑批', result, quantity: video ? 1 : script.shots.length,
          duration: video ? Math.max(0, ...script.shots.map(shot => shot.end)) : 0, elapsed: null,
          source: '夜间跑批', cost: 0, refund: 0,
          ...(video && script.videoReady && viewer === userId ? { media: 'api/night-batches/' + id + '/video-' + i + '.mp4' } : {}),
          request: { project: job.project, batchId: id, file: script.name } });
      }
    }
  }
  return tasks;
}

const batchRoot = () => resolve(process.env.IM_CANVAS_BATCH_DIR || join(privateData, 'night-batches'));
export function localBatchUsage(workspace) {
  if (!workspace?.startsWith('local.')) throw failure(403, '需要本地工作区身份。');
  return batchTasks(batchRoot(), owner => owner === workspace ? 'hmy' : null, 'hmy');
}

async function workspaceTasks(root, directory, viewer) {
  const members = new Set(directory.members.map(member => member.id));
  const hashes = new Set([...members].map(digest));
  const tasks = await batchTasks(batchRoot(), owner => {
    const id = owner?.startsWith('feishu.') && owner.slice('feishu.'.length);
    return members.has(id) ? id : null;
  }, viewer);
  for (const file of await files(root)) {
    if (!file.endsWith('.json') || !hashes.has(file.split('.')[0])) continue;
    const task = JSON.parse(await readFile(join(root, file), 'utf8'));
    if (members.has(task.userId)) tasks.push(task);
  }
  return tasks;
}

function overviewSummary(tasks, directory) {
  const zone = 8 * 60 * 60 * 1000, day = 24 * 60 * 60 * 1000;
  const dateOf = time => new Date(Number(time) + zone).toISOString().slice(0,10);
  const today = dateOf(Date.now());
  const dates = Array.from({length:7},(_,index) => new Date(Date.parse(today + 'T00:00:00Z') - (6-index)*day).toISOString().slice(0,10));
  const weekTasks = tasks.filter(task => dateOf(task.time) >= dates[0] && dateOf(task.time) <= dates[6]);
  const statistics = rows => {
    const finished = rows.filter(task => task.result === '成功' || task.result === '失败');
    const failed = finished.filter(task => task.result === '失败').length;
    return {generations:finished.length, failed, failureRate:finished.length ? 100*failed/finished.length : 0,
      active:new Set(finished.map(task => task.userId)).size,
      credits:rows.reduce((sum,task) => sum + (task.cost || 0) - (task.refund || 0),0)};
  };
  const days = dates.map(date => ({date,...statistics(weekTasks.filter(task => dateOf(task.time) === date))}));
  const departments = directory.departments;
  const byId = new Map(departments.map(item => [item.id,item]));
  let roots = departments.filter(item => !item.parentId || !byId.has(item.parentId));
  if (roots.length === 1 && !directory.members.some(member => member.departmentIds?.includes(roots[0].id))) {
    const children = departments.filter(item => item.parentId === roots[0].id);
    if (children.length) roots = children;
  }
  const ancestors = id => {
    const found = new Set();
    for (let item = byId.get(id); item && !found.has(item.id); item = byId.get(item.parentId)) found.add(item.id);
    return found;
  };
  const memberById = new Map(directory.members.map(member => [member.id,member]));
  const grouped = [...roots,{id:'__unassigned__',name:'未分配部门'}].map(department => {
    const scoped = weekTasks.filter(task => {
      const member = memberById.get(task.userId), ids = member?.departmentIds || [];
      if (department.id === '__unassigned__') return !ids.some(id => byId.has(id));
      return ids.some(id => ancestors(id).has(department.id));
    });
    return {id:department.id,name:department.name,...statistics(scoped)};
  }).filter(item => item.generations || item.credits);
  return {today:days[6],week:statistics(weekTasks),days,departments:grouped.sort((a,b) => b.credits-a.credits)};
}

export async function handleUsageApi({ path, method, profile, directory, requireAny, body }) {
  const root = resolve(process.env.IM_CANVAS_USAGE_DIR || join(privateData, 'usage'));
  if (path === '/api/usage/previews') {
    if (method !== 'POST') throw failure(405, '请使用 POST 提交预览记录。');
    const input = await body();
    if (input?.source === '创作预览') requireAny(input.kind === '图片' ? 'image.create' : input.kind === '视频' ? 'video.create' : 'canvas.create');
    else requireAny('canvas.create');
    return savePreview(input, profile.id, root);
  }
  if (method !== 'GET') throw failure(405, '请使用 GET 查询用量。');
  if (path === '/api/usage/overview') {
    requireAny('overview.view');
    return overviewSummary(await workspaceTasks(root,directory,profile.id),directory);
  }
  if (path === '/api/usage/report') {
    requireAny('usage.view');
    return {tasks:await workspaceTasks(root,directory,profile.id)};
  }
  throw failure(404, '用量接口不存在。');
}
