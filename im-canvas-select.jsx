import React, { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CanvasOverlayCamera, preservesCanvasOverlay } from './im-canvas-camera.jsx';
import { Check, ChevronDown } from 'lucide-react';

export default function CanvasSelect({
  options, value, onChange, ariaLabel, ariaLabelledBy, className = '', compact = false, icon = null, align = 'start',
  menuClassName = '', menuWidth, menuMaxHeight = 280, menuGap = 6, placement = 'below', chevron, checkIcon,
}) {
  const root = useRef(null);
  const cameraView = useContext(CanvasOverlayCamera);
  const positionMenu = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const optionRefs = useRef([]);
  const hoverCloseTimer = useRef(null);
  const [open, setOpen] = useState(false);
  const [openMode, setOpenMode] = useState(null);
  const [position, setPosition] = useState(null);
  const listId = useId();
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === value));
  const selected = options[selectedIndex];

  function close({ restoreFocus = false } = {}) {
    clearTimeout(hoverCloseTimer.current);
    setOpenMode(null);
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }

  function cancelHoverClose() {
    clearTimeout(hoverCloseTimer.current);
  }

  function openFromHover(event) {
    if (event.pointerType === 'touch' || openMode === 'click' || openMode === 'keyboard') return;
    cancelHoverClose();
    if (!open) {
      setOpenMode('hover');
      setOpen(true);
    }
  }

  function scheduleHoverClose() {
    cancelHoverClose();
    if (openMode !== 'hover') return;
    hoverCloseTimer.current = setTimeout(() => {
      setOpen(false);
      setOpenMode(null);
    }, 160);
  }

  useLayoutEffect(() => {
    if (!open) return;
    const placeMenu = () => {
      const anchor = trigger.current?.getBoundingClientRect();
      const popup = menu.current;
      if (!anchor || !popup) return;
      const margin = 12;
      const maxHeight = Math.max(96, Math.min(menuMaxHeight, window.innerHeight - margin * 2));
      const height = Math.min(popup.scrollHeight, maxHeight);
      const fitsAbove = anchor.top - menuGap - height >= margin;
      const fitsBelow = anchor.bottom + menuGap + height <= window.innerHeight - margin;
      const nodeAnchored = Boolean(trigger.current.closest('.canvas-node-prompt-anchor'));
      const openAbove = nodeAnchored ? placement === 'above' : fitsAbove && (placement === 'above' || !fitsBelow);
      const width = Math.min(menuWidth ?? (compact ? Math.max(anchor.width, 136) : anchor.width), window.innerWidth - margin * 2);
      const leftEdge = align === 'center' ? anchor.left + (anchor.width - width) / 2 : align === 'end' ? anchor.right - width : anchor.left;
      const left = nodeAnchored ? leftEdge : Math.max(margin, Math.min(leftEdge, window.innerWidth - width - margin));
      const top = openAbove ? anchor.top - menuGap - height : nodeAnchored ? anchor.bottom + menuGap : Math.min(anchor.bottom + menuGap, window.innerHeight - height - margin);
      setPosition({ top, left, width, maxHeight });
    };
    positionMenu.current = placeMenu;
    placeMenu();
    if (openMode !== 'hover') {
      const activeOption = optionRefs.current[selectedIndex];
      activeOption?.focus({ preventScroll: true });
      if (openMode === 'keyboard') activeOption?.scrollIntoView({ block: 'nearest' });
    }
    const update = () => placeMenu();
    window.addEventListener('resize', update);
    document.addEventListener('scroll', update, true);
    return () => {
      positionMenu.current = null;
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', update, true);
    };
  }, [open, openMode, selectedIndex, options.length, compact, align, menuWidth, menuMaxHeight, menuGap, placement]);

  useLayoutEffect(() => { if (trigger.current?.closest('.canvas-node-prompt-anchor')) positionMenu.current?.(); }, [cameraView]);

  useEffect(() => () => clearTimeout(hoverCloseTimer.current), []);

  useEffect(() => {
    if (!open) return;
    const isInside = target => root.current?.contains(target) || menu.current?.contains(target);
    const onPointerDown = event => {
      if (trigger.current?.closest('.canvas-node-prompt-anchor') && preservesCanvasOverlay(event)) return;
      if (!isInside(event.target)) close();
    };
    const onFocusIn = event => { if (!isInside(event.target)) close(); };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [open]);

  function focusOption(index) {
    const bounded = Math.max(0, Math.min(index, options.length - 1));
    optionRefs.current[bounded]?.focus({ preventScroll: true });
    optionRefs.current[bounded]?.scrollIntoView({ block: 'nearest' });
  }

  function onTriggerKeyDown(event) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    setOpenMode('keyboard');
    if (open) focusOption(selectedIndex);
    else setOpen(true);
  }

  function onMenuKeyDown(event) {
    event.stopPropagation();
    const index = optionRefs.current.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') { event.preventDefault(); focusOption((index + 1) % options.length); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); focusOption((index - 1 + options.length) % options.length); }
    else if (event.key === 'Home') { event.preventDefault(); focusOption(0); }
    else if (event.key === 'End') { event.preventDefault(); focusOption(options.length - 1); }
    else if (event.key === 'Escape') { event.preventDefault(); close({ restoreFocus: true }); }
  }

  const host = open && typeof document !== 'undefined' ? trigger.current?.closest('dialog') || document.body : null;
  const popup = open && host && <div id={listId} ref={menu} className={`canvas-select-menu ${menuClassName}`.trim()} role="listbox"
    aria-label={ariaLabel || selected?.label} data-camera-ignore="" onKeyDown={onMenuKeyDown}
    onPointerEnter={cancelHoverClose} onPointerLeave={scheduleHoverClose}
    style={position ? { top: position.top, left: position.left, width: position.width, maxHeight: position.maxHeight } : undefined}>
    {options.map((option, index) => <button key={option.value} type="button" role="option" className="canvas-select-option"
      aria-selected={option.value === value} tabIndex={-1} ref={element => { optionRefs.current[index] = element; }}
      onClick={() => { onChange(option.value); close({ restoreFocus: true }); }}>
      <span>{option.label}</span>{option.value === value && (checkIcon ?? <Check size={16} aria-hidden="true" />)}
    </button>)}
  </div>;

  return <div ref={root} onPointerEnter={openFromHover} onPointerLeave={scheduleHoverClose}
    className={`canvas-select ${compact ? 'canvas-select--compact' : ''} ${className}`.trim()}
    data-open={open ? 'true' : undefined} data-active={compact && value ? 'true' : undefined}>
    <button ref={trigger} type="button" className="canvas-select-trigger" role="combobox"
      aria-label={ariaLabel} aria-labelledby={ariaLabelledBy} aria-valuetext={selected?.label}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
      title={ariaLabel || selected?.label} onClick={event => {
        cancelHoverClose();
        if (open && openMode === 'hover') setOpenMode('click');
        else if (open) close();
        else { setOpenMode(event.detail ? 'click' : 'keyboard'); setOpen(true); }
      }} onKeyDown={onTriggerKeyDown}>
      {icon}
      {!compact && <span>{selected?.triggerLabel || selected?.label || ''}</span>}
      {!compact && (chevron ?? <ChevronDown size={17} aria-hidden="true" />)}
    </button>
    {popup && createPortal(popup, host)}
  </div>;
}
