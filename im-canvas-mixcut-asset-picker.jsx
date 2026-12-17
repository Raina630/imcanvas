import React, { useEffect, useRef, useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { MatchAssetsButton } from './im-canvas-node-references.jsx';
import { AssetDrawer } from './im-canvas-night-batch-review.jsx';
import { NodeAssetMenu } from './im-canvas-asset-mentions.jsx';
import { assetMentionKey } from './im-canvas-asset-mentions.js';
import { mixcutMaterialKey } from './im-canvas-mixcut-material-state.js';

// Like oral asset confirmation, picking and uploading only edit the draft.
// The material collection is changed by Save, so Cancel remains reversible.
export function MixcutAssetPicker({ assets, selectedIds, shot, onSave, onClose, autoMatch = false }) {
  const [anchor, setAnchor] = useState(null);
  const urls = useRef([]);
  useEffect(() => () => urls.current.forEach(url => URL.revokeObjectURL(url)), []);
  const selected = new Set(assets.filter(asset => selectedIds.includes(asset.assetId)).map(mixcutMaterialKey)), seen = new Set();
  const available = assets.filter(asset => {
    const key = mixcutMaterialKey(asset);
    if (!asset.src || !(asset.duration >= shot.duration) || selected.has(key) || seen.has(key)) return false;
    seen.add(key); return true;
  });
  const [initialMatchError, setInitialMatchError] = useState(autoMatch && !available.length);
  const catalog = available.map(asset => ({ ...asset, id: asset.assetId, type: 'video', source: 'sample',
    detail: '已上传 · ' + Math.round(asset.duration) + ' 秒' }));
  const draftOf = asset => ({ ...asset, kind: 'broll', description: '', status: 'uploaded' });
  const uploadDraft = async (draft, file) => {
    setInitialMatchError(false);
    if (!['video/mp4', 'video/webm'].includes(file.type) || file.size > 12 * 1024 * 1024)
      throw Error('请选择不超过 12 MB 的 MP4 或 WebM 视频。');
    const src = URL.createObjectURL(file);
    urls.current.push(src);
    const duration = await new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => { const value = video.duration; video.removeAttribute('src'); video.load(); resolve(value); };
      video.onerror = () => { video.removeAttribute('src'); video.load(); reject(Error('无法读取视频，请重新选择。')); };
      video.src = src;
    });
    if (!Number.isFinite(duration) || duration < shot.duration) throw Error('所选素材短于当前片段时长，请选择至少 ' + Math.ceil(shot.duration) + ' 秒的视频。');
    return { kind: 'broll', name: file.name, description: draft.description, src, duration, file, status: 'uploaded' };
  };
  return <AssetDrawer asset={autoMatch && available.length ? draftOf(available[0])
    : { kind: 'broll', name: '', description: '', src: '', status: 'missing' }}
    isNew compactModal kindLabel="视频素材" mediaType="video" script={{ shots: [] }} candidates={[]}
    onCancel={onClose} onSave={onSave} canSaveDraft={draft => Boolean(draft.src && (draft.file || draft.assetId))}
    onUpload={uploadDraft}
    renderImageActions={({ draft, busy, replace, upload }) => <>
      <MatchAssetsButton className="nbr-secondary" disabled={!!busy} matchingAssets={busy === '匹配中…'} addIcon={<img src="assets/video-node/match-assets.svg" width="14" height="14" alt="" />} onMatchAssets={() => { setInitialMatchError(false); return replace('匹配中…', async () => {
        if (!available.length) throw Error('未找到新的匹配素材，请添加或上传视频。');
        return draftOf(available[0]);
      }); }} />
      <button type="button" className="nbr-secondary" disabled={!!busy} aria-haspopup="dialog" aria-expanded={!!anchor}
        onClick={event => setAnchor(anchor ? null : event.currentTarget)}><Plus size={14} aria-hidden="true" />添加素材</button>
      <button type="button" className="nbr-secondary" disabled={!!busy} onClick={upload}><Upload size={14} />上传素材</button>
      {anchor && !busy && <NodeAssetMenu anchor={anchor} assets={catalog} references={[]} allowed={['video']} onClose={() => setAnchor(null)}
        onSelect={ref => {
          const asset = catalog.find(item => assetMentionKey(item) === assetMentionKey(ref));
          setAnchor(null); setInitialMatchError(false);
          replace('正在读取素材…', async () => draftOf(asset));
        }} />}
      {initialMatchError && !draft.src && !busy && <p className="nbr-error" role="alert">未找到新的匹配素材，请添加或上传视频。</p>}
    </>} />;
}
