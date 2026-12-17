import { nodeBounds, nodeSize, titleSpace } from './im-canvas-human-nodes.js';

const GAP = 56;
const KIND_ORDER = new Map(['图片', '视频', '音频', '文本', '分镜'].map((kind, index) => [kind, index]));

function makeUnits(nodes, measuredSizes) {
  const units = new Map();
  for (const node of nodes) {
    const key = node.groupId ? `group:${node.groupId}` : `node:${node.id}`;
    const unit = units.get(key) || { id:key, nodes:[], locked:false };
    const size = measuredSizes?.get(node.id) || nodeSize(node);
    const box = nodeBounds(node);
    if (measuredSizes?.has(node.id)) {
      box.width = size.width;
      box.height = size.height;
    }
    unit.nodes.push(node);
    unit.locked ||= !!node.locked;
    unit.left = Math.min(unit.left ?? Infinity, box.x);
    unit.top = Math.min(unit.top ?? Infinity, box.y);
    unit.right = Math.max(unit.right ?? -Infinity, box.x + box.width);
    unit.bottom = Math.max(unit.bottom ?? -Infinity, box.y + box.height);
    units.set(key, unit);
  }
  return [...units.values()].map(unit => {
    const grouped = unit.id.startsWith('group:');
    const left = unit.left - (grouped ? 12 : 0);
    const top = unit.top - (grouped ? titleSpace + 12 : 0);
    const right = unit.right + (grouped ? 12 : 0);
    const bottom = unit.bottom + (grouped ? 12 : 0);
    return { ...unit, bounds:{ x:left, y:top, width:right-left, height:bottom-top } };
  });
}

function hasClearance(candidate, occupied, gap = GAP) {
  return occupied.some(box => candidate.x < box.x + box.width + gap &&
    candidate.x + candidate.width + gap > box.x && candidate.y < box.y + box.height + gap &&
    candidate.y + candidate.height + gap > box.y);
}

function gridPlace(units, orderedUnits, { startX, startY, columns }) {
  const locked = units.filter(unit => unit.locked).map(unit => unit.bounds);
  const moving = orderedUnits.filter(unit => !unit.locked);
  if (!moving.length) return new Map();
  const cellWidth = Math.max(...moving.map(unit => unit.bounds.width), 190) + GAP;
  const cellHeight = Math.max(...moving.map(unit => unit.bounds.height), 80) + GAP;
  const occupied = [...locked];
  const positions = new Map();
  let slot = 0;
  for (const unit of moving) {
    let candidate;
    do {
      candidate = {
        x:startX + (slot % columns) * cellWidth,
        y:startY + Math.floor(slot / columns) * cellHeight,
        width:unit.bounds.width, height:unit.bounds.height,
      };
      slot++;
    } while (hasClearance(candidate, occupied));
    positions.set(unit.id, candidate);
    occupied.push(candidate);
  }
  return positions;
}

function kindForUnit(unit) {
  const kinds = [...new Set(unit.nodes.map(node => node.kind))];
  return kinds.length === 1 ? kinds[0] : '混合';
}

function compareByName(a, b) {
  const aNode = [...a.nodes].sort((left, right) => (KIND_ORDER.get(left.kind) ?? 99) - (KIND_ORDER.get(right.kind) ?? 99) ||
    (left.title || left.humanPromptTitle || '').localeCompare(right.title || right.humanPromptTitle || '', 'zh-CN', { numeric:true }))[0];
  const bNode = [...b.nodes].sort((left, right) => (KIND_ORDER.get(left.kind) ?? 99) - (KIND_ORDER.get(right.kind) ?? 99) ||
    (left.title || left.humanPromptTitle || '').localeCompare(right.title || right.humanPromptTitle || '', 'zh-CN', { numeric:true }))[0];
  return (KIND_ORDER.get(aNode?.kind) ?? 99) - (KIND_ORDER.get(bNode?.kind) ?? 99) ||
    (aNode?.title || aNode?.humanPromptTitle || '').localeCompare(bNode?.title || bNode?.humanPromptTitle || '', 'zh-CN', { numeric:true }) ||
    a.id.localeCompare(b.id);
}

function typeLayout(units) {
  const startX = Math.min(...units.map(unit => unit.bounds.x));
  const startY = Math.min(...units.map(unit => unit.bounds.y));
  const columnWidth = Math.max(...units.map(unit => unit.bounds.width), 190) + GAP * 1.6;
  const categories = new Map();
  for (const unit of units) {
    const kind = kindForUnit(unit);
    const order = KIND_ORDER.get(kind) ?? (kind === '数字人' ? 5 : 6);
    if (!categories.has(order)) categories.set(order, []);
    categories.get(order).push(unit);
  }
  const locked = units.filter(unit => unit.locked).map(unit => unit.bounds);
  const occupied = [...locked];
  const positions = new Map();
  let column = 0;
  for (const [, category] of [...categories].sort((a, b) => a[0] - b[0])) {
    category.sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x || a.id.localeCompare(b.id));
    let y = startY;
    const x = startX + column++ * columnWidth;
    for (const unit of category) {
      if (unit.locked) continue;
      let candidate = { x, y, width:unit.bounds.width, height:unit.bounds.height };
      while (hasClearance(candidate, occupied)) {
        y += Math.max(48, Math.min(unit.bounds.height, 220) + GAP);
        candidate = { ...candidate, y };
      }
      positions.set(unit.id, candidate);
      occupied.push(candidate);
      y = candidate.y + candidate.height + GAP;
    }
  }
  return positions;
}

function lineageDepths(units, edges) {
  const unitByNode = new Map();
  units.forEach(unit => unit.nodes.forEach(node => unitByNode.set(node.id, unit.id)));
  const adjacency = new Map(units.map(unit => [unit.id, new Set()]));
  for (const edge of edges) {
    const from = unitByNode.get(edge.from), to = unitByNode.get(edge.to);
    if (from && to && from !== to) adjacency.get(from).add(to);
  }

  let nextIndex = 0;
  const indices = new Map(), low = new Map(), stack = [], stacked = new Set(), components = [];
  function visit(id) {
    indices.set(id, nextIndex); low.set(id, nextIndex++);
    stack.push(id); stacked.add(id);
    for (const child of adjacency.get(id)) {
      if (!indices.has(child)) { visit(child); low.set(id, Math.min(low.get(id), low.get(child))); }
      else if (stacked.has(child)) low.set(id, Math.min(low.get(id), indices.get(child)));
    }
    if (low.get(id) === indices.get(id)) {
      const component = [];
      let child;
      do { child = stack.pop(); stacked.delete(child); component.push(child); } while (child !== id);
      components.push(component);
    }
  }
  units.forEach(unit => { if (!indices.has(unit.id)) visit(unit.id); });
  const componentFor = new Map();
  components.forEach((component, index) => component.forEach(id => componentFor.set(id, index)));
  const outgoing = components.map(() => new Set()), incoming = components.map(() => 0);
  for (const [from, children] of adjacency) for (const to of children) {
    const source = componentFor.get(from), destination = componentFor.get(to);
    if (source !== destination && !outgoing[source].has(destination)) {
      outgoing[source].add(destination); incoming[destination]++;
    }
  }
  const queue = incoming.map((count, index) => count === 0 ? index : -1).filter(index => index >= 0);
  const depth = components.map(() => 0);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const source = queue[cursor];
    for (const destination of outgoing[source]) {
      depth[destination] = Math.max(depth[destination], depth[source] + 1);
      if (--incoming[destination] === 0) queue.push(destination);
    }
  }
  return new Map(units.map(unit => [unit.id, depth[componentFor.get(unit.id)]]));
}

function lineageLayout(units, edges) {
  const depths = lineageDepths(units, edges);
  const layers = new Map();
  for (const unit of units) {
    const depth = depths.get(unit.id) || 0;
    if (!layers.has(depth)) layers.set(depth, []);
    layers.get(depth).push(unit);
  }
  const maxDepth = Math.max(...layers.keys());
  const layerWidths = Array.from({ length:maxDepth + 1 }, (_, depth) => Math.max(190,
    ...(layers.get(depth) || []).map(unit => unit.bounds.width)));
  const xByDepth = [];
  let nextX = Math.min(...units.map(unit => unit.bounds.x));
  for (let depth = 0; depth <= maxDepth; depth++) {
    xByDepth[depth] = nextX;
    nextX += layerWidths[depth] + GAP * 1.5;
  }
  const startY = Math.min(...units.map(unit => unit.bounds.y));
  const occupied = units.filter(unit => unit.locked).map(unit => unit.bounds);
  const positions = new Map();
  for (const [depth, layer] of [...layers].sort((a, b) => a[0] - b[0])) {
    layer.sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x || a.id.localeCompare(b.id));
    let y = startY;
    for (const unit of layer) {
      if (unit.locked) continue;
      let candidate = { x:xByDepth[depth], y, width:unit.bounds.width, height:unit.bounds.height };
      while (hasClearance(candidate, occupied)) {
        y += Math.max(48, Math.min(unit.bounds.height, 220) + GAP);
        candidate = { ...candidate, y };
      }
      positions.set(unit.id, candidate);
      occupied.push(candidate);
      y = candidate.y + candidate.height + GAP;
    }
  }
  return positions;
}

export function arrangeCanvasNodes(nodes, edges, mode, measuredSizes) {
  if (nodes.length < 2) return nodes;
  const units = makeUnits(nodes, measuredSizes);
  let positions;
  if (mode === 'type') positions = typeLayout(units);
  else if (mode === 'lineage') positions = lineageLayout(units, edges);
  else {
    const ordered = [...units].sort(mode === 'name'
      ? compareByName
      : (a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x || a.id.localeCompare(b.id));
    const columns = Math.max(1, Math.ceil(Math.sqrt(ordered.filter(unit => !unit.locked).length * 1.35)));
    positions = gridPlace(units, ordered, {
      startX:Math.min(...units.map(unit => unit.bounds.x)),
      startY:Math.min(...units.map(unit => unit.bounds.y)), columns,
    });
  }
  const deltas = new Map();
  for (const unit of units) {
    const next = positions.get(unit.id);
    if (next) deltas.set(unit.id, { x:next.x - unit.bounds.x, y:next.y - unit.bounds.y });
  }
  const unitForNode = new Map();
  units.forEach(unit => unit.nodes.forEach(node => unitForNode.set(node.id, unit.id)));
  return nodes.map(node => {
    const delta = deltas.get(unitForNode.get(node.id));
    return delta ? { ...node, x:Math.round(node.x + delta.x), y:Math.round(node.y + delta.y) } : node;
  });
}
