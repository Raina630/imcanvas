import React, { useState } from 'react';
import { canEditNightBatch } from './im-canvas-night-batch-status.js';

const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const filters = ['全部', '编辑中', '已预约', '生成中', '已完成', '异常'];
const states = {
  draft: { label: '编辑中', tone: 'review' },
  review: { label: '待确认', tone: 'review' },
  done: { label: '已完成', tone: 'done' },
  failed: { label: '异常', tone: 'failed' },
  cancelled: { label: '已取消', tone: 'cancelled' },
};

function statusOf(job, now) {
  if (job.status === 'boards' || job.status === 'videos') {
    return job.runAt > now ? { label: '已预约', tone: 'scheduled' } : { label: '生成中', tone: 'active' };
  }
  return states[job.status] || { label: '未开始', tone: 'review' };
}

// Default order: failed, editing, scheduled, generating, done, then cancelled; ties keep service order.
const toneOrder = ['failed', 'review', 'scheduled', 'active', 'done', 'cancelled'];
const toneRank = tone => { const i = toneOrder.indexOf(tone); return i < 0 ? toneOrder.length : i; };

function TaskCard({ job, state, onDetail, onEdit, onView, busy, sidebar, expanded, now }) {
  const draft = job.status === 'draft';
  const editable = draft || (state.tone !== 'failed' && canEditNightBatch(job, now));
  const viewable = ['active', 'done', 'failed'].includes(state.tone) || (draft && !sidebar);

  return <li className="nb-task-card" data-tone={state.tone}>
    <div className="nb-task-card-head">
      <strong>{job.name.replace(/\.(?:txt|md)$/i, '')}</strong>
      <span className="nb-task-state">{state.label}</span>
    </div>
    {state.tone === 'scheduled' && <p className="nb-task-meta">执行时间：{dateFormat.format(job.runAt)}</p>}
    {state.tone === 'active' && <p className="nb-task-meta">已生成成片 {job.videoCount || 0} / {job.count} 条</p>}
    <div className="nb-task-actions">
      {!draft && <button className="nb-secondary" type="button" disabled={busy} onClick={() => onDetail(job)}>查看任务</button>}
      {editable && <button className="nb-secondary" type="button" disabled={busy} onClick={() => onEdit(job)}>编辑任务</button>}
      {viewable && <button className="nb-secondary" type="button" disabled={busy} onClick={() => onView(job)}>
        {draft && !expanded ? '在画布中展开' : '在画布中查看'}
      </button>}
    </div>
  </li>;
}

export function NightBatchTaskList({ queue, onCreate, onEdit, onDetail, onView, busy = false, sidebar = false, expandedIds }) {
  const { jobs, error, refresh } = queue;
  const [filter, setFilter] = useState('全部');
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState('');
  const empty = jobs?.length === 0 && !error;
  const now = Date.now();
  const visible = (jobs || []).map(job => ({ job, state: statusOf(job, now) })).filter(({ state }) =>
    filter === '全部' || (filter === '编辑中' ? state.tone === 'review' : state.label === filter)).sort((a, b) => toneRank(a.state.tone) - toneRank(b.state.tone));

  async function perform(action) {
    if (pending) return;
    setPending(true);
    setActionError('');
    try {
      await action();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setPending(false);
    }
  }

  return <div className="nb-task-list">
    {!!jobs?.length && <nav className="nb-task-filters" aria-label="筛选跑批任务">
      {filters.map(label => <button type="button" key={label} aria-pressed={filter === label}
        onClick={() => setFilter(label)}>{label}</button>)}
    </nav>}
    {error && <p className="nb-task-message" role="alert">{error} <button type="button" className="nb-quiet" onClick={refresh}>重新读取</button></p>}
    {actionError && <p className="nb-task-message" role="alert">{actionError}</p>}
    {empty && <div className="nb-task-empty">
      <img src="assets/night-batch-tasks/empty-moon.svg" alt="" />
      <p role="status">暂无内容</p>
      <button type="button" className="nb-task-create" disabled={busy || pending} onClick={onCreate}>
        <img src="assets/night-batch-tasks/new-task.svg" alt="" />夜间跑批
      </button>
      {!sidebar && window.IMAccess?.session.mode === 'local' && <button type="button" className="nb-quiet"
        disabled={busy || pending} onClick={() => perform(queue.loadExamples)}>{pending ? '正在载入…' : '载入示例任务'}</button>}
    </div>}
    {visible.length > 0 && <ul className="nb-task-rows" aria-label="当前画布的夜间跑批任务">
      {visible.map(({ job, state }) => <TaskCard key={job.id} job={job} state={state} sidebar={sidebar} now={now}
        expanded={expandedIds?.has(job.id)} onEdit={onEdit} onDetail={onDetail}
        onView={item => perform(() => onView(item))} busy={busy || pending} />)}
    </ul>}
    {!visible.length && !empty && !error && <p className="nb-task-message" role="status">
      {jobs ? '暂无' + filter + '任务。' : '正在读取跑批任务…'}
    </p>}
  </div>;
}
