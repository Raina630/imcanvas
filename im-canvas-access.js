/* Session and workspace grants. The Feishu directory and policy use same-origin APIs. */
(function () {
  'use strict';
  const keys = IMCanvasPermissions.actions;
  const localKey = 'imCanvas.localPolicy.v2';
  const oldKey = 'imCanvas.members.v1';
  const { profile: demoProfile, directory: demoDirectory } = globalThis.IMCanvasDemoDirectory;
  const { rolePresets, rolePresetVersion, upgradeRolePresets, cleanRoleAssignments } = IMCanvasPermissions;
  let session = {mode:'loading', authenticated:false, profile:null, effectivePermissions:[]};
  let initializing;
  function notify() { window.dispatchEvent(new Event('im-permissions-changed')); }
  function fault(message, status) { return Object.assign(new Error(message), {status}); }
  async function json(path, options = {}) {
    let response;
    try {
      response = await fetch(new URL(path, document.baseURI), {
        credentials:'same-origin', cache:'no-store', signal: AbortSignal.timeout(15000), ...options,
        headers:{Accept:'application/json', ...(options.body ? {'Content-Type':'application/json'} : {}), ...options.headers}
      });
    } catch { throw fault('无法连接 IM 画布服务，请检查网络后重试。', 0); }
    let data;
    try { data = await response.json(); } catch { /* Static fallback pages do not contain session data. */ }
    if (!response.ok || !data) {
      const fallback = response.status === 401 ? '飞书登录已过期，请重新登录。' :
        response.status === 403 ? '当前账号没有权限执行此操作。' :
        response.status === 409 ? '授权已在其他窗口更新，请重新加载后重试。' : '无法读取服务数据，请重试。';
      if (path !== 'api/session' && (response.status === 401 || response.status === 403)) await initialize({force:true});
      throw fault(typeof data?.error === 'string' ? data.error : (data?.message || fallback), response.status);
    }
    return data;
  }
  function readDemoPolicy() {
  const base = {revision:0, departments:{}, members:{}, roles:rolePresets, rolePresetsVersion:rolePresetVersion,
      memberRoles:{[demoProfile.id]:['role-admin'], 'demo-member':['role-creator'], 'demo-brand':['role-creator'],
        'demo-strategy':['role-creator']},
      disabledMembers:[], removedMembers:[], ownerIds:[demoProfile.id]};
    try {
      const saved = JSON.parse(localStorage.getItem(localKey));
      if (saved && Number.isInteger(saved.revision) && saved.departments && saved.members) {
        const roles = upgradeRolePresets(Array.isArray(saved.roles) ? saved.roles : base.roles, saved.rolePresetsVersion || 0);
        return {...base, ...saved, revision:saved.revision, departments:saved.departments, members:saved.members,
          roles, rolePresetsVersion:rolePresetVersion,
          memberRoles:cleanRoleAssignments({...base.memberRoles, ...saved.memberRoles}),
          disabledMembers:Array.isArray(saved.disabledMembers) ? saved.disabledMembers : base.disabledMembers,
          removedMembers:Array.isArray(saved.removedMembers) ? saved.removedMembers : base.removedMembers};
      }
      const previous = JSON.parse(localStorage.getItem(oldKey));
      const own = Array.isArray(previous) && previous.find(member => member.id === demoProfile.id);
      if (own && Array.isArray(own.permissions)) {
        base.members[demoProfile.id] = Object.fromEntries(keys.filter(k => k !== 'admin.access' && !IMCanvasPermissions.categoryViewActions.includes(k))
          .map(k => [k, own.permissions.includes(k)]));
      }
    } catch { /* The demo can be viewed with storage disabled. Writes report failures. */ }
    return base;
  }
  function localSession() {
    const policy = readDemoPolicy();
    return {mode:'local', authenticated:true, profile:demoProfile, loginUrl:null,
      effectivePermissions:keys.filter(k=>IMCanvasPermissions.memberCan(k, demoProfile, demoDirectory, policy))};
  }
  function initialize({force = false} = {}) {
    if (initializing) return initializing;
    if (!force && session.mode !== 'loading' && session.mode !== 'unavailable') return Promise.resolve(session);
    initializing = (async () => {
      try {
        const reply = location.protocol === 'file:' ? {mode:'local'} : await json('api/session');
        if (reply.mode === 'local') session = localSession();
        else if (reply.mode === 'feishu') {
          if (reply.authenticated && (!reply.profile?.id || !Array.isArray(reply.effectivePermissions))) throw Error('飞书会话数据不完整，请重新登录。');
          session = {...reply, profile:reply.authenticated ? reply.profile : null,
            effectivePermissions:reply.authenticated ? reply.effectivePermissions : []};
        } else throw Error('无法识别当前会话，请重试。');
      } catch (e) {
        session = {mode:'unavailable', authenticated:false, profile:null, effectivePermissions:[], error:e.message};
      }
      notify();
      return session;
    })().finally(() => { initializing = null; });
    return initializing;
  }
  function can(key) { return Boolean(session.authenticated && session.effectivePermissions.includes(key)); }
  const adminPermissions = {
    overview: ['overview.view'],
    usage: ['usage.view'],
    announcements: ['announcement.manage'],
    feedback: ['feedback.manage'],
    fallback: ['canvas.fallback'],
    recovery: ['canvas.recover'],
    'admin-library': ['library.manage', 'library.review', 'people.manage', 'people.review'],
    accounts: ['account.manage'],
    roles: ['permissions.manage'],
    audit: ['audit.view']
  };
  function canOpenAdminRoute(route) {
    return Object.hasOwn(adminPermissions, route) && (can('admin.access') || adminPermissions[route].some(can));
  }
  const workspacePermissions = {
    'image-creation':['image.create'],
    'video-creation':['video.create'],
    'batch-covers':['cover.batch'],
    library:IMCanvasPermissions.categoryViewActions,
    'prompt-library':['prompt.view']
  };
  function canOpenWorkspaceRoute(route) {
    const required = workspacePermissions[route];
    return !required || can('admin.access') || required.some(can);
  }
  function firstAdminRoute() { return Object.keys(adminPermissions).find(canOpenAdminRoute) || null; }
  async function settings(sync = false) {
    if (!firstAdminRoute()) throw fault('当前成员没有后台访问权限。', 403);
    if (sync && !can('admin.access') && !can('permissions.manage')) throw fault('当前成员没有权限管理权限。', 403);
    if (session.mode === 'local') return {directory:demoDirectory, policy:readDemoPolicy()};
    const [directory, policy] = await Promise.all([
      sync ? json('api/directory/sync', {method:'POST'}) : json('api/directory'), json('api/policy')
    ]);
    if (!Array.isArray(directory.departments) || !Array.isArray(directory.members) || !Number.isInteger(policy.revision) ||
        !policy.departments || !policy.members || !Array.isArray(policy.ownerIds)) throw Error('通讯录或授权数据不完整，请重新加载。');
    return {directory, policy};
  }
  async function persist(policy, permission = 'permissions.manage') {
    if (!can('admin.access') && !can(permission)) throw fault('当前成员没有后台访问权限。', 403);
    const payload = {revision:policy.revision, departments:policy.departments, members:policy.members,
      roles:policy.roles || [], rolePresetsVersion:rolePresetVersion, memberRoles:policy.memberRoles || {},
      disabledMembers:policy.disabledMembers || [], removedMembers:policy.removedMembers || []};
    if (session.mode === 'local') {
      const write = () => {
        const latest = readDemoPolicy();
        if (latest.revision !== payload.revision) throw fault('授权已在其他窗口更新，请重新加载后重试。', 409);
        const next = {...payload, revision:latest.revision + 1, ownerIds:[demoProfile.id]};
        try { localStorage.setItem(localKey, JSON.stringify(next)); }
        catch { throw Error('保存失败，请确认浏览器允许本地存储并有足够空间。'); }
        session = localSession(); notify();
        return next;
      };
      return navigator.locks ? navigator.locks.request(localKey, write) : write();
    }
    const saved = await json('api/policy', {method:'PUT', body:JSON.stringify({permission, ...payload})});
    await initialize({force:true});
    return saved;
  }
  window.addEventListener('storage', event => {
    if (session.mode === 'local' && [localKey, oldKey, null].includes(event.key)) {
      session = localSession(); notify(); window.dispatchEvent(new Event('im-policy-updated'));
    }
  });
  window.IMAccess = Object.freeze({initialize, can, canOpenAdminRoute, canOpenWorkspaceRoute, firstAdminRoute, settings, persist, get session(){return session;}});
})();
