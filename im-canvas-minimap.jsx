import React, { useId, useMemo, useRef, useState } from 'react';
import { nodeSize } from './im-canvas-human-nodes.js';

const nodeKinds = ['文本', '图片', '视频', '音频', '数字人', '分镜', '剪辑', '其他'];
const mediaKinds = new Map([
  ['text', '文本'], ['image', '图片'], ['video', '视频'], ['audio', '音频'],
  ['person', '数字人'], ['digital-human', '数字人']
]);

function minimapKind(node) {
  if (nodeKinds.includes(node.kind)) return node.kind;
  const type = node.media?.type;
  return (typeof type === 'string' && mediaKinds.get(type.split('/')[0])) || '其他';
}

function overviewBounds(nodes, viewport) {
  let left = viewport.x, top = viewport.y;
  let right = left + viewport.width, bottom = top + viewport.height;
  if (!nodes.length) {
    // Leave room to navigate around the viewport even before any nodes exist.
    const inset = 0.27;
    return [left - viewport.width * inset, top - viewport.height * inset,
      Math.max(1, viewport.width * (1 + 2 * inset)), Math.max(1, viewport.height * (1 + 2 * inset))].join(' ');
  }
  for (const node of nodes) {
    left = Math.min(left, node.x);
    top = Math.min(top, node.y);
    right = Math.max(right, node.x + node.width);
    bottom = Math.max(bottom, node.y + node.height);
  }
  const padding = Math.max(right - left, bottom - top, 1) * 0.06;
  return [left - padding, top - padding, right - left + 2 * padding, bottom - top + 2 * padding].join(' ');
}

function MapPanel({ nodes, compactSizes, viewport, onCenter }) {
  const boxes = useMemo(() => nodes.map(node => ({
    id: node.id, kind: minimapKind(node), x: node.x, y: node.y, ...(compactSizes.get(node.id) || nodeSize(node))
  })), [nodes, compactSizes]);
  const gesture = useRef(null);
  const [dragViewBox, setDragViewBox] = useState(null);
  const viewBox = dragViewBox || overviewBounds(boxes, viewport);

  function start(event) {
    if (event.button !== 0 || gesture.current) return;
    const svg = event.currentTarget;
    const transform = svg.getScreenCTM();
    if (!transform) return;
    const inverse = transform.inverse();
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
    const onFrame = event.target.classList.contains('im-minimap-viewport');
    gesture.current = { id: event.pointerId, inverse,
      offsetX: onFrame ? viewport.x + viewport.width / 2 - point.x : 0,
      offsetY: onFrame ? viewport.y + viewport.height / 2 - point.y : 0 };
    // Keep the map scale stable as the viewport moves beyond its original bounds.
    setDragViewBox(viewBox);
    svg.setPointerCapture(event.pointerId);
    if (!onFrame) onCenter(point.x, point.y);
  }

  function move(event) {
    const drag = gesture.current;
    if (drag?.id !== event.pointerId) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(drag.inverse);
    onCenter(point.x + drag.offsetX, point.y + drag.offsetY);
  }

  function end(event) {
    if (gesture.current?.id !== event.pointerId) return;
    gesture.current = null;
    setDragViewBox(null);
  }

  function panWithKeys(event) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    onCenter(viewport.x + viewport.width * (0.5 + step[0] / 4),
      viewport.y + viewport.height * (0.5 + step[1] / 4));
  }

  return <svg className="im-minimap-panel" viewBox={viewBox} tabIndex={0} role="group"
    aria-label="画布小地图，使用方向键移动视野" onKeyDown={panWithKeys}
    onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
    <rect {...viewport} className="im-minimap-viewport" vectorEffect="non-scaling-stroke" />
    {boxes.map(({ id, kind, ...rect }) => <rect key={id} {...rect} className="im-minimap-node" data-map-kind={kind}>
      <title>{kind}</title>
    </rect>)}
  </svg>;
}

export function CanvasMinimap({ open:controlledOpen, onOpenChange, onTriggerEnter, onTriggerClick, ...props }) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange || setLocalOpen;
  const id = useId();
  const trigger = useRef(null);
  return <div className="im-minimap" onClick={event => event.stopPropagation()} onKeyDown={event => {
    if (event.key !== 'Escape' || !open) return;
    event.stopPropagation();
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }}>
    <button type="button" ref={trigger} aria-label="小地图" aria-expanded={open}
      aria-controls={open ? id : undefined} onPointerEnter={onTriggerEnter}
      onClick={onTriggerClick || (() => setOpen(!open))}>
      <span className="im-view-icon im-view-icon-minimap" aria-hidden="true" />
    </button>
    {open && <div id={id} className="im-minimap-popover"><MapPanel {...props} /></div>}
  </div>;
}
