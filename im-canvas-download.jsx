import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { nodePreviewText } from './im-canvas-media-preview.js';

function saveFile(href, name) {
  const link = document.createElement('a');
  link.href = href;
  link.download = name.replace(/[\\/:*?"<>|]/g, '_');
  document.body.append(link);
  link.click();
  link.remove();
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  try {
    saveFile(url, name);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

const extensionByType = {
  'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a', 'video/quicktime': 'mov', 'audio/x-wav': 'wav',
};

export function NodeDownload({ node, mediaElement, onNotify, iconOnly = false, iconSrc = 'assets/image-node/download.svg' }) {
  const [busy, setBusy] = useState(false);
  const isMedia = ['图片', '视频', '音频', '剪辑', '数字人'].includes(node.kind);
  const hasMedia = isMedia && Boolean(node.media || node.generatedPreview?.items?.length);
  const text = hasMedia ? '' : node.generatedPreview?.text || nodePreviewText(node);
  const available = Boolean(mediaElement || text.trim());
  const isPrompt = !hasMedia && text && ['图片', '视频', '音频', '剪辑'].includes(node.kind);
  const label = isPrompt ? '下载提示词' : '下载';
  const title = node.title || node.humanPromptTitle || node.kind;

  async function download() {
    try {
      if (text) {
        const name = isPrompt ? title + '-提示词' : title;
        saveBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), /\.txt$/i.test(name) ? name : name + '.txt');
        return;
      }
      const url = new URL(mediaElement.src);
      const name = mediaElement.dataset.downloadName || title;
      const suffix = /\.[a-z0-9]{2,5}$/i;
      const extension = url.pathname.match(suffix)?.[0] || '';
      const filename = suffix.test(name) ? name : name + extension;
      const local = url.origin === location.origin || ['blob:', 'data:', 'file:'].includes(url.protocol);
      if (local && suffix.test(filename)) {
        saveFile(url.href, filename);
        return;
      }
      setBusy(true);
      const response = await fetch(url);
      if (!response.ok) throw new Error('download failed');
      const blob = await response.blob();
      const type = blob.type.split(';')[0];
      const ext = extensionByType[type] || type.match(/^(?:audio|image|video)\/([a-z0-9]+)$/i)?.[1];
      saveBlob(blob, ext && !suffix.test(filename) ? filename + '.' + ext : filename);
    } catch {
      onNotify('素材下载失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  }

  return <button type="button" className="canvas-node-action" disabled={busy || !available} onClick={download}
    aria-busy={busy} aria-label={label + '：' + title} title={available ? label + '：' + title : '暂无可下载内容'}>
    {iconOnly ? <img src={iconSrc} alt="" /> : <><Download size={16} aria-hidden="true" /><span>{label}</span></>}
  </button>;
}
