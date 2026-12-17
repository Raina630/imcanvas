import { drawLabel } from './im-canvas-production-draws.js';
import { useCreationOutputGroups, renderCreationOutputGroups, DrawPlaceholder } from './im-canvas-creation-group-tabs.jsx';
import { getGraphicPalette } from './im-canvas-graphic-palettes.js';
import { outputCheckState } from './im-canvas-production-output-check.js';
import { GRAPHIC_FIELD_MAX_LENGTH, limitGraphicField } from './im-canvas-graphic-copy-limit.js';
import { graphicPosterHeadlines } from './im-canvas-graphic-headlines.js';
import { mergeMatchedGraphicAssets } from './im-canvas-graphic-mock.js';
import { activeGraphicRows, graphicSharedContent, graphicSharedSignature, graphicSharedAssetIssues, reduceGraphicSharedContent } from './im-canvas-graphic-shared-content.js';
import { useDailyResetConfirmation } from './im-canvas-daily-reset-dialog.jsx';
import { useDailyStageDraft } from './im-canvas-daily-stage-draft.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { OralChoiceDialog } from './im-canvas-oral-choice-dialog.jsx';
import { DailyActionBar } from './im-canvas-daily-action-bar.jsx';
import { ProductionReviewActions } from './im-canvas-production-review-actions.jsx';
import { VideoGenerationState } from './im-canvas-video-generation-state.jsx';
import { ArrowLeft, ArrowRight, Check, CircleAlert, Download, Image, LayoutTemplate, LoaderCircle, Plus, RefreshCw, Scan, Upload, X } from 'lucide-react';
import { collectGraphicTasks } from './im-canvas-graphic-task-source.js';
import { graphicStageState } from './im-canvas-graphic-stages.js';
import { settleGraphicJobs as settleActions } from './im-canvas-graphic-execution.js';
import { setGraphicTemplate, editGraphicCopy, updateGraphicPage, currentGraphicVersion as pageVersion, graphicCopyConfirmed as confirmedCopy, graphicCopyIssues, graphicApprovedPages, graphicOutputChecks } from './im-canvas-graphic-workflow.js';
import { ImageRepaintDialog } from './im-canvas-image-repaint.jsx';
import { NodeAssetMenu } from './im-canvas-asset-mentions.jsx';
import { oralAssetDetailConfig } from './im-canvas-oral-asset-detail.js';
import { graphicComparisonBody, graphicImageSlots } from './im-canvas-graphic-comparison.js';
import { AssetDrawer } from './im-canvas-night-batch-review.jsx';
import { matchGraphicAssets } from './im-canvas-graphic-adapters.js';

const busyStatuses = new Set(['queued', 'generating', 'matching', 'rendering']);
const approvedPage = page => Boolean(page.status === 'ready' && pageVersion(page)?.ref);
const errorText = error => error?.message || String(error || '操作失败，请重试。');
const factText = value => typeof value === 'string' ? value : value?.message || value?.label || value?.field || '资料待补充';
const assetKey = item => [item.source || '', item.projectId || '', item.id || ''].join(':');
const usableAsset = asset => Boolean(asset && ['matched', 'uploaded', 'generated'].includes(asset.status) && (asset.src || asset.ref?.id || asset.ref?.src));

function copyLimit(template, key) {
  const slot = (template?.textSlots || []).find(item => item.id === key || (key === 'title' ? /标题/.test(item.label || '') : /正文|说明/.test(item.label || '')));
  return Number(slot?.maxChars) || 0;
}
function overflowIssues(row, page) {
  const issues = [];
  for (const key of ['title', 'body']) {
    if (page.copy?.comparisonRows && key === 'body') continue;
    const limit = copyLimit(row.template, key);
    if (limit && Array.from(page.copy?.[key] || '').length > limit) issues.push((key === 'title' ? '标题' : '正文') + '超过模板上限 ' + limit + ' 字');
  }
  const extra = page.overflowIssues || page.overflow;
  return [...issues, ...(Array.isArray(extra) ? extra.map(factText) : [])];
}

function useImageSource(ref, getSrc) {
  const [result, setResult] = useState({ src: '', error: '' });
  const resolve = useRef(getSrc);
  resolve.current = getSrc;
  const key = JSON.stringify(ref || null);
  useEffect(() => {
    let active = true, owned = '';
    setResult({ src: '', error: '' });
    if (!ref) return;
    Promise.resolve(resolve.current ? resolve.current(ref) : ref.src || '').then(value => {
      const src = typeof value === 'string' ? value : value?.src || '';
      if (src.startsWith('blob:')) owned = src;
      if (active) setResult({ src, error: src ? '' : '图片暂不可用，请重新生成或替换。' });
      else if (owned) { URL.revokeObjectURL(owned); owned = ''; }
    }).catch(error => { if (active) setResult({ src: '', error: errorText(error) }); });
    return () => { active = false; if (owned) URL.revokeObjectURL(owned); };
  }, [key]);
  return result;
}

function useGraphicActions(scope, readOnly) {
  const [busy, setBusy] = useState({});
  const [error, setError] = useState('');
  const inFlight = useRef(new Set());
  const mounted = useRef(true);
  const current = useRef(scope);
  current.current = scope;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setBusy({}); setError(''); inFlight.current.clear(); }, [scope]);
  async function invoke(key, action, rethrow = false) {
    if (readOnly || inFlight.current.has(key)) return;
    const start = scope;
    inFlight.current.add(key); setBusy(value => ({ ...value, [key]: true })); setError('');
    try { return await action(); }
    catch (failure) {
      if (mounted.current && current.current === start) setError(errorText(failure));
      if (rethrow) throw failure;
    }
    finally {
      if (mounted.current && current.current === start) { inFlight.current.delete(key); setBusy(value => ({ ...value, [key]: false })); }
    }
  }
  return { busy, error, invoke };
}

function Notice({ children, error = false }) {
  return <p className={'graphic-notice' + (error ? ' graphic-notice--error' : '')} role={error ? 'alert' : 'status'}><CircleAlert size={14} aria-hidden="true" /><span>{children}</span></p>;
}
function PaletteBadge({ row }) {
  const palette = row.template?.palette || getGraphicPalette(row.paletteId);
  return palette ? <span className="graphic-palette-badge"><i aria-hidden="true" style={{ background: palette.background, borderColor: palette.accent }} />{palette.name}</span> : null;
}
function RowHeading({ row, children }) {
  return <header className="graphic-row-heading"><div><h3>图文讲解 {row.sequence || 1}</h3><PaletteBadge row={row} /></div><div className="graphic-row-actions">{children}</div></header>;
}

function TemplateImageViewer({ template, onClose }) {
  useEffect(() => {
    const detail = window.IMAssetDetail;
    if (!detail) { onClose(); return; }
    const panel = detail.openImageFullscreen({
      src: template.preview || template.previewSrc, name: template.name,
    }, { onClose });
    return () => { panel.close(); };
  }, []);
  return null;
}

function TemplatePreview({ template }) {
  const [zoomed, setZoomed] = useState(false);
  if (template.preview || template.previewSrc) return <button type="button" className="graphic-template-visual" aria-label={'查看' + template.name + '模板大图'} aria-haspopup="dialog" onClick={() => setZoomed(true)}>
    <img className="graphic-template-preview" src={template.preview || template.previewSrc} alt={template.name + '模板预览'} />
    {zoomed && <TemplateImageViewer template={template} onClose={() => setZoomed(false)} />}
  </button>;
  const slots = template.imageSlots || [{ id: 'image' }];
  return <div className="graphic-template-drawing" aria-hidden="true"><span /><div style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}>{slots.map(slot => <i key={slot.id} />)}</div><b /><b /></div>;
}

export function GraphicTemplateField({ templates = [], templateId, onChange, disabled, label = '图文模板', confirmSelection = false, onUpload }) {
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState(templateId);
  const [uploading, setUploading] = useState(false), [uploadError, setUploadError] = useState('');
  const uploadInput = useRef(null), uploadGeneration = useRef(0);
  const trigger = useRef(null);
  const selected = templates.find(template => template.id === templateId);
  const close = () => { ++uploadGeneration.current; setOpen(false); setUploading(false); setUploadError(''); trigger.current?.focus({ preventScroll: true }); };
  const show = () => { setPendingId(templateId); setUploadError(''); setOpen(true); };
  useEffect(() => { if (disabled) close(); return () => { ++uploadGeneration.current; }; }, [disabled]);
  const upload = async file => {
    if (!file || disabled || uploading || !onUpload) return;
    const generation = ++uploadGeneration.current;
    setUploading(true); setUploadError('');
    try {
      const template = await onUpload(file);
      if (generation === uploadGeneration.current && template?.id) setPendingId(template.id);
    } catch (error) {
      if (generation === uploadGeneration.current) setUploadError(error.message || '模板上传失败，请重试。');
    } finally { if (generation === uploadGeneration.current) setUploading(false); }
  };
  return <div className="dc-brief-presenter dc-brief-template">
    <section className="nbr-assets oral-asset-section oral-fixed-human" aria-label={label}>
      <h4>{label}</h4>
      <div className="nbr-asset-grid">
        {selected ? <div className="oral-collection-item">
          <div className="nbr-asset-card graphic-brief-template-card">
            <TemplatePreview template={selected} />
          </div>
          {!disabled && <button type="button" className="oral-asset-remove" aria-label={'清空' + label} title="清空模板" onClick={() => onChange?.('')}><X size={14} aria-hidden="true" /></button>}
        </div> : <button ref={trigger} type="button" className="nbr-add-asset oral-add-asset" disabled={disabled} aria-label={'添加' + label} aria-haspopup="dialog" onClick={show}><Plus size={22} aria-hidden="true" /><span>{'添加' + label}</span></button>}
      </div>
    </section>
    {open && !disabled && <OralChoiceDialog title={'选择' + label} onClose={close} className={'graphic-template-picker' + (confirmSelection ? ' mixcut-brief-template-picker' : '')}
      footer={confirmSelection && <>
        {onUpload && <><input ref={uploadInput} hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label={'上传' + label + '图片'}
          onChange={event => { const file = event.target.files[0]; event.target.value = ''; void upload(file); }} />
          <span className="oral-choice-hint">PNG、JPEG、WebP，单张不超过 12 MB</span>
          <button type="button" className="dc-primary" disabled={uploading} onClick={() => uploadInput.current?.click()}>{uploading ? <LoaderCircle size={14} className="dc-spinner" /> : <Upload size={14} />}{uploading ? '上传中…' : '上传模板'}</button></>}
        <button type="button" className="dc-secondary" onClick={close}>取消</button>
        <button type="button" className="dc-primary" disabled={uploading || !pendingId || !templates.some(template => template.id === pendingId)} onClick={() => { onChange?.(pendingId); close(); }}>确认</button>
      </>}>
      {uploadError && <p className="dc-error oral-error" role="alert">{uploadError}</p>}
      <div className="graphic-template-grid" role="radiogroup" aria-label={'选择' + label} aria-busy={uploading}>{templates.map(template => <article className="graphic-template-card" key={template.id} data-selected={template.id === (confirmSelection ? pendingId : templateId)}>
        <TemplatePreview template={template} />
        <input type="radio" name="graphic-template-choice" value={template.id} className="oral-human-check" aria-label={'选择模板：' + template.name} disabled={uploading} checked={template.id === (confirmSelection ? pendingId : templateId)} onChange={() => { if (confirmSelection) setPendingId(template.id); else { onChange?.(template.id); close(); } }} />
      </article>)}</div>
      {!templates.length && <Notice>模板库暂不可用，请稍后重试。</Notice>}
    </OralChoiceDialog>}
  </div>;
}

function InlineGraphicAsset({ row, page, slot, ...props }) {
  const targets = [];
  for (const candidate of row.pages) for (const item of graphicImageSlots(candidate, row.template)) {
    if (page.copy?.comparisonModels?.length ? item.label === slot.label : candidate.id === page.id && item.id === slot.id)
      targets.push({ pageId: candidate.id, slotId: item.id });
  }
  const asset = (page.assets || []).find(item => item.slotId === slot.id) || { slotId: slot.id, status: 'missing' };
  return <AssetSlot {...props} row={row} page={page} asset={{ ...asset, label: slot.label }} targets={targets} />;
}

function GraphicHeadlineFields({ page, row, actions, scheduleId, disabled }) {
  const headlines = graphicPosterHeadlines(page.copy);
  return <div className="graphic-headline-fields">{[['primaryTitle', '一级标题'], ['secondaryTitle', '二级标题']].map(([key, label]) =>
    <label className="graphic-copy-field" key={key}><span>{label}<small>{Array.from(headlines[key]).length} / {GRAPHIC_FIELD_MAX_LENGTH} 字</small></span>
      <input type="text" className="dc-brief-input" aria-label={label} maxLength={GRAPHIC_FIELD_MAX_LENGTH} value={headlines[key]} readOnly={disabled}
        onChange={event => actions.editCopy(scheduleId, row.scriptId, page.id, { ...page.copy, ...headlines, [key]: limitGraphicField(event.target.value) })} />
    </label>)}</div>;
}

function SharedContentStage({ row, actions, scheduleId, readOnly, state }) {
  const busy = readOnly || state.busy.content || state.busy.match || state.busy.advance || busyStatuses.has(row.status);
  const assetProps = { row, actions, scheduleId, disabled: Boolean(busy), state, catalog: actions.catalog || [] };
  const issues = row.pages?.length ? graphicCopyIssues(row).filter(issue => !/对比文案待补充/u.test(issue)) : [];
  const heading = (page, index) => <header className="graphic-content-heading">
    <div className="dc-card-heading">{page && <span className="dc-card-number">{page.order || index + 1}</span>}<h3>图文内容</h3></div>
    <div className="graphic-row-actions">
      {!!row.pages?.length && <button type="button" className="dc-secondary" disabled={busy || !actions.matchAssets} onClick={() => actions.matchAssets(scheduleId)}><RefreshCw size={13} aria-hidden="true" />重新匹配素材</button>}
      <button type="button" className="dc-secondary" disabled={busy || !row.templateId || !actions.generateContent} onClick={() => actions.generateContent(scheduleId)}><RefreshCw size={13} className={state.busy.content ? 'dc-spinner' : undefined} aria-hidden="true" />{state.busy.content ? '正在生成…' : row.pages?.length ? '重新生成文案' : '生成文案'}</button>
    </div>
  </header>;
  return <article className="graphic-content-card" aria-label="文案与素材确认" aria-busy={Boolean(busy && !readOnly)}>
    {row.error && <Notice error>{row.error}</Notice>}
    {!row.pages?.length ? <>{heading()}<div className="graphic-empty" role="status"><LayoutTemplate size={26} aria-hidden="true" /><p>{state.busy.content ? '正在根据所选模板生成文案并匹配素材…' : '模板已选定，生成文案后可在这里编辑文字和确认配图。'}</p></div></> :
      <div className="graphic-shared-pages">{row.pages.map((page, index) => page.copy?.comparisonModels?.length ?
        <section className="graphic-comparison-page" key={page.id} aria-label={'第 ' + page.order + ' 页图文内容'}>
          {heading(page, index)}
          <GraphicHeadlineFields page={page} row={row} actions={actions} scheduleId={scheduleId} disabled={Boolean(busy)} />
          <div className="graphic-comparison-scroll" role="region" aria-label={'第 ' + page.order + ' 页车型对比表'} tabIndex={0}>
            <table className="graphic-comparison-table" style={{ minWidth: 144 + page.copy.comparisonModels.length * 180 }}>
              <thead><tr><th scope="col">对比维度</th>{page.copy.comparisonModels.map((model, ci) => <th scope="col" key={model}><span className="graphic-comparison-role">{ci === 0 ? '本品名称' : '竞品名称'}</span>{model}</th>)}</tr></thead>
              <tbody><tr className="graphic-comparison-images"><th scope="row">配图</th>{graphicImageSlots(page, row.template).map(slot => <td key={slot.id}><InlineGraphicAsset {...assetProps} page={page} slot={slot} /></td>)}</tr>
                {(page.copy.comparisonRows || []).map((item, ri) => <tr key={ri}><th scope="row">{item.dimension}</th>{page.copy.comparisonModels.map((model, ci) => <td key={model}><textarea rows={2} maxLength={GRAPHIC_FIELD_MAX_LENGTH} aria-label={model + ' · ' + item.dimension} value={item.values[ci] || ''} readOnly={Boolean(busy)} onChange={event => {
                  const comparisonRows = page.copy.comparisonRows.map((entry, i) => i === ri ? { ...entry, values: entry.values.map((value, c) => c === ci ? limitGraphicField(event.target.value) : value) } : entry);
                  actions.editCopy(scheduleId, row.scriptId, page.id, { ...page.copy, comparisonRows,
                    comparisonValues: page.copy.comparisonModels.map((_, i) => comparisonRows.map(entry => entry.values[i] || '待补充资料').join('；')),
                    body: comparisonRows.map(entry => entry.dimension + '\n' + graphicComparisonBody(page.copy.comparisonModels, entry.values)).join('\n') });
                }} /></td>)}</tr>)}
              </tbody>
            </table>
          </div>
        </section> : <section className="graphic-shared-page" key={page.id} aria-label={'第 ' + page.order + ' 页图文内容'}>
          {heading(page, index)}
          <GraphicHeadlineFields page={page} row={row} actions={actions} scheduleId={scheduleId} disabled={Boolean(busy)} />
          <div className="graphic-shared-page-body"><div className="graphic-copy-fields">
            {(row.template?.textSlots || [{ id: 'title', label: '标题' }, { id: 'body', label: '正文' }]).map(slot => {
              const count = Array.from(page.copy?.[slot.id] || '').length, limit = copyLimit(row.template, slot.id);
              return <label key={slot.id} className="graphic-copy-field"><span>{slot.label || slot.id}<small data-overflow={Boolean(limit && count > limit)}>{count}{limit ? ' / ' + limit : ''} 字</small></span>
                <textarea rows={slot.id === 'title' ? 2 : 4} maxLength={GRAPHIC_FIELD_MAX_LENGTH} value={page.copy?.[slot.id] || ''} readOnly={Boolean(busy)} aria-invalid={Boolean(limit && count > limit)} onChange={event => actions.editCopy(scheduleId, row.scriptId, page.id, { ...page.copy, [slot.id]: limitGraphicField(event.target.value) })} /></label>;
            })}
            {overflowIssues(row, page).map((issue, i) => <p className="graphic-field-error" key={i} role="alert">{issue}</p>)}
            {!!page.missingFacts?.length && <Notice error>{page.missingFacts.map(factText).join('；')}。请补充 wiki 资料后重新生成。</Notice>}
            {!!page.wikiRefs?.length && <details className="graphic-sources"><summary>查看 wiki 依据 · {page.wikiRefs.length} 条</summary><ul>{page.wikiRefs.map((ref, i) => <li key={ref.id || i}>{ref.title || ref.name || factText(ref)}</li>)}</ul></details>}
          </div><div className="graphic-inline-assets">{graphicImageSlots(page, row.template).map(slot => <InlineGraphicAsset {...assetProps} key={slot.id} page={page} slot={slot} />)}</div></div>
        </section>)}</div>}
    {issues.length > 0 && <Notice error>{issues.join('；')}</Notice>}
  </article>;
}

function AssetSlot({ asset, page, row, catalog, actions, scheduleId, disabled, state, targets }) {
  const pickerTrigger = useRef(null), detailDialog = useRef(null), draftUrls = useRef(new Set());
  const [editing, setEditing] = useState(false);
  const [anchor, setAnchor] = useState(null);
  const [failed, setFailed] = useState(false);
  const key = 'asset-' + row.scriptId + '-' + page.id + '-' + asset.slotId;
  const imageAssets = catalog.filter(item => item.available !== false && (item.type === 'image' || item.type?.startsWith('image/')));
  const available = usableAsset(asset);
  const { src, error } = useImageSource(available ? { ...asset.ref, ...(asset.src && { src: asset.src }) } : null, actions.getSrc);
  const label = asset.label || row.template?.imageSlots?.find(slot => slot.id === asset.slotId)?.label || '配图';
  const name = asset.name || asset.ref?.name || label;
  const busy = disabled || state.busy[key];
  const loading = available && !src && !error;
  useEffect(() => { setFailed(false); return () => { detailDialog.current?.close(); detailDialog.current = null; }; }, [src, key]);
  useEffect(() => { if (busy) setAnchor(null); }, [busy]);
  useEffect(() => { setEditing(false); setAnchor(null); }, [key, row.configRevision, disabled]);
  useEffect(() => {
    if (!editing) {
      draftUrls.current.forEach(url => URL.revokeObjectURL(url)); draftUrls.current.clear();
    }
    return () => { draftUrls.current.forEach(url => URL.revokeObjectURL(url)); draftUrls.current.clear(); };
  }, [editing]);
  const closePicker = () => { setAnchor(null); setEditing(false); pickerTrigger.current?.focus({ preventScroll: true }); };
  const loadDraft = async (item, signal) => {
    const ref = { ...(item.ref || item), ...(item.src && !item.src.startsWith('blob:') && { src: item.src }) };
    const resolved = item.src || await actions.getSrc?.(ref);
    const draftSrc = typeof resolved === 'string' ? resolved : resolved?.src;
    if (signal?.aborted) {
      if (!item.src && draftSrc?.startsWith('blob:')) URL.revokeObjectURL(draftSrc);
      signal.throwIfAborted();
    }
    if (!draftSrc) throw Error('图片暂不可用，请重新选择或上传。');
    if (!item.src && draftSrc.startsWith('blob:')) draftUrls.current.add(draftSrc);
    return { kind: 'scene', name: item.name || ref.name || label, description: '', src: draftSrc, replacement: ref };
  };
  const preview = () => {
    const detail = window.IMAssetDetail;
    if (!detail || !src || failed) return;
    detailDialog.current?.close();
    detailDialog.current = detail.open(document.body, {
      ...oralAssetDetailConfig({ kind: 'scene', asset: { ...asset, src, name }, catalog }, detail),
      onClose: () => { detailDialog.current = null; },
    });
  };
  return <section className="graphic-asset-slot nbr-assets oral-asset-section oral-asset-collection" data-missing={!available} aria-label={label} aria-busy={Boolean(state.busy[key])}>
    <h4>{label}</h4>
    <div className="nbr-asset-grid">
    {available && <div className="oral-collection-item">
    <button type="button" className="nbr-asset-card graphic-asset-card" aria-label={'查看' + label + '：' + name} aria-haspopup="dialog" disabled={!src || failed} onClick={preview}>
      <span className={'nbr-thumbnail' + (!available ? ' is-empty' : '')}>
        {src && !failed ? <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
          : <span className="graphic-asset-placeholder">{loading ? <LoaderCircle className="dc-spinner" size={20} aria-hidden="true" /> : <Image size={22} aria-hidden="true" />}<span>{loading ? '正在读取图片…' : '图片读取失败'}</span></span>}
      </span><strong title={name}>{name}</strong>
    </button>
    {!disabled && <button type="button" className="oral-asset-remove" disabled={busy} aria-label={'删除' + label + '素材'} title="删除素材" onClick={() => state.invoke(key, () => actions.removeAsset(scheduleId, row.scriptId, targets))}><X size={14} aria-hidden="true" /></button>}
    </div>}
    {!available && !disabled && <button ref={pickerTrigger} type="button" className="nbr-add-asset oral-add-asset" disabled={busy || !actions.replaceAsset} aria-label={'添加素材：' + label} aria-haspopup="dialog" onClick={() => setEditing(true)}>
      {busy ? <LoaderCircle size={22} className="dc-spinner" aria-hidden="true" /> : <Plus size={22} aria-hidden="true" />}<span>{busy ? '正在保存…' : '添加素材'}</span>
    </button>}
    </div>
    {!available && disabled && <p className="dc-error" role="status">暂无配图</p>}
    {editing && !disabled && <AssetDrawer asset={{ kind: 'scene', name: '', description: '', src: '' }} isNew compactModal kindLabel="素材" script={{ shots: [] }} candidates={[]}
      onCancel={closePicker} canSaveDraft={draft => Boolean(draft.src && draft.replacement)}
      onSave={draft => { if (busy) return; closePicker(); state.invoke(key, () => actions.replaceAsset(scheduleId, row.scriptId, page.id, asset.slotId, draft.replacement, targets)); }}
      onUpload={async (_, file) => { const draftSrc = URL.createObjectURL(file); draftUrls.current.add(draftSrc); return { kind: 'scene', name: file.name, description: '', src: draftSrc, replacement: file }; }}
      renderImageActions={({ busy: picking, replace, upload }) => <>
        <button type="button" className="nbr-secondary" disabled={Boolean(picking)} onClick={() => replace('匹配中…', async signal => {
          const result = matchGraphicAssets({ row, page, template: { imageSlots: [{ id: asset.slotId, label }] }, catalog: imageAssets });
          const matched = result.assets.find(item => item.slotId === asset.slotId);
          if (!usableAsset(matched)) throw Error('未找到匹配图片，请从素材库选择或上传。');
          return loadDraft(matched, signal);
        })}><RefreshCw size={14} aria-hidden="true" />自动匹配</button>
        <button type="button" className="nbr-secondary" disabled={Boolean(picking)} aria-expanded={Boolean(anchor)} onClick={event => setAnchor(anchor ? null : event.currentTarget)}><Plus size={14} aria-hidden="true" />添加素材</button>
        <button type="button" className="nbr-secondary" disabled={Boolean(picking)} onClick={upload}><Upload size={14} aria-hidden="true" />上传素材</button>
        {anchor && !picking && <NodeAssetMenu anchor={anchor} assets={imageAssets} references={asset.ref ? [asset.ref] : []} allowed={['image']} onClose={() => setAnchor(null)} onSelect={ref => {
          const item = imageAssets.find(candidate => assetKey(candidate) === assetKey(ref));
          setAnchor(null); if (item) replace('正在读取素材…', signal => loadDraft(item, signal));
        }} />}
      </>} />}
  </section>;
}

function ReviewPage({ page, row, actions, scheduleId, readOnly, state, onRepaint }) {
  const [zoomed, setZoomed] = useState(false);
  const version = pageVersion(page);
  const { src, error } = useImageSource(version?.ref, actions.getSrc);
  const disabled = readOnly || !version || !confirmedCopy(row) || page.status !== 'ready';
  const generating = busyStatuses.has(page.status) || page.status === 'draft' && !version;
  const reviewKey = 'review-' + row.scriptId + ':' + page.id;
  const currentReview = page.status === 'ready' && confirmedCopy(row) && version && page.review?.versionId === version.id ? page.review : undefined;
  const review = currentReview?.status;
  const reviewing = Boolean(state.busy[reviewKey]);
  const regenerating = Boolean(state.busy['page-' + page.id]);
  const changing = reviewing || regenerating;
  const palette = row.template?.palette || getGraphicPalette(row.paletteId);
  const label = '图文讲解 ' + (row.sequence || 1) + (palette ? ' · ' + palette.name : '') + (page.drawIndex !== undefined ? ' · ' + drawLabel(page.drawIndex) : ' · 第 ' + page.order + ' 页');
  const { failed, passed, label: checkLabel, tone } = outputCheckState(graphicOutputChecks(row, page), generating);
  const phase = page.status === 'matching' ? '正在准备素材' : page.status === 'rendering' ? '正在排版出图' : '图片生成中';
  return <article className="graphic-review-page" aria-label={label} aria-busy={generating}>
    {generating && <VideoGenerationState label={label + ' '} progress={page.progress} queued={page.status === 'queued' || page.status === 'draft'} generatingLabel={phase} />}
    <div className={'graphic-page-image' + (generating ? ' is-generating' : '')} style={{ aspectRatio: (row.template?.width || 1080) + ' / ' + (row.template?.height || 1440) }}>{generating ? null : src ? <button type="button" className="graphic-page-zoom" aria-label={'全屏查看：' + (page.copy?.title || row.theme) + ' · 第 ' + page.order + ' 页'} aria-haspopup="dialog" onClick={() => setZoomed(true)}><img src={src} alt={'第 ' + page.order + ' 页成图：' + (page.copy?.title || row.theme)} /></button> : <div><Image size={28} aria-hidden="true" /><span>{error || (version ? '读取成图…' : '待生成')}</span></div>}
      <span className="oral-output-number graphic-output-palette" aria-label={'配色：' + (palette?.name || '默认配色')}>{palette?.name || '默认配色'}</span>
      {!generating && <span className="oral-output-check" data-tone={tone} aria-label={checkLabel}>
        {failed ? <CircleAlert size={13} aria-hidden="true" /> : passed ? <Check size={13} aria-hidden="true" /> : <LoaderCircle size={13} aria-hidden="true" />}{checkLabel}</span>}
      {!generating && <button type="button" className="dc-secondary graphic-result-regenerate" aria-label={'重新生成' + label} disabled={readOnly || !confirmedCopy(row) || changing}
        onClick={() => src && version && page.status === 'ready' ? onRepaint({ row, page, source: { src, assetRef: version.ref, versionId: version.id, name: row.theme + ' · 第' + page.order + '页' }, mode: 'full' }) : state.invoke('page-' + page.id, () => actions.generateImages?.(scheduleId, row.scriptId, [page.id]))}>
        <RefreshCw size={12} className={regenerating ? 'dc-spinner' : undefined} aria-hidden="true" />重新生成</button>}
      {!generating && <button type="button" className="dc-secondary graphic-result-regenerate graphic-result-repaint" disabled={disabled || !src || changing}
        onClick={() => onRepaint({ row, page, source: { src, assetRef: version.ref, versionId: version.id, name: row.theme + ' · 第' + page.order + '页' }, mode: 'local' })}><Scan size={12} aria-hidden="true" />局部重绘</button>}
    </div>
    <div className="graphic-review-content">
      {zoomed && src && <TemplateImageViewer key={src} template={{ preview: src, name: (page.copy?.title || row.theme) + ' · 第 ' + page.order + ' 页' }} onClose={() => setZoomed(false)} />}
      <div className="graphic-review-tools dc-output-actions" data-pending={page.status !== 'ready' || !version || undefined} aria-hidden={page.status !== 'ready' || !version || undefined}>
        <ProductionReviewActions key={version?.id} label={label} decision={review} reason={currentReview?.reason}
          statusClassName="graphic-review-status" disabled={disabled || !actions.review || regenerating} busy={reviewing}
          onReview={(decision, reason) => state.invoke(reviewKey, () => actions.review(scheduleId, row.scriptId, page.id, decision, reason, version.id), true)} />
        {src && !generating ? <a className="dc-secondary graphic-download-icon" href={src} download={(row.theme || '图文') + (palette ? '-' + palette.name : '') + '-' + String(page.order).padStart(2, '0') + '.png'} aria-label="下载图片" title="下载图片"><Download size={16} aria-hidden="true" /></a> : <button type="button" className="dc-secondary graphic-download-icon" disabled aria-label="下载图片" title="下载图片"><Download size={16} aria-hidden="true" /></button>}</div>

    </div>
  </article>;
}

function ReviewStage({ rows, actions, scheduleId, readOnly, state, headerTarget, run, onStageChange, draftStore }) {
  const [repaint, setRepaint] = useState(null);
  const resultGroups = rows.map(row => ({ id:row.scriptId, sequence:row.sequence }));
  const outputGroups = useCreationOutputGroups(scheduleId, resultGroups);
  const completedCount = rows.reduce((sum, row) => sum + (confirmedCopy(row) ? (row.pages || []).filter(approvedPage).length : 0), 0);
  const totalCount = rows.reduce((sum, row) => sum + (row.pages || []).length, 0);
  const approvedCount = rows.reduce((sum, row) => sum + graphicApprovedPages(row).length, 0);
  useEffect(() => setRepaint(null), [scheduleId]);
  const repaintRow = repaint && rows.find(row => row.scriptId === repaint.row.scriptId);
  const repaintPage = repaintRow?.pages?.find(page => page.id === repaint?.page.id);
  const stillCurrent = repaint && repaintPage?.currentVersionId === repaint.source.versionId;
  return <>
    <section className="graphic-review-stage" aria-label="逐张成图审核">
    {renderCreationOutputGroups({ ...outputGroups, groups: resultGroups, renderGroup: group => {
      const row = rows.find(row => row.scriptId === group.id);
      return <div className="graphic-draw-grid">{(row.pages?.length ? row.pages.map(page => ({ row, page })) : [{ row, page: null }]).map(({ row, page }) =>
      <section className="graphic-review-suite" key={row.scriptId + ':' + (page?.id || 'empty')}>
        {page?.drawIndex !== undefined && <h3 className="dc-draw-heading">{drawLabel(page.drawIndex)}</h3>}
        {!confirmedCopy(row) && <Notice>文案已更新或尚未确认，请重新确认并出图；已有成图保留为历史。</Notice>}
        {page ? <ReviewPage page={page} row={row} actions={actions} scheduleId={scheduleId} readOnly={readOnly || row.approvalActive === false} state={state} onRepaint={setRepaint} />
          : <div className="graphic-empty">尚未生成本套内容。</div>}
      </section>)}</div>; } })}
    {repaint && stillCurrent && !readOnly && <ImageRepaintDialog source={repaint.source} initialMode={repaint.mode}
      initialCandidates={repaintPage.repaintDraft} editProvider={actions.editImage}
      onCandidatesChange={snapshot => actions.saveRepaint?.(scheduleId, repaint.row.scriptId, repaint.page.id, snapshot)}
      textSlots={(repaintRow.template?.textSlots || []).map(slot => ({ ...slot, value: repaintPage.copy?.[slot.id] || '',
        fontFamily: slot.fontFamily || '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif' }))} onSave={actions.saveImage}
      onAdopt={payload => actions.adopt?.(scheduleId, repaint.row.scriptId, repaint.page.id, payload)} onClose={() => setRepaint(null)} />}
    {repaint && !stillCurrent && <Notice>成图版本已更新，请重新打开局部重绘。</Notice>}
    </section>
    <ExportStage rows={rows} actions={actions} scheduleId={scheduleId} readOnly={readOnly} state={state} run={run} onStageChange={onStageChange}
      completedCount={completedCount} totalCount={totalCount} approvedCount={approvedCount}
      previousGroup={outputGroups.previousGroup} onPreviousGroup={outputGroups.onPreviousGroup} nextGroup={outputGroups.nextGroup} onNextGroup={outputGroups.onNextGroup} />
  </>;
}

function ExportStage({ rows, actions, scheduleId, readOnly, state, run, onStageChange, completedCount, totalCount, approvedCount, previousGroup, onPreviousGroup, nextGroup, onNextGroup }) {
  const eligible = rows.filter(row => graphicApprovedPages(row).length);
  const ids = eligible.map(row => row.scriptId);
  return <section className="graphic-export-stage" aria-label="图文批量导出归档">
    <DailyActionBar className="dc-progress-bar"><span className="dc-progress-count" aria-live="polite">已生成 {completedCount} / {totalCount}，审核通过 {approvedCount} 条</span><div className="dc-step-actions">
      <button type="button" className="dc-secondary" onClick={previousGroup ? onPreviousGroup : () => onStageChange?.(1)}><ArrowLeft size={18} aria-hidden="true" />{previousGroup ? '上一组' : '上一步'}</button>
      {nextGroup && <button type="button" className="dc-secondary" onClick={onNextGroup}>下一组<ArrowRight size={18} aria-hidden="true" /></button>}
      <button type="button" className="dc-primary" disabled={readOnly || !ids.length || !actions.export || state.busy.export} onClick={() => state.invoke('export', () => actions.export?.(scheduleId, ids))}><Download size={14} aria-hidden="true" />{state.busy.export ? '正在打包与归档…' : '下载已通过图片'}</button>
    </div></DailyActionBar>
    {(run.archiveError || run.exportError) && <Notice error>{run.archiveError || run.exportError}。已生成图片仍保留，可重新导出归档。</Notice>}
  </section>;
}

export function GraphicProductionWorkbench({ scheduleId, nodes = [], run: savedRun = {}, actions: savedActions = {}, readOnly = false, catalog = [], stage = 1, onStageChange, requiredCount, draftStore, headerTarget }) {
  const scope = scheduleId + ':shared-content';
  const activeScope = useRef(scope); activeScope.current = scope;
  useEffect(() => { activeScope.current = scope; return () => { activeScope.current = null; }; }, [scope]);
  const [draft, setDraft] = useDailyStageDraft(scope, draftStore);
  const reset = useDailyResetConfirmation(scope);
  const state = useGraphicActions(scheduleId, readOnly);
  const preparedRun = { ...savedRun, rows: { ...savedRun.rows } };
  for (const entry of collectGraphicTasks(nodes).filter(item => item.scheduleId === scheduleId)) {
    if (preparedRun.rows[entry.script.id]?.scriptRevision === entry.script.revision) continue;
    const row = { scriptId: entry.script.id, scriptRevision: entry.script.revision, taskId: entry.task.id,
      theme: entry.task.theme, sellingPoints: entry.task.sellingPoints, scriptBody: entry.script.body,
      sequence: entry.task.sequence, ...(entry.task.drawCount !== undefined && { drawCount:entry.task.drawCount }), ...(entry.task.paletteId && { paletteId: entry.task.paletteId }), configRevision: 1, pages: [], approvalActive: true, status: 'template' };
    const template = savedActions.templates?.find(item => item.id === savedActions.recommend?.(row)) || savedActions.templates?.[0];
    preparedRun.rows[row.scriptId] = { ...row, ...(template && { templateId: template.id, template }) };
  }
  const run = draft?.scope === scope ? draft.run : preparedRun;
  const baseline = draft?.scope === scope ? draft.baseline : preparedRun;
  const changed = graphicSharedSignature(run) !== graphicSharedSignature(baseline);
  const shared = graphicSharedContent(run);
  const latestShared = useRef(shared); latestShared.current = shared;
  const savedRows = activeGraphicRows(preparedRun);
  const count = requiredCount ?? savedRows.length;
  const rows = stage === 2 ? savedRows : activeGraphicRows(run);
  const status = graphicStageState({ confirmed: true, requiredCount: count, rows: savedRows, sharedContent: savedRun.sharedContent });
  const hasOutput = confirmedCopy(graphicSharedContent(savedRun)) || savedRows.some(row => row.pages?.some(page => page.versions?.length || page.attemptId || busyStatuses.has(page.status)));
  const busy = status.contentBusy || (stage === 2 && status.imageBusy) || Object.entries(state.busy).some(([key, active]) => active && (stage === 2 || !key.startsWith('images')));
  const edit = update => {
    if (readOnly || status.contentBusy) return;
    setDraft(previous => {
      const active = previous?.scope === scope ? previous : { scope, baseline: preparedRun, run: preparedRun };
      return { ...active, run: update(active.run) };
    });
  };
  const commit = () => {
    if (changed) {
      if (!savedActions.commitSharedDraft) throw Error('内容保存暂不可用，请刷新后重试。');
      savedActions.commitSharedDraft(scheduleId, baseline, run);
    }
    setDraft(null);
  };
  const requestChange = action => reset.request(hasOutput || confirmedCopy(graphicSharedContent(savedRun)), '图文内容',
    '已生成的图文及其审核记录（原成图会保留在历史版本中）', action, () => setDraft(null));
  const changeAssets = (current, targets, asset) => reduceGraphicSharedContent(current, (value, row) => {
    const next = targets.reduce((result, target) => updateGraphicPage(result, row.scriptId, target.pageId, page => ({ ...page,
      assets: [...(page.assets || []).filter(item => item.slotId !== target.slotId), ...(asset ? [{ ...asset, slotId: target.slotId }] : [])],
      matchedAt: new Date().toISOString(), status: 'draft',
    })), value);
    return { ...next, rows: { ...next.rows, [row.scriptId]: { ...next.rows[row.scriptId], configRevision: row.configRevision + 1, copyConfirmedRevision: undefined } } };
  });
  const generateImages = savedActions.mockImages || savedActions.generateImages;
  const outputActions = { ...savedActions, generateImages };
  const actions = { ...outputActions, catalog,
    applyTemplate: (_schedule, _ids, id) => {
      if (shared?.templateId === id) return;
      const template = savedActions.templates?.find(item => item.id === id);
      if (template) requestChange(() => edit(current => reduceGraphicSharedContent(current, (value, row) => setGraphicTemplate(value, [row.scriptId], template))));
    },
    editCopy: (_schedule, _id, pageId, copy) => edit(current => reduceGraphicSharedContent(current, (value, row) => editGraphicCopy(value, row.scriptId, pageId, copy))),
    removeAsset: (_schedule, _id, targets) => edit(current => changeAssets(current, targets, null)),
    replaceAsset: async (_schedule, _id, pageId, slotId, value, targets = [{ pageId, slotId }]) => {
      const input = latestShared.current;
      const ref = value instanceof Blob ? await savedActions.saveImage(value, value.name || '上传配图.png') : value.ref || value;
      if (!ref?.id) throw Error('素材引用无效，请重新选择。');
      if (activeScope.current !== scope || latestShared.current?.configRevision !== input?.configRevision || latestShared.current?.scriptId !== input?.scriptId) throw Error('内容已更新，请重新选择图片。');
      edit(current => changeAssets(current, targets, { ref, ...(ref.src && { src: ref.src }), name: ref.name, status: 'uploaded' }));
    },
    generateContent: savedActions.generateSharedContent && (() => requestChange(() => state.invoke('content', async () => { commit(); await savedActions.generateSharedContent(scheduleId); }))),
    matchAssets: savedActions.matchSharedAssets && (() => state.invoke('match', async () => { commit(); await savedActions.matchSharedAssets(scheduleId); })),
  };
  const inputIssues = shared?.pages?.length ? [...graphicCopyIssues(shared), ...(savedActions.mockImages ? [] : graphicSharedAssetIssues(shared))] : ['请先生成文案'];
  const headlinesPending = savedActions.mockImages && shared?.pages?.some(page => page.copy.primaryTitle === undefined || page.copy.secondaryTitle === undefined);
  const continueOutput = !changed && status.outputAvailable && !headlinesPending;
  const ready = Boolean(rows.length === count && shared?.template && shared.pages?.length && !inputIssues.length && savedActions.confirmSharedContent && generateImages);
  const continueStage = () => {
    if (readOnly || busy || !ready) return;
    if (continueOutput) { onStageChange?.(2); return; }
    const advance = () => state.invoke('advance', async () => {
      commit();
      const submitted = await savedActions.confirmSharedContent(scheduleId, count);
      if (activeScope.current !== scope) return;
      onStageChange?.(2);
      const submittedRows = activeGraphicRows(submitted);
      const renderKey = 'images:' + submittedRows.map(row => row.scriptId + ':' + row.configRevision).join(',');
      void state.invoke(renderKey, () => settleActions(submittedRows.map(row => generateImages(scheduleId, row.scriptId))));
    });
    if (hasOutput && (changed || !status.outputAvailable)) requestChange(advance); else void advance();
  };
  const props = { rows: savedRows, selectedIds: savedRows.map(row => row.scriptId), actions: outputActions, scheduleId, readOnly, state, catalog, onStageChange, requiredCount: count };
  return <div className="graphic-workbench" aria-label="图文讲解批量生产工作台">
    {state.error && <Notice error>{state.error}</Notice>}
    {savedRun.error && <Notice error>{savedRun.error}</Notice>}
    {!shared ? <div className="graphic-empty" role="status"><CircleAlert size={22} aria-hidden="true" /><p>正在准备图文任务…</p></div> : stage === 1 ?
      <SharedContentStage row={shared} actions={actions} scheduleId={scheduleId} readOnly={readOnly} state={state} requiredCount={count} /> :
      <section className="graphic-output-stage" aria-label="图片生成与预览">
        {!status.imageBusy && status.generatedCount < status.totalPages && <div className="graphic-output-toolbar"><span>已生成 {status.generatedCount} / {status.totalPages} 张</span><button type="button" className="dc-secondary" disabled={readOnly || busy || !status.copyConfirmed} onClick={() => state.invoke('images', () => settleActions(savedRows.map(row => generateImages(scheduleId, row.scriptId))))}><RefreshCw size={15} aria-hidden="true" />重试未完成图片</button></div>}
        <ReviewStage {...props} run={savedRun} headerTarget={headerTarget} draftStore={draftStore} />
      </section>}
    {reset.dialog}
    {stage === 1 && <DailyActionBar className="dc-progress-bar">
      <div className="dc-step-actions"><button type="button" className="dc-secondary" onClick={() => onStageChange?.(0)}><ArrowLeft size={18} aria-hidden="true" />上一步</button><button type="button" className="dc-primary" disabled={readOnly || !ready || busy} aria-busy={Boolean(state.busy.advance)} onClick={continueStage}>{state.busy.advance ? '正在提交…' : continueOutput ? '下一步' : '确认并生成图文'}<ArrowRight size={15} aria-hidden="true" /></button></div>
    </DailyActionBar>}
  </div>;
}
