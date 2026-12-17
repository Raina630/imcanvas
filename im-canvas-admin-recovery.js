(() => {
  'use strict';
  const store = window.IMCanvasRecovery;
  const safe = value => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const format = n => new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Asia/Shanghai'}).format(n);
  const glyphs = {
    history:'<path d="M3 11a9 9 0 1 1 2.6 7M3 4v7h7"/><path d="M12 7v5l3 2"/>',
    shield:'<path d="M12 3 4 6v6c0 4.5 3.4 7 8 9 4.6-2 8-4.5 8-9V6z"/><path d="m8.7 11.7 2.2 2.2 4.6-4.7"/>',
    empty:'<path d="m3 12 4-7h10l4 7v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M3 12h5l1.5 2h5L16 12h5"/>',
    refresh:'<path d="M20.4 8A8.5 8.5 0 1 0 21 14M21 3v6h-6"/>'
  };
  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+glyphs[name]+'</svg>';
  const empty = text => '<div class="imrc-empty">'+icon('empty')+'<span>'+safe(text)+'</span></div>';
  const refreshButton = '<button type="button" data-action="refresh">'+icon('refresh')+'刷新</button>';
  const count = v => v.nodes + ' 个节点 · ' + v.edges + ' 条连线';
  const table = (columns,body) => '<div class="imrc-scroll"><table><thead><tr>'+columns.map(c => '<th scope="col">'+c+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
  const noRows = (n,label) => '<tr><td colspan="'+n+'">'+empty(label)+'</td></tr>';
  const textButton = (action, label, attrs = '') => '<button type="button" class="imrc-link" data-action="'+action+'" '+attrs+'>'+label+'</button>';
  function mount(container,alertsPage) {
    const title = alertsPage ? '画布兜底' : '画布恢复';
    container.innerHTML = '<section class="imm-admin-page imrc"><header class="imm-header"><h1>'+title+'</h1></header><div data-recovery-content></div><p class="imrc-status" role="status"></p></section>';
    const page = container.querySelector('.imrc');
    const body = page.querySelector('[data-recovery-content]');
    const status = page.querySelector('[role="status"]');
    let scope = 'pending', member = '', users = [], projects = [], token = 0, dialog, alive = true;
    const canRecover = () => IMAccess.can('canvas.recover') || IMAccess.can('admin.access');
    const visible = () => alive && page.isConnected;
    const name = id => (users.find(p => p.id === id)?.name || id);
    function notice(message,error = false) { status.classList.toggle('error',error); status.textContent = message; }
    function rowsFallback() {
      const entries = projects.flatMap(p => p.alerts.map(a => ({p,a}))).sort((l,r) => r.a.at - l.a.at)
        .filter(({a}) => scope === 'all' || (scope === 'handled') === a.handled);
      return entries.map(({p,a}) => {
        const peak = p.versions.find(v => v.id === a.peakId), found = p.versions.find(v => v.id === a.currentId);
        if (!peak || !found) return '';
        return '<tr><td><strong>'+safe(name(p.owner))+'</strong><small>'+safe(p.title)+'</small></td><td>'+peak.nodes+' → '+found.nodes+' 个节点</td><td>缺少 '+a.missingCount+' 个节点，无对应删除记录</td><td>'+format(peak.at)+'</td><td>'+format(a.at)+'</td><td><span class="imrc-state">'+(a.handled?'已处理':'待处理')+'</span></td><td>'+textButton('compare','查看快照','data-alert="'+safe(a.id)+'"')+'</td></tr>';
      }).join('') || noRows(7,scope === 'pending'?'没有待处理的画布丢失告警':scope === 'handled'?'暂无已处理告警':'暂无画布丢失告警');
    }
    function draw() {
      if (!visible()) return;
      if (alertsPage) {
        body.innerHTML = '<div class="imrc-card imrc-intro"><h2>'+icon('shield')+'画布丢失兜底</h2><p>保存时将画布与最近 7 天的节点峰值比较。发现无法用删除记录解释的缺失时，会保留峰值与异常现场两份快照。</p><p>管理员可以对比快照，决定是否恢复画布。</p></div>'+
          '<div class="imrc-tools"><div class="imrc-segments" role="group" aria-label="告警状态">'+[['pending','待处理'],['handled','已处理'],['all','全部']].map(([key,label])=>'<button type="button" data-scope="'+key+'" aria-pressed="'+(scope === key)+'">'+label+'</button>').join('')+'</div>'+refreshButton+'</div>'+
          '<div class="imrc-card imrc-tablecard">'+table(['用户 / 画布','规模变化','判据','峰值时间','发现于','状态','操作'],rowsFallback())+'</div>';
        return;
      }
      const local = IMAccess.session.mode === 'local';
      const entries = projects.flatMap(p => p.versions.map(v => ({p,v}))).sort((l,r) => r.v.at - l.v.at);
      const versions = entries.map(({p,v}) => '<tr><td><strong>'+safe(p.title)+'</strong></td><td>'+format(v.at)+'</td><td>'+count(v)+'</td><td>'+
        safe(v.beforeRestore ? '恢复前备份' : v.kind)+(v.pinned ? ' · 已保留':'')+'</td><td>'+(p.currentId === v.id ? '<span class="imrc-state">当前版本</span>':'历史版本')+'</td><td>'+textButton('preview','预览','data-version="'+safe(v.id)+'"')+'</td></tr>').join('');
      body.innerHTML = '<div class="imrc-card imrc-intro"><div class="imrc-history-head"><div><h2>'+icon('history')+(local?'本机画布历史':'服务端画布历史')+'</h2>'+
        '<p>选择成员后可预览画布快照，恢复前会保留当前版本。快照保存节点、连线和画布内容，上传素材沿用原项目文件。</p></div><label><span class="imrc-sr">选择用户</span><select data-user><option value="">选择用户</option>'+users.map(u=>'<option value="'+safe(u.id)+'" '+(u.id === member?'selected':'')+'>'+safe(u.name)+'</option>').join('')+'</select></label></div>'+
        (!member ? empty('请先在右上角选择一个用户') : '<div class="imrc-subhead"><h3>'+safe(name(member))+'的快照</h3>'+refreshButton+'</div>'+table(['画布','保存时间','内容规模','来源','版本','操作'],versions || noRows(6,'这位成员还没有已保存的画布快照')))+'</div>';
    }
    async function load(feedback = false) {
      const n = ++token;
      if (!users.length) body.innerHTML = '<div class="imrc-card">'+empty('正在读取画布记录…')+'</div>';
      notice('');
      try {
        await store.indexLocal();
        const [members,data] = await Promise.all([store.api('users',{scope:alertsPage?'fallback':'recovery'}),alertsPage ? store.api('alerts') : member ? store.api('versions',{owner:member}) : []]);
        if (n !== token || !visible()) return;
        users = members; projects = data; draw();
        if (feedback) notice('已刷新');
      } catch (e) {
        if (n !== token || !visible()) return;
        draw(); notice(e.message,true);
        if (!body.querySelector('[data-action="refresh"]')) status.insertAdjacentHTML('beforeend',' '+refreshButton);
      }
    }
    function closeDialog() {
      if (!dialog) return;
      dialog.close();
      dialog.remove();
      dialog = null;
    }
    function openDialog(heading) {
      closeDialog();
      dialog = document.createElement('dialog');
      dialog.className = 'imrc-dialog';
      dialog.setAttribute('aria-label',heading);
      dialog.innerHTML = '<div class="imrc-modalhead"><h2>'+safe(heading)+'</h2><button type="button" data-action="close" aria-label="关闭">×</button></div><div class="imrc-modalbody"></div><div class="imrc-footer"></div>';
      page.append(dialog);
      dialog.addEventListener('close',() => { if (dialog && !dialog.open) { dialog.remove(); dialog = null; } });
      dialog.showModal();
      return dialog;
    }
    async function preview(p,v,report) {
      const frame = openDialog(report?'对比异常快照':'画布快照预览');
      const main = frame.querySelector('.imrc-modalbody'), footer = frame.querySelector('.imrc-footer');
      main.innerHTML = empty('正在读取快照…');
      const args = {owner:p.owner,projectId:p.projectId,versionId:v.id,...(report && {compareId:report.currentId})};
      try {
        const data = await store.api('preview',{...args,scope:alertsPage?'fallback':'recovery'});
        if (dialog !== frame || !visible()) return;
        main.innerHTML = '<h3>'+safe(p.title)+'</h3><p>'+safe(name(p.owner))+' · '+format(v.at)+' · '+count(v)+'</p>';
        if (report) {
          const loss = p.versions.find(item=>item.id===report.currentId);
          main.insertAdjacentHTML('beforeend','<div class="imrc-diff"><div>历史峰值<strong>'+count(v)+'</strong></div><div>异常现场<strong>'+count(loss)+'</strong></div></div>');
        }
        const present = new Set(data.currentNodes.map(n=>n.id));
        if (data.prompt) main.insertAdjacentHTML('beforeend','<p>画布提示词</p><blockquote>'+safe(data.prompt)+'</blockquote>');
        main.insertAdjacentHTML('beforeend','<h4>快照节点</h4>'+ (data.nodes.length ? '<ul class="imrc-nodes">'+data.nodes.map(n=>'<li><strong>'+safe(n.title)+'</strong> <span>'+safe(n.kind)+'</span>'+(!present.has(n.id)?'<em>'+(report?'异常现场缺失':'当前画布缺失')+'</em>':'')+(n.text?'<p>'+safe(n.text)+'</p>':'')+'</li>').join('')+'</ul>' : empty(v.damaged?'此版本的画布文档已损坏，无法预览。':'此快照没有节点')));
        const close = '<button type="button" data-action="close">关闭</button>';
        footer.innerHTML = close+(report && !report.handled?'<button type="button" data-mark>标记已处理</button>':'')+
          (canRecover() && !v.damaged && !v.deleted && v.id !== data.currentId ? '<button type="button" data-restore class="imrc-primary">恢复此版本</button>':'');
        const mark = footer.querySelector('[data-mark]');
        if (mark) mark.onclick = async () => {
          mark.disabled = true;
          try { await store.api('resolve',{owner:p.owner,projectId:p.projectId,alertId:report.id}); closeDialog(); await load(); notice('告警已标记为已处理。'); }
          catch(e) { mark.disabled = false; main.insertAdjacentHTML('beforeend','<p role="alert">'+safe(e.message)+'</p>'); }
        };
        const button = footer.querySelector('[data-restore]');
        if (button) button.onclick = () => {
          frame.querySelector('h2').textContent = '确认恢复画布';
          main.innerHTML = '<p>将「'+safe(p.title)+'」恢复到 '+format(v.at)+' 的版本。系统会先备份当前画布，已打开的编辑器将重新载入恢复后的内容。</p>';
          footer.innerHTML = '<button type="button" data-action="close">取消</button><button type="button" class="imrc-primary" data-confirm>确认恢复</button>';
          const confirm = footer.querySelector('[data-confirm]');
          confirm.onclick = async () => {
            confirm.disabled = true;
            try {
              await store.restore({...args,revision:data.revision,...(report && {alertId:report.id})});
              closeDialog(); await load(); notice('已恢复画布，原版本可在历史中查看。');
            } catch (e) {
              confirm.disabled = false;
              main.insertAdjacentHTML('beforeend','<p role="alert">'+safe(e.message)+'</p>');
            }
          };
        };
      } catch(e) { main.textContent = e.message; }
    }
    function click(e) {
      const target = e.target.closest('button');
      if (!target) return;
      if (target.dataset.scope) { scope = target.dataset.scope; draw(); body.querySelector('[data-scope="'+scope+'"]')?.focus(); }
      if (target.dataset.action === 'refresh') load(true);
      if (target.dataset.action === 'close') closeDialog();
      if (target.dataset.version) {
        const p = projects.find(s=>s.versions.some(v=>v.id === target.dataset.version));
        if (p) preview(p,p.versions.find(v=>v.id === target.dataset.version));
      }
      if (target.dataset.alert) {
        const p = projects.find(s=>s.alerts.some(a=>a.id === target.dataset.alert));
        const report = p?.alerts.find(a=>a.id === target.dataset.alert);
        if (report) preview(p,p.versions.find(v=>v.id === report.peakId),report);
      }
    }
    page.addEventListener('click',click);
    page.addEventListener('change',e => { if (e.target.matches('[data-user]')) { member = e.target.value; projects = []; draw(); load(); } });
    load();
    return () => { alive = false; ++token; closeDialog(); };
  }
  window.IMAdminRecovery = Object.freeze({renderFallback:c=>mount(c,true),renderRecovery:c=>mount(c,false),async pendingAlerts() {
    await store.indexLocal();
    return (await store.api('alerts')).reduce((n,p)=> n+p.alerts.filter(a=>!a.handled).length,0);
  }});
})();
