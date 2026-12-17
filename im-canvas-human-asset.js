import { createHumanGroup } from './im-canvas-human-nodes.js';
import { createHumanNodePrompts } from './im-canvas-human-brief.js';
import { getPreviewFile } from './im-canvas-media-preview.js';

const angles = ['front', 'side', 'back'];
const demoAngles = angles.map(role => 'digital-human-' + role + '-full');
const demoSheet = { source: 'demo', id: 'digital-human-views', type: 'image', name: '数字人三视图' };

// The old demo angles are crops of a single image. Uploaded angles may have different proportions.
export async function composeLegacyHumanViews(file, projectId, checkTarget) {
  const { viewsRef, viewRefs = {} } = file.person;
  if (viewsRef || !angles.every(role => viewRefs[role])) return null;
  const refs = angles.map(role => viewRefs[role]);
  if (refs.every((ref, index) => ref.source === 'demo' && ref.id === demoAngles[index])) return demoSheet;
  const files = window.IMCanvasProjectFiles;
  const pictures = await Promise.all(refs.map(async ref => {
    const crop = ref.source === 'demo' ? demoAngles.indexOf(ref.id) : -1;
    const file = crop < 0 ? await files.resolveCanvasAsset(ref) : getPreviewFile('图片', demoSheet.id);
    if (!file?.src && !file?.blob) throw Error('三视图原图暂不可用');
    const url = file.src || URL.createObjectURL(file.blob);
    const image = new Image();
    try {
      if (/^https?:/i.test(url)) image.crossOrigin = 'anonymous';
      image.src = url;
      await image.decode();
      const width = image.naturalWidth / (crop < 0 ? 1 : 3);
      return { image, x: crop < 0 ? 0 : crop * width, width, height: image.naturalHeight };
    } finally {
      if (!file.src) URL.revokeObjectURL(url);
    }
  }));
  const totalRatio = pictures.reduce((sum, picture) => sum + picture.width / picture.height, 0);
  const height = Math.max(1, Math.floor(Math.min(2048, 4096 / totalRatio, ...pictures.map(picture => picture.height))));
  const widths = pictures.map(picture => Math.max(1, Math.round(height * picture.width / picture.height)));
  const canvas = document.createElement('canvas');
  canvas.width = widths.reduce((sum, width) => sum + width, 0);
  canvas.height = height;
  const context = canvas.getContext('2d');
  let left = 0;
  pictures.forEach(({image, x, width, height: sourceHeight}, index) => {
    context.drawImage(image, x, 0, width, sourceHeight, left, 0, widths[index], height);
    left += widths[index];
  });
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw Error('三视图合成失败');
  const sheet = new File([blob], file.name + '三视图.png', { type: blob.type });
  let id;
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    id = 'human-views-' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    checkTarget();
    await files.addIfAbsent(projectId, id, sheet, checkTarget);
  } else {
    checkTarget();
    [id] = await files.add(projectId, [sheet]);
  }
  return { source: 'project', projectId, id, type: 'image', name: sheet.name };
}

// Each insertion owns its graph. Only library media keeps its original identity.
export function createHumanAssetGroup(file, { groupId, view, occupied, position, combinedViews }) {
  const person = file.person;
  const sourceNodes = person.nodesByRole || {};
  const media = { portrait: person.faceRef, views: person.viewsRef || combinedViews, voice: person.voiceRef };
  const prompts = createHumanNodePrompts(file.name);
  const ids = new Map(Object.entries(sourceNodes).map(([role, node]) => [node.id, groupId + '-' + (angles.includes(role) ? 'views' : role)]));
  function copyRef(ref) {
    if (!ref?.id || (ref.source === 'canvas-node' && !ids.has(ref.id))) return null;
    const { nodeId, ...copy } = ref;
    if (ref.source === 'canvas-node') copy.id = ids.get(ref.id);
    if (ids.has(nodeId)) copy.nodeId = ids.get(nodeId);
    if (ref.source === 'project' && !ref.projectId) copy.projectId = file.ref.projectId;
    return copy;
  }
  return createHumanGroup({ groupId, view, occupied, position, nodeForRole(role, kind, title) {
    const node = sourceNodes[role];
    const items = node?.generatedPreview?.items?.map(copyRef).filter(Boolean);
    const attachment = copyRef(node?.media) || (!items?.length && media[role]);
    const references = (node?.references || []).map(copyRef).filter(Boolean);
    if (role === 'views' && !person.viewsRef) {
      for (const angle of angles) {
        const ref = copyRef(person.viewRefs?.[angle]);
        if (ref) references.push(ref);
      }
    }
    return {
      title: node?.title || node?.humanPromptTitle || title,
      content: node?.content ?? prompts[role],
      ...(role === 'portrait' && file.ref && { humanAssetRef: file.ref }),
      ...(node?.creationSettings && { creationSettings: node.creationSettings }),
      ...(node?.generationQuantity && { generationQuantity: node.generationQuantity }),
      ...(references.length && { references }),
      ...(node?.promptMentions && { promptMentions: node.promptMentions.map(copyRef).filter(Boolean) }),
      ...(attachment && { media: attachment }),
      ...(items?.length && { generatedPreview: { ...node.generatedPreview, items } }),
    };
  } });
}
