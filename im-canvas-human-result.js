const requestPrefix = /^(?:请|帮我|为我|给我|我想要?)*\s*(?:生成|设计|制作|创建|做)\s*/u;
const characterPrefix = /^(?:一?[个位名])?\s*(?:数字人(?:形象)?|虚拟(?:人物?|主播|模特|代言人))\s*[：:,，]?\s*/u;
const styleClause = /^(?:风格|画风)\s*(?:设定)?\s*(?:为|是|采用|用|[:：])\s*(.+)$/u;
const voiceCue = /声音|声线|嗓音|音色|语速|语调|语气|口音|方言|普通话|说话|咬字|发音|[男女童]声|沙哑|磁性/u;

const listFormat = new Intl.ListFormat('zh-CN', { type: 'conjunction' });
const hasPreview = node => Boolean(node?.generatedPreview?.items?.length);

export function humanElapsedLabel(start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '';
  const seconds = Math.max(1, Math.round((end - start) / 1000));
  const minutes = Math.floor(seconds / 60);
  return '用时 ' + (minutes ? minutes + '分钟 ' : '') + seconds % 60 + '秒';
}

export function getHumanCompletionCopy(existing) {
  if (!existing.length) return { opening: '这次创建的数字人节点已从画布移除。', nextStep: '' };
  const byRole = new Map(existing.map(({ step, node }) => [step.role, node]));
  const portrait = byRole.get('portrait');
  if (!portrait) {
    return { opening: '数字人正视图节点已移除。', nextStep: '您仍可以在画布上编辑其余数字人节点的提示词。' };
  }

  const portraitTitle = portrait.title || '数字人正面照';
  const demoPortrait = portrait.generatedPreview?.items?.some(item => item.source === 'demo' && item.id === 'digital-human-front');
  let opening = hasPreview(portrait) ? '好的，已为您生成数字人正视图的本地预览。'
    : '好的，已为您生成数字人正视图的提示词。打开画布上的「' + portraitTitle + '」节点，点击生成按钮即可预览形象。';

  const actions = [], toGenerate = [];
  if (byRole.has('voice')) {
    if (hasPreview(byRole.get('voice'))) actions.push('试听配套音色');
    else toGenerate.push('音色');
  }
  const viewRoles = [['front', '正面全身图'], ['side', '侧面全身图'], ['back', '背面全身图']];
  const hasSplitViews = viewRoles.some(([role]) => byRole.has(role));
  if (hasSplitViews) {
    for (const [role, label] of viewRoles) {
      if (!byRole.has(role)) continue;
      if (hasPreview(byRole.get(role))) actions.push('查看' + label);
      else toGenerate.push(label);
    }
  } else if (byRole.has('views')) {
    // Older canvas plans keep their single three-view node.
    if (hasPreview(byRole.get('views'))) actions.push('查看三视图');
    else toGenerate.push('三视图');
  }
  if (demoPortrait) {
    opening = '好的，已为您生成数字人正视图（本地演示图片）';
    opening += toGenerate.length ? '，并写好了' + listFormat.format(toGenerate) + '节点的提示词。' : '。';
  }
  if (byRole.has('video')) opening += hasPreview(byRole.get('video')) ? '视频预览也已生成。' : '视频提示词也已写入画布。';
  if (toGenerate.length) actions.push('在对应节点生成这位数字人的' + listFormat.format(toGenerate));
  let nextStep = '想调整形象，可以修改正视图节点中的发型、服装或表情设定。';
  if (actions.length) nextStep += '对形象满意后，您可以' + actions.join('，再') + '。';
  return { opening, nextStep };
}

function withinLimit(parts, limit) {
  let text = '';
  for (const part of parts) {
    const next = text ? text + '，' + part : part;
    if (Array.from(next).length > limit) return text || Array.from(part).slice(0, limit - 1).join('') + '…';
    text = next;
  }
  return text;
}

function describeTrait(part) {
  // Turn standalone descriptions such as “黑色卷发，米白色针织衫” into a sentence.
  if (/^(?:一头)?[中长短微黑金银灰棕栗红蓝白色直卷]{1,12}发$/u.test(part)) return '留着' + part;
  if (/^[米深浅墨黑金银灰棕卡其红蓝白绿黄色]{0,8}(?:针织衫|毛衣|衬衫|卫衣|西装|夹克|风衣|长袍|工装|围裙|连衣裙)$/u.test(part)) return '穿着' + part;
  if (/^(?:亲和|亲切|温暖|温和|自然|灿烂)微笑$/u.test(part)) return '带着' + part.slice(0, -2) + '的微笑';
  return part;
}

export function getHumanResultDescription(plan) {
  const prompt = plan?.steps?.find(step => step.role === 'portrait')?.prompt || '';
  let style = prompt.match(/画面采用「([^」]+)」风格/u)?.[1];
  let subject = prompt.match(/^人物设定为([\s\S]*?)。(?:画面采用「|制作一张正面半身照)/u)?.[1] || plan?.brief || '';
  for (const mention of plan?.mentions || []) {
    if (mention.name) subject = subject.replaceAll('@' + mention.name, '所选素材');
  }
  const clauses = subject.replace(requestPrefix, '').replace(characterPrefix, '').replace(/\s+所选素材/gu, '所选素材')
    .split(/[，,。；;！!？?\n]+/u).map(part => part.trim()).filter(Boolean);
  const appearance = [], voice = [];
  for (const clause of clauses) {
    const styleMatch = clause.match(styleClause);
    if (styleMatch) { style ||= styleMatch[1]; continue; }
    if (/^(?:再|然后|最后)(?:帮我)?(?:生成|制作|输出)/u.test(clause)) continue;
    if (voiceCue.test(clause) && !clause.includes('的')) voice.push(clause);
    else appearance.push(describeTrait(clause));
  }
  const sentences = [];
  const portrait = withinLimit(appearance, 64);
  if (portrait) {
    const first = appearance[0];
    const relativeNoun = /的[^，。]{0,12}(?:女性|男性|女孩|男孩|男士|女士|人物|角色|主播|园丁|师|员|者|人)$/u.test(first);
    const predicate = /^(?:留|穿|戴|披|身穿|身着|手持|带着|面带|有|长着|名叫|说话|声音|嗓音|年龄|发型|身高|性格|职业|外貌|表情)/u.test(first);
    const ageOnly = /^(?:约|大约)?\s*\d+\s*岁(?:左右)?$/u.test(first);
    const introduction = /^(?:服装|衣着|眼睛|头发|五官)(?:参考|采用|是|为)/u.test(first) ? '这位数字人的' :
      /^(?:约\s*)?\d+\s*岁.*的/u.test(first) ? '这是一位 ' :
      (predicate && !relativeNoun) || ageOnly ? '这位数字人' : '这位数字人是';
    sentences.push(introduction + portrait);
  }
  if (voice.length) sentences.push(withinLimit(voice, 35));
  if (style) {
    const styleName = withinLimit([style], 15);
    if (!portrait.includes(styleName)) sentences.push('整体采用' + styleName + (styleName.endsWith('风格') ? '' : '风格'));
  }
  return sentences.map(sentence => sentence.endsWith('…') ? sentence : sentence + '。').join('');
}
