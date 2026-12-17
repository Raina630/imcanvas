import React from 'react';
import { ArrowUpRight, CalendarDays, Check, CheckCheck, CircleAlert, FileText, LoaderCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import { canApproveScript, isScriptApproved, productionSummary, productionScriptsForSchedule } from './im-canvas-production-workflow.js';
import { productionTypeLabel } from './im-canvas-production-types.js';

const stopPropagation = event => event.stopPropagation();
const contentTypes = ['数字人口播', '图文讲解', '产品混剪'];
const activeStatuses = new Set(['queued', 'generating', 'checking']);
const statusLabels = {
  queued: '等待生成', generating: '生成中', checking: '自检中', ready: '待人工确认', approved: '已确认',
  failed: '生成失败', interrupted: '已中断，可重试', 'needs-check': '修改后待自检',
};

export function isProductionControlNode(node) {
  return node?.production?.role === 'schedule';
}

function ScriptStatus({ node }) {
  const production = node.production || {};
  const approved = isScriptApproved(node);
  const currentCheck = production.check?.inputRevision === production.revision ? production.check : null;
  const active = activeStatuses.has(production.status);
  const failedCheck = currentCheck && !currentCheck.passed;
  const label = approved ? '已确认' : failedCheck ? '自检未通过' : statusLabels[production.status] || '待生成';
  const tone = approved ? 'success' : failedCheck || ['failed', 'interrupted'].includes(production.status) ? 'error' : active ? 'active' : 'pending';
  const Glyph = approved ? Check : active ? LoaderCircle : tone === 'error' ? CircleAlert : ShieldCheck;
  return <span className="production-status" data-tone={tone}>
    <Glyph size={13} aria-hidden="true" className={active ? 'production-spinner' : undefined} />{label}
  </span>;
}

function Issues({ issues, className = '' }) {
  if (!issues?.length) return null;
  return <ul className={'production-issues ' + className}>
    {issues.map((issue, index) => <li key={(issue.code || issue.rowId || 'issue') + '-' + index}>
      {issue.rowNumber ? '第 ' + issue.rowNumber + ' 行：' : ''}{typeof issue === 'string' ? issue : issue.message}
    </li>)}
  </ul>;
}

function ScheduleRows({ node, readOnly, onToggleRow }) {
  const production = node.production;
  const selected = new Set(production.selectedRowIds || []);
  const confirmed = Boolean(production.tasksConfirmedAt);
  return <div className="production-table-scroll" tabIndex={0} aria-label="今日排期明细，可横向滚动">
    <table className="production-table">
      <thead><tr><th scope="col"><span className="production-sr-only">选择</span></th><th scope="col">日期</th>
        <th scope="col">任务类型</th><th scope="col" className="production-quantity">数量</th><th scope="col">主题</th><th scope="col">卖点</th></tr></thead>
      <tbody>{(production.rows || []).map(row => <tr key={row.id} data-selected={selected.has(row.id)}>
        <td><input type="checkbox" aria-label={'选择' + productionTypeLabel(row.contentType) + '任务：' + row.theme}
          checked={selected.has(row.id)} disabled={readOnly || confirmed}
          onChange={event => onToggleRow?.(node.id, row.id, event.target.checked)} /></td>
        <td className="production-row-date">{row.date?.slice(5)}</td><td>{productionTypeLabel(row.contentType)}</td>
        <td className="production-quantity">{row.quantity}</td><td className="production-row-theme">{row.theme}</td>
        <td className="production-row-selling-points">{Array.isArray(row.sellingPoints) ? row.sellingPoints.join('、') : row.sellingPoints}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function ProductionNodeBody({ node, nodes = [], onConfirmTasks, onRefresh, onApprove, onLocate, onRetry, onCheck, onToggleRow,
  readOnly = false, busy = false, error = '' }) {
  const production = node.production || {};
  const rows = production.rows || [];
  const confirmed = Boolean(production.tasksConfirmedAt);
  const selected = new Set(production.selectedRowIds || []);
  const selectedRows = rows.filter(row => selected.has(row.id));
  const selectedTotal = selectedRows.reduce((total, row) => total + row.quantity, 0);
  const scripts = productionScriptsForSchedule(nodes, node.id);
  const summary = productionSummary(nodes, node.id);
  const ready = scripts.filter(script => canApproveScript(script) && !isScriptApproved(script));
  const missing = Math.max(0, selectedTotal - scripts.length);
  const complete = scripts.length > 0 && !missing && scripts.every(isScriptApproved);
  const actionError = error || production.error;

  return <section className="production-node" aria-label="今日生产公共前置" aria-busy={busy} data-camera-ignore=""
    onPointerDown={stopPropagation} onClick={stopPropagation} onDoubleClick={stopPropagation} onKeyDown={stopPropagation} onWheel={stopPropagation}>
    <header className="production-node-heading">
      <div className="production-heading-title"><span className="production-heading-icon"><CalendarDays size={18} aria-hidden="true" /></span>
        <div><h2>今日任务</h2><p>{production.date} · 北京时间</p></div></div>
      <span className="production-mock-badge">排期 mock</span>
    </header>
    <div className="production-source-line"><span>飞书排期 · 当前使用示例数据</span>
      <button type="button" className="production-text-button" disabled={readOnly || busy} onClick={() => onRefresh?.(node.id)}>
        <RefreshCw size={13} aria-hidden="true" className={busy ? 'production-spinner' : undefined} />{busy ? '读取中…' : '刷新排期'}
      </button></div>
    {actionError && <p className="production-error" role="alert"><CircleAlert size={14} aria-hidden="true" />{actionError}</p>}
    {readOnly && <p className="production-note">只读画布，可以查看任务与脚本。</p>}
    {!!production.issues?.length && <details className="production-data-issues"><summary>有 {production.issues.length} 行排期需要修正</summary>
      <Issues issues={production.issues} /></details>}
    {!rows.length && !busy ? <div className="production-empty"><CalendarDays size={26} aria-hidden="true" />
      <strong>今日没有可生产的任务</strong><p>排期读取失败可重试；没有今日排期时不会创建脚本。</p></div> : <>
      <div className="production-type-totals" aria-label="任务类型与数量">{contentTypes.map(type => {
        const count = selectedRows.filter(row => row.contentType === type).reduce((total, row) => total + row.quantity, 0);
        return <span key={type}>{productionTypeLabel(type)}<strong>{count}</strong></span>;
      })}<span className="production-total-count">共 <strong>{selectedTotal}</strong> 条</span></div>
      <details className="production-schedule-details" open={confirmed ? undefined : true}>
        <summary>{confirmed ? '已确认排期快照 · ' + selectedRows.length + ' 行 / ' + selectedTotal + ' 条' : '选择本次生产任务'}</summary>
        <ScheduleRows node={node} readOnly={readOnly || busy} onToggleRow={onToggleRow} />
      </details>
    </>}
    {!confirmed && rows.length > 0 && <footer className="production-initial-actions">
      <p>确认后自动生成脚本并自检，不生成音视频。</p>
      <button type="button" className="production-primary" disabled={readOnly || busy || !selectedTotal}
        onClick={() => onConfirmTasks?.(node.id)}><FileText size={15} aria-hidden="true" />确认任务并生成脚本<span>（{selectedTotal}）</span></button>
    </footer>}
    {confirmed && <section className="production-script-summary" aria-label="脚本集中审核">
      <header className="production-review-heading"><div><h3>脚本审核</h3><p aria-live="polite">
        已确认 {summary.approved} / {selectedTotal} 条{summary.active ? ' · ' + summary.active + ' 条处理中' : ''}
        {summary.failed ? ' · ' + summary.failed + ' 条待处理' : ''}</p></div><span className="production-mock-badge">Skill / 自检 mock</span></header>
      <div className="production-progress-track" role="progressbar" aria-label="脚本人工确认进度" aria-valuemin={0}
        aria-valuemax={Math.max(1, selectedTotal)} aria-valuenow={summary.approved}><span style={{ width: (selectedTotal ? 100 * summary.approved / selectedTotal : 0) + '%' }} /></div>
      {missing > 0 && <p className="production-error" role="status">有 {missing} 条脚本节点已移除，可撤销删除后继续。</p>}
      <ul className="production-script-list" aria-label="本批次脚本">{scripts.map(script => {
        const p = script.production;
        const active = activeStatuses.has(p.status);
        return <li key={script.id}>
          <div className="production-script-list-title"><button type="button" className="production-script-locate" onClick={() => onLocate?.(script.id)}>
            <strong>{p.task?.theme || script.title || '脚本'}</strong><ArrowUpRight size={13} aria-hidden="true" /></button><ScriptStatus node={script} /></div>
          <div className="production-script-list-meta"><span>{p.task?.contentType} · 第 {p.task?.sequence || 1} 条</span>
            <div className="production-row-actions">{p.status === 'needs-check' && <button type="button" className="production-text-button" disabled={readOnly || active} onClick={() => onCheck?.(script.id)}>重新自检</button>}
              {['failed', 'interrupted'].includes(p.status) && <button type="button" className="production-text-button" disabled={readOnly || active} onClick={() => onRetry?.(script.id)}>重试</button>}
              <button type="button" className="production-text-button" onClick={() => onLocate?.(script.id)}>查看脚本</button></div></div>
          {p.error && <p className="production-row-error">{p.error}</p>}
        </li>;
      })}</ul>
      {complete ? <div className="production-handoff" role="status"><CheckCheck size={17} aria-hidden="true" />
        <div><strong>脚本已确认</strong><p>等待对应类型专属流程。</p></div></div> : <footer className="production-bulk-actions">
        <p>{ready.length ? ready.length + ' 条自检通过，可先确认。问题项留在画布补做。' : '脚本自检通过后，可在这里集中确认。'}</p>
        <button type="button" className="production-primary" disabled={readOnly || !ready.length} onClick={() => onApprove?.(node.id, ready.map(item => item.id))}>
          <CheckCheck size={15} aria-hidden="true" />确认全部通过项{ready.length ? '（' + ready.length + '）' : ''}</button>
      </footer>}
    </section>}
  </section>;
}

export function ProductionScriptReview({ node, onRetry, onCheck, onApprove, readOnly = false }) {
  const production = node.production || {};
  const approved = isScriptApproved(node);
  const active = activeStatuses.has(production.status);
  const check = production.check?.inputRevision === production.revision ? production.check : null;
  return <section className="production-script-review" aria-label="脚本自检与人工确认" data-camera-ignore=""
    onPointerDown={stopPropagation} onClick={stopPropagation} onDoubleClick={stopPropagation} onKeyDown={stopPropagation} onWheel={stopPropagation}>
    <div className="production-script-review-head"><ScriptStatus node={node} /><span>v{production.revision} · mock/规则自检</span></div>
    {production.error && <p className="production-error" role="alert">{production.error}</p>}
    <Issues issues={check?.issues} />
    {approved ? <div className="production-approved-actions">
      <p className="production-script-handoff"><Check size={13} aria-hidden="true" />已确认，等待{production.task?.contentType || '类型专属'}流程</p>
      <button type="button" className="production-secondary" disabled={readOnly || node.locked || active} onClick={() => onRetry?.(node.id)}>
        <RefreshCw size={13} aria-hidden="true" />重新生成（需重审）</button>
    </div> :
      <div className="production-script-review-actions">
        <button type="button" className="production-secondary" disabled={readOnly || active} onClick={() => onRetry?.(node.id)}>
          <RefreshCw size={13} aria-hidden="true" />{['failed', 'interrupted'].includes(production.status) ? '重试生成' : '重新生成'}</button>
        {(!check || !check.passed) && <button type="button" className="production-secondary" disabled={readOnly || active || !node.content?.trim()} onClick={() => onCheck?.(node.id)}>重新自检</button>}
        <button type="button" className="production-primary" disabled={readOnly || !canApproveScript(node)} onClick={() => onApprove?.(node.id)}>
          <Check size={13} aria-hidden="true" />确认脚本</button>
      </div>}
    {!approved && !active && <p className="production-script-note">双击正文可修改；修改后需重新自检和确认。</p>}
  </section>;
}
