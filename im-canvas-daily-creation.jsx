import { GraphicPaletteField } from './im-canvas-graphic-palette-field.jsx';
import { DEFAULT_GRAPHIC_PALETTE_IDS, normalizeGraphicPaletteIds } from './im-canvas-graphic-palettes.js';
import { DEFAULT_GRAPHIC_TEMPLATE_ID } from './im-canvas-graphic-adapters.js';
import { graphicBriefText } from './im-canvas-graphic-brief.js';
import { oralBriefText } from './im-canvas-oral-brief.js';
import { DEFAULT_DRAW_COUNT, validDrawCount, taskDrawCount, latestMixcutOutputs } from './im-canvas-production-draws.js';
import React, { useEffect, useRef, useState } from 'react';
import { DailyActionBar, DailyActionLayout, DailyProgressBar } from './im-canvas-daily-action-bar.jsx';
import { ArrowLeft, ArrowRight, CalendarDays, Check, CheckCheck, ChevronRight, CircleAlert, FileText, Film, Image as ImageIcon, LoaderCircle, RefreshCw, ShieldCheck, UserRound } from 'lucide-react';
import { SCHEDULE_SOURCE, businessDate, dailyTaskId, productionSummary, productionScriptsForSchedule, canApproveScript, isScriptApproved, approveProductionScripts, dailyMixcutScript } from './im-canvas-production-workflow.js';

import { OralProductionWorkbench, OralPresenterField } from './im-canvas-production-oral.jsx';
import { GraphicProductionWorkbench, GraphicTemplateField } from './im-canvas-production-graphic.jsx';
import { currentGraphicVersion } from './im-canvas-graphic-workflow.js';
import { mixcutPresentation, mixcutScriptCopyState } from './im-canvas-mixcut-input.js';
import { MixcutProductionWorkbench } from './im-canvas-production-mixcut.jsx';
import { mixcutJobSummary, updateMixcutConfig } from './im-canvas-mixcut-jobs.js';
import { MIXCUT_DEFAULTS, MIXCUT_TEMPLATES } from './im-canvas-mixcut-plan.js';
import { uploadedMixcutTemplate } from './im-canvas-mixcut-templates.js';
import { uploadOralAsset } from './im-canvas-production-assets.js';
import { MOCK_SCRIPT_REVIEW_EXAMPLES } from './im-canvas-production-adapters.js';
import { oralHumanSelection, oralGenerationOutputs, oralGenerationState, DIGITAL_HUMANS, setOralPresenter } from './im-canvas-production-assets.js';
import { collectOralPreparationScripts } from './im-canvas-production-workflow.js';
import { normalizeProductionType, productionTypeLabel } from './im-canvas-production-types.js';
import { ScriptBody } from './im-canvas-script-body.jsx';
import { scriptReviewSegments } from './im-canvas-script-review.js';
import { hasDailyDownstream, resetProductionRun } from './im-canvas-daily-reset.js';
import { useDailyResetConfirmation } from './im-canvas-daily-reset-dialog.jsx';
import { useDailyScriptDraft } from './im-canvas-daily-script-draft.jsx';
import { collectGraphicTasks } from './im-canvas-graphic-task-source.js';
import { graphicStageState } from './im-canvas-graphic-stages.js';

const canvasTaskIcons = { '数字人口播': UserRound, '图文讲解': ImageIcon, '产品混剪': Film };
const emptyTaskLabel = '暂无内容';
const graphicSteps = ['编辑任务', '内容确认', '生成图文'];
const mixcutSteps = ['编辑任务', '生成脚本', '匹配素材', '混剪出片'];

const activeStatuses = new Set(['queued', 'generating', 'checking']);
const taskFilters = [
  { label: '全部', tone: null },
  { label: '待开始', tone: 'quiet' },
  { label: '编辑中', tone: 'editing' },
  { label: '生成中', tone: 'generating' },
  { label: '已完成', tone: 'success' },
  { label: '异常', tone: 'error' },
];
// Editing and generation share a visual tone, but belong to separate task filters.
function taskFilterTone(status) {
  return { 待开始: 'quiet', 编辑中: 'editing', 生成中: 'generating', 已完成: 'success', 异常: 'error' }[status.label];
}
const stop = event => event.stopPropagation();
const errorMessage = error => typeof error === 'string' ? error : error?.message || '';
const shortDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? Number(value.slice(5, 7)) + '月' + Number(value.slice(8)) + '日' : value;

function runFor(nodes, date, rowId, sourceUrl) {
  const id = dailyTaskId(date, rowId, sourceUrl);
  return nodes.find(node => node.id === id && node.production?.role === 'schedule');
}

function runStatus(control, nodes, row, oral, graphic) {
  if (row.contentType === '图文讲解' && graphic) {
    const currentScripts = new Map(collectGraphicTasks(nodes).filter(item => item.scheduleId === control?.id).map(item => [item.script.id, item.script.revision]));
    const suites = Object.values(graphic.rows || {}).filter(item => item.approvalActive !== false && currentScripts.get(item.scriptId) === item.scriptRevision);
    const shared = graphic.sharedContent;
    if (shared && currentScripts.get(shared.scriptId) === shared.scriptRevision) {
      if (shared.contentAttempt || ['generating', 'matching'].includes(shared.status)) return { label: '生成中', tone: 'active' };
    }
    const pages = suites.flatMap(item => item.pages || []);
    if ([...suites, ...pages].some(item => ['queued', 'generating', 'matching', 'rendering'].includes(item.status))) return { label: '生成中', tone: 'active' };
    if (pages.some(item => ['failed', 'interrupted'].includes(item.status))) return { label: '异常', tone: 'error' };
    if (suites.length === row.quantity && suites.every(suite => suite.pages?.length && suite.pages.every(page => page.status === 'ready' && currentGraphicVersion(page)?.ref))) return { label: '已完成', tone: 'success' };
    return { label: '编辑中', tone: 'active' };
  }
  const current = oralGenerationOutputs(oral).map(output => output.row);
  if (current.length) {
    if (current.some(item => ['waiting_keyframes', 'awaiting_keyframes', 'awaiting-keyframes'].includes(item.status))) return { label: '编辑中', tone: 'active' };
    if (current.some(item => ['failed', 'cancelled', 'interrupted'].includes(item.status))) return { label: '异常', tone: 'error' };
    if (current.some(item => !['completed', 'succeeded', 'ready', 'approved', 'rejected'].includes(item.status))) return { label: '生成中', tone: 'active' };
    if (current.length >= row.quantity * (row.drawCount || 1)) return { label: '已完成', tone: 'success' };
    return { label: '编辑中', tone: 'active' };
  }
  if (!control?.production.tasksConfirmedAt) return { label: '待开始', tone: 'quiet' };
  const summary = productionSummary(nodes, control.id);
  if (summary.active) return { label: '生成中', tone: 'active' };
  return { label: '编辑中', tone: 'active' };
}

export function mixcutRunStatus(control, nodes, row, run, resolveMixcutScript = dailyMixcutScript) {
  const job = run?.jobs?.[0];
  if (!job) {
    if (!control?.production.tasksConfirmedAt) return { label: '待开始', tone: 'quiet' };
    return { label: '编辑中', tone: 'active' };
  }
  const current = latestMixcutOutputs(run).map(item => item.row);
  const summary = mixcutJobSummary({ rows:current });
  if (summary.failed) return { label: '异常', tone: 'error' };
  if (summary.active) return { label: '生成中', tone: 'active' };
  if (summary.total > 0 && summary.completed === summary.total && summary.total >= (row.quantity || run.count || 1) * (row.drawCount || 1)) return { label: '已完成', tone: 'success' };
  return { label: summary.total ? '异常' : '编辑中', tone: summary.total ? 'error' : 'active' };
}

function StatusBadge({ status, children }) {
  return <span className="dc-status" data-tone={status.tone}>
    {status.tone === 'success' && <Check size={12} aria-hidden="true" />}
    {status.label === '生成中' && <LoaderCircle size={12} className="dc-spinner" aria-hidden="true" />}
    {children || status.label}
  </span>;
}

function EmptyMessage({ title, children, busy = false }) {
  const Glyph = busy ? LoaderCircle : CalendarDays;
  return <div className="dc-empty" role="status"><Glyph size={24} className={busy ? 'dc-spinner' : undefined} aria-hidden="true" />
    <strong>{title}</strong>{children && <p>{children}</p>}</div>;
}

export function DailyCreationList({ rows = [], date = businessDate(), nodes = [], loading = false, error = '', onRefresh, onOpen,
  sourceUrl = SCHEDULE_SOURCE, variant = 'default', oralBySchedule = {}, graphicBySchedule = {}, mixcutBySchedule = {}, resolveMixcutScript = dailyMixcutScript }) {
  const message = errorMessage(error);
  const sidebar = variant === 'sidebar';
  const [filter, setFilter] = useState(taskFilters[0]);
  const tasks = rows.map(row => {
    const control = runFor(nodes, date, row.id, sourceUrl);
    const saved = control?.production.tasksConfirmedAt ? control.production.rows?.[0] || row : row;
    const snapshot = { ...saved, contentType: normalizeProductionType(saved.contentType) };
    if (variant === 'canvas') return { row, snapshot };
    const status = snapshot.contentType === '产品混剪'
      ? mixcutRunStatus(control, nodes, snapshot, mixcutBySchedule[control?.id], resolveMixcutScript)
      : runStatus(control, nodes, snapshot, oralBySchedule[control?.id], graphicBySchedule[control?.id]);
    return { row, snapshot, status };
  });
  if (variant === 'canvas') return <section className="canvas-daily-tasks" aria-label="每日创作任务" aria-busy={loading}
    data-camera-ignore="" onPointerDown={stop} onDoubleClick={stop} onWheel={stop}>
    {Array.from({ length: Math.ceil(tasks.length / 3) }, (_, index) => {
      const start = index * 3;
      return <div className="canvas-daily-row" key={index}>
        {tasks.slice(start, start + 3).map(({ row, snapshot }) => {
          const TaskIcon = canvasTaskIcons[snapshot.contentType] || FileText;
          const label = [productionTypeLabel(snapshot.contentType), snapshot.theme].filter(Boolean).join(' · ');
          return <button key={row.id} type="button" className="canvas-daily-task"
            title={label} aria-label={label} onClick={() => onOpen?.(row, date)}>
            <TaskIcon size={18} aria-hidden="true" />
            <span className="canvas-daily-name">{snapshot.theme}</span>
          </button>;
        })}
      </div>;
    })}
    {message ? <button type="button" className="canvas-daily-retry" disabled={loading} onClick={() => onRefresh?.(date)}>
      任务读取失败，点击重试</button> : !tasks.length && (
      loading ? <span className="canvas-daily-loading" role="status">
        <LoaderCircle className="dc-spinner" size={16} aria-hidden="true" />
        正在加载每日任务…
      </span> : <span role="status">{emptyTaskLabel}</span>
    )}
  </section>;
  const visibleTasks = tasks.filter(({ status }) => !sidebar || !filter.tone || taskFilterTone(status) === filter.tone);
  return <section className={'dc-list' + (sidebar ? ' dc-list--sidebar' : '')} aria-label="每日创作任务列表" aria-busy={loading} data-camera-ignore=""
    onPointerDown={stop} onDoubleClick={stop} onKeyDown={event => { if (!sidebar || event.key !== 'Escape') stop(event); }} onWheel={stop}>
    {sidebar ? <nav className="nb-task-filters dc-task-filters" aria-label="筛选每日创作任务">
      {taskFilters.map(item => <button type="button" key={item.label} aria-pressed={filter === item}
        onClick={() => setFilter(item)}>{item.label}</button>)}
    </nav>
    : <header className="dc-list-heading"><div><CalendarDays size={16} aria-hidden="true" /><h2>每日创作</h2>
      <span className="dc-list-date">{shortDate(date)}</span></div>
      <button type="button" className="dc-refresh" aria-label="刷新每日任务" disabled={loading} onClick={() => onRefresh?.()}>
        <RefreshCw size={14} className={loading ? 'dc-spinner' : undefined} aria-hidden="true" />{loading ? '刷新中' : '刷新'}</button>
    </header>}
    {message && <p className="dc-error" role="alert"><CircleAlert size={14} aria-hidden="true" />{message}</p>}
    {loading && !rows.length ? (sidebar ? null : <EmptyMessage title="正在读取营销日历" busy />) : visibleTasks.length ? <ul className="dc-task-list">
      {visibleTasks.map(({ row, snapshot, status }) => {
        const TaskIcon = canvasTaskIcons[snapshot.contentType] || FileText;
        return <li key={row.id}><button type="button" className="dc-task" disabled={!sidebar && loading} onClick={() => onOpen?.(row, date)}
          aria-label={'打开任务：' + snapshot.theme + (snapshot.projectName ? '；所属项目：' + snapshot.projectName : '') + '；任务类型：' + productionTypeLabel(snapshot.contentType)} title={snapshot.theme}>
          <span className="dc-task-name">{snapshot.theme}</span><span className="dc-task-meta">
            {snapshot.projectName && <span className="dc-task-project">{snapshot.projectName}</span>}
            <span className="dc-task-type"><TaskIcon size={12} aria-hidden="true" />{productionTypeLabel(snapshot.contentType)}</span>
          </span>
          <StatusBadge status={status} /><ChevronRight size={14} className="dc-task-chevron" aria-hidden="true" />
        </button></li>;
      })}
    </ul> : !message && <EmptyMessage title={emptyTaskLabel} />}
  </section>;
}

function scriptStatus(node) {
  const p = node.production;
  if (isScriptApproved(node)) return { label: '已确认', tone: 'success' };
  if (activeStatuses.has(p.status)) return { label: p.status === 'checking' ? '自检中' : p.status === 'queued' ? '等待生成' : '生成中', tone: 'active' };
  if (p.check?.inputRevision === p.revision && !p.check.passed) return { label: 'AI 自检未通过', tone: 'error' };
  if (p.status === 'failed') return { label: '请求失败', tone: 'error' };
  if (p.status === 'interrupted') return { label: '已中断，可重试', tone: 'warning' };
  if (canApproveScript(node)) return { label: 'AI 自检通过', tone: 'success' };
  return { label: '待自检', tone: 'warning' };
}

function ScriptCard({ node, readOnly, onEditScript, onGenerate, onCheck, onOptimize }) {
  const p = node.production;
  const active = activeStatuses.has(p.status);
  const approved = isScriptApproved(node);
  const check = p.check?.inputRevision === p.revision ? p.check : null;
  const unavailable = readOnly || node.locked;
  const label = '脚本正文 ' + p.task.sequence;
  const unlocated = scriptReviewSegments(node.content || '', check?.passed ? [] : check?.issues).unlocated;
  const status = scriptStatus(node);
  const checkLabel = active ? p.status === 'checking' ? 'AI 自检中' : status.label : check ? check.passed ? 'AI 自检通过' : 'AI 自检未通过' : status.label;
  return <article className="dc-script-card" aria-label={'第 ' + p.task.sequence + ' 条脚本'}>
    <header><div className="dc-script-number"><h3>脚本 {p.task.sequence}</h3></div></header>
    <label className="dc-sr-only" htmlFor={'dc-body-' + node.id}>{label}</label>
    <ScriptBody node={node} issues={check?.passed ? undefined : check?.issues} readOnly={unavailable} active={active}
      onEdit={onEditScript} onCheck={onCheck} onOptimize={onOptimize} />
    <div className="dc-script-review">
      <div className="dc-script-actions">
        <p className="dc-check-label" data-tone={active ? 'active' : check ? check.passed ? 'success' : 'error' : status.tone} aria-live="polite">
          {active ? <LoaderCircle size={13} className="dc-spinner" aria-hidden="true" /> : check && !check.passed ? <CircleAlert size={13} aria-hidden="true" /> : <ShieldCheck size={13} aria-hidden="true" />}{checkLabel}</p>
        <button type="button" className="dc-secondary dc-script-regenerate" data-dc-regenerate=""
          disabled={unavailable || active} title={approved ? '重新生成后需重新确认' : undefined} onClick={() => onGenerate?.(node.id)}>
          <RefreshCw size={13} aria-hidden="true" />重新生成</button>
      </div>
      {p.error && <p className="dc-error" role="alert"><CircleAlert size={14} aria-hidden="true" />{p.error}</p>}
      {!!unlocated.length && <ul className="dc-issues">{unlocated.map(issue =>
        <li key={issue.id}>{issue.type}：{issue.message}</li>)}</ul>}
    </div>
  </article>;
}

function StepNavigation({ current, available, onChange, oral = false, graphic = false, mixcut = false, scriptComplete = false, outputComplete = false }) {
  const steps = graphic ? graphicSteps : mixcut ? mixcutSteps : oral ? ['编辑任务', '口播与空镜确认', '生成视频'] : ['编辑任务', '生成脚本', '等待专属流程'];
  return <nav className="dc-steps" aria-label="每日创作处理步骤"><ol>{steps.map((label, index) => {
    const stage = index;
    const completed = stage !== current && (stage === steps.length - 1 ? outputComplete : stage < available && (graphic || stage !== 1 || scriptComplete));
    return <li key={label} data-complete={completed}><button type="button" disabled={stage > available} aria-current={stage === current ? 'step' : undefined}
      onClick={() => onChange(stage)}><span>{completed ? <Check size={12} aria-hidden="true" /> : index + 1}</span>{label}</button></li>;
  })}</ol></nav>;
}

function TaskSummary({ title, titleRef, children }) {
  return <header className="dc-task-summary">
    <h1 ref={titleRef} tabIndex={-1} aria-live="polite">{title}</h1>
    {children}
  </header>;
}

function TaskBriefForm({ row, confirmed, edited, readOnly, disabled, generatingScripts = false, onChange, onSubmit, onNext, graphic = false, mixcut = false, oral = false, presenterId, onPresenterChange, catalog = [], outputQuantity = 5, onOutputQuantityChange, graphicTemplates = [], graphicTemplateId, onGraphicTemplateChange, mixcutTemplateId = MIXCUT_DEFAULTS.templateId, onMixcutTemplateChange, mixcutUploadedTemplates = [], onMixcutTemplateUpload }) {
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  const [draft, setDraft] = useState(() => ({
    quantity: String(mixcut ? outputQuantity : confirmed || edited ? row.quantity : 5),
    drawCount: String(row.drawCount ?? (confirmed || mixcut ? 1 : DEFAULT_DRAW_COUNT)),
    ...(graphic && { graphicPaletteIds: normalizeGraphicPaletteIds(row.graphicPaletteIds).length ? normalizeGraphicPaletteIds(row.graphicPaletteIds) : [...DEFAULT_GRAPHIC_PALETTE_IDS] }), sellingPoints: graphic ? graphicBriefText(row, { confirmed, edited }) : oralBriefText(row),
  }));
  const initialDraft = useRef(draft);
  const initialGraphicTemplate = useRef(graphicTemplateId);
  if (initialGraphicTemplate.current === undefined && graphicTemplateId) initialGraphicTemplate.current = graphicTemplateId;
  const initialMixcutTemplate = useRef(mixcutTemplateId);
  useEffect(() => {
    const sellingPoints = graphic ? graphicBriefText(row, { confirmed, edited }) : oralBriefText(row);
    if (draft.sellingPoints !== initialDraft.current.sellingPoints || draft.sellingPoints === sellingPoints) return;
    initialDraft.current = { ...initialDraft.current, sellingPoints };
    setDraft(previous => ({ ...previous, sellingPoints }));
  }, [row.sellingPoints, row.theme, oral, graphic, confirmed, edited]);
  const graphicPrefilled = graphic && draft.sellingPoints !== (Array.isArray(row.sellingPoints) ? row.sellingPoints.join('；') : String(row.sellingPoints || ''));
  const graphicPaletteChanged = graphic && (!Array.isArray(row.graphicPaletteIds) || JSON.stringify(draft.graphicPaletteIds) !== JSON.stringify(normalizeGraphicPaletteIds(row.graphicPaletteIds)));
  const graphicTemplateChanged = graphic && graphicTemplateId !== initialGraphicTemplate.current;
  const mixcutTemplateChanged = mixcut && mixcutTemplateId !== initialMixcutTemplate.current;
  const showDrawCount = oral || graphic;
  const quantityLimit = mixcut ? 50 : 99;
  // Keep the complete input visible. Truncation or stripping punctuation can change the order size.
  const countsFor = values => {
    const quantity = graphic ? values.graphicPaletteIds.length : /^\d{1,2}$/.test(values.quantity) ? Number(values.quantity) : NaN;
    const drawCount = !showDrawCount || /^\d{1,2}$/.test(values.drawCount) ? Number(values.drawCount) : NaN;
    return { quantity, drawCount, validQuantity: quantity > 0 && (graphic || quantity <= quantityLimit), validDraws: validDrawCount(drawCount) };
  };
  const { quantity, drawCount, validQuantity, validDraws } = countsFor(draft);
  const briefChanged = confirmed && (draft.drawCount !== initialDraft.current.drawCount || graphicTemplateChanged || mixcutTemplateChanged || graphicPaletteChanged || graphicPrefilled || (!graphic && quantity !== Number(initialDraft.current.quantity)) || draft.sellingPoints !== initialDraft.current.sellingPoints);
  const continueGraphic = graphic && confirmed && !briefChanged && Boolean(onNext);
  const validPresenter = !oral || Boolean(presenterId);
  const validBrief = Boolean(draft.sellingPoints.trim());
  const validTemplate = (!graphic || Boolean(graphicTemplateId)) && (!mixcut || MIXCUT_TEMPLATES.some(template => template.id === mixcutTemplateId));
  const fieldsReadOnly = readOnly;
  const update = values => {
    if (fieldsReadOnly || disabled) return;
    const next = { ...draft, ...values };
    setDraft(next);
    if (confirmed) return;
    const counts = countsFor(next);
    if (!counts.validQuantity || !counts.validDraws) return;
    if (mixcut) onOutputQuantityChange?.(counts.quantity);
    onChange?.({ quantity: counts.quantity, drawCount: counts.drawCount, sellingPoints: next.sellingPoints, ...(graphic && { graphicPaletteIds: next.graphicPaletteIds }) });
  };
  const submitBrief = event => {
    event.preventDefault();
    if (!validDraws) return;
    if (continueGraphic) { if (!readOnly && !disabled && validBrief && validQuantity && graphicTemplateId) onNext(); return; }
    if (!readOnly && !disabled && validQuantity && validPresenter && validBrief && validTemplate) onSubmit?.({ quantity, drawCount, sellingPoints: draft.sellingPoints, ...(graphic && { graphicPaletteIds: draft.graphicPaletteIds }) }, mixcut ? { outputQuantity: quantity, templateId: mixcutTemplateId } : undefined);
  };
  // Portaled actions and keyboard submission share the same validation path.
  // preventDefault prevents a click from also submitting the native form.
  const clickSubmit = mixcut ? submitBrief : undefined;
  return <form id="dc-task-brief-form" className="dc-task-brief" aria-label="任务信息" onSubmit={submitBrief}>
    <div className="dc-brief-fields">
      <dl className="dc-brief-context">
        <div><dt id="dc-task-name-label" className="dc-brief-label">任务名称</dt><dd><input className="dc-brief-input dc-brief-static" aria-labelledby="dc-task-name-label" value={row.theme} readOnly disabled /></dd></div>
        <div><dt id="dc-project-label" className="dc-brief-label">所属项目</dt><dd><input className="dc-brief-input dc-brief-static" aria-labelledby="dc-project-label" value={row.projectName || '—'} readOnly disabled /></dd></div>
      </dl>
      <div className={'dc-brief-copy' + (oral || graphic || mixcut ? ' dc-brief-copy--oral' : '')}>
      {graphic && <GraphicTemplateField templates={graphicTemplates} templateId={graphicTemplateId} onChange={onGraphicTemplateChange} disabled={readOnly || disabled} />}
      {mixcut && <GraphicTemplateField label="混剪模板" templates={[...MIXCUT_TEMPLATES, ...mixcutUploadedTemplates]} templateId={mixcutTemplateId} onChange={onMixcutTemplateChange} disabled={readOnly || disabled} confirmSelection onUpload={onMixcutTemplateUpload} />}
      {oral && <OralPresenterField scope={row.id} humanId={presenterId} disabled={readOnly || disabled} onChange={onPresenterChange} catalog={catalog} />}
      <div className="dc-brief-selling-points"><label className="dc-brief-label" htmlFor="dc-selling-points">Brief</label>
      <textarea id="dc-selling-points" className="dc-brief-input dc-selling-points-input" aria-label="Brief"
        value={draft.sellingPoints} placeholder={oral ? '请填写本次口播任务的 Brief' : graphic ? '请填写本次图文任务的 Brief' : '请填写本次混剪任务的 Brief'} rows={4} readOnly={fieldsReadOnly} disabled={disabled}
        required aria-invalid={!validBrief || undefined} aria-describedby={!validBrief ? 'dc-brief-error' : undefined}
        onChange={event => update({ sellingPoints: event.target.value })} />
      {!validBrief && <p id="dc-brief-error" className="dc-field-error" role="alert">请填写 Brief。</p>}</div>
      </div>
    </div>
    {graphic && <GraphicPaletteField paletteIds={draft.graphicPaletteIds} onChange={graphicPaletteIds => update({ graphicPaletteIds })} disabled={readOnly || disabled} />}
    <DailyActionBar className="dc-brief-actions">
      <div className="dc-output-quantities">
      {!graphic && <div className="dc-brief-quantity">
        <>
        <label className="dc-brief-label" htmlFor="dc-script-quantity">生成</label>
        <div>
          <div className="dc-quantity-field"><input id="dc-script-quantity" form="dc-task-brief-form" className="dc-brief-input dc-quantity-input" type="text" inputMode="numeric"
            aria-label="不同视频数量" aria-invalid={!validQuantity || undefined} aria-describedby={!validQuantity ? 'dc-quantity-error' : undefined}
            value={draft.quantity} required readOnly={fieldsReadOnly} disabled={disabled}
            onChange={event => update({ quantity: event.target.value })} /></div>
          {!validQuantity && <p id="dc-quantity-error" className="dc-field-error" role="alert">请输入 1 至 {quantityLimit} 的整数。</p>}
        </div><span className="dc-brief-label">条不同的视频</span></>
      </div>}
      {graphic && <div className="dc-brief-quantity">
        <label className="dc-brief-label" htmlFor="dc-image-quantity">生成</label>
        <div className="dc-quantity-field dc-quantity-hint" onClick={() => setToast({ message: '根据已选择的模板配色数生成' })}><input id="dc-image-quantity" form="dc-task-brief-form" className="dc-brief-input dc-quantity-input dc-brief-static" type="number"
          aria-label="不同图片数量" value={quantity} readOnly disabled /></div>
        <span className="dc-brief-label">张不同的图片</span>
      </div>}
      {showDrawCount && <div className="dc-brief-quantity dc-draw-quantity"><label className="dc-brief-label" htmlFor="dc-draw-count">{graphic ? '，每张' : '，每条'}</label><div>
        <div className="dc-quantity-field"><input id="dc-draw-count" form="dc-task-brief-form" className="dc-brief-input dc-quantity-input" type="text" inputMode="numeric" aria-label={graphic ? '每张图版本数' : '每个视频版本数'} value={draft.drawCount} required readOnly={fieldsReadOnly} disabled={disabled}
          aria-invalid={!validDraws || undefined} aria-describedby={!validDraws ? 'dc-draw-count-error' : undefined} onChange={event => update({ drawCount: event.target.value })} /></div>
        {!validDraws && <p id="dc-draw-count-error" className="dc-field-error" role="alert">请输入 1 至 99 的整数。</p>}
      </div><span className="dc-brief-label">个版本</span></div>}</div>
      {!graphic && <div className="dc-step-actions">
        {generatingScripts ? <button type="submit" className="dc-primary dc-generate-button" disabled aria-busy="true"><LoaderCircle className="dc-spinner" size={18} aria-hidden="true" />脚本生成中…</button> : briefChanged ? <button type="submit" form="dc-task-brief-form" className="dc-primary dc-generate-button" onClick={clickSubmit} disabled={readOnly || disabled || (!validQuantity || !validDraws) || !validPresenter || !validBrief || !validTemplate}>{mixcut ? '重新生成脚本' : '重新生成资产'}<ArrowRight size={18} aria-hidden="true" /></button> : <>
          {confirmed && <button type="submit" form="dc-task-brief-form" className="dc-secondary" onClick={clickSubmit} disabled={readOnly || disabled || (!validQuantity || !validDraws) || !validPresenter || !validBrief || !validTemplate}>{mixcut ? '重新生成脚本' : '重新生成资产'}<ArrowRight size={18} aria-hidden="true" /></button>}
          {onNext ? <button type="button" className="dc-primary dc-generate-button" onClick={onNext} disabled={disabled || !validQuantity || !validDraws || !validPresenter || !validBrief || !validTemplate}>下一步<ArrowRight size={18} aria-hidden="true" /></button>
            : <button type="submit" form="dc-task-brief-form" className="dc-primary dc-generate-button" onClick={clickSubmit} disabled={readOnly || disabled || (!validQuantity || !validDraws) || !validPresenter || !validBrief || !validTemplate}>{mixcut ? '生成脚本' : '批量生成资产'}<ArrowRight size={18} aria-hidden="true" /></button>}
        </>}
      </div>}
      {graphic && <div className="dc-step-actions"><button type={continueGraphic ? 'button' : 'submit'} form="dc-task-brief-form" className="dc-primary" onClick={continueGraphic ? onNext : undefined} disabled={disabled || !validBrief || (!validQuantity || !validDraws) || (readOnly || !graphicTemplateId)}>{continueGraphic ? '下一步' : '批量生成内容'}<ArrowRight size={18} aria-hidden="true" /></button></div>}
    </DailyActionBar>
    {toast && <div className="av-toast" role="status">{toast.message}</div>}
  </form>;
}

export function DailyCreationPage({ project, entry = {}, rows = [], date = businessDate(), nodes = [], loading = false, error = '', readOnly = false,
  onBack, onConfirm, onBriefChange, onEditScript, onGenerate, onCheck, onOptimize, onApprove, onCommitScripts, sourceUrl = SCHEDULE_SOURCE, oral = {}, onOralChange, oralActions = {}, graphic = {}, graphicActions = {}, graphicCatalog = [],
  mixcut = {}, onMixcutChange, mixcutActions = {}, resolveMixcutScript = dailyMixcutScript }) {
  const day = entry.date || date;
  const control = entry.rowId ? runFor(nodes, day, entry.rowId, sourceUrl) : null;
  const source = rows.find(row => row.id === entry.rowId && (!row.date || row.date === day));
  const row = control?.production.rows?.[0] || source;
  const confirmed = Boolean(control?.production.tasksConfirmedAt);
  const scope = [project?.id, day, entry.rowId].join(':');
  const contentType = normalizeProductionType(row?.contentType);
  const isOral = contentType === '数字人口播';
  const isGraphic = contentType === '图文讲解';
  const isMixcut = contentType === '产品混剪';
  const oralRun = oral[control?.id] || {};
  const presenterId = oralRun.presenterId ?? oralRun.selectedHumanIds?.find(Boolean) ?? DIGITAL_HUMANS[0].id;
  const mixcutRun = mixcut[control?.id] || {};
  const [mixcutTemplateSelection, setMixcutTemplateSelection] = useState(null);
  const mixcutTemplateId = mixcutTemplateSelection?.scope === scope ? mixcutTemplateSelection.id : mixcutRun.templateId || MIXCUT_DEFAULTS.templateId;
  const graphicRun = graphic[control?.id] || {};
  const graphicRows = collectGraphicTasks(nodes).filter(item => item.scheduleId === control?.id).map(entry => {
    const saved = graphicRun.rows?.[entry.script.id];
    return saved?.scriptRevision === entry.script.revision ? saved : { scriptId: entry.script.id, approvalActive: true, pages: [] };
  });
  const graphicProgress = graphicStageState({ confirmed, requiredCount: row?.quantity || 0, rows: graphicRows, sharedContent: graphicRun.sharedContent });
  const [graphicSelection, setGraphicSelection] = useState(null);
  const graphicTemplateId = graphicSelection?.scope === scope ? graphicSelection.id
    : graphicRun.sharedContent?.templateId || graphicRows.find(item => item.templateId && item.pages?.length)?.templateId
      || graphicActions.templates?.find(template => template.id === DEFAULT_GRAPHIC_TEMPLATE_ID)?.id || graphicActions.templates?.[0]?.id;
  const [graphicRequest, setGraphicRequest] = useState(null);
  const graphicStarting = graphicRequest?.scope === scope && graphicRequest.pending;
  const graphicRequestLock = useRef(false);
  useEffect(() => {
    if (!graphicStarting || !confirmed || !graphicRows.length || graphicRequestLock.current) return;
    graphicRequestLock.current = true;
    const requestScope = scope;
    Promise.resolve().then(() => graphicActions.generateSharedContent(control.id, graphicRequest.templateId)).catch(error => {
      if (activeScope.current === requestScope) setGraphicRequest(value => ({ ...value, error: errorMessage(error) }));
    }).finally(() => {
      graphicRequestLock.current = false;
      if (activeScope.current === requestScope) setGraphicRequest(value => ({ ...value, pending: false }));
    });
  }, [graphicStarting, confirmed, nodes, scope]);
  const oralOutputs = oralGenerationOutputs(oralRun);
  const [generation, setGeneration] = useState({ scope, pending: false, submitted: false });
  const generationRequested = generation.scope === scope && generation.pending;
  const generationSubmitted = generation.scope === scope && generation.submitted;
  const taskReadOnly = readOnly || Boolean(control?.locked);
  const preflightReadOnly = taskReadOnly;
  const activeScope = useRef(scope);
  activeScope.current = scope;
  useEffect(() => () => { activeScope.current = null; }, []);
  const reset = useDailyResetConfirmation(scope);
  useEffect(() => {
    if (!isOral || taskReadOnly || !control || !onOralChange ||
      Object.hasOwn(oralRun, 'presenterId') && oralRun.requiredHumanCount === row.quantity) return;
    onOralChange(control.id, previous => setOralPresenter(previous, presenterId,
      collectOralPreparationScripts(nodes).filter(entry => entry.scheduleId === control.id), row.quantity));
  }, [isOral, taskReadOnly, control?.id, oralRun.presenterId, oralRun.requiredHumanCount, row?.quantity]);
  const mixcutSelection = useRef({ scope });
  if (mixcutSelection.current.scope !== scope) mixcutSelection.current = { scope };
  const preferredScriptId = isMixcut ? resolveMixcutScript(nodes, control?.id, mixcutRun.scriptId || mixcutSelection.current.id)?.id : undefined;
  mixcutSelection.current.id = preferredScriptId;
  const scriptDraft = useDailyScriptDraft({ nodes, scheduleId: control?.id, scope, readOnly: preflightReadOnly, preferredScriptId });
  const scriptNodes = scriptDraft.nodes || nodes;
  const scripts = control ? productionScriptsForSchedule(scriptNodes, control.id) : [];
  const savedScripts = control ? productionScriptsForSchedule(nodes, control.id) : [];
  const [scriptRequest, setScriptRequest] = useState(null);
  const generatingScripts = isMixcut && scriptRequest?.scope === scope;
  // Workbenches can unmount at the brief/script steps. Keep their stage drafts
  // at the task boundary until a committed task/script reset changes identity.
  const draftKey = JSON.stringify([scope, control?.id, control?.production.generation, control?.production.tasksConfirmedAt,
    control?.production.revision, oralRun.resetAt, graphicRun.resetAt, mixcutRun.resetAt,
    !isOral && savedScripts.map(script => [script.id, script.production.revision]),
    graphicRun.sharedContent?.configRevision, Object.values(graphicRun.rows || {}).map(row => [row.scriptId, row.configRevision])]);
  const stageDrafts = useRef(null);
  if (stageDrafts.current?.key !== draftKey) stageDrafts.current = { key: draftKey, store: {} };
  if (isOral && control) {
    // A revised script invalidates its old inputs, but keep the selected group
    // and any unsaved text belonging to the other scripts.
    const revisions = new Map(savedScripts.map(script => [script.production.scriptId, script.production.revision]));
    const previous = stageDrafts.current.revisions;
    if (previous && (previous.size !== revisions.size || savedScripts.some(script =>
      previous.get(script.production.scriptId) !== script.production.revision))) {
      const groupKey = 'oral-group:' + control.id;
      const textKey = 'oral-script-text:' + control.id;
      const { store } = stageDrafts.current;
      const next = {};
      if (revisions.has(store[groupKey])) next[groupKey] = store[groupKey];
      if (store[textKey]) next[textKey] = Object.fromEntries(Object.entries(store[textKey]).filter(
        ([id]) => revisions.has(id) && previous.get(id) === revisions.get(id)));
      stageDrafts.current.store = next;
    }
    stageDrafts.current.revisions = revisions;
  }
  const draftStore = stageDrafts.current.store;
  const scriptsChanged = Boolean(scriptDraft.nodes && scripts.some(script => {
    const saved = savedScripts.find(item => item.id === script.id);
    return saved?.production.revision !== script.production.revision || saved?.content !== script.content;
  }));
  const summary = control ? productionSummary(nodes, control.id) : { approved: 0, active: 0, failed: 0 };
  const requiredScripts = row?.quantity || 0;
  const complete = !scriptsChanged && confirmed && row && scripts.length === requiredScripts && scripts.every(isScriptApproved);
  const savedComplete = confirmed && row && savedScripts.length === requiredScripts && savedScripts.every(isScriptApproved);
  const oralAvailable = isOral && summary.approved > 0;
  const oralSelection = oralHumanSelection(oralRun, row?.quantity || 0);
  const oralAssetsAvailable = isOral && savedComplete && oralSelection.valid && Boolean(oralRun.humansConfirmedAt);
  const protectScripts = hasDailyDownstream(oralRun, graphic[control?.id], mixcut[control?.id]);
  const mixcutAvailable = isMixcut && (summary.approved > 0 || Boolean(mixcut[control?.id]?.jobs?.length));
  const oralOutputAvailable = isOral && (generationRequested || generationSubmitted || (savedComplete && oralOutputs.length > 0));
  const mixcutAvailableStep = mixcutRun.jobs?.length || generationRequested ? 3 : mixcutRun.plan ? 2 : confirmed ? 1 : 0;
  const availableStep = isOral ? (oralOutputAvailable ? 2 : confirmed ? 1 : 0) : isMixcut ? mixcutAvailableStep : isGraphic ? graphicProgress.availableStep : oralOutputAvailable ? 4 : oralAssetsAvailable ? 3 : savedComplete || oralAvailable || mixcutAvailable ? 2 : confirmed ? 1 : 0;
  const [selectedStep, setSelectedStep] = useState(null);
  const [mixcutNavigationBlocked, setMixcutNavigationBlocked] = useState(false);
  const [briefResetVersion, setBriefResetVersion] = useState(0);
  const [mixcutHeaderTarget, setMixcutHeaderTarget] = useState(null);
  const defaultStep = isOral ? (oralOutputAvailable ? 2 : confirmed ? 1 : 0) : isMixcut ? Math.min(mixcutRun.stage ?? mixcutAvailableStep, mixcutAvailableStep) : isGraphic ? graphicProgress.defaultStep : oralOutputAvailable ? 4 : oralAssetsAvailable ? 3 : savedComplete || mixcutAvailable ? 2 : confirmed ? 1 : 0;
  const currentStep = generatingScripts ? 0 : selectedStep === null ? defaultStep : Math.min(selectedStep, availableStep);
  const previousMixcutMatch = useRef({ scope, stage:mixcutRun.stage, plan:mixcutRun.plan });
  useEffect(() => {
    const previous = previousMixcutMatch.current;
    previousMixcutMatch.current = { scope, stage:mixcutRun.stage, plan:mixcutRun.plan };
    // An explicitly selected script step otherwise masks the service's saved
    // completion when its async workbench callback is lost during a rerender.
    if (isMixcut && previous.scope === scope && selectedStep === 1 && mixcutRun.stage === 2 && mixcutRun.plan &&
      (previous.stage !== 2 || previous.plan !== mixcutRun.plan)) setSelectedStep(2);
  }, [scope, isMixcut, mixcutRun.stage, mixcutRun.plan, selectedStep]);
  useEffect(() => {
    if (!generatingScripts || !confirmed || (control.production.generation || 0) !== scriptRequest.generation ||
      savedScripts.length !== row.quantity || savedScripts.some(script => activeStatuses.has(script.production.status))) return;
    setScriptRequest(null);
    setSelectedStep(1);
  }, [generatingScripts, confirmed, control?.production.generation, nodes]);
  const outputStatus = row ? isMixcut ? mixcutRunStatus(control, nodes, row, mixcutRun, resolveMixcutScript) : runStatus(control, nodes, row, oralRun, graphicRun) : null;
  const outputComplete = outputStatus?.label === '已完成';
  const pageTitle = currentStep === 0 ? productionTypeLabel(row?.contentType)
    : isOral ? (currentStep === 1 ? '请确认口播与空镜' : currentStep === 2 ? oralGenerationState(oralRun, generationRequested, requiredScripts * taskDrawCount(nodes, control?.id)).title : productionTypeLabel(row?.contentType)) : isMixcut ? currentStep === 3 ? outputComplete ? '已完成' : outputStatus?.label === '生成中' || (generationRequested && !mixcutRun.jobs?.length) ? '批量生成中...' : '混剪出片' : mixcutSteps[currentStep] : isGraphic ? (currentStep === 1 ? '请确认图文内容' : currentStep === 2 ? (graphicProgress.imageBusy ? '批量生成中...' : graphicProgress.totalPages > 0 && graphicProgress.generatedCount === graphicProgress.totalPages ? '已完成' : '生成图文') : graphicSteps[currentStep]) : currentStep === 1 ? '请确认脚本' : isOral && currentStep === 2 ? '请确认数字人'
    : isOral && currentStep === 3 ? '请确认资产' : isOral && currentStep === 4 ? oralGenerationState(oralRun, generationRequested, requiredScripts * taskDrawCount(nodes, control?.id)).title : productionTypeLabel(row?.contentType);
  const title = useRef(null);
  const scroll = useRef(null);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; title.current?.focus({ preventScroll: true }); }, [currentStep]);
  const continueAfterApproval = useRef(false);
  useEffect(() => { continueAfterApproval.current = false; setScriptRequest(null); setSelectedStep(null); setGeneration({ scope, pending: false, submitted: false }); title.current?.focus({ preventScroll: true }); }, [scope]);
  useEffect(() => {
    if (continueAfterApproval.current && availableStep >= 2) {
      continueAfterApproval.current = false;
      setSelectedStep(2);
    }
  }, [availableStep, summary.approved]);
  const ready = scripts.filter(script => canApproveScript(script) && !isScriptApproved(script) && !script.locked);
  const passedCount = scripts.filter(canApproveScript).length;
  const canContinue = Boolean(row && scripts.length >= row.quantity && scripts.length > 0 && passedCount === scripts.length)
    && !scripts.some(script => activeStatuses.has(script.production.status))
    && (complete || (!preflightReadOnly && ready.length > 0 && summary.active === 0));
  const missing = row && confirmed ? Math.max(0, row.quantity - scripts.length) : 0;
  const goBack = () => {
    continueAfterApproval.current = false;
    onBack?.();
  };

  const mixcutContext = useRef(null);
  mixcutContext.current = { scope, scriptDraft, run: mixcutRun, preferredScriptId, readOnly: taskReadOnly };
  const confirmMixcutScript = async (selection, { deferCommit = false } = {}) => {
    const before = mixcutContext.current;
    const ids = Array.isArray(selection) ? selection : [selection];
    if (before.readOnly || !ids.length) throw Error('当前任务只读。');
    const candidates = productionScriptsForSchedule(before.scriptDraft.getNodes(), control.id);
    if (ids.some(id => !candidates.some(script => script.id === id))) throw Error('当前脚本已变化，请重新确认。');
    for (const id of ids) {
      const input = before.scriptDraft.getNodes().find(node => node.id === id);
      if (input?.production.check?.mode === 'mock' && input.production.check.issues?.some(issue => issue.code?.startsWith('mock_'))) {
        const examples = new Set(MOCK_SCRIPT_REVIEW_EXAMPLES.map(item => item.quote));
        const body = input.content.split('\n').filter(line => !examples.has(line.trim())).join('\n').trim();
        if (body !== input.content) before.scriptDraft.edit(id, body);
      }
      await before.scriptDraft.check(id);
      if (activeScope.current !== before.scope) throw Error('当前任务已切换。');
      const script = before.scriptDraft.getNodes().find(node => node.id === id);
      if (!script || !canApproveScript(script)) throw Error(script?.production?.check?.issues?.[0]?.message || script?.production?.error || '请确认脚本内容。');
    }
    const draftNodes = before.scriptDraft.getNodes();
    const confirmedNodes = approveProductionScripts(draftNodes, control.id, ids);
    const script = draftNodes.find(node => node.id === ids[0]);
    const patch = { scriptId: script.id, scriptRevision: script.production.revision };
    const run = updateMixcutConfig(mixcutContext.current.run, patch);
    const commit = () => {
      if (activeScope.current !== before.scope || mixcutContext.current.readOnly) throw Error('当前任务已切换或只读。');
      onCommitScripts?.(control.id, confirmedNodes, ids, false);
      mixcutContext.current.scriptDraft.clear();
    };
    if (!deferCommit) {
      commit();
      onMixcutChange?.(control.id, previous => updateMixcutConfig(previous, patch));
    }
    return { nodes: confirmedNodes, ...patch, run, ...(deferCommit && { commit }) };
  };
  const changeMixcutStep = stage => {
    setGeneration({ scope, pending: stage === 3 && Boolean(mixcutRun.plan?.ready) && !mixcutRun.jobs?.length, submitted: Boolean(mixcutRun.jobs?.length) });
    setSelectedStep(stage);
    if (!taskReadOnly) onMixcutChange?.(control.id, previous => ({ ...previous, stage }));
  };

  const oralSaveContext = useRef(null);
  oralSaveContext.current = { scope, nodes, readOnly: taskReadOnly };
  const prepareOralScript = async (id, body) => {
    if (taskReadOnly || !body.trim()) throw Error('请填写脚本正文。');
    const saveScope = scope;
    const original = nodes.find(node => node.id === id);
    if (!original || original.locked) throw Error('当前脚本不可编辑。');
    try {
      scriptDraft.edit(id, body);
      await scriptDraft.check(id);
      const current = oralSaveContext.current;
      if (activeScope.current !== saveScope || current.scope !== saveScope || current.readOnly || current.nodes.find(node => node.id === id)?.production.revision !== original.production.revision)
        throw Error('当前任务或脚本已变化，请重新保存。');
      const checkedNodes = scriptDraft.getNodes();
      const checked = checkedNodes.find(node => node.id === id);
      if (!canApproveScript(checked)) throw Error(checked?.production.error || checked?.production.check?.issues?.[0]?.message || '脚本自检未通过，请修改后保存。');
      return () => {
        if (activeScope.current !== saveScope || oralSaveContext.current.scope !== saveScope || oralSaveContext.current.readOnly) return;
        onCommitScripts?.(control.id, checkedNodes.filter(node => node.id === id), [], false);
      };
    } finally { scriptDraft.clear(); }
  };
  const assetStage = row && isOral && currentStep === 1;
  const mixcutScriptDraft = draftStore[project?.id + ':' + control?.id + ':1'];
  const navigationAvailable = generatingScripts ? 0 : isMixcut && currentStep === 1 && !taskReadOnly && (mixcutNavigationBlocked || scriptsChanged || mixcutScriptDraft ||
    (!mixcutRun.jobs?.length && (!scripts.length || scripts.length !== Number(row.quantity) || !scripts.every(script => mixcutScriptCopyState(script,
      mixcutRun.scriptCopies?.[script.id], mixcutPresentation(row, mixcutRun.presentation, mixcutRun.flowerText)).ready)))) ? 1 : availableStep;
  return <section className={'dc-workspace' + (row && currentStep === 0 ? ' dc-workspace--brief' : '') + (assetStage ? ' dc-workspace--assets' : '') + (isGraphic ? ' dc-workspace--graphic' : '')} aria-label="每日创作工作台" onKeyDown={stop}>
    <DailyActionLayout>
    <header className="dc-page-header dc-page-header--task"><button type="button" className="dc-back" onClick={goBack} aria-label="返回画布"><ArrowLeft size={18} aria-hidden="true" /><span>{row ? '每日创作｜' + productionTypeLabel(row.contentType) : '返回'}</span></button>
      {entry.rowId && row && <StepNavigation current={currentStep} available={navigationAvailable} onChange={stage => { if (isMixcut && stage > 1 && currentStep === 1 && draftStore[project?.id + ':' + control?.id + ':1']) return; if (stage <= navigationAvailable) (isMixcut ? changeMixcutStep : setSelectedStep)(stage); }} oral={isOral} graphic={isGraphic} mixcut={isMixcut} scriptComplete={complete} outputComplete={outputComplete} />}
    </header>
    <div className="dc-page-scroll" ref={scroll}><div className="dc-page-content">
      {!row ? <div className="dc-missing-task"><h1 ref={title} tabIndex={-1}>{loading ? '正在读取任务' : '任务不存在或已移除'}</h1>
        <p>{errorMessage(error) || '请返回画布重新选择任务。已保存的创作记录会保留。'}</p><button type="button" className="dc-secondary" onClick={goBack}>返回画布</button></div>
      : <>
        <TaskSummary title={pageTitle} titleRef={title}>
          {(isMixcut || (isGraphic && currentStep === 2 || isOral && currentStep === 2)) && <div className="dc-title-actions" ref={setMixcutHeaderTarget} />}
          {!isMixcut && (isGraphic || currentStep === 1) && (preflightReadOnly || !isGraphic && scriptDraft.nodes) && <span className="dc-auto-save">{preflightReadOnly ? '只读查看' : '确认后保存修改'}</span>}
        </TaskSummary>
        {(isMixcut ? currentStep === 3 : (isOral || isGraphic) && currentStep === 2) && /生成中/u.test(pageTitle) && <p className="dc-generation-notice" role="status">预计生成时间较长，将在全部完成后为您推动飞书通知</p>}
        {taskReadOnly && <p className="dc-notice">当前任务只读，可以查看内容和确认记录。</p>}
        {errorMessage(error) && <p className="dc-error dc-page-error" role="alert"><CircleAlert size={15} aria-hidden="true" />{errorMessage(error)}</p>}
        {currentStep === 0 && <TaskBriefForm key={(control?.id || row.id) + ':' + row.theme + ':' + confirmed + ':' + briefResetVersion} row={row} confirmed={confirmed} graphic={isGraphic} mixcut={isMixcut}
          graphicTemplates={graphicActions.templates} graphicTemplateId={graphicTemplateId} onGraphicTemplateChange={id => setGraphicSelection({ scope, id })}
          mixcutTemplateId={mixcutTemplateId} onMixcutTemplateChange={id => setMixcutTemplateSelection({ scope, id })}
          mixcutUploadedTemplates={mixcutRun.uploadedTemplates || []} onMixcutTemplateUpload={async file => {
            if (taskReadOnly || !control) throw Error('当前任务不可上传模板。');
            const template = uploadedMixcutTemplate(await uploadOralAsset('mixcut-template', file));
            if (!template) throw Error('上传结果无效，请重新上传模板。');
            if (activeScope.current !== scope) throw Error('任务已切换，请返回原任务查看模板。');
            onMixcutChange?.(control.id, previous => ({ ...previous, uploadedTemplates:[...(previous.uploadedTemplates || []).filter(item => item.id !== template.id), template] }));
            return template;
          }}
          oral={isOral} presenterId={presenterId} catalog={graphicCatalog}
          onPresenterChange={humanId => {
            if (preflightReadOnly || !control) return;
            reset.request(Boolean(oralRun.jobs?.length), '主播', '已生成的口播音频、视频及其审核记录', () => {
              onOralChange?.(control.id, previous => setOralPresenter(previous.jobs?.length
                ? resetProductionRun(previous, { ...previous, jobs: [] }) : previous, humanId,
                collectOralPreparationScripts(nodes).filter(entry => entry.scheduleId === control.id), row.quantity));
            });
          }}
          outputQuantity={mixcutRun.count ?? 5}
          onOutputQuantityChange={count => onMixcutChange?.(control.id, previous => updateMixcutConfig(previous, { count }))}
          edited={control?.production.taskBriefEdited} readOnly={preflightReadOnly} generatingScripts={generatingScripts} disabled={!control || generatingScripts || isGraphic && (graphicStarting || graphicProgress.contentBusy || !graphicActions.generateSharedContent)}
          onNext={confirmed ? () => {
            if (isGraphic && !graphicProgress.sharedPageCount) {
              delete draftStore[control.id + ':shared-content'];
              setGraphicRequest({ scope, pending: true, templateId: graphicTemplateId });
            }
            setSelectedStep(1);
          } : undefined}
          onChange={brief => onBriefChange?.(control.id, brief)}
          onSubmit={(brief, options) => !generatingScripts && reset.request(confirmed, '任务信息', isGraphic ? '已生成的图文文案、资产和成图' : '已生成的脚本及后续内容', () => {
            setGeneration({ scope, pending: false, submitted: false });
            scriptDraft.clear();
            if (isMixcut) setScriptRequest({ scope, generation: (control.production.generation || 0) + (confirmed ? 1 : 0) });
            onConfirm?.(control.id, brief);
            if (isMixcut && options?.outputQuantity) onMixcutChange?.(control.id, previous => updateMixcutConfig(previous, { count: options.outputQuantity, templateId: options.templateId }));
            if (isGraphic) {
              delete draftStore[control.id + ':shared-content'];
              setGraphicRequest({ scope, pending: true, templateId: graphicTemplateId });
            }
            setSelectedStep(isMixcut ? 0 : 1);
          }, () => { setGraphicSelection(null); setMixcutTemplateSelection(null); setBriefResetVersion(version => version + 1); })} />}
        {isGraphic && graphicRequest?.scope === scope && graphicRequest.error && <p className="dc-error" role="alert">{graphicRequest.error}</p>}
        {currentStep === 1 && !isGraphic && !isMixcut && !isOral && <section className="dc-script-stage" aria-label="脚本确认">
          {missing > 0 && <p className="dc-error" role="status"><CircleAlert size={15} aria-hidden="true" />有 {missing} 条脚本记录暂不可用，已有内容仍已保留。</p>}
          <div className="dc-script-grid">{scripts.map(script => <ScriptCard key={script.id} node={script} readOnly={preflightReadOnly}
            onEditScript={preflightReadOnly ? undefined : protectScripts || scriptDraft.nodes ? scriptDraft.edit : onEditScript}
            onGenerate={preflightReadOnly ? undefined : protectScripts || scriptDraft.nodes ? scriptDraft.generate : onGenerate}
            onCheck={preflightReadOnly ? undefined : protectScripts || scriptDraft.nodes ? scriptDraft.check : onCheck}
            onOptimize={preflightReadOnly ? undefined : protectScripts || scriptDraft.nodes ? scriptDraft.optimize : onOptimize} />)}</div>
          {!scripts.length && <EmptyMessage title={loading ? '正在读取脚本' : '暂无可用脚本'} busy={loading}>
            {!loading && <button type="button" className="dc-secondary" onClick={() => setSelectedStep(0)}>返回编辑任务</button>}
          </EmptyMessage>}
        </section>}
        {currentStep >= 1 && isOral && <OralProductionWorkbench scheduleId={control.id} nodes={nodes} oral={oralRun} draftStore={draftStore} headerTarget={mixcutHeaderTarget}
          embedded
          stage={currentStep === 1 ? 'confirmation' : 'output'}
          onPrepareScript={prepareOralScript} onGenerateScript={onGenerate}
          onConfirmScripts={() => onApprove?.(control.id, savedScripts.filter(canApproveScript).map(script => script.id))} requiredCount={row.quantity} drawCount={taskDrawCount(nodes, control.id)}
          catalog={graphicCatalog}
          onPrevious={() => setSelectedStep(currentStep - 1)} viewOnlyNavigation={taskReadOnly}
          onContinue={() => setSelectedStep(3)} onSelectHumans={() => setSelectedStep(2)}
          onViewOutput={() => setSelectedStep(2)}
          onGenerate={() => { setGeneration(current => ({ scope, pending: true, submitted: current.scope === scope && current.submitted })); setSelectedStep(2); }}
          onGenerateDone={() => { if (activeScope.current === scope) setGeneration({ scope, pending: false, submitted: true }); }}
          onGenerateError={() => {
            if (activeScope.current !== scope) return;
            setGeneration(current => current.scope === scope ? { ...current, pending: false } : current);
            setSelectedStep(generationSubmitted || oralOutputs.length ? 2 : 1);
          }}
          onChange={update => {
            if (preflightReadOnly) return;
            if (update?.resetAt && update.resetAt !== oralRun.resetAt) setGeneration({ scope, pending: false, submitted: false });
            onOralChange?.(control.id, update);
          }} actions={oralActions} readOnly={taskReadOnly} />}
        {currentStep >= 1 && isGraphic && confirmed && <GraphicProductionWorkbench draftStore={draftStore} headerTarget={mixcutHeaderTarget} scheduleId={control.id} nodes={nodes} run={graphicRun} actions={graphicActions} readOnly={taskReadOnly} catalog={graphicCatalog} stage={currentStep} onStageChange={setSelectedStep} requiredCount={row.quantity} />}
        {currentStep >= 1 && isMixcut && <MixcutProductionWorkbench draftStore={draftStore} headerTarget={mixcutHeaderTarget} scheduleId={control.id} projectId={project?.id} nodes={nodes} scripts={scripts} task={row} stage={currentStep} mixcut={mixcutRun}
          scriptChanged={scriptsChanged} onRestoreScript={() => scriptDraft.clear()}
          onChange={update => onMixcutChange?.(control.id, update)} actions={mixcutActions} onStageChange={changeMixcutStep} onScriptNavigationBlocked={setMixcutNavigationBlocked}
          onEditScript={scriptDraft.edit} onCheckScript={scriptDraft.check} onGenerateScript={scriptDraft.generate} onConfirmScript={confirmMixcutScript} readOnly={taskReadOnly} />}
        {currentStep === 2 && !isOral && !isGraphic && !isMixcut && <section className="dc-complete" role="status"><span className="dc-complete-icon"><CheckCheck size={30} aria-hidden="true" /></span>
          <p className="dc-eyebrow">公共前置已完成</p><h2>{row.quantity} 条脚本已确认</h2><p>等待进入{productionTypeLabel(row.contentType)}专属流程。脚本和确认记录已保存在任务工作台。</p>
          <div><button type="button" className="dc-secondary" onClick={() => setSelectedStep(1)}><FileText size={15} aria-hidden="true" />查看已确认脚本</button>
            <button type="button" className="dc-primary" onClick={() => onBack?.()}>返回<ArrowRight size={15} aria-hidden="true" /></button></div>
        </section>}
      </>}
    </div></div>
    {entry.rowId && row && currentStep === 1 && !isGraphic && !isMixcut && !isOral && <DailyProgressBar label="已自检" count={passedCount} total={row.quantity}>
      <div className="dc-step-actions"><button type="button" className="dc-secondary" onClick={() => setSelectedStep(0)}><ArrowLeft size={18} aria-hidden="true" />上一步</button>
      <button type="button" className="dc-primary" disabled={!canContinue} onClick={() => {
        if (!canContinue) return;
        if (complete) { setSelectedStep(2); return; }
        reset.request(scriptsChanged && protectScripts, '脚本', isOral ? '数字人选择、资产确认及已生成的视频' : '后续制作内容与生成结果', () => {
          if (scriptsChanged && protectScripts) setGeneration({ scope, pending: false, submitted: false });
          continueAfterApproval.current = true;
          if (scriptDraft.nodes) { onCommitScripts?.(control.id, scriptDraft.nodes, ready.map(script => script.id), scriptsChanged); scriptDraft.clear(); }
          else onApprove?.(control.id, ready.map(script => script.id));
        }, () => scriptDraft.clear());
      }}>{complete ? '下一步' : '确认并继续'}<ArrowRight size={15} aria-hidden="true" /></button></div></DailyProgressBar>}
    {reset.dialog}
  </DailyActionLayout></section>;
}
