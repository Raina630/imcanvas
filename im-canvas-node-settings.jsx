import React, { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CanvasOverlayCamera, preservesCanvasOverlay } from './im-canvas-camera.jsx';
import { Aperture, Camera, ChevronDown, Frame, Grid2X2, Palette, SlidersHorizontal, Video, X } from 'lucide-react';
import { defaultVideoMode } from './im-canvas-generation-draft.js';
import { audioModel, AudioSettingsFields, rateLabel, resolveAudioSettings } from './im-canvas-audio-settings.jsx';
import { AudioNodeIcon } from './im-canvas-audio-node.jsx';
import { imageDimensions, ImageSettingsFields, imageSettings, ImageStyleChoices, ImageViewChoices, resolveImageSettings } from './im-canvas-image-settings.jsx';
import { VideoSettingsFields, videoSettings, resolveVideoSettings } from './im-canvas-video-settings.jsx';

export const textSettings = { model: { label: '模型', options: [
  'Seedance-2.5', 'Seedance 2.0 Mini', 'Seedance 2.0', 'Seedance 2.0 Fast', 'GVLM 3.1'
] } };
const spec = { 文本: textSettings, 图片: imageSettings, 视频: videoSettings, 音频: { model: { label: '模型', options: [audioModel] } } };
const audioModelLabel = 'Seed-audio-1';

export function resolveNodeSettings(kind, saved, node) {
  if (kind === '图片') {
    const settings = resolveImageSettings(saved);
    const dimensions = imageDimensions(settings);
    return dimensions ? { ...settings, width: dimensions[0], height: dimensions[1] } : settings;
  }
  if (kind === '音频') return resolveAudioSettings(saved);
  if (kind === '视频') return resolveVideoSettings({ referenceMode: defaultVideoMode(node), ...saved });
  if (kind === '剪辑') return { ...(node?.clipSettings || {}), ...(saved || {}) };
  if (kind === '文本') {
    const models = textSettings.model.options;
    return { model: models.includes(saved?.model) ? saved.model : models[0] };
  }
  return {};
}

const imageControlIcons = {
  风格: 'style', 视图: 'view', 图片模型: 'model', 图像设置: 'settings'
};
const cameraFields = ['framing', 'angle'];

function groupsFor(kind, settings, styleOnly, imageLayout, quantity) {
  const { model, aspectRatio, resolution, style, framing, angle, duration } = settings;
  if (styleOnly) return [
    { title: '风格', text: style === '自适应' ? '风格' : style, detail: style === '自适应' ? '' : style, icon: Palette },
    ...(kind === '图片' ? [{ title: '视图', text: settings.viewPreset === '无' ? '视图' : settings.viewPreset,
      detail: settings.viewPreset === '无' ? '' : settings.viewPreset, icon: Grid2X2 }] : [])
  ];
  if (kind === '图片') return [
    { fields: ['model'], title: '图片模型', text: model, icon: Aperture },
    { title: '图像设置', text: [resolution, aspectRatio, ...(imageLayout ? [quantity + '张'] : [])].join(' · '), icon: Frame },
    ...(!imageLayout ? [{ fields: cameraFields, title: '摄影机控制', text: [framing, angle].filter(item => item !== '自适应').join(' · ') || '摄影机控制', icon: Camera }] : [])
  ];
  if (kind === '视频') return [
    { fields: ['model'], title: '视频模型', text: model, icon: Video },
    { title: '视频设置', text: [resolution, aspectRatio, duration + 's'].join(' · '), icon: SlidersHorizontal }
  ];
  return [
    { fields: ['model'], title: '音频模型', text: audioModelLabel, asset: 'model' },
    { title: '音频设置', text: [rateLabel(settings.sampleRate), settings.speed + 'x', settings.format].join(' · '), asset: 'sliders' }
  ];
}

export function NodeSettings({ kind, value, onChange, styleOnly = false, quantity, onQuantityChange, onChooseVoice, imageLayout = false }) {
  const cameraView = useContext(CanvasOverlayCamera);
  const positionPopup = useRef(null);
  const settings = resolveNodeSettings(kind, value);
  const groups = groupsFor(kind, settings, styleOnly, imageLayout, quantity);
  const [activeTitle, setActiveTitle] = useState(null);
  const group = groups.find(item => item.title === activeTitle);
  const trigger = useRef(null);
  const menu = useRef(null);
  const menuId = useId();
  const popupLabel = group?.title === '视图' ? '视图（排版/姿势，可叠加风格质感）' : group?.title;
  const imagePopup = imageLayout && activeTitle === '图像设置';
  const audioPopup = activeTitle === '音频设置';
  const videoPopup = activeTitle === '视频设置';
  const video = kind === '视频';
  const imageRatio = imagePopup ? settings.aspectRatio : null;

  function close(restoreFocus = false) {
    setActiveTitle(null);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!activeTitle || !menu.current) return;
    const popup = menu.current;
    const anchor = trigger.current;
    function reposition() {
      const rect = anchor.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const height = document.documentElement.clientHeight;
      const above = rect.top - 14;
      const below = height - rect.bottom - 14;
      popup.style.maxHeight = Math.max(40, height - 16) + 'px';
      const popupHeight = popup.offsetHeight;
      const aboveFits = above >= popupHeight;
      const belowFits = below >= popupHeight;
      const gap = imagePopup || videoPopup ? 8 : 6;
      const promptLeft = anchor.closest('.canvas-image-prompt, .canvas-video-prompt, .im-audio-prompt')?.getBoundingClientRect().left;
      let left = rect.left;
      if (promptLeft !== undefined) {
        if (videoPopup) left = promptLeft + 22;
        if (imagePopup) left = promptLeft + 28;
      }
      if (anchor.closest('.canvas-node-prompt-anchor')) {
        popup.style.left = (audioPopup ? (promptLeft ?? rect.left) + 17 : left) + 'px';
        popup.style.top = (rect.top - popupHeight - (audioPopup ? 20 : gap)) + 'px';
        return;
      }
      let top = aboveFits || (!belowFits && above > below) ? rect.top - popupHeight - gap : rect.bottom + gap;
      if (!aboveFits && !belowFits) {
        if (width - rect.right >= popup.offsetWidth + 14) left = rect.right + 6;
        else if (rect.left >= popup.offsetWidth + 14) left = rect.left - popup.offsetWidth - 6;
        top = rect.top - popupHeight / 2;
      }
      if (audioPopup) {
        left = (promptLeft ?? rect.left) + 17;
        top = rect.top - popupHeight - 20;
      }
      popup.style.left = Math.max(8, Math.min(left, width - popup.offsetWidth - 8)) + 'px';
      const topInset = audioPopup && height - popupHeight >= 22 ? 14 : 8;
      popup.style.top = Math.max(topInset, Math.min(top, height - popupHeight - 8)) + 'px';
    }
    positionPopup.current = reposition;
    reposition();
    const observer = new ResizeObserver(reposition);
    observer.observe(popup);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      positionPopup.current = null;
      observer.disconnect();
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [activeTitle, audioPopup, imagePopup, imageRatio, videoPopup]);
  useLayoutEffect(() => { if (trigger.current?.closest('.canvas-node-prompt-anchor')) positionPopup.current?.(); }, [cameraView]);

  useLayoutEffect(() => {
    const popup = menu.current;
    if (!activeTitle || !popup) return;
    const initialButton = popup.querySelector('[role="tab"][aria-selected="true"], [aria-pressed="true"]') || popup.querySelector('.im-style-options button') || popup.querySelector('button');
    initialButton?.focus({ preventScroll: true });
    if (activeTitle === '风格') initialButton?.scrollIntoView({ block: 'nearest' });
  }, [activeTitle]);

  useEffect(() => {
    if (!activeTitle) return;
    const outside = event => {
      if (trigger.current?.closest('.canvas-node-prompt-anchor') && preservesCanvasOverlay(event)) return;
      if (!menu.current?.contains(event.target) && !trigger.current?.contains(event.target)) close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [activeTitle]);

  function choose(key, next) {
    onChange({ ...settings, [key]: next });
    if (group.fields.length === 1 && (!imageLayout || key === 'model')) close(true);
  }

  function optionField(key) {
    return <fieldset key={key}>
      <legend>{spec[kind][key].label}</legend>
      <div className="im-node-setting-options">{spec[kind][key].options.map(option => <button type="button" key={option}
        aria-pressed={settings[key] === option} onClick={() => choose(key, option)}>{kind === '音频' ? audioModelLabel : option}</button>)}</div>
    </fieldset>;
  }

  return <div className={'im-node-settings' + (styleOnly ? ' im-style-trigger' : '')} role="group" aria-label={kind + '创作参数'}>
    {groups.map(item => {
      const Glyph = item.icon;
      const expanded = activeTitle === item.title;
      const videoIcon = video && (styleOnly ? 'style' : item.fields ? 'model' : 'sliders');
      const icon = videoIcon ? <img src={`assets/video-node/${videoIcon}.svg`} alt="" /> : imageLayout ? <img src={`assets/image-node/${imageControlIcons[item.title]}.svg`} alt="" /> : <Glyph size={14} aria-hidden="true" />;
      return <button type="button" key={item.title} className={'im-node-setting-trigger' + (item.detail ? ' has-choice' : '')}
        aria-label={!item.text || item.title === item.text ? item.title : item.title + '：' + item.text} title={item.detail ? item.title + ' · ' + item.detail : item.title} aria-haspopup="dialog"
        aria-expanded={expanded} aria-controls={expanded ? menuId : undefined}
        onClick={event => { trigger.current = event.currentTarget; setActiveTitle(expanded ? null : item.title); }}>
        {item.asset ? <AudioNodeIcon name={item.asset} /> : icon}{item.text && <span>{item.text}</span>}
        {kind === '音频' ? item.fields && <AudioNodeIcon name="model-chevron" /> : video ? item.title === '视频模型' && <img src="assets/video-node/chevron.svg" alt="" />
          : imageLayout ? item.title === '图片模型' && <img src="assets/text-node/model-down.svg" alt="" /> : item.text && <ChevronDown size={10} aria-hidden="true" />}
      </button>;
    })}
    {group && createPortal(<div className={'im-node-settings-popup' + (group.fields ? '' : ' im-rich-settings-popup') +
      (group.title === '风格' ? ' im-style-popup' : '') + (group.title === '视图' ? ' im-view-popup' : '') + (imagePopup ? ' im-image-settings-popup' : '') + (videoPopup ? ' im-video-settings-popup' : '') + (audioPopup ? ' im-audio-settings-popup' : '')} ref={menu} id={menuId} role="dialog" aria-label={popupLabel}
      data-camera-ignore="" onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()} onKeyDown={event => {
        event.stopPropagation();
        if (event.key === 'Escape') { event.preventDefault(); close(true); }
      }}>
      <header><strong>{popupLabel}</strong>{videoPopup && <img src="assets/video-node/settings-chevron.svg" alt="" />}{audioPopup && <AudioNodeIcon name="settings-chevron" />}<button type="button" aria-label={'关闭' + group.title} onClick={() => close(true)}>
        {audioPopup ? <AudioNodeIcon name="settings-close" /> : videoPopup ? <img src="assets/video-node/settings-close.svg" alt="" /> : imagePopup ? <img src="assets/image-node/close.svg" alt="" /> : <X size={15} aria-hidden="true" />}
      </button></header>
      {group.title === '风格' && <ImageStyleChoices settings={settings} onChange={onChange} onClose={() => close(true)} />}
      {group.title === '视图' && <ImageViewChoices settings={settings} onChange={onChange} onClose={() => close(true)} />}
      {group.title === '图像设置' && <ImageSettingsFields settings={settings} onChange={onChange} quantity={quantity} onQuantityChange={onQuantityChange} imageLayout={imagePopup} />}
      {group.title === '视频设置' && <div className="im-video-settings-fields"><VideoSettingsFields settings={settings} onChange={onChange} /></div>}
      {audioPopup && <div className="im-audio-settings-fields"><AudioSettingsFields settings={settings} onChange={onChange} /></div>}
      {group.fields?.map(optionField)}
      {kind === '音频' && group.title === '音频模型' && onChooseVoice && <div className="im-node-setting-options"><button type="button"
        onClick={() => { close(true); onChooseVoice(); }}>选择音色</button></div>}
      {imageLayout && group.title === '图片模型' && <details className="im-image-camera-settings">
        <summary>摄影机控制</summary>
        {cameraFields.map(optionField)}
      </details>}
    </div>, trigger.current?.closest('dialog[open]') || document.body)}
  </div>;
}
