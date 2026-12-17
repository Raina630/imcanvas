import './im-canvas-demo-assets.js';
import { maxImageGenerationCount, promptValue } from './im-canvas-generation-draft.js';
import { storyboardPreviewText } from './im-canvas-storyboard.js';

const previewFiles = globalThis.IMCanvasDemoAssets;
const typeByKind = { 图片: 'image', 视频: 'video', 音频: 'audio', 剪辑: 'video' };
const supportedSources = new Set(['project', 'sample', 'public', 'demo']);

export function getPreviewFile(kind, id) {
  return previewFiles[kind]?.find(file => file.id === id);
}

export function nodePreviewText(node) {
  if (node.kind === '文本') return node.content === '新建文本节点' ? '' : node.content || '';
  if (node.kind === '分镜') return storyboardPreviewText(node) || promptValue(node);
  return promptValue(node);
}

export function createSimulatedPreview(draft, previousPreview) {
  const humanRole = draft.kind === '图片' && ['portrait', 'front', 'side', 'back', 'views'].includes(draft.humanRole)
    ? draft.humanRole : undefined;
  const previewKind = draft.kind === '剪辑' ? '视频' : draft.kind;
  const revision = (Number.isSafeInteger(previousPreview?.revision) ? previousPreview.revision : 0) + 1;
  const example = draft.kind === '图片' && draft.storyboardExamplePreviewId && getPreviewFile('图片', draft.storyboardExamplePreviewId);
  if (example?.storyboardExample) return { revision, items: [{ source: 'demo', id: example.id, name: example.name }] };
  if (draft.kind === '图片' && !humanRole && !(draft.quantity > 1)) {
    const mock = getPreviewFile('图片', 'mock-generated-image');
    if (mock) return { revision, items: [{ source: 'demo', id: mock.id, name: mock.name }] };
  }
  const choices = previewFiles[previewKind]?.filter(file => file.humanRole === humanRole && !file.storyboardExample && file.id !== 'mock-generated-image');
  if (!choices?.length) return null;
  const matching = humanRole ? [] : [...(draft.references || []), draft.media].filter(ref =>
    ref?.id && supportedSources.has(ref.source) && ref.type?.split('/')[0] === typeByKind[draft.kind]);
  const limit = draft.kind === '图片' ? maxImageGenerationCount : 4;
  const count = Math.max(1, Math.min(limit, Number(draft.quantity) || 1));
  const items = Array.from({ length: count }, (_, index) => {
    const sample = choices[(index + revision - 1) % choices.length];
    return matching[index] ? { ...matching[index], fallbackId: sample.id }
      : { source: 'demo', id: sample.id, name: sample.name };
  });
  const videoOutput = draft.kind === '视频' && draft.settings;
  return { revision, items, ...(videoOutput && {
    videoOutput: { sound: videoOutput.sound !== false, watermark: videoOutput.watermark === true }
  }) };
}
