(function start() {
  'use strict';
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
    return;
  }

  const viewKey = 'im.canvas.view';
  const sidebarKey = 'im.canvas.sidebar';
  const samples = [
    { id: 'cv1', characterType:'real', cover: '54082.png', title: '智己 LS8 · 产品视觉探索', date: '2026-11-26', image: 'assets/covers-real/ls8-hero.jpg' },
    { id: 'cv2', cover: '595ae.png', title: 'LS8 城市出行创意', date: '2026-11-25', image: 'assets/covers-real/ls8-side.jpg' },
    { id: 'cv3', cover: '791c2.png', title: '智己 LS9 · 旗舰氛围', date: '2026-11-25', image: 'assets/covers-real/ls9-hero.jpg' },
    { id: 'cv4', cover: '24722.png', title: '春日试驾灵感', date: '2026-11-22', image: 'assets/covers-real/ls8-exterior.jpg' },
    { id: 'cv5', cover: '651d7.png', title: 'LS8 内饰细节', date: '2026-11-20', image: 'assets/covers-real/ls8-interior.jpg' },
    { id: 'cv6', cover: 'a6893.png', title: '数字人卖车创意', date: '2026-11-20', image: 'assets/covers-real/portrait/anchor-wang-blue.jpg' },
    { id: 'cv7', cover: '6f9b6.png', title: '新车发布视觉草稿', date: '2026-11-19', image: 'assets/covers-real/ls9-interior.jpg' }
  ];
  const content = document.querySelector('#im-content');
  const adminNavigation = document.querySelector('#im-admin-nav');
  const adminTopbar = document.querySelector('#im-admin-topbar');
  const workspaceNavigation = document.querySelector('#im-workspace-nav');
  const brand = document.querySelector('.im-brand');
  const brandTitle = brand.querySelector('span:last-child');
  const links = new Map([...document.querySelectorAll('[data-route]')].map(link => [link.dataset.route, link]));
  const adminLinks = [...adminNavigation.querySelectorAll('[data-route]')];
  let legacyPeopleRoute = '';
  const pages = {
    projects: showProjects,
    'image-creation': () => showCreationStudio('image'),
    'video-creation': () => showCreationStudio('video'),
    'batch-covers': () => IMCoverStudio.render(content, { toast }),
    'project-library': () => IMProjectLibrary.render(content, { readProjects, editorURL }),
    library: () => IMLibrary.render(content, { initialPeople: legacyPeopleRoute === 'people', canManage: false }),
    'prompt-library': () => IMPromptLibrary.render(content, {
      toast, readProjects,
      onCreate: IMManagement.can('canvas.create') ? () => showDialog('create', null, document.activeElement) : undefined
    }),
    'my-people': () => IMManagement.renderMyPeople(content),
    people: () => IMManagement.renderPublicPeople(content),
    'admin-library': options => IMManagement.renderPublicAdmin(content, { initialPeople: legacyPeopleRoute === 'admin-people', initialStatus: options.status }),
    'admin-people': () => IMManagement.renderPeople(content, '数字人管理'),
    accounts: () => IMAdminPages.renderAccounts(content),
    overview: () => IMAdminOverview.render(content),
    usage: options => IMAdminUsage.render(content, options),
    announcements: () => IMAdminOperations.renderAnnouncements(content),
    feedback: options => IMAdminOperations.renderFeedback(content, options),
    fallback: () => IMAdminRecovery.renderFallback(content),
    recovery: options => IMAdminRecovery.renderRecovery(content, options),
    roles: () => IMAdminPages.renderRoles(content),
    audit: () => IMAdminPages.renderAudit(content)
  };
  const dialog = document.querySelector('#im-project-dialog');
  const nameField = document.querySelector('#im-project-name');
  const characterTypeField = document.querySelector('#im-character-type');
  const characterTypeInputs = [...dialog.querySelectorAll('[name="characterType"]')];
  const dialogError = document.querySelector('#im-form-error');
  const submitButton = document.querySelector('#im-dialog-submit');
  const shell = document.querySelector('.im-shell');
  const sidebarToggle = document.querySelector('.im-sidebar-toggle');
  const mobileLayout = window.matchMedia('(max-width: 760px)');
  const mobileToggle = document.querySelector('#im-mobile-menu');
  const scrim = document.querySelector('#im-scrim');
  let sessionReady = false;
  let displayedAccount;
  let displayedGrants = '';

  let active = '';
  let cleanup;
  let toastTimer;
  let openMenu;
  let dialogAction;
  let editingId;
  let returnFocus;
  let query = '';
  let invitedProjects = [];
  let view = preference(viewKey, 'grid') === 'list' ? 'list' : 'grid';
  let sidebarCollapsed = preference(sidebarKey, 'expanded') === 'collapsed';

  function preference(key, fallback) {
    try { return localStorage.getItem(key) || fallback; }
    catch { return fallback; }
  }
  function setPreference(key, value) {
    try { localStorage.setItem(key, value); }
    catch { /* Layout preferences are optional. */ }
  }
  function readProjects() {
    const projectKey = IMCanvasProjectFiles.projectListKey();
    const stored = localStorage.getItem(projectKey);
    if (stored === null) {
      const initialProjects = IMManagement.session.mode === 'local' ? samples : [];
      localStorage.setItem(projectKey, JSON.stringify(initialProjects));
      return initialProjects.slice();
    }
    const items = JSON.parse(stored);
    if (!Array.isArray(items) || items.some(item => !item || typeof item.id !== 'string' || typeof item.title !== 'string')) {
      throw new Error('项目列表数据异常');
    }
    return items;
  }
  function editorURL(project) {
    const params = new URLSearchParams(project.shareId ? {share:project.shareId} : {
      project:project.id, title:project.title, characterType:project.characterType || ''
    });
    return 'im-canvas-editor.html?' + params.toString();
  }
  function today(now) {
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  }
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const use = document.createElementNS(ns, 'use');
    svg.setAttribute('class', 'im-icon');
    svg.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', '#ic-' + name);
    svg.append(use);
    return svg;
  }
  function toast(message) {
    const node = document.querySelector('#im-toast');
    clearTimeout(toastTimer);
    node.textContent = message;
    node.hidden = false;
    toastTimer = setTimeout(() => { node.hidden = true; }, 3000);
  }
  function syncSidebar() {
    const collapsed = !mobileLayout.matches && sidebarCollapsed;
    shell.classList.toggle('sidebar-collapsed', collapsed);
    const expanded = mobileLayout.matches ? shell.classList.contains('nav-open') : !collapsed;
    sidebarToggle.setAttribute('aria-expanded', String(expanded));
    sidebarToggle.title = expanded ? '收起侧边栏' : '展开侧边栏';
    sidebarToggle.setAttribute('aria-label', sidebarToggle.title);
  }
  function showNavigation(open) {
    shell.classList.toggle('nav-open', open);
    scrim.hidden = !open;
    mobileToggle.setAttribute('aria-expanded', String(open));
    mobileToggle.setAttribute('aria-label', open ? '关闭导航' : '打开导航');
    syncSidebar();
    if (open) document.querySelector('[data-route][aria-current="page"]')?.focus();
  }
  function syncPermissions() {
    const create = IMManagement.can('canvas.create');
    const firstAdminRoute = IMAccess.firstAdminRoute();
    const adminPage = adminLinks.includes(links.get(active));
    document.querySelectorAll('[data-create]').forEach(button => {
      button.hidden = !create || adminPage;
    });
    workspaceNavigation.querySelectorAll('[data-route]').forEach(link => {
      link.hidden = !IMAccess.canOpenWorkspaceRoute(link.dataset.route);
    });
    workspaceNavigation.querySelectorAll('.im-nav-group').forEach(group => {
      group.hidden = !group.querySelector('a:not([hidden])');
    });
    adminLinks.forEach(link => { link.hidden = !IMAccess.canOpenAdminRoute(link.dataset.route); });
    for (const group of adminNavigation.querySelectorAll('.im-admin-group')) {
      group.hidden = !group.querySelector('a:not([hidden])');
    }
    adminNavigation.hidden = !adminPage || !firstAdminRoute;
    workspaceNavigation.hidden = adminPage;

    shell.classList.toggle('admin-mode', adminPage && Boolean(firstAdminRoute));
    IMHomeAccount.render({
      profile: IMManagement.profile, workspaceHref: adminPage ? '#projects' : null,
      adminHref: firstAdminRoute && !adminPage ? '#' + firstAdminRoute : null,
      onLogout: IMManagement.session.mode === 'feishu' ? logout : null,
      projectsPage: active === 'projects',
      readProjects, toast
    });
    if (adminPage && !IMAccess.canOpenAdminRoute(active)) location.replace('#projects');
    if (!adminPage && !IMAccess.canOpenWorkspaceRoute(active)) location.replace('#projects');
    if (!create && dialog.open && dialogAction === 'create') dialog.close();
  }
  function route() {
    if (!sessionReady) return;
    if (!IMManagement.session?.authenticated) { showSignIn(); return; }
    const [requested, search] = location.hash.slice(1).split('?');
    const options = Object.fromEntries(new URLSearchParams(search));
    legacyPeopleRoute = ['my-people', 'people', 'admin-people'].includes(requested) ? requested : '';
    const aliases = { 'my-people': 'project-library', people: 'library', 'admin-people': 'admin-library', admin: IMAccess.firstAdminRoute(), permissions: 'roles' };
    let page = aliases[requested] || requested || 'projects';
    if (!links.has(page) || (adminLinks.includes(links.get(page)) && !IMAccess.canOpenAdminRoute(page)) ||
        (!adminLinks.includes(links.get(page)) && !IMAccess.canOpenWorkspaceRoute(page))) page = 'projects';
    if (requested && page !== requested) history.replaceState(null, '', '#' + page);
    closeMenu();
    if (dialog.open) dialog.close();
    showNavigation(false);
    if (typeof cleanup === 'function') cleanup();
    content.replaceChildren();
    active = page;
    const adminPage = adminLinks.includes(links.get(page));
    const brandLabel = adminPage ? '管理后台' : 'IM 画布';
    brandTitle.textContent = brandLabel;
    brand.setAttribute('aria-label', brandLabel);
    brand.href = adminPage ? '#' + IMAccess.firstAdminRoute() : '#projects';
    shell.classList.toggle('admin-mode', adminPage);
    adminTopbar.hidden = !adminPage;
    document.title = links.get(page).textContent.trim() + ' · IM 画布';
    links.forEach((link, key) => {
      if (key === page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    cleanup = pages[page](options);
    const title = content.querySelector('h1');
    const studioTitle = content.querySelector('[data-studio-mobile-menu]');
    if (adminPage) {
      const breadcrumb = adminTopbar.querySelector('.im-admin-breadcrumb');
      breadcrumb.prepend(mobileToggle);
      breadcrumb.querySelector('h1').textContent = links.get(page).textContent.trim();
      title?.remove();
    } else if (studioTitle) {
      studioTitle.before(mobileToggle);
    } else if (title) {
      const row = el('div', 'im-page-title');
      title.before(row);
      row.append(mobileToggle, title);
    }
    syncPermissions();
  }
  function showCreationStudio(kind) {
    return IMCreationStudio.render(content, { kind, readProjects, toast, generate: input => IMCreationPreview.generate(input, toast) });
  }
  function showSignIn() {
    if (typeof cleanup === 'function') cleanup();
    cleanup = undefined;
    active = '';
    adminTopbar.hidden = true;
    shell.classList.remove('admin-mode');
    closeMenu();
    if (dialog.open) dialog.close();
    showNavigation(false);
    const session = IMManagement.session;
    const section = el('section', 'im-sign-in');
    section.append(el('h1', '', 'IM 画布'));
    if (session.loginUrl && !session.error) {
      section.append(el('p', '', '使用飞书账号登录团队工作空间。'));
      const link = el('a', 'im-primary', '使用飞书登录');
      const url = new URL(session.loginUrl, location.href);
      url.searchParams.set('returnTo', location.pathname + location.search + location.hash);
      link.href = url.href;
      section.append(link);
    } else {
      section.append(el('p', '', session.error || '无法读取登录状态。'));
      const retry = el('button', 'im-neutral', '重新连接');
      retry.type = 'button';
      retry.onclick = () => { retry.disabled = true; startSession(true); };
      section.append(retry);
    }
    document.title = '登录 · IM 画布';
    content.replaceChildren(section);
  }
  function refreshAccess() {
    if (!sessionReady) return;
    const session = IMManagement.session;
    const profile = IMManagement.profile;
    shell.classList.toggle('session-only', !profile);
    if (!profile) {
      displayedAccount = undefined;
      displayedGrants = '';
      IMHomeAccount.render({ profile: null });
      showSignIn();
      return;
    }
    const account = session.mode + '/' + profile.id;
    if (displayedAccount !== account) {
      query = '';
      active = '';
      displayedAccount = account;
    }
    const grants = [...session.effectivePermissions].sort().join(',');
    const overviewChanged = active === 'overview' && grants !== displayedGrants;
    displayedGrants = grants;
    if (!active || overviewChanged) route();
    else syncPermissions();
  }
  async function startSession(force = false) {
    await IMManagement.initialize({ force });
    sessionReady = true;
    refreshAccess();
  }
  async function logout() {
    try {
      const reply = await fetch('auth/feishu/logout', { method: 'POST', credentials: 'same-origin' });
      if (!reply.ok) throw new Error();
      await startSession(true);
    } catch { toast('退出失败，请重试。'); }
  }
  function showProjects() {
    content.append(document.querySelector('#im-projects-template').content.cloneNode(true));
    document.querySelector('#im-search').value = query;
    invitedProjects = [];
    renderProjects();
    if (location.protocol === 'file:') return;
    let activeRequest = 0;
    async function fetchInvitations() {
      const token = ++activeRequest;
      try {
        const data = await workspaceShares('');
        if (token !== activeRequest) return;
        invitedProjects = data.shares.map(item => ({id:item.projectId, title:item.title, shareId:item.id, role:item.role}));
        renderProjects();
      } catch (error) { if (token === activeRequest) toast(error.message); }
    }
    fetchInvitations();
    window.addEventListener('focus',fetchInvitations);
    return () => { ++activeRequest; window.removeEventListener('focus',fetchInvitations); };
  }
  async function workspaceShares(path, method = 'GET', body) {
    const res = await fetch('api/canvas-shares'+path, {method,credentials:'same-origin',cache:'no-store',
      ...(body && {headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
    const data = await res.json();
    if (!res.ok) throw Object.assign(Error(data.error || '共享画布读取失败，请重试。'),{status:res.status});
    return data;
  }
  function projectCard(project) {
    const article = el('article', 'im-card');
    const link = el('a', 'im-card-link');
    link.href = editorURL(project);
    link.setAttribute('aria-label', '打开画布：' + project.title);
    const cover = el('div', 'im-card-cover');
    if (project.image) {
      const img = el('img');
      const sample = samples.find(item => item.id === project.id && item.image === project.image);
      img.src = sample ? 'assets/workspace/' + sample.cover : project.image;
      img.alt = '';
      img.loading = 'lazy';
      cover.append(img);
    } else {
      cover.classList.add('im-blank-cover');
      cover.append(icon('canvas'));
    }
    const information = el('div', 'im-card-info');
    const heading = el('h3', '', project.title);
    heading.title = project.title;
    const date = el('time');
    date.dateTime = project.date || '';
    date.append('编辑于 ' + (project.date || '').replaceAll('-', '.'));
    if (project.shareId) date.textContent = '与我共享 · ' + ({owner:'所有者',manage:'可管理',edit:'可编辑',read:'可阅读'})[project.role];
    information.append(heading, date);
    link.append(cover, information);
    const more = el('button', 'im-icon-btn im-card-more');
    more.type = 'button';
    more.dataset.menu = project.id;
    more.setAttribute('aria-label', '更多操作：' + project.title);
    more.setAttribute('aria-haspopup', 'true');
    more.setAttribute('aria-expanded', 'false');
    const menuIcon = el('img');
    menuIcon.src = 'assets/workspace/5bf48.svg';
    menuIcon.alt = '';
    more.append(menuIcon);
    article.append(link);
    if (!project.shareId) article.append(more);
    return article;
  }
  function renderProjects() {
    const grid = document.querySelector('#im-project-grid');
    if (!grid) return;
    closeMenu();
    grid.replaceChildren();
    grid.classList.toggle('list', view === 'list');
    document.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
    let projects;
    try { projects = readProjects(); }
    catch {
      grid.append(el('p', 'im-empty', '无法读取项目，请检查浏览器是否允许本地存储。'));
      return;
    }
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const visible = [...projects,...invitedProjects].filter(item => item.title.toLocaleLowerCase().includes(normalizedQuery));
    visible.sort((a,b) => String(b.updatedAt || b.date).localeCompare(String(a.updatedAt || a.date)));
    document.querySelector('#im-count').textContent = visible.length + ' 个项目';
    if (visible.length) grid.append(...visible.map(projectCard));
    else {
      const empty = el('div', 'im-empty');
      empty.append(icon(normalizedQuery ? 'search' : 'canvas'), el('p', '', normalizedQuery ? '没有找到匹配的画布项目' : '还没有画布项目'));
      if (!normalizedQuery && IMManagement.can('canvas.create')) {
        const create = el('button', 'im-neutral', '新建画布');
        create.type = 'button';
        create.dataset.create = '';
        empty.append(create);
      }
      grid.append(empty);
    }
  }
  function closeMenu(restoreFocus = false) {
    if (!openMenu) return;
    const { panel, trigger } = openMenu;
    panel.remove();
    trigger.parentElement?.classList.remove('menu-open');
    trigger.setAttribute('aria-expanded', 'false');
    openMenu = null;
    if (restoreFocus) trigger.focus();
  }
  function toggleMenu(trigger) {
    const wasOpen = openMenu?.trigger === trigger;
    closeMenu();
    if (wasOpen) return;
    const panel = el('div', 'im-project-menu');
    panel.setAttribute('role', 'menu');
    for (const [action, label] of [['edit', '编辑画布'], ['delete', '删除画布']]) {
      const button = el('button');
      button.type = 'button';
      button.setAttribute('role', 'menuitem');
      button.dataset.action = action;
      button.dataset.project = trigger.dataset.menu;
      button.textContent = label;
      panel.append(button);
    }
    trigger.parentElement.append(panel);
    trigger.parentElement.classList.add('menu-open');
    const bounds = panel.getBoundingClientRect();
    panel.classList.toggle('im-project-menu-left', bounds.left < 8);
    const anchor = trigger.getBoundingClientRect();
    panel.classList.toggle('im-project-menu-above', bounds.bottom > innerHeight - 8 && anchor.top > bounds.height + 8);
    trigger.setAttribute('aria-expanded', 'true');
    openMenu = { panel, trigger };
    panel.firstElementChild.focus({ preventScroll: true });
  }
  function updateFormAvailability() {
    submitButton.disabled = dialogAction === 'create' && (!nameField.value.trim() || !characterTypeInputs.some(input => input.checked));
  }
  function editProject(project) {
    if (!window.IMCanvasProjectEditDialog) { toast('编辑弹窗正在加载，请稍后重试'); return; }
    const projectListKey = IMCanvasProjectFiles.projectListKey();
    window.IMCanvasProjectEditDialog.open({
      project,
      onSave: async ({title, characterType}) => {
        if (!['real', 'non-real'].includes(characterType)) throw Error('请选择人物类型');
        if (IMCanvasProjectFiles.projectListKey() !== projectListKey) throw Error('账号已切换，请重新打开画布后再修改。');
        const items = readProjects();
        const savedProject = items.find(item => item.id === project.id);
        if (!savedProject) throw Error('找不到当前画布，请返回画布列表后重试。');
        const now = new Date();
        Object.assign(savedProject, {title, characterType, date:today(now), updatedAt:now.toISOString()});
        localStorage.setItem(projectListKey, JSON.stringify(items));
        window.dispatchEvent(new Event('im-canvas-projects-change'));
        renderProjects();
        toast('画布设置已保存');
      }
    });
  }
  nameField.addEventListener('input', updateFormAvailability);
  characterTypeInputs.forEach(input => input.addEventListener('change', updateFormAvailability));
  function showDialog(action, id, trigger) {
    if (action === 'create' && !IMManagement.can('canvas.create')) return;
    let item;
    if (id) {
      try { item = readProjects().find(project => project.id === id); }
      catch { toast('无法读取项目'); return; }
      if (!item) { renderProjects(); toast('此项目已删除'); return; }
    }
    returnFocus = openMenu?.trigger || trigger;
    closeMenu();
    const deleting = action === 'delete';
    dialogAction = action;
    editingId = id;
    dialog.classList.toggle('im-dialog', action !== 'create');
    dialog.classList.toggle('canvas-project-edit-dialog', action === 'create');
    document.querySelector('#im-dialog-title').textContent = { create: '新建画布', rename: '重命名画布', delete: '删除画布' }[action];
    submitButton.textContent = { create: '保存', rename: '保存', delete: '删除画布' }[action];
    submitButton.classList.toggle('danger', deleting);
    document.querySelector('#im-name-label').hidden = deleting;
    nameField.hidden = deleting;
    nameField.value = item?.title || '';
    nameField.removeAttribute('aria-invalid');
    characterTypeField.hidden = action !== 'create';
    characterTypeField.removeAttribute('aria-invalid');
    if (action === 'create') characterTypeInputs.forEach(input => { input.checked = false; });
    updateFormAvailability();
    dialogError.hidden = true;
    const note = document.querySelector('#im-delete-note');
    note.hidden = !deleting;
    note.textContent = deleting ? '确定删除「' + item.title + '」及其画布内容吗？此操作无法撤销。' : '';
    showNavigation(false);
    dialog.showModal();
    if (deleting) dialog.querySelector('.im-neutral').focus();
    else if (action === 'rename') { nameField.focus(); nameField.select(); }
  }
  function formError(message) {
    dialogError.hidden = false;
    dialogError.textContent = message;
  }

  document.querySelector('#im-project-form').addEventListener('submit', async event => {
    event.preventDefault();
    const action = dialogAction;
    if (submitButton.disabled) return;
    const name = nameField.value.trim();
    if (action !== 'delete' && !name) {
      formError('请输入项目名称');
      nameField.setAttribute('aria-invalid','true');
      nameField.focus();
      return;
    }
    const characterType = action === 'create' ? characterTypeInputs.find(input => input.checked)?.value : undefined;
    if (action === 'create' && !characterType) {
      formError('请选择人物类型');
      characterTypeField.setAttribute('aria-invalid', 'true');
      characterTypeInputs[0].focus();
      return;
    }
    if (action === 'create' && !IMManagement.can('canvas.create')) {
      formError('当前成员没有新建画布的权限');
      return;
    }
    let project;
    try {
      const projectListKey = IMCanvasProjectFiles.projectListKey();
      let items = readProjects();
      const now = new Date();
      if (action === 'create') {
        project = { id: 'cv-' + (globalThis.crypto?.randomUUID?.() || now.getTime() + '-' + Math.random().toString(36).slice(2)), title: name, characterType, date: today(now), updatedAt: now.toISOString(), image: '' };
        items.unshift(project);
      } else {
        const index = items.findIndex(item => item.id === editingId);
        if (index < 0) { dialog.close(); renderProjects(); toast('此项目已删除'); return; }
        project = items[index];
        let shared;
        if (location.protocol !== 'file:') {
          try { shared = (await workspaceShares('?' + new URLSearchParams({projectId:project.id}))).share; }
          catch (e) { if (action !== 'delete' || ![403,410].includes(e.status)) throw e; }
        }
        if (shared && action === 'rename') await workspaceShares('/'+shared.id,'PATCH',{title:name});
        if (action === 'rename') Object.assign(project, { title: name, date: today(now), updatedAt: now.toISOString() });
        else {
          submitButton.disabled = true;
          if (shared && shared.role !== 'owner') throw Error('仅当前所有者可以删除共享画布。');
          if (shared) await workspaceShares('/'+shared.id,'DELETE');
          await IMCanvasRecovery.beforeDelete(project);
          if (projectListKey !== IMCanvasProjectFiles.projectListKey()) throw Error('账号已切换，请重新选择要删除的画布。');
          items = readProjects().filter(item => item.id !== project.id);
        }
      }
      localStorage.setItem(projectListKey, JSON.stringify(items));
    } catch (error) {
      formError(error.message || '保存失败，请检查浏览器存储空间后重试。');
      return;
    } finally {
      updateFormAvailability();
    }
    dialog.close();
    if (action === 'create') { location.assign(editorURL(project)); return; }
    if (active === 'projects') renderProjects();
    if (action === 'delete') {
      try {
        localStorage.removeItem(IMCanvasProjectFiles.documentKey(project.id));
        await IMCanvasProjectFiles.removeProject(project.id);
      } catch {
        toast('画布已删除，部分本地缓存未能清除');
        return;
      }
    }
    toast(action === 'rename' ? '项目名称已更新' : '画布已删除');
  });

  nameField.addEventListener('input', () => { dialogError.hidden = true; nameField.removeAttribute('aria-invalid'); });
  characterTypeField.addEventListener('change', () => {
    dialogError.hidden = true;
    characterTypeField.removeAttribute('aria-invalid');
  });
  dialog.addEventListener('close', () => {
    if (returnFocus?.isConnected && returnFocus.getClientRects().length) returnFocus.focus();
    else content.focus({ preventScroll: true });
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  for (const item of [...links.values(), document.querySelector('#im-workspace-create')]) {
    item.title = item.textContent.trim();
  }
  syncSidebar();
  sidebarToggle.addEventListener('click', () => {
    if (mobileLayout.matches) {
      showNavigation(false);
      mobileToggle.focus();
      return;
    }
    sidebarCollapsed = !sidebarCollapsed;
    setPreference(sidebarKey, sidebarCollapsed ? 'collapsed' : 'expanded');
    syncSidebar();
  });
  mobileLayout.addEventListener('change', () => showNavigation(false));
  mobileToggle.addEventListener('click', () => showNavigation(!shell.classList.contains('nav-open')));
  scrim.addEventListener('click', () => { showNavigation(false); mobileToggle.focus(); });
  document.addEventListener('click', event => {
    const target = event.target.closest('button, a');
    if (target?.matches('[data-menu]')) { toggleMenu(target); return; }
    if (target?.matches('[data-action][data-project]')) {
      if (target.dataset.action === 'edit') {
        const project = readProjects().find(item => item.id === target.dataset.project);
        closeMenu(true);
        if (project) editProject(project);
        else { renderProjects(); toast('此项目已删除'); }
      } else showDialog(target.dataset.action, target.dataset.project, target);
      return;
    }
    closeMenu();
    if (target?.matches('[data-create]')) showDialog('create', null, target);
    if (target?.matches('[data-dismiss]')) dialog.close();
    if (target?.matches('[data-route], .im-brand, .im-back-to-workspace')) showNavigation(false);
    if (target?.matches('[data-view]')) {
      view = target.dataset.view;
      setPreference(viewKey, view);
      renderProjects();
    }
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || (event.key === 'Escape' && document.querySelector('.canvas-account-popover, .canvas-account-dialog[open]'))) return;
    if (event.key === 'Escape' && openMenu) closeMenu(true);
    else if (event.key === 'Escape' && shell.classList.contains('nav-open')) { showNavigation(false); mobileToggle.focus(); }
    if (openMenu && ['ArrowUp','ArrowDown'].includes(event.key) && openMenu.panel.contains(event.target)) {
      event.preventDefault();
      const buttons = [...openMenu.panel.children];
      const delta = event.key === 'ArrowUp' ? -1 : 1;
      buttons[(buttons.indexOf(event.target) + delta + buttons.length) % buttons.length].focus();
    }
  });
  content.addEventListener('input', event => {
    if (event.target.id === 'im-search') { query = event.target.value; renderProjects(); }
  });
  window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); content.focus({ preventScroll: true }); });
  window.addEventListener('im-permissions-changed', refreshAccess);
  window.addEventListener('im-canvas-restored', () => { if (active === 'projects') renderProjects(); });
  window.addEventListener('storage', event => {
    if (active === 'projects' && (!event.key || event.key === IMCanvasProjectFiles.projectListKey())) renderProjects();
    syncPermissions();
  });
  function recheckSession() {
    if (sessionReady && !document.hidden && IMManagement.session.mode === 'feishu') return startSession(true);
  }
  document.addEventListener('visibilitychange', recheckSession);
  window.addEventListener('pageshow', event => {
    if (event.persisted && !recheckSession()) route();
  });
  startSession();
})();
