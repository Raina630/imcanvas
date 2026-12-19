import { imageDimensions, imageSettings, resolveImageSettings } from './im-canvas-image-settings.jsx';
import { videoSettings } from './im-canvas-video-settings.jsx';
import { generationQuantity, maxImageGenerationCount } from './im-canvas-generation-draft.js';
import { createSimulatedPreview, getPreviewFile } from './im-canvas-media-preview.js';
import { runCreationPreview } from './im-canvas-usage-record.js';

function settings(kind) {
  const options = kind === 'image' ? imageSettings : videoSettings;
  return {
    models: options.model.options,
    ratios: options.aspectRatio.options,
    resolutions: options.resolution.options,
    ...(kind === 'image' && { maxQuantity: maxImageGenerationCount }),
    ...(kind === 'video' && { modes: options.referenceMode.options, qualities: ['480p', '720p', '1080p', '4K'] })
  };
}

function draftDimensions(draft) {
  return imageDimensions(resolveImageSettings({ ...draft, aspectRatio: draft.ratio }));
}

// Match the editor's local preview behavior. Prefer the submitted media when
// it can be displayed directly, otherwise use the shared sample catalog.
async function generate({ kind, draft, revision = 1 }) {
  const mediaKind = kind === 'image' ? '图片' : '视频';
  const quantity = generationQuantity({ kind: mediaKind, generationQuantity: draft.quantity });
  let files = (draft.refs || []).filter(ref => ref.type === kind && (ref.blob || ref.src));
  if (!files.length) {
    const preview = createSimulatedPreview({ kind: mediaKind, quantity }, { revision: revision - 1 });
    files = preview?.items.map(item => getPreviewFile(mediaKind, item.id)) || [];
  }
  if (!files.length || files.some(file => !file)) throw new Error('当前没有可用的预览素材。');

  // Cycle only the submitted references when present and decode each file once.
  const prepared = new Map();
  const items = [];
  for (let index = 0; index < quantity; index++) {
    const file = files[index % files.length];
    if (!prepared.has(file)) prepared.set(file, await prepareMedia(kind, file));
    items.push({ ...prepared.get(file) });
  }
  return quantity > 1 ? { ...items[0], items } : items[0];
}

async function prepareMedia(kind, media) {
  const source = media.blob ? URL.createObjectURL(media.blob) : media.src;
  try {
    if (kind === 'image') {
      const image = new Image();
      image.src = source;
      await image.decode();
    } else {
      await readVideoMetadata(source);
    }
  } catch {
    throw new Error('无法读取预览素材，请检查文件是否可以打开后重试。');
  } finally {
    if (media.blob) URL.revokeObjectURL(source);
  }
  return {
    label: '本地预览', name: media.name,
    ...(media.blob ? { blob: media.blob } : { src: media.src }),
    ...(media.poster && { poster: media.poster })
  };
}

function readVideoMetadata(src) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    function finish(success) {
      clearTimeout(timeout);
      video.onloadedmetadata = video.onerror = null;
      video.removeAttribute('src');
      video.load();
      if (success) resolve();
      else reject(new Error('无法读取视频'));
    }
    const timeout = setTimeout(() => finish(false), 15000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => finish(true);
    video.onerror = () => finish(false);
    video.src = src;
  });
}

window.IMCreationPreview = Object.freeze({ settings, imageDimensions: draftDimensions,
  generate: (input, notify) => runCreationPreview(generate, input, notify) });
