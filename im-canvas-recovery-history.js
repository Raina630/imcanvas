// The editor and the server use the same retention, comparison and restore rules.
(() => {
  'use strict';
  const day = 86400000;
  const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  function fail(message, statusCode = 400) { throw Object.assign(new Error(message), { statusCode }); }
  function empty(owner, projectId) {
    return {owner, projectId, title:'', revision:0, epoch:'', currentId:null, versions:[], alerts:[], deletions:[]};
  }
  function identity(value) {
    if (typeof value !== 'string' || !value || value.length > 240) fail('画布或用户标识无效。');
    return value;
  }
  function doc(raw) {
    if (typeof raw !== 'string' || raw.length > 7 * 1024 * 1024) fail('画布快照超过大小限制。', 413);
    let value;
    try { value = JSON.parse(raw); } catch { return null; }
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        (value.nodes !== undefined && (!Array.isArray(value.nodes) || value.nodes.some(n => !n || typeof n.id !== 'string'))) ||
        (value.edges !== undefined && !Array.isArray(value.edges))) return null;
    return value;
  }
  const head = s => s.versions.find(v => v.id === s.currentId);
  function version(raw, kind, now, pinned = false) {
    const data = doc(raw);
    return {id:uid(), at:now, raw, kind:data ? kind : '文档损坏', damaged:!data, pinned, nodes:(data?.nodes || []).length, edges:(data?.edges || []).length};
  }
  function prune(s, now) {
    const buckets = new Set();
    s.versions = s.versions.filter((v,index) => {
      if (v.pinned || v.id === s.currentId) return true;
      const age = now - v.at;
      if (index < 30) return true;
      if (age > 183 * day) return false;
      const interval = age <= day ? 600000 : age <= day * 7 ? 3600000 : age <= day * 30 ? day : 7 * day;
      const bucket = interval + '-' + Math.floor(v.at / interval);
      if (buckets.has(bucket)) return false;
      buckets.add(bucket);
      return true;
    });
    s.deletions = s.deletions.filter(d => now - d.at <= 7 * day);
  }
  function capture(s, input, now = Date.now()) {
    const {raw, epoch = '', removed = [], title} = input;
    const current = head(s);
    const data = doc(raw);
    if (typeof epoch !== 'string' || epoch.length > 240 || typeof title !== 'string' || !title.trim() || title.length > 300 || !Array.isArray(removed) || removed.some(id => typeof id !== 'string')) fail('快照信息不完整。');
    if (current && (s.epoch !== epoch || current.deleted)) {
      // An offline editor may hold work that has not reached the archive yet.
      if (!s.versions.some(v => v.raw === raw)) s.versions.unshift(version(raw, '离线编辑备份', now, true));
      return {epoch:s.epoch, title:s.title, ...(current.deleted ? {deleted:true} : {restored:current.raw})};
    }
    s.title = title;
    if (current?.raw === raw) return {epoch:s.epoch};
    const v = version(raw, input.missing ? '读取时缺失' : '自动保存', now);
    const ids = new Set((data?.nodes || []).map(n => n.id));
    s.deletions = s.deletions.filter(d => !ids.has(d.id) && now - d.at <= day * 7);
    const known = new Set(s.deletions.map(d => d.id));
    for (const id of removed) {
      if (!known.has(id) && !ids.has(id)) { s.deletions.push({id, at:now}); known.add(id); }
    }
    const peak = s.versions.filter(p => !p.damaged && p.kind !== '离线编辑备份' && now - p.at <= day * 7 && p.at >= (s.restoredAt || 0))
      .reduce((best, p) => (!best || p.nodes > best.nodes) ? p : best, null);
    if (peak && peak.nodes > v.nodes) {
      const missing = (doc(peak.raw).nodes || []).filter(n => !ids.has(n.id) && !known.has(n.id));
      if (missing.length && !s.alerts.some(a => a.peakId === peak.id && a.missing.every(id => missing.some(n => n.id === id)) && a.missing.length === missing.length)) {
        peak.pinned = true;
        v.pinned = true;
        s.alerts.unshift({id:uid(), at:now, peakId:peak.id, currentId:v.id, missing:missing.map(n => n.id), handled:false});
      }
    }
    s.versions.unshift(v);
    s.currentId = v.id;
    s.revision++;
    prune(s, now);
    // A reset archive starts from the browser's surviving document. Return its
    // canonical epoch so future saves can continue without a stale-writer loop.
    return !current && epoch !== s.epoch ? {epoch:s.epoch,restored:raw,title:s.title} : {epoch:s.epoch};
  }
  function removeProject(s, request, now = Date.now()) {
    const live = head(s);
    if (live?.deleted || !live) return {ok:true};
    if (s.epoch !== request.epoch || s.revision !== request.revision) fail('画布已更新，请重新确认删除。',409);
    live.pinned = true;
    const tombstone = {...version('{}','项目已删除',now),deleted:true};
    s.versions.unshift(tombstone);
    s.currentId = tombstone.id;
    s.epoch = tombstone.id;
    s.revision++;
    prune(s,now);
    return {ok:true};
  }
  function headInfo(s, epoch) {
    const v = head(s);
    return {epoch:s.epoch,rev:s.revision,exists:Boolean(v),deleted:Boolean(v?.deleted),title:s.title,
      ...(v && !v.deleted && s.epoch && s.epoch !== epoch && {restored:v.raw})};
  }
  function lookup(s,id) { return s.versions.find(v => v.id === id) || fail('此快照已过期，请刷新列表。',404); }
  function restore(s, request, now = Date.now()) {
    if (s.revision !== request.revision) fail('当前画布已有新版本。请刷新、对比后再恢复。',409);
    const selected = lookup(s, request.versionId);
    if (selected.deleted) fail('这是项目删除记录，请选择保存了画布内容的版本。',409);
    if (selected.damaged) fail('此快照的画布文档已损坏，请选择其他版本。',409);
    const current = head(s);
    if (!current || selected.id === current.id) fail('此版本已经是当前画布。',409);
    // Both versions and the new head are committed together by the store.
    current.pinned = true;
    current.beforeRestore = true;
    const restored = version(selected.raw, '手动恢复', now);
    s.versions.unshift(restored);
    s.currentId = restored.id;
    s.epoch = restored.id;
    s.restoredAt = now;
    s.deletions = [];
    s.revision++;
    if (request.alertId) {
      const report = s.alerts.find(a => a.id === request.alertId);
      if (report) report.handled = true;
    }
    prune(s,now);
    return {epoch:s.epoch, restored:restored.raw, title:s.title};
  }
  function resolveAlert(s,id) {
    const report = s.alerts.find(a => a.id === id);
    if (!report) fail('告警不存在。',404);
    report.handled = true;
    return {ok:true};
  }
  function detail(s,id,compareId) {
    const v = lookup(s,id);
    const summarize = v => (doc(v.raw)?.nodes || []).map(n => ({id:n.id, kind:n.kind || '节点', title:n.title || n.name || n.kind || '节点',
      text:typeof n.content === 'string' ? n.content : ''}));
    const current = compareId ? lookup(s,compareId) : head(s);
    const document = doc(v.raw);
    return {revision:s.revision, prompt:typeof document?.prompt === 'string' ? document.prompt : '', nodes:summarize(v), currentNodes:current ? summarize(current) : [], currentId:s.currentId};
  }
  function summary(s) {
    return {owner:s.owner, projectId:s.projectId, title:s.title, deleted:Boolean(head(s)?.deleted), epoch:s.epoch, currentId:s.currentId, revision:s.revision,
      versions:s.versions.map(({raw,...v}) => v), alerts:s.alerts.map(({missing,...a}) => ({...a,missingCount:missing.length}))};
  }
  globalThis.IMCanvasRecoveryHistory = {empty, identity, capture, removeProject, headInfo, restore, resolveAlert, detail, summary, head, fail};
})();
