import { matchesStoryboardExamplePreview } from './im-canvas-storyboard-example.js';

const generationTypes = { 文本: 'text', 图片: 'image', 视频: 'video', 音频: 'audio', 剪辑: 'video' };
const referenceSources = new Set(['project', 'public', 'sample', 'demo', 'public-person', 'personal-person', 'canvas-node', 'night-batch']);
// Temporary estimate per submission, independent of model and output quantity.
const previewCreditsPerSubmission = 160;
export const audioPromptLimit = 2000;
export const maxImageGenerationCount = 15;

export function agentTaskActive(node) {
  return node.agentTask?.status === 'queued' || node.agentTask?.status === 'running';
}

function isStoredReference(reference) {
  return Boolean(reference?.id && referenceSources.has(reference.source));
}

const referenceKey = ref => JSON.stringify([ref.source, ref.projectId, ref.id, ref.nodeId]);
const exampleReferenceIds = new Set(['story-orange-girl', 'story-orange-grandma', 'story-orange-alley']);

// Resolve live graph inputs only when composing a draft. The edge remains their owner.
export function withConnectedInputs(node, items) {
  if (!items.length) return node;
  const sources = new Set(items.map(item => item.id));
  const references = (node.references || []).filter(ref => !sources.has(ref.nodeId));
  for (const item of items) {
    if (!item.available) continue;
    const reference = item.media || { source: 'canvas-node', id: item.id, text: item.text };
    references.push({ ...reference, nodeId: item.id, name: item.name, type: item.type });
  }
  if (!node.storyboardExamplePreviewId) return { ...node, references };
  const matched = new Set(items.map(item => item.storyboardExamplePreviewId));
  const exampleInputsMatch = node.storyboardExamplePreviewId === 'story-orange-board' &&
    items.length === exampleReferenceIds.size && [...exampleReferenceIds].every(id => matched.has(id));
  return { ...node, references, exampleInputsMatch };
}

export function generationQuantity(node) {
  if (node.kind !== '图片') return 1;
  const quantity = Number(node.generationQuantity);
  return Number.isInteger(quantity) ? Math.max(1, Math.min(maxImageGenerationCount, quantity)) : 1;
}

// Only an unchanged example can use its supplied result. Blank upstream cards are
// valid for a first group run when they still describe their original reference.
export function eligibleStoryboardPreviewId(node, prompt = promptValue(node), settings = node.creationSettings || {},
  references = node.references || [], quantity = generationQuantity(node)) {
  const id = node.storyboardExamplePreviewId;
  if (node.kind !== '图片' || !id || quantity !== 1 || node.media || !matchesStoryboardExamplePreview(id, prompt)) return;
  const ratio = id === 'story-orange-girl' || id === 'story-orange-grandma' ? '3:2' : '16:9';
  if ((settings.aspectRatio && settings.aspectRatio !== ratio) || (settings.viewPreset && settings.viewPreset !== '无') ||
    ['style', 'framing', 'angle'].some(key => settings[key] && settings[key] !== '自适应')) return;
  if (id === 'story-orange-board') {
    if (node.exampleInputsMatch && references.every(ref => ref.source === 'demo' && exampleReferenceIds.has(ref.id))) return id;
  } else if (exampleReferenceIds.has(id) && !references.length && node.exampleInputsMatch !== false) return id;
}

export function estimateGenerationCredits({ node, prompt, references = [], quantity = 1 }) {
  if (node?.kind === '分镜') return node.id && prompt?.trim() ? previewCreditsPerSubmission : 0;
  const count = Number(quantity);
  if (!generationTypes[node?.kind] || !node.id || !Number.isSafeInteger(count) || count < 1) return 0;
  if (node.kind === '图片' && count > maxImageGenerationCount) return 0;
  if (!prompt?.trim() && !references.some(isStoredReference) && !isStoredReference(node.media)) return 0;
  return previewCreditsPerSubmission;
}

export function promptValue(node) {
  if (node.kind === '文本') return node.textPrompt || '';
  const content = node.content || '';
  if (content === '新建' + node.kind + '节点') return '';
  if (node.media?.name && ['公共素材：', '我的素材：', '已上传：'].some(prefix => content === prefix + node.media.name)) return '';
  return content;
}

export function nodePromptMentions(node) {
  if (Array.isArray(node.promptMentions)) return node.promptMentions;
  // Previously, the video picker inserted "@name " and stored the asset separately.
  if (node.kind !== '视频' || !node.references?.length) return [];
  const text = promptValue(node);
  const candidates = node.references.filter(ref => isStoredReference(ref) && ref.name).sort((a, b) => b.name.length - a.name.length);
  const mentions = [];
  for (let start = text.indexOf('@'); start >= 0; start = text.indexOf('@', start + 1)) {
    const ref = candidates.find(item => text.startsWith(item.name, start + 1));
    if (!ref || candidates.some(other => other !== ref && other.name === ref.name)) continue;
    const end = start + ref.name.length + 1;
    if (end < text.length && !/\s/u.test(text[end])) continue;
    mentions.push({ ...ref, start, end });
    start = end - 1;
  }
  return mentions;
}

function videoReferences(refs, media) {
  const unique = new Map();
  for (const ref of [...refs, media]) {
    if (isStoredReference(ref)) unique.set(referenceKey(ref), ref);
  }
  return [...unique.values()];
}

export function defaultVideoMode(node) {
  const refs = videoReferences([...(node?.references || []), ...(node?.promptMentions || []).filter(ref => ref.source !== 'canvas-node')], node?.media);
  if (!refs.length) return '文生视频';
  return refs.length === 1 && refs[0].type === 'image' ? '图生视频' : '参考生视频';
}

export function videoInputHint(mode, prompt, refs, media) {
  const inputs = videoReferences(refs, media);
  const images = inputs.filter(ref => ref.type === 'image' || ref.type?.startsWith('image/'));
  if (mode === '文生视频' && !prompt.trim()) return '请输入视频提示词';
  if (mode === '图生视频' && !images.length) return '请添加一张图片作为起始画面';
  if (mode === '首尾帧' && images.length < 2) return '请依次添加首帧和尾帧图片';
  if (mode === '参考生视频' && !inputs.length) return '请添加参考素材';
  return '';
}

export function draftFromNode(node, settings) {
  const prompt = promptValue(node);
  const references = new Map();
  for (const ref of [...(node.references || []), ...nodePromptMentions(node).filter(ref =>
    ref?.id && ref.source !== 'canvas-node' && prompt.slice(ref.start, ref.end) === '@' + ref.name)]) {
    if (isStoredReference(ref)) references.set(referenceKey(ref), ref);
  }
  let inputs = [...references.values()];
  if (node.kind === '音频' && Array.from(prompt).length > audioPromptLimit) return null;
  if (node.kind === '视频' && settings?.referenceMode) {
    const mode = settings.referenceMode;
    if (videoInputHint(mode, prompt, inputs, node.media)) return null;
    if (mode === '文生视频') { inputs = []; node = { ...node, media: null }; }
    if (mode === '图生视频' || mode === '首尾帧') {
      inputs = videoReferences(inputs, node.media).filter(ref => ref.type === 'image' || ref.type?.startsWith('image/')).slice(0, mode === '首尾帧' ? 2 : 1);
      node = { ...node, media: null };
    }
  }
  return createGenerationDraft({
    node, prompt, settings, references: inputs,
    quantity: generationQuantity(node)
  });
}

function snapshotReference(reference, fallbackType) {
  if (!isStoredReference(reference)) return null;
  const { source, id, name, projectId, nodeId } = reference;
  return {
    source, id, name: name || id, type: reference.type || fallbackType,
    ...(projectId && { projectId }), ...(nodeId && { nodeId }),
    ...(source === 'canvas-node' && reference.text && { text: reference.text })
  };
}

// Older saved or ungrouped character nodes retain the original workflow ID.
// Classify queued drafts on resume too, without recreating their submitted inputs.
export function withHumanImageRole(draft, node) {
  if (!draft || draft.humanRole || node.kind !== '图片') return draft;
  let role = node.humanRole || node.agentTask?.role;
  if (!role && typeof node.id === 'string' && (node.humanOptionId || node.humanPromptTitle || /^(?:agent|human)-/.test(node.id))) {
    role = node.id.match(/-(portrait|front|side|back|views)$/u)?.[1];
  }
  return ['portrait', 'front', 'side', 'back', 'views'].includes(role) ? { ...draft, humanRole: role } : draft;
}

export function createGenerationDraft({ node, prompt, settings = {}, references = [], quantity = 1 }) {
  if (!generationTypes[node?.kind]) return null;
  const estimatedCredits = estimateGenerationCredits({ node, prompt, references, quantity });
  if (!estimatedCredits) return null;
  const type = generationTypes[node.kind];
  const text = (prompt || '').trim();
  const inputs = references.map(reference => snapshotReference(reference, type)).filter(Boolean);
  const media = snapshotReference(node.media, type);
  const example = eligibleStoryboardPreviewId(node, text, settings, inputs, Number(quantity));

  // A submitted draft is independent of later control edits. Media is referenced
  // by its persistent library ID, never by a temporary preview URL.
  const { language: _legacyLanguage, ...textSettings } = settings;
  const savedSettings = JSON.stringify(node.kind === '文本' ? textSettings : settings, (_, value) =>
    typeof value === 'string' && /^(blob:|data:)/i.test(value) ? undefined : value);
  return withHumanImageRole({
    nodeId: node.id, nodeTitle: node.title || node.humanPromptTitle || node.kind + '节点',
    kind: node.kind, status: 'draft', updatedAt: new Date().toISOString(),
    prompt: text, settings: JSON.parse(savedSettings), references: inputs, media, quantity: Number(quantity), estimatedCredits,
    ...(example && { storyboardExamplePreviewId: example })
  }, node);
}
