import React, { useEffect, useState } from 'react';

function compactText(content) {
  const text = String(content ?? '');
  return text.length > 560 ? text.slice(0, 560).trimEnd() + '…' : text;
}

export function TextAssetPreview({ file, compact = false }) {
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    let active = true;
    if (file.text != null || !file.blob) return;
    const source = compact ? file.blob.slice(0, 2400) : file.blob;
    source.text().then(
      content => { if (active) setPreview({ file, content: compact ? compactText(content) : content }); },
      () => { if (active) setPreview({ file, error: '文本素材读取失败' }); }
    );
    return () => { active = false; };
  }, [file, compact]);
  const className = 'canvas-asset-text-preview' + (compact ? ' is-compact' : '');
  if (file.text != null) return <pre className={className}>{compact ? compactText(file.text) : file.text}</pre>;
  if (!file.blob) return <p role="status">暂无文本内容</p>;
  if (preview?.file !== file) return <p role="status">正在读取文本…</p>;
  if (preview.error) return <p role="alert">{preview.error}</p>;
  return <pre className={className}>{preview.content}</pre>;
}
