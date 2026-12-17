import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import './im-canvas-permissions.js';

const { actions, memberCan, rolePresetVersion, upgradeRolePresets, cleanRoleAssignments } = globalThis.IMCanvasPermissions;
const policyPath = resolve(process.env.IM_CANVAS_POLICY_FILE || fileURLToPath(new URL('./.data/permissions.json', import.meta.url)));
let writes = Promise.resolve();

function fail(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function ownerIds() {
  return [...new Set((process.env.IM_CANVAS_FEISHU_ADMIN_IDS || '').split(',').map(id => id.trim()).filter(Boolean))];
}
export async function getPolicy() {
  let saved;
  try { saved = JSON.parse(await readFile(policyPath, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw fail(500, '权限配置读取失败。');
    saved = { revision: 0, departments: {}, members: {}, roles: [], rolePresetsVersion: 0, removedMembers: [] };
  }
  if (!Number.isSafeInteger(saved?.revision) || saved.revision < 0 || !isRecord(saved.departments) || !isRecord(saved.members)) {
    throw fail(500, '权限配置格式异常。');
  }
  const roles = upgradeRolePresets(Array.isArray(saved.roles) ? saved.roles : [], saved.rolePresetsVersion || 0);
  return { revision: saved.revision, departments: saved.departments, members: saved.members,
    roles, rolePresetsVersion: rolePresetVersion,
    memberRoles: cleanRoleAssignments(isRecord(saved.memberRoles) ? saved.memberRoles : {}),
    disabledMembers: Array.isArray(saved.disabledMembers) ? saved.disabledMembers : [],
    removedMembers: Array.isArray(saved.removedMembers) ? saved.removedMembers : [], ownerIds: ownerIds() };
}
export function effectivePermissions(profile, directory, policy) {
  const member = directory.members.find(item => item.id === profile?.id);
  return actions.filter(action => memberCan(action, member, directory, policy));
}
function validateRules(input, subjects, previous, owners) {
  if (!isRecord(input)) throw fail(400, '权限设置格式错误。');
  const known = new Set(subjects.map(item => item.id));
  const result = Object.create(null);
  for (const [id, rules] of Object.entries(input)) {
    if (!isRecord(rules)) throw fail(400, '权限设置格式错误。');
    // Discard rules for a departed member or department during the next save.
    if (!known.has(id) && Object.hasOwn(previous, id)) continue;
    if (!known.has(id)) throw fail(400, '该成员或部门已不在同步范围内，请刷新通讯录。');
    const entries = Object.entries(rules);
    for (const [action, allow] of entries) {
      if (!actions.includes(action) || typeof allow !== 'boolean') throw fail(400, '权限项或授权值无效。');
      if (action === 'admin.access' && owners.includes(id) && !allow) throw fail(400, '工作台所有者需保留后台访问权限。');
    }
    if (entries.length) result[id] = Object.fromEntries(entries);
  }
  return result;
}
function validateRoles(input) {
  if (!Array.isArray(input) || input.length > 100) throw fail(400, '角色列表格式错误。');
  const ids = new Set(), names = new Set();
  return input.map(role => {
    if (!isRecord(role) || typeof role.id !== 'string' || !/^[\w-]{1,80}$/u.test(role.id) ||
        typeof role.name !== 'string' || !role.name.trim() || role.name.trim().length > 40 ||
        (role.description != null && (typeof role.description !== 'string' || role.description.length > 160)) ||
        !Array.isArray(role.permissions)) throw fail(400, '角色信息无效，请检查名称和权限。');
    const name = role.name.trim();
    if (ids.has(role.id) || names.has(name.toLocaleLowerCase())) throw fail(400, '角色 ID 和名称不能重复。');
    ids.add(role.id); names.add(name.toLocaleLowerCase());
    const permissions = [...new Set(role.permissions)];
    if (permissions.some(action => !actions.includes(action))) throw fail(400, '角色包含无效权限项。');
    return {id:role.id, name, description:role.description?.trim() || '', permissions};
  });
}
function validateMemberRoles(input, subjects, roles, previous) {
  if (!isRecord(input)) throw fail(400, '成员角色分配格式错误。');
  const knownMembers = new Set(subjects.map(item => item.id)), knownRoles = new Set(roles.map(role => role.id));
  const result = Object.create(null);
  for (const [id, assigned] of Object.entries(input)) {
    if (!knownMembers.has(id) && Object.hasOwn(previous, id)) continue;
    if (!knownMembers.has(id) || !Array.isArray(assigned) || assigned.length > 20 || assigned.some(roleId => !knownRoles.has(roleId))) {
      throw fail(400, '成员角色分配无效，请刷新通讯录和角色列表后重试。');
    }
    const unique = [...new Set(assigned)];
    if (unique.length) result[id] = unique;
  }
  return result;
}
function validateDisabledMembers(input, subjects, previous, owners) {
  if (!Array.isArray(input) || input.length > 100000) throw fail(400, '账号状态列表格式错误。');
  const known = new Set(subjects.map(item => item.id));
  const ids = [...new Set(input)];
  for (const id of ids) {
    if (typeof id !== 'string') throw fail(400, '账号状态列表格式错误。');
    if (!known.has(id) && !previous.includes(id)) throw fail(400, '该成员已不在同步通讯录范围内，请刷新后重试。');
    if (owners.includes(id)) throw fail(400, '工作台所有者账号不能停用。');
  }
  return ids.filter(id => known.has(id));
}
function validateRemovedMembers(input, subjects, previous, owners) {
  if (!Array.isArray(input) || input.length > 100000) throw fail(400, '移除账号列表格式错误。');
  const known = new Set(subjects.map(item => item.id));
  const ids = [...new Set(input)];
  for (const id of ids) {
    if (typeof id !== 'string' || (!known.has(id) && !previous.includes(id))) throw fail(400, '该成员已不在同步通讯录范围内，请刷新后重试。');
  }
  return ids;
}
export function savePolicy(input, directory, actor, permission = 'permissions.manage') {
  const save = async () => {
    const current = await getPolicy();
    const granted = actor ? effectivePermissions(actor, directory, current) : [];
    if (!['permissions.manage','account.manage'].includes(permission)) throw fail(400, '权限操作类型无效。');
    if (actor && !granted.includes('admin.access') && !granted.includes(permission)) throw fail(403, '当前成员没有执行此操作的权限。');
    if (!Number.isSafeInteger(input?.revision)) throw fail(400, '缺少有效的权限版本。');
    if (input.revision !== current.revision) throw fail(409, '权限已更新，请重新加载后再保存。');
    const roles = validateRoles(input.roles ?? current.roles);
    if (upgradeRolePresets(roles, rolePresetVersion).length !== roles.length) {
      throw fail(409, '角色预设已更新，请刷新页面后重试。');
    }
    if (permission === 'account.manage' && !granted.includes('admin.access')) {
      const unchanged = (nextValue, currentValue) => JSON.stringify(nextValue ?? currentValue) === JSON.stringify(currentValue);
      if (!unchanged(input.departments, current.departments) || !unchanged(input.members, current.members) ||
          !unchanged(input.roles, current.roles)) throw fail(403, '账号管理员不能修改权限规则或角色定义。');
      const oldAssignments = current.memberRoles || {};
      const newAssignments = input.memberRoles || oldAssignments;
      const privileged = new Set(actions.filter(action => action !== 'canvas.create' && !action.startsWith('library.view.')));
      for (const [id, assigned] of Object.entries(newAssignments)) {
        if (JSON.stringify(assigned) === JSON.stringify(oldAssignments[id] || [])) continue;
        if (assigned.some(roleId => {
          const role = roles.find(item => item.id === roleId);
          return role?.permissions.some(action => privileged.has(action));
        })) throw fail(403, '账号管理员只能分配画布创作和素材查看角色。');
      }
    }
    const next = {
      revision: current.revision + 1,
      departments: validateRules(input.departments, directory.departments, current.departments, []),
      members: validateRules(input.members, directory.members, current.members, current.ownerIds),
      roles,
      rolePresetsVersion: rolePresetVersion,
      memberRoles: validateMemberRoles(input.memberRoles ?? current.memberRoles, directory.members, roles, current.memberRoles),
      disabledMembers: validateDisabledMembers(input.disabledMembers ?? current.disabledMembers, directory.members, current.disabledMembers, current.ownerIds),
      removedMembers: validateRemovedMembers(input.removedMembers ?? current.removedMembers, directory.members, current.removedMembers, current.ownerIds)
    };
    await mkdir(dirname(policyPath), { recursive: true, mode: 0o700 });
    const temporary = policyPath + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temporary, JSON.stringify(next), { flag: 'wx', mode: 0o600 });
      await rename(temporary, policyPath);
    } finally {
      await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
    return { ...next, ownerIds: current.ownerIds };
  };
  const transaction = writes.then(save);
  writes = transaction.catch(() => {});
  return transaction;
}
