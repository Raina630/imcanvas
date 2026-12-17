import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, FileText, FileAudio, Film, Image as ImageIcon, Plus, Upload, UserRound, X } from 'lucide-react';
import { AssetPreviewPopover } from './im-canvas-asset-mentions.jsx';
import { supportsAssetReference } from './im-canvas-asset-match.js';
import { ReferenceThumbnail } from './im-canvas-connected-previews.jsx';

export const referenceTypes = { 文本: ['text', 'image', 'video', 'audio', 'file'], 图片: ['image'], 视频: ['image', 'video', 'audio'], 音频: ['audio'], 剪辑: ['image', 'video', 'audio'] };
const icons = { image: ImageIcon, video: Film, audio: FileAudio, person: UserRound, text: FileText, file: FileText };
const tabs = { project: '我的素材', public: '公共素材', people: '数字人' };
const noReferences = [];

function fileType(file) {
  return file.type === 'digital-human' ? 'image' : window.IMLibrary.fileType(file);
}

function keyOf(item) {
  return JSON.stringify([item.source, item.projectId || '', item.id]);
}

function asReference(item) {
  const ref = { source: item.source, id: item.id, type: item.type, name: item.name };
  if (item.source === 'project') ref.projectId = item.projectId;
  if (item.nodeId) ref.nodeId = item.nodeId;
  return ref;
}

function useProjectAssets(projects, enabled) {
  const [result, setResult] = useState({ assets: [] });
  const ids = JSON.stringify(projects.map(project => project.id));
  useEffect(() => {
    if (!enabled) return;
    const projectIds = JSON.parse(ids);
    let revision = 0;
    async function refresh() {
      const current = ++revision;
      try {
        const groups = await Promise.all(projectIds.map(id => window.IMCanvasProjectFiles.listCanvasAssets(id)));
        if (current !== revision) return;
        const items = new Map();
        for (const sample of window.IMCanvasProjectFiles.samples) {
          const item = { ...sample, source: 'sample', type: fileType(sample) };
          items.set(keyOf(item), item);
        }
        for (const file of groups.flat()) {
          const item = { ...file.ref, name: file.name, type: file.assetType, src: file.src, poster: file.poster, blob: file.blob };
          items.set(keyOf(item), item);
        }
        setResult({ ids, assets: [...items.values()] });
      } catch {
        if (current === revision) setResult({ ids, assets: [], error: '素材读取失败，请重新打开素材列表。' });
      }
    }
    refresh();
    window.addEventListener('im-project-files-change', refresh);
    window.addEventListener('im-canvas-assets-change', refresh);
    return () => {
      revision++;
      window.removeEventListener('im-project-files-change', refresh);
      window.removeEventListener('im-canvas-assets-change', refresh);
    };
  }, [ids, enabled]);
  return result.ids === ids ? result : { assets: [], loading: true };
}

function Thumb({ item, mention = false }) {
  const [local, setLocal] = useState('');
  useEffect(() => {
    if (!item.blob || item.type !== 'image') return;
    const url = URL.createObjectURL(item.blob);
    setLocal(url);
    return () => URL.revokeObjectURL(url);
  }, [item.blob, item.type]);
  const src = item.type === 'video' ? item.poster : item.type === 'image' || item.type === 'person' ? item.src || local : '';
  const Glyph = icons[item.type];
  return <span className={mention ? 'im-mention-thumb is-' + item.type : 'im-ref-thumb'}>
    {src ? <img src={src} alt="" loading="lazy" /> : <Glyph size={18} aria-hidden="true" />}
  </span>;
}

function referencePreview(item, previewItems, publicFiles) {
  const source = previewItems.find(file => file.source === item.source && file.id === item.id &&
    (item.source !== 'project' || file.projectId === item.projectId)) || (item.source === 'public' ? publicFiles?.get(item.id) : item.source === 'night-batch' ? { ...item, src:item.src || item.id } : null);
  return source && { ...source, source:item.source, id:item.id, projectId:item.projectId,
    name:item.name || source.name, type:item.type || source.type, assetType:item.type || source.assetType || source.type };
}

export function NodeReferenceChips({ node, connectedItems = [], previewItems = [], publicFiles, onChange, thumbnailOnly = false, mentions = noReferences, onRemoveMention }) {
  const [preview, setPreview] = useState(null);
  const refs = node.references || noReferences;
  const items = new Map(refs.filter(ref => !connectedItems.some(item => item.id === ref.nodeId)).map(ref => [keyOf(ref), ref]));
  const explicitKeys = new Set(items.keys());
  const mentionKeys = new Set();
  for (const mention of mentions) {
    if (!supportsAssetReference(referenceTypes[node.kind], mention.type) || mention.source === 'canvas-node') continue;
    const key = keyOf(mention);
    mentionKeys.add(key);
    if (!items.has(key) && !connectedItems.some(item => item.media && keyOf(item.media) === key)) items.set(key, mention);
  }
  if (!items.size) return null;
  return <>
    <div className={"canvas-node-reference-chips" + (thumbnailOnly ? " is-thumbnail" : "")} role="group" aria-label="参考素材">
      {[...items.values()].map(item => {
        const key = keyOf(item), previewFile = referencePreview(item, previewItems, publicFiles);
        const Glyph = icons[item.type] || ImageIcon;
        const thumbItem = previewFile || item;
        return <span className="im-mention-chip canvas-node-reference-chip" key={key} title={item.name}>
          <button type="button" className="canvas-node-reference-preview" aria-label={'预览引用：' + item.name} title="预览素材"
            aria-haspopup={previewFile ? 'dialog' : undefined} disabled={!previewFile}
            onClick={event => setPreview({ item:previewFile, anchor:event.currentTarget })}>
            {thumbnailOnly ? <ReferenceThumbnail item={thumbItem} /> : previewFile
              ? <Thumb item={thumbItem} mention /> : <span className={'im-mention-thumb is-' + item.type}><Glyph size={18} aria-hidden="true" /></span>}
            <span className="im-mention-chip-copy"><span className="im-mention-chip-name">{item.name}</span></span>
          </button>
          {(explicitKeys.has(key) || (mentionKeys.has(key) && onRemoveMention)) && <button type="button" className={thumbnailOnly ? 'im-reference-action is-remove' : 'im-mention-chip-remove'} aria-label={'移除引用：' + item.name} title="移除引用"
            onClick={() => mentionKeys.has(key) && onRemoveMention ? onRemoveMention(item) : onChange(refs.filter(ref => keyOf(ref) !== key))}>
            <X size={12} aria-hidden="true" />
          </button>}
        </span>;
      })}
    </div>
    {preview && <AssetPreviewPopover item={preview.item} anchor={preview.anchor} onClose={() => setPreview(null)} />}
  </>;
}

function Picker({ node, projects, publicFiles, firstTab, onPick, onUploadFiles, onDismiss }) {
  const dialog = useRef(null);
  const upload = useRef(null);
  const heading = useId();
  const [tab, setTab] = useState(firstTab);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const projectAssets = useProjectAssets(projects, tab === 'project');
  const types = referenceTypes[node.kind];
  const sources = node.kind === '视频' ? Object.keys(tabs) : ['project', 'public'];
  const chosen = new Set((node.references || noReferences).map(keyOf));

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  let items = [], loadError = '';
  if (tab === 'project') {
    items = projectAssets.assets;
    loadError = projectAssets.error;
  } else if (tab === 'public') {
    items = Array.from(publicFiles.values(), file => ({ ...file, source: 'public', type: fileType(file) }));
  } else if (tab === 'people') {
    try {
      const people = window.IMManagement;
      const wrap = (person, source) => ({ source, id: person.id, name: person.name, type: 'person', src: person.face,
        detail: [source === 'personal-person' ? '我的数字人' : '公共数字人', person.voice].filter(Boolean).join(' · ') });
      items = [...people.readMyPeople().map(p => wrap(p, 'personal-person')),
        ...people.readPeople({ activeOnly:true }).map(p => wrap(p, 'public-person'))];
    } catch { loadError = '数字人读取失败，请重新打开列表。'; }
  }
  const needle = query.trim().toLowerCase();
  const options = items.filter(item => (types.includes(item.type) || (tab === 'people' && item.type === 'person')) &&
    [item.name, item.detail].some(text => text?.toLowerCase().includes(needle)));

  async function attachFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    if (files.some(file => !types.includes(fileType(file)))) {
      setError('请选择适用于' + node.kind + '节点的参考素材。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onUploadFiles(files);
      onDismiss();
    } catch {
      setError('参考素材上传失败，请重试。');
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="im-ref-dialog" aria-labelledby={heading}
    onCancel={onDismiss} onClick={event => {
      if (event.target !== dialog.current) return;
      const r = event.currentTarget.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) onDismiss();
    }}>
    <header><h3 id={heading}>添加参考素材</h3>
      <button type="button" className="im-ref-icon" aria-label="关闭参考素材" onClick={onDismiss}><X size={17} /></button></header>
    <nav className="im-ref-tabs" aria-label="参考素材来源">{sources.map(source => <button type="button" key={source}
      aria-pressed={tab === source} onClick={() => { setTab(source); setQuery(''); setError(''); }}>{tabs[source]}</button>)}</nav>
    <div className="im-ref-tools">
      <input type="search" placeholder={'搜索' + tabs[tab]} aria-label={'搜索' + tabs[tab]} value={query} onChange={event => setQuery(event.target.value)} />
      {tab !== 'people' && <button type="button" aria-label="上传参考素材" disabled={busy} onClick={() => upload.current.click()}><Upload size={14} />{busy ? '上传中…' : '上传'}</button>}
      <input ref={upload} hidden type="file" multiple accept={types.map(type => type + '/*').join(',')} onChange={attachFiles} />
    </div>
    {error && <p className="im-ref-status" role="alert">{error}</p>}
    <div className="im-ref-options">{options.map(item => {
      const selected = chosen.has(keyOf(item));
      const detail = item.detail || (item.source === 'project' && projects.find(p => p.id === item.projectId)?.title);
      return <button type="button" className="im-ref-option" key={item.nodeId || keyOf(item)} aria-pressed={selected}
        aria-label={(selected ? '移除引用：' : '添加引用：') + item.name}
        disabled={busy} onClick={() => onPick(item, selected)}>
        <Thumb item={item} /><span className="im-ref-option-name">{item.name}{detail && <small>{detail}</small>}</span>
        {selected && <Check size={15} aria-hidden="true" />}
      </button>;
    })}
      {!options.length && <p className="im-ref-status" role="status">{loadError || (tab === 'project' && projectAssets.loading ? '正在读取素材…' : '暂无内容')}</p>}
    </div>
  </dialog>;
}

export function MatchAssetsButton({ onMatchAssets, matchingAssets = false, disabled = false, addIcon, className = '', ariaLabel, hasPopup }) {
  return <button type="button" className={'im-ref-action' + (className ? ' ' + className : '')} aria-label={ariaLabel} aria-haspopup={hasPopup}
    aria-busy={matchingAssets || undefined} aria-disabled={matchingAssets || disabled || undefined} disabled={disabled}
    onClick={event => { if (!matchingAssets && !disabled) return onMatchAssets?.(event); }}>
    {matchingAssets ? <><img src="assets/matched-reference/busy.svg" alt="" />匹配中…</> : <>{addIcon}匹配素材</>}
  </button>;
}

export function NodeReferences({ node, connectedItems = [], projectId, projects = [], publicFiles, previewItems = [], onUpload, onChange, onOpenLibrary, activeLibrary, onMatchAssets, matchingAssets, showChips = true, librarySources = ['project'], addLabel = '添加素材', addIcon, className = '', children }) {
  const [picker, setPicker] = useState(null);
  const [preview, setPreview] = useState(null);
  const refs = node.references || noReferences;
  const latest = useRef(refs);
  latest.current = refs;
  function add(items) {
    const references = items.map(asReference);
    const merged = new Map(latest.current.map(item => [keyOf(item), item]));
    references.forEach(item => merged.set(keyOf(item), item));
    const next = Array.from(merged.values());
    latest.current = next;
    onChange(next);
  }
  function toggle(item) {
    const reference = asReference(item);
    const references = new Map(latest.current.map(ref => [keyOf(ref), ref]));
    const key = keyOf(reference);
    if (references.has(key)) references.delete(key);
    else references.set(key, reference);
    const next = Array.from(references.values());
    latest.current = next;
    onChange(next);
  }
  return <div className={'im-node-refs' + (className ? ' ' + className : '')} data-camera-ignore="">
    {children}
    {onMatchAssets ? <MatchAssetsButton onMatchAssets={onMatchAssets} matchingAssets={matchingAssets} addIcon={addIcon} /> : onOpenLibrary ? librarySources.map(source => {
      const panel = source + '-assets';
      const label = addLabel || '添加' + tabs[source];
      return <button type="button" key={source} className="im-ref-action" aria-label={label}
        aria-expanded={activeLibrary === panel} aria-controls={activeLibrary === panel ? 'canvas-node-asset-menu' : undefined}
        data-canvas-panel-trigger={panel} onClick={event => onOpenLibrary(panel, event.currentTarget)}>
        {addIcon ?? <Plus size={14} aria-hidden="true" />}{label}
      </button>;
    }) : <button type="button" className="im-ref-action" aria-label="添加参考素材" aria-haspopup="dialog"
      onClick={() => setPicker({ tab:'project' })}><Plus size={14} aria-hidden="true" />添加参考素材</button>}
    {showChips && refs.filter(ref => !connectedItems.some(item => item.id === ref.nodeId)).map(item => {
      const Glyph = icons[item.type] || ImageIcon;
      const previewFile = referencePreview(item, previewItems, publicFiles);
      return <span className="im-ref-chip" key={keyOf(item)} title={item.name}>
        {previewFile ? <button type="button" className="im-ref-chip-preview" aria-label={'预览引用：' + item.name} title="预览素材" aria-haspopup="dialog"
          onClick={event => setPreview({ item:previewFile, anchor:event.currentTarget })}><Glyph size={13} aria-hidden="true" /><span>{item.name}</span></button> : <>
          <Glyph size={13} aria-hidden="true" /><span>{item.name}</span></>}
        <button type="button" className="im-ref-chip-remove" aria-label={'移除引用：' + item.name} onClick={() => onChange(refs.filter(ref => keyOf(ref) !== keyOf(item)))}>
          <X size={12} /></button></span>;
    })}
    {picker && <Picker node={node} projects={projects} publicFiles={publicFiles} firstTab={picker.tab}
      onDismiss={() => setPicker(null)} onPick={item => toggle(item)}
      onUploadFiles={async files => {
        const ids = await onUpload(files);
        if (!Array.isArray(ids) || ids.length !== files.length) throw new Error('上传失败');
        add(files.map((file, i) => ({ source:'project', projectId, id:ids[i], type:fileType(file), name:file.name })));
      }} />}
    {preview && <AssetPreviewPopover item={preview.item} anchor={preview.anchor} onClose={() => setPreview(null)} />}
  </div>;
}
