import { entities, findSubjects, readFields } from './im-canvas-storyboard-subjects.js';
import { storyboardExampleFields } from './im-canvas-storyboard-example.js';

export const storyboardDurations = [
  { seconds: 15, shots: 8, segments: 1 },
  { seconds: 30, shots: 16, segments: 2 },
  { seconds: 60, shots: 32, segments: 4 },
  { seconds: 120, shots: 64, segments: 8 }
];

export function shotHeading(shot) {
  const label = '镜头' + String(shot.number).padStart(2, '0');
  return shot.title && !/^(?:镜头|镜|分镜|shot)\s*[\d零〇一二三四五六七八九十百]+$/iu.test(shot.title.trim())
    ? label + ' · ' + shot.title.trim() : label;
}

export function storyboardPreviewText(node) {
  const shots = node.storyboardPlan?.shots;
  if (shots?.length) return shots.map(shot => {
    const timing = Number.isFinite(shot.start) && Number.isFinite(shot.end) ? `（${shot.start}–${shot.end} 秒）` : '';
    return shotHeading(shot) + timing + '\n' + (shot.description || '');
  }).join('\n\n');
  const form = resolveStoryboardForm(node.storyboardForm);
  return form.mode === 'script' ? form.script || form.idea : form.idea || form.script;
}

export function resolveStoryboardForm(saved = {}) {
  const form = {};
  for (const key of ['idea', 'script', 'genre', 'tone', 'characters', 'requirements']) {
    form[key] = typeof saved?.[key] === 'string' ? saved[key] : '';
  }
  for (const key of ['idea', 'script']) {
    const mentions = saved?.[key + 'Mentions'];
    form[key + 'Mentions'] = Array.isArray(mentions) ? mentions.filter(mention =>
      mention?.id && Number.isInteger(mention.start) && Number.isInteger(mention.end) && mention.start >= 0 &&
      mention.end <= form[key].length && form[key].slice(mention.start, mention.end) === '@' + mention.name) : [];
  }
  form.duration = storyboardDurations.find(option => option.seconds === Number(saved?.duration))?.seconds || 15;
  form.mode = saved?.mode === 'script' ? 'script' : 'auto';
  form.model = ['', 'GVLM 3.1'].includes(saved?.model) ? saved.model : 'doubao-seed-2-1-pro';
  return form;
}

// Directions for the local planning preview. The selected model is a preference saved with the brief.
const narrativeBeats = [
  ['开场', '交代事件发生的时间、地点。'],
  ['人物出场', '让主体与周围环境产生联系。'],
  ['动机', '让一个具体动作带出主体的目标。'],
  ['阻力', '表现妨碍目标实现的变化。'],
  ['发现', '将注意力转向影响下一步行动的线索。'],
  ['转折', '通过前后动作的变化交代决定。'],
  ['回应', '展示行动的结果及其对周围的影响。'],
  ['收束', '呼应开场，以一个完整的画面结束。']
];
const cameraDirections = [
  ['环境全景', '用全景建立空间，保留环境中的方位线索。'],
  ['中景跟拍', '跟随主体移动，在中景中交代动作。'],
  ['视线近景', '随主体的视线切入近景，交代关注点。'],
  ['动作特写', '截取关键动作的细节，在动作完成前留出剪接点。'],
  ['主观镜头', '从主体的观察位置展示所见，让观众先看到变化。'],
  ['反打镜头', '切到另一侧的反应，并保持视线方向连贯。'],
  ['侧面中景', '在侧面中景中连接动作的起点与结果。'],
  ['固定空镜', '让环境细节停留片刻，留出转场空间。']
];

function planFromIdea(form, preset) {
  // Keep punctuation inside file names in the same beat as the rest of the mention.
  let searchable = form.idea;
  for (const { start, end } of form.ideaMentions) {
    searchable = searchable.slice(0, start) + 'x'.repeat(end - start) + searchable.slice(end);
  }
  const beats = [];
  for (const match of searchable.matchAll(/[^。！？!?；;\n]+[。！？!?；;]*/gu)) {
    const leading = match[0].length - match[0].trimStart().length;
    const start = match.index + leading, end = match.index + match[0].trimEnd().length;
    if (start < end) beats.push({ start, end, text: form.idea.slice(start, end) });
  }
  if (!beats.length) return [];
  return Array.from({ length: preset.shots }, (_, index) => {
    const start = Math.floor(index * beats.length / preset.shots);
    const end = Math.max(start + 1, Math.floor((index + 1) * beats.length / preset.shots));
    const cameraIndex = index % cameraDirections.length;
    const [camera, framing] = cameraDirections[cameraIndex];
    const phase = preset.segments === 1 ? cameraIndex : Math.round(Math.floor(index / 8) * 7 / (preset.segments - 1));
    const [beat, direction] = narrativeBeats[phase];
    const parts = beats.slice(start, end);
    const descriptionMentions = [];
    let offset = 0;
    for (const part of parts) {
      for (const mention of form.ideaMentions) {
        if (mention.start >= part.start && mention.end <= part.end) {
          descriptionMentions.push({ ...mention, start: offset + mention.start - part.start, end: offset + mention.end - part.start });
        }
      }
      offset += part.text.length + 1;
    }
    const description = [parts.map(part => part.text).join(' '), direction + framing];
    if (cameraIndex === 0 && form.genre.trim()) description.push('题材：' + form.genre.trim());
    if (cameraIndex === 0 && form.tone.trim()) description.push('风格：' + form.tone.trim());
    if (cameraIndex === 1 && form.characters.trim()) description.push('人物设定：' + form.characters.trim());
    if (cameraIndex === 7 && form.requirements.trim()) description.push('补充要求：' + form.requirements.trim());
    return { title: beat + ' · ' + camera, description: description.join('\n'),
      ...(descriptionMentions.length && { descriptionMentions }) };
  });
}

const namedShot = /^(?:#{1,6}\s*)?((?:镜头|分镜|镜|shot)\s*[#＃]?\s*[\d零〇一二三四五六七八九十百]+|第\s*[\d零〇一二三四五六七八九十百]+\s*(?:个)?(?:镜头|镜))(?=$|[\s:：、.。|｜（(—-])[\s:：、.。|｜—-]*(.*)$/iu;
const numberedShot = /^(\d+)(?:[、)）]|[.:：](?!\d))\s*(.*)$/u;

export function parseStoryboardScript(script) {
  const lines = script.trim()
    .replace(/([。！？；;])[ \t]*(?=(?:镜头|分镜|镜|shot)\s*[#＃]?\s*[\d零〇一二三四五六七八九十百]+\s*[:：])/giu, '$1\n')
    .split(/\r\n?|\n/u);
  const preamble = [];
  const blocks = [];
  for (const line of lines) {
    const marker = line.trim().match(namedShot) || line.trim().match(numberedShot);
    if (marker) {
      blocks.push({ title: marker[1], lines: [marker[2]] });
    } else {
      (blocks.at(-1)?.lines || preamble).push(line);
    }
  }
  if (!blocks.length) {
    return lines.map(line => line.trim()).filter(Boolean).map((description, index) => ({
      title: '镜头' + (index + 1), description
    }));
  }
  if (preamble.length) blocks[0].lines = preamble.concat(blocks[0].lines);
  return blocks.map(block => ({
    title: /^\d+$/u.test(block.title) ? '镜头' + block.title : block.title,
    description: block.lines.join('\n').trim()
  })).filter(shot => shot.description);
}

function excerpt(text, limit) {
  const line = text.trim().replace(/\s+/gu, ' ');
  return line.length <= limit ? line : line.slice(0, limit - 1) + '…';
}

// Cast notes may contain one short name per item or a name followed by a longer description.
function castFromNotes(notes) {
  return notes.split(/[、；;\n]/u).map(item => item.trim()).filter(Boolean).flatMap(note => {
    const name = note.split(/[，,:：（(]/u)[0].trim();
    const names = name.length <= 12 ? name.split(/[和与]/u).filter(Boolean) : ['核心人物'];
    return names.map(name => ({ kind: 'character', name, note }));
  });
}

const storySubjects = {
  character: [...entities.character, '少女', '少年', '奶奶|祖母', '爷爷|祖父', '老人', '小猫|猫咪', '小狗|狗狗|幼犬', '老师', '学生', '渔童|渔夫'],
  scene: [...entities.scene, '浅滩|海岸|海面|海浪', '巷口|小巷|巷子', '街口|路口', '森林|树林', '校园|教室'],
  prop: entities.prop
};

const referenceDirections = {
  character: '绘制角色定妆参考图，按故事设定表现年龄、体态、外貌和神情。用自然站姿并列展示同一主体的正面、侧面和背面，三个视角的比例、轮廓、配色与标志性细节保持一致。保留故事中指定的服装或随身物件，使用简洁背景，让后续镜头能辨认出同一角色。',
  scene: '绘制一张无人场景概念图，采用宽幅环境构图。依照故事中的地点和时段，交代前中后景的布局、地面与周围材质、重要陈设的位置、主光方向与冷暖色调。为后续不同机位保留一致的地标和空间关系。',
  prop: '绘制道具设定参考图，用整体视图与局部特写交代轮廓、比例、材质、纹理和配色。保留故事中指定的使用痕迹和结构细节，各视角使用同一造型、光源与背景。'
};

function referenceAssets(form, shots, style) {
  const cast = form.mode === 'auto' ? castFromNotes(form.characters) : [];
  const inventory = new Map();
  function add(subject, context, mentions) {
    const key = subject.kind + ':' + subject.name;
    const existing = inventory.get(key);
    if (existing) return existing.id;
    const prefix = subject.name + '。' + referenceDirections[subject.kind] + '\n故事设定：';
    const asset = { id: 'asset-' + (inventory.size + 1), type: subject.kind, name: subject.name, source: 'ai',
      prompt: prefix + context + '\n整体风格：' + style };
    const promptMentions = mentions.filter(ref => context.slice(ref.start, ref.end) === '@' + ref.name)
      .map(ref => ({ ...ref, start: ref.start + prefix.length, end: ref.end + prefix.length }));
    if (promptMentions.length) asset.promptMentions = promptMentions;
    inventory.set(key, asset);
    return asset.id;
  }
  const shotAssets = shots.map(shot => {
    const picture = form.mode === 'auto' ? shot.description.split('\n')[0] : shot.description;
    const metadata = readFields(picture);
    for (const type of ['character', 'scene', 'prop']) {
      if (metadata[type]) metadata[type] = metadata[type].split(/[。！？\n]/u)[0].trim();
    }
    let subjects = findSubjects(picture, metadata, [], storySubjects);
    if (cast.length) subjects = [...cast, ...subjects.filter(subject => subject.kind !== 'character')];
    return new Set(subjects.map(subject => add(subject, subject.note || picture, shot.descriptionMentions || [])));
  });
  if (![...inventory.values()].some(asset => asset.type === 'scene')) {
    const first = shots[0];
    const context = form.mode === 'auto' ? first.description.split('\n')[0] : first.description;
    const setting = add({ kind: 'scene', name: '故事场景' }, context, first.descriptionMentions || []);
    for (const ids of shotAssets) ids.add(setting);
  }
  return { assets: [...inventory.values()], shots: shots.map((shot, index) => ({ ...shot, assetIds: [...shotAssets[index]] })) };
}

function sectionSummary(text) {
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
  const picture = lines.find(line => !/^(?:片名|剧名|标题|全局风格|视觉风格|风格)\s*[:：《]/u.test(line));
  return (picture || lines[0] || '').replace(/^画面(?:描述)?\s*[:：]\s*/u, '');
}

function withStyleOverride(prompt, tone, label) {
  if (!tone) return prompt;
  const field = new RegExp('((?:' + label + ')(?:\\*\\*)?\\s*[:：]\\s*(?:\\*\\*)?)[^。\\n]+', 'u');
  if (field.test(prompt)) return prompt.replace(field, (_, lead) => lead + tone);
  return prompt + '\n整体风格：' + tone;
}

// A complete prompt script contains its own reference images and sheet layout instructions.
// Keep the sheet's typography, surrounding layout directions and postscript when editing shots.
function readPromptScript(script, tone) {
  const blocks = [];
  for (const line of script.replace(/\r\n?/gu, '\n').split('\n')) {
    const heading = line.replace(/\*\*/gu, '').trim().match(/^#{1,6}\s*([^#\n]+?)\s*#+\s*[:：]?$/u);
    if (heading) blocks.push({ label: heading[1].trim(), lines: [] });
    else blocks.at(-1)?.lines.push(line);
  }
  const sheet = blocks.find(block => /^(?:分镜)?故事[板版]$/u.test(block.label));
  if (!sheet) return null;
  const original = sheet.lines.join('\n').trim();
  const declaredStyle = original.replace(/\*\*/gu, '').match(/^(?:整体风格|视觉风格|风格)\s*[:：]\s*([^。\n]+)/mu)?.[1].trim();
  const override = tone === declaredStyle ? '' : tone;
  const prompt = withStyleOverride(original, override, '整体风格|视觉风格|风格');
  const marked = [];
  for (const line of prompt.matchAll(/[^\n]+/gu)) {
    const clean = line[0].trim().replace(/^[-*]\s+/u, '').replace(/^\*\*(.*?)\*\*/u, '$1');
    const named = clean.match(namedShot);
    const marker = named || clean.match(numberedShot);
    if (marker?.[2]) {
      const descriptionStart = line.index + line[0].lastIndexOf(marker[2]);
      if (descriptionStart >= line.index) marked.push({ title: marker[1], named: Boolean(named), descriptionStart, lineStart: line.index });
    }
  }
  const shotBlocks = marked.some(block => block.named) ? marked.filter(block => block.named) : marked;
  if (!shotBlocks.length) return null;
  for (const [index, block] of shotBlocks.entries()) {
    const next = shotBlocks[index + 1];
    let body = prompt.slice(block.descriptionStart, next?.lineStart);
    if (!next) body = body.split(/\n\s*\n|\n(?=(?:各镜头|整体效果|图上文字|避免不同镜头|排版要求|文字要求))/u)[0];
    block.description = body.trimEnd();
    block.descriptionEnd = block.descriptionStart + block.description.length;
  }
  const metadata = prompt.slice(0, shotBlocks[0].lineStart).replace(/\*\*/gu, '');
  const field = label => metadata.match(new RegExp('^\\s*(?:' + label + ')\\s*[:：]\\s*(.+)$', 'mu'))?.[1].trim() || '';
  const names = label => field(label).split(/[（(]/u)[0].split(/[、，,；;]/u).map(name => name.trim()).filter(Boolean);
  const named = { character: names('主角|人物|角色'), scene: names('场景|地点'), prop: names('道具') };
  const assets = [];
  for (const block of blocks.slice(0, blocks.indexOf(sheet))) {
    const reference = block.lines.join('\n').trim();
    if (!reference) continue;
    const type = /^(?:场景|环境|地点)/u.test(block.label) ? 'scene' : /^道具/u.test(block.label) ? 'prop' : 'character';
    const index = assets.filter(asset => asset.type === type).length;
    const name = named[type].includes(block.label) ? block.label : named[type][index] || block.label;
    assets.push({ id: 'asset-' + (assets.length + 1), type, name, source: 'ai',
      prompt: withStyleOverride(reference, override, '风格') });
  }
  const [style, ...story] = field('整体风格|视觉风格|风格').split('。');
  return { prompt, assets, shotBlocks, title: field('片名|标题|剧名').replace(/^《|》$/gu, ''), sectionTitle: field('段名|段落标题'), style,
    summary: field('故事梗概|故事简介|故事') || story.join('。').trim() };
}

function authoredSection(source, group, numberOfSections) {
  const first = source.shotBlocks[0], last = source.shotBlocks.at(-1);
  const chunk = source.shotBlocks.slice(group[0].number - 1, group.at(-1).number);
  let intro = source.prompt.slice(0, first.lineStart);
  if (numberOfSections > 1) {
    const count = group.length;
    intro = intro.replace(/\d+列\s*\d+行(?:共\s*\d+格)?/gu, (count > 1 ? 2 : 1) + '列' + Math.ceil(count / 2) + '行共' + count + '格')
      .replace(/\d+\s*(?:个镜头|镜分镜)/gu, match => match.replace(/^\d+/u, String(count)));
  }
  const offset = intro.length - chunk[0].lineStart;
  return {
    compositePrompt: intro + source.prompt.slice(chunk[0].lineStart, chunk.at(-1).descriptionEnd) + source.prompt.slice(last.descriptionEnd),
    compositeShotRanges: chunk.map((block, index) => ({
      number: group[index].number, start: block.descriptionStart + offset, end: block.descriptionEnd + offset
    }))
  };
}

function refreshCompositeShots(plan) {
  let changed = false;
  const sections = plan.sections.map(section => {
    const text = section.compositePrompt, ranges = section.compositeShotRanges;
    if (!ranges?.some(ref => text.slice(ref.start, ref.end) !== plan.shots[ref.number - 1]?.description)) return section;
    changed = true;
    let previous = 0, result = '';
    const updated = ranges.map(ref => {
      result += text.slice(previous, ref.start);
      const start = result.length;
      result += plan.shots[ref.number - 1]?.description ?? text.slice(ref.start, ref.end);
      previous = ref.end;
      return { ...ref, start, end: result.length };
    });
    return { ...section, compositeShotRanges: updated, compositePrompt: result + text.slice(previous) };
  });
  return changed ? { ...plan, sections } : plan;
}

function planDetails(form, plan, authored) {
  const text = (form.mode === 'script' ? form.script : form.idea) || plan.shots[0].description;
  const title = authored?.title || text.match(/《([^》\n]+)》/u)?.[1] || text.match(/^(?:片名|剧名|标题)\s*[:：]\s*(.+)$/mu)?.[1] ||
    (authored?.summary && excerpt(authored.summary.split(/[，,。]/u)[0], 18)) ||
    excerpt(sectionSummary(plan.shots[0].description).split(/[。！？；]/u)[0], 18) || '分镜故事板';
  const scriptStyle = form.mode === 'script' && text.match(/^(?:全局风格|视觉风格|风格)\s*[:：]\s*(.+)$/mu)?.[1];
  const style = (authored && (form.tone.trim() || authored.style)) ||
    [form.mode === 'auto' && form.genre.trim(), form.tone.trim() || scriptStyle].filter(Boolean).join(' · ') ||
    '写实分镜，自然光线，统一色调';
  const { assets, shots } = authored?.assets.length ? { assets: authored.assets, shots: plan.shots.map(shot => ({
    ...shot, assetIds: authored.assets.filter(asset => asset.type === 'scene' || shot.description.includes(asset.name)).map(asset => asset.id)
  })) } : referenceAssets(form, plan.shots, style);
  const sections = [];
  for (let first = 0; first < shots.length; first += 8) {
    const group = shots.slice(first, first + 8);
    const summaries = [...new Set(group.map(shot => sectionSummary(shot.description)).filter(Boolean))];
    const summary = authored?.summary && shots.length <= 8 ? authored.summary : excerpt(summaries.join(' '), 92);
    const heading = authored?.sectionTitle || (summaries[0] || '').split(/[，,。！？；;]/u).find(clause =>
      !/^(?:(?:大|中)?(?:全景|远景|中景|近景|特写)|固定|推进|横移|拉远|跟拍|手持)$/u.test(clause.trim()));
    sections.push({ number: sections.length + 1, title: excerpt(heading || title, 14), summary,
      start: group[0].start, end: group.at(-1).end,
      ...(authored && authoredSection(authored, group, Math.ceil(shots.length / 8))) });
  }
  return { ...plan, brief: form, title, style, assets, shots, sections, segmentCount: sections.length };
}

export function resolveStoryboardPlan(board) {
  const plan = board?.storyboardPlan;
  if (!plan?.shots?.length) return null;
  if (plan.brief && plan.title && plan.style && Array.isArray(plan.assets) &&
    plan.sections?.length === Math.ceil(plan.shots.length / 8) &&
    plan.sections.every((section, index) => section.end === plan.shots[Math.min((index + 1) * 8, plan.shots.length) - 1].end)) return refreshCompositeShots(plan);
  const form = resolveStoryboardForm({ ...(plan.brief || board.storyboardForm), mode: plan.mode, duration: plan.duration, model: plan.model });
  const resolved = planDetails(form, plan);
  return { ...resolved, assets: plan.assets || resolved.assets };
}

export function buildStoryboard(saved) {
  const form = resolveStoryboardForm(saved);
  const preset = storyboardDurations.find(option => option.seconds === form.duration);
  const sampleIdea = form.mode === 'auto' && form.duration === 15 && form.idea === storyboardExampleFields.idea &&
    !form.ideaMentions.length && ['genre', 'tone', 'characters', 'requirements'].every(key =>
      form[key] === '' || form[key] === storyboardExampleFields[key]);
  const script = sampleIdea ? storyboardExampleFields.script : form.mode === 'script' ? form.script : '';
  const authored = script ? readPromptScript(script, sampleIdea ? '' : form.tone.trim()) : null;
  const shots = authored ? authored.shotBlocks.map(({ title, description }) => ({ title, description })) :
    form.mode === 'script' ? parseStoryboardScript(form.script) : planFromIdea(form, preset);
  if (!shots.length) return null;
  let scriptCursor = 0;
  function scriptReferences(description) {
    if (!form.scriptMentions.length) return [];
    const start = form.script.indexOf(description, scriptCursor);
    if (start < 0) return [];
    scriptCursor = start + description.length;
    return form.scriptMentions.filter(mention => mention.start >= start && mention.end <= scriptCursor)
      .map(mention => ({ ...mention, start: mention.start - start, end: mention.end - start }));
  }
  // Round cumulative boundaries so adjacent shots meet exactly and the final shot ends on the target duration.
  const boundary = index => Number((form.duration * index / shots.length).toFixed(3));
  return planDetails(form, {
    mode: form.mode, model: form.model, duration: form.duration, segmentCount: Math.ceil(shots.length / 8),
    shots: shots.map((shot, index) => {
      const start = boundary(index), end = boundary(index + 1);
      const descriptionMentions = form.mode === 'script' ? scriptReferences(shot.description) : shot.descriptionMentions;
      return { ...shot, ...(descriptionMentions?.length && { descriptionMentions }), number: index + 1, segment: Math.floor(index / 8) + 1, start, end, duration: Number((end - start).toFixed(3)) };
    })
  }, authored);
}
