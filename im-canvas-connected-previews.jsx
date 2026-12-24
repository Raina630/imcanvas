import React, { useEffect, useRef, useState } from 'react';
import { AtSign, AudioLines, FileText, Film, Image as ImageIcon, UserRound, X } from 'lucide-react';

const icons = { image: ImageIcon, group: ImageIcon, video: Film, audio: AudioLines, text: FileText };

// URLs supplied by the catalog are borrowed. Only revoke URLs created for this preview.
export function usePreviewSource(item, fullSize = false) {
  const { src, blob, media, type, text } = item;
  const projectId = media?.source === 'project' ? media.projectId : undefined;
  const id = media?.id;
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    if ((type === 'text' ? text : src) || (!blob && (!projectId || !id))) return;
    let cancelled = false;
    let url;
    async function read() {
      try {
        const remote = !blob && await window.IMCanvasProjectFiles.shareMediaUrl?.({ projectId, id });
        if (remote && type !== 'text') {
          if (!cancelled) setLoaded({ blob, id, projectId, type, src: remote, text: '' });
          return;
        }
        let file = blob;
        if (!file && remote) {
          const response = await fetch(remote, { credentials:'same-origin' });
          if (response.ok) file = await response.blob();
        } else if (!file) file = (await window.IMCanvasProjectFiles.get(projectId, id))?.blob;
        if (cancelled) return;
        if (!file) throw new Error('素材已移除');
        let excerpt = '';
        if (type === 'text') excerpt = await (fullSize ? file : file.slice(0, 2048)).text();
        else url = URL.createObjectURL(file);
        if (!cancelled) setLoaded({ blob, id, projectId, type, src: url, text: excerpt });
      } catch {
        if (!cancelled) setLoaded({ blob, id, projectId, type, error:true });
      }
    }
    read();
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [src, text, blob, projectId, id, type, fullSize]);
  const current = loaded?.id === id && loaded?.projectId === projectId && loaded?.blob === blob && loaded?.type === type ? loaded : null;
  const needsRead = !(type === 'text' ? text : src) && (blob || (projectId && id));
  return { src: src || current?.src, text: text || current?.text || item.excerpt,
    loading:Boolean(needsRead && !current), error:Boolean(current?.error) };
}

export function ConnectedThumbnail({ item, compact = false }) {
  const { src, text } = usePreviewSource(item);
  const Glyph = icons[item.type] || FileText;
  const image = item.type === 'video' ? item.poster : item.type === 'image' ? src : '';
  return <span className={'im-connected-thumb' + (compact ? ' is-compact' : '')} data-type={item.type}>
    <Glyph size={compact ? 14 : 21} aria-hidden="true" />
    {image && <img key={image} src={image} alt="" draggable="false" onError={event => { event.currentTarget.hidden = true; }} />}
    {item.type === 'video' && !image && src && <video key={src} src={src} muted playsInline preload="metadata" aria-hidden="true" />}
    {item.type === 'text' && text && !compact && <span className="im-connected-excerpt">{text}</span>}
  </span>;
}

export function ReferenceThumbnail({ item, compact = false }) {
  const { src } = usePreviewSource(item);
  const [metadata, setMetadata] = useState(null);
  const video = item.type === 'video';
  const audio = item.type === 'audio';
  const person = item.type === 'person';
  const image = video ? item.poster : item.type === 'group' ? item.coverSrc || src : item.type === 'image' || person ? src : '';
  const duration = metadata?.src === src ? metadata?.duration : item.duration;
  const readDuration = event => setMetadata({ src, duration:event.currentTarget.duration });
  const Glyph = person ? UserRound : icons[item.type] || FileText;
  const symbol = audio ? 'assets/asset-picker/35d70.svg' : item.type === 'text'
    ? compact ? 'assets/matched-reference/text-inline.svg' : 'assets/node-picker/text.svg' : '';
  return <span className={'im-reference-thumbnail' + (compact ? ' is-compact' : '')} data-type={item.type} aria-hidden="true">
    {symbol ? <img src={symbol} alt="" /> : <Glyph size={compact ? 14 : 18} />}
    {image && <img key={image} className="im-reference-thumbnail-media" src={image} alt="" draggable="false"
      onError={event => { event.currentTarget.hidden = true; }} />}
    {video && src && (!compact || !image) && <video key={src} className="im-reference-thumbnail-media" src={src} muted playsInline
      preload="metadata" hidden={Boolean(image)} onLoadedMetadata={compact ? undefined : readDuration} />}
    {video && <img className="im-reference-thumbnail-play" src={'assets/matched-reference/video-' + (compact ? 'inline' : 'tile') + '.svg'} alt="" />}
    {audio && src && !compact && <audio key={src} src={src} hidden preload="metadata" onLoadedMetadata={readDuration} />}
    {(audio || video) && !compact && Number.isFinite(duration) && <small>{Number(duration.toFixed(1))}s</small>}
  </span>;
}

export function insertConnectedMention(root, item) {
  if (!root || item?.source !== 'canvas-node') return;
  root.dispatchEvent(new CustomEvent('im-append-connected-mention', { detail: item }));
}

export function ConnectedPreviews({ items = [], onMention, onDisconnect, onPreview, inputRef, showNames = false, referenceTiles = false }) {
  if (!items.length) return null;
  return <ol className="im-connected-previews" aria-label="连线素材">
    {items.map((item, index) => <li className="im-connected-preview" key={item.id}>
      <div className="im-connected-tile">
        {referenceTiles ? <ReferenceThumbnail item={item} /> : <ConnectedThumbnail item={item} />}
        <button type="button" className="im-connected-open" aria-label={'放大查看：' + item.name} aria-haspopup="dialog" title="查看素材详情"
          onClick={event => {
            event.currentTarget.focus({ preventScroll: true });
            onPreview(item);
          }} />
        {items.length > 1 && !referenceTiles && <span className="im-connected-index" aria-hidden="true">{index + 1}</span>}
        <button type="button" className="im-reference-action is-remove" aria-label={'断开与' + item.name + '的连线'} title="断开连线"
          onClick={() => onDisconnect(item)}><X size={12} aria-hidden="true" /></button>
        <button type="button" className="im-reference-action is-mention" aria-label={'引用' + item.name} title="引用到提示词"
          onMouseDown={event => event.preventDefault()} onClick={() => onMention ? onMention(item) : insertConnectedMention(inputRef?.current, item)}><AtSign size={12} aria-hidden="true" /></button>
      </div>
      {showNames && <div className="im-connected-caption">
        <span title={item.name}>{item.name}</span>
        {item.type === 'image' && <small>参考图 {items.slice(0, index + 1).filter(input => input.type === 'image').length}</small>}
      </div>}
    </li>)}
  </ol>;
}

export function ConnectedMediaPreview({ item, fullSize = false, onError }) {
  const { src, text } = usePreviewSource(item, fullSize);
  const media = useRef(null);
  useEffect(() => {
    const player = media.current;
    return () => player?.pause();
  }, [src]);
  if (item.type === 'text' && text) return <p className={fullSize ? 'canvas-asset-text-preview' : 'im-mention-excerpt'}>{text}</p>;
  if (item.type === 'image' && src) return <img src={src} alt={item.name} onError={onError} />;
  if (item.type === 'video' && src) return <video ref={media} src={src} poster={item.poster || undefined} controls playsInline preload="metadata" onError={onError} />;
  if (item.type === 'audio' && src) return <audio ref={media} src={src} controls preload="metadata" onError={onError} />;
  return <p>暂无可用预览</p>;
}
