/* Shared by the permissions screen and the Feishu session service. */
(() => {
  'use strict';
  const categoryViewActions = Object.freeze([
    'library.view.general', 'library.view.vehicle', 'library.view.creative', 'library.view.people'
  ]);
  const creationActions = Object.freeze(['image.create','video.create','cover.batch','prompt.view']);
  const adminActions = Object.freeze(['library.manage','library.review','people.manage','people.review','account.manage','permissions.manage','audit.view','overview.view','usage.view','announcement.manage','feedback.manage','canvas.fallback','canvas.recover']);
  const actions = Object.freeze(['canvas.create', ...creationActions, ...categoryViewActions, ...adminActions, 'admin.access']);
  const rolePresets = Object.freeze([
    Object.freeze({id:'role-admin', name:'管理员', description:'', permissions:Object.freeze(actions.slice())}),
    Object.freeze({id:'role-creator', name:'创作者', description:'', permissions:Object.freeze(['canvas.create','image.create','video.create','cover.batch','prompt.view', ...categoryViewActions])})
  ]);
  const rolePresetVersion = 5;
  const retiredRoleIds = new Set(['role-auditor', 'role-viewer']);
  function upgradeRolePresets(roles, version) {
    const next = roles.filter(role => !retiredRoleIds.has(role.id));
    if (version >= 4) return next;
    const oldNames = {'role-admin':'超级管理员', 'role-creator':'创意成员'};
    for (const preset of rolePresets) {
      const index = next.findIndex(role => role.id === preset.id);
      if (index >= 0) {
        const role = next[index];
        const permissions = Array.isArray(role.permissions) ? role.permissions : [];
        next[index] = {...role, name:role.name === oldNames[preset.id] ? preset.name : role.name,
          description:preset.description, permissions:preset.id === 'role-creator'
            ? [...new Set([...permissions, ...creationActions])] : permissions};
      } else if (!next.some(role => role.name?.trim().toLocaleLowerCase() === preset.name.toLocaleLowerCase())) {
        next.push({...preset, permissions:[...preset.permissions]});
      }
    }
    return next;
  }
  function cleanRoleAssignments(assignments) {
    return Object.fromEntries(Object.entries(assignments).map(([memberId, value]) => {
      const ids = Array.isArray(value) ? value : value ? [value] : [];
      return [memberId, ids.filter(id => !retiredRoleIds.has(id))];
    }));
  }
  const indexes = new WeakMap();
  function departmentsById(directory) {
    if (!indexes.has(directory)) indexes.set(directory, new Map(directory.departments.map(item => [item.id, item])));
    return indexes.get(directory);
  }
  function departmentRule(action, id, directory, policy) {
    const departments = departmentsById(directory);
    const visited = new Set();
    let department = departments.get(id);
    while (department && !visited.has(department.id)) {
      visited.add(department.id);
      const rule = policy.departments[department.id]?.[action];
      if (typeof rule === 'boolean') return rule;
      department = departments.get(department.parentId);
    }
    return undefined;
  }
  function departmentCan(action, id, directory, policy) {
    if (!actions.includes(action)) return false;
    const rule = departmentRule(action, id, directory, policy);
    return rule === undefined ? categoryViewActions.includes(action) : rule;
  }
  function memberCan(action, member, directory, policy) {
    if (!member || !actions.includes(action)) return false;
    const owner = policy.ownerIds.includes(member.id);
    if (owner && action === 'admin.access') return true;
    if (Array.isArray(policy.removedMembers) && policy.removedMembers.includes(member.id)) return false;
    if (Array.isArray(policy.disabledMembers) && policy.disabledMembers.includes(member.id)) return false;
    const override = policy.members[member.id]?.[action];
    if (typeof override === 'boolean') return override;
    const assigned = policy.memberRoles?.[member.id];
    const roleIds = Array.isArray(assigned) ? assigned : assigned ? [assigned] : [];
    const roles = roleIds.map(id => policy.roles?.find(role => role.id === id)).filter(Boolean);
    if (roles.some(role => role.permissions.includes(action))) return true;
    if (action !== 'admin.access') {
      const legacyOverride = policy.members[member.id]?.['admin.access'];
      const hasLegacyAccess = owner || legacyOverride === true ||
        (legacyOverride !== false && roles.some(role => role.permissions.includes('admin.access'))) ||
        (legacyOverride !== false && member.departmentIds.some(id => departmentRule('admin.access', id, directory, policy) === true));
      if (hasLegacyAccess) return true;
    }
    const rules = member.departmentIds.map(id => departmentRule(action, id, directory, policy));
    if (rules.includes(false)) return false;
    if (rules.includes(true)) return true;
    return owner || (!roles.length && categoryViewActions.includes(action));
  }
  globalThis.IMCanvasPermissions = Object.freeze({ actions, categoryViewActions, rolePresets, rolePresetVersion, upgradeRolePresets, cleanRoleAssignments, memberCan, departmentCan });
})();
