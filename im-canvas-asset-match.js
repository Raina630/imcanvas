import { mentionFacetValues } from './im-canvas-asset-directory.js';
import { assetDisplayName, assetMentionKey, toAssetReference, validMentions } from './im-canvas-asset-mentions.js';
import { audioPromptLimit, defaultVideoMode, nodePromptMentions, promptValue } from './im-canvas-generation-draft.js';

const referenceSources = new Set(['project', 'sample', 'public', 'personal-person', 'public-person', 'canvas-node', 'demo', 'night-batch']);
const genericNames = new Set(['图片', '视频', '音频', '文本', '素材', '文件', '参考', '文案', '数字人', '外观', '内饰', '宣传图', '海报', '封面']);
const modelCode = /^(?:智己\s*)?LS?\d{1,2}$/i;
const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const intersects = (a, b) => a.start < b.end && b.start < a.end;

export function supportsAssetReference(types = [], type) {
  return types.includes(type === 'person' ? 'image' : type);
}

function aliasesFor(asset) {
  const name = asset.name.trim();
  const stem = assetDisplayName(name);
  const tags = [stem, asset.keywords, asset.aiTags, asset.scene].flat()
    .flatMap(value => String(value || '').split(/[·_、，,|；;]/u)).map(value => value.trim());
  const aliases = new Map([[name, true], [stem, true]]);
  for (const tag of tags) if (!aliases.has(tag)) aliases.set(tag, false);
  return [...aliases].filter(([alias]) => /\p{Script=Han}{2}|[a-z0-9]{3}/iu.test(alias) &&
    !genericNames.has(alias) && !modelCode.test(alias));
}

function findRanges(prompt, text) {
  const startsWithWord = /^[a-z0-9]/i.test(text);
  const endsWithWord = /[a-z0-9]$/i.test(text);
  const pattern = (startsWithWord ? '(?<![a-z0-9])' : '') + escapeRegExp(text) + (endsWithWord ? '(?![a-z0-9])' : '');
  return [...prompt.matchAll(new RegExp(pattern, 'gi'))].flatMap(match => {
    const at = match.index;
    const marker = /[@＠]/u.test(prompt[at - 1] || '');
    if (marker && /[a-z0-9._%+@-]/i.test(prompt[at - 2] || '')) return [];
    return [{ start:marker ? at - 1 : at, end:at + match[0].length }];
  });
}

function referencedType(prompt, start) {
  const lead = prompt.slice(Math.max(0, start - 18), start);
  if (/(?:背景音[乐频]?|配乐|音效|音频|BGM|歌曲|配音)[\s“「《：:]*$/iu.test(lead)) return 'audio';
  if (/(?:视频|片段|短片|镜头)[\s“「《：:]*$/u.test(lead)) return 'video';
  if (/(?:图片|照片|参考图|封面)[\s“「《：:]*$/u.test(lead)) return 'image';
  if (/(?:文案|稿件|脚本|文本)[\s“「《：:]*$/u.test(lead)) return 'text';
  if (/(?:人物|数字人|角色|主演)[\s“「《：:]*$/u.test(lead)) return 'person';
  return '';
}

// Older matches placed keyword and model references on separate lines at the end.
function trailingMentionLines(prompt, mentions) {
  const lines = new Map();
  let tail = prompt.length;
  for (let i = mentions.length - 1; i >= 0; i--) {
    const ref = mentions[i];
    const newline = prompt.lastIndexOf('\n', ref.start - 1);
    if (newline < 0 || prompt.slice(newline + 1, ref.start).trim() || prompt.slice(ref.end, tail).trim()) break;
    const start = prompt[newline - 1] === '\r' ? newline - 1 : newline;
    if (!mentions.some(other => other !== ref && assetMentionKey(other) === assetMentionKey(ref))) {
      lines.set(assetMentionKey(ref), { start, end:ref.end });
    }
    tail = start;
  }
  return lines;
}

function renderMatches(prompt, mentions, matches) {
  const removals = new Map(matches.filter(match => match.oldLine).map(match => [assetMentionKey(match.asset), match.oldLine]));
  const edits = mentions.map(ref => removals.get(assetMentionKey(ref)) || { start:ref.start, end:ref.end, asset:ref });
  for (const { start, end, asset, replaceName } of matches) {
    // Keep descriptive words (e.g. a scene or a model) immediately before their tag.
    const replace = replaceName || /^[@＠]/u.test(prompt[start]);
    edits.push({ start:replace ? start : end, end, asset });
  }
  edits.sort((a, b) => a.start - b.start || a.end - b.end);
  let value = '', cursor = 0;
  const refs = [];
  for (const { start, end, asset } of edits) {
    value += prompt.slice(cursor, start);
    if (asset) {
      const at = value.length;
      value += '@' + asset.name;
      refs.push({ ...toAssetReference(asset), start:at, end:value.length });
    }
    cursor = end;
  }
  return { value:value + prompt.slice(cursor), refs };
}

export function matchNodeAssets(node, assets, types, { projectId, modelCodes = [], protectedRanges = [] } = {}) {
  const prompt = promptValue(node);
  if (!prompt.trim()) return { status:'empty' };

  const mentions = validMentions(prompt, nodePromptMentions(node));
  const trailing = trailingMentionLines(prompt, mentions);
  const used = new Set(mentions.map(assetMentionKey));
  if (node.media?.id) used.add(assetMentionKey(node.media));
  const catalog = assets.filter(asset => asset?.id && asset.name?.trim() && referenceSources.has(asset.source) &&
    supportsAssetReference(types, asset.type) && (asset.source !== 'canvas-node' || asset.available));
  const ranked = [];
  for (const asset of catalog) {
    const priority = asset.source === 'canvas-node' ? 2 : Number(Boolean(projectId && (asset.projectId === projectId || asset.canvasIds?.includes(projectId))));
    for (const [alias, replaceName] of aliasesFor(asset)) {
      for (const range of findRanges(prompt, alias)) {
        const type = referencedType(prompt, range.start);
        if (type && type !== asset.type) continue;
        ranked.push({ ...range, asset, replaceName, priority, contextual:Boolean(type) });
      }
    }
  }
  ranked.sort((a, b) => (b.end - b.start) - (a.end - a.start) || Number(b.replaceName) - Number(a.replaceName) ||
    Number(b.contextual) - Number(a.contextual) || Number(trailing.has(assetMentionKey(b.asset))) - Number(trailing.has(assetMentionKey(a.asset))) ||
    b.priority - a.priority || a.start - b.start);

  const matches = [];
  const occupied = [...mentions, ...protectedRanges];
  const mentionAt = new Map(mentions.map(ref => [ref.start, assetMentionKey(ref)]));
  for (const range of ranked) {
    if (mentionAt.get(range.end) === assetMentionKey(range.asset)) occupied.push(range);
  }
  let alreadyMatched = false;
  function accept(match) {
    const { asset } = match;
    const key = assetMentionKey(asset);
    const mediaKey = asset.media?.id ? assetMentionKey(asset.media) : key;
    const oldLine = trailing.get(key);
    if (occupied.some(range => intersects(match, range)) || (!oldLine && (used.has(key) || used.has(mediaKey)))) {
      alreadyMatched ||= used.has(key) || used.has(mediaKey);
      return;
    }
    used.add(key);
    used.add(mediaKey);
    occupied.push(match);
    trailing.delete(key);
    matches.push({ ...match, oldLine });
  }
  for (const match of ranked) accept(match);

  // Use model names as a fallback when the prompt has no more specific visual references.
  const isVisual = asset => asset.type === 'image' || asset.type === 'video';
  const allowNewModelMatch = !mentions.some(isVisual) && !matches.some(match => isVisual(match.asset));
  if (allowNewModelMatch || trailing.size) {
    for (const code of modelCodes) {
      const range = findRanges(prompt, code).find(item => !occupied.some(mark => intersects(item, mark)));
      if (!range) continue;
      const related = catalog.filter(asset => isVisual(asset) && (trailing.has(assetMentionKey(asset)) || (allowNewModelMatch && !used.has(assetMentionKey(asset)))) &&
        mentionFacetValues(asset).model.some(value => value.toUpperCase() === code.toUpperCase()));
      const asset = related.find(item => trailing.has(assetMentionKey(item))) ||
        related.find(item => item.type === 'image' && item.sourceGroup === 'public') || related[0];
      if (asset) accept({ ...range, asset, replaceName:false });
    }
  }

  if (!matches.length) return { status:alreadyMatched || mentions.length ? 'existing' : 'no-match' };
  const { value, refs } = renderMatches(prompt, mentions, matches);
  if (node.kind === '音频' && Array.from(value).length > audioPromptLimit) return { status:'too-long' };
  const patch = { [node.kind === '文本' ? 'textPrompt' : 'content']:value, promptMentions:refs };
  if (node.kind === '视频' && (!node.creationSettings?.referenceMode || node.creationSettings.referenceMode === '文生视频')) {
    const inputs = [...new Map([...(node.references || []), ...refs].map(ref => [assetMentionKey(ref), ref])).values()];
    const referenceMode = defaultVideoMode({ ...node, references:inputs, promptMentions:[] });
    if (referenceMode !== '文生视频') patch.creationSettings = { ...node.creationSettings, referenceMode };
  }
  return { status:'matched', count:matches.length, patch };
}
