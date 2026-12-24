// Read-through inventory. Canvas membership and the owning file's identity are separate.
(() => {
  'use strict';
  const files = window.IMCanvasProjectFiles;
  const kinds = { 文本: 'text', 图片: 'image', 视频: 'video', 音频: 'audio', 数字人: 'person', 分镜: 'text', 剪辑: 'video' };
  const sources = new Set(['project', 'public', 'public-group', 'sample', 'demo', 'night-batch', 'personal-person', 'public-person']);
  const mediaOutputs = node => Array.isArray(node.generatedPreview?.items) ? node.generatedPreview.items : [];
  const title = node => node.title || node.humanPromptTitle || node.kind || '素材';
  const keyOf = ref => JSON.stringify([ref.source, ref.source === 'project' ? ref.projectId : '', ref.id]);
  const textId = (node, field) => 'canvas-text:' + encodeURIComponent(node.id) + ':' + field;
  const personId = group => 'canvas-person:' + encodeURIComponent(group);
  const array = value => Array.isArray(value) ? value : [];
  // An editor may already have unsaved changes. Hand off public IDs instead of rewriting its document.
  const seriesKey = projectId => files.documentKey(projectId) + '.image-series';
  function pendingSeries(projectId) {
    try {
      const batches = JSON.parse(localStorage.getItem(seriesKey(projectId)) || '[]');
      return array(batches).filter(batch => batch?.id && array(batch.images).length &&
        batch.images.every(image => image?.source === 'public' && image.type === 'image' && image.id));
    } catch { return []; }
  }
  function queuePublicSeries(projectId, images) {
    const id = 'series-' + (globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random());
    const batch = { id, images:images.map(image => ({ source:'public', type:'image', id:image.id, name:image.name })) };
    localStorage.setItem(seriesKey(projectId), JSON.stringify([...pendingSeries(projectId), batch]));
    notifyCanvasChanged(projectId);
  }
  function nextPublicSeries(projectId) {
    const batches = pendingSeries(projectId);
    if (!batches.length) return null;
    // Only acknowledge an import once its nodes are in the saved document.
    const saved = new Set(array(readDocument(projectId).nodes).map(node => node?.id));
    const remaining = batches.filter(batch => !saved.has(batch.id + '-0'));
    if (remaining.length !== batches.length) {
      if (remaining.length) localStorage.setItem(seriesKey(projectId), JSON.stringify(remaining));
      else localStorage.removeItem(seriesKey(projectId));
    }
    return remaining[0] || null;
  }
  function readDocument(projectId) {
    const stored = localStorage.getItem(files.documentKey(projectId));
    try { return JSON.parse(stored || '{}') || {}; }
    catch { return {}; } // The independent upload store still works with an unreadable old document.
  }

  function assetType(type, name = '') {
    if (type === 'digital-human' || type === 'person') return 'person';
    const base = type?.split('/')[0];
    if (['image','video','audio','text'].includes(base)) return base;
    const extension = String(name || '').toLowerCase().split('.').pop();
    if (/^(jpg|jpeg|png|webp|avif|gif|svg|bmp)$/.test(extension)) return 'image';
    if (/^(mp4|webm|mov|m4v)$/.test(extension)) return 'video';
    if (/^(wav|ogg|mp3|m4a|aac|flac)$/.test(extension)) return 'audio';
    return extension === 'txt' ? 'text' : 'file';
  }

  function mediaRef(raw, projectId, defaultType) {
    if (typeof raw?.id !== 'string' || !raw.id || !sources.has(raw.source)) return null;
    const type = assetType(raw.type || defaultType, raw.name);
    return { source:raw.source, id:raw.id, type, name:raw.name || '',
      ...(raw.source === 'project' && { projectId:raw.projectId || projectId }) };
  }

  function texts(node) {
    const fields = [];
    const push = (slot, text) => {
      if (typeof text === 'string' && text.trim() && text !== '新建' + node.kind + '节点' &&
          !fields.some(field => field.text === text)) fields.push({id:textId(node,slot), text});
    };
    if (node.kind === '文本' || (!kinds[node.kind] && !node.media)) push('content', node.content);
    push('result', node.generatedPreview?.text);
    if (node.kind === '分镜') {
      const shots = array(node.storyboardPlan?.shots).filter(shot => shot && typeof shot === 'object');
      if (shots?.length) push('shots', shots.map((shot,i) => {
        const timing = Number.isFinite(shot.start) && Number.isFinite(shot.end) ? '（' + shot.start + '–' + shot.end + ' 秒）' : '';
        return '镜头' + String(shot.number || i + 1).padStart(2,'0') + (shot.title ? ' · ' + shot.title : '') + timing + '\n' + (shot.description || '');
      }).join('\n\n'));
      push('script', node.storyboardForm?.script);
    }
    return fields;
  }

  function humanGroup(doc, group) {
    const members = array(doc.nodes).filter(node => node?.groupId === group);
    const legacyViews = members.some(node => ['数字人三视图', '数字人四视图'].includes(node.title));
    const findRole = name => members.find(node => node.agentTask?.role === name || node.humanRole === name ||
      (node.humanOptionId || node.humanPromptTitle || legacyViews) && node.id.endsWith('-' + name));
    const portrait = findRole('portrait');
    if (!portrait) return null;
    const output = node => node && (mediaOutputs(node)[0] || node.media);
    const face = output(portrait);
    if (!face) return null;
    const nodesByRole = { portrait };
    for (const role of ['views', 'front', 'side', 'back', 'voice']) {
      const node = findRole(role);
      if (node) nodesByRole[role] = node;
    }
    const viewFiles = Object.fromEntries(['front', 'side', 'back'].map(name => [name, output(nodesByRole[name])]).filter(([, file]) => file));
    return { id:personId(group), name:doc.groupNames?.byId?.[group] || '数字人', face, nodesByRole,
      views:output(nodesByRole.views), viewFiles, voice:output(nodesByRole.voice) };
  }

  // Keep moved groups linked to the same asset. Only editable node data and
  // durable media references contribute to the saved revision.
  function humanRevision(nodesByRole = {}) {
    const ref = item => item && [item.source, item.projectId, item.id, item.nodeId, item.name, item.type,
      item.start, item.end, item.fallbackId];
    const fields = ['portrait', 'views', 'front', 'side', 'back', 'voice'].map(role => {
      const node = nodesByRole[role];
      return node && [node.kind, title(node), node.content, node.creationSettings, node.generationQuantity,
        array(node.references).map(ref), array(node.promptMentions).map(ref), ref(node.media), mediaOutputs(node).map(ref)];
    });
    const json = JSON.stringify(fields);
    let revision = 2166136261;
    for (let i = 0; i < json.length; i++) revision = Math.imul(revision ^ json.charCodeAt(i), 16777619);
    return revision >>> 0;
  }
  function markHumanAssetCopy(file, nodes) {
    const byRole = Object.fromEntries(nodes.map(node => [node.humanRole, node]));
    if (byRole.portrait?.humanAssetRef) {
      byRole.portrait.humanAssetRevisions = { source:humanRevision(file.person.nodesByRole), copy:humanRevision(byRole) };
    }
  }

  const flatten = folders => {
    const result = new Map();
    function visit(folder) {
      for (const file of folder.samples || []) result.set(file.id, file);
      (folder.children || []).forEach(visit);
    }
    folders.forEach(visit);
    return result;
  };
  let publicCatalog;
  window.addEventListener('im-library-change', () => { publicCatalog = null; });
  function currentPublicCatalog() {
    if (!publicCatalog) publicCatalog = window.IMLibrary.getCatalog({ forSavedReferences:true }).then(flatten).catch(error => { publicCatalog = null; throw error; });
    return publicCatalog;
  }

  async function managedPersonAsset(ref) {
    const library = window.IMManagement;
    const part = /^person-media:(portrait|views|voice):(.+)$/u.exec(ref.id);
    const referenceId = part ? part[2] : ref.id;
    const people = ref.source === 'public-person' ? library.readPeople({ activeOnly:true, referenceId }) : library.readMyPeople();
    const person = people.find(item => item.id === referenceId);
    if (!person) return null;
    const portrait = library.personPreview(person);
    const views = library.personViews(person);
    const voiceName = person.voice || person.name + '音色';
    function partRef(role, available, name) {
      return available ? { source:ref.source, id:'person-media:' + role + ':' + person.id,
        type:role === 'voice' ? 'audio' : 'image', name } : null;
    }
    const faceRef = partRef('portrait', portrait, person.name + '正面图');
    const viewsRef = partRef('views', views, person.name + '三视图');
    const voiceRef = partRef('voice', person.voiceFileId || person.voiceSrc, voiceName);
    if (!part) return { name:person.name, type:'digital-human', src:portrait,
      person:{ ...person, faceRef, viewsRef, voiceRef } };
    if (part[1] === 'portrait') return faceRef && { ...faceRef, src:portrait };
    if (part[1] === 'views') return viewsRef && { ...viewsRef, src:views };
    if (!voiceRef) return null;
    const blob = person.voiceFileId && await window.IMVoiceFiles.get(person.voiceFileId);
    if (blob) return { ...voiceRef, type:blob.type || 'audio', blob, size:blob.size };
    return person.voiceSrc ? { ...voiceRef, src:person.voiceSrc } : null;
  }

  function createReader(projectId, options) {
    const scope = files.projectListKey();
    function check() { if (files.projectListKey() !== scope) throw Error('当前账号已切换，请重新读取素材'); }
    const docs = new Map(), cache = new Map();
    if (options.document) docs.set(projectId, options.document);
    const documentFor = owner => {
      check();
      if (!docs.has(owner)) docs.set(owner, readDocument(owner));
      return docs.get(owner);
    };
    let providedPublic;
    async function stored(ref) {
      switch (ref.source) {
        case 'night-batch': {
          const output = /^api\/night-batches\/[a-f0-9-]{36}\/(?:asset-\d+-\d+\.(?:jpg|png|webp)|board-\d+-\d+\.jpg|voice-\d+-\d+\.wav|clip-\d+-\d+\.mp4|video-\d+\.mp4)$/i.test(ref.id);
          const bundled = /^assets\/(?!.*(?:\.\.|[:%?#\\]))[^\0]+\.(?:jpe?g|png|webp)$/iu.test(ref.id);
          if (!output && !bundled) return null;
          return { src: ref.id, name: ref.name || ref.id.split('/').pop(), type: ref.type };
        }
        case 'demo': {
          for (const [kind, choices] of Object.entries(globalThis.IMCanvasDemoAssets || {})) {
            const file = choices.find(item => item.id === ref.id);
            if (file) return { ...file, type:kinds[kind] };
          }
          return null;
        }
        case 'sample': return files.samples.find(file => file.id === ref.id);
        case 'public':
          if (options.publicCatalog && !providedPublic) providedPublic = flatten(options.publicCatalog);
          return (providedPublic || await currentPublicCatalog()).get(ref.id);
        case 'public-group': {
          if (options.publicCatalog && !providedPublic) providedPublic = flatten(options.publicCatalog);
          const group = (providedPublic || await currentPublicCatalog()).get(ref.id);
          return group && { ...group, type: 'image', isAssetGroup: true };
        }
        case 'public-person':
        case 'personal-person': return managedPersonAsset(ref);
        case 'project': {
          const src = await files.shareMediaUrl?.(ref);
          if (src) return { src, name:ref.name, type:ref.type };
          const record = ref.projectId && await files.get(ref.projectId, ref.id);
          const blob = record?.blob;
          return blob && { name:blob.name || ref.name, type:blob.type, blob, size:blob.size };
        }
      }
    }
    async function resolve(ref) {
      if (!ref) return null;
      const key = keyOf(ref);
      if (!cache.has(key)) cache.set(key, read(ref));
      const result = await cache.get(key);
      check();
      return result;
    }
    async function read(ref) {
      check();
      let data;
      if (ref.source === 'project' && ref.id.startsWith('canvas-text:')) {
        const doc = documentFor(ref.projectId);
        for (const node of array(doc.nodes)) {
          if (!node?.id) continue;
          const field = texts(node).find(item => item.id === ref.id);
          if (field) { data = {name:title(node), type:'text/plain', text:field.text}; break; }
        }
      } else if (ref.source === 'project' && ref.id.startsWith('canvas-person:')) {
        const group = decodeURIComponent(ref.id.slice('canvas-person:'.length));
        const person = humanGroup(documentFor(ref.projectId), group);
        if (person) {
          // A virtual person always resolves a physical face. Never recursively evaluate another canvas inventory.
          const face = mediaRef(person.face, ref.projectId, 'image');
          if (face && !(face.source === 'project' && /^canvas-(person|text):/.test(face.id))) {
            const cover = await resolve(face);
            if (cover) {
              const viewRefs = Object.fromEntries(Object.entries(person.viewFiles || {}).map(([role, file]) =>
                [role, mediaRef(file,ref.projectId,'image')]).filter(([,view]) => view));
              data = { ...cover, name:person.name, type:'digital-human',
                person:{ ...person, face:cover.src || '', faceRef:face,
                  viewsRef:mediaRef(person.views,ref.projectId,'image'), viewRefs,
                  voiceRef:mediaRef(person.voice,ref.projectId,'audio') } };
            }
          }
        }
      } else {
        data = await stored(ref);
      }
      if (!data) return null;
      const name = data.name || ref.name || ref.id;
      const normalized = assetType(data.type || ref.type, name);
      const type = normalized === 'person' ? 'digital-human' : data.type || ref.type;
      return { ...data, key:keyOf(ref), id:ref.id, name, type, assetType:normalized,
        ref:{ ...ref, name, type:normalized } };
    }
    return { resolve, documentFor, cache, check };
  }

  // Production files are saved early for task previews; publication is a separate decision.
  function publishedProductionAssets(doc) {
    const allowed = new Set(), controlled = new Set();
    const track = (id, approved) => {
      if (!id) return;
      controlled.add(id);
      if (approved) allowed.add(id);
    };
    const daily = doc.dailyCreation || {};
    for (const kind of ['oral', 'mixcut']) {
      for (const run of Object.values(daily[kind] || {})) {
        for (const job of array(run?.jobs)) for (const row of array(job?.rows)) {
          const id = row?.result?.assetId;
          const approved = ['completed', 'succeeded', 'ready'].includes(row?.status) &&
            row.review?.decision === 'approved' &&
            (!row.review.resultAssetId || row.review.resultAssetId === id);
          track(id, approved);
          // Intermediate clips are task inputs, not approved final outputs.
          track(id && id + '-human', false);
          track(id && id + '-broll', false);
        }
      }
    }
    for (const run of Object.values(daily.graphic || {})) {
      for (const row of Object.values(run?.rows || {})) {
        const confirmed = row?.approvalActive && row.copyConfirmedRevision === row.configRevision;
        for (const page of array(row?.pages)) for (const version of array(page?.versions)) {
          track(version?.ref?.id, confirmed && page.status === 'ready' &&
            page.review?.status === 'approved' && page.review.versionId === page.currentVersionId &&
            version.id === page.currentVersionId);
        }
      }
    }
    return id => controlled.has(id) ? allowed.has(id) : !/^(production-|graphic-asset-|graphic-archive-)/u.test(id);
  }

  async function listCanvasAssets(projectId, options = {}) {
    const reader = createReader(projectId, options);
    const doc = reader.documentFor(projectId);
    const candidates = new Map();
    function add(raw, type, fallbackId) {
      const ref = mediaRef(raw, projectId, type);
      if (!ref) return;
      const key = keyOf(ref);
      const prior = candidates.get(key);
      if (!prior || fallbackId && !prior.fallbackId) candidates.set(key,{ ref, fallbackId });
    }
    const uploads = await files.list(projectId);
    reader.check();
    for (const record of uploads) {
      const blob = record.blob;
      const ref = mediaRef({source:'project', projectId, id:record.id, name:blob.name, type:blob.type}, projectId);
      const key = keyOf(ref);
      reader.cache.set(key, { id:ref.id, key, name:ref.name, type:blob.type || ref.type, assetType:ref.type, blob, size:blob.size, ref });
      add(ref);
    }
    for (const batch of pendingSeries(projectId)) batch.images.forEach(image => add(image));
    const fields = [], groups = new Set();
    for (const node of array(doc.nodes)) {
      if (!node?.id) continue;
      const kind = kinds[node.kind];
      add(node.media, kind);
      for (const result of mediaOutputs(node)) add(result, kind, result?.fallbackId);
      for (const field of texts(node)) fields.push({node, field});
      if (node.groupId) groups.add(node.groupId);
      for (const refs of [node.references, node.promptMentions, node.contentMentions, node.storyboardForm?.ideaMentions,
        node.pendingGeneration?.draft?.references, node.agentTask?.draft?.references]) array(refs).forEach(ref => add(ref));
      for (const shot of array(node.storyboardPlan?.shots)) array(shot?.descriptionMentions).forEach(ref => add(ref));
    }
    const people = await Promise.all([...groups].map(async group => {
      const person = humanGroup(doc, group);
      if (!person) return null;
      const portrait = person.nodesByRole.portrait;
      const versions = portrait.humanAssetRevisions;
      if (versions && versions.copy === humanRevision(person.nodesByRole)) {
        const source = await reader.resolve(mediaRef(portrait.humanAssetRef, projectId, 'person'));
        if (source?.person && source.name === person.name && versions.source === humanRevision(source.person.nodesByRole)) return source.ref;
      }
      return {source:'project', id:person.id, type:'person'};
    }));
    people.forEach(ref => add(ref));
    for (const chat of [doc, ...array(doc.conversationHistory)]) {
      array(chat?.promptMentions).forEach(ref => add(ref));
      for (const message of array(chat?.messages)) {
        if (!message) continue;
        for (const refs of [message.mentions, message.references, message.plan?.mentions, message.customStyleMentions]) array(refs).forEach(ref => add(ref));
      }
    }
    const rows = new Map();
    const resolved = await Promise.all([...candidates.values()].map(async ({ ref, fallbackId }) =>
      await reader.resolve(ref) || (fallbackId && await reader.resolve(mediaRef({source:'demo', id:fallbackId}, projectId, ref.type)))));
    for (const row of resolved) if (row) rows.set(row.key, { ...row, projectId });
    for (const { node, field } of fields) {
      // A text file added to the canvas retains its original identity until edited.
      const original = mediaRef(node.media, projectId, 'text');
      if (original?.type === 'text') {
        const row = rows.get(keyOf(original));
        if (row && (row.text ?? await row.blob?.text()) === field.text) continue;
      }
      const ref = mediaRef({source:'project', id:field.id, name:title(node), type:'text'}, projectId);
      const key = keyOf(ref);
      rows.set(key,{ key,id:ref.id, projectId, name:ref.name, type:'text/plain', assetType:'text', text:field.text, ref });
    }
    reader.check();
    const publication = new Map();
    return [...rows.values()].filter(row => {
      if (row.ref?.source !== 'project') return true;
      const owner = row.ref.projectId || projectId;
      if (!publication.has(owner)) publication.set(owner, publishedProductionAssets(reader.documentFor(owner)));
      return publication.get(owner)(row.ref.id);
    });
  }

  // Same-document changes do not generate a native storage event. Other tabs already receive one.
  function notifyCanvasChanged(projectId) {
    window.dispatchEvent(new CustomEvent('im-canvas-assets-change', { detail:{ projectId } }));
  }
  window.addEventListener('storage', event => {
    if (!window.IMAccess?.session.authenticated || !event.key?.startsWith(files.documentKey(''))) return;
    const projectId = event.key.slice(files.documentKey('').length).replace(/\.image-series$/, '');
    if (!projectId.endsWith('.viewport')) notifyCanvasChanged(projectId);
  });
  Object.assign(files, { listCanvasAssets, notifyCanvasChanged, markHumanAssetCopy, queuePublicSeries, nextPublicSeries,
    resolveCanvasAsset(ref, options = {}) {
      return createReader(ref.projectId, options).resolve(mediaRef(ref, ref.projectId, ref.type));
    }
  });
})();
