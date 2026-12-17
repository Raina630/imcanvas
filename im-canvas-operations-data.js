/* Shared announcement and feedback rules for the workspace and the authenticated service. */
(() => {
  'use strict';
  const categories = Object.freeze({
    'digital-human':'数字人口播', graphic:'图文讲解', mixcut:'视频混剪',
    canvas:'画布或内容不见了', media:'图片 / 视频丢失或打不开', generation:'生成失败或一直不出结果',
    sync:'同步异常', billing:'算力点或计费有疑问', performance:'卡顿或加载慢', other:'其它问题'
  });
  const statuses = Object.freeze({pending:'待处理', processing:'处理中', resolved:'已处理'});
  const fail = (message, statusCode = 400) => { throw Object.assign(new Error(message), {statusCode}); };
  const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  function feedbackMaterial(input) {
    if (input == null) return null;
    if (!input || !['image','video'].includes(input.type) || typeof input.src !== 'string' ||
      !/^(?:assets\/|api\/|\/IM_Canvas\/api\/)/u.test(input.src) || input.src.length > 2000) fail('反馈素材地址无效。');
    let path;
    try { path = decodeURIComponent(input.src.split(/[?#]/u)[0]); } catch { fail('反馈素材地址无效。'); }
    if (path.includes('\\') || path.split('/').some(part => part === '..' || part === '.')) fail('反馈素材地址无效。');
    return { type:input.type, src:input.src, name:field(input.name,300,'素材名称') };
  }
  function field(value, max, label, required = false) {
    const text = value == null ? '' : value;
    if (typeof text !== 'string' || text.length > max || (required && !text.trim())) fail('请检查' + label + '。');
    return text.trim();
  }
  function noticeState(item, time = Date.now()) {
    if (item.withdrawnAt) return '已撤回';
    if (item.endAt && Date.parse(item.endAt) <= time) return '已结束';
    return Date.parse(item.startAt) > time ? '待发布' : '发布中';
  }
  function departmentScope(id, departments) {
    const parents = new Map(departments.map(dept => [dept.id, dept.parentId]));
    return departments.filter(dept => {
      const visited = new Set();
      for (let cursor = dept.id; cursor && !visited.has(cursor); cursor = parents.get(cursor)) {
        if (cursor === id) return true;
        visited.add(cursor);
      }
      return false;
    }).map(dept => dept.id);
  }
  function notice(input, profile, departments) {
    const title = field(input.title, 40, '公告标题', true), content = field(input.content, 1000, '公告内容');
    if (!['banner','popup'].includes(input.delivery) || !['all','department'].includes(input.audience)) fail('请选择公告范围和提醒方式。');
    const dept = input.audience === 'department' && departments.find(item => item.id === input.departmentId);
    if (input.audience === 'department' && !dept) fail('请选择要通知的部门。');
    const now = Date.now(), start = input.startAt ? Date.parse(input.startAt) : now, end = input.endAt ? Date.parse(input.endAt) : null;
    if (!Number.isFinite(start) || (input.startAt && start <= now)) fail('定时发布时间须晚于当前时间。');
    if (end !== null && (!Number.isFinite(end) || end <= start)) fail('结束时间须晚于开始时间。');
    return {id:uid(), title, content, delivery:input.delivery, departmentId:dept?.id || '', departmentName:dept?.name || '',
      departmentIds:dept ? departmentScope(dept.id, departments) : [], author:profile.name,
      createdAt:new Date(now).toISOString(), startAt:new Date(start).toISOString(), endAt:end === null ? null : new Date(end).toISOString(), withdrawnAt:null};
  }
  function feedback(input, profile) {
    if (!Object.hasOwn(categories, input.category)) fail('请选择问题类型。');
    const detail = field(input.detail, 2000, '问题描述', true), contact = field(input.contact, 120, '联系方式');
    const screenshots = input.screenshots || [];
    if (!Array.isArray(screenshots) || screenshots.length > 4 || screenshots.some(item => typeof item?.data !== 'string'
      || !/^data:image\/(?:jpeg|png|webp|gif);base64,[a-z\d+/=]+$/i.test(item.data))) fail('请上传有效图片，最多 4 张。');
    if (screenshots.reduce((total, item) => total + item.data.length, 0) > 6 * 1024 * 1024) fail('截图过大，请减少截图后重试。');
    const diagnostics = input.diagnostics || {};
    if (typeof diagnostics !== 'object' || Array.isArray(diagnostics) || JSON.stringify(diagnostics).length > 60000) fail('反馈日志格式不正确。');
    return {id:uid(), createdAt:new Date().toISOString(), userId:profile.id, userName:profile.name,
      projectId:field(input.projectId, 300, '画布'), projectTitle:field(diagnostics.project?.title, 500, '画布名称'),
      category:input.category, detail, contact, diagnostics, screenshots:screenshots.map(item => ({name:field(item.name, 300, '图片名称'), data:item.data})),
      ...(input.material && { material:feedbackMaterial(input.material) }), status:'pending', note:'', revision:0};
  }
  function summary(item) {
    return {id:item.id, createdAt:item.createdAt, userId:item.userId || '', userName:item.userName || '本机用户',
      category:item.category, detail:item.detail, projectTitle:item.projectTitle || item.diagnostics?.project?.title || '',
      hasLog:Boolean(item.diagnostics && Object.keys(item.diagnostics).length), hasMaterial:Boolean(item.material?.src), status:item.status || 'pending'};
  }
  function mockFeedbackRecords(now = Date.now()) {
    const samples = [
      ['digital-human','唐羽虹','LS9 预售口播','第 2 句字幕出现错字，请核对口播稿后重新生成。','pending','video','assets/mixcut/film-ls8-cute.mp4','数字人口播 · 成片 01.mp4'],
      ['graphic','林知夏','LS9 车型对比','参数对比页中的单位不完整，请补齐并统一排版。','pending','image','assets/graphic-templates/flagship-specification-comparison.jpg','图文讲解 · 参数对比页.jpg'],
      ['mixcut','周子昂','LS9 底盘实测混剪','转场节奏偏快，字幕还未读完就进入下一个镜头。','processing','video','assets/videos/ls9-shots/ls9-shot-01.mp4','视频混剪 · 座舱片段.mp4'],
      ['digital-human','陈若安','LS9 科技座舱口播','收尾旁白与画面结束时间不一致，请调整音画衔接。','resolved','video','assets/mixcut/film-ls8-cute.mp4','数字人口播 · 成片 02.mp4'],
      ['graphic','林知夏','LS9 家庭用车图文','主标题与背景对比度较低，希望提高文字可读性。','processing','image','assets/graphic-templates/multi-car-comparison.jpg','图文讲解 · 多车型对比.jpg'],
      ['mixcut','唐羽虹','LS9 产品亮点短片','开场座舱镜头停留时间太短，建议延长一秒。','resolved','video','assets/mixcut/film-ls8-cute.mp4','视频混剪 · 产品亮点.mp4'],
    ];
    return samples.map(([category,userName,projectTitle,detail,status,type,src,name], index) => ({
      id:'demo-feedback-' + category + '-' + (index + 1), mock:true, createdAt:new Date(now - index * 45 * 60000).toISOString(),
      userId:'demo-creator-' + (index + 1), userName, category, projectId:'demo-marketing-project', projectTitle, detail,
      status, note:status === 'resolved' ? '已根据反馈调整内容并复核。' : '', revision:0, contact:'', screenshots:[],
      material:{ type, src, name }, diagnostics:{ app:'IM 画布', mode:'mock', project:{ title:projectTitle },
        source:'成片审核反馈', contentType:categories[category], assetName:name },
    }));
  }
  function operate({resource, id, action, method, input, profile, departments, can, records}) {
    if (!profile?.id) fail('请先登录工作区。',401);
    const permit = permission => { if (!can('admin.access') && !can(permission)) fail('当前账号没有权限执行此操作。',403); };
    if (resource === 'inbox' && !id && method === 'GET') {
      return records.filter(item => noticeState(item) === '发布中' && (!item.departmentId ||
        profile.departmentIds?.some(id => item.departmentIds.includes(id))))
        .map(({id,title,content,delivery,startAt,endAt}) => ({id,title,content,delivery,startAt,endAt}));
    }
    if (resource === 'announcements') {
      permit('announcement.manage');
      if (!id && method === 'GET') return {items:records, departments:departments.map(({id,name,parentId}) => ({id,name,parentId}))};
      if (!id && method === 'POST') { const item = notice(input, profile, departments); records.unshift(item); return item; }
      if (action === 'withdraw' && method === 'POST') {
        const item = records.find(item => item.id === id);
        if (!item) fail('公告不存在。',404);
        item.withdrawnAt ||= new Date().toISOString();
        return item;
      }
    }
    if (resource === 'feedback') {
      if (!id && method === 'POST') { const item = feedback(input, profile); records.unshift(item); return {id:item.id}; }
      permit('feedback.manage');
      if (!id && method === 'GET') return records.map(summary);
      if (id === 'pending' && !action && method === 'GET') return {count:records.filter(item => (item.status || 'pending') === 'pending').length};
      const item = records.find(item => item.id === id);
      if (!item) fail('反馈不存在。',404);
      if (!action && method === 'GET') return {...item, ...summary(item)};
      if (!action && method === 'PATCH') {
        if (!Object.hasOwn(statuses,input.status)) fail('请选择处理状态。');
        if ((item.revision || 0) !== input.revision) fail('反馈已更新，请重新打开后处理。',409);
        const note = field(input.note,1000,'处理备注');
        Object.assign(item, {status:input.status, note, revision:(item.revision || 0) + 1, handler:profile.name, updatedAt:new Date().toISOString()});
        return summary(item);
      }
    }
    fail('操作不存在。',404);
  }
  globalThis.IMOperationsModel = Object.freeze({operate, categories, statuses, noticeState,
    feedbackSummary:summary, mockFeedbackRecords});
  if (typeof window === 'undefined') return;
  const keys = {announcements:'imCanvas.announcements.v1', feedback:'imCanvas.feedback.v1'};
  async function request(path, method = 'GET', input = {}) {
    const session = await IMAccess.initialize();
    if (!session.authenticated) fail('请先登录工作区。',401);
    const [resource,id,action] = path.split('/');
    let result;
    if (session.mode === 'local') {
      const key = keys[resource === 'inbox' ? 'announcements' : resource];
      const directory = resource === 'announcements' ? (await IMAccess.settings()).directory : {departments:[]};
      const transaction = () => {
        const records = JSON.parse(localStorage.getItem(key) || '[]');
        if (!Array.isArray(records)) fail('记录格式错误，请检查浏览器存储。');
        const response = operate({resource,id,action,method,input,profile:session.profile,departments:directory.departments,can:IMAccess.can,records});
        if (method !== 'GET') localStorage.setItem(key, JSON.stringify(records));
        return response;
      };
      result = method !== 'GET' && navigator.locks ? await navigator.locks.request(key, transaction) : transaction();
    } else {
      const res = await fetch(new URL('api/operations/' + path, document.baseURI), {method,credentials:'same-origin',cache:'no-store',
        ...(method === 'GET' ? {} : {headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})});
      const reply = await res.json();
      if (!res.ok) fail(reply.error || '服务请求失败，请重试。', res.status);
      result = reply;
    }
    if (method !== 'GET') window.dispatchEvent(new CustomEvent('im-operations-updated',{detail:resource}));
    return result;
  }
  window.IMOperations = Object.freeze({request,...globalThis.IMOperationsModel});
})();
