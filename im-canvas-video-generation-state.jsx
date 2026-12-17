import React from 'react';
import { Sparkles } from 'lucide-react';

export function VideoGenerationState({ label, progress = 0, queued = false, generatingLabel = 'AI 生成中' }) {
  const value = Math.min(99, Math.max(0, Number(progress) || 0));
  return <div className="oral-preview-placeholder oral-video-generation" role="status" aria-label={label + (queued ? '排队中' : '生成中')}>
    <span className="oral-generation-orb"><Sparkles size={28} aria-hidden="true" /></span>
    <span>{queued ? '排队中' : generatingLabel}</span>
    <span className="oral-preview-percent">{value}%</span>
    <progress className="oral-result-progress" max="100" value={value} aria-label={label + '生成进度'} />
  </div>;
}
