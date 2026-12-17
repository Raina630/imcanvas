import { draftFromNode, defaultVideoMode, videoInputHint, withHumanImageRole } from './im-canvas-generation-draft.js';
import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';
import { addHumanPortraitReference, defaultNodeDimensions, freeCardPosition, groupBounds, humanGroupEdge, humanGroupFrames, humanNodeTypes, nodeBounds, nodeSize, placeHumanOption } from './im-canvas-human-nodes.js';
import { createSimulatedPreview } from './im-canvas-media-preview.js';
import { appendCanvasNodes } from './im-canvas-node-names.js';
import { createHumanNodePrompts } from './im-canvas-human-brief.js';
import { buildStoryboard, resolveStoryboardForm, shotHeading, storyboardDurations } from './im-canvas-storyboard.js';

const tasks = {
  script: ['文本', '撰写脚本', '按时间顺序安排开场、主体和结尾，写明每一段要呈现的内容。'],
  copy: ['文本', '撰写文案', '围绕需求中的主题、受众和场景整理可继续编辑的文案草稿。'],
  board: ['分镜', '规划分镜', '把脚本拆成带时长、动作和景别的镜头。'],
  still: ['图片', '生成图片', '根据指定主题确定构图、光线、色彩和主体位置。'],
  frame: ['图片', '生成关键帧', '按分镜中的场景设计画面，保持主体、服装与环境连续。'],
  portrait: ['图片', '设计数字人正面照', '生成正面半身肖像，落实外貌、衣着、表情和光线设定。'],
  views: ['图片', '生成数字人三视图', '沿用正面照中的人物，在同一张图片中并排展示全身正面、侧面和背面，保持人物外貌、体态、发型和服装一致，纯色背景，三种视角完整清晰。'],
  voice: ['音频', '生成数字人音色', '为该角色设计清晰、自然的口播音色与节奏。'],
  audio: ['音频', '生成音频', '根据脚本和声音要求安排语速、停顿或音乐节奏。'],
  video: ['视频', '生成视频', '依据参考画面和镜头安排生成视频预览，保持镜头衔接。'],
};

const videoWords = /视频|影片|短片|宣传片|广告片|成片|动画|video|film|movie|clip/i;
const imageWords = /海报|封面|主视觉|图片|图像|插画|插图|配图|绘画|照片|壁纸|logo|poster|image|illustration|一张图|生图|绘制|画(?:一张|一幅|一只|一个|个|只|幅)|(?:生成|制作|设计)一(?:张|幅)/i;
const soundWords = /配音|有声|音频|音乐|音效|声轨|人声|音色|旁白|口播|audio|music|voiceover/i;
const scriptWords = /脚本|剧本|文案|广告词|台词|宣传语|故事|标语|(?:写|起|拟)[^，。]{0,8}标题|口播稿|旁白稿|创意方案|策划案|script|copywriting/i;

function requestedMedia(brief, mentions) {
  // File names and explicitly excluded deliverables are inputs, not task requests.
  let source = brief;
  for (const mention of [...mentions].sort((a, b) => b.start - a.start)) {
    if (source.slice(mention.start, mention.end) === '@' + mention.name)
      source = source.slice(0, mention.start) + source.slice(mention.end);
  }
  return source.replace(/(?:不用|无需|不要|不需要)(?:再|生成|制作|提供|任何|添加|输出|做|写|配|\s)*(?:背景音乐|旁白|配音|字幕|音频|视频|图片|分镜|脚本|文案|音乐|海报)(?:(?:和|及|或|、)(?:背景音乐|旁白|配音|字幕|音频|视频|图片|分镜|脚本|文案|音乐|海报))*/gu, '');
}

function planRoles(text, intent, brief, describedHuman) {
  const human = intent === 'digital-human' || /数字人|虚拟(?:主播|代言人|人物|模特)/u.test(text);
  // Identify deliverables after separating named source assets (e.g. 用视频做海报).
  const outputs = text.replace(/(?:根据|参考|依据|沿用|使用|基于|用|把|将|给|为)(?:[这那一][张幅段条个份]|现有|已有|我引用的|我的|这个|这份|这段|这张|[\p{Script=Han}\w]{0,5}的)?(?:图片|照片|视频|短片|脚本|文案|音频)(?=(?:来|去|制作|做|创作|改编|设计|写|生成|改成|转成|拆成|拆解|配|加|为|作|中|里))/gu, '')
    .replace(/(?:图片|视频|短片)(?:的)?(?=封面|标题|海报)/gu, '');
  const board = /分镜|storyboard/i.test(outputs);
  const script = scriptWords.test(outputs);
  const scriptTarget = /(?:短片|视频|宣传片|广告片|电影|动画|分镜)(?:的)?(?:脚本|文案|剧本|旁白稿|口播稿)|(?:只|仅)(?:需|要|生成|写|做)*(?:文案|脚本|分镜)|(?:script|storyboard) for/i.test(text);
  const renderVideo = /(?:再|最后|并|然后|同时)(?:把[^，。]{1,12})?(?:生成|合成|制作|输出|做成)(?:一[条支段个])?[^，。]{0,8}(?:视频|短片|成片)/u.test(text);
  const video = (videoWords.test(outputs) || /(?:图片|照片|图中)[^。]{0,16}动起来/u.test(text)) && (!scriptTarget || renderVideo);
  const imageInput = /图生视频|(?:参考图|首帧|起始画面)|(?:把|将|根据|用|基于)[^，。]{0,12}(?:照片|图片)[^，。]{0,10}(?:视频|短片|动起来)/u.test(text);
  const image = imageWords.test(outputs) && !(video && imageInput && !/海报|封面|关键帧|配图/u.test(outputs));
  const audio = soundWords.test(outputs.replace(/(?:旁白|口播)稿/gu, '')) && !(scriptTarget && !/(?:录制|合成|生成|配上|配一段|配一版)(?:一段|一份)?(?:音频|配音|音乐|旁白)/u.test(text));
  const campaign = video && /营销|宣传片|广告片|推广|脚本|分镜|关键帧|marketing|campaign/i.test(text);
  if (!human && !board && !video && !image && !audio && !script && !/关键帧/u.test(text)) return [];
  const result = [];
  function add(role, dependencies = []) {
    result.push({ role, dependencies });
    return role;
  }
  if (human) {
    add('portrait');
    add('views', ['portrait']);
    add('voice', ['portrait']);
    // A character can be an animation or a video host without requesting a video.
    const wantsVideo = !describedHuman || /(?:生成|制作|输出|合成|录制|拍摄|做成|做|拍)(?:一[段条支部个])?[^，。；！？\n]{0,12}(?:视频|短片|影片|动画|宣传片|成片)(?!风格|风|造型|角色|形象|主播|博主)|一[段条支部][^，。；！？\n]{0,8}(?:视频|短片|影片|动画|宣传片)/u.test(text);
    if (video && wantsVideo) add('video', ['views', 'voice']);
    return result;
  }
  const splitScript = board && /(?:把|将|按|根据|沿用|依据|已有|现有)[^，。]{0,10}(?:脚本|剧本|故事)/u.test(text);
  const writes = /脚本|剧本|script/i.test(text) || campaign ? 'script' : 'copy';
  const skipsScript = /(?:不需要|不要|跳过|无需|不用)(?:再|生成|制作|做|写|设计|规划|任何|\s)*(?:脚本|剧本|文案)/u.test(brief);
  const skipsBoard = /(?:不需要|不要|跳过|无需|不用)(?:再|生成|制作|做|写|设计|规划|任何|\s)*分镜/u.test(brief);
  const skipsFrame = /(?:不需要|不要|跳过|无需|不用)(?:再|生成|制作|做|画|设计|任何|\s)*(?:关键帧|图片)/u.test(brief);
  const textStep = !skipsScript && (script && !splitScript || campaign) ? add(writes) : null;
  const boardStep = !skipsBoard && (board || campaign && !imageInput) ? add('board', textStep ? [textStep] : []) : null;
  const visualInput = boardStep || textStep;
  const keyframes = !skipsFrame && (/关键帧|keyframes?/i.test(text) || campaign && !imageInput);
  const stillStep = (image || keyframes) ? add(keyframes ? 'frame' : 'still', visualInput ? [visualInput] : []) : null;
  const audioStep = audio ? add('audio', textStep ? [textStep] : []) : null;
  if (video) add('video', [stillStep || visualInput, audioStep].filter(Boolean));
  return result;
}

function durationOf(brief) {
  const seconds = brief.match(/(\d+(?:\.\d+)?)\s*(秒|分钟|seconds?\b|minutes?\b|s\b)/i);
  return seconds && Number(seconds[1]) > 0 ? Number(seconds[1]) * (/分钟|minute/i.test(seconds[2]) ? 60 : 1) : null;
}

export function createAgentPlan({ id, brief, mentions = [], intent = '', mode = 'manual', models = {}, humanPrompts, describedHuman = Boolean(humanPrompts) }) {
  if (!id || !brief?.trim()) return null;
  const text = requestedMedia(brief, mentions);
  if (!intent && /^(?:你好[！!，, ]*)?(?:什么是|怎么(?:用|操作)|如何(?:使用|操作)|你(?:会|能|可以)做什么|你支持|能否介绍|介绍一下.*功能)|(?:是什么|怎么使用)[？?。!！]*$/u.test(text)) return null;
  const roles = planRoles(text, intent, brief, describedHuman);
  if (!roles.length) return null;
  const steps = roles.map(({ role, dependencies }) => {
    const [kind, title] = tasks[role];
    const prompt = humanPrompts?.[role];
    return { id: id + '-' + role, kind, role, title: describedHuman ? humanNodeTypes[role]?.title ?? title : title,
      ...(prompt && { prompt }), dependencies: dependencies.map(key => id + '-' + key) };
  });
  const referenceVideo = /图生视频|(?:图片|照片|参考图)[^，。]{0,14}(?:首帧|起始画面|动起来|生成视频|做成短片)|(?:以|用)参考图[^，。]{0,8}生成视频/u.test(text);
  const needsImage = /(?:以|用|基于|根据|沿用)(?:我(?:已|所)?(?:引用|上传|提供)的|这张|该|指定的|已有的|参考的)[^，。]{0,8}(?:图片|照片|参考图|图像)/u.test(text);
  let missingInput = '';
  if (!mentions.some(ref => ref.type?.split('/')[0] === 'image')) {
    if (referenceVideo && steps.some(step => step.kind === '视频') && !roles.some(step => step.role === 'frame' || step.role === 'still')) {
      missingInput = '请在输入框用 @ 引用一张图片，作为视频首帧。';
    } else if (needsImage) {
      missingInput = '请在输入框用 @ 选取需求中提到的参考图片，再发送即可继续。';
    }
  }
  return { id, brief, mode, models: { ...models }, mentions, steps, missingInput };
}

const separateViews = new Set(['front', 'side', 'back']);
function mergeLegacyHumanViews(plan) {
  if (!plan.steps.some(step => step.role === 'portrait') || !plan.steps.some(step => separateViews.has(step.role))) return plan;
  const stepsToMerge = plan.steps.filter(step => step.role === 'views' || separateViews.has(step.role));
  const oldIds = new Set(stepsToMerge.map(step => step.id));
  const existing = stepsToMerge.find(step => step.role === 'views');
  const views = { ...existing, id:existing?.id || plan.id + '-views', role:'views', kind:'图片',
    title:existing?.title || humanNodeTypes.views.title,
    dependencies:[...new Set(stepsToMerge.flatMap(step => step.dependencies).filter(id => !oldIds.has(id)))] };
  if (!views.prompt && stepsToMerge.some(step => step.prompt)) views.prompt = createHumanNodePrompts(plan.brief).views;
  const steps = [];
  for (const step of plan.steps) {
    if (oldIds.has(step.id)) {
      if (step === stepsToMerge[0]) steps.push(views);
    } else if (step.dependencies.some(id => oldIds.has(id))) {
      steps.push({ ...step, dependencies:[...new Set(step.dependencies.map(id => oldIds.has(id) ? views.id : id))] });
    } else steps.push(step);
  }
  return { ...plan, steps };
}

export function restoreAgentPlanMessage(message, nodeIds) {
  if (message?.kind !== 'agent-plan' || !message.plan?.steps || message.dismissed) return message;
  const { plan } = message;
  // Completed or partly deleted historical groups still report their actual saved nodes.
  if (plan.steps.some(step => separateViews.has(step.role) && nodeIds.has(step.id))) return message;
  if (message.started && !Number.isFinite(message.prepareAt) && !nodeIds.has(plan.id + '-views')) return message;
  const restored = mergeLegacyHumanViews(plan);
  return restored === plan ? message : { ...message, plan:restored };
}

function planPositions(steps, cards, occupied, origin) {
  const slots = new Map();
  const counts = [];
  const sizes = cards.map(card => nodeSize(card, { plannedStoryboard: true }));
  const colWidth = Math.max(...sizes.map(size => size.width)) + 56;
  const rowHeight = Math.max(...sizes.map(size => size.height)) + 64;
  for (const step of steps) {
    const column = step.dependencies.reduce((max, id) => Math.max(max, slots.get(id).column + 1), 0);
    const row = counts[column] || 0;
    counts[column] = row + 1;
    slots.set(step.id, { column, row });
  }
  const width = counts.length * colWidth, height = Math.max(...counts) * rowHeight;
  const base = freeCardPosition(origin.x, origin.y, origin.x + width, width, height, occupied);
  return step => {
    const { column, row } = slots.get(step.id);
    return { x: base.x + column * colWidth, y: base.y + row * rowHeight };
  };
}

function mediaSettings(kind, plan) {
  const settings = {};
  if (plan.models[kind]) settings.model = plan.models[kind];
  if (kind === '图片' || kind === '视频') {
    const ratio = plan.brief.match(/\b(\d{1,2})\s*[:：]\s*(\d{1,2})\b/u);
    if (ratio) settings.aspectRatio = ratio[1] + ':' + ratio[2];
    else if (/竖屏|竖版/u.test(plan.brief)) settings.aspectRatio = '9:16';
    else if (/横屏|横版/u.test(plan.brief)) settings.aspectRatio = '16:9';
  }
  if (kind === '视频') {
    const duration = durationOf(plan.brief);
    if (duration) settings.duration = Math.max(4, Math.min(15, Math.round(duration)));
    const resolution = plan.brief.match(/\b(720p|1080p)\b/i);
    if (resolution) settings.resolution = resolution[1].toLowerCase();
  }
  return settings;
}

export function addPlanToCanvas(current, plan, origin = { x: 100, y: 120 }, { run = false, now = Date.now(), resolveSettings } = {}) {
  if (!plan?.steps.length || plan.missingInput) return {};
  const stepIds = new Set(plan.steps.map(step => step.id));
  plan = mergeLegacyHumanViews(plan);
  for (const step of plan.steps) stepIds.add(step.id);
  if (current.nodes.some(node => stepIds.has(node.id))) return {};
  const occupied = [...current.nodes.map(nodeBounds), ...humanGroupFrames(current.nodes).map(groupBounds)];
  const lastMentionEnd = Math.max(0, ...plan.mentions.map(ref => ref.end));
  const cards = plan.steps.map(step => {
    const prompt = step.prompt || plan.brief + '\n' + tasks[step.role][2];
    // A generated prompt wraps the original brief when it contains asset mentions.
    const offset = step.prompt && lastMentionEnd ? prompt.indexOf(plan.brief.slice(0, lastMentionEnd)) : 0;
    const promptMentions = offset < 0 ? [] : plan.mentions.map(ref => ({ ...ref, start: ref.start + offset, end: ref.end + offset }));
    const node = { id: step.id, kind: step.kind, title: step.title, groupId: plan.id, ...defaultNodeDimensions(step.kind, step.role),
      content: step.kind === '文本' ? '' : prompt, promptMentions, ...(humanNodeTypes[step.role] && { humanRole: step.role }),
      references: plan.mentions.map(({ start, end, ...ref }) => ref), creationSettings: mediaSettings(step.kind, plan) };
    if (node.humanRole && step.kind === '图片' && !node.creationSettings.aspectRatio) {
      node.creationSettings.aspectRatio = step.role === 'portrait' ? '1:1' : '16:9';
    }
    if (resolveSettings && step.kind !== '分镜') node.creationSettings = resolveSettings(step.kind, node.creationSettings, node);
    // A described character starts the portrait only. Its connected nodes stay editable drafts.
    if (run === true || run === step.role) node.agentTask = { planId: plan.id, role: step.role, dependencies: step.dependencies,
      brief: plan.brief, status: 'queued', ...(step.prompt && { hasNodePrompt: true }) };
    if (step.kind === '文本') node.textPrompt = prompt;
    return node;
  });
  const roles = new Set(cards.map(node => node.humanRole));
  const humanLayout = cards.length === 3 && ['portrait', 'views', 'voice'].every(role => roles.has(role))
    ? placeHumanOption(origin.width ?? 800, origin.y, occupied, origin.x, cards) : null;
  const position = humanLayout ? step => humanLayout[step.role] : planPositions(plan.steps, cards, occupied, origin);
  const portrait = cards.find(node => node.humanRole === 'portrait');
  const additions = cards.map((node, index) => ({ ...addHumanPortraitReference(node, portrait), ...position(plan.steps[index]) }));
  const edges = plan.steps.flatMap(step => step.dependencies.map(from =>
    humanGroupEdge(from, step.id, step.role, humanLayout?.stacked)));
  const state = appendCanvasNodes(current, additions);
  return { ...state, nodes: run ? advanceAgentTasks(state.nodes, now, resolveSettings) : state.nodes, nodeEdges: [...current.nodeEdges, ...edges],
    groupNames: { ...current.groupNames, byId: { ...current.groupNames.byId, [plan.id]: '创作 · ' + plan.brief.trim().slice(0, 16) } } };
}

export function startAgentPlan(current, plan, origin, now, resolveSettings) {
  return addPlanToCanvas(current, plan, origin, { run: true, now, resolveSettings });
}

function storyboardForm(idea, brief, mentions) {
  const seconds = durationOf(brief) || 15;
  const preset = storyboardDurations.find(item => item.seconds >= seconds) || storyboardDurations.at(-1);
  return resolveStoryboardForm({ idea, ideaMentions: mentions, duration: preset.seconds });
}

function shotList(plan) {
  return plan.shots.map(shot => shotHeading(shot) + '（' + shot.start + '–' + shot.end + ' 秒）\n' + shot.description).join('\n\n');
}

function createBoard(form, brief) {
  const board = buildStoryboard(form);
  if (!board) return null;
  const duration = durationOf(brief) || board.duration;
  const requested = brief.match(/(\d{1,2})\s*(?:个|组)?\s*(?:镜头|分镜)/u);
  const count = Math.max(1, Number(requested?.[1]) || board.shots.length);
  if (count === board.shots.length && duration === board.duration) return board;
  const shots = Array.from({ length: count }, (_, index) => {
    const shot = board.shots[Math.floor(index * board.shots.length / count)];
    const start = Number((duration * index / count).toFixed(3)), end = Number((duration * (index + 1) / count).toFixed(3));
    return { ...shot, number: index + 1, segment: 1 + Math.floor(index / 8), start, end, duration: Number((end - start).toFixed(3)) };
  });
  return { ...board, shots, duration, segmentCount: Math.ceil(count / 8) };
}

function textResult(node) {
  const brief = node.agentTask.brief;
  const subject = (brief.match(/(?:给|为|围绕|关于|针对)([^，。！？\n]{1,30}?)(?:来|去|撰写|写|设计|做|策划|创作|制作|生成)/u)?.[1]
    || brief.match(/(?:主题|品牌|产品)(?:是|为|叫|[：:])\s*([^，。！？\n]{1,24})/u)?.[1]
    || brief.match(/(?:写|创作|生成)(?:一[篇段条句份个])?(?:关于|介绍)?([^，。！？\n]{2,20}?)(?:的)?(?:宣传文案|广告词|宣传语|文案|标语)/u)?.[1]
    || brief.match(/(?:智己\s*)?L[SX]?\s?\d+/iu)?.[0] || '这次体验').trim();
  const quote = brief.match(/[“「](.{1,80}?)[”」]/u)?.[1];
  const feature = brief.match(/(?:突出|展现|展示|强调|聚焦)([^，。！？\n]{1,48})/u)?.[1];
  const audience = brief.match(/(?:面向|写给)([^，。！？\n]{1,30})/u)?.[1];
  const invitation = /到店|试驾/u.test(brief) ? '欢迎到店，亲自体验。' : '现在就来，亲自感受。';
  if (node.agentTask.role === 'copy') {
    const title = quote || subject + '，今天就来遇见。';
    const body = [audience && '给' + audience + '的一份邀请。', feature ? subject + '的' + feature + '，值得亲自感受。' : '给日常留一点新鲜感，一起来发现' + subject + '。', invitation];
    return /一句|标语|宣传语/u.test(brief) ? title : title + '\n\n' + body.filter(Boolean).join('');
  }
  const duration = durationOf(brief) || 15;
  const cut = Math.round(duration * 0.23 * 10) / 10, close = Math.round(duration * 0.8 * 10) / 10;
  const setting = brief.match(/(?:场景(?:为|是|设在)|地点为|背景为|场景[：:])([^，。！？\n]{1,45})/u)?.[1];
  const opening = quote || '一起看看' + subject + '。';
  return [
    '0–' + cut + ' 秒 · 开场\n画面　' + (setting ? setting + '。' : '') + '全景交代环境，镜头随主体进入场景。\n字幕　' + opening,
    cut + '–' + close + ' 秒 · 展示\n画面　' + (feature ? '用一个连续动作展示' + feature : '用一个具体场景介绍' + subject) + '，从中景切到细节特写。\n旁白　' + (feature || subject) + '，一起近距离看看。',
    close + '–' + duration + ' 秒 · 收束\n画面　镜头稍停，让' + subject + '完整入画。\n字幕　' + invitation
  ].join('\n\n');
}

function inputFrom(node) {
  if (node.kind === '文本') return node.content;
  if (node.kind === '分镜') return node.storyboardPlan?.shots?.length ? shotList(node.storyboardPlan) : '';
  return node.generatedPreview?.items?.map(item => item.name || item.id).join('、') || node.media?.name || '';
}

function upstreamMedia(node) {
  const type = { 图片: 'image', 视频: 'video', 音频: 'audio' }[node.kind];
  if (!type) return [];
  const items = node.generatedPreview?.items || (node.media ? [node.media] : []);
  return items.map(item => ({
    source: item.source, id: item.id, type, name: node.title, nodeId: node.id, ...(item.projectId && { projectId: item.projectId })
  }));
}

function beginNode(node, dependencies, now, resolveSettings) {
  const task = node.agentTask;
  const context = dependencies.map(parent => parent.title + '\n' + inputFrom(parent).slice(0, 1000)).join('\n\n');
  const prompt = task.hasNodePrompt ? node.content : [node.kind === '文本' ? node.textPrompt : node.content, context].filter(Boolean).join('\n\n');
  const references = [...node.references, ...dependencies.flatMap(upstreamMedia)];
  const next = { ...node, references, ...(node.kind === '文本' ? { textPrompt: prompt } : { content: prompt }) };
  if (node.kind === '分镜') {
    // The creative brief stays at its original offsets so asset mentions stay editable in the board.
    next.storyboardForm = storyboardForm([task.brief, context].filter(Boolean).join('\n\n'), task.brief, node.promptMentions);
  }
  let settings = { ...node.creationSettings };
  if (node.kind === '视频') settings.referenceMode = defaultVideoMode(next);
  if (resolveSettings) settings = resolveSettings(node.kind, settings, next);
  next.creationSettings = settings;
  const draft = node.kind === '分镜' ? null : draftFromNode(next, settings);
  if (!draft && node.kind !== '分镜') {
    const error = node.kind === '音频' && Array.from(prompt).length > 2000 ? '音频提示词超过 2000 字'
      : node.kind === '视频' ? videoInputHint(settings.referenceMode, prompt, references, node.media) : '';
    return { ...next, agentTask: { ...task, status: 'failed', error: error || '生成参数或素材不完整' } };
  }
  return { ...next, agentTask: { ...task, status: 'running', startedAt: now, readyAt: now + DEMO_GENERATION_MS, ...(draft && { draft }) } };
}

function completeNode(node, now) {
  const { readyAt, startedAt, ...task } = node.agentTask;
  const done = { ...node, agentTask: { ...task, status: 'done', ...(node.humanRole && { finishedAt: now }) } };
  if (node.kind === '分镜') {
    const board = createBoard(node.storyboardForm, task.brief);
    return board ? { ...done, storyboardPlan: { ...board, revision: (node.storyboardPlan?.revision || 0) + 1 } }
      : { ...node, agentTask: { ...task, status: 'failed', error: '分镜方案缺少创意或脚本' } };
  }
  if (node.kind === '文本') {
    const text = textResult(node);
    return { ...done, content: text, generatedPreview: { revision: (node.generatedPreview?.revision || 0) + 1, text } };
  }
  const generatedPreview = createSimulatedPreview(withHumanImageRole(task.draft, node), node.generatedPreview);
  if (node.kind === '图片' && Number.isFinite(startedAt)) generatedPreview.elapsedMs = now - startedAt;
  return { ...done, generatedPreview };
}

export function advanceAgentTasks(nodes, now = Date.now(), resolveSettings) {
  if (!nodes.some(node => ['queued', 'running'].includes(node.agentTask?.status))) return nodes;
  const byId = new Map(nodes.map(node => [node.id, node]));
  let changed = false;
  const result = nodes.map(node => {
    const task = node.agentTask;
    if (!task || (task.status !== 'running' && task.status !== 'queued')) return node;
    const parents = task.dependencies.map(id => byId.get(id));
    let next = node;
    if (parents.some(parent => !parent || parent.agentTask?.status === 'failed' || parent.agentTask?.status === 'done' && !inputFrom(parent))) {
      next = { ...node, agentTask: { ...task, status: 'failed', error: '上游节点已删除、结果为空或执行失败' } };
    } else if (task.status === 'running' && task.readyAt <= now) {
      next = completeNode(node, now);
    } else if (task.status === 'queued' && parents.every(parent => parent.agentTask?.status === 'done')) {
      next = beginNode(node, parents, now, resolveSettings);
    }
    byId.set(node.id, next);
    changed ||= next !== node;
    return next;
  });
  return changed ? result : nodes;
}
