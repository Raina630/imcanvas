const typeNames = { image: '图片', video: '视频', audio: '音频', text: '文本 文件', person: '数字人', group: '图片组' };
const sourceGroups = { project: 'mine', sample: 'mine', 'personal-person': 'mine', public: 'public', 'public-group': 'public', 'public-person': 'public' };

export function assetSourceGroup(item) {
  return item.sourceGroup || sourceGroups[item.source];
}

// The current 通用 library is backed by the vehicle catalog. The older general
// folder remains addressable by saved references, but is not a separate tab.
const publicTabs = [['vehicle', '通用'], ['creative', '创意'], ['people', '数字人']];
export function publicAssetTabs(catalog) {
  return publicTabs.filter(([key]) => catalog.some(root => root.category === key));
}

export function generalReferenceRows(items, { query, facets }, generalCards) {
  const groups = new Map(items.filter(item => item.type === 'group').map(item => [item.groupId, item]));
  // Some single-image pickers only accept individual references, never group IDs.
  const files = items.filter(item => item.generalInfo).map(item =>
    item.generalInfo.group && !groups.has(item.generalInfo.group.id)
      ? { ...item, generalInfo:{ ...item.generalInfo, group:null } } : item);
  return generalCards(files, { query, facets }).map(({ file, images, id, title, subtitle }) => {
    const reference = images ? groups.get(id) : file;
    return { ...reference, cardTitle:title, cardSubtitle:subtitle,
      ...(images && { src:file.src, memberCount:images.length, coverImages:images.slice(0, 3) }) };
  });
}

export function resolveMentionDirectoryPath(directories, ids) {
  let level = directories;
  for (let depth = 0; depth < ids.length; depth++) {
    const selected = level.find(folder => folder.id === ids[depth]);
    if (!selected) return ids.slice(0, depth);
    level = selected.children;
  }
  return ids;
}

function normalizeSearch(value) {
  return String(value || '').normalize('NFKC').toLowerCase();
}

export function searchAssetMentions(items, query) {
  const needle = normalizeSearch(query).trim();
  if (!needle) return items;
  const terms = needle.split(/\s+/);
  const byName = [], byMetadata = [];
  for (const item of items) {
    const name = normalizeSearch(item.name);
    // File names conventionally separate model and subject, e.g. LS8_外观主视觉.jpg.
    const compactName = name.replace(/[\s._-]+/g, '');
    if (terms.every(term => name.includes(term) || compactName.includes(term))) byName.push(item);
    else {
      const haystack = normalizeSearch([name, item.detail, typeNames[item.type], item.type, item.excerpt,
        item.description, ...facetWords(item.keywords), ...facetWords(item.aiTags)].join(' '));
      if (terms.every(term => haystack.includes(term))) byMetadata.push(item);
    }
  }
  return byName.concat(byMetadata);
}

export function filterAssetMentions(items, { sourceGroup = 'mine', projectId = '', type = '', folderIds = [], query = '' } = {}) {
  const terms = query.trim();
  const matches = items.filter(item => {
    if (assetSourceGroup(item) !== sourceGroup || (type && item.type !== type && !(type === 'image' && item.type === 'group'))) return false;
    if (sourceGroup === 'mine' && projectId && !(item.canvasIds ? item.canvasIds.includes(projectId) : item.projectId === projectId)) return false;
    return terms.length > 0 || folderIds.every((id, depth) => item.folderIds?.[depth] === id);
  });
  return searchAssetMentions(matches, terms);
}

// The picker uses the same metadata as the public library; empty metadata is
// never treated as a match for an explicitly selected facet.
export const mentionFacetLabels = [
  ['model', '车型年款'], ['point', '产品点'], ['stage', '营销阶段'],
  ['format', '素材格式'], ['partner', '合作联名'], ['scene', '用车场景'], ['department', '产出部门'],
];
const facetWords = value => (Array.isArray(value) ? value : String(value || '').split(/[,，、;；]/)).map(v => String(v).trim()).filter(Boolean);
export function mentionFacetValues(item) {
  const attributes = item.productAttributes || {};
  const text = [item.name, item.detail, item.description, ...(item.keywords || [])].join(' ');
  const model = text.match(/(?:智己\s*)?(LS?\d{1,2})(?![a-z0-9])/i)?.[1]?.toUpperCase();
  return {
    model: facetWords(item.modelYear || attributes.series || item.vehicleSeries || item.series || model),
    point: facetWords(attributes.productPoint || item.productPoint || (/外观|外饰|车身|车灯/.test(text) ? '外观' : /内饰|座舱/.test(text) ? '内饰' : '')),
    stage: facetWords(item.marketingStage), format: [...new Set([typeNames[item.type]?.split(' ')[0], item.name?.match(/\.([a-z0-9]+)$/i)?.[1]?.toUpperCase()].filter(Boolean))],
    partner: facetWords(item.partner), scene: facetWords(item.scene), department: facetWords(item.department),
  };
}
export function filterMentionFacets(items, facets = {}) {
  return items.filter(item => {
    const values = mentionFacetValues(item);
    return Object.entries(facets).every(([key, selected]) => !selected.length || selected.some(value => values[key]?.includes(value)));
  });
}
export function mentionFacetOptions(items, key) {
  return [...new Set(items.flatMap(item => mentionFacetValues(item)[key] || []))];
}

// Use folder identities, as names can repeat between branches or contain slashes.
// The public library already projects deeper folders into a three-level tree.
export function indexPublicMentionCatalog(folders) {
  const assets = new Map();
  function visit(folder, parentIds, parentNames) {
    const folderIds = [...parentIds, folder.id];
    const names = [...parentNames, folder.name];
    const children = folder.children || [];
    // getCatalog repeats a branch's own files under the “本级素材” child.
    // Use that child for their exact location while retaining ancestor matches.
    if (!children.some(child => child.id === folder.id + '-direct')) {
      for (const file of folder.samples || []) {
        if (!assets.has(file.id)) assets.set(file.id, {
          ...file, source: file.source || 'public', sourceGroup: 'public', folderIds,
          folderLabel: [...new Set([names[0], ...names.filter(name => name !== '本级素材').slice(-1)])].join(' / '),
          detail: ['公共素材', ...names, file.description].filter(Boolean).join(' / ')
        });
      }
    }
    return { id: folder.id, name: folder.name, children: children.map(child => visit(child, folderIds, names)) };
  }
  const directories = folders.map(folder => visit(folder, [], []));
  return { items: [...assets.values()], directories };
}
