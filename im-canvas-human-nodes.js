import { isScreenplayNode, screenplaySize } from './im-canvas-screenplay.js';
import { browserNodeDimensions, browserNodeSize } from './im-canvas-browser-node.js';

const cardWidth = 190;
const imageSize = { width: cardWidth, height: cardWidth };
const textSize = { width: 190, height: 190 };
const landscapeSize = { width: 240, height: 135 };
const storyboardSize = { width: 300, height: 169 };
const storyboardPlanSize = { width: 428, height: 224 };
const storyboardImageSize = { width: 300, height: 168.75 };
const sizes = {
  '图片': imageSize, '文本': textSize, '浏览器': browserNodeSize,
  '音频': landscapeSize, '视频': landscapeSize, '分镜': storyboardSize, '剪辑': { width: 300, height: 169 }
};
const defaultSize = { width: cardWidth, height: 68 };
function imageNodeSize(node) {
  const settings = node.creationSettings || {};
  let width, height;
  if (settings.aspectRatio === '自定义') {
    width = Number(settings.customWidth);
    height = Number(settings.customHeight);
  } else {
    [width, height] = String(settings.aspectRatio || '1:1').split(':').map(Number);
  }
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return imageSize;
  return { width: cardWidth, height: cardWidth * height / width };
}
export const titleSpace = 24;
export const groupCaptionHeight = 17;
export function defaultNodeDimensions(kind, humanRole) {
  if (kind === '浏览器') return { ...browserNodeSize };
  if (kind === '文本') return { width: 200, height: 200 };
  if (['图片', '视频', '音频'].includes(kind)) return { previewLongSide: humanRole === 'portrait' ? 200 : 300 };
  return {};
}

export function nodeSize(nodeOrKind, { plannedStoryboard = false } = {}) {
  if (typeof nodeOrKind === 'string') return sizes[nodeOrKind] || defaultSize;
  if (nodeOrKind.kind === '浏览器') return browserNodeDimensions(nodeOrKind);
  if (isScreenplayNode(nodeOrKind)) return screenplaySize;
  if (Number.isFinite(nodeOrKind.previewLongSide) && nodeOrKind.previewLongSide > 0) {
    const longSide = nodeOrKind.previewLongSide;
    const settings = nodeOrKind.creationSettings || {};
    const ratioLabel = nodeOrKind.kind === '视频' && settings.aspectRatio === '自适应' ? nodeOrKind.videoAspectRatio : settings.aspectRatio;
    const parts = ratioLabel === '自定义' ? [settings.customWidth, settings.customHeight] : String(ratioLabel || '16:9').split(':');
    const [w, h] = parts.map(Number);
    const ratio = w > 0 && h > 0 && Number.isFinite(w / h) ? w / h : 16 / 9;
    return { width:Math.max(1, Math.round(longSide * Math.min(1, ratio))), height:Math.max(1, Math.round(longSide / Math.max(1, ratio))) };
  }
  if (nodeOrKind.kind === '图片' && !nodeOrKind.storyboardRole) return imageNodeSize(nodeOrKind);
  if (nodeOrKind.kind === '图片' && ['asset', 'composite'].includes(nodeOrKind.storyboardRole)) return storyboardImageSize;
  if (nodeOrKind.kind === '分镜' && (plannedStoryboard || nodeOrKind.storyboardPlan?.shots?.length)) {
    const size = nodeOrKind.storyboardLastExpansion?.revision === (nodeOrKind.storyboardPlan?.revision || 1) ? storyboardSize : storyboardPlanSize;
    return {
      width: Math.max(storyboardSize.width, Number.isFinite(nodeOrKind.width) ? nodeOrKind.width : size.width),
      height: Math.max(storyboardSize.height, Number.isFinite(nodeOrKind.height) ? nodeOrKind.height : size.height)
    };
  }
  if (nodeOrKind.kind === '分镜') return {
    width: Math.max(storyboardSize.width, Number.isFinite(nodeOrKind.width) ? nodeOrKind.width : storyboardSize.width),
    height: Math.max(storyboardSize.height, Number.isFinite(nodeOrKind.height) ? nodeOrKind.height : storyboardSize.height)
  };
  if (nodeOrKind.kind !== '文本') return sizes[nodeOrKind.kind] || defaultSize;
  return {
    width: Math.max(textSize.width, Number.isFinite(nodeOrKind.width) ? nodeOrKind.width : textSize.width),
    height: Math.max(textSize.height, Number.isFinite(nodeOrKind.height) ? nodeOrKind.height : textSize.height)
  };
}

export const optionGroupId = (messageId, index) => 'human-' + messageId + '-option-' + index;

export function nodeBounds(node) {
  const { width, height } = nodeSize(node);
  const header = sizes[node.kind] ? titleSpace : 0;
  return { x:node.x, y:node.y - header, width, height:height + header };
}

// Keep space for names, frames and connection handles. Continue below the viewport when full.
export function freeCardPosition(left, top, right, width, height, occupied) {
  const columns = Math.max(1, Math.floor((right - left + 36) / (width + 36)));
  for (let y = top; ; ) {
    let nextY = Infinity;
    for (let col = 0; col < columns; col++) {
      const x = left + col * (width + 36);
      const blockers = occupied.filter(box =>
        x - 24 < box.x + box.width && x + width + 24 > box.x &&
        y - 56 < box.y + box.height && y + height + 16 > box.y);
      if (!blockers.length) return { x, y };
      for (const box of blockers) nextY = Math.min(nextY, box.y + box.height + 56);
    }
    y = nextY;
  }
}

const columnPitch = cardWidth + 64;
const voiceHeight = sizes['音频'].height;
export const humanNodeTypes = {
  portrait: { kind: '图片', title: '数字人正面照' },
  views: { kind: '图片', title: '数字人三视图' },
  voice: { kind: '音频', title: '数字人音色' }
};
const defaultHumanCards = Object.entries(humanNodeTypes).map(([humanRole, type]) => ({ humanRole, ...type }));
function legacyHumanLayout(x, y, stacked, version) {
  const pitch = version === 1 ? 238 : 120;
  const portraitOffset = version === 1 ? 96.5 : 60;
  return {
    portrait:{ x, y:y + (stacked ? pitch : portraitOffset) },
    views:{ x:x + (stacked ? 0 : columnPitch), y },
    voice:{ x:x + (stacked ? 0 : columnPitch), y:y + pitch * (stacked ? 2 : 1) }
  };
}
function legacyHumanGroupSize(stacked, version) {
  const pitch = version === 1 ? 238 : 120;
  return { width:(stacked ? 0 : columnPitch) + landscapeSize.width, height:pitch * (stacked ? 2 : 1) + voiceHeight };
}
export function placeHumanOption(width, top, occupied, originX = 0, nodes = defaultHumanCards, drop = null) {
  const sizesByRole = Object.fromEntries(nodes.map(node => [node.humanRole, nodeSize(node)]));
  const left = width < 650 ? 82 : 104;
  const columnWidth = Math.max(sizesByRole.views.width, sizesByRole.voice.width);
  const sizedPortrait = nodes.some(node => node.humanRole === 'portrait' && node.previewLongSide);
  const pitch = sizesByRole.portrait.width + (sizedPortrait ? 47 : 64);
  const rowGap = sizedPortrait ? 56 : 48;
  const stacked = width < left + pitch + columnWidth + 24;
  const groupWidth = stacked ? Math.max(columnWidth, sizesByRole.portrait.width) : pitch + columnWidth;
  const viewsY = 0;
  const voiceY = sizesByRole.views.height + rowGap + (stacked ? sizesByRole.portrait.height + rowGap : 0);
  const portraitY = stacked ? sizesByRole.views.height + rowGap :
    (sizesByRole.views.height / 2 + voiceY + sizesByRole.voice.height / 2) / 2 - sizesByRole.portrait.height / 2 - (sizedPortrait ? 12 : 0);
  const height = Math.max(voiceY + sizesByRole.voice.height, portraitY + sizesByRole.portrait.height);
  const startX = stacked ? Math.max(12, Math.min(left + 18, width - groupWidth - 16)) : left;
  const origin = drop
    ? { x: drop.x - groupWidth / 2, y: drop.y + titleSpace + (sizedPortrait ? 10 : 12) }
    : freeCardPosition(originX + startX, top + 108 - titleSpace, originX + width - 12,
      groupWidth, height + titleSpace, occupied);
  const y = origin.y + titleSpace;
  const outputX = origin.x + (stacked ? 0 : pitch);
  return { stacked, top: y, portrait: { x: origin.x, y: y + portraitY },
    views: { x: outputX, y: y + viewsY }, voice: { x: outputX, y: y + voiceY } };
}

export function humanGroupEdge(from, to, targetRole, stacked) {
  const side = targetRole === 'voice' ? 'right' : 'left';
  return { id: from + '-to-' + to, from, to, directed: true,
    fromSide: stacked ? side : 'right', toSide: stacked ? side : 'left' };
}

export function addHumanPortraitReference(node, portrait) {
  if (node.humanRole !== 'views' || !portrait) return node;
  const opening = (node.content || '') + ' 人物参考：';
  const mention = '@' + portrait.title;
  return { ...node, content: opening + mention + '。', promptMentions: [...(node.promptMentions || []), {
    source: 'canvas-node', id: portrait.id, nodeId: portrait.id, type: 'image', name: portrait.title,
    start: opening.length, end: opening.length + mention.length
  }] };
}

export function createHumanGroup({ groupId, view, occupied = [], position = null, nodeForRole = () => ({}) }) {
  const cards = defaultHumanCards.map(({ humanRole: role, kind, title }) => {
    const fields = nodeForRole(role, kind, title);
    return {
      title, ...defaultNodeDimensions(kind, role), ...fields,
      ...(kind === '图片' && { creationSettings: { aspectRatio: role === 'portrait' ? '1:1' : '16:9', ...fields.creationSettings } }),
      id: groupId + '-' + role, groupId, kind, humanRole: role
    };
  });
  const layout = placeHumanOption(view.width, view.y, occupied, view.x, cards, position);
  const nodes = cards.map(node => ({ ...addHumanPortraitReference(node, cards[0]), ...layout[node.humanRole] }));
  const edges = nodes.slice(1).map(node => humanGroupEdge(nodes[0].id, node.id, node.humanRole, layout.stacked));
  return { nodes, edges };
}

// Two prior card layouts may be stored, in either orientation, with some group members deleted.
function legacyGroupOrigin(group, version) {
  const members = Object.entries(group);
  if (members.length < 2) return null;
  for (const stacked of [false, true]) {
    const pitch = version === 1 ? 238 : 120;
    const portraitOffset = version === 1 ? 96.5 : 60;
    const offsets = {
      portrait:{ x:0, y:stacked ? pitch : portraitOffset },
      views:{ x:stacked ? 0 : columnPitch, y:0 },
      voice:{ x:stacked ? 0 : columnPitch, y:pitch * (stacked ? 2 : 1) }
    };
    const [firstRole, firstNode] = members[0];
    const x = firstNode.x - offsets[firstRole].x;
    const y = firstNode.y - offsets[firstRole].y;
    if (members.every(([role, node]) =>
      Math.abs(node.x - x - offsets[role].x) < 0.01 && Math.abs(node.y - y - offsets[role].y) < 0.01)) {
      return { x, y, stacked };
    }
  }
  return null;
}

export function restoreNodeLayout(document) {
  const nodes = document.nodes || [];
  const version = document.nodeLayoutVersion || 0;
  if (version >= 2 || !nodes.some(node => node.humanOptionId)) return nodes;
  const groups = new Map();
  for (const node of nodes) {
    if (!node.humanOptionId || node.groupId !== node.humanOptionId) continue;
    const role = node.id.slice(node.groupId.length + 1);
    if (!['portrait', 'views', 'voice'].includes(role)) continue;
    if (!groups.has(node.groupId)) groups.set(node.groupId, {});
    groups.get(node.groupId)[role] = node;
  }
  const layouts = [];
  const reflowIds = new Set();
  for (const group of groups.values()) {
    const origin = legacyGroupOrigin(group, version);
    if (!origin) continue;
    layouts.push({ group, ...origin });
    for (const node of Object.values(group)) reflowIds.add(node.id);
  }
  if (!layouts.length) return nodes;
  const occupied = nodes.filter(node => !reflowIds.has(node.id)).map(nodeBounds);
  const positions = new Map();
  for (const { group, stacked, x, y } of layouts.sort((a, b) => a.y - b.y)) {
    const size = legacyHumanGroupSize(stacked, 1);
    const placement = freeCardPosition(x, version === 1 ? y : Math.max(54, y), x + size.width, size.width, size.height, occupied);
    const layout = legacyHumanLayout(x, placement.y, stacked, 1);
    for (const [role, node] of Object.entries(group)) {
      const position = version === 1 ? { x:node.x, y:node.y + (placement.y - y) } : layout[role];
      if (position.x !== node.x || position.y !== node.y) positions.set(node.id, position);
    }
    occupied.push({ x, y:placement.y - titleSpace, width:size.width, height:size.height + titleSpace });
  }
  return positions.size ? nodes.map(node => positions.has(node.id) ? { ...node, ...positions.get(node.id) } : node) : nodes;
}

export function groupFrameBounds(frame) {
  const padding = frame.human ? 10 : 12;
  return {
    x: frame.left - padding,
    y: frame.top - padding,
    width: frame.right - frame.left + padding * 2,
    height: frame.bottom - frame.top + padding * 2,
  };
}

// The name sits above the frame. Include it when placing or framing groups.
export function groupBounds(frame) {
  const box = groupFrameBounds(frame);
  return { ...box, y: box.y - titleSpace, height: box.height + titleSpace };
}

export function humanGroupFrames(nodes) {
  const frames = new Map();
  for (const node of nodes) {
    if (!node.groupId) continue;
    const { x, y, width, height } = nodeBounds(node);
    const frame = frames.get(node.groupId);
    if (frame) {
      frame.human = frame.human && Boolean(node.humanRole && node.previewLongSide);
      frame.left = Math.min(frame.left, node.x);
      frame.top = Math.min(frame.top, y);
      frame.right = Math.max(frame.right, x + width);
      frame.bottom = Math.max(frame.bottom, y + height);
    } else {
      frames.set(node.groupId, { id:node.groupId, label:node.optionLabel, human:Boolean(node.humanRole && node.previewLongSide),
        left:x, top:y, right:x + width, bottom:y + height });
    }
  }
  return [...frames.values()];
}
