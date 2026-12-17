import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronRight, FileText, FolderOpen, ImagePlus, LoaderCircle, Maximize, Plus, Search, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { toggleVideoFullscreen } from './im-canvas-video-fullscreen.js';
import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';
import { applyNightBatchCandidate, generateNightBatchAsset, uploadNightBatchAsset } from './im-canvas-night-batch-plan.js';
import { hasFinalPrompts, completeMissingPrompts } from './im-canvas-night-batch-prompt.js';
import { NightBatchPromptDialog } from './im-canvas-night-batch-prompt-dialog.jsx';
import { shotAssetRanges } from './im-canvas-night-batch-references.js';
import { NightBatchStep } from './im-canvas-night-batch-step.jsx';
import { batchReviewIssue, canOpenBatchStage, invalidateBatchReview } from './im-canvas-night-batch-review-state.js';
export { batchReviewIssue } from './im-canvas-night-batch-review-state.js';

const kinds = { character: '角色', scene: '场景', prop: '道具' };
const sources = { public: '公共素材', personal: '个人素材', generated: 'AI 生成', upload: '已上传' };
const mockImages = {
  character: ['assets/digital-humans/previews/沉稳绅士.png', 'assets/digital-humans/previews/都会轻熟.png', 'assets/digital-humans/previews/元气校园.png'],
  scene: ['assets/prompt-covers/architectural-light.jpg', 'assets/prompt-covers/mountain-road.jpg', 'assets/prompt-covers/coastal-profile.jpg'],
  prop: ['assets/covers-real/ls8-exterior.jpg', 'assets/prompt-covers/wheel-detail.jpg', 'assets/prompt-covers/seat-detail.jpg']
};
const stages = ['确认镜头', '准备资产', '确认提示词'];
const editStages = ['编辑镜头', '编辑资产', '编辑提示词'];
const fields = [
  ['description', '画面描述'], ['framing', '景别'], ['lighting', '光影氛围'],
  ['dialogue', '对白 / 旁白'], ['sound', '音效'], ['camera', '运镜']
];
const serial = i => String(i + 1).padStart(2, '0');
const newId = prefix => prefix + '-' + Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(36)).join('-');

function withPrompts(previous, next) {
  // Prompt generation is an explicit action in the shared dialog.
  return next;
}

function ShotDescription({ value, assets, label, onChange, onAsset, readOnly = false, rows = 4 }) {
  const display = useRef(null);
  const input = useRef(null);
  const [composing, setComposing] = useState(false);
  const [hover, setHover] = useState(null);
  const showHover = (event, assetId) => {
    const asset = assets.find(item => item.id === assetId);
    if (!asset) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const width = 200, height = 190;
    const left = Math.max(8, Math.min(rect.left, innerWidth - width - 8));
    const top = rect.top - height - 8 >= 8 ? rect.top - height - 8 : Math.min(rect.bottom + 8, innerHeight - height - 8);
    setHover({ asset, left, top });
  };
  const runs = [];
  let cursor = 0;
  for (const { start: offset, end, assetId } of shotAssetRanges(value, assets)) {
    const start = offset > cursor && value[offset-1] === '@' ? offset-1 : offset;
    const name = value.slice(start, end);
    if (start > cursor) runs.push(<span key={'text-' + cursor}>{value.slice(cursor, start)}</span>);
    runs.push(<span key={'asset-' + start} className="nbr-asset-reference" role="link" tabIndex={0}
      title={'在准备资产中查看' + name} aria-label={'在准备资产中查看' + name}
      onMouseEnter={e => showHover(e, assetId)} onMouseLeave={() => setHover(null)}
      onFocus={e => showHover(e, assetId)} onBlur={() => setHover(null)}
      onClick={() => onAsset(assetId)} onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAsset(assetId); }
      }}>{name}</span>);
    cursor = end;
  }
  if (cursor < value.length) runs.push(<span key={'text-' + cursor}>{value.slice(cursor)}</span>);
  function syncScroll(source, target) {
    target.scrollTop = source.scrollTop;
    target.scrollLeft = source.scrollLeft;
  }
  return <div className={'nbr-description' + (composing ? ' is-composing' : '')}>
    <div ref={display} className="nbr-description-display" onScroll={e => syncScroll(e.currentTarget, input.current)}>{runs}</div>
    <textarea ref={input} rows={rows} readOnly={readOnly} aria-label={label} value={value} placeholder="填写内容"
      onChange={e => onChange(e.target.value)}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
      onScroll={e => syncScroll(e.currentTarget, display.current)} />
    {hover && <div className="nbr-asset-hover" role="tooltip" style={{ left: hover.left, top: hover.top }}>
      <span className="nbr-asset-hover-image">{hover.asset.src ? <img src={hover.asset.src} alt="" /> : <ImagePlus size={24} strokeWidth={1.4} aria-hidden="true" />}</span>
      <strong>{hover.asset.name}</strong><small>{kinds[hover.asset.kind] || ''}{hover.asset.src ? '' : ' · 暂无素材'}</small>
    </div>}
  </div>;
}

function DeleteShotDialog({number,onClose,onConfirm}) {
  const panel=useRef(null);
  const titleId=useId();
  useEffect(() => {const element=panel.current;element.showModal();return () => element.close();},[]);
  return <dialog ref={panel} className="nb-confirm-dialog" aria-labelledby={titleId} data-camera-ignore=""
    onKeyDown={event => event.stopPropagation()} onCancel={event => {event.preventDefault();event.stopPropagation();onClose();}}>
    <header><h3 id={titleId}>确定删除镜头 {serial(number-1)}？</h3><button type="button" className="nb-icon" aria-label="关闭删除镜头确认" onClick={onClose}><X size={18}/></button></header>
    <p>删除后，该镜头的画面描述、时长和提示词将一并移除。</p>
    <footer><button type="button" className="nb-secondary" onClick={onClose}>暂不删除</button><button type="button" className="nb-primary nb-danger-fill" onClick={onConfirm}>确认删除</button></footer>
  </dialog>;
}

function Shots({ script, update, onAssets, onPrompt, readOnly, promptReview=false, pendingPromptIds=[] }) {
  const [removing, setRemoving] = useState(null);
  function changeShot(id, patch) {
    update(group => withPrompts(group, { ...group,
      shots: group.shots.map(shot => shot.id === id ? { ...shot, ...patch } : shot) }));
  }
  function addShot() {
    const shot = { id: newId('shot'), duration: 3, description: '', framing: '', lighting: '', dialogue: '', sound: '', camera: '', prompt: '', assetIds: [] };
    update(group => withPrompts(group, { ...group, shots: [...group.shots, shot] }));
  }
  return <>
    <div className="nbr-table-scroll"><table className="nbr-shots" aria-label={script.name + ' 镜头表'}>
      <colgroup>{['index', 'duration', ...fields.map(([key]) => key), 'prompt', 'action'].map(key => <col className={'nbr-col-' + key} key={key} />)}</colgroup>
      <thead><tr><th scope="col">镜号</th><th scope="col">时长</th>{fields.map(([key, title]) => <th key={key} scope="col">{title}</th>)}<th scope="col">最终提示词</th><th scope="col">操作</th></tr></thead>
      <tbody>{script.shots.map((shot, i) => <tr key={shot.id}>
        <th scope="row"><span className="nbr-mobile-label">镜头 </span>{serial(i)}</th>
        <td className="nbr-time"><span className="nbr-mobile-label">时长</span><div><input type="number" min={1 / 24} max="3600" step="any"
          disabled={readOnly || promptReview} aria-label={'镜头 ' + (i + 1) + ' 时长（秒）'} value={shot.duration} onChange={e => changeShot(shot.id, { duration: e.target.value === '' ? '' : Number(e.target.value) })} /><span>秒</span></div></td>
        {fields.map(([key, title]) => <td className={'nbr-field-' + key} key={key}><span className="nbr-mobile-label">{title}</span>
          {key === 'description'
            ? <ShotDescription readOnly={readOnly || promptReview} label={'镜头 ' + (i + 1) + ' ' + title} value={shot.description || ''}
                assets={script.assets.filter(asset => shot.assetIds?.includes(asset.id))}
                onAsset={onAssets}
                onChange={description => changeShot(shot.id, { description })} />
            : <textarea disabled={readOnly || promptReview} rows={key === 'framing' ? 2 : 4} aria-label={'镜头 ' + (i + 1) + ' ' + title} value={shot[key] || ''}
                placeholder={key === 'dialogue' ? '添加台词' : '填写' + title} onChange={e => changeShot(shot.id, { [key]: e.target.value })} />}</td>)}
        <td className="nbr-prompt-cell"><span className="nbr-mobile-label">最终提示词</span><button type="button" className="nbr-prompt-preview" disabled={pendingPromptIds.includes(shot.id)} aria-busy={pendingPromptIds.includes(shot.id)} aria-label={(pendingPromptIds.includes(shot.id) ? '生成中：' : hasFinalPrompts(shot) ? '查看' : '生成')+'镜头 '+(i+1)+' 提示词'} onClick={() => onPrompt(shot.id)}>{pendingPromptIds.includes(shot.id) ? <><LoaderCircle size={13} className="nbr-spin"/>生成中...</> : hasFinalPrompts(shot) ? '查看提示词' : '生成提示词'}</button></td>
        <td className="nbr-row-action"><button type="button" className="nbr-icon-button" disabled={readOnly || pendingPromptIds.length>0 || script.shots.length === 1} title="删除镜头"
          aria-label={'删除镜头 ' + (i + 1)} onClick={() => setRemoving(shot.id)}><Trash2 size={14}/></button></td>
      </tr>)}</tbody>
    </table></div>
    {removing && <DeleteShotDialog number={script.shots.findIndex(shot => shot.id===removing)+1} onClose={() => setRemoving(null)} onConfirm={() => {
      update(group => ({...group,shots:group.shots.filter(shot => shot.id!==removing)})); setRemoving(null);
    }}/>}
    {!promptReview && <button type="button" className="nbr-quiet nbr-add-shot" disabled={readOnly} onClick={addShot}><Plus size={15} />添加镜头</button>}
  </>;
}

function CandidatePicker({ candidates, onPick, busy }) {
  const [source, setSource] = useState('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(30);
  const items = candidates.filter(item => (source === 'all' || source === item.source) &&
    (item.name + ' ' + (item.description || '')).toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="nbr-picker" aria-label="选择素材库图片">
    <div className="nbr-picker-filters"><label><Search size={14} /><input type="search" value={query} aria-label="搜索素材" placeholder="搜索素材"
      onChange={e => { setQuery(e.target.value); setLimit(30); }} /></label>
      <select aria-label="素材来源" value={source} onChange={e => { setSource(e.target.value); setLimit(30); }}>
        <option value="all">全部来源</option><option value="public">公共素材</option><option value="personal">个人素材</option>
      </select></div>
    {items.length ? <div className="nbr-pick-grid">{items.slice(0, limit).map(item =>
      <button type="button" key={item.source + ':' + item.id} disabled={busy} onClick={() => onPick(item)}>
        <img loading="lazy" src={item.src} alt="" /><strong>{item.name}</strong><small>{sources[item.source]}</small>
      </button>)}</div> : <p>当前条件下没有素材。可以更换来源或搜索词。</p>}
    {items.length > limit && <button type="button" className="nbr-quiet" onClick={() => setLimit(n => n + 30)}>显示更多素材</button>}
  </section>;
}

export function AssetDrawer({ asset, isNew, script, candidates, onCancel, onSave, onRemove, readOnly=false,
  kindLabel, mediaType = 'image', onGenerate, onUpload, onPick, renderImageActions, validateDraft, canSaveDraft, compactModal = false, readOnlyReturnLabel = '返回提示词', actionsInsidePreview = false, lockMediaSelection = false, videoFullscreen = false }) {
  const [draft, setDraft] = useState(asset);
  const [shotIds] = useState(() => script.shots.filter(shot => isNew || shot.assetIds?.includes(asset.id)).map(shot => shot.id));
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  const dialog = useRef(null);
  const upload = useRef(null);
  const video = useRef(null);
  const pending = useRef(null);
  const titleId = useId();
  const kind = kindLabel || kinds[asset.kind];
  useEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    return () => { pending.current?.abort(); panel.querySelectorAll('audio,video').forEach(player => player.pause()); panel.close(); };
  }, []);
  async function replace(label, work, { toastOnError = false, allowExisting = false } = {}) {
    if (pending.current || (lockMediaSelection && draft.src && !allowExisting)) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(label); setError('');
    try {
      const updated = await work(request.signal);
      if (!request.signal.aborted) { setDraft(updated); setPicking(false); }
    } catch (e) {
      if (!request.signal.aborted) {
        const message = e.message || '图片处理失败，请重试。';
        if (toastOnError) setToast({ message });
        else setError(message);
      }
    }
    finally { pending.current = null; if (!request.signal.aborted) setBusy(''); }
  }
  function save() {
    if (busy || canSaveDraft?.(draft) === false) return;
    const issue = validateDraft?.(draft);
    if (issue) { setError(issue); return; }
    if (!draft.name.trim()) { setError('请填写' + kind + '名称。'); return; }
    replace('正在保存…', async () => {
      await onSave({ ...draft, name: draft.name.trim(), description: draft.description.trim() }, shotIds);
      return draft;
    }, { allowExisting: true });
  }
  const imageActions = <div className="nbr-image-actions" hidden={readOnly || (actionsInsidePreview ? Boolean(draft.src || busy) : Boolean(draft.src && !busy))}>
    {renderImageActions ? renderImageActions({ draft, busy, replace, upload: () => upload.current.click() }) : <>
      <button className="nbr-secondary" type="button" disabled={!!busy} aria-expanded={picking} onClick={() => setPicking(v => !v)}><FolderOpen size={14} />选用素材</button>
      <button className="nbr-secondary" type="button" disabled={!!busy} onClick={() => upload.current.click()}><Upload size={14} />{mediaType === 'video' ? '上传视频' : '上传图片'}</button>
      <button className="nbr-secondary" type="button" disabled={!!busy} onClick={() => replace('AI 生成中...', signal => onGenerate ? onGenerate(draft, signal) : generateNightBatchAsset(draft, script.style, signal))}><Sparkles size={14} />AI 生成</button>
    </>}
  </div>;
  return <dialog ref={dialog} className={'nbr-drawer' + (compactModal ? ' nbr-asset-modal' : '')} aria-labelledby={titleId} data-camera-ignore=""
    onCancel={e => { e.preventDefault(); e.stopPropagation(); if (busy !== '正在保存…') onCancel(); }} onKeyDown={e => e.stopPropagation()}
    onClick={e => { if (busy !== '正在保存…' && e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) onCancel(); }}>
    <header><h3 id={titleId}>{readOnly ? '查看' : isNew ? '添加' : '编辑'}{kind}</h3><button type="button" className="nbr-icon-button" disabled={busy === '正在保存…'} onClick={onCancel} aria-label="关闭资产编辑"><X size={18} /></button></header>
    <div className="nbr-drawer-body">
            <div className={'nbr-drawer-image' + (actionsInsidePreview && !draft.src ? ' nbr-drawer-image-empty' : '')}>{busy ? null : draft.src ? mediaType === 'video'
              ? <video ref={video} key={draft.src} src={draft.src} poster={draft.poster} controls playsInline preload={videoFullscreen ? 'metadata' : 'none'} aria-label={draft.name + '预览'} />
              : <img src={draft.src} alt={draft.name + '参考图'} /> : <ImagePlus size={32} strokeWidth={1.2} aria-hidden="true" />}
        {draft.src && !busy && !readOnly && <button type="button" className="nbr-icon-button nbr-remove-image" aria-label={mediaType === 'video' ? '删除预览视频' : '移除参考图'} onClick={() => { video.current?.pause(); setDraft({...(lockMediaSelection ? asset : draft), src:'', poster:'', source:'', candidateId:''}); }}><Trash2 size={17}/></button>}
        {draft.src && !busy && mediaType === 'video' && videoFullscreen && <button type="button" className="nbr-icon-button nbr-preview-fullscreen" aria-label="全屏查看视频" onClick={async () => { try { await toggleVideoFullscreen(video.current); } catch (failure) { setError(failure.message || '无法全屏播放，请重试。'); } }}><Maximize size={17}/></button>}
        {busy && <div className="nbr-generating" role="status"><LoaderCircle size={24} className="nbr-spin"/><span>{busy}</span></div>}
        {actionsInsidePreview && imageActions}</div>
      {!actionsInsidePreview && imageActions}
      <input hidden type="file" ref={upload} accept={mediaType === 'video' ? 'video/mp4,video/webm' : onUpload ? 'image/png,image/jpeg,image/webp' : 'image/*'} aria-label={mediaType === 'video' ? '上传资产视频' : '上传资产图片'} onChange={e => {
        const file = e.target.files[0]; e.target.value = '';
        if (file) replace('正在读取素材…', () => onUpload ? onUpload(draft, file) : uploadNightBatchAsset(draft, file));
      }} />
      {picking && <CandidatePicker candidates={candidates} busy={!!busy}
        onPick={item => replace('正在读取素材…', () => onPick ? onPick(draft, item) : applyNightBatchCandidate(draft, item))} />}
      {!compactModal && <><label className="nbr-edit-label">名称<input value={draft.name} readOnly={readOnly} disabled={!!busy} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
      <label className="nbr-edit-label">描述<textarea rows={4} value={draft.description} readOnly={readOnly} disabled={!!busy} onChange={e => setDraft({ ...draft, description: e.target.value })} /></label></>}
      {error && <p className="nbr-error" role="alert">{error}</p>}
    </div>
    <footer>{!isNew && !readOnly && <button type="button" className="nbr-quiet" disabled={!!busy} onClick={onRemove}><Trash2 size={14} />移除资产</button>}
      {compactModal && <button type="button" className="nbr-secondary" disabled={busy === '正在保存…'} onClick={onCancel}>取消</button>}
      <button type="button" className="nbr-primary" disabled={!!busy || (!readOnly && canSaveDraft?.(draft) === false)} onClick={readOnly ? onCancel : save}>{readOnly ? readOnlyReturnLabel : '保存'}</button></footer>
    {toast && <div className="av-toast" role="status">{toast.message}</div>}
  </dialog>;
}

function Assets({ script, update, candidates, generating, focusAsset, readOnly }) {
  const [editing, setEditing] = useState(null);
  const target = useRef(null);
  useEffect(() => {
    if (target.current) {
      target.current.focus({ preventScroll: true });
      target.current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [focusAsset]);
  function edit(asset, isNew = false) { setEditing({ asset, isNew }); }
  function save(asset, shotIds) {
    update(group => {
      const assets = editing.isNew ? [...group.assets, asset] : group.assets.map(item => item.id === asset.id ? asset : item);
      const shots = group.shots.map(shot => {
        const previous = shot.assetIds || [];
        const assetIds = shotIds.includes(shot.id) ? [...new Set([...previous, asset.id])] : previous.filter(id => id !== asset.id);
        return { ...shot, assetIds };
      });
      return withPrompts(group, { ...group, shots, assets });
    });
    setEditing(null);
  }
  function remove() {
    const id = editing.asset.id;
    update(group => withPrompts(group, { ...group, assets: group.assets.filter(a => a.id !== id),
      shots: group.shots.map(shot => ({ ...shot, assetIds: (shot.assetIds || []).filter(a => a !== id) })) }));
    setEditing(null);
  }
  return <>
    <label className="nbr-style"><strong>全局风格</strong><textarea rows={2} value={script.style || ''} disabled={!!generating || readOnly}
      onChange={e => { const style = e.target.value; update(group => withPrompts(group, { ...group, style })); }} /></label>
    {Object.entries(kinds).map(([kind, label]) => <section className="nbr-assets" data-kind={kind} key={kind}>
      <h4>{label}<small>{script.assets.filter(a => a.kind === kind).length}</small></h4>
      <div className="nbr-asset-grid">{script.assets.filter(a => a.kind === kind).map(asset => <button className="nbr-asset-card" type="button"
        key={asset.id} ref={asset.id === focusAsset ? target : null} disabled={!!generating || readOnly}
        aria-label={'编辑' + label + ' ' + asset.name} onClick={() => edit(asset)}>
        <span className={'nbr-thumbnail' + (!asset.src ? ' is-empty' : '')}>{asset.src ? <img src={asset.src} alt="" loading="lazy" /> :
          <span className="nbr-empty-image" hidden={!!generating}><ImagePlus size={20} strokeWidth={1.5} /></span>}{generating && !asset.src && <span className="nbr-generating"><LoaderCircle className="nbr-spin" size={22}/><span>生成中…</span></span>}</span>
        <strong>{asset.name}</strong>
      </button>)}
        {!readOnly && <button className="nbr-add-asset" type="button" disabled={!!generating} aria-label={'添加'+label} onClick={() => edit({ id: newId('asset'), kind, name: '', description: '', src: '', source: '' }, true)}>
          <Plus size={19} /></button>}
      </div>
    </section>)}
    {editing && <AssetDrawer asset={editing.asset} isNew={editing.isNew} script={script} candidates={candidates}
      onSave={save} onRemove={remove} onCancel={() => setEditing(null)} />}
  </>;
}

export function NightBatchReview({ scripts, onChange, onBack, onConfirm, candidates = [], notices,
  editing = false, readOnly = false, onPositionChange, initialIndex = 0, initialStage = 0 }) {
  const [index, setIndex] = useState(initialIndex);
  const [stage, setStage] = useState(() => readOnly || canOpenBatchStage(scripts[initialIndex],initialStage) ? initialStage : 0);
  const [focusId, setFocusId] = useState(null);
  const [promptId, setPromptId] = useState(null);
  const [assetPreview, setAssetPreview] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [pendingPromptIds,setPendingPromptIds]=useState([]);
  const generationTimer = useRef(null);
  useEffect(() => () => clearTimeout(generationTimer.current), []);
  useEffect(() => {onPositionChange?.(index,stage);},[index,stage]);
  const script = scripts[index];
  if (!script) return null;
  const stageTitles = editing ? editStages : stages;
  const ready = scripts.filter(item => item.reviewed).length;
  const other = scripts.findIndex((s, i) => i !== index && !s.reviewed);
  const remaining = script.assets.filter(asset => !asset.src).length;
  function generateMissing() {
    if (readOnly || !remaining || generationTimer.current !== null) return;
    const previews = new Map();
    for (const kind of Object.keys(kinds)) {
      const files = mockImages[kind];
      script.assets.filter(asset => asset.kind === kind).forEach((asset, i) => {
        if (!asset.src) previews.set(asset.id, files[i % files.length]);
      });
    }
    setGenerating(true);
    generationTimer.current = setTimeout(() => {
      onChange(groups => groups.map(group => group.id === script.id ? invalidateBatchReview({ ...group,
        assets: group.assets.map(asset => !asset.src && previews.has(asset.id)
          ? { ...asset, src: previews.get(asset.id), source: 'generated', candidateId: '' } : asset)
      },1) : group));
      generationTimer.current = null; setGenerating(false);
    }, DEMO_GENERATION_MS);
  }
  function update(transform, changedStage = stage) {
    if (readOnly) return;
    onChange(groups => groups.map((group, i) => i === index ? invalidateBatchReview(transform(group),changedStage) : group));
  }
  function move(nextStage, nextIndex = index, assetId = null) {
    if (!readOnly && !canOpenBatchStage(scripts[nextIndex],nextStage)) return;
    setIndex(nextIndex); setStage(nextStage); setFocusId(assetId);
  }
  function viewAsset(assetId) {
    if (!readOnly && !canOpenBatchStage(script,1)) {
      const asset=script.assets.find(item => item.id===assetId);
      if(asset) {setAssetPreview({asset,returnTo:promptId});setPromptId(null);}
      return;
    }
    setPromptId(null); move(1,index,assetId);
  }
  function next() {
    const issue = batchReviewIssue(script, stage);
    if (issue) return;
    onChange(groups => groups.map((group,i) => i !== index ? group : {...group,
      ...(stage===0 ? {shotsConfirmed:true} : stage===1 ? {assetsConfirmed:true} : {reviewed:true})}));
    if (stage < 2) {
      setStage(stage+1);
      if(stage===1) {
        const ids=script.shots.filter(shot=>!hasFinalPrompts(shot)).map(shot=>shot.id);
        if(ids.length) {
          setPendingPromptIds(ids);setGenerating(true);
          generationTimer.current=setTimeout(()=>{
            onChange(groups=>groups.map(group=>group.id===script.id ? invalidateBatchReview(completeMissingPrompts(group,ids),2) : group));
            setPendingPromptIds([]);setGenerating(false);generationTimer.current=null;
          }, DEMO_GENERATION_MS);
        }
      }
      return;
    }
    if (other < 0) onConfirm(); else move(0, other);
  }
  const counts = [script.shots.length, (script.assets.length - remaining) + ' / ' + script.assets.length, script.shots.filter(shot=>shot.prompt?.trim() && shot.motionPrompt?.trim()).length+' / '+script.shots.length];
  const actions = readOnly ? <button type="button" className="nb-secondary" onClick={onBack}><ArrowLeft size={15}/>返回任务</button> : <>
    <button type="button" className="nb-secondary" disabled={generating} onClick={() => stage ? move(stage - 1) : onBack()}><ArrowLeft size={15}/>{stage ? '上一步' : '返回脚本'}</button>
    <div className="nb-forward">
      {stage === 1 && <button type="button" className="nb-secondary" disabled={generating || !remaining} aria-busy={generating} onClick={generateMissing}>
        {generating ? <LoaderCircle size={14} className="nbr-spin"/> : <Sparkles size={14}/>}{generating ? '生成中…' : '一键生成缺失资产'}</button>}
      <button type="button" className="nb-primary" disabled={generating || !!batchReviewIssue(script,stage)} onClick={next}>{stage===0 ? '准备资产' : stage===1 ? '合成最终提示词' : other < 0 ? '预约跑批' : '确认本组，继续下一组'}<ArrowRight size={15}/></button>
    </div>
  </>;
  return <NightBatchStep contentClass="nbr-review" label={readOnly ? '查看分镜' : editing ? '编辑分镜' : '逐组确认分镜'} notices={notices} actions={actions} resetKey={script.id + ':' + stage}>
    <div className="nbr-group-head"><h2>{readOnly ? '查看分镜脚本' : editing ? '编辑分镜' : '确认分镜脚本'}</h2><span>{ready} / {scripts.length} 组已确认</span></div>
    <nav className="nbr-groups" aria-label="选择脚本">{scripts.map((group, i) =>
      <button type="button" key={group.id} aria-current={i === index ? 'true' : undefined} disabled={!!generating} onClick={() => move(0, i)}>
        {group.reviewed ? <CheckCircle2 size={15}/> : <FileText size={15}/>}<span>{group.name}</span></button>)}</nav>
    <details key={script.id} className="nbr-original"><summary><ChevronRight size={14}/>查看原脚本</summary><p>{script.text}</p></details>
    <nav className="nbr-stages" aria-label={script.name + ' 确认步骤'}>{stageTitles.map((title, i) =>
      <button key={title} type="button" disabled={!!generating || (!readOnly && !canOpenBatchStage(script,i))} aria-current={stage === i ? 'step' : undefined} onClick={() => move(i)}>
        <span className="nbr-step-num">{i < stage ? <Check size={12}/> : i+1}</span><b>{title}</b><small>{counts[i]}</small></button>)}</nav>
    <div className="nbr-content" data-editing={editing || undefined}>
      {stage === 0 && <Shots script={script} update={update} readOnly={readOnly} onAssets={viewAsset} onPrompt={setPromptId}/>}
      {stage === 1 && <Assets key={script.id} script={script} update={update} readOnly={readOnly} candidates={candidates} generating={generating} focusAsset={focusId}/>}
      {stage === 2 && <Shots script={script} update={update} readOnly={readOnly} promptReview pendingPromptIds={pendingPromptIds} onPrompt={setPromptId} onAssets={viewAsset}/>}
      {assetPreview && <AssetDrawer asset={assetPreview.asset} script={script} candidates={candidates} readOnly onCancel={() => {setPromptId(assetPreview.returnTo);setAssetPreview(null);}}/>}
      {promptId && <NightBatchPromptDialog MentionInput={ShotDescription} key={promptId} script={script} shotId={promptId} update={update} readOnly={readOnly} onAsset={viewAsset} onClose={() => setPromptId(null)}/>}
    </div>
  </NightBatchStep>;
}
