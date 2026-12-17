import { getPreviewFile } from './im-canvas-media-preview.js';
import { eligibleStoryboardPreviewId } from './im-canvas-generation-draft.js';
import { storyboardPreviewText } from './im-canvas-storyboard.js';

import { isScreenplayNode, screenplayOutput } from './im-canvas-screenplay.js';

const types = { 文本: 'text', 分镜: 'text', 图片: 'image', 数字人: 'image', 视频: 'video', 音频: 'audio', 剪辑: 'video' };

function textOutput(node) {
  if (isScreenplayNode(node)) return screenplayOutput(node);
  if (node.kind === '分镜') {
    const brief = storyboardPreviewText(node);
    if (brief) return brief;
  }
  const text = node.generatedPreview?.text || node.content;
  return typeof text === 'string' && text !== '新建' + node.kind + '节点' ? text : '';
}

export function canvasNodeOutput(node, { edgeId, catalog = [], previewPage } = {}) {
  const preview = node.generatedPreview;
  const page = previewPage?.revision === preview?.revision && Number.isInteger(previewPage?.index) ? previewPage.index : 0;
  const generated = preview?.items?.length ? preview.items[Math.max(0, Math.min(page, preview.items.length - 1))] : null;
  const media = generated || node.media || null;
  const file = media && catalog.find(item => item.source === media.source && item.id === media.id &&
    (media.source !== 'project' || item.projectId === media.projectId));
  const format = (file?.type || media?.type || '').split('/')[0];
  const compactText = (!types[node.kind] || node.kind === '剪辑') && !media ? textOutput(node) : '';
  const type = compactText ? 'text' : types[node.kind] || (['image', 'video', 'audio', 'text'].includes(format) ? format : compactText ? 'text' : 'file');
  const name = node.title || node.humanPromptTitle || node.kind + '节点';
  const text = type === 'text' ? compactText || textOutput(node) || file?.text || '' : '';
  const kind = node.kind === '数字人' ? '图片' : node.kind;
  const demo = media?.source === 'demo' ? getPreviewFile(kind, media.id) : null;
  const fallback = generated && getPreviewFile(kind, generated.fallbackId);
  const blob = file?.blob || media?.blob;
  const primarySrc = file?.src || media?.src || demo?.src;
  const useFallback = !primarySrc && !blob && fallback;
  const src = primarySrc || (useFallback && fallback.src) || '';
  const poster = useFallback ? fallback.poster || '' : file?.poster || media?.poster || demo?.poster || '';
  return { source: 'canvas-node', id: node.id, nodeId: node.id, edgeId, name, type, media, text,
    excerpt: text.slice(0, 160) || file?.excerpt || '', src, poster, blob, available: Boolean(text.trim() || file?.excerpt || src || blob) };
}

// Edge direction is always from -> to. The optional "directed" flag only controls arrow drawing.
export function connectedAssets(nodes, edges, targetId, { catalog = [], previewPages = {} } = {}) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  if (!byId.has(targetId) || byId.get(targetId).kind === '浏览器') return [];
  const seen = new Set([targetId]), items = [];
  for (const edge of edges) {
    if (edge.storyboardStructure || edge.to !== targetId || seen.has(edge.from) || !byId.has(edge.from)) continue;
    seen.add(edge.from);
    const node = byId.get(edge.from);
    if (node.kind === '浏览器') continue;
    const item = canvasNodeOutput(node, { edgeId:edge.id, catalog, previewPage:previewPages[edge.from] });
    if (byId.get(targetId).storyboardExamplePreviewId && node.storyboardExamplePreviewId && !edges.some(link => link.to === node.id && !link.storyboardStructure)) {
      const id = eligibleStoryboardPreviewId(node);
      if (id && (!item.media || (item.media.source === 'demo' && item.media.id === id))) item.storyboardExamplePreviewId = id;
    }
    items.push(item);
  }
  return items;
}

// Delete tagged ranges only when they still match the stored text. A stale range must
// never remove ordinary text, even if someone typed the same @name elsewhere.
function cleanField(record, field, marks, removed) {
  const refs = record[marks];
  const stale = ref => ref?.source === 'canvas-node' && removed.has(ref.id);
  if (!Array.isArray(refs) || !refs.some(stale)) return record;
  const text = record[field] || '';
  const validRange = ref => Number.isInteger(ref.start) && Number.isInteger(ref.end) &&
    ref.start >= 0 && ref.end <= text.length && text.slice(ref.start, ref.end) === '@' + ref.name;
  const kept = refs.filter(ref => !stale(ref));
  const protectedMarks = kept.filter(ref => ref && validRange(ref));
  const matched = refs.filter(ref => stale(ref) && validRange(ref) &&
    !protectedMarks.some(mark => mark.start < ref.end && mark.end > ref.start)).sort((a, b) => a.start - b.start);
  if (!matched.length) return { ...record, [marks]: kept };
  let nextText = '', pos = 0;
  const cuts = [];
  for (const ref of matched) {
    if (ref.start < pos) continue;
    nextText += text.slice(pos, ref.start);
    pos = ref.end;
    cuts.push(ref);
  }
  const offset = at => cuts.reduce((total, cut) => total + (cut.end <= at ? cut.end - cut.start : 0), 0);
  return { ...record, [field]: nextText + text.slice(pos), [marks]: kept.map(ref => {
    if (!ref) return ref;
    const shift = offset(ref.start);
    return shift ? { ...ref, start: ref.start - shift, end: ref.end - shift } : ref;
  }) };
}

function cleanNode(node, removed) {
  const promptField = node.kind === '文本' ? 'textPrompt' : 'content';
  let next = cleanField(node, promptField, 'promptMentions', removed);
  if (node.kind === '文本') next = cleanField(next, 'content', 'contentMentions', removed);
  const form = node.storyboardForm;
  if (form) {
    const cleaned = cleanField(cleanField(form, 'idea', 'ideaMentions', removed), 'script', 'scriptMentions', removed);
    if (cleaned !== form) next = { ...next, storyboardForm: cleaned };
  }
  // Older agent workflows copied their upstream media into references with a nodeId.
  if (Array.isArray(node.references)) {
    const references = node.references.filter(ref => !removed.has(ref?.source === 'canvas-node' ? ref.id : ref?.nodeId));
    if (references.length !== node.references.length) next = { ...next, references };
  }
  return next;
}

export function cleanDisconnectedAssets(nodes, nextEdges, previousEdges) {
  const existingIds = new Set(nodes.map(node => node.id));
  const pair = edge => JSON.stringify([edge.from, edge.to]);
  const remaining = new Set(nextEdges.filter(edge => !edge.storyboardStructure && existingIds.has(edge.from)).map(pair));
  const disconnected = new Map();
  for (const edge of previousEdges) {
    if (edge.storyboardStructure || !existingIds.has(edge.to) || remaining.has(pair(edge))) continue;
    if (!disconnected.has(edge.to)) disconnected.set(edge.to, new Set());
    disconnected.get(edge.to).add(edge.from);
  }
  if (!disconnected.size) return nodes;
  let changed = false;
  const result = nodes.map(node => {
    const sources = disconnected.get(node.id);
    const next = sources ? cleanNode(node, sources) : node;
    if (next !== node) changed = true;
    return next;
  });
  return changed ? result : nodes;
}
