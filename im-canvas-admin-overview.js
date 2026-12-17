// Overview and usage analysis share the same dated task and credit records.
(() => {
  'use strict';

  const format = new Intl.NumberFormat('zh-CN');
  const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false });
  const icon = name => '<svg class="im-icon" aria-hidden="true"><use href="#ic-' + name + '"/></svg>';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const count = value => Number.isFinite(value) ? format.format(value) : '—';
  const percent = value => Number.isFinite(value) ? value.toFixed(1) + '%' : '—';
  const usageLink = options => '#usage?' + new URLSearchParams(options).toString();

  function metrics({today, week}) {
    const entries = [
      ['今日生成', count(today.generations), '次', '近 7 天生成 ' + count(week.generations) + ' 次', 'layers'],
      ['今日失败率', percent(today.failureRate), '', '今日失败 ' + count(today.failed) + ' 次 · 近 7 天 ' + percent(week.failureRate), 'activity'],
      ['今日算力点消耗', count(today.credits), '点', '近 7 天净消耗 ' + count(week.credits) + ' 点', 'bolt'],
      ['今日活跃人数', count(today.active), '人', '近 7 天活跃 ' + count(week.active) + ' 人', 'people']
    ];
    return '<div class="im-overview-kpis">' + entries.map(([label, value, unit, detail, glyph]) =>
      '<article class="im-kpi"><header><span>' + label + '</span><i>' + icon(glyph) + '</i></header><p><strong>' + value + '</strong><small>' + unit +
      '</small></p><footer>' + detail + '</footer></article>').join('') + '</div>';
  }

  function charts({days, departments, week}) {
    const maximum = Math.max(1, ...days.map(item => item.credits || 0));
    const sorted = departments.slice().sort((a, b) => b.credits - a.credits);
    const high = Math.max(1, ...sorted.map(item => item.credits || 0));
    const range = {start:days[0]?.date || '', end:days.at(-1)?.date || ''};
    const columns = days.map(({date, credits}, index) => {
      const day = index === days.length - 1 ? '今天' : date.slice(5).replace('-','/');
      const height = Math.min(100, Math.max(0, credits || 0) / maximum * 100);
      return '<a class="im-trend-day' + (index === days.length - 1 ? ' is-today' : '') + '" href="' + escape(usageLink({start:date, end:date, tab:'credits'})) +
        '" aria-label="' + escape(date + '，净消耗 ' + count(credits) + ' 点，查看明细') + '"><div class="im-column-space"><div class="im-column" style="--bar:' + height +
        '%"><strong>' + count(credits) + '</strong></div></div><span>' + escape(day) + '</span></a>';
    }).join('');
    const ranking = sorted.filter(item => item.credits || item.active).map(item => {
      const width = Math.max(0, item.credits || 0) / high * 100;
      return '<a class="im-dept-line" href="' + escape(usageLink({...range, department:item.id, tab:'stats'})) +
        '"><span class="im-dept-detail"><strong>' + escape(item.name) + '</strong><span>' + count(item.active) + ' 人</span><b>' + count(item.credits) +
        '<small> 点</small></b></span><span class="im-dept-track"><i style="width:' + width + '%"></i></span></a>';
    }).join('');
    return '<div class="im-overview-charts"><section class="im-chart-card"><header><h2>近 7 天算力点消耗</h2><span>合计 <b>' + count(week.credits) +
      '</b> 点</span></header><div class="im-trend" aria-label="每日净消耗">' + columns + '</div></section>' +
      '<section class="im-chart-card"><header><h2>近 7 天部门用量</h2><span>按净消耗排序</span></header><div class="im-dept-list">' +
      (ranking || '<p class="im-overview-empty">近 7 天暂无部门消耗记录</p>') + '</div></section></div>';
  }

  function render(container) {
    const view = document.createElement('section');
    view.className = 'im-overview';
    view.innerHTML = '<header class="im-overview-heading"><div><h2>今日概况</h2></div>' +
      '<div class="im-overview-refresh"><span aria-live="polite"></span><button class="im-neutral" type="button">' + icon('refresh') + '刷新</button></div></header>' +
      '<div data-metrics aria-live="polite"></div><section class="im-overview-tasks"><h2>待处理事项</h2><div class="im-task-grid"></div></section><div data-charts></div>';
    container.replaceChildren(view);
    const refresh = view.querySelector('.im-overview-refresh button');
    const updated = view.querySelector('.im-overview-refresh span');
    const taskGrid = view.querySelector('.im-task-grid');
    const tasks = [
      {route:'feedback', href:'#feedback?pending=1', name:'用户反馈', detail:'等待处理的成员反馈', glyph:'feedback', total:() => IMAdminOperations.pendingFeedback()},
      {route:'fallback', href:'#fallback', name:'画布兜底告警', detail:'需要核对快照的画布', glyph:'shield', total:() => IMAdminRecovery.pendingAlerts()}
    ].filter(task => IMAccess.canOpenAdminRoute(task.route));
    view.querySelector('.im-overview-tasks').hidden = !tasks.length;
    taskGrid.style.setProperty('--task-count', tasks.length);
    function taskCards(values) {
      taskGrid.innerHTML = tasks.map(({name, detail, glyph, href}, i) => {
        const result = values[i];
        const failed = result?.status === 'rejected';
        return '<a class="im-task-card" href="' + href + '"><i>' + icon(glyph) + '</i><div><h3>' + name + '</h3><p>' +
          (failed ? '读取失败，进入查看' : detail) + '</p></div><strong>' + count(result?.value) + '</strong>' + icon('chevron') + '</a>';
      }).join('');
    }
    let request = 0;
    async function load() {
      const current = ++request;
      refresh.disabled = true;
      updated.textContent = '正在更新…';
      const [report, ...totals] = await Promise.allSettled([
        Promise.resolve().then(() => IMAdminUsage.overview()), ...tasks.map(task => Promise.resolve().then(task.total))
      ]);
      if (current !== request || !view.isConnected) return;
      refresh.disabled = false;
      taskCards(totals);
      if (report.status === 'rejected') {
        view.querySelector('[data-metrics]').innerHTML = '<p class="im-overview-error" role="alert">' + escape(report.reason?.message || '用量数据读取失败，请刷新重试。') + '</p>';
        view.querySelector('[data-charts]').replaceChildren();
        updated.textContent = '用量读取失败';
        return;
      }
      view.querySelector('[data-metrics]').innerHTML = metrics(report.value);
      view.querySelector('[data-charts]').innerHTML = charts(report.value);
      updated.textContent = '更新于 ' + clock.format(new Date());
    }
    taskCards([]);
    refresh.addEventListener('click', load);
    load();
    return () => { ++request; view.remove(); };
  }
  window.IMAdminOverview = Object.freeze({render});
})();
