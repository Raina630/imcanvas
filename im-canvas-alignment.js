import { groupCaptionHeight, groupFrameBounds, nodeSize } from './im-canvas-human-nodes.js';

// Capture both sides at pointerdown so each move starts from the free pointer
// position. A previous snap must never accumulate into the next movement.
export function dragGeometry(nodes, movingIds, frames, measuredSizes) {
  const moving = [], targets = [];
  const movingGroups = new Set(), stationaryGroups = new Set();
  for (const node of nodes) {
    const box = { x: node.x, y: node.y, ...(measuredSizes?.get(node.id) || nodeSize(node)) };
    if (movingIds.has(node.id)) {
      moving.push(box);
      if (node.groupId) movingGroups.add(node.groupId);
    } else {
      targets.push(box);
      if (node.groupId) stationaryGroups.add(node.groupId);
    }
  }
  for (const frame of frames) {
    if (!movingGroups.has(frame.id)) targets.push(groupFrameBounds(frame));
    else if (!stationaryGroups.has(frame.id)) {
      const box = groupFrameBounds(frame);
      moving.push({ ...box, y:box.y - groupCaptionHeight, height:box.height + groupCaptionHeight });
    }
  }
  const left = Math.min(...moving.map(box => box.x));
  const top = Math.min(...moving.map(box => box.y));
  const right = Math.max(...moving.map(box => box.x + box.width));
  const bottom = Math.max(...moving.map(box => box.y + box.height));
  return { bounds: { x: left, y: top, width: right - left, height: bottom - top }, targets };
}

const edgePairs = [[0, 0], [1, 1], [0.5, 0.5], [0, 1], [1, 0]];

function closestAlignment(box, targets, axis, threshold) {
  const size = axis === 'x' ? 'width' : 'height';
  const cross = axis === 'x' ? 'y' : 'x';
  const crossSize = axis === 'x' ? 'height' : 'width';
  let best;
  for (const target of targets) {
    const gap = Math.max(0, target[cross] - box[cross] - box[crossSize],
      box[cross] - target[cross] - target[crossSize]);
    for (const [from, to] of edgePairs) {
      const position = target[axis] + to * target[size];
      const offset = position - (box[axis] + from * box[size]);
      const distance = Math.abs(offset);
      if (distance > threshold || (best && (distance > best.distance ||
          (distance === best.distance && gap >= best.gap)))) continue;
      best = { position, offset, distance, gap, target };
    }
  }
  return best;
}

export function snapDrag({ bounds, targets }, dx, dy, scale) {
  const box = { ...bounds, x: bounds.x + dx, y: bounds.y + dy };
  const threshold = 5 / scale;
  const horizontal = closestAlignment(box, targets, 'x', threshold);
  const vertical = closestAlignment(box, targets, 'y', threshold);
  dx += horizontal?.offset || 0;
  dy += vertical?.offset || 0;
  const guides = [];
  if (horizontal) {
    const { position, target } = horizontal;
    guides.push({ x1: position, x2: position, y1: Math.min(bounds.y + dy, target.y),
      y2: Math.max(bounds.y + dy + bounds.height, target.y + target.height) });
  }
  if (vertical) {
    const { position, target } = vertical;
    guides.push({ y1: position, y2: position, x1: Math.min(bounds.x + dx, target.x),
      x2: Math.max(bounds.x + dx + bounds.width, target.x + target.width) });
  }
  return { dx, dy, guides };
}
