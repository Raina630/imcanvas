import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, ChevronLeft, ChevronRight, Image, Pause, Play, SquarePlay, Upload } from 'lucide-react';
import { getPreviewFile } from './im-canvas-media-preview.js';
import { AudioNodeIcon, CanvasAudioPreview } from './im-canvas-audio-node.jsx';

const mediaKinds = { image: '图片', video: '视频', audio: '音频' };
const mediaIcons = { 图片: Image, 视频: SquarePlay };
const acceptByKind = { 图片: 'image/*', 视频: 'video/*', 音频: 'audio/*' };

export function mediaNodeKind(file) {
  return file.type === 'digital-human' ? '数字人' : mediaKinds[window.IMLibrary.fileType(file)] || '资源';
}

export function NodeMediaUpload({ kind, onFile, iconOnly = false, iconSrc = 'assets/image-node/upload.svg', disabled = false }) {
  const input = useRef(null);
  if (!acceptByKind[kind]) return null;
  return <>
    <button type="button" className="canvas-node-upload" title={'上传' + kind} aria-label={'上传' + kind}
      disabled={disabled} onClick={() => input.current?.click()}>{iconOnly ? <img src={iconSrc} alt="" /> : <><Upload size={15} aria-hidden="true" /><span>上传</span></>}</button>
    <input hidden type="file" ref={input} accept={acceptByKind[kind]} onChange={event => {
      const file = event.target.files[0];
      event.target.value = '';
      if (file) onFile(file);
    }} />
  </>;
}

// Project uploads outlive the library panel's temporary object URLs. Resolve a
// fresh URL from the stored record for the lifetime of this node.
function useStoredMedia(ref) {
  const source = ref?.source, id = ref?.id, projectId = ref?.projectId;
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!id || !['project', 'personal-person', 'public-person', 'night-batch'].includes(source)) return;
    let disposed = false;
    let url;
    async function load() {
      try {
        const record = await window.IMCanvasProjectFiles.resolveCanvasAsset({ source, id, projectId, name: ref.name, type: ref.type });
        if (disposed) return;
        if (!record?.src && record?.blob) url = URL.createObjectURL(record.blob);
        setResult({ source, projectId, id, src: record?.src || url || '', size:record?.blob?.size ?? record?.size, poster: record?.poster || ref.poster, name: record?.name });
      } catch {
        if (!disposed) setResult({ source, projectId, id, src: '' });
      }
    }
    load();
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [source, projectId, id, ref?.name, ref?.type, ref?.poster]);
  return result?.source === source && result?.projectId === projectId && result?.id === id ? result : null;
}

const stopPropagation = event => event.stopPropagation();

export function MediaNodeBody({ showInfo, node, publicFile, publicFiles, previewIndex, onPreviewIndexChange, mediaRef, canvasPreview = false, audioTrim, onVideoDimensions }) {
  const preview = node.generatedPreview;
  if (preview?.items?.length) {
    return <GeneratedMedia showInfo={showInfo} canvasPreview={canvasPreview} key={preview.revision} node={node} items={preview.items} publicFiles={publicFiles}
      previewIndex={previewIndex} onPreviewIndexChange={onPreviewIndexChange} mediaRef={mediaRef} audioTrim={audioTrim} onVideoDimensions={onVideoDimensions} />;
  }
  return <NodeMediaContent showInfo={showInfo} canvasPreview={canvasPreview} node={node} media={node.media} publicFile={publicFiles?.get(node.media?.id) || publicFile} mediaRef={mediaRef} audioTrim={audioTrim} onVideoDimensions={onVideoDimensions} />;
}

export function MediaNodeThumbnail({ node, publicFiles }) {
  if (!['图片', '视频', '数字人', '剪辑'].includes(node.kind)) return null;
  const displayNode = node.kind === '数字人' ? { ...node, kind: '图片' } : node.kind === '剪辑' ? { ...node, kind: '视频' } : node;
  const media = displayNode.generatedPreview?.items?.[0] || displayNode.media;
  return <NodeMediaContent node={displayNode} media={media} publicFile={publicFiles?.get(media?.id)}
    fallback={getPreviewFile(displayNode.kind, media?.fallbackId)} thumbnail />;
}

function GeneratedMedia({ showInfo, canvasPreview, node, items, publicFiles, previewIndex, onPreviewIndexChange, mediaRef, audioTrim, onVideoDimensions }) {
  const [localIndex, setLocalIndex] = useState(0);
  const index = Math.max(0, Math.min(previewIndex ?? localIndex, items.length - 1));
  const setIndex = onPreviewIndexChange ?? setLocalIndex;
  const media = items[index];
  return <div className="canvas-media-preview">
    <NodeMediaContent showInfo={showInfo} canvasPreview={canvasPreview} key={index} node={node} media={media} publicFile={publicFiles?.get(media.id)}
      fallback={getPreviewFile(node.kind, media.fallbackId)} generated mediaRef={mediaRef} audioTrim={audioTrim} onVideoDimensions={onVideoDimensions} />
    {items.length > 1 && <div className="canvas-media-preview-pages" role="group" aria-label="切换生成预览"
      data-camera-ignore="" onPointerDown={stopPropagation} onClick={stopPropagation} onDoubleClick={stopPropagation}
      onKeyDown={stopPropagation}>
      <button type="button" aria-label="上一个预览" title="上一个预览"
        onClick={() => setIndex((index + items.length - 1) % items.length)}><ChevronLeft size={14} aria-hidden="true" /></button>
      <span aria-live="polite">{index + 1} / {items.length}</span>
      <button type="button" aria-label="下一个预览" title="下一个预览"
        onClick={() => setIndex((index + 1) % items.length)}><ChevronRight size={14} aria-hidden="true" /></button>
    </div>}
  </div>;
}

function NodeMediaContent({ showInfo, canvasPreview = false, node, media: ref, publicFile, fallback, generated = false, thumbnail = false, mediaRef, audioTrim, onVideoDimensions }) {
  const uploaded = useStoredMedia(ref);
  const [failedSources, setFailedSources] = useState([]);
  const [dimensions, setDimensions] = useState(null);
  const file = ref?.source === 'public' ? publicFile
    : ref?.source === 'sample' ? window.IMCanvasProjectFiles.samples.find(sample => sample.id === ref.id)
    : ref?.source === 'demo' ? getPreviewFile(node.kind, ref.id)
    : uploaded;
  const displayed = file?.src && !failedSources.includes(file.src) ? file : fallback;
  const src = displayed?.src;
  const description = displayed?.name || ref?.name || node.title || node.kind;
  const name = generated ? '模拟' + node.kind + '预览：' + description : description;
  const Icon = mediaIcons[node.kind];
  const missing = ref && (!src || failedSources.includes(src));
  const mediaEvents = { onPointerDown: stopPropagation, onDoubleClick: stopPropagation, onKeyDown: stopPropagation };
  const onError = () => setFailedSources(previous => previous.includes(src) ? previous : [...previous, src]);

  if (thumbnail) {
    const preview = src && !missing && node.kind === '图片'
      ? <img src={src} alt="" loading="lazy" onError={onError} />
      : src && !missing && node.kind === '视频'
        ? displayed.poster
          ? <img src={displayed.poster} alt="" loading="lazy" onError={onError} />
          : <video src={src} muted playsInline preload="metadata" onError={onError} />
        : null;
    return <span className="canvas-node-list-thumbnail" aria-hidden="true">
      {preview || (node.kind === '视频' ? <img className="canvas-node-list-video-icon" src="assets/node-list/video.svg" alt="" />
        : <Image size={22} strokeWidth={1.6} />)}
      {node.kind === '视频' && preview && <span className="canvas-node-list-thumbnail-play"><img src="assets/node-list/play.svg" alt="" /></span>}
    </span>;
  }

  if (src && !missing && node.kind === '图片') {
    return <div className="canvas-media-preview"><img ref={mediaRef} data-download-name={description} className="canvas-node-image" src={src} alt={name}
      draggable={false} onError={onError} onLoad={event => {
        const {naturalWidth, naturalHeight} = event.currentTarget;
        setDimensions({src, text:naturalWidth + ' × ' + naturalHeight});
      }}/>
      {showInfo && dimensions?.src === src && <ImageInfo src={src} dimensions={dimensions.text} size={displayed.size}
        elapsed={generated ? node.generatedPreview.elapsedMs : undefined}/>}
    </div>;
  }
  if (src && !missing && node.kind === '视频') {
    const output = generated ? node.generatedPreview?.videoOutput : null;
    const muted = output?.sound === false;
    const watermark = output?.watermark === true;
    const onLoadedMetadata = event => {
      const { videoWidth, videoHeight } = event.currentTarget;
      if (videoWidth && videoHeight) onVideoDimensions?.(videoWidth, videoHeight);
    };
    if (canvasPreview) return <CanvasVideoPreview key={src} src={src} poster={displayed.poster} name={name} downloadName={description}
      onError={onError} mediaRef={mediaRef} muted={muted} watermark={watermark} onLoadedMetadata={onLoadedMetadata} />;
    const video = <video ref={mediaRef} data-download-name={description} className="canvas-node-video" src={src} poster={displayed.poster || undefined}
      controls playsInline muted={muted} preload="metadata" aria-label={name} onError={onError} {...mediaEvents} />;
    return watermark ? <div className="canvas-video-watermarked">{video}<span className="canvas-video-watermark">IM 画布</span></div> : video;
  }
  if (src && !missing && node.kind === '音频') {
    if (canvasPreview) return <CanvasAudioPreview key={src} src={src} name={name} downloadName={description}
      mediaRef={mediaRef} onError={onError} {...audioTrim} />;
    return <div className="canvas-node-audio">
      <div className="canvas-node-audio-name"><AudioLines size={20} aria-hidden="true" /><span title={name}>{name}</span></div>
      <audio ref={mediaRef} data-download-name={description} src={src} controls preload="metadata" aria-label={name} onError={onError} {...mediaEvents} />
    </div>;
  }
  const resolving = ref?.source === 'project' && !uploaded;
  if (node.kind === '音频') {
    const description = node.content && node.content !== '新建音频节点' ? node.content : undefined;
    return <div className="canvas-node-audio-empty" title={description}>
      {canvasPreview ? <AudioNodeIcon name="placeholder" /> : <AudioLines size={24} strokeWidth={1.65} role="img" aria-label="音频" aria-description={description} />}
      {missing && <span className="canvas-node-media-note">{resolving ? '正在读取素材…' : '素材暂不可用'}</span>}
    </div>;
  }
  return <div className="canvas-node-media-empty">
    {node.kind === '视频' && canvasPreview ? <img src="assets/video-node/placeholder.svg" alt="" />
      : node.kind === '图片' && canvasPreview
      ? <img className="canvas-image-placeholder" src="assets/image-node/placeholder.svg" alt="" />
      : Icon && <Icon className="canvas-node-media-icon" size={30} strokeWidth={1.5} aria-hidden="true" />}
    {missing && <span className="canvas-node-media-note">{resolving ? '正在读取素材…' : '素材暂不可用'}</span>}
  </div>;
}

function CanvasVideoPreview({ src, poster, name, downloadName, onError, mediaRef, muted, watermark, onLoadedMetadata }) {
  const videoRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  // Keep the selected media ref attached across ordinary editor renders.
  const setVideo = React.useCallback(element => {
    videoRef.current = element;
    mediaRef?.(element);
  }, [mediaRef]);
  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  };
  return <div className={'canvas-node-video-preview' + (playing ? ' is-playing' : '')}>
    <video ref={setVideo} data-download-name={downloadName} className="canvas-node-video" src={src} poster={poster || undefined}
      playsInline muted={muted} preload="metadata" aria-label={name} draggable="false" onLoadedMetadata={onLoadedMetadata} onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={onError}
      onDoubleClick={stopPropagation} onKeyDown={stopPropagation} />
    {watermark && <span className="canvas-video-watermark">IM 画布</span>}
    <button type="button" className="canvas-node-video-play" aria-label={playing ? '暂停视频' : '播放视频'}
      title={playing ? '暂停视频' : '播放视频'} aria-pressed={playing} data-canvas-media-play=""
      onClick={event => { event.stopPropagation(); togglePlayback(); }}>
      {playing ? <Pause size={14} fill="currentColor" stroke="none" aria-hidden="true" /> : <img src="assets/video-node/play.svg" alt="" />}
    </button>
  </div>;
}

function ImageInfo({src, dimensions, size, elapsed}) {
  const [measured, setMeasured] = useState(null);
  useEffect(() => {
    if (Number.isFinite(size)) return;
    const abort = new AbortController();
    fetch(src,{method:'HEAD',signal:abort.signal}).then(response => {
      const bytes = response.headers.get('content-length');
      if (response.ok && bytes !== null) setMeasured({src, bytes:Number(bytes)});
    }).catch(() => {});
    return () => abort.abort();
  }, [src,size]);
  const bytes = Number.isFinite(size) ? size : measured?.src === src ? measured.bytes : null;
  const seconds = Math.round(elapsed / 1000);
  const fields = [dimensions];
  if (Number.isFinite(bytes)) fields.push(bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.ceil(bytes / 1024) + ' KB');
  if (Number.isFinite(seconds)) fields.push('耗时 ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0'));
  return <small className="im-story-image-dimensions">{fields.join(' · ')}</small>;
}
