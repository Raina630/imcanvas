import { createContext, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const CanvasOverlayCamera = createContext(null);

export function canvasPanPointer(event) {
  const target = event.target;
  const viewport = target.closest?.('.canvas-viewport');
  if (!viewport || target.closest(controls) || target.closest('.canvas-editor-center')) return false;
  if (event.button === 1) return true;
  if (event.button !== 0) return false;
  if (viewport.classList.contains('is-space-hand')) return true;
  if (target.closest('[data-canvas-node], [data-canvas-group], [data-canvas-edge], [data-edge-end]')) return false;
  if (event.shiftKey || event.metaKey || event.ctrlKey) return false;
  return viewport.classList.contains('is-hand') || event.pointerType === 'touch';
}

export function preservesCanvasOverlay(event) {
  return canvasPanPointer(event) || Boolean(event.target.closest?.('.im-view-mode'));
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;
export const DEFAULT_CANVAS_ZOOM = 0.88;
const origin = {x: 0, y: 0, scale: DEFAULT_CANVAS_ZOOM};
const defaultPadding = {left: 24, top: 24, right: 24, bottom: 24};
const controls = 'input, textarea, select, button, [contenteditable="true"], dialog, [role="dialog"], [role="menu"], [data-camera-ignore], .im-zoom-popover, .canvas-directory-menu, .canvas-node-type-picker, .canvas-node-config, .canvas-selection-toolbar, .canvas-node-color-popover';

function validView(value) {
  return value && Number.isFinite(value.x) && Number.isFinite(value.y) &&
    Number.isFinite(value.scale) && value.scale > 0 && value.scale <= MAX_ZOOM;
}

function readView(key, fallback) {
  if (key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (validView(saved)) return saved;
    } catch { /* A view remains usable when local storage is unavailable. */ }
  }
  return validView(fallback) ? fallback : origin;
}

function viewportRect(element) {
  if (!element) return {left: 0, top: 0, width: 0, height: 0};
  const rect = element.getBoundingClientRect();
  return {left: rect.left + element.clientLeft, top: rect.top + element.clientTop,
    width: element.clientWidth, height: element.clientHeight};
}

// A fit can legitimately put a widely dispersed graph below the interactive zoom range.
// While there, positive zoom steps start at the actual scale, and negative steps keep it.
function manualScale(requested, current) {
  return Math.min(MAX_ZOOM, Math.max(Math.min(current, MIN_ZOOM), requested));
}

function anchored(view, scale, beforeX, beforeY, afterX = beforeX, afterY = beforeY) {
  return {x: afterX - (beforeX - view.x) * scale / view.scale,
    y: afterY - (beforeY - view.y) * scale / view.scale, scale};
}

function touchPair(points) {
  const [a, b] = points.values();
  return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(b.x - a.x, b.y - a.y)};
}

export function useCanvasCamera(viewportRef, options = {}) {
  const {storageKey} = options;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [view, setView] = useState(() => readView(storageKey, options.initialCamera));
  const latest = useRef(view);
  const frame = useRef(null);
  const saveTimer = useRef(null);
  const dirty = useRef(false);
  const pinching = useRef(false);

  function save(key) {
    clearTimeout(saveTimer.current);
    if (!dirty.current || !key) return;
    try { localStorage.setItem(key, JSON.stringify(latest.current)); dirty.current = false; }
    catch { /* Camera persistence is optional and independent of document saves. */ }
  }

  function update(next) {
    const prev = latest.current;
    if (!validView(next) || (next.x === prev.x && next.y === prev.y && next.scale === prev.scale)) return;
    latest.current = next;
    if (frame.current === null) {
      frame.current = requestAnimationFrame(() => { frame.current = null; setView(latest.current); });
    }
    if (storageKey) {
      dirty.current = true;
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => save(storageKey), 250);
    }
  }

  useLayoutEffect(() => {
    latest.current = readView(storageKey, optionsRef.current.initialCamera);
    setView(latest.current);
    dirty.current = false;
    const flush = () => save(storageKey);
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      window.removeEventListener('pagehide', flush);
    };
  }, [storageKey]);

  function clientToWorld(clientX, clientY) {
    const rect = viewportRect(viewportRef.current), {x, y, scale} = latest.current;
    return {x: (clientX - rect.left - x) / scale, y: (clientY - rect.top - y) / scale};
  }
  function worldToClient(worldX, worldY) {
    const rect = viewportRect(viewportRef.current), {x, y, scale} = latest.current;
    return {x: rect.left + x + worldX * scale, y: rect.top + y + worldY * scale};
  }
  function getWorldViewport() {
    const rect = viewportRect(viewportRef.current), {x, y, scale} = latest.current;
    return {x: -x / scale, y: -y / scale, width: rect.width / scale, height: rect.height / scale};
  }
  function centerOn(worldX, worldY, localX, localY) {
    const rect = viewportRect(viewportRef.current), scale = latest.current.scale;
    update({x: (localX ?? rect.width / 2) - worldX * scale,
      y: (localY ?? rect.height / 2) - worldY * scale, scale});
  }
  function panBy(dx, dy) {
    const v = latest.current;
    update({...v, x: v.x + dx, y: v.y + dy});
  }
  function zoomAt(scale, clientX, clientY) {
    if (!Number.isFinite(scale) || scale <= 0) return;
    const rect = viewportRect(viewportRef.current), v = latest.current;
    update(anchored(v, manualScale(scale, v.scale),
      clientX == null ? rect.width / 2 : clientX - rect.left,
      clientY == null ? rect.height / 2 : clientY - rect.top));
  }
  function zoomBy(factor, clientX, clientY) {
    zoomAt(latest.current.scale * factor, clientX, clientY);
  }
  function fitBounds(bounds, padding = defaultPadding, maxScale = MAX_ZOOM) {
    const {width, height} = viewportRect(viewportRef.current);
    if (!bounds || width <= 0 || height <= 0 || bounds.width < 0 || bounds.height < 0) return;
    const left = Math.min(width - 1, Math.max(0, padding.left || 0));
    const top = Math.min(height - 1, Math.max(0, padding.top || 0));
    const availableWidth = Math.max(1, width - left - Math.max(0, padding.right || 0));
    const availableHeight = Math.max(1, height - top - Math.max(0, padding.bottom || 0));
    const scale = Math.min(MAX_ZOOM, maxScale, availableWidth / Math.max(1, bounds.width), availableHeight / Math.max(1, bounds.height));
    update({x: left + availableWidth / 2 - (bounds.x + bounds.width / 2) * scale,
      y: top + availableHeight / 2 - (bounds.y + bounds.height / 2) * scale, scale});
  }

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const touches = new Map();
    let suppressClick = false;
    const ignored = event => Boolean(event.target.closest?.(controls)) && !event.target.closest?.('.canvas-node-connect-handle');
    const stop = event => { if (event.cancelable) event.preventDefault(); event.stopPropagation(); };
    function wheel(event) {
      const overMinimap = Boolean(event.target.closest?.('.im-minimap-panel'));
      const overViewport = el.contains(event.target);
      const zoomGesture = event.ctrlKey || event.metaKey;
      if ((!overViewport && !overMinimap) || (overMinimap && !overViewport && !zoomGesture) ||
          (ignored(event) && !overMinimap) || event.defaultPrevented) return;
      event.preventDefault();
      const line = event.deltaMode === 1;
      const dx = event.deltaX * (line ? 16 : event.deltaMode === 2 ? el.clientWidth : 1);
      const dy = event.deltaY * (line ? 16 : event.deltaMode === 2 ? el.clientHeight : 1);
      if (zoomGesture) {
        const factor = Math.exp(-Math.max(-180, Math.min(180, dy)) * 0.008);
        if (overMinimap) zoomBy(factor);
        else zoomBy(factor, event.clientX, event.clientY);
      } else if (event.shiftKey && !dx) panBy(-dy, 0);
      else panBy(-dx, -dy);
    }
    function down(event) {
      if (!el.contains(event.target)) return;
      if (!pinching.current) suppressClick = false;
      if (event.pointerType !== 'touch' || ignored(event)) return;
      touches.set(event.pointerId, {x: event.clientX, y: event.clientY});
      if (touches.size < 2 && !pinching.current) return;
      if (!pinching.current) {
        pinching.current = true;
        suppressClick = true;
        optionsRef.current.onGestureStart?.();
      }
      stop(event);
    }
    function move(event) {
      if (!touches.has(event.pointerId)) return;
      const before = pinching.current && touches.size >= 2 ? touchPair(touches) : null;
      touches.set(event.pointerId, {x: event.clientX, y: event.clientY});
      if (!pinching.current) return;
      stop(event);
      if (!before) return;
      const after = touchPair(touches);
      const rect = viewportRect(el), v = latest.current;
      const ratio = before.distance >= 1 && after.distance >= 1 ? after.distance / before.distance : 1;
      update(anchored(v, manualScale(v.scale * ratio, v.scale),
        before.x - rect.left, before.y - rect.top, after.x - rect.left, after.y - rect.top));
    }
    function end(event) {
      if (!touches.delete(event.pointerId) || !pinching.current) return;
      stop(event);
      if (!touches.size) pinching.current = false;
    }
    function click(event) {
      if (suppressClick && event.detail) { suppressClick = false; stop(event); }
    }
    function cancel() { touches.clear(); pinching.current = false; suppressClick = false; }
    function visibility() { if (document.hidden) cancel(); }
    // Track moves and releases at the window, even when the first finger was captured
    // by a node or slid outside the viewport. Single-pointer behavior stays with the editor.
    window.addEventListener('wheel', wheel, {passive: false});
    window.addEventListener('pointerdown', down, true);
    el.addEventListener('click', click, true);
    window.addEventListener('pointermove', move, {capture: true, passive: false});
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      cancel();
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('pointerdown', down, true);
      el.removeEventListener('click', click, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [viewportRef, storageKey]);

  return { view, restoreView:update, worldStyle: {transformOrigin: '0 0', transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`},
    clientToWorld, worldToClient, getWorldViewport, centerOn, panBy, zoomBy, zoomAt, fitBounds,
    reset: () => update(origin), gestureActive: () => pinching.current };
}
