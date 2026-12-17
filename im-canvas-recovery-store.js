(() => {
  'use strict';
  const h = window.IMCanvasRecoveryHistory;
  const queued = new Map();
  let connection, work = Promise.resolve();
  function session() {
    const s = IMAccess.session;
    if (!s?.authenticated) throw Error('请登录后查看画布。');
    return s;
  }
  function openDB() {
    if (connection) return connection;
    connection = new Promise((resolve,reject) => {
      const req = indexedDB.open('im-canvas-history',1);
      req.onupgradeneeded = () => req.result.createObjectStore('projects',{keyPath:['owner','projectId']});
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch(e => { connection = null; throw e; });
    return connection;
  }
  async function local(readonly, owner, id, change) {
    const db = await openDB();
    return new Promise((resolve,reject) => {
      const tx = db.transaction('projects',readonly ? 'readonly' : 'readwrite');
      const store = tx.objectStore('projects');
      const req = id ? store.get([owner,id]) : store.getAll();
      let value, error;
      req.onsuccess = () => {
        try {
          const state = id ? (req.result || h.empty(owner,id)) : req.result;
          value = change(state);
          if (!readonly) store.put(state);
        } catch (e) { error = e; tx.abort(); }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(error || tx.error || Error('快照保存被中断。'));
      tx.onerror = () => reject(error || tx.error);
    });
  }
  const writes = new Set(['save','delete','restore','resolve']);
  async function api(action, input = {}) {
    const s = session();
    const own = ['save','delete','head','updates'].includes(action);
    const required = action === 'alerts' || action === 'resolve' || (['users','preview'].includes(action) && input.scope === 'fallback') ? 'canvas.fallback' : 'canvas.recover';
    if (!own && !IMAccess.can(required) && !IMAccess.can('admin.access')) throw Error(required === 'canvas.fallback' ? '当前账号没有画布兜底权限。' : '当前账号没有画布恢复权限。');
    if (s.mode === 'feishu') {
      const url = new URL('api/recovery/' + action,document.baseURI);
      const options = {credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)};
      if (writes.has(action)) Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
      else url.search = new URLSearchParams(input);
      const res = await fetch(url,options);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw Error(data?.message || data?.error || '画布历史服务暂时不可用，请重试。');
      return data;
    }
    const owner = own ? s.profile.id : input.owner;
    if (action === 'users') return (await IMAccess.settings()).directory.members;
    if (action === 'alerts') return local(true,null,null,records => records.filter(p => p.alerts.length).map(h.summary));
    if (action === 'versions') return local(true,null,null,records => records.filter(p => p.owner === owner).map(h.summary));
    if (action === 'save') return local(false,owner,input.projectId,r => h.capture(r,input));
    if (action === 'preview') return local(true,owner,input.projectId,r => h.detail(r,input.versionId,input.compareId));
    if (action === 'restore') return local(false,owner,input.projectId,r => h.restore(r,input));
    if (action === 'resolve') return local(false,owner,input.projectId,r => h.resolveAlert(r,input.alertId));
    if (action === 'head') return local(true,owner,input.projectId,r => h.headInfo(r,input.epoch));
    if (action === 'delete') return local(false,owner,input.projectId,r => h.removeProject(r,input));
    throw Error('无法识别画布历史操作。');
  }
  const documentKey = id => IMCanvasProjectFiles.documentKey(id);
  const epochKey = id => 'imCanvas.recoveryEpoch.' + documentKey(id);
  const epoch = id => localStorage.getItem(epochKey(id)) || '';
  async function apply(id, reply, owner) {
    if (!reply.restored || session().profile.id !== owner || epoch(id) === reply.epoch) return false;
    // Another tab can edit the local document while the server commits a restore.
    // Archive that exact revision before replacing it, even if it never reached autosave.
    const oldEpoch = epoch(id);
    let current = localStorage.getItem(documentKey(id));
    for (let attempt = 0; current && current !== reply.restored; attempt++) {
      if (attempt === 4) throw Error('本机画布正在编辑，请稍后再同步恢复版本。');
      const archived = await api('save',{projectId:id,title:reply.title,raw:current,epoch:oldEpoch});
      if (!archived.restored || session().profile.id !== owner || epoch(id) !== oldEpoch) return false;
      reply = archived;
      const latest = localStorage.getItem(documentKey(id));
      if (current === latest) break;
      current = latest;
    }
    const key = IMCanvasProjectFiles.projectListKey();
    const projects = JSON.parse(localStorage.getItem(key) || '[]');
    const known = projects.find(p => p.id === id);
    const stamp = new Date();
    const fields = {date:stamp.toISOString().slice(0,10),updatedAt:stamp.toISOString()};
    if (!known) projects.unshift({id,title:reply.title,image:'',...fields});
    else Object.assign(known,fields);
    localStorage.setItem(documentKey(id),reply.restored);
    localStorage.setItem(key,JSON.stringify(projects));
    localStorage.setItem(epochKey(id),reply.epoch);
    window.dispatchEvent(new CustomEvent('im-canvas-restored',{detail:{id}}));
    return true;
  }
  async function send(input,owner) {
    if (session().profile.id !== owner) return;
    const result = await api('save',input);
    await apply(input.projectId,result,owner);
  }
  function report(error) {
    window.dispatchEvent(new CustomEvent('im-canvas-archive-error',{detail:error.message || '快照保存失败。'}));
  }
  function flush(id) {
    const item = queued.get(id);
    if (!item) return work;
    queued.delete(id);
    clearTimeout(item.timer);
    work = work.then(() => send(item.input,item.owner)).catch(report);
    return work;
  }
  const intentKey = id => 'imCanvas.archiveDeletes.' + documentKey(id);
  function receipts(id,expectedEpoch) {
    try {
      const saved = JSON.parse(localStorage.getItem(intentKey(id)));
      if (saved?.epoch === expectedEpoch && Array.isArray(saved.entries)) return saved.entries.filter(e => Date.now()-e.at < 7*86400000);
    } catch { /* Old projects have no explicit removal records. */ }
    return [];
  }
  function saveDocument(project,raw,removed,expectedEpoch) {
    const id = project.id;
    const key = intentKey(id);
    const previous = receipts(id,expectedEpoch);
    let entries = previous;
    if (previous.length || removed.length) {
      const active = new Set((JSON.parse(raw).nodes || []).map(n=>n.id));
      const recorded = new Map(previous.filter(e=>!active.has(e.id)).map(e=>[e.id,e]));
      for (const id of removed) if (!active.has(id)) recorded.set(id,{id,at:Date.now()});
      entries = [...recorded.values()];
      if (entries.length) localStorage.setItem(key,JSON.stringify({epoch:expectedEpoch,entries}));
      else localStorage.removeItem(key);
    }
    localStorage.setItem(documentKey(id),raw);
    schedule(project,raw,entries.map(e=>e.id),expectedEpoch,removed.length>0);
  }
  function schedule(project,raw,removed = [],expectedEpoch = epoch(project.id),immediate = false) {
    const id = project.id;
    const previous = queued.get(id);
    if (previous) clearTimeout(previous.timer);
    const allRemoved = [...new Set([...(previous?.input.removed || []),...removed])];
    const item = {owner:session().profile.id,input:{projectId:id,title:project.title,raw,epoch:expectedEpoch,removed:allRemoved}};
    queued.set(id,item);
    item.timer = setTimeout(() => flush(id), 750);
    // Capture structural changes before the next keystroke or navigation.
    if (immediate || !previous && !document.hasFocus()) flush(id);
  }
  async function syncProject(project) {
    const owner = session().profile.id;
    const id = project.id;
    const lastEpoch = epoch(id);
    const current = await api('head',{projectId:id,epoch:lastEpoch});
    if (session().profile.id !== owner) return;
    const actualRaw = localStorage.getItem(documentKey(id));
    if (current.deleted) return;
    if (current.restored) return apply(id,current,owner);
    if (actualRaw !== null || current.exists) {
      await send({projectId:id,title:project.title,raw:actualRaw ?? '{}',missing:actualRaw === null,epoch:lastEpoch,
        removed:receipts(id,lastEpoch).map(e=>e.id)},owner);
    }
  }
  async function indexLocal() {
    if (session().mode !== 'local') return;
    const projects = JSON.parse(localStorage.getItem(IMCanvasProjectFiles.projectListKey()) || '[]');
    for (const p of projects) await syncProject(p);
  }
  async function beforeDelete(project) {
    await flush(project.id);
    await syncProject(project);
    const checkpoint = await api('head',{projectId:project.id,epoch:epoch(project.id)});
    if (checkpoint.exists) await api('delete',{projectId:project.id,epoch:checkpoint.epoch,revision:checkpoint.rev});
  }
  async function checkEpoch(project) {
    const current = epoch(project.id);
    const head = await api('head',{projectId:project.id,epoch:current});
    if (head.restored) return syncProject(project);
  }
  async function restore(input) {
    const owner = session().profile.id;
    if (input.owner === owner && session().mode === 'local') await indexLocal();
    const reply = await api('restore',input);
    if (owner === input.owner) await apply(input.projectId,reply,owner);
  }
  // Workspace entry also delivers administrator restorations to other devices.
  let checking = false;
  async function loadUpdates() {
    if (checking || !IMAccess.session.authenticated || IMAccess.session.mode !== 'feishu' || !document.querySelector('.im-shell')) return;
    checking = true;
    try {
      const owner = session().profile.id;
      const updates = await api('updates');
      for (const {projectId,epoch:remoteEpoch,title} of updates) {
        if (session().profile.id !== owner) break;
        if (remoteEpoch !== epoch(projectId)) await syncProject({id:projectId,title});
      }
    } catch (error) { report(error); }
    finally { checking = false; }
  }
  window.addEventListener('im-permissions-changed',loadUpdates);
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) Array.from(queued.keys()).forEach(flush);
    else loadUpdates();
  });
  window.addEventListener('pagehide',() => Array.from(queued.keys()).forEach(flush));
  window.IMCanvasRecovery = Object.freeze({api, saveDocument, flush, epoch, epochKey, syncProject, indexLocal, restore, checkEpoch, beforeDelete});
})();
