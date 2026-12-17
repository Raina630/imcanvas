import { appendCanvasNodes } from './im-canvas-node-names.js';
import { defaultNodeDimensions, freeCardPosition, groupBounds, humanGroupFrames, nodeBounds, nodeSize } from './im-canvas-human-nodes.js';
import { buildNightBatchPlan } from './im-canvas-night-batch-plan.js';

const shotPitch = 424;
const shotsPerBoard = 8;

export function nightBatchShotReferences(script, shot) {
  const ids = new Set(shot.assetIds || []), seen = new Set();
  return (script.assets || []).filter(asset => ids.has(asset.id) && asset.src && !seen.has(asset.src) && seen.add(asset.src))
    .map(asset => ({ source: 'night-batch', id: asset.src, src: asset.src, type: 'image', name: asset.name || '参考图' }));
}

// Backfill older expansions once, without replacing prompts, results or user edits.
export function restoreNightBatchReferences(nodes, job) {
  const patches = new Map();
  for (const [i, script] of job.scripts.entries()) {
    const group = 'night-' + job.id + '-' + i;
    for (const [index, shot] of script.shots.entries()) {
      const refs = nightBatchShotReferences(script, shot);
      patches.set(group + '-image-' + (index + 1), refs);
      patches.set(group + '-clip-' + (index + 1), refs);
      patches.set(group + '-voice-' + (index + 1), []);
    }
    patches.set(group + '-final', []);
    for (let start = 0; start < script.shots.length; start += shotsPerBoard) {
      const unique = new Map(script.shots.slice(start, start + shotsPerBoard).flatMap(shot => nightBatchShotReferences(script, shot)).map(ref => [ref.id, ref]));
      patches.set(group + '-board-' + start, [...unique.values()]);
    }
  }
  let changed = false;
  const next = nodes.map(node => {
    if (node.nightBatchReferenceVersion === 1 || !patches.has(node.id)) return node;
    changed = true;
    const refs = new Map(patches.get(node.id).map(ref => [JSON.stringify([ref.source, ref.projectId || '', ref.id]), ref]));
    for (const ref of node.references || []) refs.set(JSON.stringify([ref.source, ref.projectId || '', ref.id]), ref);
    return { ...node, references: [...refs.values()], nightBatchReferenceVersion: 1 };
  });
  return changed ? next : nodes;
}

// Only media references go in the canvas document. The batch service owns the files.
export function appendNightBatch(state, job, { includeIncomplete = false } = {}) {
  if (job.status === 'draft') return appendNightBatchDraft(state, job);
  if (job.status !== 'done' && !includeIncomplete) return {};
  const existing = new Map(state.nodes.map(node => [node.id, node]));
  const existingEdges = new Set(state.nodeEdges.map(edge => edge.id));
  const occupied = [...state.nodes.map(nodeBounds), ...humanGroupFrames(state.nodes).map(groupBounds)];
  const additions = [], edges = [], names = { ...state.groupNames.byId };
  for (const [i, script] of job.scripts.entries()) {
    const groupId = 'night-' + job.id + '-' + i;
    const shots = script.shots;
    if (!shots.length || (!script.video && !includeIncomplete) || existing.has(groupId + '-final')) continue;
    const title = script.name.replace(/\.(?:txt|md)$/i, '');
    const hasClips = shots.some(shot => shot.video);
    const withClipLayout = hasClips || job.workflowVersion === 2;
    const pitch = withClipLayout ? shotPitch : 252;
    const firstBoard = existing.get(groupId + '-board-0');
    const legacyColumns = firstBoard && state.nodes.some(node => node.groupId === groupId && node.kind === '图片' && !node.previewLongSide);
    const previewSize = nodeSize({ kind: '图片', ...defaultNodeDimensions('图片') });
    // When filling in a partial batch, keep its existing columns aligned.
    const stillX = legacyColumns ? 340 : nodeSize({ kind: '分镜' }, { plannedStoryboard: true }).width + 40;
    const clipX = stillX + previewSize.width + 35;
    const finalX = withClipLayout ? clipX + previewSize.width + 35 : clipX;
    const width = finalX + previewSize.width;
    const firstBoardOffset = (Math.min(shots.length, shotsPerBoard) - 1) / 2 * pitch + 100;
    const origin = firstBoard ? { x: firstBoard.x, y: firstBoard.y - firstBoardOffset - 24 }
      : freeCardPosition(116, 112, 1390, width, shots.length * pitch, occupied);
    const middle = Math.round((shots.length - 1) * pitch / 2 + 100);
    function node(id, kind, title, x, y, fields) {
      const item = { id: groupId + '-' + id, groupId, nightBatchId: job.id, kind, title,
        x: origin.x + x, y: origin.y + 24 + y, ...defaultNodeDimensions(kind), ...fields };
      if (!existing.has(item.id)) additions.push(item);
      return item.id;
    }
    function connect(from, to) {
      const id = from + '-to-' + to;
      if (!existingEdges.has(id)) edges.push({ id, from, to, fromSide: 'right', toSide: 'left', directed: true });
    }
    function media(src, type, name, poster) {
      return src ? { source: 'night-batch', id: src, src, name, type, ...(poster && { poster }) } : undefined;
    }
    const final = script.video && node('final', '视频', title + ' · 合成视频', finalX, middle, {
      content: title, media: media(script.video, 'video/mp4', title + '.mp4', shots[0].image)
    });
    for (let start = 0; start < shots.length; start += shotsPerBoard) {
      const part = shots.slice(start, start + shotsPerBoard);
      const board = node('board-' + start, '分镜', '分镜故事版' + (shots.length > shotsPerBoard ? ' ' + (start / shotsPerBoard + 1) : ''), 0,
        (start + (part.length - 1) / 2) * pitch + 100, {
          storyboardForm: { mode: 'script', script: script.text || shots.map(shot => shot.description).join('\n'), tone: script.style || '' },
          storyboardPlan: { revision: 1, mode: 'script', segmentCount: 1, duration: part.at(-1).end - part[0].start,
            shots: part.map((shot, offset) => ({ ...shot, number: start + offset + 1, segment: 1, title: shot.framing || '' })) }
        });
      for (const [offset, shot] of part.entries()) {
        if (!shot.image && !script.video) continue;
        const number = start + offset + 1, y = (number - 1) * pitch;
        const label = '镜头 ' + String(number).padStart(2, '0');
        const still = node('image-' + number, '图片', label + ' · 画面', stillX, y, {
          content: shot.prompt || shot.description, media: media(shot.image, 'image/jpeg', label + '.jpg')
        });
        connect(board, still);
        if (!shot.video) {
          if (final) connect(still, final);
          continue;
        }
        const voice = node('voice-' + number, '音频', label + (shot.dialogue ? ' · 音色' : ' · 音色（静音）'), stillX, y + 218, {
          content: shot.dialogue || '本镜头无对白，保留静音轨。', media: media(shot.audio, 'audio/wav', label + '音轨.wav')
        });
        const video = node('clip-' + number, '视频', label + ' · 视频', clipX, y + 100, {
          content: shot.prompt, media: media(shot.video, 'video/mp4', label + '.mp4', shot.image)
        });
        connect(board, voice);
        connect(still, video);
        connect(voice, video);
        if (final) connect(video, final);
      }
    }
    names[groupId] ??= title;
    occupied.push({ ...origin, width, height: shots.length * pitch + 36 });
  }
  const appended = additions.length ? appendCanvasNodes(state, additions) : { nodes: state.nodes };
  const restored = restoreNightBatchReferences(appended.nodes, job);
  if (!additions.length && !edges.length && restored === state.nodes) return {};
  return { ...appended, nodes: restored, nodeEdges: [...state.nodeEdges, ...edges],
    groupNames: { ...state.groupNames, byId: names } };
}

function appendNightBatchDraft(state, job) {
  const snapshot = job.snapshot || {};
  const scripts = snapshot.scripts?.length ? snapshot.scripts : (snapshot.inputs || []).map(input =>
    input.text?.trim() ? buildNightBatchPlan(input) : { ...input, shots: [], assets: [] });
  const additions = [], edges = [], names = { ...state.groupNames.byId };
  const occupied = [...state.nodes.map(nodeBounds), ...humanGroupFrames(state.nodes).map(groupBounds)];
  for (const [index, script] of scripts.entries()) {
    const groupId = 'night-' + job.id + '-' + index;
    if (state.nodes.some(node => node.nightBatchId === job.id && node.groupId === groupId)) continue;
    const title = script.name || '未命名脚本';
    let time = 0;
    const shots = (script.shots || []).map((shot, i) => {
      const start = time;
      time += Number(shot.duration) || 3;
      return { ...shot, number: i + 1, segment: 1, start, end: time, title: shot.framing || '' };
    });
    const kind = shots.length ? '分镜' : '文本';
    const draft = { id: groupId + '-draft', groupId, nightBatchId: job.id, nightBatchReferenceVersion: 1,
      kind, title, ...defaultNodeDimensions(kind),
      content: script.text || '',
      ...(shots.length ? {
        storyboardForm: { mode: 'script', script: script.text || '', tone: script.style || '' },
        storyboardPlan: { revision: 1, mode: 'script', segmentCount: 1, duration: time, shots },
        references: [...new Map(shots.flatMap(shot => nightBatchShotReferences(script, shot)).map(ref => [ref.id, ref])).values()]
      } : { textPrompt: script.text || '' }) };
    const { width, height } = nodeSize(draft);
    const origin = freeCardPosition(116, 112, 1390, width, height, occupied);
    const node = { ...draft, ...origin, ...(shots.length && { title: '分镜故事板' }) };
    additions.push(node);
    names[groupId] = title + ' · 夜间跑批';
    occupied.push(nodeBounds(node));
    if (shots.length) {
      const children = draftShotGraph(node, groupId, job.id, script, shots);
      additions.push(...children.nodes);
      edges.push(...children.edges);
      const box = children.nodes.reduce((all, item) => ({ right: Math.max(all.right, item.x + nodeSize(item).width),
        bottom: Math.max(all.bottom, item.y + nodeSize(item).height) }), { right: 0, bottom: 0 });
      occupied.push({ x: origin.x, y: origin.y, width: box.right - origin.x, height: box.bottom - origin.y });
    }
  }
  return additions.length ? { ...appendCanvasNodes(state, additions), nodeEdges: [...state.nodeEdges, ...edges],
    groupNames: { ...state.groupNames, byId: names } } : {};
}

const draftSegmentSize = 3;
const draftGap = 60;
// A draft opens as the full chain: board -> segment script -> shot images -> segment video -> final video.
function draftShotGraph(board, groupId, jobId, script, shots) {
  const nodes = [], edges = [];
  const base = { groupId, nightBatchId: jobId, nightBatchReferenceVersion: 1 };
  const link = (from, to) => edges.push({ id: from + '-to-' + to, from, to, fromSide: 'right', toSide: 'left', directed: true });
  const scriptX = board.x + nodeSize(board).width + draftGap;
  const imageSize = nodeSize({ kind: '图片', ...defaultNodeDimensions('图片'), creationSettings: { aspectRatio: '16:9' } });
  const scriptWidth = nodeSize({ kind: '文本', ...defaultNodeDimensions('文本') }).width;
  const imageX = scriptX + scriptWidth + draftGap, videoX = imageX + imageSize.width + draftGap;
  const finalX = videoX + imageSize.width + draftGap;
  const segments = [];
  for (let start = 0; start < shots.length; start += draftSegmentSize) segments.push(shots.slice(start, start + draftSegmentSize));
  let y = board.y;
  const videoIds = [];
  segments.forEach((part, index) => {
    const top = y, tag = groupId + '-seg' + (index + 1);
    const text = part.map(shot => '镜头 ' + shot.number + '：' + shot.description).join('\n');
    const imageIds = part.map((shot, offset) => {
      const id = tag + '-image-' + (offset + 1);
      nodes.push({ id, ...base, kind: '图片', x: imageX, y: top + offset * (imageSize.height + 48),
        ...defaultNodeDimensions('图片'), creationSettings: { aspectRatio: '16:9' }, content: shot.prompt || shot.description,
        references: nightBatchShotReferences(script, shot) });
      return id;
    });
    const height = part.length * imageSize.height + (part.length - 1) * 48;
    const scriptId = tag + '-script';
    nodes.push({ id: scriptId, ...base, kind: '文本', x: scriptX, y: top + height / 2 - 100, ...defaultNodeDimensions('文本'),
      content: text, textPrompt: text });
    link(board.id, scriptId);
    const videoId = tag + '-video';
    nodes.push({ id: videoId, ...base, kind: '视频', x: videoX, y: top + height / 2 - imageSize.height / 2,
      ...defaultNodeDimensions('视频'), creationSettings: { aspectRatio: '16:9' }, content: text });
    videoIds.push(videoId);
    for (const id of imageIds) { link(scriptId, id); link(id, videoId); }
    y = top + height + 80;
  });
  if (videoIds.length > 1) {
    const finalId = groupId + '-final';
    nodes.push({ id: finalId, ...base, kind: '视频', x: finalX, y: (board.y + y - 80) / 2 - imageSize.height / 2,
      ...defaultNodeDimensions('视频'), creationSettings: { aspectRatio: '16:9' }, content: script.name || '' });
    for (const id of videoIds) link(id, finalId);
  }
  return { nodes, edges };
}
