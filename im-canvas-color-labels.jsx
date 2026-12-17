import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { preservesCanvasOverlay } from './im-canvas-camera.jsx';
import { Check, Slash } from 'lucide-react';

export const nodeColors = [
  { id: 'red', label: '红色', fill: '#F7E2E1', dot: '#C93832' },
  { id: 'orange', label: '橙色', fill: '#F5E9DF', dot: '#BE5A17' },
  { id: 'yellow', label: '黄色', fill: '#F2EDDC', dot: '#A47A10' },
  { id: 'green', label: '绿色', fill: '#E1ECE7', dot: '#327A59' },
  { id: 'blue', label: '蓝色', fill: '#E2EAF7', dot: '#426FC4' },
  { id: 'purple', label: '紫色', fill: '#EEE5F4', dot: '#8052AD' },
  { id: 'pink', label: '粉色', fill: '#F5E4EC', dot: '#BC4B83' },
  { id: 'clear', label: '无颜色', fill: '#F7F8FA', dot: 'transparent' }
];

const marks = new Map(nodeColors.filter(color => color.id !== 'clear').map(color => [color.id, color]));
export const labelColor = id => marks.get(id);

export function ColorMark({ color, label = '目标', onLocate }) {
  if (!color) return null;
  const locateLabel = '缩放并定位到' + label;
  return <button type="button" className="canvas-title-mark" title={locateLabel} aria-label={locateLabel}
    data-camera-ignore="" onPointerDown={event => event.stopPropagation()}
    onClick={event => { event.stopPropagation(); onLocate?.(); }}
    onDoubleClick={event => event.stopPropagation()}
    style={{ backgroundColor: color.dot }} />;
}

function positionPalette(trigger, popup) {
  if (!trigger || !popup) return;
  const origin = trigger.getBoundingClientRect();
  if (trigger.closest('.canvas-node-config, .canvas-selection-toolbar')) {
    popup.style.left = (origin.left + (origin.width - popup.offsetWidth) / 2) + 'px';
    popup.style.top = (origin.top - popup.offsetHeight - 8) + 'px';
    return;
  }
  const viewport = trigger.closest('.canvas-viewport')?.getBoundingClientRect();
  const left = Math.max(0, viewport?.left || 0) + 8;
  const right = Math.min(window.innerWidth, viewport?.right ?? window.innerWidth) - 8;
  const top = Math.max(0, viewport?.top || 0) + 8;
  const bottom = Math.min(window.innerHeight, viewport?.bottom ?? window.innerHeight) - 8;
  popup.style.maxWidth = Math.max(1, right - left) + 'px';
  const centered = origin.left + (origin.width - popup.offsetWidth) / 2;
  const x = Math.max(left, Math.min(centered, right - popup.offsetWidth));
  const above = origin.top - popup.offsetHeight - 8;
  const y = above >= top ? above : Math.max(top, Math.min(origin.bottom + 8, bottom - popup.offsetHeight));
  popup.style.left = x + 'px';
  popup.style.top = y + 'px';
}

export function ColorLabelPicker({ value, onChange, label = '设置颜色', inList = false, palette = false, paletteIcon = 'assets/asset-picker/32d2b.svg' }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null), popup = useRef(null), popupId = useId();
  const selected = nodeColors.find(item => item.id === value) || nodeColors[nodeColors.length - 1];
  useLayoutEffect(() => {
    if (open) positionPalette(trigger.current, popup.current);
  });
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => positionPalette(trigger.current, popup.current);
    const dismissOutside = event => {
      if (!inList && preservesCanvasOverlay(event)) return;
      if (!trigger.current?.contains(event.target) && !popup.current?.contains(event.target)) setOpen(false);
    };
    popup.current?.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    const observer = new ResizeObserver(place);
    observer.observe(trigger.current.closest('.canvas-viewport') || document.documentElement);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('pointerdown', dismissOutside, true);
    document.addEventListener('focusin', dismissOutside);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('pointerdown', dismissOutside, true);
      document.removeEventListener('focusin', dismissOutside);
    };
  }, [open]);
  function dismiss() {
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  function handleKey(event) {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); dismiss(); return; }
    const options = Array.from(popup.current.querySelectorAll('button'));
    const index = options.indexOf(document.activeElement);
    const next = {ArrowLeft:(index + options.length - 1) % options.length, ArrowRight:(index + 1) % options.length,
      Home:0, End:options.length - 1}[event.key];
    if (next !== undefined) { event.preventDefault(); options[next].focus(); }
  }
  return <>
    <button type="button" ref={trigger} className="canvas-node-color-trigger" aria-label={label}
      aria-description={'当前颜色：' + selected.label} title={label + '（' + selected.label + '）'}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? popupId : undefined}
      onClick={() => setOpen(was => !was)}>
      {palette ? <img src={paletteIcon} alt="" width="15" height="15" /> : <span aria-hidden="true" className={'canvas-node-color-dot' + (selected.id === 'clear' ? ' is-empty' : '')}
        style={{backgroundColor:selected.id === 'clear' ? 'var(--im-surface)' : selected.dot}} />}
    </button>
    {open && createPortal(<div ref={popup} id={popupId} className="canvas-node-color-popover" role="dialog"
      aria-label={label} data-camera-ignore="" data-canvas-side-panel={inList ? "true" : undefined} onPointerDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onKeyDown={handleKey}>
      <div className="canvas-node-color-options">
        {nodeColors.map(color => <button type="button" key={color.id} aria-label={color.label} title={color.label}
          style={{'--swatch-fill':color.fill, '--swatch-dot':color.dot}}
          aria-pressed={selected.id === color.id} onClick={() => { onChange(color.id); dismiss(); }}>
          <span className={'canvas-color-swatch' + (color.id === 'clear' ? ' clear' : '')}>
            {color.id === 'clear' ? <Slash size={12} aria-hidden="true" /> : selected.id === color.id && <Check size={11} strokeWidth={3} aria-hidden="true" />}
          </span>
        </button>)}
      </div>
    </div>, document.body)}
  </>;
}
