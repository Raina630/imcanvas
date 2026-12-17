import React, { useEffect, useRef, useState } from 'react';
import { Plus, Upload, X } from 'lucide-react';
import { MatchAssetsButton } from './im-canvas-node-references.jsx';
import { AssetDrawer } from './im-canvas-night-batch-review.jsx';
import { NodeAssetMenu } from './im-canvas-asset-mentions.jsx';
import { assetMentionKey } from './im-canvas-asset-mentions.js';
import { matchOralAssets, isOralAssetUsable, oralAssetItems, setOralAssetItems, uploadOralAsset } from './im-canvas-production-assets.js';
import { oralAssetFromLibrary } from './im-canvas-oral-asset-library.js';
import { oralAssetDetailConfig } from './im-canvas-oral-asset-detail.js';
import { oralBrollCatalog, ORAL_BROLL_DIRECTORIES } from './im-canvas-oral-broll-catalog.js';
import { MixcutMaterialCard } from './im-canvas-mixcut-materials.jsx';
import { moveMixcutMaterial, mixcutMaterialDropTarget } from './im-canvas-mixcut-material-state.js';

const labels = { human: '数字人', scene: '场景', broll: '空镜' };

export function OralAssetSection({ kind, asset, row, entry, disabled, onChange, onRemoveHuman, onAddHuman, catalog = [], label: labelOverride, headingNumber, showAddToCanvas = true }) {
  const [editing, setEditing] = useState(false);
  const [anchor, setAnchor] = useState(null);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  const trigger = useRef(null), detailDialog = useRef(null), detailRequest = useRef(0), opened = useRef(null);
  const fixed = kind === 'human';
  const items = fixed ? (isOralAssetUsable(asset) ? [asset] : []) : oralAssetItems(row, kind);
  const label = labelOverride || labels[kind];
  const signature = JSON.stringify(items);
  const [dragging, setDragging] = useState(null), [dropTarget, setDropTarget] = useState(null), [sortMessage, setSortMessage] = useState('');
  const dragSource = useRef(null), pendingSort = useRef(null);
  const itemKey = item => item.id + ':' + item.src;
  const sortHintId = 'oral-broll-sort-' + row.scriptId;
  const clearDrag = () => { dragSource.current = null; setDragging(null); setDropTarget(null); };
  useEffect(() => { clearDrag(); }, [row.scriptId, row.scriptRevision, signature, disabled]);
  useEffect(() => {
    const pending = pendingSort.current;
    if (pending && JSON.stringify(items.map(itemKey)) === JSON.stringify(pending.keys)) {
      setSortMessage(pending.name + '已移至第 ' + (pending.keys.indexOf(pending.key) + 1) + ' 位');
      pendingSort.current = null;
    }
  }, [signature]);
  const reorder = (fromKey, targetKey, placement) => {
    if (disabled || kind !== 'broll') return;
    const keys = items.map(itemKey), next = moveMixcutMaterial(keys, fromKey, targetKey, placement);
    if (next === keys) return;
    pendingSort.current = { keys: next, key: fromKey, name: items.find(item => itemKey(item) === fromKey)?.name || '空镜' };
    onChange(state => {
      const latest = state.rows?.[row.scriptId];
      if (!latest || latest.scriptRevision !== row.scriptRevision || latest.humanId !== row.humanId || JSON.stringify(oralAssetItems(latest, kind)) !== signature) return state;
      const byKey = new Map(oralAssetItems(latest, kind).map(item => [itemKey(item), item]));
      return setOralAssetItems(state, row.scriptId, kind, next.map(key => byKey.get(key)));
    });
  };
  const currentDrag = () => {
    const source = dragSource.current;
    return !disabled && source?.scriptId === row.scriptId && source.revision === row.scriptRevision && source.signature === signature ? source : null;
  };
  const cardTarget = (event, index) => {
    const rect = event.currentTarget.getBoundingClientRect?.();
    const placement = rect && Number.isFinite(event.clientX) ? event.clientX < (rect.left + rect.right) / 2 ? 'before' : 'after'
      : items.findIndex(item => itemKey(item) === dragSource.current?.key) > index ? 'before' : 'after';
    return { assetId: itemKey(items[index]), placement };
  };
  const gridTarget = event => mixcutMaterialDropTarget([...event.currentTarget.querySelectorAll('[data-material-id]')].map(card => {
    const { left, top, right, bottom } = card.getBoundingClientRect();
    return { assetId: card.dataset.materialId, left, top, right, bottom };
  }), event.clientX, event.clientY);
  const hover = (event, target) => {
    const source = currentDrag();
    if (!source || !target) { setDropTarget(null); return; }
    event.preventDefault(); event.stopPropagation?.(); event.dataTransfer.dropEffect = 'move';
    const keys = items.map(itemKey);
    const next = moveMixcutMaterial(keys, source.key, target.assetId, target.placement) === keys ? null : target;
    setDropTarget(previous => previous?.assetId === next?.assetId && previous?.placement === next?.placement ? previous : next);
  };
  const drop = (event, target) => {
    const source = currentDrag();
    if (source) { event.preventDefault(); event.stopPropagation?.(); }
    clearDrag();
    if (source && target) reorder(source.key, target.assetId, target.placement);
  };
  const close = () => { setAnchor(null); setEditing(false); trigger.current?.focus({ preventScroll: true }); };
  useEffect(() => { if (!editing && opened.current) trigger.current?.focus({ preventScroll: true }); }, [editing]);
  useEffect(() => () => {
    ++detailRequest.current; detailDialog.current?.close(); detailDialog.current = null;
  }, [row.scriptId, row.scriptRevision, signature]);
  const add = () => {
    opened.current = { scriptRevision: row.scriptRevision, humanId: row.humanId, signature };
    setEditing(true);
  };
  const preview = item => {
    const detail = window.IMAssetDetail;
    if (!detail) return;
    let people = [];
    try { people = window.IMManagement?.readPeople({ activeOnly: true }) || []; } catch { /* Preset metadata remains available. */ }
    const request = ++detailRequest.current;
    detailDialog.current?.close();
    detailDialog.current = detail.open(document.body, {
      ...oralAssetDetailConfig({ kind, asset: item, catalog, people, voiceId: row.voiceId }, detail),
      showAddToCanvas,
      onClose: () => { if (request === detailRequest.current) detailDialog.current = null; },
    });
  };
  const commit = replacement => {
    if (!isOralAssetUsable(replacement)) return;
    const snapshot = opened.current;
    onChange(state => {
      const latest = state.rows?.[row.scriptId];
      if (!snapshot || !latest || latest.scriptRevision !== snapshot.scriptRevision || latest.humanId !== snapshot.humanId ||
        JSON.stringify(oralAssetItems(latest, kind)) !== snapshot.signature) return state;
      const current = oralAssetItems(latest, kind);
      if (current.some(item => item.src === replacement.src)) return state;
      return setOralAssetItems(state, row.scriptId, kind, [...current, replacement]);
    });
    close();
  };
  const remove = index => {
    if (disabled || fixed || (kind === 'scene' && items.length <= 1)) return;
    onChange(state => {
      const latest = state.rows?.[row.scriptId];
      if (!latest || latest.scriptRevision !== row.scriptRevision || JSON.stringify(oralAssetItems(latest, kind)) !== signature) return state;
      return setOralAssetItems(state, row.scriptId, kind, items.filter((_, i) => i !== index));
    });
  };
  const selectableCatalog = kind === 'broll' ? oralBrollCatalog(catalog)
    : catalog.filter(item => item.type === 'image' && item.available !== false);
  const publicCatalog = selectableCatalog.filter(item => item.sourceGroup === 'public' ||
    ['public', 'public-person', 'public-group', 'demo'].includes(item.source));
  const matchBroll = () => {
    if (disabled) return;
    const remaining = publicCatalog.filter(candidate => !items.some(item => item.src === candidate.src));
    const matched = matchOralAssets(entry, row.humanId, remaining, { excludedBrollSources: items.map(item => item.src) }).broll;
    if (!isOralAssetUsable(matched) || items.some(item => item.src === matched.src)) { setToast({ message: '匹配失败，请手动添加或上传素材' }); return; }
    onChange(state => {
      const latest = state.rows?.[row.scriptId];
      if (!latest || latest.scriptRevision !== row.scriptRevision || latest.humanId !== row.humanId) return state;
      const current = oralAssetItems(latest, 'broll');
      if (current.some(item => item.src === matched.src)) return state;
      return setOralAssetItems(state, row.scriptId, 'broll', [...current, matched]);
    });
  };
  return <section className={'nbr-assets oral-asset-section' + (fixed ? ' oral-fixed-human' : ' oral-asset-collection')} data-kind={kind} aria-label={label}>
    <h4>{headingNumber != null ? <span className="dc-card-heading"><span className="dc-card-number">{headingNumber}</span><span className="dc-card-title">{label}</span></span> : label}{!fixed && <span className="oral-collection-hint">{kind === 'scene' ? '至少一个' : '可选，可拖动视频以调整空镜顺序'}</span>}
      {kind === 'broll' && <MatchAssetsButton className="nbr-secondary oral-broll-match" disabled={disabled} ariaLabel="匹配空镜素材"
        addIcon={<img src="assets/video-node/match-assets.svg" width="14" height="14" alt="" />} onMatchAssets={matchBroll} />}</h4>
    {kind === 'broll' && <><span id={sortHintId} className="dc-sr-only">可在当前组内拖动空镜排序；也可聚焦视频，按 Alt 加左右方向键调整顺序。</span>
      <span className="dc-sr-only" role="status" aria-live="polite">{sortMessage}</span></>}
    <div className={'nbr-asset-grid' + (kind === 'broll' ? ' oral-broll-grid' : '')}
      {...(kind === 'broll' && { onDragEnter: event => hover(event, gridTarget(event)), onDragOver: event => hover(event, gridTarget(event)),
        onDrop: event => drop(event, gridTarget(event)), onDragLeave: event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget(null); } })}>
      {items.map((item, index) => kind === 'broll' ? <MixcutMaterialCard key={itemKey(item)} asset={{ ...item, assetId: itemKey(item) }} index={index}
        selectLabel={'查看空镜 ' + item.name} onSelect={() => preview(item)} onRemove={disabled ? undefined : () => remove(index)}
        draggableDisabled={disabled || items.length < 2} dragging={dragging === itemKey(item)}
        dropPosition={dropTarget?.assetId === itemKey(item) ? dropTarget.placement : undefined} reorderHintId={sortHintId}
        onDragStart={event => {
          if (disabled || items.length < 2 || event.target?.closest?.('.oral-asset-remove')) { event.preventDefault(); return; }
          const key = itemKey(item);
          dragSource.current = { key, scriptId: row.scriptId, revision: row.scriptRevision, signature };
          setDragging(key); setDropTarget(null); setSortMessage('');
          event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', key);
          const thumbnail = event.currentTarget.querySelector?.('.nbr-thumbnail');
          if (thumbnail && event.dataTransfer.setDragImage) {
            const rect = thumbnail.getBoundingClientRect();
            event.dataTransfer.setDragImage(thumbnail, Math.max(0, Math.min(rect.width, event.clientX - rect.left)), Math.max(0, Math.min(rect.height, event.clientY - rect.top)));
          }
        }} onDragOver={event => hover(event, cardTarget(event, index))} onDrop={event => drop(event, cardTarget(event, index))} onDragEnd={clearDrag}
        onMove={disabled ? undefined : delta => { const target = items[index + delta]; if (target) reorder(itemKey(item), itemKey(target)); }} />
        : <div className="oral-collection-item" key={item.id + ':' + index}>
        <button type="button" className="nbr-asset-card" aria-label={'查看' + label + ' ' + item.name} aria-haspopup="dialog" onClick={() => preview(item)}>
          <span className="nbr-thumbnail">{kind === 'broll'
            ? <video src={item.src} poster={item.poster} playsInline preload="metadata" muted aria-label={item.name} />
            : <img src={item.src} alt="" loading="lazy" />}</span><strong>{item.name}</strong>
        </button>
        {!disabled && (fixed ? Boolean(onRemoveHuman) : kind !== 'scene' || items.length > 1) && <button type="button" className="oral-asset-remove" aria-label={fixed ? entry?.task ? '移除脚本 ' + entry.task.sequence + ' 的数字人' : '移除主播' : '删除' + label + ' ' + item.name}
          title={(fixed ? '移除' : '删除') + label}
          onClick={() => fixed ? onRemoveHuman() : remove(index)}><X size={14} aria-hidden="true" /></button>}
      </div>)}
      {!disabled && (!fixed || !items.length && onAddHuman) && <button ref={trigger} type="button" className="nbr-add-asset oral-add-asset" aria-label={fixed ? entry?.task ? '为脚本 ' + entry.task.sequence + ' 添加数字人' : '选择主播' : '添加' + label} aria-haspopup="dialog" onClick={fixed ? onAddHuman : add}>
        <Plus size={22} aria-hidden="true" /><span>添加{label}</span>
      </button>}
    </div>
    {fixed && !items.length && !onAddHuman && <p className="dc-error" role="alert">请为此脚本添加数字人。</p>}
    {!fixed && !items.length && <p className={kind === 'scene' ? 'dc-error' : 'oral-collection-empty'} role={kind === 'scene' ? 'alert' : undefined}>
      {kind === 'scene' ? '请至少添加一个场景。' : '未添加空镜，将使用数字人口播画面。'}</p>}
    {editing && !fixed && <AssetDrawer asset={{ kind, name: '', description: '', src: '', status: 'missing' }}
      isNew compactModal kindLabel={label} mediaType={kind === 'broll' ? 'video' : 'image'} script={{ shots: [] }} candidates={[]}
      actionsInsidePreview={kind === 'broll'} lockMediaSelection={kind === 'broll'} videoFullscreen={kind === 'broll'}
      onCancel={close} onSave={draft => commit({ ...draft, status: draft.status === 'missing' ? 'uploaded' : draft.status, ignored: false })}
      canSaveDraft={isOralAssetUsable}
      validateDraft={draft => items.some(item => item.src === draft.src) ? '此素材已添加，请选择其他素材。' : ''}
      onUpload={async (draft, file) => ({ ...await uploadOralAsset(kind, file), description: draft.description })}
      renderImageActions={({ draft, busy, replace, upload }) => <>
        {kind !== 'broll' && <MatchAssetsButton className="nbr-secondary" disabled={!!busy} matchingAssets={busy === '匹配中…'} addIcon={<img src="assets/video-node/match-assets.svg" width="14" height="14" alt="" />} onMatchAssets={() => replace('匹配中…', async () => {
          const remaining = publicCatalog.filter(candidate => !items.some(item => item.src === candidate.src));
          let matched = matchOralAssets(entry, row.humanId, remaining)[kind];
          if (!isOralAssetUsable(matched) || items.some(item => item.src === matched.src)) throw Error('匹配失败，请手动添加或上传素材');
          return { ...matched, description: draft.description };
        }, { toastOnError: true })} />}
        <button type="button" className="nbr-secondary" disabled={!!busy} aria-haspopup="dialog" aria-expanded={!!anchor} onClick={event => setAnchor(anchor ? null : event.currentTarget)}><Plus size={14} aria-hidden="true" />添加素材</button>
        <button type="button" className="nbr-secondary" disabled={!!busy} onClick={upload}><Upload size={14} />上传素材</button>
        {anchor && !busy && <NodeAssetMenu anchor={anchor} assets={selectableCatalog} references={[]} allowed={[kind === 'broll' ? 'video' : 'image']}
          hideTypeFilter={kind === 'broll'}
          {...(kind === 'broll' && { publicDirectories: ORAL_BROLL_DIRECTORIES, initialSource: 'public' })}
          onClose={() => setAnchor(null)} onSelect={ref => {
            const item = selectableCatalog.find(candidate => assetMentionKey(candidate) === assetMentionKey(ref));
            setAnchor(null); replace('正在读取素材…', () => oralAssetFromLibrary(kind, item));
          }} />}
      </>} />}
    {toast && <div className="av-toast" role="status">{toast.message}</div>}
  </section>;
}
