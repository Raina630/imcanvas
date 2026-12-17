import { promptExamples } from './im-canvas-prompt-examples.js';
import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Film, FolderOpen, Grid2X2, Image as ImageIcon, List, LoaderCircle,
  Maximize2, MoreHorizontal, Music2, Pause, Play, Plus, Scissors, Search, Settings2, SkipBack, SkipForward,
  Volume2, Upload, Video, X, ZoomIn, ZoomOut } from 'lucide-react';
import { AssetMentionInput } from './im-canvas-asset-mentions.jsx';
import { ConnectedMediaPreview, ConnectedPreviews, ConnectedThumbnail } from './im-canvas-connected-previews.jsx';
import { MediaNodeBody } from './im-canvas-media-node.jsx';
import { NodeReferenceChips, NodeReferences } from './im-canvas-node-references.jsx';
import { NodeSendButton } from './im-canvas-node-prompt.jsx';
import { draftFromNode, withConnectedInputs } from './im-canvas-generation-draft.js';
import { getPreviewFile } from './im-canvas-media-preview.js';
import './im-canvas-clip-presets.js';

const outputPresets = {
  landscape: { ratio:'16:9', width:1920, height:1080, duration:30 },
  portrait: { ratio:'9:16', width:1080, height:1920, duration:30 },
  square: { ratio:'1:1', width:1080, height:1080, duration:15 },
  classic: { ratio:'4:3', width:1440, height:1080, duration:30 },
  'classic-portrait': { ratio:'3:4', width:1080, height:1440, duration:30 },
  ultrawide: { ratio:'21:9', width:2520, height:1080, duration:30 },
};
const defaultSettings = { mode:'默认模式', output:'landscape' };
const customOutput = 'custom';
export const clipVideoLimit = 200;

const validDimension = value => /^[0-9]+$/u.test(String(value ?? '')) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
const frameLabel = ({ ratio, width, height }) => `${ratio} · ${width}×${height}`;
function clipOutput(settings) {
  if (settings?.output !== customOutput || !validDimension(settings.customWidth) || !validDimension(settings.customHeight)) {
    return outputPresets[settings?.output] || outputPresets.landscape;
  }
  const width = Number(settings.customWidth), height = Number(settings.customHeight);
  let divisor = width, remainder = height;
  while (remainder) [divisor, remainder] = [remainder, divisor % remainder];
  return { ratio:`${width / divisor}:${height / divisor}`, width, height, duration:30 };
}

function ClipOutputOptions({ settings }) {
  const custom = { ...settings, output:customOutput };
  return <>
    {Object.entries(outputPresets).map(([key, preset]) =>
      <option key={key} value={key}>{frameLabel(preset)} · {preset.duration}s</option>)}
    {validDimension(custom.customWidth) && validDimension(custom.customHeight) &&
      <option value={customOutput}>{frameLabel(clipOutput(custom))} · 30s</option>}
  </>;
}

const clipTimelineRefs = node => (node.clipTimeline?.items || []).map(clip => clip.ref).filter(Boolean);
const isClipMedia = item => ['image', 'video', 'audio'].includes(item?.type?.split('/')[0]);
const mediaType = file => file.type?.startsWith('video/') ? 'video' : file.type?.startsWith('audio/') ? 'audio' : 'image';
const mediaKey = item => JSON.stringify([item?.source || '', item?.projectId || '', item?.id || '']);
const mediaRef = item => ({ source:item.source, id:item.id, type:item.type, name:item.name,
  ...(item.projectId && { projectId:item.projectId }), ...(item.nodeId && { nodeId:item.nodeId }),
  ...(item.fallbackId && { fallbackId:item.fallbackId }) });

function resolveClipReference(ref, assets) {
  const type = ref.type?.split('/')[0];
  const asset = assets.find(item => mediaKey(item) === mediaKey(ref));
  const demo = ref.source === 'demo' ? getPreviewFile('视频', ref.id) : getPreviewFile('视频', ref.fallbackId);
  return asset || { ...ref, type, media:ref, src:demo?.src, poster:demo?.poster };
}

function makeTimelineClip(item) {
  return { clipId:globalThis.crypto?.randomUUID?.() || String(Date.now() + Math.random()),
    key:mediaKey(item), ref:mediaRef(item), type:item.type, name:item.name, duration:item.type === 'audio' ? 10 : 5 };
}

export function clipNodeSummary(node, items = []) {
  const output = clipOutput(node.clipSettings);
  const direct = new Set([...(node.references || []), ...clipTimelineRefs(node)].filter(isClipMedia).map(mediaKey));
  for (const item of items) {
    if (isClipMedia(item) && item.available) direct.add(mediaKey(item.media || item));
  }
  return `${direct.size}个来源 · ${output.ratio} · ${output.width}×${output.height}`;
}

export function prepareClipImport(items, frame) {
  const additions = items.filter(item => item?.id && isClipMedia(item)).map(makeTimelineClip);
  return current => {
    const references = [...(current.references || [])];
    const timeline = [...(current.clipTimeline?.items || [])];
    const referenceKeys = new Set(references.map(mediaKey));
    const clipKeys = new Set(timeline.map(clip => clip.key));
    for (const clip of additions) {
      if (!referenceKeys.has(clip.key)) {
        references.push(clip.ref);
        referenceKeys.add(clip.key);
      }
      if (!clipKeys.has(clip.key)) {
        timeline.push(clip);
        clipKeys.add(clip.key);
      }
    }
    return {
      references, clipTimeline:{ ...current.clipTimeline, items:timeline },
      ...(frame && { clipSettings:{ ...current.clipSettings, ...frame } }),
      generatedPreview:undefined, pendingGeneration:undefined,
    };
  };
}

export function ClipNodeUpload({ onUpload, disabled }) {
  const input = useRef(null);
  return <>
    <button type="button" aria-label="上传素材到剪辑台" title="上传素材" disabled={disabled}
      onClick={() => input.current?.click()}><img src="assets/clip-node/upload.svg" alt="" /></button>
    <input ref={input} type="file" accept="image/*,video/*,audio/*" multiple hidden onChange={event => {
      const files = Array.from(event.target.files).filter(file => /^(image|video|audio)\//u.test(file.type));
      event.target.value = '';
      if (files.length) onUpload(files);
    }} />
  </>;
}

function ClipFrameSettings({ settings, onChange }) {
  const id = useId();
  const trigger = useRef(null);
  const root = useRef(null);
  const widthField = useRef(null);
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const dimensionsValid = validDimension(width) && validDimension(height);
  const output = settings.output || 'landscape';

  function close(restoreFocus) {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll:true });
  }

  function startCustom() {
    const current = clipOutput(settings);
    setWidth(String(current.width));
    setHeight(String(current.height));
    setCustom(true);
  }

  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!root.current?.contains(event.target)) close(false);
    }
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (custom) widthField.current?.focus({ preventScroll:true });
    else root.current?.querySelector('[aria-pressed="true"]')?.focus({ preventScroll:true });
  }, [open, custom]);

  return <div className="canvas-clip-frame" ref={root} onKeyDown={event => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    event.stopPropagation();
    close(true);
  }}>
    <button className="canvas-clip-frame-trigger" ref={trigger} type="button" aria-haspopup="dialog"
      aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => {
        if (open) { close(false); return; }
        setCustom(false);
        if (output === customOutput) startCustom();
        setOpen(true);
      }}>
      <img src="assets/clip-node/chevron.svg" alt="" />画幅设置
    </button>
    {open && <section className="im-zoom-popover canvas-clip-frame-popover" id={id} role="dialog" aria-label="画幅设置">
      <div className="canvas-clip-frame-presets" role="group" aria-label="预设画幅">
        {Object.entries(outputPresets).map(([key, preset]) => <button key={key} type="button" aria-pressed={output === key}
          onClick={() => { onChange({ output:key }); close(true); }}>{frameLabel(preset)}</button>)}
      </div>
      <div className="canvas-clip-frame-custom">
        <button type="button" aria-expanded={custom} onClick={() => custom ? setCustom(false) : startCustom()}>自定义尺寸</button>
        {custom && <form onSubmit={event => {
          event.preventDefault();
          if (!dimensionsValid) return;
          onChange({ output:customOutput, customWidth:Number(width), customHeight:Number(height) });
          close(true);
        }}>
          <div className="canvas-clip-frame-dimensions">
            <label>宽度（像素）<input ref={widthField} inputMode="numeric" required aria-invalid={Boolean(width) && !validDimension(width)}
              value={width} onChange={event => setWidth(event.target.value)} /></label>
            <label>高度（像素）<input inputMode="numeric" required aria-invalid={Boolean(height) && !validDimension(height)}
              value={height} onChange={event => setHeight(event.target.value)} /></label>
          </div>
          <button className="canvas-clip-frame-apply" type="submit" disabled={!dimensionsValid}>应用</button>
        </form>}
      </div>
    </section>}
  </div>;
}

export function ClipImportPanel({ node, count, frame, onFrameChange, onCancel, onConfirm, focusRef }) {
  return <section className="canvas-clip-import" aria-label="导入画布视频" data-camera-ignore=""
    onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
    <div className="canvas-clip-import-header">
      <h2 title={node.title}>为 {node.title || '剪辑台'} 添加视频</h2>
      <output aria-label="已选视频数量">{count} / {clipVideoLimit}</output>
      <button ref={focusRef} className="canvas-clip-import-cancel" type="button" onClick={onCancel}>
        <img src="assets/clip-node/cancel.svg" alt="" />取消
      </button>
      <button className="canvas-clip-import-confirm" type="button" disabled={!count} onClick={onConfirm}>
        <img src="assets/clip-node/confirm.svg" alt="" />确认导入
      </button>
    </div>
    <p>点选或框选视频，数字表示追加顺序。沿用画布缩放和平移手势 · Esc 取消</p>
    <ClipFrameSettings settings={{ ...node.clipSettings, ...frame }} onChange={onFrameChange} />
  </section>;
}

export function ClipNodeCard({ node, items = [], assets, publicFiles, onSelect, onAddMedia, onOpenStudio,
  previewIndex, onPreviewIndexChange, mediaRef }) {
  const source = [...clipTimelineRefs(node), ...(node.references || [])].find(item => ['video', 'image'].includes(item.type?.split('/')[0]));
  const hero = source ? resolveClipReference(source, assets) : items.find(item => item.available && (item.type === 'video' || item.type === 'image'));
  const hasResult = Boolean(node.generatedPreview?.items?.length || node.media);
  const hasPreview = hasResult || Boolean(hero?.src || hero?.poster || hero?.blob || hero?.media?.source === 'project');
  return <section className={'canvas-clip-node' + (hasPreview ? ' has-preview' : '')} aria-label="剪辑节点预览"
    onPointerDown={event => {
      if (!event.target.closest('button, video, audio')) return;
      event.stopPropagation();
      onSelect();
    }} onDoubleClick={event => {
      if (event.target.closest('button, video, audio')) event.stopPropagation();
    }} onKeyDown={event => { if (event.key !== 'Escape') event.stopPropagation(); }}>
    {hasPreview && <div className="canvas-clip-preview">
      {hasResult ? <MediaNodeBody node={{ ...node, kind:'视频' }} publicFiles={publicFiles}
        previewIndex={previewIndex} onPreviewIndexChange={onPreviewIndexChange} mediaRef={mediaRef} canvasPreview />
        : <ConnectedThumbnail item={hero} compact />}
    </div>}
    <div className="canvas-clip-card-content">
      {!hasPreview && <img className="canvas-clip-scissors" src="assets/clip-node/scissors.svg" alt="" />}
      <p>{clipNodeSummary(node, items)}</p>
      <div className="canvas-clip-card-actions">
        <button type="button" className="canvas-clip-add" disabled={node.locked} onClick={onAddMedia}>
          <img src="assets/clip-node/add.svg" alt="" />添加素材
        </button>
        <button type="button" className="canvas-clip-open" onClick={onOpenStudio}>打开剪辑台</button>
      </div>
    </div>
  </section>;
}

export function ClipNodePrompt({ node, assets = [], projectId, projects = [], publicFiles, connections, onUpload, onPatch, onGenerate,
  generating = false, onOpenLibrary, activeLibrary }) {
  const inputRef = useRef(null);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const settings = { ...defaultSettings, ...(node.clipSettings || {}) };
  const inputNode = withConnectedInputs(node, connections.items);
  const draft = draftFromNode(inputNode, settings);
  const prompt = node.content === '新建剪辑节点' ? '' : node.content || '';
  const updateSettings = changes => onPatch(node.id, current => ({
    clipSettings:{ ...defaultSettings, ...(current.clipSettings || {}), ...changes }, generatedPreview:undefined
  }));
  const choosePreset = item => {
    onPatch(node.id, { content:item.text, promptMentions:[], generatedPreview:undefined });
    setPresetsOpen(false);
    requestAnimationFrame(() => inputRef.current?.focus({ preventScroll:true }));
  };

  return <section className="canvas-node-prompt canvas-clip-prompt" aria-label="剪辑创作面板" data-camera-ignore=""
    onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <div className="canvas-compose-top">
      <NodeReferences node={{ ...node, kind:'剪辑' }} connectedItems={connections.items} projectId={projectId} projects={projects}
        publicFiles={publicFiles} previewItems={assets} onUpload={onUpload} showChips={false}
        onChange={references => onPatch(node.id, { references, generatedPreview:undefined })}
        onOpenLibrary={onOpenLibrary} activeLibrary={activeLibrary} />
      <div className="canvas-clip-presets">
        <button type="button" className="canvas-clip-preset-trigger" aria-expanded={presetsOpen}
          onClick={() => setPresetsOpen(open => !open)}>预设提示词<ChevronDown size={13} aria-hidden="true" /></button>
        {presetsOpen && <div className="canvas-clip-preset-menu" role="group" aria-label="预设提示词">
          {globalThis.IMCanvasClipPresets.map(item => <button type="button" key={item.name} onClick={() => choosePreset(item)}>
            <strong>{item.name}</strong><span>{item.text}</span>
          </button>)}
        </div>}
      </div>
    </div>
    <div className="canvas-node-prompt-input">
    <ConnectedPreviews {...connections} inputRef={inputRef} />
    <NodeReferenceChips node={node} connectedItems={connections.items} previewItems={assets} publicFiles={publicFiles}
      onChange={references => onPatch(node.id, { references, generatedPreview:undefined })} />
    <AssetMentionInput inputRef={inputRef} assets={assets} rows={3} className="canvas-clip-prompt-field"
      clickExample={!node.locked && promptExamples.剪辑} aria-label="剪辑提示词" placeholder="描述想剪成什么效果…" value={prompt} mentions={node.promptMentions}
      onChange={(content, promptMentions) => onPatch(node.id, { content, promptMentions, generatedPreview:undefined })} />
    </div>
    <div className="canvas-compose-footer">
      <div className="canvas-clip-settings">
        <label className="canvas-clip-setting"><Scissors size={14} aria-hidden="true" />
          <select aria-label="剪辑模式" value={settings.mode} onChange={event => updateSettings({ mode:event.target.value })}>
            <option>默认模式</option><option>节奏卡点</option><option>口播精剪</option>
          </select><ChevronDown size={12} aria-hidden="true" />
        </label>
        <label className="canvas-clip-setting canvas-clip-output-setting">
          <select aria-label="画面比例和时长" value={settings.output} onChange={event => updateSettings({ output:event.target.value })}>
            <ClipOutputOptions settings={settings} />
          </select><ChevronDown size={12} aria-hidden="true" />
        </label>
      </div>
      <div className="canvas-compose-actions">
        <NodeSendButton kind="剪辑" credits={draft?.estimatedCredits || 0} generating={generating}
          onClick={() => draft && onGenerate(node.id, draft)} disabledHint="请描述剪辑效果或添加参考素材" />
      </div>
    </div>
  </section>;
}

const fullTime = seconds => {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return [Math.floor(safe / 3600), Math.floor(safe / 60) % 60, Math.floor(safe) % 60].map(value => String(value).padStart(2,'0')).join(':');
};

export function ClipStudio({ node, projectId, assets = [], connections, onUpload, onPatch, onGenerate, onClose, onNotify }) {
  const importRef = useRef(null), videoImportRef = useRef(null), playerRef = useRef(null), timelineRef = useRef(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [layout, setLayout] = useState('grid');
  const [selectedKey, setSelectedKey] = useState('');
  const [selectedClipId, setSelectedClipId] = useState('');
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [playerTime, setPlayerTime] = useState(0);
  const [playerDuration, setPlayerDuration] = useState(0);
  const [timelineZoom, setTimelineZoom] = useState(100);
  const [saved, setSaved] = useState(true);
  const [importing, setImporting] = useState(false);
  const [timelineHistory, setTimelineHistory] = useState({ past:[], future:[] });
  const [fps, setFps] = useState(node.clipTimeline?.fps || 25);
  const settings = { ...defaultSettings, ...(node.clipSettings || {}) };
  const output = clipOutput(settings);
  const references = [...(node.references || []), ...clipTimelineRefs(node)];
  const refAssets = references.filter(isClipMedia).map(ref => resolveClipReference(ref, assets));
  const usableAssets = [...assets.filter(item => ['image','video','audio'].includes(item.type)),
    ...(connections?.items || []).filter(item => ['image','video','audio'].includes(item.type)), ...refAssets]
    .filter(item => item?.id && ['image','video','audio'].includes(item.type))
    .reduce((unique, item) => unique.some(existing => mediaKey(existing) === mediaKey(item)) ? unique : [...unique, item], []);
  const visibleAssets = usableAssets.filter(item => (filter === 'all' || item.type === filter) &&
    (!search.trim() || item.name.toLowerCase().includes(search.trim().toLowerCase())));
  const timelineItems = node.clipTimeline?.items || [];
  const mediaByKey = new Map(usableAssets.map(item => [mediaKey(item), item]));
  const resolvedTimeline = timelineItems.map(clip => ({ ...clip, item:mediaByKey.get(clip.key) }));
  const activeItem = mediaByKey.get(selectedKey) || resolvedTimeline.find(clip => clip.item)?.item;
  const markers = node.clipTimeline?.markers || [];
  const timelineSeconds = Math.max(10, resolvedTimeline.reduce((total, clip) => total + (clip.duration || 5), 0), playerDuration || 0);
  const dirty = !saved;

  const patchClip = changes => {
    setSaved(false);
    onPatch(node.id, current => ({ ...changes, clipTimeline:changes.clipTimeline ? changes.clipTimeline : current.clipTimeline }));
  };
  const patchTimeline = changes => {
    setSaved(false);
    setTimelineHistory(history => ({ past:[...history.past.slice(-19), node.clipTimeline || {}], future:[] }));
    onPatch(node.id, current => ({ clipTimeline:{ ...(current.clipTimeline || {}), ...changes } }));
  };
  const restoreTimeline = direction => {
    const stack = timelineHistory[direction];
    if (!stack.length) return;
    const restored = stack[stack.length - 1];
    const opposite = direction === 'past' ? 'future' : 'past';
    setTimelineHistory(history => ({ ...history, [direction]:stack.slice(0,-1), [opposite]:[node.clipTimeline || {}, ...history[opposite]] }));
    onPatch(node.id, { clipTimeline:restored });
    setSaved(false);
  };
  const addToTimeline = item => {
    if (!item) return;
    const key = mediaKey(item);
    const existing = timelineItems.find(clip => clip.key === key);
    const clip = existing || makeTimelineClip(item);
    patchTimeline({ items:existing ? timelineItems : [...timelineItems, clip] });
    setSelectedKey(key);
    setSelectedClipId(clip.clipId || clip.key);
    setPlayerTime(0);
  };
  const splitSelectedClip = () => {
    const index = timelineItems.findIndex(clip => (clip.clipId || clip.key) === selectedClipId);
    if (index < 0) { onNotify('请先选择一个时间轴片段'); return; }
    const clip = timelineItems[index], duration = clip.duration || 5, splitAt = Math.max(.25, duration / 2);
    const id = () => globalThis.crypto?.randomUUID?.() || String(Date.now() + Math.random());
    const parts = [
      { ...clip, clipId:id(), name:clip.name + ' · 1', duration:splitAt },
      { ...clip, clipId:id(), name:clip.name + ' · 2', duration:duration - splitAt, offset:(clip.offset || 0) + splitAt },
    ];
    patchTimeline({ items:[...timelineItems.slice(0,index), ...parts, ...timelineItems.slice(index+1)] });
    setSelectedClipId(parts[1].clipId);
  };
  const addMarker = () => patchTimeline({ markers:[...markers, { id:globalThis.crypto?.randomUUID?.() || String(Date.now()), time:playerTime, label:'标记 ' + (markers.length + 1) }] });
  const importFiles = async (fileList, videosOnly = false, addImportedToTimeline = false) => {
    const files = Array.from(fileList || []).filter(file => /^(image|video|audio)\//u.test(file.type) && (!videosOnly || file.type.startsWith('video/')));
    if (!files.length) return;
    setImporting(true);
    const ids = await onUpload(files);
    setImporting(false);
    if (!ids) return;
    const addedRefs = files.map((file, index) => ({ source:'project', projectId, id:ids[index], type:mediaType(file), name:file.name }));
    const importedClips = addedRefs.map(makeTimelineClip);
    onPatch(node.id, current => {
      const currentRefs = current.references || [];
      const known = new Set(currentRefs.map(mediaKey));
      const next = { references:[...currentRefs, ...addedRefs.filter(ref => !known.has(mediaKey(ref)))], generatedPreview:undefined };
      if (addImportedToTimeline) {
        const currentClips = current.clipTimeline?.items || [];
        const clipKeys = new Set(currentClips.map(item => item.key));
        const nextClips = importedClips.filter(clip => !clipKeys.has(clip.key));
        next.clipTimeline = { ...(current.clipTimeline || {}), items:[...currentClips, ...nextClips] };
      }
      return next;
    });
    setSaved(false);
    setFilter(videosOnly ? 'video' : 'all');
    setSelectedKey(mediaKey(addedRefs[0]));
    if (addImportedToTimeline) setSelectedClipId(importedClips[0]?.clipId || '');
    onNotify(files.length === 1 ? '素材已添加到剪辑台' : `已添加 ${files.length} 个素材`);
  };
  const seekTo = (event, time) => {
    if (typeof time === 'number') setPlayerTime(time);
    else if (timelineRef.current) {
      const rect = timelineRef.current.getBoundingClientRect();
      setPlayerTime(Math.max(0, Math.min(timelineSeconds, (event.clientX - rect.left) / rect.width * timelineSeconds)));
    }
    const media = playerRef.current?.querySelector('video, audio');
    if (media && Number.isFinite(media.duration)) {
      const rect = timelineRef.current?.getBoundingClientRect();
      const nextTime = typeof time === 'number' ? time : rect ? (event.clientX - rect.left) / rect.width * timelineSeconds : 0;
      media.currentTime = Math.max(0, Math.min(media.duration, nextTime));
    }
  };
  const togglePlayback = () => {
    const video = playerRef.current?.querySelector('video, audio');
    if (video) {
      if (video.paused) video.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
      else { video.pause(); setPlaying(false); }
    } else setPlaying(value => !value);
  };
  const saveProject = () => {
    onPatch(node.id, current => ({ clipTimeline:{ ...(current.clipTimeline || {}), fps, savedAt:Date.now() } }));
    setSaved(true);
    onNotify('剪辑工程已保存');
  };
  const exportVideo = () => {
    const draft = draftFromNode(withConnectedInputs(node, connections?.items || []), settings);
    if (!draft) { onNotify('请先添加素材或描述剪辑效果'); return; }
    onGenerate(node.id, draft);
  };

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); onClose(); return; }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault(); event.stopImmediatePropagation(); saveProject(); return;
      }
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName) || event.target?.isContentEditable) return;
      if (event.code === 'Space') { event.preventDefault(); event.stopImmediatePropagation(); togglePlayback(); }
      if (event.key.toLowerCase() === 'm') { event.preventDefault(); event.stopImmediatePropagation(); addMarker(); }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', handleKey, true); };
  });
  useEffect(() => { if (!selectedKey && activeItem) setSelectedKey(mediaKey(activeItem)); }, [selectedKey, activeItem]);
  useEffect(() => { if (!selectedClipId && timelineItems.length) setSelectedClipId(timelineItems[0].clipId || timelineItems[0].key); }, [selectedClipId, timelineItems]);
  useEffect(() => {
    const media = playerRef.current?.querySelector('video, audio');
    if (!media) { setPlaying(false); setPlayerDuration(0); return undefined; }
    const sync = () => { setPlayerTime(media.currentTime || 0); setPlayerDuration(Number.isFinite(media.duration) ? media.duration : 0); };
    const onPlay = () => setPlaying(true), onPause = () => setPlaying(false);
    media.addEventListener('timeupdate', sync);
    media.addEventListener('loadedmetadata', sync);
    media.addEventListener('durationchange', sync);
    media.addEventListener('play', onPlay);
    media.addEventListener('pause', onPause);
    media.muted = muted;
    sync();
    return () => {
      media.removeEventListener('timeupdate', sync);
      media.removeEventListener('loadedmetadata', sync);
      media.removeEventListener('durationchange', sync);
      media.removeEventListener('play', onPlay);
      media.removeEventListener('pause', onPause);
    };
  }, [selectedKey, activeItem?.src, activeItem?.blob, activeItem?.id]);

  return <main className="canvas-clip-studio" role="dialog" aria-modal="true" aria-label="剪辑台" data-theme="light">
    <header className="canvas-clip-studio-header">
      <div className="canvas-clip-studio-brand">
        <button type="button" className="canvas-clip-back" onClick={onClose}><ArrowLeft size={19} />返回画布</button>
        <span className="canvas-clip-studio-divider" />
        <strong>{node.title || '剪辑台'}</strong>
        <span className={'canvas-clip-save-state' + (dirty ? ' is-dirty' : '')}>{dirty ? '未保存' : <><Check size={13} />已保存</>}</span>
      </div>
      <div className="canvas-clip-studio-actions">
        <button type="button" className="canvas-clip-studio-button" onClick={() => videoImportRef.current?.click()}><Plus size={16} />添加视频</button>
        <button type="button" className="canvas-clip-studio-button" onClick={() => importRef.current?.click()}><Upload size={16} />本机导入</button>
        <button type="button" className="canvas-clip-studio-button" onClick={saveProject}><FolderOpen size={16} />保存工程</button>
        <button type="button" className="canvas-clip-export" onClick={exportVideo}><Film size={16} />导出成片</button>
        <input ref={videoImportRef} type="file" accept="video/*" multiple hidden onChange={event => { importFiles(event.target.files, true); event.target.value=''; }} />
        <input ref={importRef} type="file" accept="video/*,audio/*,image/*" multiple hidden onChange={event => { importFiles(event.target.files); event.target.value=''; }} />
      </div>
    </header>
    <div className="canvas-clip-studio-meta"><strong>剪辑工作区</strong><span>{output.ratio} · {output.duration}s</span><span>·</span><span>{fps} 帧/秒</span></div>
    <div className="canvas-clip-studio-main">
      <aside className="canvas-clip-media-panel">
        <div className="canvas-clip-panel-title"><button type="button" aria-label="收起媒体面板"><ChevronDown size={15} /></button><strong>媒体</strong><span>{usableAssets.length}</span></div>
        <div className="canvas-clip-media-tools">
          <button type="button" className="canvas-clip-folder-button" aria-label="本机导入" onClick={() => importRef.current?.click()}><FolderOpen size={17} /></button>
          <div className="canvas-clip-search"><Search size={15} /><input aria-label="搜索媒体" placeholder="搜索媒体" value={search} onChange={event => setSearch(event.target.value)} /></div>
          <div className="canvas-clip-filter-row">
            {[['all','全部'],['video','视频'],['image','图片'],['audio','音频']].map(([key,label]) => <button type="button" key={key}
              className={filter === key ? 'is-active' : ''} onClick={() => setFilter(key)}>{label}</button>)}
          </div>
          <div className="canvas-clip-media-layout"><span>项目素材</span><div>
            <button type="button" aria-label="网格视图" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')}><Grid2X2 size={15} /></button>
            <button type="button" aria-label="列表视图" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><List size={16} /></button>
          </div></div>
        </div>
        <div className={'canvas-clip-media-list is-' + layout} onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
          onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); importFiles(event.dataTransfer.files); } }}>
          {visibleAssets.map(item => <button type="button" key={mediaKey(item)} className={'canvas-clip-media-item' + (selectedKey === mediaKey(item) ? ' is-selected' : '')}
            draggable="true" onDragStart={event => event.dataTransfer.setData('text/im-clip-media', mediaKey(item))} onClick={() => setSelectedKey(mediaKey(item))}>
            <span className="canvas-clip-media-thumb"><ConnectedThumbnail item={item} compact /></span>
            <span className="canvas-clip-media-name">{item.name}</span><span className="canvas-clip-media-type">{item.type === 'video' ? '视频' : item.type === 'image' ? '图片' : '音频'}</span>
            <span role="presentation" className="canvas-clip-add-item" onClick={event => { event.stopPropagation(); addToTimeline(item); }}><Plus size={14} /></span>
          </button>)}
          {!visibleAssets.length && <div className="canvas-clip-no-media"><div><Upload size={25} /></div><strong>{importing ? '正在导入…' : '暂无媒体'}</strong><span>将文件拖到此处，或导入添加媒体。</span>
            <button type="button" onClick={() => importRef.current?.click()}>导入媒体</button></div>}
        </div>
      </aside>
      <section className="canvas-clip-center">
        <div className="canvas-clip-preview-workspace"><div className="canvas-clip-player-frame" ref={playerRef} style={{ '--clip-frame-ratio':output.width / output.height }}>
          {activeItem ? <ConnectedMediaPreview item={activeItem} fullSize /> : <div className="canvas-clip-player-empty"><Film size={34} /><strong>时间线上还没有内容</strong><span>导入媒体，将片段拖到时间线，然后按空格键预览。</span></div>}
          {activeItem && activeItem.type === 'video' && <span className="canvas-clip-player-aspect">{output.ratio}</span>}
        </div></div>
        <div className="canvas-clip-player-controls">
          <div className="canvas-clip-time-readout"><strong>{fullTime(playerTime)}</strong><span>/</span><span>{fullTime(playerDuration || (timelineItems.length ? timelineSeconds : 0))}</span></div>
          <div className="canvas-clip-player-buttons">
            <button type="button" aria-label="回到开始" onClick={() => { seekTo(null, 0); const media=playerRef.current?.querySelector('video,audio'); if(media) media.currentTime=0; }}><SkipBack size={17} /></button>
            <button type="button" aria-label="上一帧" onClick={() => { const media=playerRef.current?.querySelector('video,audio'); if(media) media.currentTime=Math.max(0,media.currentTime-1/(Number(fps)||25)); }}><SkipBack size={16} /></button>
            <button type="button" className="is-play" disabled={!activeItem || activeItem.type === 'image'} aria-label={playing ? '暂停' : '播放'} onClick={togglePlayback}>{playing ? <Pause size={18} fill="currentColor" stroke="none" /> : <Play size={18} fill="currentColor" stroke="none" />}</button>
            <button type="button" aria-label="下一帧" onClick={() => { const media=playerRef.current?.querySelector('video,audio'); if(media) media.currentTime=Math.min(media.duration,media.currentTime+1/(Number(fps)||25)); }}><SkipForward size={16} /></button>
            <button type="button" aria-label={muted ? '取消静音' : '静音'} onClick={() => { setMuted(value => !value); const media=playerRef.current?.querySelector('video,audio'); if(media) media.muted=!media.muted; }}><Volume2 size={17} />{muted && <i />}</button>
            <span className="canvas-clip-control-divider" />
            <button type="button" aria-label="添加标记" title="添加标记（M）" onClick={addMarker}><span className="canvas-clip-marker-flag">◆</span></button>
          </div>
          <button type="button" className="canvas-clip-auto-zoom"><ZoomIn size={15} />自动</button>
        </div>
      </section>
      <aside className="canvas-clip-properties">
        <div className="canvas-clip-panel-title"><button type="button" aria-label="属性选项"><ChevronDown size={15} /></button><Settings2 size={16} /><strong>属性</strong><button className="canvas-clip-collapse-chevron" type="button" aria-label="收起属性"><ChevronDown size={15} /></button></div>
        <section className="canvas-clip-property-section"><h3><ChevronDown size={14} /><ImageIcon size={15} />画布</h3>
          <div className="canvas-clip-dimensions"><label><span>W</span><strong>{output.width}</strong><i>px</i></label><span>↔</span><label><span>H</span><strong>{output.height}</strong><i>px</i></label></div>
          <label className="canvas-clip-property-select"><span>画面比例</span><select value={settings.output} onChange={event => { onPatch(node.id, current => ({ clipSettings:{ ...current.clipSettings, output:event.target.value } })); setSaved(false); }}>
            <ClipOutputOptions settings={settings} />
          </select></label>
          <label className="canvas-clip-property-select"><span>帧率</span><select value={fps} onChange={event => { setFps(Number(event.target.value)); patchTimeline({ fps:Number(event.target.value) }); }}><option value="24">24 fps</option><option value="25">25 fps</option><option value="30">30 fps</option><option value="60">60 fps</option></select></label>
          <button type="button" className="canvas-clip-property-action" onClick={() => { setFps(25); onPatch(node.id, current => ({ clipSettings:{ ...current.clipSettings, output:'landscape' }, clipTimeline:{ ...(current.clipTimeline || {}), fps:25 } })); setSaved(false); }}><Settings2 size={15} />重置画布</button>
        </section>
        <section className="canvas-clip-property-section"><h3><ChevronDown size={14} /><Film size={15} />时长</h3>
          <div className="canvas-clip-property-value"><span>时长</span><strong>{fullTime(timelineItems.reduce((total,item) => total + (item.duration || 5),0))}</strong></div>
          <div className="canvas-clip-property-value"><span>帧率</span><strong>{fps} fps</strong></div>
          <div className="canvas-clip-property-value"><span>总帧数</span><strong>{Math.round(timelineItems.reduce((total,item) => total + (item.duration || 5),0) * fps)} fr</strong></div>
        </section>
        <section className="canvas-clip-property-section is-markers"><h3><ChevronDown size={14} /><span className="canvas-clip-marker-flag">◆</span>标记<button type="button" onClick={addMarker}><Plus size={14} />添加</button></h3>
          {markers.length ? markers.map(marker => <div className="canvas-clip-marker-row" key={marker.id}><button type="button" onClick={() => seekTo(null, marker.time)}><span className="canvas-clip-marker-flag">◆</span><span>{marker.label}</span><time>{fullTime(marker.time)}</time></button>
            <button type="button" aria-label="删除标记" onClick={() => patchTimeline({ markers:markers.filter(item => item.id !== marker.id) })}><X size={13} /></button></div>) : <div className="canvas-clip-empty-markers"><strong>暂无标记</strong><span>按 M 在播放头处添加标记</span></div>}
        </section>
      </aside>
    </div>
    <section className="canvas-clip-timeline-panel">
      <div className="canvas-clip-edit-toolbar"><div className="canvas-clip-tool-title"><Film size={16} />时间轴</div>
        <button type="button" className="is-active" title="选择工具"><span>↖</span></button><button type="button" title="分割片段" onClick={splitSelectedClip}><Scissors size={16} /></button>
        <button type="button" title="添加标记" onClick={addMarker}><span className="canvas-clip-marker-flag">◆</span></button><span className="canvas-clip-toolbar-divider" />
        <button type="button" title="撤销" disabled={!timelineHistory.past.length} onClick={() => restoreTimeline('past')}>↶</button><button type="button" title="重做" disabled={!timelineHistory.future.length} onClick={() => restoreTimeline('future')}>↷</button>
        <div className="canvas-clip-timeline-zoom"><button type="button" aria-label="缩小时间轴" onClick={() => setTimelineZoom(value => Math.max(50,value-10))}><ZoomOut size={15} /></button><input type="range" min="50" max="180" value={timelineZoom} aria-label="时间轴缩放" onChange={event => setTimelineZoom(Number(event.target.value))} /><button type="button" aria-label="放大时间轴" onClick={() => setTimelineZoom(value => Math.min(180,value+10))}><ZoomIn size={15} /></button><button type="button" aria-label="适配时间轴" onClick={() => setTimelineZoom(100)}><Maximize2 size={15} /></button></div>
        <button type="button" className="canvas-clip-more" aria-label="更多时间轴操作"><MoreHorizontal size={18} /></button>
      </div>
      <div className="canvas-clip-track-tabs"><span><Film size={14} />主时间线</span><button type="button" title="添加轨道" onClick={() => onNotify('已显示视频和音频轨道')}><Plus size={16} /></button></div>
      <div className="canvas-clip-timeline-content">
        <div className="canvas-clip-track-labels"><div className="canvas-clip-track-label-actions"><button type="button" aria-label="增加轨道高度">▤</button><button type="button" aria-label="添加轨道" onClick={() => onNotify('当前轨道已准备就绪')}><Plus size={16} /></button></div>
          {['V1','A1'].map((track,index) => <div className="canvas-clip-track-label" key={track}><div className="canvas-clip-track-icons"><span>⠿</span><button type="button" aria-label="切换轨道" className="is-on">◉</button><button type="button" aria-label="锁定轨道">♙</button><button type="button" aria-label="链接轨道">↔</button><button type="button" aria-label="静音轨道">⌁</button></div><strong>{track}</strong><span>{resolvedTimeline.filter(clip => index === 1 ? clip.type==='audio' : clip.type!=='audio').length} 个剪辑</span></div>)}
        </div>
        <div className="canvas-clip-track-scroll" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if(event.dataTransfer.files.length){importFiles(event.dataTransfer.files,false,true);return;} const key=event.dataTransfer.getData('text/im-clip-media'); const item=usableAssets.find(media => mediaKey(media)===key); if(item) addToTimeline(item); }}>
          <div className="canvas-clip-track-canvas" ref={timelineRef} style={{width:timelineZoom + '%'}} onClick={event => seekTo(event)}>
          <div className="canvas-clip-time-ruler">{Array.from({length:Math.ceil(timelineSeconds/2)+1},(_,i)=><span key={i}>{fullTime(i*2)}</span>)}</div>
          {markers.map(marker => <span className="canvas-clip-marker-line" key={marker.id} style={{left:`${marker.time/timelineSeconds*100}%`}} title={marker.label} />)}
          <span className="canvas-clip-playhead" style={{left:`${Math.min(100,playerTime/timelineSeconds*100)}%`}} />
          {['video','audio'].map(type => <div className={'canvas-clip-track-lane is-'+type} key={type} onClick={event => { if(!event.target.closest('.canvas-clip-timeline-clip')) seekTo(event); }}>
            {resolvedTimeline.filter(clip => type==='audio' ? clip.type==='audio' : clip.type!=='audio').map((clip,index) => <div role="button" tabIndex="0" key={clip.clipId || clip.key} className={'canvas-clip-timeline-clip'+(selectedClipId===(clip.clipId || clip.key)?' is-selected':'')} style={{left:`${index*22}%`,width:`${Math.min(36,Math.max(15,clip.duration*2.5))}%`}} title={clip.name} onClick={event => { event.stopPropagation(); setSelectedKey(clip.key); setSelectedClipId(clip.clipId || clip.key); }} onKeyDown={event => { if(event.key==='Enter'||event.key===' '){event.preventDefault();setSelectedKey(clip.key);setSelectedClipId(clip.clipId || clip.key);} }}>
              <span>{clip.item?.type==='image' && clip.item.src ? <img src={clip.item.src} alt="" /> : clip.item?.poster ? <img src={clip.item.poster} alt="" /> : type==='audio' ? <Music2 size={14} /> : <Video size={14} />}</span><strong>{clip.name}</strong>
              <button type="button" className="canvas-clip-remove-segment" aria-label="移除片段" onClick={event => { event.stopPropagation(); patchTimeline({items:timelineItems.filter(item => (item.clipId || item.key)!==(clip.clipId || clip.key))}); if(selectedClipId===(clip.clipId || clip.key)) setSelectedClipId(''); }}><X size={12} /></button>
            </div>)}
            {type==='video' && !resolvedTimeline.some(clip => clip.type!=='audio') && <span className="canvas-clip-lane-empty">将媒体拖到这里开始编辑</span>}
          </div>)}
          </div>
        </div>
      </div>
    </section>
  </main>;
}
