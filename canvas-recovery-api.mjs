import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import './im-canvas-recovery-history.js';

const history = globalThis.IMCanvasRecoveryHistory;
const root = process.env.IM_CANVAS_RECOVERY_DIR || fileURLToPath(new URL('./.data/canvas-history', import.meta.url));
const digest = value => createHash('sha256').update(value).digest('hex');
const ownerDir = owner => join(root, digest(owner));
const file = (owner,id) => join(ownerDir(owner), digest(id) + '.json');
const pending = new Map();
async function get(owner,id) {
  try { return JSON.parse(await readFile(file(owner,id),'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return history.empty(owner,id); throw error; }
}
async function list(owner) {
  let files;
  try { files = await readdir(ownerDir(owner)); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const records = [];
  for (const name of files.filter(f => /^[a-f0-9]{64}\.json$/.test(f))) {
    records.push(history.summary(JSON.parse(await readFile(join(ownerDir(owner),name),'utf8'))));
  }
  return records;
}
function modify(owner,id,operation) {
  const path = file(owner,id);
  const work = (pending.get(path) || Promise.resolve()).catch(() => {}).then(async () => {
    const s = await get(owner,id);
    const result = operation(s);
    await mkdir(ownerDir(owner), {recursive:true,mode:0o700});
    const temp = path + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temp,JSON.stringify(s),{mode:0o600,flag:'wx'});
      await rename(temp,path);
    } finally { await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
    return result;
  });
  pending.set(path,work);
  return work.finally(() => { if (pending.get(path) === work) pending.delete(path); });
}
export async function handleRecoveryApi({path,query,method,profile,directory,requireAny,body}) {
  const action = path.slice('/api/recovery/'.length);
  const write = ['save','delete','restore','resolve'].includes(action);
  if (method !== (write ? 'POST' : 'GET')) history.fail('请求方法不正确。',405);
  const input = write ? await body() : Object.fromEntries(query);
  if (!input || typeof input !== 'object') history.fail('请求内容无效。');
  const own = action === 'save' || action === 'delete' || action === 'head' || action === 'updates';
  if (!own) {
    if (action === 'alerts' || action === 'resolve' || (['users','preview'].includes(action) && input.scope === 'fallback')) requireAny('canvas.fallback');
    else requireAny('canvas.recover');
  }
  if (action === 'users') return directory.members.map(({id,name}) => ({id,name}));
  if (action === 'alerts') {
    const results = [];
    for (const member of directory.members) {
      for (const s of await list(member.id)) if (s.alerts.length) results.push(s);
    }
    return results;
  }
  const owner = own ? profile.id : history.identity(input.owner);
  if (!own && !directory.members.some(m => m.id === owner)) history.fail('成员不在当前通讯录内。',404);
  if (action === 'versions') return list(owner);
  if (action === 'updates') return (await list(owner)).filter(s => !s.deleted && s.epoch).map(s => ({projectId:s.projectId,epoch:s.epoch,title:s.title}));
  const id = history.identity(input.projectId);
  if (action === 'save') return modify(owner,id,s => history.capture(s,input));
  if (action === 'delete') return modify(owner,id,s => history.removeProject(s,input));
  if (action === 'head') return history.headInfo(await get(owner,id),input.epoch);
  if (action === 'preview') return history.detail(await get(owner,id), input.versionId,input.compareId);
  if (action === 'restore') return modify(owner,id,s => history.restore(s,input));
  if (action === 'resolve') return modify(owner,id,s => history.resolveAlert(s,input.alertId));
  history.fail('接口不存在。',404);
}
