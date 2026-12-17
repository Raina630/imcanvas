import { useEffect, useMemo, useState } from 'react';
import { assetSourceGroup, indexPublicMentionCatalog } from './im-canvas-asset-directory.js';
export { assetSourceGroup, filterAssetMentions, resolveMentionDirectoryPath, searchAssetMentions } from './im-canvas-asset-directory.js';

const sampleFolder = { id: 'shared-samples', name: '共享示例素材', children: [] };
const myPeopleFolder = { id: 'personal-people', name: '我的数字人', children: [] };
const publicPeopleFolder = { id: '__public_people__', name: '公共数字人', children: [] };
const projectFolderId = id => 'project:' + id;
const publicMentionExamples = new Map([
  ['public-general-ls8-hero', ['assets/covers-real/ls8-hero.jpg', 'public-ls8.png']],
  ['public-general-ls9-hero', ['assets/covers-real/ls9-hero.jpg', 'public-ls9.png']],
  ['design-public-road', ['assets/public-design/road.png', 'public-road.png']],
  ['design-public-night-audio', []],
  ['design-public-road-prompt', []],
].map(([id, [media, thumbnail]], order) => [id, { media, thumbnail, order }]));

export function assetMentionKey({ source, projectId, id }) {
  return JSON.stringify([source, projectId || '', id]);
}

// Documents store the library identity. Preview URLs and file contents belong to the live catalog.
export function toAssetReference({ source, projectId, id, type, name }) {
  return { source, id, type, name, ...(source === 'project' && { projectId }) };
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

function readPeople() {
  const people = window.IMManagement;
  const from = (records, source, library, folder) => records.map(person => row({
    source, id: person.id, name: person.name, type: 'person', src: person.face,
    referenceFacets: { format:['数字人'] }, folderIds: [folder.id], detail: [library + ' / ' + folder.name, person.voice].filter(Boolean).join(' · '),
  }));
  const published = (!window.IMAccess?.can || window.IMAccess.can('library.view.people'))
    ? from(people.readPeople({ activeOnly: true }), 'public-person', '公共素材', publicPeopleFolder) : [];
  try {
    return [...from(people.readMyPeople(), 'personal-person', '我的素材', myPeopleFolder), ...published];
  } catch {
    return published;
  }
}

export function useAssetMentionCatalog(projects, publicAssetCatalog, currentProjectId) {
  const scope = JSON.stringify(projects.map(({ id, title }) => [id, title]));
  const [inventory, setInventory] = useState(null);
  const [people, setPeople] = useState(readPeople);
  const shared = useMemo(() => {
    const catalog = indexPublicMentionCatalog(publicAssetCatalog);
    const peopleRoots = new Set(catalog.directories.filter(folder => /数字人/.test(folder.name)).map(folder => folder.id));
    return { directories: [...catalog.directories.filter(folder => !peopleRoots.has(folder.id)), publicPeopleFolder],
      items: catalog.items.map(file => {
        const example = publicMentionExamples.get(file.id);
        return row({ ...file,
          folderIds: peopleRoots.has(file.folderIds?.[0]) ? [publicPeopleFolder.id, ...file.folderIds.slice(1)] : file.folderIds,
          type: file.type === 'group' ? 'group' : mediaType(file),
          mentionOrder: example?.order,
          mentionThumbnail: example?.thumbnail && (file.poster || file.src) === example.media
            ? 'assets/asset-picker/' + example.thumbnail : undefined });
      }) };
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
    function refresh() { setPeople(readPeople()); }
    const onStorage = ({ key }) => {
      if (!key || key === 'imCanvas.publicPeople.v1' || key.startsWith('imCanvas.personalPeople.v1:')) refresh();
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
