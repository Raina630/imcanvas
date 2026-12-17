import './im-canvas-demo-directory.js';
import { failure } from './feishu-client.mjs';

export function localShareDirectory() {
  return globalThis.IMCanvasDemoDirectory.directory;
}

// Share pickers need display names and affiliations, not the full admin directory.
export function shareDirectoryMembers(directory, policy = {}) {
  const hidden = new Set([...(policy.disabledMembers || []), ...(policy.removedMembers || [])]);
  const departments = new Map(directory.departments.map(dept => [dept.id, dept]));
  const paths = new Map();
  function departmentPath(id) {
    if (paths.has(id)) return paths.get(id);
    const names = [], visited = new Set();
    let dept = departments.get(id);
    while (dept && !visited.has(dept.id)) {
      visited.add(dept.id);
      names.push(dept.name);
      dept = departments.get(dept.parentId);
    }
    const path = names.reverse().join(' / ');
    paths.set(id, path);
    return path;
  }
  return directory.members.filter(member => !hidden.has(member.id)).map(member => ({
    id: member.id,
    name: member.name || member.id,
    avatar: member.avatar || '',
    department: (member.departmentIds || []).map(departmentPath).filter(Boolean).join('、')
  }));
}

export function searchShareMembers(members, query = '', excludeIds = []) {
  const term = String(query || '').normalize('NFKC').trim().toLowerCase();
  const excluded = new Set(excludeIds);
  return members.filter(member => !excluded.has(member.id) &&
    (!term || [member.name, member.department].some(value => value.normalize('NFKC').toLowerCase().includes(term))))
    .slice(0, 40);
}

export function resolveInvitees(members, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string' || !id.trim())) {
    throw failure(400, '请选择要邀请的组织成员。');
  }
  const byId = new Map(members.map(member => [member.id, member]));
  return [...new Set(ids)].map(id => {
    const member = byId.get(id);
    if (!member) throw failure(404, '所选成员已不在可邀请的通讯录范围内，请刷新后重选。');
    return member;
  });
}
