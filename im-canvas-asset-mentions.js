import { useEffect, useMemo, useState } from 'react';
import { assetSourceGroup, indexPublicMentionCatalog, publicAssetTabs } from './im-canvas-asset-directory.js';
export { assetSourceGroup, filterAssetMentions, resolveMentionDirectoryPath, searchAssetMentions } from './im-canvas-asset-directory.js';

const sampleFolder = { id: 'shared-samples', name: '共享示例素材', children: [] };
const myPeopleFolder = { id: 'personal-people', name: '我的数字人', children: [] };
const projectFolderId = id => 'project:' + id;

export function assetMentionKey({ source, projectId, id }) {
  return JSON.stringify([source, projectId || '', id]);
}

// Resolve the original file at click time. Mention rows only carry a thumbnail
// or text excerpt, and a series cover contains at most three images.
export function referenceDetailFile(item, { publicFiles, projectFiles, samples, projects, generalCards }, reference = item) {
  const connected = item.source === 'canvas-node';
  const ref = connected ? item.media : item;
  if (ref?.source === 'public-group') {
    const group = publicFiles.get(ref.id);
    if (!group?.groupId) return null;
    const members = Array.from(publicFiles.values()).filter(file => file.generalInfo?.group?.id === group.groupId);
    const series = generalCards(members).find(card => card.images && card.id === group.groupId);
    return series ? { ...series.file, groupImages:series.images, detailSource:'public' } : null;
  }
  if ((ref?.source === 'public' && reference.sourceGroup !== 'mine') || ref?.source === 'public-person') {
    const file = publicFiles.get(ref.id);
    return file ? { ...file, detailSource:'public' } : null;
  }
  if (connected) return item;
  const key = assetMentionKey(item);
  const file = projectFiles.find(file => file.key === key) ||
    (item.source === 'sample' && samples.find(sample => sample.id === item.id));
  if (file) {
    const canvasId = file.demoCanvasId || file.canvasIds?.[0] || item.projectId;
    return { ...file, detailSource:'project', detailCanvas:projects.find(project => project.id === canvasId)?.title };
  }
  if (!item.src && !item.blob && !item.text) return null;
  return { ...item, assetType:item.type, ref:toAssetReference(item), detailSource:'project' };
}

// A public item reused on a canvas keeps its public ID in both pickers.
// Only that ambiguous case needs the selected library stored alongside the ID.
export function toAssetReference({ source, projectId, id, type, name, sourceGroup }) {
  return { source, id, type, name, ...(source === 'project' && { projectId }),
    ...(source === 'public' && sourceGroup === 'mine' && { sourceGroup }) };
}

export function assetDisplayName(name = '') {
  return name.replace(/\.(?:jpe?g|png|webp|gif|svg|avif|mp4|mov|webm|m4v|mp3|wav|ogg|flac|m4a|txt|md|docx?|pdf)$/i, '') || name;
}

export function validMentions(value, mentions) {
  let end = 0;
  return (Array.isArray(mentions) ? mentions : []).filter(ref => {
    if (!ref?.id || !Number.isInteger(ref.start) || !Number.isInteger(ref.end) || ref.start < end ||
        ref.end > value.length || value.slice(ref.start, ref.end) !== '@' + ref.name) return false;
    end = ref.end;
    return true;
  });
}

export function removeAssetMentions(value, mentions, item) {
  const key = assetMentionKey(item);
  let prompt = '', cursor = 0;
  const remaining = [];
  for (const ref of validMentions(value, mentions)) {
    prompt += value.slice(cursor, ref.start);
    if (assetMentionKey(ref) !== key) {
      const start = prompt.length;
      prompt += value.slice(ref.start, ref.end);
      remaining.push({ ...ref, start, end:prompt.length });
    }
    cursor = ref.end;
  }
  return { prompt:prompt + value.slice(cursor), mentions:remaining };
}

function row(item) {
  return { ...item, key: assetMentionKey(item), sourceGroup: assetSourceGroup(item) };
}

function mediaType(file) {
  return window.IMCanvasProjectFiles.isTextAsset(file) ? 'text' : window.IMLibrary.fileType(file);
}

function readPersonalPeople() {
  try {
    return window.IMManagement.readMyPeople().map(person => row({
      source:'personal-person', id:person.id, name:person.name, type:'person', src:person.face,
      referenceFacets:{ format:['数字人'] }, folderIds:[myPeopleFolder.id],
      detail:['我的素材 / ' + myPeopleFolder.name, person.voice].filter(Boolean).join(' · '),
    }));
  } catch {
    return [];
  }
}

export function useAssetMentionCatalog(projects, publicAssetCatalog, currentProjectId) {
  const scope = JSON.stringify(projects.map(({ id, title }) => [id, title]));
  const [inventory, setInventory] = useState(null);
  const [people, setPeople] = useState(readPersonalPeople);
  const shared = useMemo(() => {
    const catalog = indexPublicMentionCatalog(publicAssetCatalog);
    return {
      directories: publicAssetTabs(publicAssetCatalog).map(([id, name]) => ({ id, name, children:[] })),
      items: catalog.items.map(file => row({ ...file, type:file.type === 'group' ? 'group' : mediaType(file) })),
    };
  }, [publicAssetCatalog]);
  const samples = useMemo(() => window.IMCanvasProjectFiles.samples.map(file => row({
    source: 'sample', id: file.id, name: file.name, type: mediaType(file), src: file.src, poster: file.poster, ...(file.text && { text:file.text, excerpt:file.text.slice(0,160) }),
    folderIds: [sampleFolder.id], detail: '我的素材 / ' + sampleFolder.name,
  })), []);

  const myDirectories = useMemo(() => [
    ...JSON.parse(scope).map(([id, name]) => ({ id: projectFolderId(id), name, children: [] })),
    ...(samples.length ? [sampleFolder] : []), myPeopleFolder
  ], [scope, samples]);

  useEffect(() => {
    function refresh() { setPeople(readPersonalPeople()); }
    const onStorage = ({ key }) => {
      if (!key || key.startsWith('imCanvas.personalPeople.v1:')) refresh();
    };
    window.addEventListener('im-permissions-changed', refresh);
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.removeEventListener('im-permissions-changed', refresh);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', refresh);
    };
  }, []);

  useEffect(() => {
    const owners = new Map(JSON.parse(scope));
    const urls = new Map();
    let revision = 0;
    let timer;
    async function refresh() {
      const current = ++revision;
      const groups = await Promise.allSettled([...owners.keys()].map(id =>
        window.IMCanvasProjectFiles.listCanvasAssets(id, { publicCatalog: publicAssetCatalog })));
      if (current !== revision) return;
      const unique = new Map();
      for (const group of groups) {
        if (group.status !== 'fulfilled') continue;
        for (const file of group.value) {
          const key = assetMentionKey(file.ref);
          if (unique.has(key)) {
            unique.get(key).canvasIds.push(file.projectId);
          } else {
            const uploadTime = file.ref.source === 'project' && /^(\d{13})-/.exec(file.id);
            unique.set(key, { ...file, key, createdAt: file.createdAt || (uploadTime ? Number(uploadTime[1]) : undefined),
              canvasIds: [file.projectId] });
          }
        }
      }
      const files = [...unique.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      const items = await Promise.all(files.map(async file => {
        let excerpt = (file.text || '').trim().slice(0, 160);
        if (!excerpt && file.assetType === 'text' && file.blob) {
          try { excerpt = (await file.blob.slice(0, 1024).text()).trim().slice(0, 160); } catch { /* Keep the named reference available. */ }
        }
        return row({ ...file.ref, name: file.name, type: file.assetType, src: file.src, poster: file.poster, excerpt,
          canvasIds: file.canvasIds, sourceGroup: 'mine', folderIds: file.canvasIds.map(projectFolderId),
          detail: file.canvasIds.map(id => owners.get(id)).join('、') });
      }));
      if (current !== revision) return;
      files.forEach((file, i) => {
        if (file.blob && !file.src && file.assetType !== 'text') {
          if (!urls.has(file.key)) urls.set(file.key, URL.createObjectURL(file.blob));
          file.src = items[i].src = urls.get(file.key);
        }
      });
      for (const [key, url] of urls) {
        if (!unique.has(key)) { URL.revokeObjectURL(url); urls.delete(key); }
      }
      setInventory({ scope, files, items, error: groups.some(group => group.status === 'rejected') ? '部分画布素材读取失败' : '' });
    }
    const onFiles = event => {
      if (!owners.has(event.detail?.projectId)) return;
      clearTimeout(timer);
      timer = setTimeout(refresh, 60);
    };
    const onVisible = () => { if (!document.hidden) refresh(); };
    refresh();
    window.addEventListener('im-project-files-change', onFiles);
    window.addEventListener('im-canvas-assets-change', onFiles);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      revision++;
      clearTimeout(timer);
      window.removeEventListener('im-project-files-change', onFiles);
      window.removeEventListener('im-canvas-assets-change', onFiles);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', onVisible);
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, [scope, publicAssetCatalog]);

  return useMemo(() => {
    const local = inventory?.scope === scope ? inventory : null;
    const scopedItems = local?.items || [];
    const owned = new Set(scopedItems.map(item => item.key));
    const others = [...samples, ...people].filter(item => item.sourceGroup !== 'mine' || !owned.has(item.key));
    return { projects, currentProjectId, projectFiles: local?.files || [], items: [...scopedItems, ...shared.items, ...others],
      directories: { mine: myDirectories, public: shared.directories }, loading: !local, error: local?.error || '' };
  }, [scope, inventory, shared, samples, people, myDirectories, projects, currentProjectId]);
}
