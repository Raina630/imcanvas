import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failure } from './feishu-client.mjs';
import { resolveInvitees, searchShareMembers, shareDirectoryMembers } from './canvas-share-directory.mjs';
import { handleShareAsset } from './share-assets-api.mjs';

const roles = ['read', 'edit', 'manage'];
const root = process.env.IM_CANVAS_SHARE_DIR || fileURLToPath(new URL('./.data/canvas-shares', import.meta.url));
const digest = value => createHash('sha256').update(value).digest('hex');
const idPattern = /^[a-f0-9]{64}$/;
const queues = new Map();
const managed = role => role === 'owner' || role === 'manage';
const editable = role => managed(role) || role === 'edit';

function sourceId(namespace, actor, projectId) {
  if (typeof projectId !== 'string' || !projectId.trim() || projectId.length > 240) throw failure(400, '无效的画布标识。');
  return digest(JSON.stringify([namespace, actor, projectId]));
}
function titleValue(title) {
  if (typeof title !== 'string' || !title.trim() || title.length > 300) throw failure(400, '请提供有效的画布名称。');
  return title.trim();
}
function validDocument(document) {
  if (!document || typeof document !== 'object' || Array.isArray(document) ||
      ('nodes' in document && (!Array.isArray(document.nodes) || document.nodes.some(n => !n || typeof n.id !== 'string')))) {
    throw failure(400, '画布文档格式无效。');
  }
  return document;
}
async function load(id, namespace) {
  if (!idPattern.test(id)) throw failure(404, '分享链接无效。');
  try {
    const value = JSON.parse(await readFile(join(root, id + '.json'), 'utf8'));
    return value.namespace === namespace ? value : null;
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}
function authorized(record, actor) {
  if (record?.deleted) throw failure(410, '此共享画布已删除。');
  const role = record?.members.find(m => m.id === actor)?.role;
  if (!role) throw failure(403, '仅本画布协作者可访问，请联系所有者。');
  return role;
}
function summary(record, actor) {
  const { id, projectId, title, revision } = record;
  return { id, projectId, title, revision, role: authorized(record, actor) };
}
function metadata(record, actor) {
  return { ...summary(record, actor), actorId: actor, members: record.members };
}
async function persist(record) {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const target = join(root, record.id + '.json');
  const temp = target + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(record), { mode: 0o600, flag: 'wx' });
    await rename(temp, target);
  } finally {
    await unlink(temp).catch(e => { if (e.code !== 'ENOENT') throw e; });
  }
}
function serialize(id, operation) {
  const current = (queues.get(id) || Promise.resolve()).catch(() => {}).then(operation);
  queues.set(id, current);
  return current.finally(() => { if (queues.get(id) === current) queues.delete(id); });
}

async function listShares(namespace, actor) {
  let files;
  try { files = await readdir(root); }
  catch (err) { if (err.code === 'ENOENT') return []; throw err; }
  const shares = [];
  for (const file of files) {
    if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
    const value = await load(file.slice(0, -5), namespace);
    if (value && !value.deleted && value.creator !== actor && value.members.some(m => m.id === actor)) shares.push(summary(value, actor));
  }
  return shares;
}

export async function handleCanvasShare({ req, res, path, query, profile, directory, policy, namespace, body }) {
  const method = req.method;
  const actor = profile.id;
  const [, , , id, action, assetKey, ...extra] = path.split('/');
  if (!id) {
    if (method === 'GET' && !query.has('projectId')) return { shares: await listShares(namespace, actor) };
    if (!['GET', 'POST'].includes(method)) throw failure(405, '请求方法不正确。');
    const input = method === 'POST' ? await body() : { projectId: query.get('projectId') };
    const shareId = sourceId(namespace, actor, input?.projectId);
    return serialize(shareId, async () => {
      const existing = await load(shareId, namespace);
      if (method === 'GET') return { share: existing ? metadata(existing, actor) : null };
      if (existing) return metadata(existing, actor);
      const { name, avatar = '', department = '' } = profile;
      const value = { id: shareId, projectId: input.projectId, namespace, creator: actor,
        title: titleValue(input.title), document: validDocument(input.document), revision: 1,
        members: [{ id: actor, name, avatar, department, role: 'owner' }] };
      await persist(value);
      return metadata(value, actor);
    });
  }
  if (extra.length || (assetKey && action !== 'assets')) throw failure(404, '分享接口不存在。');
  const read = async () => {
    const record = await load(id, namespace);
    const role = authorized(record, actor);
    return { record, role };
  };
  const members = () => shareDirectoryMembers(directory, policy).filter(member => namespace !== 'local' || member.id !== 'hmy');
  if (action === 'assets' && assetKey) {
    const { record, role } = await read();
    await handleShareAsset({ req, res, shareId: id, key: assetKey, role, projectId: record.projectId, document: record.document });
    return;
  }
  if (method === 'GET') {
    const { record, role } = await read();
    if (!action) return metadata(record, actor);
    if (action === 'document') return { title: record.title, document: record.document, revision: record.revision, role };
    if (action === 'search') {
      if (!managed(role)) throw failure(403, '需要可管理权限才能邀请协作者。');
      const granted = new Map(record.members.map(member => [member.id, member.role]));
      const searchable = new Map(record.members.map(member => [member.id, member]));
      members().forEach(member => searchable.set(member.id, member));
      return { members: searchShareMembers([...searchable.values()], query.get('q')).map(member => ({
        ...member, grantedRole: granted.get(member.id) || null
      })) };
    }
    throw failure(404, '分享接口不存在。');
  }
  if (!action && (method === 'DELETE' || method === 'PATCH')) {
    const update = method === 'PATCH' && await body();
    return serialize(id, async () => {
      const { record, role } = await read();
      if (method === 'DELETE') {
        if (role !== 'owner') throw failure(403, '仅所有者可以删除共享画布。');
        await persist({ id, namespace, deleted: true });
        return { ok: true };
      }
      if (!managed(role)) throw failure(403, '需要可管理权限才能重命名共享画布。');
      record.title = titleValue(update?.title);
      record.revision++;
      await persist(record);
      return metadata(record, actor);
    });
  }
  if (!(action === 'members' && ['POST', 'PATCH', 'DELETE'].includes(method) || action === 'document' && method === 'PUT')) {
    throw failure(405, '请求方法不正确。');
  }
  const input = await body();
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw failure(400, '请求内容无效。');
  return serialize(id, async () => {
    const { record, role } = await read();
    if (action === 'document') {
      if (!editable(role)) throw failure(403, '当前画布为只读。');
      if (input.revision !== record.revision) throw failure(409, '画布已由其他协作者更新，请刷新后继续编辑。');
      record.document = validDocument(input.document);
      if (input.title !== undefined && input.title !== record.title) {
        if (!managed(role)) throw failure(403, '需要可管理权限才能重命名共享画布。');
        record.title = titleValue(input.title);
      }
      record.revision++;
      await persist(record);
      return { title: record.title, revision: record.revision, role };
    }
    if (!managed(role)) throw failure(403, '需要可管理权限才能更改协作者。');
    if (method === 'POST') {
      if (!roles.includes(input.role)) throw failure(400, '请选择有效的协作权限。');
      if (input.updateExisting !== undefined && typeof input.updateExisting !== 'boolean') throw failure(400, '无效的权限更新选项。');
      const current = new Map(record.members.map(member => [member.id, member]));
      const candidates = input.updateExisting ? new Map(current) : new Map();
      members().forEach(member => candidates.set(member.id, member));
      const selected = resolveInvitees([...candidates.values()], input.ids);
      if (input.updateExisting && selected.some(member => current.get(member.id)?.role === 'owner')) {
        throw failure(403, '请先将所有权转让给其他协作者。');
      }
      for (const member of selected) {
        const existing = current.get(member.id);
        if (!existing) record.members.push({ ...member, role:input.role });
        else if (input.updateExisting) existing.role = input.role;
      }
    } else {
      const member = record.members.find(m => m.id === input.id);
      if (!member) throw failure(404, '协作者已移除，请刷新后重试。');
      if (member.role === 'owner') throw failure(403, '请先将所有权转让给其他协作者。');
      if (method === 'DELETE') {
        record.members = record.members.filter(m => m !== member);
      } else if (input.role === 'owner') {
        if (role !== 'owner') throw failure(403, '仅所有者可以转让画布。');
        record.members.find(m => m.id === actor).role = 'manage';
        member.role = 'owner';
      } else {
        if (!roles.includes(input.role)) throw failure(400, '请选择有效的协作权限。');
        member.role = input.role;
      }
    }
    await persist(record);
    if (!record.members.some(m => m.id === actor)) return { id, actorId: actor, role: null, members: [] };
    return metadata(record, actor);
  });
}
