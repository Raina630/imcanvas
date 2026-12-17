import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Crop, LoaderCircle, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { containedImageBounds, repaintPoint, repaintRectFromPoints, moveRepaintRect, resizeRepaintRect,
  resolveRepaintMedia, loadRepaintImage, generateRepaintCandidate,
  serializeRepaintSnapshot, restoreRepaintSnapshot, assertRepaintVersion } from './im-canvas-image-repaint.js';

const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const handleNames = { nw: '左上', n: '上', ne: '右上', e: '右', se: '右下', s: '下', sw: '左下', w: '左' };

export function ImageRepaintDialog({ source, textSlots = [], initialMode = 'local', initialCandidates, onCandidatesChange, onClose, onAdopt, onSave, editProvider }) {
  const dialog = useRef(null), stage = useRef(null), action = useRef(null), request = useRef(null);
  const ownedUrls = useRef(new Set()), mounted = useRef(true), runId = useRef(0);
  const [recovered] = useState(() => {
    const saved = restoreRepaintSnapshot(initialCandidates, source.versionId);
    const requestedMode = initialMode === 'full' ? 'full' : 'local';
    if (!initialCandidates || saved.mode === requestedMode && saved.baseVersionId === source.versionId) return saved;
    // An entry point chooses its editing mode; drafts from the other mode (or
    // source version) stay archived instead of trapping the user in that mode.
    return restoreRepaintSnapshot({ baseVersionId: source.versionId, mode: requestedMode,
      archivedBatches: [...(saved.archivedBatches || []), ...(saved.batchId || saved.regions.length || saved.candidates.length
        ? [{ ...saved, archivedBatches: [] }] : [])] }, source.versionId);
  });
  const persistence = useRef(onCandidatesChange); persistence.current = onCandidatesChange;
  const persistedJson = useRef(''), saveChain = useRef(Promise.resolve()), persistTimer = useRef(null);
  const [image, setImage] = useState(null), [sourceSrc, setSourceSrc] = useState(''), [imageError, setImageError] = useState('');
  const [mode] = useState(initialCandidates ? recovered.mode : initialMode === 'full' ? 'full' : 'local');
  const [regions, setRegions] = useState(recovered.regions);
  const [activeRegionId, setActiveRegionId] = useState(recovered.regions[0]?.id || null);
  const [draftRect, setDraftRect] = useState(null);
  const fields = useRef(new Map());
  const [instruction, setInstruction] = useState(recovered.instruction);
  const textValues = recovered.textValues;
  const [candidates, setCandidates] = useState(recovered.candidates), [selectedIds, setSelectedIds] = useState(recovered.selectedIds);
  const [batchId, setBatchId] = useState(recovered.batchId), [batchBaseVersionId, setBatchBaseVersionId] = useState(recovered.baseVersionId);
  const [archivedBatches, setArchivedBatches] = useState(recovered.archivedBatches || []);
  const [busy, setBusy] = useState(false), [adopting, setAdopting] = useState(false), [error, setError] = useState('');
  const [bounds, setBounds] = useState(null), [previewId, setPreviewId] = useState(null);
  const selectable = candidate => candidate.status === 'ready' && candidate.src && candidate.context?.baseVersionId === source.versionId;
  const original = { id: `original:${source.versionId}`, status: 'ready', src: sourceSrc, ref: source.assetRef,
    width: image?.naturalWidth, height: image?.naturalHeight,
    context: { baseVersionId: source.versionId, mode: 'original', instruction: '', regions: [], rect: null, textValues: {} } };
  const originalSelectable = Boolean(image && sourceSrc && original.ref?.id);
  const preview = candidates.find(candidate => candidate.id === previewId && selectable(candidate));
  const selected = selectedIds.map(id => id === original.id ? originalSelectable ? original : null
    : candidates.find(candidate => candidate.id === id && selectable(candidate))).filter(Boolean);
  const selectionDisabled = busy || adopting || Boolean(preview) || mode !== 'local';
  const canGenerate = Boolean(image && (mode === 'full' ? instruction.trim() : regions.length && regions.every(region => region.instruction.trim())));
  const registerUrl = blob => { const url = URL.createObjectURL(blob); ownedUrls.current.add(url); return url; };
  const snapshot = serializeRepaintSnapshot({ baseVersionId: batchBaseVersionId, batchId, candidates, selectedIds, mode, regions, instruction, quantity: 4, textValues, archivedBatches });
  const snapshotJson = JSON.stringify(snapshot);
  function persistSnapshot(value) {
    const callback = persistence.current;
    const saved = saveChain.current.catch(() => {}).then(() => callback?.(value));
    saveChain.current = saved;
    return saved;
  }
  useEffect(() => {
    if (persistedJson.current === snapshotJson || !persistence.current) return;
    persistTimer.current = setTimeout(() => {
      persistedJson.current = snapshotJson;
      persistSnapshot(JSON.parse(snapshotJson)).catch(failure => {
        if (mounted.current) setError(failure.message || '候选记录保存失败，请重试后再关闭。');
        persistedJson.current = '';
      });
    }, 100);
    return () => clearTimeout(persistTimer.current);
  }, [snapshotJson]);

  const candidateMediaKeys = candidates.map(item => `${item.id}:${item.status}:${item.ref?.id || ''}`).join('|');
  useEffect(() => {
    let disposed = false;
    for (const candidate of candidates.filter(item => item.status === 'ready' && item.ref && !item.src)) {
      resolveRepaintMedia({ assetRef: candidate.ref }).then(async media => {
        if (disposed) { if (media.ownedUrl) URL.revokeObjectURL(media.src); return; }
        try {
          await loadRepaintImage(media.src);
          if (disposed) { if (media.ownedUrl) URL.revokeObjectURL(media.src); return; }
          if (media.ownedUrl) ownedUrls.current.add(media.src);
          setCandidates(items => items.map(item => item.id === candidate.id ? { ...item, src: media.src } : item));
        } catch (failure) {
          if (media.ownedUrl) URL.revokeObjectURL(media.src);
          if (!disposed) setCandidates(items => items.map(item => item.id === candidate.id ? { ...item, status: 'failed', error: failure.message } : item));
        }
      }).catch(failure => { if (!disposed) setCandidates(items => items.map(item => item.id === candidate.id ? { ...item, status: 'failed', error: failure.message } : item)); });
    }
    return () => { disposed = true; };
  }, [candidateMediaKeys]);

  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    mounted.current = true;
    let disposed = false, media;
    setImage(null); setImageError('');
    resolveRepaintMedia(source).then(async resolved => {
      media = resolved;
      const loaded = await loadRepaintImage(resolved.src);
      if (!disposed) { setSourceSrc(resolved.src); setImage(loaded); }
    }).catch(failure => { if (!disposed) setImageError(failure.message); });
    return () => { disposed = true; if (media?.ownedUrl) URL.revokeObjectURL(media.src); };
  }, [source.src, source.assetRef?.id, source.versionId]);
  useEffect(() => () => {
    mounted.current = false; runId.current++; request.current?.abort();
    for (const url of ownedUrls.current) URL.revokeObjectURL(url);
  }, []);
  useLayoutEffect(() => {
    if (!image || !stage.current) return;
    const measure = () => {
      const box = stage.current?.getBoundingClientRect();
      if (!box) return;
      const fitted = containedImageBounds(box, image.naturalWidth, image.naturalHeight);
      setBounds(fitted && { ...fitted, left: fitted.left - box.left, top: fitted.top - box.top });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [image, previewId]);

  function liveBounds() {
    return image && stage.current && containedImageBounds(stage.current.getBoundingClientRect(), image.naturalWidth, image.naturalHeight);
  }
  function focusRegion(id) {
    setActiveRegionId(id); setPreviewId(null);
    requestAnimationFrame(() => fields.current.get(id)?.focus());
  }
  function addRegion(rect) {
    if (!rect) {
      const box = liveBounds();
      if (!box?.width || !box?.height) return;
      const side = Math.min(box.width, box.height) * .25;
      const width = side / box.width, height = side / box.height;
      rect = { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
    }
    const id = `region-${crypto.randomUUID()}`;
    setRegions(items => [...items, { id, rect, instruction: '' }]);
    focusRegion(id);
  }
  function updateRegion(id, patch) {
    setRegions(items => items.map(item => item.id === id ? { ...item, ...patch } : item));
  }
  function removeRegion(id) {
    if (busy || adopting) return;
    const remaining = regions.filter(item => item.id !== id);
    setRegions(remaining);
    if (activeRegionId === id) setActiveRegionId(remaining[0]?.id || null);
  }
  function startSelection(event) {
    if (selectionDisabled || event.button !== 0 || !image) return;
    const box = liveBounds();
    if (!box || event.clientX < box.left || event.clientX > box.left + box.width ||
      event.clientY < box.top || event.clientY > box.top + box.height) return;
    event.preventDefault(); event.stopPropagation();
    const point = repaintPoint(event.clientX, event.clientY, box);
    const moving = !event.shiftKey && event.target.closest('[data-repaint-selection]');
    const region = moving && regions.find(item => item.id === moving.dataset.repaintSelection);
    const edge = region && event.target.dataset.handle;
    if (region) setActiveRegionId(region.id);
    action.current = { type: edge ? 'resize' : region ? 'move' : 'draw', edge, point, rect: region?.rect,
      id: region?.id, pointerId: event.pointerId };
    stage.current.setPointerCapture(event.pointerId);
  }
  function moveSelection(event) {
    const current = action.current, box = liveBounds();
    if (!current || current.pointerId !== event.pointerId || !box) return;
    event.preventDefault(); event.stopPropagation();
    const point = repaintPoint(event.clientX, event.clientY, box), dx = point.x - current.point.x, dy = point.y - current.point.y;
    const rect = current.type === 'draw' ? repaintRectFromPoints(current.point, point) : current.type === 'move'
      ? moveRepaintRect(current.rect, dx, dy) : resizeRepaintRect(current.rect, current.edge, dx, dy);
    current.nextRect = rect;
    if (current.type === 'draw') setDraftRect(rect);
    else updateRegion(current.id, { rect });
  }
  function endSelection(event) {
    const current = action.current;
    if (current?.pointerId !== event.pointerId) return;
    action.current = null; setDraftRect(null);
    if (event.type === 'pointercancel') {
      if (current.id) updateRegion(current.id, { rect: current.rect });
    } else if (current.type === 'draw' && current.nextRect) {
      const box = liveBounds(), rect = current.nextRect;
      if (box && rect.width * box.width >= 4 && rect.height * box.height >= 4) addRegion(rect);
    }
    if (stage.current?.hasPointerCapture(event.pointerId)) stage.current.releasePointerCapture(event.pointerId);
  }
  function selectionKeys(event, region) {
    if (selectionDisabled) return;
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeRegion(region.id); return; }
    const movement = { ArrowLeft: [-.002, 0], ArrowRight: [.002, 0], ArrowUp: [0, -.002], ArrowDown: [0, .002] }[event.key];
    if (!movement) return;
    event.preventDefault(); event.stopPropagation();
    const [dx, dy] = movement;
    updateRegion(region.id, { rect: event.shiftKey ? resizeRepaintRect(region.rect, 'se', dx * 5, dy * 5) : moveRepaintRect(region.rect, dx, dy) });
  }
  function cancelGeneration() {
    request.current?.abort(); runId.current++; setBusy(false);
    setCandidates(items => items.map(item => ['queued', 'generating'].includes(item.status) ? { ...item, status: 'failed', error: '已停止，可重试' } : item));
  }
  async function close() {
    if (adopting) return;
    clearTimeout(persistTimer.current);
    request.current?.abort(); runId.current++; setBusy(false);
    const stopped = candidates.map(item => ['queued', 'generating'].includes(item.status)
      ? { ...item, status: 'failed', error: '上次生成已中断，可重试此张。' } : item);
    const saved = serializeRepaintSnapshot({ ...snapshot, candidates: stopped });
    setCandidates(stopped);
    try { await persistSnapshot(saved); onClose(); }
    catch (failure) { setError(failure.message || '候选记录保存失败，请重试后再关闭。'); }
  }
  async function generate(retryIds) {
    if (busy || adopting || !image || !retryIds && !canGenerate) return;
    if (typeof onSave !== 'function') { setError('素材保存服务尚未连接，请稍后重试。'); return; }
    const batch = retryIds ? candidates.filter(item => retryIds.includes(item.id) && item.status === 'failed') : Array.from({ length: 4 }, (_, index) =>
      ({ id: `repaint-${crypto.randomUUID()}`, index, status: 'queued' }));
    if (!batch.length) return;
    const token = ++runId.current, controller = new AbortController(); request.current = controller;
    const input = { source: { ...source, src: sourceSrc }, image, quantity: 1, textSlots, signal: controller.signal };
    const context = { baseVersionId: source.versionId, instruction: instruction.trim(), mode,
      regions: regions.map(region => ({ ...region, rect: { ...region.rect }, instruction: region.instruction.trim() })), textValues };
    setBusy(true); setError(''); setPreviewId(null);
    if (retryIds) {
      setSelectedIds(ids => ids.filter(id => !retryIds.includes(id)));
      setCandidates(items => items.map(item => retryIds.includes(item.id) ? { ...item, status: 'queued', error: '' } : item));
    } else {
      if (candidates.length && batchId) setArchivedBatches(items => [...items, { ...snapshot, archivedBatches: [] }]);
      setBatchId(`batch-${crypto.randomUUID()}`); setBatchBaseVersionId(source.versionId);
      batch.forEach(item => { item.context = context; }); setCandidates(batch); setSelectedIds([]);
    }
    const current = () => mounted.current && runId.current === token && !controller.signal.aborted;
    const update = (id, patch) => { if (current()) setCandidates(items => items.map(item => item.id === id ? { ...item, ...patch } : item)); };
    let cursor = 0;
    async function worker() {
      while (cursor < batch.length && current()) {
        const item = batch[cursor++], candidateContext = item.context || context;
        update(item.id, { status: 'generating' });
        try {
          assertRepaintVersion(candidateContext.baseVersionId, source.versionId);
          const output = await generateRepaintCandidate({ ...input, ...candidateContext, candidateIndex: item.index }, editProvider);
          if (!current()) return;
          const name = `${source.name || '图片'}-${candidateContext.mode === 'local' ? '局部重绘' : '整图重生成'}-${item.index + 1}.png`;
          const ref = await onSave(output.blob, name);
          if (!ref?.id) throw Error('候选图片未能保存到素材库，请重试。');
          if (!current()) return;
          const src = registerUrl(output.blob);
          update(item.id, { status: 'ready', ref, src, width: output.width, height: output.height,
            demo: !editProvider || output.demo, label: output.label, context: candidateContext });
        } catch (failure) { update(item.id, { status: 'failed', error: failure.message || '生成失败，请重试' }); }
      }
    }
    await Promise.all([worker(), worker()]);
    if (current()) setBusy(false);
  }
  async function adopt() {
    if (!selected.length || busy || adopting) return;
    setAdopting(true); setError('');
    try {
      selected.forEach(candidate => assertRepaintVersion(candidate.context?.baseVersionId, source.versionId));
      clearTimeout(persistTimer.current);
      await persistSnapshot(snapshot);
      await onAdopt({ ...selected[0].context, candidate: selected[0], candidates: selected });
      onClose();
    } catch (failure) { if (mounted.current) { setError(failure.message || '采纳失败，请重试。'); setAdopting(false); } }
  }
  function toggleCandidate(id, checked) {
    setSelectedIds(ids => checked ? [...ids.filter(value => value !== id), id] : ids.filter(value => value !== id));
  }
  const selectionStyle = rect => bounds ? { left: bounds.left + rect.x * bounds.width, top: bounds.top + rect.y * bounds.height,
    width: rect.width * bounds.width, height: rect.height * bounds.height } : undefined;
  const readyCount = candidates.filter(item => item.status === 'ready').length;
  const failedIds = candidates.filter(item => item.status === 'failed').map(item => item.id);
  return <dialog ref={dialog} className="im-repaint-dialog" aria-label={mode === 'local' ? '局部重绘' : '整图重生成'} data-camera-ignore=""
    onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
    onKeyDown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); if (!adopting) close(); }}>
    <header className="im-repaint-header"><Crop size={19} aria-hidden="true" /><h2>{mode === 'local' ? '局部重绘' : '整图重生成'}</h2>
      <button type="button" className="im-repaint-icon" aria-label="关闭重绘" disabled={adopting} onClick={close}><X size={20} /></button></header>
    <div className="im-repaint-workspace"><section className="im-repaint-main" aria-label="原图与选区">
      <div className="im-repaint-viewbar"><span>{preview ? `方案 ${preview.index + 1}` : '原图'}</span>
        {preview ? <button type="button" onClick={() => setPreviewId(null)}>返回原图</button>
          : mode === 'local' && <button type="button" disabled={!image || busy || adopting} onClick={() => addRegion()}><Plus size={14} aria-hidden="true" />添加选区</button>}</div>
      <div ref={stage} className={'im-repaint-stage' + (!selectionDisabled ? ' can-select' : '')} onPointerDown={startSelection}
        onPointerMove={moveSelection} onPointerUp={endSelection} onPointerCancel={endSelection}
        onLostPointerCapture={() => { action.current = null; setDraftRect(null); }}>
        {image ? <img src={preview?.src || sourceSrc} alt={preview ? `方案 ${preview.index + 1}预览` : source.name || '待修改原图'} draggable={false} />
          : <p role={imageError ? 'alert' : 'status'}>{imageError || '正在读取原图…'}</p>}
        {!preview && mode === 'local' && bounds && regions.map((region, index) => <div key={region.id}
          className={'im-repaint-selection' + (activeRegionId === region.id ? ' is-active' : '')} style={selectionStyle(region.rect)} data-repaint-selection={region.id}
          tabIndex={selectionDisabled ? -1 : 0} role="group" aria-label={`区域 ${index + 1}；方向键移动，Shift 加方向键缩放，Delete 删除`}
          onFocus={() => setActiveRegionId(region.id)} onKeyDown={event => selectionKeys(event, region)}
          onDoubleClick={() => focusRegion(region.id)}>
          <span className="im-repaint-selection-label">{index + 1}</span>{activeRegionId === region.id && handles.map(edge => <span key={edge} className={'im-repaint-handle at-' + edge}
            data-handle={edge} aria-hidden="true" title={'调整' + handleNames[edge] + '边界'} />)}</div>)}
        {draftRect && <div className="im-repaint-selection is-draft" style={selectionStyle(draftRect)} />}
      </div>
      {candidates.length > 0 && <section className="im-repaint-results im-repaint-filmstrip" aria-label="原图与方案切换">
        <div className="im-repaint-candidates"><article className={'im-repaint-candidate im-repaint-original' + (!previewId ? ' is-previewing' : '')}>
          <button type="button" className="im-repaint-preview" aria-label="预览原图" title="原图" aria-pressed={!previewId} disabled={adopting} onClick={() => setPreviewId(null)}><img src={sourceSrc} alt="原图" /></button>
          <span className="im-repaint-original-label">原图</span>
          <label className="im-repaint-candidate-choice"><input type="checkbox" aria-label="采纳原图" disabled={!originalSelectable || busy || adopting}
            checked={selectedIds.includes(original.id)} onChange={event => toggleCandidate(original.id, event.target.checked)} /></label>
        </article>{candidates.map(candidate => <article className={'im-repaint-candidate' + (selectedIds.includes(candidate.id) ? ' is-selected' : '') + (previewId === candidate.id ? ' is-previewing' : '')} key={candidate.id}>
          {candidate.status === 'ready' ? <><button type="button" className="im-repaint-preview" aria-label={`预览方案 ${candidate.index + 1}`}
            aria-pressed={previewId === candidate.id} disabled={!selectable(candidate) || adopting} onClick={() => setPreviewId(candidate.id)}>
            {candidate.src ? <img src={candidate.src} alt={`方案 ${candidate.index + 1}`} /> : <LoaderCircle size={18} aria-label="正在读取候选" />}</button>
            <label className="im-repaint-candidate-choice"><input type="checkbox" aria-label={`采纳方案 ${candidate.index + 1}`} disabled={!selectable(candidate) || busy || adopting}
              checked={selectedIds.includes(candidate.id)} onChange={event => toggleCandidate(candidate.id, event.target.checked)} /></label></>
            : <div className="im-repaint-candidate-placeholder">{candidate.status === 'failed' || candidate.status === 'stale' ? <><span>方案 {candidate.index + 1} {candidate.status === 'stale' ? '已失效' : '失败'}</span><small>{candidate.error}</small>
              {candidate.status === 'failed' && <button type="button" disabled={busy || adopting} onClick={() => generate([candidate.id])}>重试</button>}</> : <><LoaderCircle className="im-repaint-spin" size={18} aria-hidden="true" /><span>方案 {candidate.index + 1} · {candidate.status === 'queued' ? '等待中' : '生成中'}</span></>}</div>}
        </article>)}</div>
        {failedIds.length > 1 && <button type="button" className="im-repaint-retry" disabled={busy || adopting} onClick={() => generate(failedIds)}>重试失败项</button>}
      </section>}
    </section><aside className="im-repaint-controls" aria-label="修改说明与候选结果">
      {mode === 'local' ? regions.length ? <div className="im-repaint-fields">{regions.map((region, index) => <div key={region.id}
        className={'im-repaint-region' + (activeRegionId === region.id && !preview ? ' is-active' : '')}>
        <label className="im-repaint-region-label" htmlFor={'repaint-' + region.id}><span className="im-repaint-number">{index + 1}</span><span className="dc-sr-only">区域 {index + 1} 修改内容</span></label>
        <textarea id={'repaint-' + region.id} ref={element => { if (element) fields.current.set(region.id, element); else fields.current.delete(region.id); }}
          rows={3} placeholder="描述此区域需要修改的内容" value={region.instruction} disabled={busy || adopting}
          onClick={() => { if (!region.instruction.trim()) updateRegion(region.id, { instruction: '优化选区内的文字排版，放大关键信息，统一字体与间距，保持原有内容和整体风格。' }); }}
          onFocus={() => { setActiveRegionId(region.id); setPreviewId(null); }} onChange={event => updateRegion(region.id, { instruction: event.target.value })} maxLength={4000} />
        <button type="button" className="im-repaint-icon" aria-label={`删除区域 ${index + 1}`} disabled={busy || adopting} onClick={() => removeRegion(region.id)}><Trash2 size={14} /></button>
      </div>)}</div> : <div className="im-repaint-guide"><Crop size={28} aria-hidden="true" /><p>请在图片上框选需要修改的区域</p></div>
        : <label className="im-repaint-field"><span className="dc-sr-only">整图修改内容</span><textarea autoFocus rows={4} placeholder="描述需要重新生成的内容" value={instruction}
          onClick={() => { if (!instruction.trim()) setInstruction('优化整体排版与视觉层次，突出车型名称和核心参数，统一配色、字体与留白，保留原有信息和图片内容。'); }}
          disabled={busy || adopting} onChange={event => setInstruction(event.target.value)} maxLength={4000} /></label>}
      {error && <p className="im-repaint-error" role="alert">{error}</p>}
    <footer className="im-repaint-footer">
      <div className="im-repaint-footer-actions">
      {busy ? <button type="button" className="im-repaint-generate" onClick={cancelGeneration}>停止生成</button>
        : <button type="button" className={'im-repaint-generate' + (!candidates.length ? ' is-primary' : '')} disabled={!canGenerate || adopting} onClick={() => generate()}>
          <RefreshCw size={15} aria-hidden="true" />{candidates.length ? '重新生成' : '生成'}</button>}
      <button type="button" disabled={adopting} onClick={close}>取消</button>
        <button type="button" className="is-primary" disabled={!selected.length || busy || adopting} onClick={adopt}>
          {adopting ? '正在采纳…' : selected.length > 1 ? `采纳（${selected.length}）` : '采纳'}</button></div>
    </footer>
    </aside></div>
  </dialog>;
}
