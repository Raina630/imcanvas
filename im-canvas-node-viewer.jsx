import React, { useLayoutEffect, useRef, useState } from 'react';
import { FileText, Film, Image, Music, PanelsTopLeft, SquarePlay, X } from 'lucide-react';
import { MediaNodeBody } from './im-canvas-media-node.jsx';
import { nodePreviewText } from './im-canvas-media-preview.js';
import { NodeDownload } from './im-canvas-download.jsx';

const mediaIcons = { 图片: Image, 视频: SquarePlay, 音频: Music };
const nodeIcons = { ...mediaIcons, 数字人: Image, 分镜: PanelsTopLeft, 剪辑: Film };

export function NodeViewer({ node, publicFiles, previewIndex, onPreviewIndexChange, onClose, toast, onNotify }) {
  const dialogRef = useRef(null);
  const [mediaElement, setMediaElement] = useState(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const title = node.title || node.humanPromptTitle || node.kind + '节点';
  const Icon = nodeIcons[node.kind] || FileText;
  const mediaKind = node.kind === '剪辑' ? '视频' : node.kind === '数字人' && node.media ? '图片' : node.kind;
  const isMedia = Boolean(mediaIcons[mediaKind]);
  const hasMedia = Boolean(node.media || node.generatedPreview?.items?.length);
  const content = nodePreviewText(node);
  const generatedText = node.kind === '文本' && node.generatedPreview?.text;

  return <dialog ref={dialogRef} className="canvas-node-viewer" aria-label={'全屏查看：' + title}
    data-camera-ignore="" onCancel={event => { event.preventDefault(); onClose(); }}
    onKeyDown={event => event.stopPropagation()}>
    <header className="canvas-node-viewer-header">
      <Icon size={18} aria-hidden="true" />
      <h2 title={title}>{title}</h2>
      <NodeDownload node={node} mediaElement={mediaElement} onNotify={onNotify} />
      <button autoFocus type="button" aria-label="关闭全屏查看" title="关闭全屏查看" onClick={onClose}><X size={20} aria-hidden="true" /></button>
    </header>
    {isMedia && hasMedia ? <div className="canvas-node-viewer-media">
      <MediaNodeBody node={mediaKind === node.kind ? node : { ...node, kind: mediaKind }} publicFiles={publicFiles}
        previewIndex={previewIndex} onPreviewIndexChange={onPreviewIndexChange} mediaRef={setMediaElement} />
    </div> : <div className="canvas-node-viewer-scroll">
      {generatedText || content ? <article className="canvas-node-viewer-text">
        {generatedText && generatedText !== content && <section><h3>模拟生成预览</h3><p>{generatedText}</p></section>}
        {content && <section>{isMedia && <h3>提示词</h3>}<p>{content}</p></section>}
      </article> : <div className="canvas-node-viewer-empty">
        <Icon size={42} strokeWidth={1.4} aria-hidden="true" />
        <p role="status">{node.pendingGeneration ? '正在生成…' : isMedia ? '暂无' + mediaKind : '暂无节点内容'}</p>
      </div>}
    </div>}
    {toast && <div className="av-toast" role="status">{toast}</div>}
  </dialog>;
}
