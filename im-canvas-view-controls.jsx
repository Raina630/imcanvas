import React, { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { canvasPanPointer } from './im-canvas-camera.jsx';
import { ViewOptions } from './im-canvas-view-options.jsx';

function isSpace(event) {
  return event.code === 'Space' || event.key === ' ';
}

export function ViewControls({
  children, options, change, camera, mode, onModeChange, temporaryHand, onTemporaryHandChange,
  zoom, minZoom, maxZoom, onZoomStep, onResetZoom, onFit, onArrange, canArrange = true, shortcutsEnabled = true
}) {
  const rootRef = useRef(null);
  const panelTrigger = useRef(null);
  const held = useRef(false);
  const actions = useRef(null);
  const panelCloseTimer = useRef(null);
  const zoomInputRef = useRef(null);
  const panelId = useId();
  const hintId = useId(), hintRef = useRef(null);
  const [hovered, setHovered] = useState(null), [focused, setFocused] = useState(null);
  const [panel, setPanel] = useState(null);
  const hoverPanel = useRef(null);
  const cancelZoomEdit = useRef(false);
  const [zoomValue, setZoomValue] = useState(String(Math.round(zoom * 100)));
  useEffect(() => {
    if (document.activeElement !== zoomInputRef.current) setZoomValue(String(Math.round(zoom * 100)));
  }, [zoom]);
  useEffect(() => () => clearTimeout(panelCloseTimer.current), []);
  useEffect(() => {
    if (!panel) return;
    const dismiss = event => {
      if (event.type === 'keydown') {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        cancelZoomEdit.current = true;
        panelTrigger.current?.focus({preventScroll:true});
        cancelZoomEdit.current = false;
        setZoomValue(String(Math.round(zoom * 100)));
      } else if (rootRef.current?.contains(event.target)) return;
      closePanel();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, [panel, zoom]);
  function closePanel() {
    cancelPanelClose();
    setPanel(null);
    hoverPanel.current = null;
  }
  function openOnHover(label, event) {
    if (event.pointerType === 'touch') return;
    cancelPanelClose();
    setHovered(null);
    panelTrigger.current = event.currentTarget;
    hoverPanel.current = label;
    setPanel(label);
  }
  function togglePanel(label, event) {
    event.stopPropagation();
    cancelPanelClose();
    panelTrigger.current = event.currentTarget;
    const pin = hoverPanel.current === label;
    hoverPanel.current = null;
    setPanel(pin || panel !== label ? label : null);
    if (event.detail === 0 && panel !== label) requestAnimationFrame(() =>
      rootRef.current?.querySelector('.im-canvas-view-popover button:not(:disabled), .im-canvas-view-popover input, .im-zoom-popover input, .im-minimap-panel')?.focus({preventScroll:true}));
  }
  function trigger(label, icon) {
    return <button type="button" data-option-trigger="" aria-label={label} {...hintProps(label, [])}
      aria-haspopup="dialog" aria-expanded={panel === label} aria-controls={panel === label ? panelId : undefined}
      onPointerEnter={event => openOnHover(label, event)}
      onClick={event => togglePanel(label, event)}><span className={`im-view-icon im-view-icon-${icon}`} aria-hidden="true" /></button>;
  }
  const hintButton = panel ? null : hovered || focused;
  const handActive = temporaryHand || mode === 'hand';
  const modeHint = mode === 'hand' ? '切换到选择工具' : '切换到抓手工具';
  const modeHintActive = hintButton?.classList.contains('im-view-mode');
  const hintText = modeHintActive ? modeHint : hintButton?.dataset.viewHint;
  const hintKeys = modeHintActive ? (mode === 'hand' ? 'V' : 'H') : hintButton?.dataset.viewKeys;
  const canZoomOut = minZoom == null || zoom > minZoom + 0.000001;
  const canZoomIn = maxZoom == null || zoom < maxZoom - 0.000001;

  function cancelPanelClose() {
    clearTimeout(panelCloseTimer.current);
    panelCloseTimer.current = null;
  }
  function schedulePanelClose(event) {
    if (!hoverPanel.current || event.pointerType === 'touch') return;
    cancelPanelClose();
    panelCloseTimer.current = setTimeout(() => {
      panelCloseTimer.current = null;
      if (hoverPanel.current) {
        setPanel(null);
        hoverPanel.current = null;
      }
    }, 160);
  }
  function changeZoom(value) {
    const text = String(value).trim();
    const percent = Number(text);
    if (!text || !Number.isFinite(percent)) {
      setZoomValue(String(Math.round(zoom * 100)));
      return;
    }
    const applied = Math.max(Math.min(minZoom, zoom) * 100, Math.min(maxZoom * 100, percent));
    camera.zoomAt(applied / 100);
    setZoomValue(String(Math.round(applied)));
  }

  useLayoutEffect(() => {
    if (!hintButton) return;
    const host = rootRef.current, hint = hintRef.current;
    function place() {
      const anchor = hintButton.getBoundingClientRect(), bounds = host.getBoundingClientRect();
      const centered = anchor.left - bounds.left + (anchor.width - hint.offsetWidth) / 2;
      hint.style.left = Math.max(0, Math.min(centered, bounds.width - hint.offsetWidth)) + 'px';
    }
    place();
    const resize = new ResizeObserver(place);
    resize.observe(host); resize.observe(hintButton); resize.observe(hint);
    return () => resize.disconnect();
  }, [hintButton]);

  useLayoutEffect(() => {
    actions.current = { onModeChange, onTemporaryHandChange, onZoomStep, onResetZoom, onFit, shortcutsEnabled, canZoomOut, canZoomIn };
    if (!shortcutsEnabled && held.current) {
      held.current = false;
      onTemporaryHandChange(false);
    }
  });

  useEffect(() => {
    let overlaySpaceDrag = false;
    function isOverlaySpace(event) {
      const target = event.target;
      return isSpace(event) && target instanceof Element && target.closest('button') &&
        target.closest('[data-node-anchored="true"], .canvas-node-prompt-anchor, .canvas-node-config, .canvas-selection-toolbar');
    }
    function releaseHand() {
      if (!held.current) return;
      held.current = false;
      actions.current.onTemporaryHandChange(false);
    }
    function keyDown(event) {
      const a = actions.current;
      if (!a.shortcutsEnabled || event.defaultPrevented || event.isComposing ||
          event.altKey || document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])')) return;
      const target = event.target;
      const editor = rootRef.current?.closest('.canvas-editor');
      const overlaySpace = isOverlaySpace(event);
      if (target instanceof Element && !overlaySpace) {
        if (editor && target !== document.body && target !== document.documentElement && !editor.contains(target)) return;
        if (target.isContentEditable || target.closest('.im-canvas-view-popover, .im-zoom-popover, form, input, textarea, select, [role="textbox"], [role="combobox"], [role="slider"], [role="menu"], [role="listbox"], [data-canvas-side-panel], .canvas-chat-panel, [inert]')) return;
      }
      let key = event.key.toLowerCase();
      if (event.metaKey || event.ctrlKey) {
        const zoomIn = key === '+' || key === '=' || event.code === 'Equal' || event.code === 'NumpadAdd';
        const zoomOut = key === '-' || key === '_' || event.code === 'Minus' || event.code === 'NumpadSubtract';
        const fit = key === '0' || event.code === 'Digit0' || event.code === 'Numpad0';
        if (zoomIn || zoomOut || fit) {
          event.preventDefault();
          if (zoomIn && a.canZoomIn) a.onZoomStep(1);
          else if (zoomOut && a.canZoomOut) a.onZoomStep(-1);
          else if (fit) a.onFit();
        }
        return;
      }
      // Some IMEs expose only the physical bracket key when the canvas has focus.
      if (!event.shiftKey && (key === 'process' || key === 'unidentified')) {
        if (event.code === 'BracketLeft') key = '[';
        if (event.code === 'BracketRight') key = ']';
      }
      const leftBracket = key === '[' || key === '【';
      const rightBracket = key === ']' || key === '】';
      if (event.keyCode === 229 && !leftBracket && !rightBracket) return;
      if (isSpace(event)) {
        if (event.shiftKey || (!overlaySpace && target.closest?.('button, a[href], summary, [role="button"], audio[controls], video[controls]'))) return;
        if (!overlaySpace) event.preventDefault();
        if (!held.current) { held.current = true; a.onTemporaryHandChange(true); }
        return;
      }
      if (rightBracket || key === '+' || (!event.shiftKey && key === '=')) {
        event.preventDefault();
        if (a.canZoomIn) a.onZoomStep(1);
      } else if (leftBracket || (!event.shiftKey && key === '-')) {
        event.preventDefault();
        if (a.canZoomOut) a.onZoomStep(-1);
      } else if (key === '1' || (event.shiftKey && event.code === 'Digit1') || (!event.shiftKey && key === 'f')) {
        event.preventDefault(); a.onFit();
      } else if (!event.shiftKey && key === '0') {
        event.preventDefault(); a.onResetZoom();
      } else if (!event.shiftKey && (key === 'v' || key === 'h')) {
        event.preventDefault(); a.onModeChange(key === 'v' ? 'select' : 'hand');
      }
    }
    // Node editors can stop bubbling at the prompt boundary. Observe only this
    // shortcut in capture, leaving a regular Space press to activate the button.
    const captureSpace = event => { if (isOverlaySpace(event)) keyDown(event); };
    const noteDrag = event => {
      if (held.current && canvasPanPointer(event)) overlaySpaceDrag = true;
    };
    const keyUp = event => {
      if (!isSpace(event)) return;
      if (overlaySpaceDrag) event.preventDefault();
      overlaySpaceDrag = false;
      releaseHand();
    };
    const visibility = () => { if (document.hidden) releaseHand(); };
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keydown', captureSpace, true);
    window.addEventListener('keyup', keyUp, true);
    window.addEventListener('pointerdown', noteDrag, true);
    window.addEventListener('blur', releaseHand);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keydown', captureSpace, true);
      window.removeEventListener('keyup', keyUp, true);
      window.removeEventListener('pointerdown', noteDrag, true);
      window.removeEventListener('blur', releaseHand);
      document.removeEventListener('visibilitychange', visibility);
      releaseHand();
    };
  }, []);

  useEffect(() => {
    if (!hintButton) return;
    const escape = event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      setHovered(null); setFocused(null);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [hintButton]);

  function refocusCanvas(event) {
    if (event.detail > 0) rootRef.current?.closest('.canvas-editor-body')?.querySelector('.canvas-viewport')?.focus({preventScroll:true});
  }

  function hintProps(label, keys) {
    return {'data-view-hint':label, 'data-view-keys':keys.join(' '), 'aria-describedby':hintText === label ? hintId : undefined};
  }
  return <div className="im-view-controls" ref={rootRef}
    onPointerEnter={cancelPanelClose}
    onPointerOver={event => {
      if (event.pointerType === 'touch') return;
      if (!event.target.closest('[role="tooltip"]')) setHovered(event.target.closest('[data-view-hint]'));
    }}
    onPointerLeave={event => { setHovered(null); schedulePanelClose(event); }}
    onFocusCapture={event => {
      if (event.target.closest('.im-canvas-view-popover, .im-zoom-popover, .im-minimap-popover')) hoverPanel.current = null;
      const button = event.target.matches('button[data-view-hint]:focus-visible') ? event.target : null;
      if (button) setHovered(null);
      setFocused(button);
    }}
    onBlurCapture={() => setFocused(null)}>
    <div className="im-view-bar" role="group" aria-label="画布视图工具" onClick={refocusCanvas}>
      {children && cloneElement(children, { open:panel === '小地图',
        onOpenChange:open => { if (!open) closePanel(); },
        onTriggerEnter:event => openOnHover('小地图', event),
        onTriggerClick:event => togglePanel('小地图', event) })}
      <button type="button" className="im-view-mode" aria-label={(handActive ? '当前抓手工具，' : '当前选择工具，') + modeHint}
        {...hintProps(modeHint, [mode === 'hand' ? 'V' : 'H'])} aria-keyshortcuts="V H" data-hand={handActive}
        onPointerEnter={event => { if (panel && event.pointerType !== 'touch') closePanel(); }}
        onMouseDown={event => {
          if (document.activeElement?.closest('[data-node-anchored="true"], .canvas-node-prompt-anchor, .im-node-settings-popup, .canvas-node-color-popover')) event.preventDefault();
        }}
        onClick={() => { onModeChange(mode === 'hand' ? 'select' : 'hand'); closePanel(); }}>
        <span className="im-view-icon im-view-icon-select" aria-hidden="true" />
        <span className="im-view-icon im-view-icon-hand" aria-hidden="true" />
      </button>
      <span className="im-view-divider" aria-hidden="true" />
      <button type="button" className="im-view-percent"
        aria-label={`缩放设置，当前缩放 ${Math.round(zoom * 100)}%`} aria-haspopup="dialog"
        aria-expanded={panel === '缩放设置'} aria-controls={panel === '缩放设置' ? `${panelId}-zoom` : undefined}
        onPointerEnter={event => openOnHover('缩放设置', event)}
        onClick={event => togglePanel('缩放设置', event)}>{Math.round(zoom * 100)}%</button>
      {trigger('视角书签', 'bookmarks')}
      <span className="im-view-divider" aria-hidden="true" />
      {trigger('画布设置', 'settings')}
    </div>
    {panel === '缩放设置' && <section id={`${panelId}-zoom`} className="im-zoom-popover" role="dialog" aria-label="缩放设置">
      <form className="im-zoom-value" onSubmit={event => {
        event.preventDefault(); changeZoom(zoomValue); closePanel();
      }}>
        <input ref={zoomInputRef} aria-label="缩放比例" inputMode="numeric" value={zoomValue}
          onChange={event => setZoomValue(event.target.value)} onBlur={() => {
            if (!cancelZoomEdit.current && zoomValue !== String(Math.round(zoom * 100))) changeZoom(zoomValue);
          }} />
        <span>%</span>
      </form>
      <button type="button" className="im-zoom-action" disabled={!canZoomIn} onClick={() => {
        actions.current?.onZoomStep(1); closePanel();
      }}>
        <span>放大</span><kbd>⌘ +</kbd>
      </button>
      <button type="button" className="im-zoom-action" disabled={!canZoomOut} onClick={() => {
        actions.current?.onZoomStep(-1); closePanel();
      }}>
        <span>缩小</span><kbd>⌘ −</kbd>
      </button>
      <button type="button" className="im-zoom-action" onClick={() => {
        actions.current?.onFit(); closePanel();
      }}>
        <span>适合屏幕</span><kbd>⌘ 0</kbd>
      </button>
      <div className="im-zoom-presets" role="group" aria-label="常用缩放比例">
        {[50, 100, 200].map(value => <button key={value} type="button" aria-pressed={Math.round(zoom * 100) === value}
          disabled={value / 100 > maxZoom} onClick={() => {changeZoom(value); closePanel();}}>{`缩放至 ${value}%`}</button>)}
      </div>
    </section>}
    {['视角书签', '画布设置'].includes(panel) && <ViewOptions id={panelId} key={panel} panel={panel} options={options} change={change} camera={camera}
      onArrange={onArrange} canArrange={canArrange} close={() => {
        closePanel();
        rootRef.current?.closest('.canvas-editor-body')?.querySelector('.canvas-viewport')?.focus({preventScroll:true});
      }}/>}
    {hintButton && <div ref={hintRef} id={hintId} className="im-view-hint" role="tooltip">
      {hintText}{hintKeys?.split(' ').filter(Boolean).map(key => <kbd key={key}>{key}</kbd>)}
    </div>}
  </div>;
}
