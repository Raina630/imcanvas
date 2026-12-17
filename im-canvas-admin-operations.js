(() => {
  'use strict';
  const {request, categories, statuses, noticeState} = window.IMOperations;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, key => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[key]));
  const fmt = value => value ? new Date(value).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'}).slice(0,16) : '—';
  const date = value => fmt(value).slice(0,10);
  const icon = (name) => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ({
    plus:'<path d="M12 5v14M5 12h14"/>',refresh:'<path d="M20.4 8A8.5 8.5 0 1 0 21 14M21 3v6h-6"/>',
    empty:'<path d="m3 13 4-7h10l4 7v6H3zM3 13h5l1.5 3h5L16 13h5"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>'
  })[name] + '</svg>';
  const options = values => Object.entries(values).map(([key,label]) => '<option value="' + esc(key) + '">' + esc(label) + '</option>').join('');
  const button = (name,label,symbol,primary = false) => '<button class="imo-btn' + (primary ? ' is-primary' : '') + '" type="button" data-op="' + name + '">' + (symbol ? icon(symbol) : '') + esc(label) + '</button>';
  const blank = (cols,label) => '<tr><td colspan="' + cols + '"><div class="imo-empty">' + icon('empty') + '<span>' + esc(label) + '</span></div></td></tr>';
  const table = (columns,min) => '<div class="imo-scroll"><table style="min-width:' + min + 'px"><thead><tr>' +
    columns.map(text => '<th scope="col">' + esc(text) + '</th>').join('') + '</tr></thead><tbody></tbody></table></div>';
  function mount(container,title,body) {
    const view = document.createElement('section');
    view.className = 'imo-page';
    view.innerHTML = '<h1>' + title + '</h1>' + body + '<p class="imo-status" role="status" hidden></p>';
    container.replaceChildren(view);
    return view;
  }
  function message(view, text) {
    const slot = view.querySelector('.imo-status');
    slot.hidden = !text; slot.textContent = text;
  }
  const statusBadge = text => '<span class="imo-badge" data-tone="' + ({'发布中':'success','待发布':'waiting','待处理':'waiting','处理中':'active','已处理':'success'}[text] || 'neutral') + '">' + esc(text) + '</span>';
  function modal(view,title,fields,submitLabel,onSave) {
    const dialog = document.createElement('dialog');
    dialog.className = 'imo-dialog'; dialog.setAttribute('aria-label',title);
    dialog.innerHTML = '<form><header><h2>' + esc(title) + '</h2><button class="imo-icon" type="button" aria-label="关闭">' + icon('close') +
      '</button></header><div class="imo-fields">' + fields + '<p class="imo-error" role="alert" hidden></p></div>' +
      '<footer>' + button('cancel', onSave ? '取消' : '关闭') + (onSave ? '<button class="imo-btn is-primary" type="submit">' + esc(submitLabel) + '</button>' : '') + '</footer></form>';
    view.append(dialog);
    dialog.querySelector('header button').onclick = dialog.querySelector('[data-op="cancel"]').onclick = () => dialog.close();
    dialog.addEventListener('close',() => dialog.remove(),{once:true});
    dialog.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      const submit = dialog.querySelector('[type=submit]'), error = dialog.querySelector('.imo-error');
      if (!onSave || submit.disabled) return;
      submit.disabled = true; error.hidden = true;
      try { await onSave(new FormData(event.currentTarget), dialog); dialog.close(); }
      catch (cause) { error.textContent = cause.message; error.hidden = false; submit.disabled = false; }
    };
    dialog.showModal();
    dialog.querySelector('input:not([type=radio]), textarea, select')?.focus();
    return dialog;
  }
  function announceForm(view,departments,saved) {
    const radio = (name,value,label,selected = false) => '<label><input type="radio" name="' + name + '" value="' + value + '"' + (selected ? ' checked' : '') + '>' + label + '</label>';
    const group = (label,fields) => '<fieldset><legend>' + label + '</legend><div class="imo-choices">' + fields + '</div></fieldset>';
    const d = modal(view,'发布公告',
      '<label>标题<div class="imo-count-input"><input name="title" maxlength="40" placeholder="例如：周五晚 10 点系统维护" required><span data-counter="title">0 / 40</span></div></label>' +
      '<label>内容（可选）<textarea name="content" rows="3" maxlength="1000" placeholder="说明时间、影响范围及成员需要做什么"></textarea><span class="imo-count" data-counter="content">0 / 1000</span></label>' +
      group('发给谁',radio('audience','all','全体成员',true) + radio('audience','department','指定部门')) +
      '<label data-extra="department" hidden><span class="imo-sr">选择部门</span><select name="departmentId"><option value="">选择部门</option>' +
        departments.map(dept => '<option value="' + esc(dept.id) + '">' + esc(dept.name) + '</option>').join('') + '</select></label>' +
      group('提醒方式',radio('delivery','banner','底部横幅',true) + radio('delivery','popup','弹窗')) +
      '<small class="imo-help">成员也可以在通知面板中查看公告。</small>' +
      group('开始',radio('start','now','立即发布',true) + radio('start','scheduled','定时发布')) +
      '<label data-extra="start" hidden>开始时间（北京时间）<input type="datetime-local" name="startAt"></label>' +
      '<label>结束时间（可选，北京时间）<input type="datetime-local" name="endAt"><small>留空表示持续有效，可随时撤回。</small></label>',
      '发布', async data => {
        const toIso = value => value ? new Date(value + '+08:00').toISOString() : null;
        await request('announcements','POST',{title:data.get('title'),content:data.get('content'),delivery:data.get('delivery'),
          audience:data.get('audience'),departmentId:data.get('departmentId'),startAt:data.get('start') === 'scheduled' ? toIso(data.get('startAt')) : null,endAt:toIso(data.get('endAt'))});
        await saved('公告已保存。');
      });
    const form = d.querySelector('form');
    form.oninput = () => {
      for (const key of ['title','content']) d.querySelector('[data-counter="' + key + '"]').textContent = form.elements[key].value.length + ' / ' + form.elements[key].maxLength;
      for (const [name,show,control] of [['department',form.elements.audience.value === 'department','departmentId'],['start',form.elements.start.value === 'scheduled','startAt']]) {
        d.querySelector('[data-extra="' + name + '"]').hidden = !show;
        form.elements[control].required = show;
      }
    };
  }
  function renderAnnouncements(container) {
    const view = mount(container,'发布公告','<section class="imo-card"><div class="imo-toolbar"><p>向全体成员或指定部门发布公告。</p><div class="imo-actions">' +
      button('refresh','刷新','refresh') + button('new','发布公告','plus',true) + '</div></div>' +
      table(['公告','接收范围','生效时间（北京）','提醒方式','状态','操作'],680) + '</section>');
    const body = view.querySelector('tbody');
    let departments = [], items = [], sequence = 0;
    async function load(notice = '') {
      const token = ++sequence;
      const create = view.querySelector('[data-op="new"]');
      create.disabled = true; message(view,''); body.innerHTML = blank(6,'正在读取公告…');
      try {
        const data = await request('announcements');
        if (token !== sequence) return;
        departments = data.departments; items = data.items;
        body.innerHTML = items.length ? items.map(item => {
          const state = noticeState(item);
          return '<tr><td><button class="imo-link imo-title" type="button" data-detail="' + esc(item.id) + '">' + esc(item.title) + '</button></td><td>' +
            esc(item.departmentName || '全体成员') + '</td><td>' + esc(fmt(item.startAt)) + '<small>至 ' + esc(item.endAt ? fmt(item.endAt) : '长期有效') + '</small></td><td>' +
            (item.delivery === 'popup' ? '弹窗' : '底部横幅') + '</td><td>' + statusBadge(state) + '</td><td>' +
            (['发布中','待发布'].includes(state) ? '<button class="imo-link" type="button" data-withdraw="' + esc(item.id) + '">撤回</button>' : '—') + '</td></tr>';
        }).join('') : blank(6,'暂无公告');
        create.disabled = false; message(view,notice);
      } catch (error) { if (token === sequence) { body.innerHTML = blank(6,'公告加载失败'); message(view,error.message); } }
    }
    view.onclick = event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.dataset.op === 'refresh') load('已刷新公告。');
      if (target.dataset.op === 'new') announceForm(view, departments, load);
      const item = items.find(item => item.id === (target.dataset.withdraw || target.dataset.detail));
      if (target.dataset.withdraw && item) modal(view,'撤回公告','<p>撤回「' + esc(item.title) + '」后，成员将不再看到这条公告。</p>','确认撤回', async () => {
        await request('announcements/' + item.id + '/withdraw','POST',{}); await load('公告已撤回。');
      });
      if (target.dataset.detail && item) modal(view,'公告详情','<h3>' + esc(item.title) + '</h3><p class="imo-prose">' + esc(item.content || '无补充内容') +
        '</p><small>发布人　' + esc(item.author) + '　·　' + esc(fmt(item.createdAt)) + '</small>');
    };
    load();
  }
  function feedbackDetail(view,item,logOnly,saved,saveItem) {
    if (logOnly) return modal(view,'反馈日志','<pre>' + esc(JSON.stringify(item.diagnostics || {},null,2)) + '</pre>');
    const screenshots = (item.screenshots || []).filter(image => /^data:image\/(?:jpeg|png|gif|webp);base64,/i.test(image?.data || ''));
    const dialog = modal(view,'处理反馈','<dl><div><dt>提交人</dt><dd>' + esc(item.userName) + ' · ' + esc(fmt(item.createdAt)) + '</dd></div><div><dt>问题类型</dt><dd>' +
      esc(categories[item.category] || '其它问题') + '</dd></div><div><dt>所属画布</dt><dd>' + esc(item.projectTitle || '—') + '</dd></div>' +
      (item.contact ? '<div><dt>联系方式</dt><dd>' + esc(item.contact) + '</dd></div>' : '') + '</dl>' +
      '<section><h3>问题描述</h3><p class="imo-prose">' + esc(item.detail) + '</p></section>' +
      (screenshots.length ? '<div class="imo-images">' + screenshots.map(image => '<details><summary>' + esc(image.name || '查看截图') +
        '</summary><img alt="问题截图" src="' + esc(image.data) + '"></details>').join('') + '</div>' : '') +
      '<label>处理状态<select name="status">' + options(statuses) + '</select></label><label>处理备注（可选）<textarea rows="3" name="note" maxlength="1000">' +
      esc(item.note || '') + '</textarea></label>' + (item.handler ? '<small>上次由 ' + esc(item.handler) + ' 更新于 ' + esc(fmt(item.updatedAt)) + '</small>' : ''),
      '保存', async data => {
        await saveItem(item.id,{status:data.get('status'),note:data.get('note'),revision:item.revision || 0});
        await saved('已保存处理结果。');
      });
    dialog.querySelector('[name=status]').value = item.status;
  }
  function renderFeedback(container,params = {}) {
    const mockKey = 'imCanvas.feedback.adminDemo.v1';
    let mockRecords = window.IMOperations.mockFeedbackRecords();
    try {
      const saved = JSON.parse(localStorage.getItem(mockKey) || '[]');
      if (Array.isArray(saved)) mockRecords = mockRecords.map(item => {
        const previous = saved.find(record => record.id === item.id);
        return previous ? { ...item, status:statuses[previous.status] ? previous.status : item.status,
          note:typeof previous.note === 'string' ? previous.note : item.note, revision:Number.isSafeInteger(previous.revision) ? previous.revision : 0,
          handler:previous.handler, updatedAt:previous.updatedAt } : item;
      });
    } catch { /* Fresh examples remain available if stored demo preferences are unavailable. */ }
    const readItem = id => mockRecords.find(item => item.id === id) || request('feedback/' + encodeURIComponent(id));
    async function saveItem(id,input) {
      if (!mockRecords.some(item => item.id === id)) return request('feedback/' + encodeURIComponent(id),'PATCH',input);
      const records = JSON.parse(JSON.stringify(mockRecords)), session = window.IMAccess.session;
      const result = window.IMOperations.operate({resource:'feedback',id,method:'PATCH',input,
        profile:session.profile,departments:[],can:window.IMAccess.can,records});
      localStorage.setItem(mockKey,JSON.stringify(records)); mockRecords = records;
      return result;
    }
    const view = mount(container,'用户反馈','<form class="imo-card imo-filters"><div class="imo-filter-grid">' +
      '<label>状态<select name="status"><option value="">全部状态</option>' + options(statuses) + '</select></label>' +
      '<label>问题类型<select name="category"><option value="">全部类型</option>' + options(categories) + '</select></label>' +
      '<fieldset><legend>提交时间（北京）</legend><div class="imo-range"><input type="date" name="start" aria-label="开始日期"><span>至</span><input type="date" name="end" aria-label="结束日期"></div></fieldset>' +
      '<label>关键词<input name="keyword" type="search" placeholder="搜索用户名、描述或画布名"></label></div><div class="imo-actions">' +
      '<button class="imo-btn is-primary" type="submit">查询</button>' + button('reset','重置') + button('refresh','刷新','refresh') + '</div></form>' +
      '<section class="imo-card">' + table(['提交时间（北京）','用户','类型','问题描述','画布','日志','状态','操作'],810) + '<div class="imo-pager imm-pagination" hidden></div></section>');
    const form = view.querySelector('form'), body = view.querySelector('tbody'), pager = view.querySelector('.imo-pager');
    const filters = () => Object.fromEntries(new FormData(form));
    if (params.pending === '1') form.elements.status.value = 'pending';
    let records = [], query = filters(), page = 1, sequence = 0;
    function draw() {
      const {status,category,start,end,keyword} = query, term = keyword.trim().toLocaleLowerCase();
      const rows = records.filter(item => (!status || status === item.status) && (!category || category === item.category) &&
        (!start || date(item.createdAt) >= start) && (!end || date(item.createdAt) <= end) &&
        (!term || [item.userName,item.userId,item.detail,item.projectTitle].some(text => String(text || '').toLocaleLowerCase().includes(term))));
      const pages = Math.max(1,Math.ceil(rows.length / 15)); page = Math.min(page,pages);
      body.innerHTML = rows.length ? rows.slice((page - 1) * 15,page * 15).map(item => '<tr><td>' + esc(fmt(item.createdAt)) + '</td><td>' +
        esc(item.userName) + '</td><td>' + esc(categories[item.category] || '其它问题') + '</td><td><span class="imo-excerpt" title="' + esc(item.detail) + '">' +
        esc(item.detail) + '</span></td><td>' + esc(item.projectTitle || '—') + '</td><td>' + (item.hasLog ? '<button type="button" class="imo-link" data-log="' +
        esc(item.id) + '">查看</button>' : '—') + '</td><td>' + statusBadge(statuses[item.status] || '待处理') + '</td><td><button type="button" class="imo-link" data-feedback="' +
        esc(item.id) + '">处理</button>' + (item.hasMaterial ? '<button type="button" class="imo-link" data-material="' + esc(item.id) + '">查看素材</button>' : '') + '</td></tr>').join('') : blank(8,records.length ? '没有符合条件的反馈' : '暂无用户反馈');
      pager.hidden = false;
      pager.innerHTML = '<span>共 ' + rows.length + ' 条</span><button class="imo-btn" type="button" data-op="prev" aria-label="上一页"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button><span class="imm-page-number">' + page + ' / ' + pages + '</span><button class="imo-btn" type="button" data-op="next" aria-label="下一页"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>';
      pager.querySelector('[data-op=prev]').disabled = page <= 1; pager.querySelector('[data-op=next]').disabled = page >= pages;
    }
    async function load(notice = '') {
      const token = ++sequence;
      body.innerHTML = blank(8,'正在读取反馈…'); message(view,'');
      try { const items = await request('feedback'); if (token !== sequence) return;
        records = [...items.filter(item => !mockRecords.some(mock => mock.id === item.id)), ...mockRecords.map(window.IMOperations.feedbackSummary)]
          .sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)); draw(); message(view,notice); }
      catch (error) { if (token === sequence) { body.innerHTML = blank(8,'反馈加载失败'); message(view,error.message); } }
    }
    form.onsubmit = event => {
      event.preventDefault(); const next = filters();
      if (next.start && next.end && next.start > next.end) return message(view,'结束日期须晚于或等于开始日期。');
      message(view,''); query = next; page = 1; draw();
    };
    view.onclick = async event => {
      const target = event.target.closest('button'); if (!target) return;
      if (target.dataset.op === 'reset') { form.reset(); form.elements.status.value = ''; query = filters(); page = 1; draw(); message(view,''); }
      if (target.dataset.op === 'refresh') load('已刷新反馈。');
      if (target.dataset.op === 'prev') { page--; draw(); }
      if (target.dataset.op === 'next') { page++; draw(); }
      const id = target.dataset.feedback || target.dataset.log || target.dataset.material;
      if (id) {
        target.disabled = true;
        try {
          const item = await readItem(id);
          if (!view.isConnected) return;
          if (target.dataset.material) {
            const material = item.material, detail = window.IMAssetDetail;
            if (!material?.src || !detail) throw Error('素材暂不可用，请刷新后重试。');
            if (material.type === 'video') detail.openVideoFullscreen(material);
            else detail.openImageFullscreen(material);
          } else feedbackDetail(view,item,Boolean(target.dataset.log),load,saveItem);
        }
        catch (error) { message(view,error.message); }
        finally { target.disabled = false; }
      }
    };
    load();
  }
  window.IMAdminOperations = Object.freeze({renderAnnouncements,renderFeedback,pendingFeedback:async () => (await request('feedback/pending')).count});
})();
