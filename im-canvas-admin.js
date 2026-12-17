/* Account and role administration for the IM workspace. */
(() => {
  'use strict';

  const actionGroups = [{title:'创作', items:[
    ['canvas.create','画布创作',['canvas.create']],
    ['image.create','图片创作',['image.create']],
    ['video.create','视频创作',['video.create']],
    ['cover.batch','封面批量',['cover.batch']],
    ['library.view','公共素材',IMCanvasPermissions.categoryViewActions],
    ['prompt.view','提示词库',['prompt.view']]
  ]},{title:'管理', items:[
    ['overview.view','总览',['overview.view']],
    ['usage.view','用量分析',['usage.view']],
    ['announcement.manage','发布公告',['announcement.manage']],
    ['feedback.manage','用户反馈',['feedback.manage']],
    ['canvas.fallback','画布兜底',['canvas.fallback']],
    ['canvas.recover','画布恢复',['canvas.recover']],
    ['account.manage','账号管理',['account.manage']],
    ['permissions.manage','权限管理',['permissions.manage']],
    ['audit.view','管理记录',['audit.view']]
  ]}];
  const legacyAssetPermissions = ['library.manage','library.review','people.manage','people.review'];
  const rolePermissionKeys = [...new Set([...actionGroups.flatMap(group => group.items.flatMap(([, , keys]) => keys)), ...legacyAssetPermissions])];
  const actions = actionGroups.flatMap(group => group.items);
  const icons = {
    search:'<circle cx="10.5" cy="10.5" r="6.3"/><path d="m15.3 15.3 5 5"/>',
    refresh:'<path d="M20.4 8A8.5 8.5 0 1 0 21 14M21 3v6h-6"/>',
    calendar:'<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M16 2.5v4M8 2.5v4M3 9.5h18"/>',
    inbox:'<path d="M4 5.5h16l1.5 4v8.5a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V9.5z"/><path d="M2.5 10h5l1.4 3h6.2l1.4-3h5"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    chevron:'<path d="m6 9 6 6 6-6"/>', 'chevron-left':'<path d="m15 6-6 6 6 6"/>', 'chevron-right':'<path d="m9 6 6 6-6 6"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    arrow:'<path d="m9 6 6 6-6 6"/>',
    upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
    download:'<path d="M12 4v12m-5-5 5 5 5-5M4 20h16"/>',
    edit:'<path d="m4 16-1 5 5-1L20 8l-4-4zM14.5 5.5l4 4"/>',
    remove:'<path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-10a3 3 0 1 0 0-6m1 10a5 5 0 0 1 3 4v2"/>'
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
  const blankPolicy = policy => ({...policy, roles:Array.isArray(policy.roles) ? policy.roles : [],
    memberRoles:policy.memberRoles && typeof policy.memberRoles === 'object' ? policy.memberRoles : {},
    disabledMembers:Array.isArray(policy.disabledMembers) ? policy.disabledMembers : [],
    removedMembers:Array.isArray(policy.removedMembers) ? policy.removedMembers : []});

  function mount(container, title, description = '') {
    const view = document.createElement('section');
    view.className = 'imm imm-admin-page';
    view.innerHTML = '<header class="imm-header"><div><h1>' + esc(title) + '</h1>' + (description ? '<p class="imm-admin-subtitle">' + esc(description) + '</p>' : '') + '</div></header>' +
      '<div class="imm-admin-content"><div class="imm-access-feedback" role="alert" hidden><span></span><button class="imm-btn" type="button" data-reload>重新加载</button></div><div class="imm-admin-stage"><div class="imm-empty" role="status">正在读取通讯录和权限…</div></div></div>' +
      '<div class="imm-notice" role="status"></div>';
    container.replaceChildren(view);
    return view;
  }
  function flash(view, text) {
    const slot = view.querySelector('.imm-notice');
    slot.textContent = text;
    clearTimeout(slot.hideTimer);
    slot.hideTimer = setTimeout(() => { slot.textContent = ''; }, 3000);
  }
  function showError(view, text) {
    const box = view.querySelector('.imm-access-feedback');
    box.hidden = !text;
    box.querySelector('span').textContent = text || '';
  }
  function openDialog(view, title, body, submit) {
    const d = document.createElement('dialog');
    const id = 'imm-admin-dialog-' + uid();
    d.className = 'imm-dialog imm-admin-dialog';
    d.setAttribute('aria-labelledby', id);
    d.innerHTML = '<form method="dialog"><div class="imm-dialog-head"><h2 id="' + id + '">' + esc(title) + '</h2><button type="button" class="imm-icon" aria-label="关闭">' + icon('close') + '</button></div>' +
      '<div class="imm-admin-dialog-body">' + body + '</div></form>';
    view.append(d);
    d.querySelector('.imm-icon').onclick = () => d.close();
    d.querySelectorAll('[data-cancel]').forEach(button => { button.onclick = () => d.close(); });
    d.addEventListener('close', () => d.remove(), {once:true});
    d.addEventListener('click', event => { if (event.target === d) d.close(); });
    d.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      const submitButton = d.querySelector('[data-submit]');
      if (!submitButton || submitButton.disabled) return;
      submitButton.disabled = true;
      const error = d.querySelector('[data-dialog-error]');
      if (error) error.textContent = '';
      try { await submit(d); d.close(); }
      catch (e) {
        if (e.status === 409) { d.close(); showError(view, '权限数据已在其他窗口更新，请重新加载后重试。'); }
        else if (error) error.textContent = e.message || '操作失败，请重试。';
        else showError(view, e.message);
        submitButton.disabled = false;
      }
    });
    d.showModal();
    d.querySelector('input:not([type="hidden"]),select,textarea,button[data-submit],[data-download-template],[data-import-select]')?.focus({preventScroll:true});
    return d;
  }
  function nameInitial(name) { return esc([...String(name || '?')][0] || '?'); }
  function avatar(member) {
    return member.avatar ? '<span class="imm-admin-avatar"><img src="' + esc(member.avatar) + '" alt=""></span>' :
      '<span class="imm-admin-avatar imm-admin-avatar-fallback" aria-hidden="true">' + nameInitial(member.name) + '</span>';
  }
  function deptPath(member, directory) {
    const depts = new Map(directory.departments.map(dept => [dept.id, dept]));
    return (member.departmentIds || []).map(id => {
      const path = [], visited = new Set(); let dept = depts.get(id);
      while (dept && !visited.has(dept.id)) { path.unshift(dept.name); visited.add(dept.id); dept = depts.get(dept.parentId); }
      return path.join(' / ');
    }).filter(Boolean).join('、') || '未分配部门';
  }
  function assignedRoles(member, policy) {
    const ids = policy.memberRoles[member.id] || [];
    return (Array.isArray(ids) ? ids : [ids]).map(id => policy.roles.find(role => role.id === id)).filter(Boolean);
  }
  function roleTone(role) {
    if (role?.id === 'role-admin') return 'admin';
    if (role?.id === 'role-creator') return 'creator';
    return 'custom';
  }
  function savePolicy(view, original, next, permission = 'permissions.manage') {
    return IMAccess.persist({...next, revision:original.revision}, permission);
  }
  function activeAccountIds(policy) { return new Set(policy.disabledMembers); }

  function renderAccounts(container) {
    const view = mount(container, '账号管理', '查看成员账号状态，分配角色并控制工作区访问。');
    const stage = view.querySelector('.imm-admin-stage');
    let directory, policy, query = '', departmentFilter = '', departmentOpen = false, departmentQuery = '', roleFilter = '', roleOpen = false, roleQuery = '', page = 1, pageSize = 10, busy = false;
    const owners = () => new Set(policy?.ownerIds || []);
    const directoryMembers = () => directory.members.slice().sort((a,b) => a.name.localeCompare(b.name, 'zh-CN'));
    const members = () => directoryMembers().filter(member => !policy?.removedMembers?.includes(member.id));
    function isInDepartment(member, selectedDepartment) {
      if (!selectedDepartment) return true;
      const departments = new Map(directory.departments.map(dept => [dept.id, dept]));
      return (member.departmentIds || []).some(id => {
        let dept = departments.get(id); const visited = new Set();
        while (dept && !visited.has(dept.id)) {
          if (dept.id === selectedDepartment) return true;
          visited.add(dept.id); dept = departments.get(dept.parentId);
        }
        return false;
      });
    }
    function departmentEntries() {
      return [{id:'', label:'全部部门'}, ...directory.departments.slice().sort((a,b) => deptPath({departmentIds:[a.id]},directory).localeCompare(deptPath({departmentIds:[b.id]},directory),'zh-CN'))
        .map(dept => ({id:String(dept.id), label:deptPath({departmentIds:[dept.id]},directory)}))];
    }
    function selectedDepartmentLabel() {
      return departmentEntries().find(entry => entry.id === departmentFilter)?.label || '全部部门';
    }
    function roleEntries() {
      const entries = policy.roles.slice().sort((a,b) => a.name.localeCompare(b.name,'zh-CN')).map(role => ({id:String(role.id), label:role.name}));
      return [{id:'', label:'全部角色'}, ...entries, {id:'__unassigned__', label:'未分配角色'}];
    }
    function matchesRole(member) {
      if (!roleFilter) return true;
      const roles = assignedRoles(member, policy);
      return roleFilter === '__unassigned__' ? !roles.length : roles.some(role => role.id === roleFilter);
    }
    function selectedRoleLabel() {
      return roleEntries().find(entry => entry.id === roleFilter)?.label || '全部角色';
    }
    function roleMenuMarkup() {
      const term = roleQuery.trim().toLocaleLowerCase().replace(/\s+/g, '');
      const entries = roleEntries().filter(entry => !term || entry.label.toLocaleLowerCase().replace(/\s+/g, '').includes(term));
      const rows = entries.map(entry => '<button type="button" role="option" data-role-select="' + esc(entry.id) + '" aria-selected="' + String(entry.id === roleFilter) + '"><span>' + esc(entry.label) + '</span>' +
        (entry.id === roleFilter ? '<span class="imm-admin-department-check" aria-hidden="true">✓</span>' : '') + '</button>').join('');
      return rows || '<p class="imm-admin-department-no-match" role="status">未找到匹配角色</p>';
    }
    function departmentMenuMarkup() {
      const term = departmentQuery.trim().toLocaleLowerCase().replace(/\s+/g, '');
      const entries = departmentEntries().filter(entry => !term || entry.label.toLocaleLowerCase().replace(/\s+/g, '').includes(term));
      const rows = entries.map(entry => '<button type="button" role="option" data-department-select="' + esc(entry.id) + '" aria-selected="' + String(entry.id === departmentFilter) + '"><span>' + esc(entry.label) + '</span>' +
        (entry.id === departmentFilter ? '<span class="imm-admin-department-check" aria-hidden="true">✓</span>' : '') + '</button>').join('');
      return rows || '<p class="imm-admin-department-no-match" role="status">未找到匹配部门</p>';
    }
    function renderDepartmentMenu() {
      const picker = stage.querySelector('.imm-admin-department-picker');
      const input = picker?.querySelector('[data-department-query]'), menu = picker?.querySelector('[data-department-menu]');
      if (!picker || !input || !menu) return;
      picker.querySelector('.imm-admin-department-control').dataset.selected = String(Boolean(departmentFilter));
      picker.querySelector('.imm-admin-department-control').dataset.queryActive = String(Boolean(departmentQuery));
      input.setAttribute('aria-expanded', String(departmentOpen));
      input.setAttribute('aria-label', '部门：' + selectedDepartmentLabel());
      if (!(document.activeElement === input && departmentQuery)) input.value = departmentOpen && departmentQuery ? departmentQuery : selectedDepartmentLabel();
      menu.hidden = !departmentOpen;
      menu.innerHTML = departmentMenuMarkup();
    }
    function renderRoleMenu() {
      const picker = stage.querySelector('.imm-admin-role-picker');
      const input = picker?.querySelector('[data-role-query]'), menu = picker?.querySelector('[data-role-menu]');
      if (!picker || !input || !menu) return;
      picker.querySelector('.imm-admin-department-control').dataset.selected = String(Boolean(roleFilter));
      picker.querySelector('.imm-admin-department-control').dataset.queryActive = String(Boolean(roleQuery));
      input.setAttribute('aria-expanded', String(roleOpen));
      input.setAttribute('aria-label', '角色类型：' + selectedRoleLabel());
      if (!(document.activeElement === input && roleQuery)) input.value = roleOpen && roleQuery ? roleQuery : selectedRoleLabel();
      menu.hidden = !roleOpen;
      menu.innerHTML = roleMenuMarkup();
    }
    function wouldLockOutSelf(next) {
      const me = directory.members.find(member => member.id === IMAccess.session.profile?.id);
      const hasAccountAccess = value => ['admin.access','account.manage'].some(action => IMCanvasPermissions.memberCan(action,me,directory,value));
      return me && hasAccountAccess(policy) && !hasAccountAccess(next);
    }
    function draw() {
      departmentOpen = false;
      departmentQuery = '';
      roleOpen = false;
      roleQuery = '';
      if (!roleEntries().some(entry => entry.id === roleFilter)) roleFilter = '';
      const disabled = activeAccountIds(policy);
      const all = members().filter(member => {
        const text = [member.name, member.account, member.email, member.mobile, deptPath(member, directory)].join(' ').toLocaleLowerCase();
        return isInDepartment(member, departmentFilter) && matchesRole(member) && text.includes(query.toLocaleLowerCase());
      });
      const pages = Math.max(1, Math.ceil(all.length / pageSize)); page = Math.min(page, pages);
      const rows = all.slice((page - 1) * pageSize, page * pageSize);
      stage.innerHTML = '<div class="imm-admin-toolbar"><div class="imm-admin-primary-actions"><button class="imm-btn primary" type="button" data-add>' + icon('plus') + '添加账号</button>' +
        '<button class="imm-btn" type="button" data-upload>' + icon('upload') + '批量导入</button></div>' +
        '<div class="imm-admin-toolbar-filters"><label class="imm-admin-department-filter"><div class="imm-admin-department-picker"><div class="imm-admin-department-control" data-selected="' + String(Boolean(departmentFilter)) + '" data-query-active="false"><input type="text" data-department-query role="combobox" aria-label="部门：' + esc(selectedDepartmentLabel()) + '" aria-haspopup="dialog" aria-controls="imm-admin-department-menu" aria-expanded="false" autocomplete="off" placeholder="全部部门" value="' + esc(selectedDepartmentLabel()) + '"><button type="button" data-department-open aria-label="展开部门筛选" aria-expanded="false">' + icon('search') + icon('chevron') + '</button>' +
        (departmentFilter ? '<button type="button" class="imm-admin-department-clear" data-department-clear aria-label="清空部门筛选" title="清空部门筛选">' + icon('close') + '</button>' : '') + '</div><div id="imm-admin-department-menu" class="imm-admin-department-menu" data-department-menu role="dialog" aria-label="选择部门" hidden>' + departmentMenuMarkup() + '</div></div></label>' +
        '<label class="imm-admin-role-filter"><div class="imm-admin-department-picker imm-admin-role-picker"><div class="imm-admin-department-control" data-selected="' + String(Boolean(roleFilter)) + '" data-query-active="false"><input type="text" data-role-query role="combobox" aria-label="角色类型：' + esc(selectedRoleLabel()) + '" aria-haspopup="dialog" aria-controls="imm-admin-role-menu" aria-expanded="false" autocomplete="off" placeholder="全部角色" value="' + esc(selectedRoleLabel()) + '"><button type="button" data-role-open aria-label="展开角色类型筛选" aria-expanded="false">' + icon('search') + icon('chevron') + '</button>' +
        (roleFilter ? '<button type="button" class="imm-admin-department-clear" data-role-clear aria-label="清空角色类型筛选" title="清空角色类型筛选">' + icon('close') + '</button>' : '') + '</div><div id="imm-admin-role-menu" class="imm-admin-department-menu" data-role-menu role="dialog" aria-label="选择角色类型" hidden>' + roleMenuMarkup() + '</div></div></label>' +
        '<label class="imm-search imm-admin-search">' + icon('search') + '<input type="search" data-member-search aria-label="搜索成员姓名、域账号、邮箱、手机号或部门" placeholder="姓名、域账号" value="' + esc(query) + '"></label></div></div>' +
        (all.length ? '<div class="imm-table-wrap"><table class="imm-admin-table"><thead><tr><th>成员</th><th>域账号</th><th>邮箱</th><th>所属部门</th><th>角色</th><th>操作</th></tr></thead><tbody>' + rows.map(member => {
          const roleLabels = assignedRoles(member, policy);
          return '<tr><td data-label="成员"><div class="imm-admin-person">' + avatar(member) + '<span><strong>' + esc(member.name) + '</strong></span></div></td>' +
            '<td data-label="域账号" class="imm-data-cell">' + esc(member.account || '—') + '</td>' +
            '<td data-label="邮箱" class="imm-data-cell">' + esc(member.email || '—') + '</td>' +
            '<td data-label="所属部门" class="imm-department-cell" title="' + esc(deptPath(member,directory)) + '">' + esc(deptPath(member,directory)) + '</td>' +
            '<td data-label="角色">' + (roleLabels.length ? roleLabels.map(role => '<span class="imm-role-pill imm-role-pill--' + roleTone(role) + '" title="' + esc(role.name) + '">' + esc(role.name) + '</span>').join(' ') : '<span class="imm-table-muted">未分配</span>') + '</td>' +
            '<td data-label="操作"><div class="imm-row-actions"><button type="button" class="imm-text-action" data-edit="' + esc(member.id) + '">编辑</button>' +
            '<button type="button" class="imm-text-action is-danger" data-remove="' + esc(member.id) + '">移除</button>' + '</div></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="imm-empty imm-admin-empty"><strong>' + (query ? '没有找到匹配成员' : '当前筛选下没有账号') + '</strong><span>' + (query ? '试试姓名、域账号、邮箱或部门的其他关键词。' : '可以调整部门筛选或添加账号。') + '</span></div>') +
        '<footer class="imm-pagination"><span>共 ' + all.length + ' 条</span><button type="button" data-page="prev" aria-label="上一页" ' + (page <= 1 ? 'disabled' : '') + '>' + icon('chevron-left') + '</button><span class="imm-page-number">' + page + ' / ' + pages + '</span><button type="button" data-page="next" aria-label="下一页" ' + (page >= pages ? 'disabled' : '') + '>' + icon('chevron-right') + '</button></footer>';
      stage.querySelector('[data-member-search]').oninput = event => { query = event.target.value.trim(); page = 1; const caret = event.target.selectionStart; draw(); const input = stage.querySelector('[data-member-search]'); input.focus(); input.setSelectionRange(caret,caret); };
      stage.querySelector('[data-department-query]').oninput = event => {
        departmentQuery = event.target.value; departmentOpen = true; renderDepartmentMenu(); event.target.value = departmentQuery;
        event.target.setSelectionRange(departmentQuery.length, departmentQuery.length);
      };
      stage.querySelector('[data-role-query]').oninput = event => {
        roleQuery = event.target.value; roleOpen = true; renderRoleMenu(); event.target.value = roleQuery;
        event.target.setSelectionRange(roleQuery.length, roleQuery.length);
      };
    }
    function editMember(id) {
      const member = directory.members.find(item => item.id === id);
      if (!member) return;
      openDialog(view, '设置账号', '<p class="imm-admin-dialog-note">' + avatar(member) + '<span><strong>' + esc(member.name) + '</strong><small>' + esc(deptPath(member,directory)) + '</small></span></p>' +
        '<fieldset class="imm-role-assignment"><legend>工作区角色</legend>' + (policy.roles.length ? policy.roles.map(role => '<label><input type="radio" name="role" value="' + esc(role.id) + '" ' + (assignedRoles(member,policy).some(item => item.id === role.id) ? 'checked' : '') + '><span>' + esc(role.name) + '</span></label>').join('') : '<p class="imm-field-note">还没有角色，可以先前往“角色权限”创建角色。</p>') + '</fieldset>' +
        '<p class="imm-error" data-dialog-error></p><div class="imm-actions"><button class="imm-btn" type="button" data-cancel>取消</button><button class="imm-btn primary" type="submit" data-submit>保存</button></div>', async d => {
          const next = structuredClone(policy), roleId = d.querySelector('[name="role"]:checked')?.value;
          if (roleId) next.memberRoles[member.id] = [roleId]; else delete next.memberRoles[member.id];
          if (wouldLockOutSelf(next)) throw Error('这项更改会移除你自己的后台管理权限。请先为自己分配另一个管理员角色。');
          try { policy = blankPolicy(await savePolicy(view, policy, next, 'account.manage')); flash(view, '账号角色已更新'); draw(); }
          catch (error) { throw error; }
        });
    }
    function addAccount() {
      const defaultRole = policy.roles.find(role => role.id === 'role-creator' || role.name === '创作者');
      const memberSearch = '<div class="imm-account-member-picker" data-account-member-picker>' +
        '<div class="imm-account-member-control"><input type="search" data-account-member-query role="combobox" aria-autocomplete="list" aria-expanded="false" autocomplete="off" placeholder="搜索用户名称、域账号、邮箱或部门" aria-label="搜索飞书组织成员" aria-controls="imm-account-member-results"><button type="button" class="imm-account-member-clear" data-account-member-clear aria-label="清空成员选择" hidden>×</button></div>' +
        '<div class="imm-account-member-results" id="imm-account-member-results" data-account-member-results role="listbox" aria-label="成员搜索结果" hidden></div></div>' +
        '<input type="hidden" name="member">';
      const dialog = openDialog(view, '添加账号', '<p class="imm-field-note">从已同步的飞书通讯录中搜索成员，并设置角色。已移除的成员会重新加入工作区。</p>' +
        '<div class="imm-field imm-account-member-field"><span>成员</span>' + memberSearch + '</div>' +
        '<fieldset class="imm-role-assignment"><legend>工作区角色</legend>' + (policy.roles.length ? policy.roles.map(role => '<label><input type="radio" name="role" value="' + esc(role.id) + '"' + (defaultRole?.id === role.id ? ' checked' : '') + '><span>' + esc(role.name) + '</span></label>').join('') : '<p class="imm-field-note">还没有角色，可以先添加账号，之后再分配。</p>') + '</fieldset>' +
        '<p class="imm-error" data-dialog-error></p><div class="imm-actions"><button class="imm-btn" type="button" data-cancel>取消</button><button class="imm-btn primary" type="submit" data-submit>添加账号</button></div>', async d => {
          const id = d.querySelector('[name="member"]').value;
          if (!id) throw Error('请选择一个通讯录成员。');
          const next = structuredClone(policy), roleId = d.querySelector('[name="role"]:checked')?.value;
          next.removedMembers = next.removedMembers.filter(memberId => memberId !== id);
          next.disabledMembers = next.disabledMembers.filter(memberId => memberId !== id);
          if (roleId) next.memberRoles[id] = [roleId];
          if (wouldLockOutSelf(next)) throw Error('这项更改会移除你自己的后台管理权限。请先为自己分配另一个管理员角色。');
          policy = blankPolicy(await savePolicy(view, policy, next, 'account.manage'));
          flash(view, '账号已添加并启用'); draw();
        });
      const picker = dialog.querySelector('[data-account-member-picker]');
      const queryInput = picker?.querySelector('[data-account-member-query]');
      const resultList = picker?.querySelector('[data-account-member-results]');
      const hiddenMember = dialog.querySelector('[name="member"]');
      const clearButton = picker?.querySelector('[data-account-member-clear]');
      let selectedLabel = '';
      const searchableMembers = () => directoryMembers();
      const renderResults = () => {
        if (!queryInput || !resultList || hiddenMember.value || !queryInput.value.trim()) {
          if (resultList) { resultList.hidden = true; resultList.innerHTML = ''; }
          queryInput?.setAttribute('aria-expanded', 'false');
          return;
        }
        const term = queryInput.value.trim().toLocaleLowerCase().replace(/\s+/g, '');
        const matches = searchableMembers().filter(member => [member.name, member.account, member.email, member.mobile, deptPath(member, directory)].join(' ').toLocaleLowerCase().replace(/\s+/g, '').includes(term));
        resultList.innerHTML = matches.length ? matches.slice(0, 50).map(member => '<button type="button" class="imm-account-member-option" role="option" data-account-member-choice="' + esc(member.id) + '">' + avatar(member) + '<span class="imm-account-member-identity"><strong>' + esc(member.name) + '</strong><small>' + esc(deptPath(member, directory)) + '</small></span></button>').join('') : '<p class="imm-account-member-no-match" role="status">未找到匹配的成员</p>';
        resultList.hidden = false;
        queryInput.setAttribute('aria-expanded', 'true');
      };
      const resetMember = () => {
        hiddenMember.value = '';
        selectedLabel = '';
        queryInput.value = '';
        picker.dataset.selected = 'false';
        clearButton.hidden = true;
        renderResults();
        queryInput.focus({preventScroll:true});
      };
      queryInput.addEventListener('input', () => {
        if (hiddenMember.value && queryInput.value !== selectedLabel) {
          hiddenMember.value = '';
          selectedLabel = '';
          picker.dataset.selected = 'false';
        }
        clearButton.hidden = !queryInput.value;
        renderResults();
      });
      queryInput.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown' && !resultList.hidden) {
          event.preventDefault();
          resultList.querySelector('[data-account-member-choice]')?.focus();
        } else if (event.key === 'Escape' && !resultList.hidden) {
          event.preventDefault();
          resultList.hidden = true;
          queryInput.setAttribute('aria-expanded', 'false');
        }
      });
      resultList.addEventListener('keydown', event => {
        const options = [...resultList.querySelectorAll('[data-account-member-choice]')];
        const index = options.indexOf(document.activeElement);
        if (event.key === 'Escape') {
          event.preventDefault();
          resultList.hidden = true;
          queryInput.setAttribute('aria-expanded', 'false');
          queryInput.focus({preventScroll:true});
        } else if (options.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
          event.preventDefault();
          options[(index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length].focus();
        }
      });
      clearButton.addEventListener('click', resetMember);
      resultList.addEventListener('click', event => {
        const choice = event.target.closest('[data-account-member-choice]');
        if (!choice) return;
        const member = directoryMembers().find(item => item.id === choice.dataset.accountMemberChoice);
        if (!member) return;
        selectedLabel = member.name + ' · ' + deptPath(member, directory);
        hiddenMember.value = member.id;
        queryInput.value = selectedLabel;
        picker.dataset.selected = 'true';
        clearButton.hidden = false;
        resultList.hidden = true;
        queryInput.setAttribute('aria-expanded', 'false');
        queryInput.focus({preventScroll:true});
      });
    }
    function removeMember(id) {
      
      const member = directoryMembers().find(item => item.id === id);
      if (!member) return;
      openDialog(view, '确认移除「' + esc(member.name) + '」？', '<p class="imm-admin-confirm-copy">移除后，该成员将无法继续使用 IM 画布。</p>' +
        '<p class="imm-error" data-dialog-error></p><div class="imm-actions"><button class="imm-btn" type="button" data-cancel>取消</button><button class="imm-btn danger-solid" type="submit" data-submit>确认移除</button></div>', async () => {
          const next = structuredClone(policy);
          next.removedMembers = [...new Set([...next.removedMembers,id])];
          next.disabledMembers = [...new Set([...next.disabledMembers,id])];
          delete next.memberRoles[id];
          delete next.members[id];
          if (wouldLockOutSelf(next)) throw Error('不能移除当前正在使用的管理员账号。');
          policy = blankPolicy(await savePolicy(view, policy, next, 'account.manage'));
          flash(view, '移除成功'); draw();
        });
    }
    function parseSpreadsheetXml(text) {
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      if (doc.querySelector('parsererror')) {
        const html = new DOMParser().parseFromString(text, 'text/html');
        const htmlRows = [...html.querySelectorAll('table tr')].map(row => [...row.querySelectorAll(':scope > th, :scope > td')].map(cell => cell.textContent.trim())).filter(row => row.some(Boolean));
        if (htmlRows.length) return htmlRows;
        throw Error('Excel 文件内容无法读取，请检查文件后重试。');
      }
      const xmlRows = [...doc.getElementsByTagNameNS('*', 'Row')];
      const rows = (xmlRows.length ? xmlRows : [...doc.getElementsByTagNameNS('*', 'row')])
        .map(row => [...row.children]
          .filter(cell => ['Cell','cell'].includes(cell.localName))
          .map(cell => [...cell.children]
            .filter(node => ['Data','data','t'].includes(node.localName))
            .map(node => node.textContent || '')
            .join('')))
        .filter(row => row.some(Boolean));
      if (rows.length) return rows;
      return [...doc.querySelectorAll('table tr')].map(row => [...row.querySelectorAll(':scope > th, :scope > td')].map(cell => cell.textContent.trim())).filter(row => row.some(Boolean));
    }
    function readZipEntries(buffer) {
      const bytes = new Uint8Array(buffer), view = new DataView(buffer), entries = new Map();
      let end = -1;
      for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 65557); index--) {
        if (view.getUint32(index, true) === 0x06054b50) { end = index; break; }
      }
      if (end < 0) throw Error('Excel 文件格式无法识别，请检查文件后重试。');
      const count = view.getUint16(end + 10, true), centralOffset = view.getUint32(end + 16, true);
      let cursor = centralOffset;
      const decoder = new TextDecoder();
      const decode = async (entry) => {
        const localOffset = entry.localOffset, nameLength = view.getUint16(localOffset + 26, true), extraLength = view.getUint16(localOffset + 28, true);
        const data = bytes.slice(localOffset + 30 + nameLength + extraLength, localOffset + 30 + nameLength + extraLength + entry.compressedSize);
        if (entry.method === 0) return decoder.decode(data);
        if (entry.method !== 8 || typeof DecompressionStream !== 'function') throw Error('当前浏览器无法读取压缩的 Excel 文件，请另存为 .xlsx 后重试。');
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return decoder.decode(await new Response(stream).arrayBuffer());
      };
      for (let index = 0; index < count; index++) {
        if (view.getUint32(cursor, true) !== 0x02014b50) throw Error('Excel 文件格式无法识别，请检查文件后重试。');
        const method = view.getUint16(cursor + 10, true), compressedSize = view.getUint32(cursor + 20, true), nameLength = view.getUint16(cursor + 28, true), extraLength = view.getUint16(cursor + 30, true), commentLength = view.getUint16(cursor + 32, true), localOffset = view.getUint32(cursor + 42, true);
        const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
        entries.set(name, {method, compressedSize, localOffset});
        cursor += 46 + nameLength + extraLength + commentLength;
      }
      return {entries, decode};
    }
    function columnIndex(reference) {
      const match = /^([A-Z]+)/iu.exec(reference || '');
      if (!match) return 0;
      return [...match[1].toUpperCase()].reduce((total, char) => total * 26 + char.charCodeAt(0) - 64, 0) - 1;
    }
    async function parseXlsx(buffer) {
      const zip = readZipEntries(buffer);
      const sharedEntry = zip.entries.get('xl/sharedStrings.xml');
      const sharedDoc = sharedEntry ? new DOMParser().parseFromString(await zip.decode(sharedEntry), 'application/xml') : null;
      const sharedStrings = sharedDoc ? [...sharedDoc.getElementsByTagNameNS('*', 'si')].map(item => [...item.getElementsByTagNameNS('*', 't')].map(node => node.textContent || '').join('')) : [];
      const sheetEntry = zip.entries.get('xl/worksheets/sheet1.xml') || [...zip.entries.entries()].find(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/iu.test(name))?.[1];
      if (!sheetEntry) throw Error('Excel 文件中没有可读取的工作表。');
      const doc = new DOMParser().parseFromString(await zip.decode(sheetEntry), 'application/xml');
      if (doc.querySelector('parsererror')) throw Error('Excel 文件内容无法读取，请检查文件后重试。');
      return [...doc.getElementsByTagNameNS('*', 'row')].map(row => {
        const cells = [];
        row.getElementsByTagNameNS('*', 'c').forEach(cell => {
          const index = columnIndex(cell.getAttribute('r'));
          const type = cell.getAttribute('t'), value = cell.getElementsByTagNameNS('*', 'v')[0]?.textContent || '', inlineValue = cell.getElementsByTagNameNS('*', 't')[0]?.textContent || '';
          cells[index] = type === 's' ? (sharedStrings[Number(value)] || '') : type === 'b' ? (value === '1' ? 'TRUE' : 'FALSE') : type === 'inlineStr' ? inlineValue : value;
        });
        return cells.map(value => value || '');
      }).filter(row => row.some(Boolean));
    }
    async function parseSpreadsheetFile(file) {
      const extension = (file.name.match(/\.([^.]+)$/u)?.[1] || '').toLocaleLowerCase();
      if (extension === 'xlsx') return parseXlsx(await file.arrayBuffer());
      const text = await file.text();
      if (/^\s*</u.test(text)) return parseSpreadsheetXml(text);
      throw Error('Excel 文件内容无法读取，请检查文件后重试。');
    }
    async function importFile(file, sourceDialog = null) {
      const rows = await parseSpreadsheetFile(file);
      if (!rows.length) throw Error('Excel 文件没有可导入的数据。');
      const header = rows[0].map((value, index) => (index === 0 ? value.replace(/^\ufeff/u, '') : value).toLocaleLowerCase());
      const identityHeaders = ['姓名','名称','name','域账号','账号','account','username','邮箱','email'];
      const hasHeader = header.some(value => [...identityHeaders,'角色','role'].includes(value));
      const columns = hasHeader ? {
        memberIndexes:header.map((value, index) => identityHeaders.includes(value) ? index : -1).filter(index => index >= 0),
        role:header.findIndex(value => ['角色','role'].includes(value))
      } : {memberIndexes:[0], role:1};
      if (!columns.memberIndexes.length) throw Error('Excel 表头需包含“姓名”“邮箱”或“账号”列。');
      const data = rows.slice(hasHeader ? 1 : 0), matched = [], skipped = [];
      for (const [index,line] of data.entries()) {
        const identities = columns.memberIndexes.map(column => (line[column] || '').trim().toLocaleLowerCase()).filter(Boolean);
        const roleName = columns.role >= 0 ? (line[columns.role] || '').trim() : '';
        const found = directoryMembers().filter(member => identities.some(identity => member.name.toLocaleLowerCase() === identity || member.account?.toLocaleLowerCase() === identity || member.email?.toLocaleLowerCase() === identity || member.id.toLocaleLowerCase() === identity));
        const role = policy.roles.find(item => item.name.toLocaleLowerCase() === roleName.toLocaleLowerCase());
        if (!identities.length || found.length !== 1 || (roleName && !role)) { skipped.push(index + 1); continue; }
        matched.push({member:found[0],role});
      }
      if (!matched.length) throw Error('没有可导入的成员。请检查成员姓名/邮箱和角色名称。');
      const preview = matched.slice(0,5).map(item => '<li>' + esc(item.member.name) + ' · ' + esc(item.role?.name || '未分配角色') + '</li>').join('');
      sourceDialog?.close();
      openDialog(view, '确认批量导入', '<p class="imm-admin-confirm-copy">识别到 <strong>' + matched.length + '</strong> 个成员' + (skipped.length ? '，' + skipped.length + ' 行无法匹配，将跳过。' : '。') + '</p><ul class="imm-import-preview">' + preview + (matched.length > 5 ? '<li>及其他 ' + (matched.length-5) + ' 位成员</li>' : '') + '</ul><p class="imm-field-note">模板包含姓名、邮箱、账号和角色列，角色可以留空。成员需已存在于同步通讯录中。</p><p class="imm-error" data-dialog-error></p><div class="imm-actions"><button class="imm-btn" type="button" data-cancel>取消</button><button class="imm-btn primary" type="submit" data-submit>导入 ' + matched.length + ' 个账号</button></div>', async () => {
        const next = structuredClone(policy);
        for (const {member,role} of matched) {
          next.removedMembers = next.removedMembers.filter(id => id !== member.id);
          next.disabledMembers = next.disabledMembers.filter(id => id !== member.id);
          if (role) next.memberRoles[member.id] = [role.id];
        }
        if (wouldLockOutSelf(next)) throw Error('导入文件会移除你自己的后台管理权限，请检查角色列后重试。');
        policy = blankPolicy(await savePolicy(view, policy, next, 'account.manage'));
        flash(view, '已导入 ' + matched.length + ' 个账号' + (skipped.length ? '，跳过 ' + skipped.length + ' 行' : ''));
        query = ''; departmentFilter = ''; page = 1; draw();
      });
    }
    function downloadImportTemplate() {
      const content = '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="账号导入"><Table><Row><Cell><Data ss:Type="String">姓名</Data></Cell><Cell><Data ss:Type="String">邮箱</Data></Cell><Cell><Data ss:Type="String">账号</Data></Cell><Cell><Data ss:Type="String">角色</Data></Cell></Row></Table></Worksheet></Workbook>';
      const blob = new Blob([content], {type:'application/vnd.ms-excel;charset=utf-8;'});
      const url = URL.createObjectURL(blob), anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = '账号导入模板.xls';
      anchor.rel = 'noopener';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      flash(view, '导入模板已下载');
    }
    function isSpreadsheetFile(file) {
      return /\.(xlsx|xls)$/iu.test(file?.name || '') || ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel','application/octet-stream'].includes(file?.type);
    }
    function openImportDialog() {
      const d = openDialog(view, '批量导入账号', '<div class="imm-import-summary"><div class="imm-import-summary-copy"><div class="imm-import-summary-icon">' + icon('upload') + '</div><div><strong>请下载并填写模版后上传</strong></div></div><button class="imm-btn imm-import-template-btn" type="button" data-download-template>' + icon('download') + '下载模板</button></div>' +
        '<div class="imm-import-dropzone" data-import-dropzone role="button" tabindex="0" aria-label="请拖动或上传 Excel 文件"><input type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" data-import-file hidden><div class="imm-import-drop-icon">' + icon('upload') + '</div><strong>请拖动或上传 Excel 文件</strong><button class="imm-btn primary" type="button" data-import-select>上传文件</button><small>支持 .xlsx / .xls 格式</small></div>' +
        '<p class="imm-error" data-import-error role="alert"></p><p class="imm-field-note">系统会自动匹配通讯录成员，无法匹配的行将被跳过。</p>', async () => {});
      const input = d.querySelector('[data-import-file]');
      const dropzone = d.querySelector('[data-import-dropzone]');
      const error = d.querySelector('[data-import-error]');
      const selectFile = file => {
        if (!file) return;
        if (!isSpreadsheetFile(file)) { error.textContent = '请选择 Excel 文件（.xlsx 或 .xls）。'; return; }
        error.textContent = '';
        dropzone.classList.add('is-loading');
        dropzone.setAttribute('aria-busy', 'true');
        importFile(file, d).catch(failure => {
          dropzone.classList.remove('is-loading');
          dropzone.removeAttribute('aria-busy');
          error.textContent = failure.message || '文件读取失败，请重试。';
        });
      };
      d.querySelector('[data-download-template]').onclick = downloadImportTemplate;
      d.querySelector('[data-import-select]').onclick = event => { event.stopPropagation(); input.click(); };
      input.onchange = event => { const file = event.target.files?.[0]; event.target.value = ''; selectFile(file); };
      dropzone.addEventListener('click', event => { if (!event.target.closest('button')) input.click(); });
      dropzone.addEventListener('keydown', event => {
        if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest('button')) { event.preventDefault(); input.click(); }
      });
      ['dragenter','dragover'].forEach(type => dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.add('is-dragover'); }));
      dropzone.addEventListener('dragleave', event => { if (!dropzone.contains(event.relatedTarget)) dropzone.classList.remove('is-dragover'); });
      dropzone.addEventListener('drop', event => {
        event.preventDefault();
        dropzone.classList.remove('is-dragover');
        selectFile(event.dataTransfer?.files?.[0]);
      });
      return d;
    }
    stage.addEventListener('click', event => {
      const departmentInput = event.target.closest('[data-department-query]');
      if (departmentInput) {
        if (!departmentOpen) {
          departmentOpen = true; departmentQuery = ''; renderDepartmentMenu();
          requestAnimationFrame(() => departmentInput.select());
        }
        return;
      }
      const roleInput = event.target.closest('[data-role-query]');
      if (roleInput) {
        if (!roleOpen) {
          roleOpen = true; roleQuery = ''; renderRoleMenu();
          requestAnimationFrame(() => roleInput.select());
        }
        return;
      }
      const button = event.target.closest('button'); if (!button || button.disabled) return;
      if (button.hasAttribute('data-department-open')) { departmentOpen = !departmentOpen; departmentQuery = ''; renderDepartmentMenu(); return; }
      if (button.hasAttribute('data-role-open')) { roleOpen = !roleOpen; roleQuery = ''; renderRoleMenu(); return; }
      if (button.hasAttribute('data-department-clear')) {
        departmentFilter = ''; departmentOpen = false; departmentQuery = ''; page = 1; draw(); stage.querySelector('[data-department-query]')?.focus({preventScroll:true}); return;
      }
      if (button.hasAttribute('data-role-clear')) {
        roleFilter = ''; roleOpen = false; roleQuery = ''; page = 1; draw(); stage.querySelector('[data-role-query]')?.focus({preventScroll:true}); return;
      }
      if (button.dataset.departmentSelect !== undefined) {
        departmentFilter = button.dataset.departmentSelect; departmentOpen = false; departmentQuery = ''; page = 1; draw(); stage.querySelector('[data-department-query]')?.focus({preventScroll:true}); return;
      }
      if (button.dataset.roleSelect !== undefined) {
        roleFilter = button.dataset.roleSelect; roleOpen = false; roleQuery = ''; page = 1; draw(); stage.querySelector('[data-role-query]')?.focus({preventScroll:true}); return;
      }
      if (button.hasAttribute('data-add')) return addAccount();
      if (button.hasAttribute('data-upload')) return openImportDialog();
      if (button.dataset.remove) removeMember(button.dataset.remove);
      else if (button.dataset.edit) editMember(button.dataset.edit);
      else if (button.dataset.page) { page += button.dataset.page === 'next' ? 1 : -1; draw(); }
    });
    stage.addEventListener('keydown', event => {
      const departmentInput = event.target.closest('[data-department-query]');
      const roleInput = event.target.closest('[data-role-query]');
      const input = departmentInput || roleInput;
      if (!input) return;
      const isRole = Boolean(roleInput);
      const open = isRole ? roleOpen : departmentOpen;
      const setOpen = value => {
        if (isRole) {
          roleOpen = value;
          if (!value) roleQuery = '';
          renderRoleMenu();
        } else {
          departmentOpen = value;
          if (!value) departmentQuery = '';
          renderDepartmentMenu();
        }
      };
      if (event.key === 'Escape' && open) {
        event.preventDefault(); event.stopPropagation(); setOpen(false); input.focus(); return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); event.stopPropagation();
        if (!open) {
          if (isRole) { roleOpen = true; roleQuery = ''; renderRoleMenu(); }
          else { departmentOpen = true; departmentQuery = ''; renderDepartmentMenu(); }
        }
        const options = [...stage.querySelectorAll(isRole ? '[data-role-select]' : '[data-department-select]')], direction = event.key === 'ArrowDown' ? 1 : -1;
        const current = options.indexOf(document.activeElement), next = current < 0 ? (direction > 0 ? 0 : options.length - 1) : (current + direction + options.length) % options.length;
        options[next]?.focus({preventScroll:true}); return;
      }
      if (event.key !== 'Enter') return;
      event.preventDefault(); event.stopPropagation();
      if (!open) { setOpen(true); return; }
      const queryText = input.value.trim(), options = [...stage.querySelectorAll(isRole ? '[data-role-select]' : '[data-department-select]')];
      if (!queryText) return;
      const exact = options.find(option => option.querySelector('span')?.textContent === queryText);
      (exact || (options.length === 1 ? options[0] : null))?.click();
    });
    view.querySelector('[data-reload]').addEventListener('click', () => load());
    async function load() {
      busy = true; showError(view,'');
      try { const data = await IMAccess.settings(); directory = data.directory; policy = blankPolicy(data.policy); draw(); }
      catch (error) { stage.innerHTML = '<div class="imm-empty"><strong>无法读取账号信息</strong><span>' + esc(error.message) + '</span><button class="imm-btn" type="button" data-retry>重新加载</button></div>'; }
      finally { busy = false; }
    }
    const closeFilterOutside = event => {
      if (departmentOpen && !event.target.closest?.('.imm-admin-department-filter .imm-admin-department-picker')) {
        departmentOpen = false; departmentQuery = ''; renderDepartmentMenu();
      }
      if (roleOpen && !event.target.closest?.('.imm-admin-role-picker')) {
        roleOpen = false; roleQuery = ''; renderRoleMenu();
      }
    };
    document.addEventListener('pointerdown', closeFilterOutside, true);
    stage.addEventListener('click', event => { if (event.target.closest('[data-retry]')) load(); });
    load();
    return () => { document.removeEventListener('pointerdown', closeFilterOutside, true); view.remove(); };
  }

  function renderRoles(container) {
    const view = mount(container, '权限管理');
    const stage = view.querySelector('.imm-admin-stage');
    let directory, original, draft, selectedId = '', busy = false, editingPermissions = false;
    function selectedRole() { return draft?.roles.find(role => role.id === selectedId) || draft?.roles[0] || null; }
    function dirty() { return JSON.stringify({roles:original.roles,memberRoles:original.memberRoles}) !== JSON.stringify({roles:draft.roles,memberRoles:draft.memberRoles}); }
    function setRoleIds(memberId, ids) {
      const unique = [...new Set(ids)];
      if (unique.length) draft.memberRoles[memberId] = unique; else delete draft.memberRoles[memberId];
    }
    function roleMembers(roleId) { return directory.members.filter(member => (draft.memberRoles[member.id] || []).includes(roleId)); }
    function roleAssignedToSelf() {
      const me = directory.members.find(member => member.id === IMAccess.session.profile?.id);
      return me && IMCanvasPermissions.memberCan('permissions.manage', me, directory, original) && !IMCanvasPermissions.memberCan('permissions.manage', me, directory, draft);
    }
    function draw() {
      const role = selectedRole();
      selectedId = role?.id || '';
      stage.innerHTML = '<div class="imm-role-layout"><aside class="imm-role-sidebar"><div class="imm-role-sidebar-head"><div><h2>角色</h2></div><button class="imm-btn" type="button" data-new-role' + (editingPermissions || busy ? ' disabled' : '') + '>' + icon('plus') + '新增角色</button></div>' +
        (draft.roles.length ? '<div class="imm-role-index">' + draft.roles.map(item => '<div class="imm-role-entry' + (item.id === selectedId ? ' is-selected' : '') + '"><button type="button" class="imm-role-select" data-select-role="' + esc(item.id) + '" aria-current="' + (item.id === selectedId) + '"' + (busy ? ' disabled' : '') + '><strong>' + esc(item.name) + '</strong></button><div class="imm-role-entry-actions"><button type="button" data-rename="' + esc(item.id) + '" aria-label="编辑' + esc(item.name) + '角色" title="编辑角色"' + (editingPermissions || busy ? ' disabled' : '') + '>' + icon('edit') + '</button><button type="button" data-delete="' + esc(item.id) + '" aria-label="删除' + esc(item.name) + '角色" title="删除角色"' + (editingPermissions || busy ? ' disabled' : '') + '>' + icon('remove') + '</button></div></div>').join('') + '</div>' : '<div class="imm-role-index-empty">尚未创建角色</div>') + '</aside>' +
        '<section class="imm-role-main">' + (role ? '<header class="imm-role-heading"><div><h2>角色权限</h2></div><div class="imm-role-heading-actions">' +
          (editingPermissions ? '<button class="imm-btn" type="button" data-cancel-permissions' + (busy ? ' disabled' : '') + '>取消</button>' : '<button class="imm-btn" type="button" data-edit-permissions' + (busy ? ' disabled' : '') + '>编辑</button>') +
          '<button class="imm-btn primary" type="button" data-save-permissions' + (!editingPermissions || !dirty() || busy ? ' disabled' : '') + '>' + (busy ? '保存中…' : '保存') + '</button></div></header>' +
          '<div class="imm-permission-groups">' + actionGroups.map(group => '<section class="imm-permission-group"><header><h3>' + esc(group.title) + '</h3><span>已启用 ' + group.items.filter(([, , keys]) => role.permissions.includes('admin.access') || keys.every(key => role.permissions.includes(key))).length + ' / ' + group.items.length + '</span></header><div>' + group.items.map(([key,label,keys]) => '<label class="imm-permission-toggle' + (!editingPermissions ? ' is-readonly' : '') + '"><span><strong>' + esc(label) + '</strong></span><input type="checkbox" data-permission="' + esc(key) + '" ' + (role.permissions.includes('admin.access') || keys.every(action => role.permissions.includes(action)) ? 'checked' : '') + (!editingPermissions || busy ? ' disabled' : '') + '><i aria-hidden="true"></i></label>').join('') + '</div></section>').join('') + '</div>' : '<div class="imm-role-blank"><div class="imm-role-blank-icon">' + icon('people') + '</div><h2>先创建一个角色</h2><p>添加角色后，可以在这里配置功能权限并分配成员。</p><button class="imm-btn primary" type="button" data-new-role' + (editingPermissions || busy ? ' disabled' : '') + '>' + icon('plus') + '新增角色</button></div>') + '</section></div>';
    }
    function makeRole(name, description) { return {id:'role-' + uid(), name:name.trim(), description:description.trim(), permissions:[]}; }
    function createRole() {
      openDialog(view, '新增角色', '<label class="imm-field">角色名称<input name="name" maxlength="40" required placeholder="例如：区域培训师"></label><label class="imm-field">角色说明<textarea name="description" maxlength="160" rows="3" placeholder="说明这个角色适合谁，以及能做什么"></textarea></label><p class="imm-error" data-dialog-error></p><div class="imm-actions"><button class="imm-btn" type="button" data-cancel>取消</button><button class="imm-btn primary" type="submit" data-submit>创建角色</button></div>', async d => {
        const name = d.querySelector('[name="name"]').value.trim(), description = d.querySelector('[name="description"]').value.trim();
        if (!name) throw Error('请输入角色名称。');
        if (draft.roles.some(role => role.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw Error('已存在同名角色，请换一个名称。');
        const item = makeRole(name,description); draft.roles.push(item); selectedId = item.id; draw();
        await save(true);
      });
    }
    function renameRole(id) {
      const role = draft.roles.find(item => item.id === id); if (!role) return;
      openDialog(view, '编辑角色', '<label class="imm-field">角色名称<input name="name" maxlength="40" required value="' + esc(role.name) + '"></label><label class="imm-field">角色说明<textarea name="description" maxlength="160" rows="3">' + esc(role.description) + '</textarea></label><p class="imm-error" data-dialog-error></p><div class="imm-actions"><button class="imm-btn" type="button" data-cancel>取消</button><button class="imm-btn primary" type="submit" data-submit>保存</button></div>', async d => {
        const name = d.querySelector('[name="name"]').value.trim();
        if (!name) throw Error('请输入角色名称。');
        if (draft.roles.some(item => item.id !== id && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw Error('已存在同名角色，请换一个名称。');
        role.name = name; role.description = d.querySelector('[name="description"]').value.trim(); draw(); await save(true);
      });
    }
    function deleteRole(id) {
      const role = draft.roles.find(item => item.id === id); if (!role) return;
      const count = roleMembers(id).length;
      openDialog(view, '删除角色', '<p class="imm-admin-confirm-copy">确认删除角色 <strong>' + esc(role.name) + '</strong>？' + (count ? '该角色当前分配给 ' + count + ' 位成员，删除后会一并移除他们的此角色分配。' : '删除后无法恢复。') + '</p><p class="imm-error" data-dialog-error></p><div class="imm-actions"><button class="imm-btn" type="button" data-cancel>取消</button><button class="imm-btn danger-solid" type="submit" data-submit>删除角色</button></div>', async () => {
        draft.roles = draft.roles.filter(item => item.id !== id);
        for (const [memberId,ids] of Object.entries(draft.memberRoles)) setRoleIds(memberId, ids.filter(roleId => roleId !== id));
        selectedId = draft.roles[0]?.id || ''; draw(); await save(true);
      });
    }
    async function save(throwOnError = false, preserveDraftOnError = false) {
      if (!dirty() || busy) return true;
      if (roleAssignedToSelf()) {
        const error = new Error('这项更改会移除你自己的权限管理权限。请先给自己分配另一个管理员角色。');
        showError(view,error.message);
        if (!preserveDraftOnError) { draft = structuredClone(original); draw(); }
        if (throwOnError) throw error;
        return false;
      }
      busy = true; showError(view,''); draw();
      try {
        const saved = blankPolicy(await savePolicy(view, original, draft)); original = structuredClone(saved); draft = structuredClone(saved);
        flash(view, '角色已保存');
        return true;
      } catch (error) {
        showError(view,error.status === 409 ? '权限已在其他窗口更新，请重新加载后再试。' : error.message);
        if (!preserveDraftOnError) draft = structuredClone(original);
        if (throwOnError) throw error;
        return false;
      } finally { busy = false; draw(); }
    }
    stage.addEventListener('click', event => {
      const button = event.target.closest('button'); if (!button || button.disabled) return;
      if (button.hasAttribute('data-new-role')) createRole();
      else if (button.dataset.selectRole) { selectedId = button.dataset.selectRole; draw(); }
      else if (button.hasAttribute('data-edit-permissions')) { editingPermissions = true; draw(); stage.querySelector('[data-permission]')?.focus({preventScroll:true}); }
      else if (button.hasAttribute('data-cancel-permissions')) { draft = structuredClone(original); editingPermissions = false; showError(view,''); draw(); stage.querySelector('[data-edit-permissions]')?.focus({preventScroll:true}); }
      else if (button.hasAttribute('data-save-permissions')) savePermissions();
      else if (button.dataset.rename) renameRole(button.dataset.rename);
      else if (button.dataset.delete) deleteRole(button.dataset.delete);
    });
    stage.addEventListener('change', event => {
      if (!event.target.matches('[data-permission]')) return;
      const role = selectedRole(); if (!role) return;
      const key = event.target.dataset.permission;
      const permission = actionGroups.flatMap(group => group.items).find(item => item[0] === key);
      if (!permission) return;
      if (role.permissions.includes('admin.access')) role.permissions = [...new Set([...role.permissions.filter(item => item !== 'admin.access'), ...rolePermissionKeys])];
      const keys = permission[2];
      role.permissions = event.target.checked ? [...new Set([...role.permissions,...keys])] : role.permissions.filter(item => !keys.includes(item));
      draw();
      [...stage.querySelectorAll('[data-permission]')].find(input => input.dataset.permission === key)?.focus({preventScroll:true});
    });
    async function savePermissions() {
      if (!editingPermissions || !dirty() || busy) return;
      const saved = await save(false, true);
      if (saved) { editingPermissions = false; flash(view, '角色权限已保存'); draw(); stage.querySelector('[data-edit-permissions]')?.focus({preventScroll:true}); }
    }
    view.querySelector('[data-reload]').onclick = () => load();
    async function load() {
      showError(view,'');
      try { const data = await IMAccess.settings(); directory = data.directory; original = blankPolicy(data.policy); draft = structuredClone(original); selectedId = draft.roles[0]?.id || ''; draw(); }
      catch (error) { stage.innerHTML = '<div class="imm-empty"><strong>无法读取角色权限</strong><span>' + esc(error.message) + '</span><button class="imm-btn" type="button" data-retry>重新加载</button></div>'; }
    }
    stage.addEventListener('click', event => { if (event.target.closest('[data-retry]')) load(); });
    load();
    return () => view.remove();
  }

  function renderAudit(container) {
    const view = mount(container, '管理记录');
    const stage = view.querySelector('.imm-admin-stage');
    let category = 'all';
    let query = '';
    let startDate = '';
    let endDate = '';
    const categories = [
      ['all', '全部类别'],
      ['account', '账号管理'],
      ['role', '权限管理'],
      ['project', '项目管理']
    ];
    function draw() {
      stage.innerHTML = '<div class="imm-audit-intro"><p>你做过的操作，以及别人对你名下用户、你的分组和项目做的操作。密码、密钥这类内容只记「改过」，不记具体值。</p><button class="imm-btn imm-audit-refresh" type="button" data-audit-refresh>' + icon('refresh') + '<span>刷新</span></button></div>' +
        '<div class="imm-admin-toolbar imm-audit-toolbar" role="search"><div class="imm-audit-filters">' +
          '<label class="imm-audit-select"><span class="imm-sr-only">记录类别</span><select data-audit-category aria-label="记录类别">' + categories.map(([value, label]) => '<option value="' + value + '"' + (category === value ? ' selected' : '') + '>' + label + '</option>').join('') + '</select></label>' +
          '<div class="imm-audit-search"><label><span class="imm-sr-only">搜索管理记录</span><input type="search" data-audit-query value="' + esc(query) + '" placeholder="搜对象、操作人、改动内容" aria-label="搜索对象、操作人、改动内容"></label><button type="button" data-audit-search aria-label="搜索">' + icon('search') + '</button></div>' +
          '<div class="imm-audit-date-range"><label><span class="imm-sr-only">开始日期</span><input type="text" data-audit-start value="' + esc(startDate) + '" placeholder="开始日期" inputmode="numeric" aria-label="开始日期"></label><span aria-hidden="true">→</span><label><span class="imm-sr-only">结束日期</span><input type="text" data-audit-end value="' + esc(endDate) + '" placeholder="结束日期" inputmode="numeric" aria-label="结束日期"></label><span class="imm-audit-calendar" aria-hidden="true">' + icon('calendar') + '</span></div>' +
        '</div></div>' +
        '<div class="imm-audit-table-wrap"><table class="imm-audit-table"><thead><tr><th scope="col">时间</th><th scope="col">类别</th><th scope="col">做了什么</th><th scope="col">操作人</th><th scope="col">改动</th></tr></thead><tbody><tr><td colspan="5"><div class="imm-audit-empty" role="status">' + icon('inbox') + '<span>还没有记录</span></div></td></tr></tbody></table></div>' +
        '<div class="imm-audit-footer" aria-hidden="true"></div>';
    }
    stage.addEventListener('click', event => {
      const refresh = event.target.closest('[data-audit-refresh]');
      if (refresh) { draw(); flash(view, '已刷新'); return; }
      if (event.target.closest('[data-audit-search]')) {
        query = stage.querySelector('[data-audit-query]')?.value.trim() || '';
        draw();
      }
    });
    stage.addEventListener('change', event => {
      if (event.target.matches('[data-audit-category]')) category = event.target.value;
      if (event.target.matches('[data-audit-start]')) startDate = event.target.value;
      if (event.target.matches('[data-audit-end]')) endDate = event.target.value;
    });
    draw();
    return () => view.remove();
  }
  window.IMAdminPages = Object.freeze({renderAccounts, renderUsage:window.IMAdminUsage.render, renderRoles, renderAudit});
})();
