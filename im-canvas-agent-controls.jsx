import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AudioLines, Box, Check, ChevronDown, Command, Image, Video, X } from 'lucide-react';
import { audioModel } from './im-canvas-audio-settings.jsx';
import { imageSettings } from './im-canvas-image-settings.jsx';
import { videoSettings } from './im-canvas-video-settings.jsx';

const modelOptions = { 图片: imageSettings.model.options, 视频: videoSettings.model.options, 音频: [audioModel] };
const modelIcons = { 图片: Image, 视频: Video, 音频: AudioLines };
const kinds = Object.keys(modelOptions);
export function AgentControls({ models = {}, onModelChange, compact = false }) {
  const [open, setOpen] = useState(null);
  const [kind, setKind] = useState('图片');
  const root = useRef(null);
  const trigger = useRef(null);
  const popup = useRef(null);
  const id = useId();
  const options = modelOptions[kind];
  const selectedModel = options.includes(models[kind]) ? models[kind] : options[0];

  function toggle(name, element) {
    trigger.current = element;
    setOpen(current => current === name ? null : name);
  }
  function close() {
    setOpen(null);
    trigger.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!open) return;
    const selector = '[role="tab"][aria-selected="true"]';
    popup.current.querySelector(selector)?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = event => {
      if (!root.current?.contains(event.target)) setOpen(null);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  function handleKey(event) {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    const tab = event.target.closest('[role="tab"]');
    if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const delta = event.key === 'ArrowLeft' ? -1 : 1;
      let index = (kinds.indexOf(kind) + delta + kinds.length) % kinds.length;
      if (event.key === 'Home') index = 0;
      if (event.key === 'End') index = kinds.length - 1;
      setKind(kinds[index]);
      popup.current.querySelectorAll('[role="tab"]')[index].focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !popup.current.contains(event.target)) return;
    event.preventDefault();
    const buttons = Array.from(popup.current.querySelectorAll('[aria-pressed]'));
    const current = buttons.indexOf(event.target);
    const next = current === -1 ? buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true')
      : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }

  return <div className="im-agent-controls" ref={root} onKeyDown={handleKey}>
    <button type="button" className={'canvas-chat-tool-btn im-agent-trigger' + (compact ? ' is-compact' : '')} aria-label="选择模型" title="选择模型"
      aria-haspopup="dialog" aria-expanded={open === 'models'} aria-controls={open === 'models' ? id : undefined}
      onClick={event => toggle('models', event.currentTarget)}>
      {compact ? <Command size={16} aria-hidden="true" /> : <><Box size={15} aria-hidden="true" /><span>模型</span><ChevronDown size={12} aria-hidden="true" /></>}
    </button>
    {open && <div ref={popup} id={id} className={'im-agent-popover im-agent-popover-' + open} role="dialog"
      aria-label="选择模型">
      <header className="im-agent-popover-header">
        <h3>选择模型</h3>
        <button type="button" aria-label="关闭模型选择" onClick={close}>
          <X size={15} aria-hidden="true" />
        </button>
      </header>
        <div className="im-agent-model-tabs" role="tablist" aria-label="模型类型">
          {kinds.map(type => {
            const MediaIcon = modelIcons[type];
            return <button key={type} id={id + type} type="button" role="tab"
              aria-selected={type === kind} aria-controls={id + '-options'} tabIndex={type === kind ? 0 : -1}
              onClick={() => setKind(type)}><MediaIcon size={14} aria-hidden="true" />{type}</button>;
          })}
        </div>
        <div className="im-agent-model-options" role="tabpanel" id={id + '-options'} aria-labelledby={id + kind}>
          {options.map(name => <button type="button" key={name} className="im-agent-option" aria-pressed={selectedModel === name}
            onClick={() => onModelChange(kind, name)}>
            <span>{name}</span>
            {selectedModel === name && <Check className="im-agent-check" size={16} aria-hidden="true" />}
          </button>)}
        </div>
    </div>}
  </div>;
}
