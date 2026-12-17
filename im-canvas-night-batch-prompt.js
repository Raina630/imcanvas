export const batchPromptModels = ['GVLM 3.1', 'doubao-seed-2-1-pro'];

export function composeBatchPrompts(shot, script, mode = 'smart') {
  const assets = (script.assets || []).filter(asset => shot.assetIds?.includes(asset.id));
  const references = assets.map(asset => '@' + asset.name);
  const subjects = assets.map(asset => ({character:'角色',scene:'场景',prop:'道具'}[asset.kind] + '：@' + asset.name + (asset.description ? '，' + asset.description : '')));
  const style = script.style || '写实汽车广告摄影，城市夜景，冷暖灯光交替。';
  const camera = shot.camera || '缓慢推进';
  const framing = shot.framing || '中景';
  const lighting = shot.lighting || '保留环境光，突出主体轮廓。';
  const prompt = [style, framing + '，' + (shot.description || '主体自然入画，画面构图稳定。'), ...subjects,
    '光影：' + lighting,
    mode === 'smart' ? '视觉要求：真实商业摄影质感，主体造型与参考图一致，环境层次清晰，构图自然，保持前后镜头色调连贯。' : '参考图：' + (references.join('、') || '沿用本镜头画面描述。')
  ].join(' ');
  const group = kind => assets.filter(asset => asset.kind === kind).map(asset => '@' + asset.name + (asset.description ? '，' + asset.description : '')).join('\n');
  const motionPrompt = [
    '出场角色：\n' + (group('character') || '无独立角色，以画面主体为主。'),
    '背景场景：\n' + (group('scene') || '沿用分镜中的环境与空间关系。'),
    '关联道具：\n' + (group('prop') || '无独立道具。'),
    '镜头运动：\n' + camera + '，' + framing + '，时长 ' + shot.duration + ' 秒。' + (mode === 'smart' ? '运动平稳自然，保持主体位置、视线与空间连续，避免形变和突兀跳切。' : '按已确认的运镜与时长执行。'),
    '画面动作：\n' + shot.description,
    ...(shot.dialogue ? ['对白 / 旁白：\n' + shot.dialogue] : []),
    '声音：\n' + (shot.sound || '保留自然环境声。'),
    '参考图使用规则：\n- 角色参考图：保持人物身份、服饰与外观一致，表情和姿态随剧情自然变化。\n- 场景参考图：保持空间布局与结构合理，光影、氛围随镜头叙事调整，避免镜像与重复。\n- 道具参考图：保持物体比例、形状及结构一致，正反面与透视符合空间逻辑。'
  ].join('\n\n---\n\n');
  return { prompt, motionPrompt };
}

export function hasFinalPrompts(shot) {
  return Boolean(shot.prompt?.trim() && shot.motionPrompt?.trim());
}
export function completeMissingPrompts(script, ids) {
  const pending=new Set(ids);
  return {...script,shots:script.shots.map(shot=>!pending.has(shot.id) || hasFinalPrompts(shot) ? shot : {...shot,...composeBatchPrompts(shot,script,shot.synthesisMode)})};
}
