import {mkdir, readFile, rename, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import './im-canvas-operations-data.js';

const root = resolve(process.env.IM_CANVAS_OPERATIONS_DIR || fileURLToPath(new URL('./.data/operations', import.meta.url)));
const queues = new Map();

export async function handleOperationsApi({path, method, profile, directory, policy, can, requireAny, body}) {
  const match = /^\/api\/operations\/(announcements|feedback|inbox)(?:\/([\w-]+)(?:\/(withdraw))?)?$/.exec(path);
  if (!match) throw Object.assign(new Error('接口不存在。'), {statusCode:404});
  if (policy?.removedMembers?.includes(profile.id)) throw Object.assign(new Error('账号已移出工作区。'),{statusCode:403});
  const [,resource,id,action] = match;
  if (resource === 'announcements') requireAny('announcement.manage');
  if (resource === 'feedback' && (id || method !== 'POST')) requireAny('feedback.manage');
  const file = resolve(root,(resource === 'inbox' ? 'announcements' : resource) + '.json');
  const write = method === 'POST' || method === 'PATCH';
  const input = write ? await body() : {};
  if (write && (!input || typeof input !== 'object' || Array.isArray(input))) throw Object.assign(new Error('请求内容无效。'),{statusCode:400});
  async function run() {
    let records;
    try { records = JSON.parse(await readFile(file,'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; records = []; }
    const result = globalThis.IMOperationsModel.operate({resource,id,action,method,input,profile,departments:directory.departments,can,records});
    if (write) {
      await mkdir(root,{recursive:true});
      const temp = file + '.' + randomUUID();
      await writeFile(temp,JSON.stringify(records),{mode:0o600});
      await rename(temp,file);
    }
    return result;
  }
  const pending = (queues.get(file) || Promise.resolve()).then(run);
  if (write) queues.set(file,pending.then(() => {}, () => {}));
  return pending;
}
