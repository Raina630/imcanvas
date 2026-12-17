import React, { useEffect, useRef, useState } from 'react';
import { Film, Maximize, Pause, Play, RefreshCw, Volume2, VolumeX, X } from 'lucide-react';
import { toggleVideoFullscreen } from './im-canvas-video-fullscreen.js';
import { mixcutPreviewTitles, mixcutPreviewTitleSizes, mixcutPreviewCaptions, mixcutPreviewCaptionAt } from './im-canvas-mixcut-preview-layout.js';

export const materialTime = value => {
  const seconds = Math.max(0, Math.round(Number(value) || 0));
  return Math.floor(seconds / 60).toString().padStart(2, '0') + ':' + (seconds % 60).toString().padStart(2, '0');
};
export const materialSection = (index, length) => index === 0 ? 0 : index === length - 1 ? 2 : 1;

export function MixcutMaterialCard({ asset, index, selected, disabled, onSelect, onRemove, draggableDisabled = false,
  onDragStart, onDragOver, onDrop, onDragEnd, onMove, reorderHintId, dragging = false, dropPosition, selectLabel }) {
  const video = useRef(null);
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(0);
  const name = asset.name || '素材 ' + (index + 1);
  const canReorder = !disabled && !draggableDisabled;
  const canDrag = canReorder && Boolean(onDragStart);
  const move = event => {
    if (!canReorder || !onMove || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    onMove(event.key === 'ArrowLeft' ? -1 : 1);
  };
  return <article className="mixcut-material-card oral-collection-item" data-selected={selected} data-material-id={asset.assetId}
    data-dragging={canDrag && dragging} data-drop-position={canDrag && ['before', 'after'].includes(dropPosition) ? dropPosition : undefined}
    draggable={canDrag} onDragStart={canReorder ? onDragStart : undefined}
    onDragOver={canReorder ? onDragOver : undefined} onDrop={canReorder ? onDrop : undefined} onDragEnd={canReorder ? onDragEnd : undefined}>
    <button type="button" className="mixcut-material-select nbr-asset-card" aria-label={selectLabel || '使用视频素材：' + name} aria-pressed={selected}
      aria-description={'第 ' + (index + 1) + ' 段视频'}
      aria-describedby={canReorder ? reorderHintId : undefined} aria-keyshortcuts={canReorder && onMove ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined}
      disabled={disabled || !asset.src} onClick={onSelect} onKeyDown={move} title={name}>
      <span className="nbr-thumbnail">
      <video ref={video} src={asset.src} poster={asset.poster} preload="metadata" muted playsInline aria-label={name}
        onLoadedMetadata={event => { const element = event.currentTarget; if (Number.isFinite(element.duration)) setDuration(element.duration); if (element.paused && element.currentTime === 0) element.currentTime = Math.min(.1, element.duration / 2); }}
        onPlay={event => event.currentTarget.pause()} onError={() => setFailed(true)} />
      <span className="mixcut-material-duration">{materialTime(asset.duration || duration)}</span>
      <span className="mixcut-material-order" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      {failed && <span className="mixcut-material-failed"><Film size={24} aria-hidden="true" /><span>视频读取失败</span></span>}
      </span><strong>{name}</strong>
    </button>
    {onRemove && <div className="mixcut-material-video-actions"><button type="button" className="oral-asset-remove" disabled={disabled} aria-label={'移除视频素材：' + name} title="移除素材" onClick={onRemove}><X size={14} aria-hidden="true" /></button></div>}
  </article>;
}

export function MixcutSequencePreview({ shots = [], materials = [], activeShotId, presentation, templateId, template }) {
  const video = useRef(null), container = useRef(null), playbackKey = useRef('');
  const [playing, setPlaying] = useState(false), [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false), [message, setMessage] = useState('');
  const clips = shots.map((shot, index) => {
    const material = materials.find(item => item.shotId === (shot.shotId || shot.id));
    if (!material?.src) return null;
    return { ...material, shot, section: materialSection(index, shots.length),
      duration: Math.min(Number(material.shotDuration || shot.duration || material.duration) || 0, Number(material.duration) || Infinity) };
  }).filter(Boolean);
  const currentIndex = Math.max(0, clips.findIndex(item => item.shotId === activeShotId));
  const clip = clips[currentIndex], key = clip ? clip.shotId + ':' + clip.assetId + ':' + clip.src + ':' + clip.duration : '';
  const clipMuted = playbackKey.current === key ? muted : true;
  const displayTitles = mixcutPreviewTitles(presentation.titles);
  const titleSizes = mixcutPreviewTitleSizes(displayTitles);
  const captions = mixcutPreviewCaptions(clip?.shot.narration || clip?.shot.subtitle || '');
  const [caption, setCaption] = useState({ key:'', index:0 });
  const captionIndex = caption.key === key ? caption.index : 0;
  useEffect(() => {
    const player = video.current;
    let cancelled = false;
    playbackKey.current = key;
    setFailed(false); setMessage(''); setMuted(true); setPlaying(false); setCaption({ key, index:0 });
    if (!player) return;
    player.muted = true;
    player.currentTime = 0;
    const failedPreview = () => {
      if (!cancelled) { setPlaying(false); setMessage('自动预览暂不可用，点击播放重试。'); }
    };
    try { Promise.resolve(player.play()).catch(failedPreview); }
    catch { failedPreview(); }
    return () => { cancelled = true; player.pause(); };
  }, [key]);
  const play = async () => {
    if (!video.current) return;
    setMessage('');
    if (playing) { video.current.pause(); return; }
    if (failed) { setFailed(false); video.current.load(); }
    if (video.current.currentTime >= clip.duration - .05) video.current.currentTime = 0;
    try { await video.current.play(); }
    catch { setPlaying(false); setMessage('视频暂时无法播放，请重试。'); }
  };
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement === container.current) await document.exitFullscreen();
      else if (container.current?.requestFullscreen) await container.current.requestFullscreen();
      else await toggleVideoFullscreen(video.current);
    } catch { setMessage('当前浏览器暂不支持全屏预览。'); }
  };
  return <section className="mixcut-panel mixcut-preview-panel" aria-label="视频组合效果预览">
    <header className="mixcut-panel-heading"><div><h3>效果预览</h3></div><div className="mixcut-preview-tools">
      <button type="button" className="dc-secondary" aria-label="全屏效果预览" disabled={!clip} onClick={fullscreen}><Maximize size={14} />全屏</button>
    </div></header>
    <div className="mixcut-effect-preview" ref={container}>
      <div className={'mixcut-player mixcut-sequence-player ' + (playing ? 'is-playing' : '')} data-template={templateId}>
        {clip ? <video key={key} ref={video} src={clip.src} preload="auto" autoPlay playsInline muted={clipMuted} loop aria-label="已选视频组合预览"
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onTimeUpdate={event => {
            const player = event.currentTarget;
            if (clip.duration > 0 && player.currentTime >= clip.duration) player.currentTime = 0;
            const index = mixcutPreviewCaptionAt(captions, player.currentTime, clip.duration);
            setCaption(previous => previous.key === key && previous.index === index ? previous : { key, index });
          }}
          onError={() => { setPlaying(false); setFailed(true); }} />
          : <div className="mixcut-preview-empty"><Film size={34} aria-hidden="true" /><strong>暂无可预览视频</strong><span>匹配或上传视频素材后在这里预览</span></div>}
        {clip && <><div className="mixcut-preview-frame" aria-hidden="true">{['top','bottom'].map(side => <span key={side} className={'mixcut-frame-' + side}
          style={template?.kind === 'mixcut-template' ? { backgroundImage:`url("${template.src}")`, backgroundSize:'100% 300%', backgroundPosition:side, backgroundRepeat:'no-repeat' } : undefined} />)}</div><div className="mixcut-safe-area"><span>安全区域</span></div>
          <div className={'mixcut-preview-titles mixcut-text-style-' + templateId} aria-label="固定花字预览">
            {displayTitles.map((title, index) => title?.trim() && <span key={index} data-level={index + 1}
              style={{ fontSize:titleSizes[index] + 'cqw' }}>{title}</span>)}
          </div>
          <div className="mixcut-preview-subtitle" aria-label="当前旁白字幕">{captions[captionIndex]?.text || ''}</div>
          <div className="mixcut-preview-notes"><span>{presentation.notes.left}</span><span>{presentation.notes.right}</span></div>
          {presentation.guideArrow && <span className="mixcut-guide-arrow">↓</span>}
          <button type="button" className="mixcut-sequence-play" aria-label={failed ? '重试视频组合预览' : playing ? '暂停视频组合' : '播放视频组合'} onClick={play}>
            {failed ? <RefreshCw size={25} /> : playing ? <Pause size={25} fill="currentColor" stroke="none" /> : <Play size={25} fill="currentColor" stroke="none" />}</button>
          <button type="button" className="mixcut-preview-mute" aria-label={clipMuted ? '开启视频原声' : '关闭视频原声'} aria-pressed={!clipMuted} onClick={() => setMuted(!clipMuted)}>{clipMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
          {failed && <span className="mixcut-preview-failure" role="status">视频读取失败，点击重试</span>}
        </>}
      </div>
    </div>
    {message && <p className="mixcut-preview-message" role="status">{message}</p>}
  </section>;
}
