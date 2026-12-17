import { DIGITAL_HUMANS, isDurableOralSource, uploadOralAsset } from './im-canvas-production-assets.js';
import { toAssetReference } from './im-canvas-asset-mentions.js';

/** Persist temporary library bytes before binding them to a production task. */
export async function oralAssetFromLibrary(kind, item) {
  const type = kind === 'broll' ? 'video' : 'image';
  if (!item?.id || item.available === false || ![type, ...(type === 'image' ? ['person'] : [])].includes(item.type))
    throw Error(type === 'video' ? '请选择视频素材。' : '请选择图片素材。');
  const ref = { ...toAssetReference(item), type };
  const human = kind === 'human' && item.type === 'person' ? DIGITAL_HUMANS.find(person => person.id === item.id || person.name === item.name) : null;
  if (kind === 'human' && item.type === 'person' && !human) throw Error('请选择可用的预制数字人。');
  if (isDurableOralSource(item.src, type)) return {
    id: item.id, kind, name: item.name, description: item.description || item.detail || '',
    src: item.src, poster: item.poster, status: 'matched', ignored: false, ref: human ? { ...ref, id: human.id } : ref,
    ...(kind === 'broll' && item.assetId && { assetId: item.assetId, duration: item.duration,
      metadata: item.metadata, contentFingerprint: item.contentFingerprint }),
    ...(human && { humanId: human.id, libraryRef: ref }),
  };
  let blob = item.blob;
  if (!blob && item.source === 'project') blob = (await window.IMCanvasProjectFiles.get(item.projectId, item.id))?.blob;
  if (!blob && item.src) {
    const response = await fetch(item.src);
    if (!response.ok) throw Error('素材读取失败，请重试。');
    blob = await response.blob();
  }
  if (!blob) throw Error('素材文件暂不可用，请重新选择。');
  const file = new File([blob], item.name, { type: blob.type });
  return { ...await uploadOralAsset(kind, file), libraryRef: ref, ...(human && { humanId: human.id }) };
}
