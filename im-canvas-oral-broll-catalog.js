import { MIXCUT_CATALOG } from './im-canvas-mixcut-catalog.js';

export const ORAL_BROLL_DIRECTORIES = [{ id: 'oral-mixcut-videos', name: '视频混剪素材', children: [] }];

// Share the actual media and identities with video mixing, without copying files.
export const ORAL_BROLL_CATALOG = Object.freeze(MIXCUT_CATALOG.map(item => Object.freeze({
  ...item, id: item.assetId, type: 'video', source: 'public', sourceGroup: 'public',
  category: '视频混剪素材', folderIds: ['oral-mixcut-videos'], folderNames: ['视频混剪素材'],
  referenceFacets: { model: [item.metadata?.model].filter(Boolean), point: item.metadata?.tags || [], format: ['视频'] },
  keywords: [item.metadata?.model, ...(item.metadata?.tags || [])].filter(Boolean),
})));

export function oralBrollCatalog(catalog = []) {
  const owned = catalog.filter(item => item.type === 'video' && item.available !== false &&
    ['project', 'sample'].includes(item.source));
  const ownedSources = new Set(owned.map(item => item.src));
  return [...owned, ...ORAL_BROLL_CATALOG.filter(item => !ownedSources.has(item.src))];
}

export function isLegacyOralBroll(item) {
  return item?.ref?.id?.startsWith('public-ls9-shot-') ||
    item?.src?.startsWith('assets/videos/ls9-shots/') ||
    (item?.ref?.source === 'demo' && item.ref.id === 'ls8-family') ||
    (item?.ref?.source === 'production-generated' && item.id?.startsWith('oral-mock-broll-'));
}
