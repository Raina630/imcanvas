import { buildStoryboard } from './im-canvas-storyboard.js';

export const screenplayTitle = '剧本制作台';
export const screenplaySize = { width: 300, height: 169 };
export const isScreenplayNode = node => node?.kind === '文本' && Boolean(node.screenplay || node.title === screenplayTitle);

export const screenplayStages = [
  { id: 'idea', label: '创意', skill: '创意与故事开发', brief: '从点子或原材料建立人物追求、阻力、代价与持续冲突。' },
  { id: 'outline', label: '剧本纲要', skill: '故事结构', brief: '整理故事主线、人物关系、关键冲突与结局。' },
  { id: 'episode', label: '集纲', skill: '分集规划', brief: '为每集明确目标、主要事件和结尾钩子。' },
  { id: 'script', label: '正式剧本', skill: '剧本撰写', brief: '按场次组织场景、动作和对白。' },
  { id: 'shots', label: '分镜', skill: '镜头拆解', brief: '拆分可拍摄的镜头，明确画面和镜头安排。' },
  { id: 'prompts', label: '分镜提示词', skill: '镜头提示词', brief: '用主体、动作、场景和景别描述每个镜头。' },
];
export const screenplayProjectName = '未命名制作项目';

export function screenplayDocument(node) {
  const previous = node.content === node.generatedPreview?.text && node.textPrompt ? node.textPrompt : node.content || node.textPrompt || '';
  const history = [...new Set([node.content, node.textPrompt])].filter(text => text?.trim() && text !== previous)
    .map(text => ({ text, at: null }));
  return node.screenplayDocument || {
    name: screenplayProjectName,
    episodes: [],
    scenes: { 'all:idea': { text: previous, history } },
    settings: {},
  };
}

export function screenplayOutput(node) {
  if (!node.screenplayDocument) return node.generatedPreview?.text || node.content || node.textPrompt || '';
  const { episodes, scenes } = node.screenplayDocument;
  for (const stage of [...screenplayStages].reverse()) {
    const text = scenes['all:' + stage.id]?.text;
    if (text?.trim()) return text;
    const perEpisode = episodes.flatMap((episode, index) => {
      const text = scenes[episode + ':' + stage.id]?.text;
      return text?.trim() ? ['第 ' + (index + 1) + ' 集\n' + text] : [];
    });
    if (perEpisode.length) return perEpisode.join('\n\n');
  }
  return '';
}

export function screenplayDraft(stage, source) {
  if (stage.id === 'shots') {
    const plan = buildStoryboard({ mode: 'script', script: source });
    if (plan?.shots.length) return plan.shots.map(shot => `镜头 ${shot.number} · ${shot.description}`).join('\n');
  }
  const structure = {
    outline: ['人物与目标', '主要冲突', '关键转折与结局'],
    episode: ['本集目标', '主要事件', '结尾钩子'],
    script: ['场景与时间', '人物行动', '对白'],
    shots: ['镜头', '画面动作', '景别与机位'],
    prompts: ['主体与动作', '场景与光线', '景别与镜头运动'],
  }[stage.id];
  return ['参考内容', source.trim(), '', ...structure.map(label => label + '：')].join('\n');
}
