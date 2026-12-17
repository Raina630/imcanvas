/* Generation, point transactions and task logs share the same workspace records. */
(() => {
  'use strict';
  const DAY = 86400000, ZONE = 8 * 3600000;
  const unassigned = '__unassigned__';
  const dateOf = time => new Date(Number(time) + ZONE).toISOString().slice(0, 10);
  const clock = time => new Date(Number(time) + ZONE).toISOString().slice(0, 19).replace('T', ' ');
  const number = value => Number(value || 0).toLocaleString('zh-CN', { maximumFractionDigits: 1 });
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const tabNames = { stats: '生成统计', credits: '算力点日志', tasks: '任务日志' };
  const validDate = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) ? value : '';
  const matches = (text, query) => String(text).toLocaleLowerCase().includes(String(query || '').trim().toLocaleLowerCase());

  function demoTasks(members) {
    // Anchor the fixture on first use so refreshing never rewrites sample history.
    const key = 'im.canvas.usage.sampleDate.v1';
    let anchor = Date.now();
    try {
      const saved = Number(localStorage.getItem(key));
      if (saved > 0 && saved <= anchor) anchor = saved;
      else localStorage.setItem(key, String(anchor));
    } catch { /* The read-only demo can still display its sample data. */ }
    const ids = ['hmy', 'demo-brand', 'demo-member', 'demo-product', 'demo-sales', 'demo-strategy'].filter(id => members.has(id));
    if (!ids.length) return [];
    const start = Date.parse(dateOf(anchor) + 'T00:00:00+08:00');
    const options = [
      ['图片', 'Seedream 5.0 Lite', 8, '生成产品主视觉'], ['文本', 'GVLM 3.1', 3, '撰写活动文案'],
      ['视频', 'Seedance 2.0', 54, '生成试驾短片'], ['图片', 'Nano Banana Pro', 10, '生成座舱细节图'],
      ['音频', 'Seed Audio', 6, '生成旁白音频']
    ];
    const counts = [8, 9, 6, 11, 7, 4, 5, 3, 6, 4, 7, 6, 2, 4];
    const tasks = [];
    counts.forEach((count, day) => {
      for (let i = 0; i < count; i++) {
        const n = tasks.length, [kind, model, unitCost, prompt] = options[(n + day) % options.length];
        const failed = n % 13 === 6;
        const quantity = kind === '图片' ? 1 + n % 3 : 1;
        const range = day ? DAY * .75 : Math.max(1, anchor - start);
        const time = start - day * DAY + Math.floor(range * (i + 1) / (count + 1));
        const cost = unitCost * quantity;
        tasks.push({ id: 'DEMO-' + dateOf(time).replaceAll('-', '') + '-' + String(n + 1).padStart(4, '0'),
          userId: ids[(n + day * 2) % ids.length], logId: 'demo-log-' + String(n + 1).padStart(5, '0'), time, kind, model, result: failed ? '失败' : '成功', quantity,
          duration: kind === '视频' ? (n % 2 ? 5 : 10) : 0, elapsed: 4 + n * 7 % 120,
          source: n % 4 ? '个人' : '项目', cost, refund: failed ? cost : 0,
          ...(kind === '视频' && !failed ? { media: 'assets/videos/real-ls8-family.mp4' } : {}),
          request: { prompt, model, quantity, ...(kind === '视频' ? { duration: n % 2 ? 5 : 10 } : {}) } });
      }
    });
    return tasks;
  }

  function departmentIndex(directory) {
    const items = new Map(directory.departments.map(d => [d.id, d]));
    const lineage = new Map();
    function ancestors(id) {
      if (lineage.has(id)) return lineage.get(id);
      const found = new Set();
      for (let d = items.get(id); d && !found.has(d.id); d = items.get(d.parentId)) found.add(d.id);
      const path = [...found]; lineage.set(id,path); return path;
    }
    return { items, ancestors, path: id => [...ancestors(id)].reverse().map(key => items.get(key).name).join(' / '),
      memberships: member => new Set((member?.departmentIds || []).flatMap(ancestors)),
      belongs(member,id) {
        const keys = member?.departmentIds || [];
        if (id === unassigned) return !keys.some(key => items.has(key));
        return !id || keys.some(key => ancestors(key).includes(id));
      } };
  }

  async function load() {
    const { directory } = await IMAccess.settings();
    const members = new Map(directory.members.map(member => [member.id, member]));
    const demo = IMAccess.session.mode === 'local';
    let tasks;
    if (demo) {
      tasks = demoTasks(members);
      if (location.protocol !== 'file:') {
        const response = await fetch(new URL('api/night-batches/usage', document.baseURI), { credentials:'same-origin', cache:'no-store' });
        if (response.ok) {
          const report = await response.json();
          if (!Array.isArray(report.tasks)) throw Error('未能读取跑批记录');
          tasks.push(...report.tasks);
        } else if (response.status !== 404) throw Error('未能读取跑批记录，请刷新后重试。');
      }
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith('im.canvas.usage.preview.')) continue;
        const task = JSON.parse(localStorage.getItem(key));
        if (task?.id && Number.isFinite(task.time) && members.has(task.userId)) tasks.push(task);
      }
    } else {
      const response = await fetch(new URL('api/usage/report', document.baseURI), { credentials: 'same-origin', cache: 'no-store' });
      const report = await response.json();
      if (!response.ok || !Array.isArray(report.tasks)) throw Error(report.error || '暂时无法读取用量记录');
      tasks = report.tasks;
    }
    return { demo, directory, members, departments: departmentIndex(directory), tasks: tasks.sort((a,b) => b.time - a.time) };
  }

  function statistics(tasks) {
    const finished = tasks.filter(task => task.result === '成功' || task.result === '失败');
    const failed = finished.filter(task => task.result === '失败').length;
    return { generations: finished.length, failed, failureRate: finished.length ? 100 * failed / finished.length : 0,
      active: new Set(finished.map(t => t.userId)).size,
      credits: tasks.reduce((total,t) => total + t.cost - t.refund, 0) };
  }

  async function overview() {
    if (IMAccess.session.mode !== 'local' && !IMAccess.can('usage.view')) {
      const response = await fetch(new URL('api/usage/overview', document.baseURI), {credentials:'same-origin',cache:'no-store'});
      const report = await response.json();
      if (!response.ok || !Array.isArray(report.days) || !Array.isArray(report.departments)) {
        throw Error(report.error || report.message || '暂时无法读取总览数据');
      }
      return report;
    }
    const { demo, tasks, members, departments } = await load();
    const now = Date.now(), dates = Array.from({ length: 7 }, (_,i) => dateOf(now - (6-i) * DAY));
    const weekTasks = tasks.filter(task => dateOf(task.time) >= dates[0] && dateOf(task.time) <= dates[6]);
    const byDay = dates.map(date => ({ date, ...statistics(weekTasks.filter(task => dateOf(task.time) === date)) }));
    const all = [...departments.items.values()];
    let roots = all.filter(d => !d.parentId || !departments.items.has(d.parentId));
    // A directory can include an organization container above the operating departments.
    if (roots.length === 1 && ![...members.values()].some(m => m.departmentIds?.includes(roots[0].id))) {
      const children = all.filter(d => d.parentId === roots[0].id);
      if (children.length) roots = children;
    }
    const grouped = [...roots,{id:unassigned,name:'未分配部门'}].map(d => ({
      id:d.id, name:d.name, ...statistics(weekTasks.filter(t => departments.belongs(members.get(t.userId), d.id)))
    })).filter(group => group.generations || group.credits);
    return { demo, today: byDay[6], week: statistics(weekTasks), days: byDay,
      departments: grouped.sort((a,b) => b.credits - a.credits) };
  }

  function transactions(tasks, demo) {
    const balances = new Map(), ledger = [];
    function post(task, type, delta) {
      const balanceKey = task.source + '.' + task.userId;
      const balance = demo ? (balances.get(balanceKey) ?? 3000) + delta : null;
      balances.set(balanceKey, balance);
      ledger.push({ ...task, type, delta, balance, note: (delta < 0 ? '生成' : '返还') + task.kind + ' · ' + task.id });
    }
    [...tasks].sort((a,b) => a.time - b.time).forEach(task => {
      if (task.cost) post(task, '模型消费', -task.cost);
      if (task.refund) post(task, '失败返还', task.refund);
    });
    return ledger.reverse();
  }

  const generationFields = [['generations','生成次数'],['successVideo','成功视频'],['successDuration','成功时长（秒）'],
    ['failVideo','失败视频'],['failDuration','失败时长（秒）'],['images','图片'],['audio','音频'],['text','文本'],['credits','消耗算力点']];
  const creditFields = [['spent','总消费'],['returned','总返还'],['net','净消耗'],['count','笔数']];
  function generationRow(tasks) {
    const row = { ...statistics(tasks), successVideo:0, successDuration:0, failVideo:0, failDuration:0, images:0, audio:0, text:0 };
    for (const task of tasks) {
      const success = task.result === '成功';
      if ((task.kind === '视频' || task.kind === '剪辑') && (success || task.result === '失败')) {
        row[success ? 'successVideo' : 'failVideo'] += task.quantity;
        row[success ? 'successDuration' : 'failDuration'] += task.duration;
      }
      if (success && ['图片','音频','文本'].includes(task.kind)) row[{图片:'images',音频:'audio',文本:'text'}[task.kind]] += task.quantity;
    }
    return row;
  }
  function creditRow(rows) {
    let spent = 0, returned = 0;
    rows.forEach(row => { if (row.delta < 0) spent -= row.delta; else returned += row.delta; });
    return { spent, returned, net: spent - returned, count: rows.length };
  }
  function groupBy(items, key) {
    const groups = new Map();
    items.forEach(item => { if (!groups.has(item[key])) groups.set(item[key], []); groups.get(item[key]).push(item); });
    return groups;
  }
  function download(title, headers, rows) {
    const value = raw => {
      let text = String(raw ?? '');
      if (typeof raw === 'string' && /^[\s]*[=+@-]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    const url = URL.createObjectURL(new Blob(['\ufeff' + [headers, ...rows].map(row => row.map(value).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8;'}));
    const link = document.createElement('a'); link.href = url; link.download = title + '-' + dateOf(Date.now()) + '.csv';
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  const pressed = value => value ? 'true' : 'false';
  const iconPaths = { refresh:'<path d="M20.4 8A8.5 8.5 0 1 0 21 14M21 3v6h-6"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>', search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>', chevron:'<path d="m6 9 6 6 6-6"/>', 'chevron-left':'<path d="m15 6-6 6 6 6"/>', 'chevron-right':'<path d="m9 6 6 6-6 6"/>' };
  const icon = key => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + iconPaths[key] + '</svg>';
  const options = (entries, selected) => entries.map(([value,label]) => '<option value="' + escape(value) + '"' + (value === selected ? ' selected' : '') + '>' + escape(label) + '</option>').join('');
  function render(container, initial = {}) {
    const view = document.createElement('section');
    view.className = 'im-usage';
    view.setAttribute('aria-label', '用量分析');
    container.replaceChildren(view);
    let tab = Object.hasOwn(tabNames, initial.tab || '') ? initial.tab : 'stats';
    let dimension = initial.department ? 'person' : 'department';
    let data, busy = false, alive = true;
    const defaults = key => ({ department:'', member:'', query:'', type:'', result:'', model:'', source:'',
      start:key === 'stats' ? dateOf(Date.now() - 6*DAY) : '', end:key === 'stats' ? dateOf(Date.now()) : '' });
    const filters = Object.fromEntries(Object.keys(tabNames).map(key => [key, defaults(key)]));
    const first = filters[tab];
    first.department = String(initial.department || '');
    const departmentDrafts = Object.fromEntries(Object.keys(tabNames).map(key => [key, filters[key].department]));
    if (validDate(initial.start)) first.start = initial.start;
    if (validDate(initial.end)) first.end = initial.end;
    let pages = {}, sizes = {}, sorts = {}, exports = new Map(), departmentOpen = false, departmentExpanded = [], departmentQuery = '';
    const nameFor = id => data.members.get(id)?.name || id;
    const departmentFor = member => (member?.departmentIds || []).map(id => data.departments.items.get(id)?.name).filter(Boolean).join('、') || '未分配部门';
    const filterRows = (rows, f) => rows.filter(row => {
      const member = data.members.get(row.userId), date = dateOf(row.time);
      return data.departments.belongs(member, f.department) && matches([nameFor(row.userId), row.userId, member?.account].join(' '), f.member) &&
        (!f.start || date >= f.start) && (!f.end || date <= f.end) && (!f.source || f.source === row.source) &&
        (!f.type || f.type === (row.type || row.kind)) && (!f.result || f.result === row.result) && matches(row.model,f.model) &&
        matches([nameFor(row.userId), row.userId, row.model, row.id, row.logId, row.note, JSON.stringify(row.request)].join(' '), f.query);
    });
    function departmentCascade() {
      const all = [...data.departments.items.values()];
      let roots = all.filter(department => !department.parentId || !data.departments.items.has(department.parentId));
      if (roots.length === 1 && ![...data.members.values()].some(member => member.departmentIds?.includes(roots[0].id))) {
        const children = all.filter(department => department.parentId === roots[0].id);
        if (children.length) roots = children;
      }
      const children = new Map();
      for (const department of all) {
        if (!children.has(department.parentId)) children.set(department.parentId, []);
        children.get(department.parentId).push(department);
      }
      return { roots, children };
    }
    function cascadePath(id, roots) {
      if (!id) return [];
      if (id === unassigned) return [id];
      const path = [...data.departments.ancestors(id)].reverse();
      const first = path.findIndex(key => roots.some(root => root.id === key));
      return first < 0 ? [] : path.slice(first, first + 3);
    }
    function departmentLabel(id) {
      if (!id) return '全部部门';
      if (id === unassigned) return '未分配部门';
      return data.departments.items.has(id) ? data.departments.path(id) : '全部部门';
    }
    function departmentSearchEntries() {
      const tree = departmentCascade(), entries = [{id:'', name:'全部部门', label:'全部部门'}], seen = new Set();
      const visit = department => {
        const id = String(department.id);
        if (seen.has(id)) return;
        seen.add(id);
        entries.push({id, name:department.name, label:data.departments.path(id)});
        (tree.children.get(id) || []).forEach(visit);
      };
      tree.roots.forEach(visit);
      if ([...data.members.values()].some(member => data.departments.belongs(member,unassigned))) {
        entries.push({id:unassigned, name:'未分配部门', label:'未分配部门'});
      }
      return entries;
    }
    function departmentSearchResults() {
      const query = departmentQuery.trim().toLocaleLowerCase().replace(/\s+/g, '');
      if (!query) return '';
      const entries = departmentSearchEntries().filter(entry =>
        (entry.label + ' ' + entry.name).toLocaleLowerCase().replace(/\s+/g, '').includes(query));
      const rows = entries.map(entry => '<button type="button" role="option" data-department-select="' + escape(entry.id) + '" aria-selected="' + pressed(entry.id === departmentDrafts[tab]) + '"><span>' + escape(entry.label) + '</span>' +
        (entry.id === departmentDrafts[tab] ? '<span class="iu-department-check" aria-hidden="true">✓</span>' : '') + '</button>').join('');
      return '<div class="iu-department-search-results" role="listbox" aria-label="搜索部门结果">' + rows + (rows ? '' : '<p class="iu-department-no-match" role="status">未找到匹配部门</p>') + '</div>';
    }
    function departmentPanelContent() {
      const searchResults = departmentSearchResults();
      if (searchResults) return searchResults;
      const tree = departmentCascade(), selectedPath = cascadePath(departmentDrafts[tab], tree.roots);
      const all = [...tree.roots];
      if ([...data.members.values()].some(member => data.departments.belongs(member,unassigned))) all.push({id:unassigned,name:'未分配部门'});
      const option = (id, label, level, { selected = false, expandable = false, expanded = false } = {}) =>
        '<div class="iu-cascade-option' + (expanded ? ' is-expanded' : '') + '" data-level="' + level + '" data-department-id="' + escape(id) + '"' + (expandable ? ' data-expandable="true"' : '') +
        '><button type="button" class="iu-cascade-name" data-department-select="' + escape(id) + '" aria-pressed="' + pressed(selected) + '"><span>' + escape(label) + '</span>' +
        (selected ? '<span class="iu-cascade-check" aria-hidden="true">✓</span>' : '') + '</button>' +
        (expandable ? '<button type="button" class="iu-cascade-expand" data-department-expand="' + escape(id) + '" data-level="' + level + '" aria-label="展开 ' + escape(label) + '" aria-expanded="' + pressed(expanded) + '"><span aria-hidden="true">›</span></button>' : '') + '</div>';
      let html = '<div class="iu-cascade-columns">';
      for (let level = 0; level < 3; level++) {
        let entries = all;
        let parentId = '';
        if (level > 0) {
          parentId = departmentExpanded[level - 1];
          if (!parentId) break;
          entries = tree.children.get(parentId) || [];
          if (!entries.length) break;
        }
        html += '<section class="iu-cascade-column" aria-label="' + (level + 1) + '级部门" data-level="' + level + '"><div class="iu-cascade-list">';
        if (level === 0) html += option('', '全部部门', level, {selected:!selectedPath.length});
        else html += option(parentId, '全部', level, {selected:selectedPath[level - 1] === parentId && !selectedPath[level]});
        for (const department of entries) {
          const id = String(department.id), children = tree.children.get(id) || [], expandable = level < 2 && children.length > 0;
          const selected = selectedPath[level] === id, expanded = departmentExpanded[level] === id;
          html += option(id, department.name, level, {selected, expandable, expanded});
        }
        html += '</div></section>';
      }
      return html + '</div>';
    }
    function departmentPickerField() {
      const open = departmentOpen ? '' : ' hidden';
      const selected = departmentDrafts[tab], selectedLabel = departmentLabel(selected), value = departmentOpen && departmentQuery ? departmentQuery : selectedLabel;
      return '<div class="iu-department-picker"><span class="iu-field-label">部门</span><div class="iu-department-control" data-selected="' + pressed(Boolean(selected)) + '" data-query-active="' + pressed(Boolean(departmentQuery)) + '"><input type="text" data-department-query role="combobox" aria-label="部门：' + escape(selectedLabel) + '" aria-haspopup="dialog" aria-controls="iu-department-panel" aria-expanded="' + pressed(departmentOpen) + '" autocomplete="off" placeholder="全部部门" value="' + escape(value) + '"><button type="button" data-department-open aria-label="展开部门筛选" aria-expanded="' + pressed(departmentOpen) + '">' + icon('search') + icon('chevron') + '</button>' +
        (selected ? '<button type="button" class="iu-department-clear" data-department-clear aria-label="清空部门筛选" title="清空部门筛选">' + icon('close') + '</button>' : '') + '</div><div id="iu-department-panel" class="iu-department-panel" role="dialog" aria-label="选择部门"' + open + '>' +
        departmentPanelContent() + '</div></div>';
    }
    function syncDepartmentControl(preserveInput = false) {
      const control = view.querySelector('.iu-department-control'), input = view.querySelector('[data-department-query]');
      if (!control || !input) return;
      const selected = departmentDrafts[tab];
      control.dataset.selected = pressed(Boolean(selected));
      control.dataset.queryActive = pressed(Boolean(departmentQuery));
      input.setAttribute('aria-expanded', pressed(departmentOpen));
      input.setAttribute('aria-label', '部门：' + departmentLabel(selected));
      if (!preserveInput) input.value = departmentOpen && departmentQuery ? departmentQuery : departmentLabel(selected);
    }
    function renderDepartmentPanel() {
      const panel = view.querySelector('.iu-department-panel');
      if (!panel) return;
      const columns = panel.querySelector('.iu-cascade-columns');
      const scrollLeft = columns?.scrollLeft || 0, scrollTop = columns?.scrollTop || 0;
      panel.innerHTML = departmentPanelContent();
      const nextColumns = panel.querySelector('.iu-cascade-columns');
      if (nextColumns) { nextColumns.scrollLeft = scrollLeft; nextColumns.scrollTop = scrollTop; }
      syncDepartmentControl(true);
    }
    function expandDepartment(level, id, focusNext = false) {
      const next = departmentExpanded.slice(0, level);
      next[level] = id;
      if (next.length === departmentExpanded.length && next.every((value,index) => value === departmentExpanded[index])) return;
      departmentExpanded = next;
      renderDepartmentPanel();
      if (focusNext) view.querySelector('.iu-cascade-column[data-level="' + (level + 1) + '"] .iu-cascade-name')?.focus({preventScroll:true});
    }
    function collapseDepartment(level) {
      if (departmentExpanded.length <= level) return;
      departmentExpanded = departmentExpanded.slice(0, level);
      renderDepartmentPanel();
    }
    function setDepartmentPicker(open, restoreFocus = false) {
      departmentOpen = open;
      departmentQuery = '';
      const input = view.querySelector('[data-department-query]'), panel = view.querySelector('.iu-department-panel');
      if (input) input.setAttribute('aria-expanded', pressed(open));
      if (panel) {
        if (open) {
          const tree = departmentCascade();
          departmentExpanded = cascadePath(departmentDrafts[tab], tree.roots).slice(0, 2);
          renderDepartmentPanel();
          panel.hidden = false;
        } else panel.hidden = true;
      }
      syncDepartmentControl();
      if (restoreFocus && input) input.focus({preventScroll:true});
    }
    function openDepartmentSearch(input) {
      departmentOpen = true;
      departmentQuery = input.value;
      const panel = view.querySelector('.iu-department-panel');
      if (!panel) return;
      const tree = departmentCascade();
      departmentExpanded = cascadePath(departmentDrafts[tab], tree.roots).slice(0, 2);
      panel.hidden = false;
      renderDepartmentPanel();
      input.value = departmentQuery;
      input.setSelectionRange(input.value.length, input.value.length);
    }
    function focusDepartmentOption(direction = 1) {
      const options = [...view.querySelectorAll('[data-department-select]')];
      if (!options.length) return;
      const current = options.indexOf(document.activeElement);
      const next = current < 0 ? (direction > 0 ? 0 : options.length - 1) : (current + direction + options.length) % options.length;
      options[next]?.focus({preventScroll:true});
    }
    function closeDepartmentPickerOutside(event) {
      if (departmentOpen && !event.target.closest?.('.iu-department-picker')) setDepartmentPicker(false);
    }
    function closeDepartmentPickerOnEscape(event) {
      if (event.key === 'Escape' && departmentOpen) {
        event.preventDefault();
        setDepartmentPicker(false, true);
      }
    }
    function filtersForm() {
      const f = filters[tab];
      const select = (key,label,list,all) => '<label>' + label + '<select name="' + key + '">' + options([['',all], ...list], f[key]) + '</select></label>';
      const input = (key,label,placeholder) => '<label>' + label + '<input type="search" name="' + key + '" value="' + escape(f[key]) + '" placeholder="' + placeholder + '"></label>';
      const choices = list => list.map(value => [value,value]);
      const fields = [departmentPickerField(),
        input('member','成员','姓名、账号或 ID')];
      if (tab !== 'stats') {
        fields.push(input('query','关键词',tab === 'credits' ? '备注或关联 ID' : '任务号、模型或请求内容'),
          select('type','类型',choices(tab === 'credits' ? ['模型消费','失败返还'] : ['文本','图片','视频','音频','剪辑']), '全部类型'),
          input('model','模型','输入模型名称'));
        if (tab === 'tasks') fields.push(select('result','结果',choices(['成功','失败','待执行']), '全部结果'));
        const sourceRows = tab === 'tasks' ? data.tasks : data.ledger;
        fields.push(select('source','来源',choices([...new Set(sourceRows.map(row => row.source))]), '全部来源'));
      }
      fields.push('<fieldset class="iu-dates"><legend>时间范围</legend><input aria-label="开始日期" type="date" name="start" value="' + escape(f.start) + '"><span>至</span><input aria-label="结束日期" type="date" name="end" value="' + escape(f.end) + '"></fieldset>');
      return '<form class="iu-card iu-filters"><div class="iu-filter-head"><div><h2>' + tabNames[tab] + '</h2>' +
        (tab === 'stats' ? '<p>按部门或个人查看生成数量、视频时长与净消耗。</p>' : '') + '</div><small>' +
        (data.demo ? '含本地演示数据 · ' : '') + '北京时间</small></div><div class="iu-fields">' + fields.join('') +
        '</div><div class="iu-actions"><button type="submit" class="iu-primary">' + icon('search') + '查询</button><button type="button" data-reset>重置</button><button type="button" data-refresh>' + icon('refresh') + '刷新</button></div></form>';
    }
    function table(id, title, cols, allRows, { total, segment = '', empty = '当前条件下暂无记录' } = {}) {
      const sort = sorts[id];
      let rows = allRows;
      if (sort) rows = [...rows].sort((a,b) => (typeof a[sort.key] === 'number' ? a[sort.key] - b[sort.key] :
        String(a[sort.key] || '').localeCompare(String(b[sort.key] || ''),'zh-CN')) * sort.direction);
      const size = sizes[id] || 10, pageCount = Math.max(1, Math.ceil(rows.length / size));
      const page = Math.min(pages[id] || 1, pageCount);
      const csvCols = cols.filter(col => col.key !== 'actions');
      exports.set(id, { title, headers:csvCols.map(col=>col.label), rows:rows.map(row => csvCols.map(col => row[col.key])) });
      function bodyRow(row) {
        return '<tr>' + cols.map(col=>'<td' + (col.numeric ? ' class="iu-num"' : '') + '>' + (col.render ? col.render(row) :
          col.numeric ? number(row[col.key]) : escape(row[col.key])) + '</td>').join('') + '</tr>';
      }
      const headings = cols.map(col => '<th scope="col"' + (col.numeric ? ' class="iu-num"' : '') +
        (sort?.key === col.key ? ' aria-sort="' + (sort.direction === 1 ? 'ascending' : 'descending') + '"' : '') + '>' +
        (col.numeric ? '<button type="button" data-sort="' + id + '" data-key="' + col.key + '">' + escape(col.label) + '<span aria-hidden="true"> ' +
          (sort?.key === col.key ? sort.direction === 1 ? '↑' : '↓' : '↕') + '</span></button>' : escape(col.label)) + '</th>').join('');
      return '<section class="iu-card iu-results"><header><div><h2>' + title + '</h2><span>' + number(rows.length) + ' 条</span></div>' +
        '<button type="button" data-export="' + id + '"' + (rows.length ? '' : ' disabled') + '>' + icon('download') + '导出' + (id === 'ledger' ? '明细' : '') + '</button></header>' + segment +
        '<div class="iu-table-scroll" tabindex="0" aria-label="' + title + '"><table><thead><tr>' + headings + '</tr></thead><tbody>' +
        (rows.length ? rows.slice((page-1)*size, page*size).map(bodyRow).join('') : '<tr><td colspan="' + cols.length + '"><div class="iu-empty">' + escape(empty) + '</div></td></tr>') +
        '</tbody>' + (total ? '<tfoot>' + bodyRow(total) + '</tfoot>' : '') + '</table></div>' +
        '<footer class="imm-pagination"><span>共 ' + number(rows.length) + ' 条</span><button type="button" aria-label="上一页" data-page="' + id + '" data-next="' + (page-1) + '" ' +
        (page <= 1 ? 'disabled' : '') + '>' + icon('chevron-left') + '</button><strong>' + page + ' / ' + pageCount + '</strong><button type="button" aria-label="下一页" data-page="' + id + '" data-next="' + (page+1) + '" ' +
        (page >= pageCount ? 'disabled' : '') + '>' + icon('chevron-right') + '</button></footer></section>';
    }
    const numberCols = fields => fields.map(([key,label]) => ({ key,label,numeric:true }));
    function statsPanel() {
      const f = filters.stats, tasks = filterRows(data.tasks,f), byPerson = groupBy(tasks,'userId');
      const members = [...data.members.values()].filter(m => data.departments.belongs(m,f.department) && matches([m.name,m.account,m.id].join(' '),f.member));
      const personal = dimension === 'person';
      const cols = personal ? [{key:'name',label:'成员'}, {key:'department',label:'所属部门'}] : [{key:'name',label:'部门',
        render:row => row.deptId ? '<button type="button" class="iu-link" data-drill="' + escape(row.deptId) + '">' + escape(row.name) + '</button>' : escape(row.name)}, {key:'people',label:'成员数',numeric:true}];
      let rows;
      if (personal) {
        rows = members.map(m=>({name:m.name, department:departmentFor(m), ...generationRow(byPerson.get(m.id) || [])}));
      } else {
        const buckets = new Map();
        for (const department of data.directory.departments) {
          if (!f.department || data.departments.belongs({departmentIds:[department.id]}, f.department)) {
            buckets.set(department.id,{name:data.departments.path(department.id), people:0, tasks:[]});
          }
        }
        for (const member of members) {
          const ids = data.departments.memberships(member);
          if (!ids.size) {
            ids.add(unassigned);
            if (!buckets.has(unassigned)) buckets.set(unassigned,{name:'未分配部门',people:0,tasks:[]});
          }
          for (const id of ids) {
            const group = buckets.get(id);
            if (!group) continue;
            group.people++;
            for (const task of byPerson.get(member.id) || []) group.tasks.push(task);
          }
        }
        rows = [...buckets].filter(([,group])=>!f.member || group.people).map(([deptId,group])=>({
          deptId, name:group.name, people:group.people, ...generationRow(group.tasks)
        }));
      }
      const segment = '<div class="iu-dim-row"><div class="iu-segment" aria-label="汇总维度">' + [['department','部门用量'],['person','个人用量']].map(([key,label]) =>
        '<button type="button" data-dimension="' + key + '" aria-pressed="' + pressed(key === dimension) + '">' + label + '</button>').join('') + '</div>' +
        (!personal ? '<small>部门含下级成员，合计按成员去重</small>' : '') + '</div>';
      return table('stats','生成用量汇总', [...cols,...numberCols(generationFields)], rows, {segment, total:{name:'合计',department:'',people:members.length, ...generationRow(tasks)}});
    }
    function creditsPanel() {
      const rows = filterRows(data.ledger, filters.credits), totals = creditRow(rows);
      const badges = '<div class="iu-metrics">' + creditFields.map(([key,label])=>'<article class="iu-card"><span>' + label + '</span><strong class="iu-' + key + '">' +
        number(totals[key]) + '</strong></article>').join('') + '</div>';
      const summary = (key, column, title) => {
        const rowsBy = [...groupBy(rows,key)].map(([k,list])=>({name:key === 'userId' ? nameFor(k) : k,...creditRow(list)})).sort((a,b) => b.spent - a.spent);
        return table(key,title,[{key:'name',label:column}, ...numberCols(creditFields)], rowsBy);
      };
      const detail = rows.map(t=>({...t,name:nameFor(t.userId), date:clock(t.time), admin:'系统', balanceText:t.balance == null ? '—' : t.balance}));
      return badges + summary('userId','成员','成员用量汇总') + summary('model','模型','按模型用量汇总') +
        table('ledger','明细流水',[{key:'name',label:'成员'}, {key:'userId',label:'用户 ID'}, {key:'type',label:'类型'}, {key:'model',label:'模型'},
          {key:'source',label:'来源'}, {key:'delta',label:'变动',numeric:true,render:t=>'<span class="iu-' + (t.delta < 0 ? 'spent' : 'returned') + '">' + (t.delta>0?'+':'') + number(t.delta) + '</span>'},
          {key:'balanceText',label:'余额'}, {key:'admin',label:'操作管理员'}, {key:'note',label:'备注'}, {key:'date',label:'创建时间'}], detail);
    }
    function tasksPanel() {
      const items = filterRows(data.tasks, filters.tasks).map(t=>({...t,date:clock(t.time),name:nameFor(t.userId),dept:departmentFor(data.members.get(t.userId)),
        logId:t.logId || '—', settlement:t.cost ? (t.refund ? '返还 ' + t.refund : '扣 ' + t.cost) : '未计费', elapsedText:t.elapsed == null ? '—' : number(t.elapsed) + ' 秒'}));
      return table('tasks','任务明细',[{key:'date',label:'时间'},{key:'name',label:'成员'},{key:'dept',label:'部门'},{key:'kind',label:'类型'},{key:'model',label:'模型'},
        {key:'id',label:'任务号',render:t=>'<span class="iu-id" title="' + escape(t.id) + '">' + escape(t.id) + '</span>'},
        {key:'logId',label:'LogID'},{key:'source',label:'来源'},{key:'result',label:'结果',render:t=>'<span class="iu-status ' + (t.result==='成功'?'ok':t.result==='失败'?'bad':'') + '">' + escape(t.result) + '</span>'},
        {key:'settlement',label:'结算'},{key:'elapsedText',label:'用时'},{key:'actions',label:'操作',render:t=>
          (t.media ? '<button type="button" class="iu-link" data-video="' + escape(t.id) + '">看视频</button>　' : '') +
          '<button type="button" class="iu-link" data-task="' + escape(t.id) + '">请求体</button>'}],items);
    }
    function draw() {
      exports = new Map();
      view.innerHTML = '<nav class="iu-tabs" aria-label="用量分析视图">' + Object.entries(tabNames).map(([key,label])=>
        '<button type="button" data-tab="' + key + '" aria-pressed="' + pressed(key === tab) + '">' + label + '</button>').join('') + '</nav>' +
        filtersForm() + (tab === 'stats' ? statsPanel() : tab === 'credits' ? creditsPanel() : tasksPanel()) + '<p class="iu-msg" role="status" hidden></p>';
    }
    function message(text) {
      const note = view.querySelector('.iu-msg');
      if (note) { note.textContent = text; note.hidden = false; }
    }
    async function reload() {
      if (busy) return;
      busy = true;
      view.setAttribute('aria-busy','true');
      if (!data) view.innerHTML = '<div class="iu-card iu-empty" role="status">正在读取用量…</div>';
      try {
        const next = await load();
        if (!alive) return;
        next.ledger = transactions(next.tasks,next.demo);
        const hadData = Boolean(data);
        data = next; draw();
        if (hadData) message('用量已刷新');
      } catch (error) {
        if (!alive) return;
        view.replaceChildren();
        const errorBox = document.createElement('div');
        errorBox.className = 'iu-card iu-empty'; errorBox.setAttribute('role','alert'); errorBox.textContent = error.message || '暂时无法读取用量';
        const retry = document.createElement('button'); retry.type = 'button'; retry.dataset.refresh = ''; retry.textContent = '重新加载';
        errorBox.append(retry); view.append(errorBox);
      } finally { busy = false; view.removeAttribute('aria-busy'); }
    }
    function taskDetails(id, showVideo = false) {
      const task = data.tasks.find(t=>t.id===id);
      if (!task) return;
      const d = document.createElement('dialog');
      const title = showVideo ? '生成视频' : '请求体';
      d.className = 'iu-dialog'; d.setAttribute('aria-labelledby','iu-dialog-title');
      d.innerHTML = '<header><h2 id="iu-dialog-title">' + title + '</h2><form method="dialog"><button aria-label="关闭" autofocus>×</button></form></header><p class="iu-dialog-meta"></p>';
      d.querySelector('.iu-dialog-meta').textContent = [task.model, task.kind, task.id].filter(Boolean).join(' · ');
      if (showVideo && task.media) {
        const video = document.createElement('video'); video.controls = true; video.playsInline = true;
        const url = new URL(task.media, document.baseURI);
        if (url.origin === location.origin && /\/(assets\/videos|api\/night-batches)\//.test(url.pathname)) video.src = url.href;
        d.append(video);
      } else {
        const pre = document.createElement('pre');
        pre.className = 'iu-request-json';
        pre.tabIndex = 0;
        pre.setAttribute('aria-label','JSON 请求体内容');
        pre.textContent = JSON.stringify(task.request && typeof task.request === 'object' ? task.request : {},null,2);
        d.append(pre);
      }
      view.append(d); d.addEventListener('close',() => d.remove(),{once:true}); d.showModal();
    }
    view.addEventListener('submit', event => {
      if (!event.target.matches('.iu-filters')) return;
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.target));
      values.department = departmentDrafts[tab] || '';
      if (values.start && values.end && values.start > values.end) {
        const field = event.target.elements.end; field.setCustomValidity('结束日期须晚于或等于开始日期'); field.reportValidity(); return;
      }
      Object.assign(filters[tab],values); pages={}; draw();
    });
    view.addEventListener('input',event => {
      const departmentInput = event.target.closest('[data-department-query]');
      if (departmentInput) {
        departmentQuery = departmentInput.value;
        if (!departmentOpen) openDepartmentSearch(departmentInput);
        else renderDepartmentPanel();
        departmentInput.value = departmentQuery;
        return;
      }
      if (['start','end'].includes(event.target.name)) event.target.form.elements.end.setCustomValidity('');
    });
    view.addEventListener('keydown', event => {
      const departmentInput = event.target.closest('[data-department-query]');
      if (!departmentInput) return;
      if (event.key === 'Escape' && departmentOpen) {
        event.preventDefault(); event.stopPropagation(); setDepartmentPicker(false, true); return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); event.stopPropagation();
        if (!departmentOpen) openDepartmentSearch(departmentInput);
        focusDepartmentOption(event.key === 'ArrowDown' ? 1 : -1); return;
      }
      if (event.key !== 'Enter') return;
      event.preventDefault(); event.stopPropagation();
      if (!departmentOpen) { openDepartmentSearch(departmentInput); return; }
      const query = departmentInput.value.trim();
      if (!query) return;
      const options = [...view.querySelectorAll('[data-department-select]')];
      const exact = options.find(option => option.querySelector('span')?.textContent === query);
      (exact || (options.length === 1 ? options[0] : null))?.click();
    });
    view.addEventListener('pointerover',event => {
      const option = event.target.closest('.iu-cascade-option[data-level]');
      if (!option || !view.contains(option) || option.contains(event.relatedTarget)) return;
      const level = Number(option.dataset.level);
      if (option.dataset.expandable === 'true') expandDepartment(level, option.dataset.departmentId);
      else collapseDepartment(level);
    });
    view.addEventListener('click',event => {
      const departmentInput = event.target.closest('[data-department-query]');
      if (departmentInput) {
        if (!departmentOpen) {
          setDepartmentPicker(true);
          requestAnimationFrame(() => departmentInput.select());
        }
        return;
      }
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      const action = button.dataset;
      if ('departmentOpen' in action) { setDepartmentPicker(!departmentOpen); return; }
      if ('departmentClear' in action) {
        departmentDrafts[tab] = '';
        setDepartmentPicker(false);
        draw();
        view.querySelector('[data-department-query]')?.focus({preventScroll:true});
        return;
      }
      if ('departmentSelect' in action) {
        departmentDrafts[tab] = action.departmentSelect;
        setDepartmentPicker(false);
        draw();
        view.querySelector('[data-department-query]')?.focus({preventScroll:true});
        return;
      }
      if ('departmentExpand' in action) {
        expandDepartment(Number(action.level), action.departmentExpand, true);
        return;
      }
      if ('refresh' in action) { setDepartmentPicker(false); reload(); return; }
      if (!data) return;
      if (action.tab) { setDepartmentPicker(false); tab=action.tab; draw(); view.querySelector('[data-tab="'+tab+'"]').focus({preventScroll:true}); }
      else if (action.dimension) { dimension=action.dimension; pages.stats=1; draw(); view.querySelector('[data-dimension="'+dimension+'"]').focus({preventScroll:true}); }
      else if (action.drill) { dimension='person'; filters.stats.department=action.drill; departmentDrafts.stats=action.drill; pages.stats=1; draw(); }
      else if ('reset' in action) { departmentDrafts[tab]=''; setDepartmentPicker(false); filters[tab] = defaults(tab); pages={}; draw(); }
      else if (action.page) { pages[action.page]=Number(action.next); draw(); }
      else if (action.sort) {
        const old=sorts[action.sort]; sorts[action.sort]={key:action.key,direction:old?.key===action.key ? -old.direction : -1};
        pages[action.sort]=1; draw();
      }
      else if (action.export) { const file=exports.get(action.export); if (file) download(file.title,file.headers,file.rows); }
      else if (action.task) taskDetails(action.task);
      else if (action.video) taskDetails(action.video, true);
    });
    document.addEventListener('pointerdown',closeDepartmentPickerOutside);
    document.addEventListener('keydown',closeDepartmentPickerOnEscape);
    reload();
    return () => {
      alive = false;
      document.removeEventListener('pointerdown',closeDepartmentPickerOutside);
      document.removeEventListener('keydown',closeDepartmentPickerOnEscape);
      view.remove();
    };
  }
  window.IMAdminUsage = Object.freeze({ render, overview });
})();
