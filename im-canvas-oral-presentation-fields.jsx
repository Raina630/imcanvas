import React, { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Plus, Upload, X } from 'lucide-react';
import { OralChoiceDialog } from './im-canvas-oral-choice-dialog.jsx';
import { defaultOralPresentation, oralOutfits, ORAL_TEMPLATES } from './im-canvas-oral-presentation.js';
import { uploadOralAsset } from './im-canvas-production-assets.js';

const displayName = item => item?.kind === 'oral-template' ? item.name.replace(/^口播模版(?=\s|$)/u, '视频模版') : item?.name;

export function OralPresentationFields({ row, uploadedTemplates = [], disabled, onChange, onUpload }) {
  const [picker, setPicker] = useState('');
  const [viewed, setViewed] = useState(null);
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const upload = useRef(null), generation = useRef(0);
  const presentation = defaultOralPresentation(row.humanId, row.presentation);
  const outfits = oralOutfits(row.humanId);
  const outfit = presentation.outfitId === null ? null : outfits.find(item => item.id === presentation.outfitId) || (row.assets?.human?.src ? { ...row.assets.human, name: '原始造型' } : null);
  const template = presentation.template;
  const templates = [...new Map([...ORAL_TEMPLATES, ...uploadedTemplates, ...(template ? [template] : [])].map(item => [item.id, item])).values()];
  const close = () => { ++generation.current; setPicker(''); setPending(null); setViewed(null); setError(''); setBusy(false); };
  useEffect(() => {
    if (!viewed) return;
    const panel = window.IMAssetDetail?.openImageFullscreen({ src: viewed.src, name: displayName(viewed) },
      { onClose: () => setViewed(null) });
    return () => { panel?.close(); };
  }, [viewed]);
  useEffect(() => {
    close(); setViewed(null);
    return () => { ++generation.current; };
  }, [row.scriptId, row.humanId, disabled]);
  const openPicker = kind => {
    setPending(kind === 'outfit' ? outfits.find(item => item.id === presentation.outfitId) || null : template || null);
    setPicker(kind);
  };
  const select = item => {
    if (disabled || busy || !item) return;
    onChange(picker === 'outfit' ? { outfitId: item.id } : { template: item });
    close();
  };
  const uploadTemplate = async file => {
    if (!file || disabled || busy) return;
    const request = ++generation.current;
    setBusy(true); setError('');
    try {
      const saved = await uploadOralAsset('oral-template', file);
      if (generation.current !== request) return;
      onUpload(saved); close();
    } catch (failure) { if (generation.current === request) setError(failure.message || '模板上传失败，请重试。'); }
    finally { if (generation.current === request) setBusy(false); }
  };
  const card = (label, item, kind) => <section className="nbr-assets oral-asset-section oral-presentation-field" aria-label={label}>
    <h4>{label}</h4><div className="oral-collection-item">
      {item ? <><button type="button" className="nbr-asset-card" aria-label={'全屏查看' + label + '：' + displayName(item)}
        aria-haspopup="dialog" onClick={() => setViewed(item)}>
        <span className="nbr-thumbnail"><img src={item.src} alt={displayName(item)} loading="lazy" /></span><strong>{displayName(item)}</strong></button>
        {!disabled && <button type="button" className="oral-asset-remove" aria-label={'移除' + label} title={'移除' + label} onClick={() => onChange(kind === 'outfit' ? { outfitId: null } : { template: null })}><X size={14} aria-hidden="true" /></button>}</>
        : <button type="button" className="oral-add-asset" disabled={disabled} aria-label={'选择' + label} aria-haspopup="dialog" onClick={() => openPicker(kind)}><Plus size={22} aria-hidden="true" /><span>选择{label}</span></button>}
    </div>
  </section>;
  return <>
    {card('造型场景', outfit, 'outfit')}
    {card('视频模版', template, 'template')}
    {picker && !disabled && <OralChoiceDialog title={picker === 'outfit' ? '选择造型场景' : '选择视频模版'} className="oral-presentation-dialog" onClose={close}
      footer={<>{picker === 'template' && <><input ref={upload} hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="上传视频模版图片"
        onChange={event => { const file = event.target.files[0]; event.target.value = ''; void uploadTemplate(file); }} />
        <span className="oral-choice-hint">PNG、JPEG、WebP，单张不超过 12 MB</span>
        <button type="button" className="dc-primary" disabled={busy} onClick={() => upload.current?.click()}>{busy ? <LoaderCircle size={14} className="dc-spinner" /> : <Upload size={14} />}{busy ? '上传中…' : '上传模版'}</button></>}
        <button type="button" className="dc-secondary" onClick={close}>取消</button>
        <button type="button" className="dc-primary" disabled={busy || !pending} onClick={() => select(pending)}>确认</button>
      </>}>
      {error && <p className="dc-error oral-error" role="alert">{error}</p>}
      <div className="oral-presentation-grid" role="radiogroup" aria-label={picker === 'outfit' ? '造型场景选项' : '视频模版选项'} aria-busy={busy}>
        {(picker === 'outfit' ? outfits : templates).map(item => {
          const checked = item.id === pending?.id;
          return <article className={'oral-presentation-option' + (picker === 'template' ? ' oral-template-option' : '')} key={item.id} data-selected={checked}>
            <button type="button" className="nbr-asset-card" disabled={busy} aria-label={'放大查看' + displayName(item)} aria-haspopup="dialog" onClick={() => setViewed(item)}>
              <span className="nbr-thumbnail"><img src={item.src} alt="" loading="lazy" /></span>{picker !== 'template' && <strong>{item.name}</strong>}</button>
            <input type="radio" name={'oral-presentation-' + row.scriptId} aria-label={displayName(item)} checked={checked} disabled={busy} onChange={() => setPending(item)} />
          </article>;
        })}
        {picker === 'outfit' && !outfits.length && <p className="oral-collection-empty">此主播暂无可选造型。</p>}
      </div>
    </OralChoiceDialog>}
  </>;
}
