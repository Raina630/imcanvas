import { parseMixcutShots } from './im-canvas-mixcut-plan.js';
import { DEFAULT_MIXCUT_VOICE_ID } from './im-canvas-mixcut-voices.js';
import { isLS9MixcutTask, LS9_MIXCUT_CONTENT, LS9_MIXCUT_PARAGRAPHS } from './im-canvas-mixcut-brief.js';

export const MIXCUT_SECTION_NAMES = ['开头', '中段', '结尾'];
const blockHeader = /^镜头\s*[0-9一二三四五六七八九十百]+/u;

export function mixcutMockCopy(task = {}, targetModel = '') {
  const variant = Math.max(0, (task.sequence || 1) - 1) % 3;
  if (isLS9MixcutTask(task)) return {
    titles: [...LS9_MIXCUT_CONTENT],
    narration: [LS9_MIXCUT_PARAGRAPHS[1], LS9_MIXCUT_PARAGRAPHS.slice(2, -1).join('\n\n'), LS9_MIXCUT_PARAGRAPHS.at(-1)],
    notes: { left: '画面仅供参考，具体配置以实车为准', right: '欢迎预约到店试驾，详情咨询当地门店' },
  };
  const model = targetModel || String(task.theme || task.projectName || '').match(/(?:LS|L)\d+/iu)?.[0]?.toUpperCase() || 'LS8';
  const points = (Array.isArray(task.sellingPoints) ? task.sellingPoints : String(task.sellingPoints || '').split(/[；;，、\n]/u)).map(value => value.trim()).filter(Boolean);
  return {
    titles: [task.theme || `${model}，带全家一起出发`, points[0] || '感受每一程的从容', points[1] || '让全家坐得更舒心'],
    narration: [
      [`一起看看${model}，从真实的产品细节了解出行体验。`, `日常出行有哪些值得关注的细节？一起走近${model}，看看它的产品设计与空间体验。`, `选车先看真实体验。今天从外观、座舱和实用细节出发，带你认识${model}。`][variant],
      `结合 ${model} 的产品实拍细节，从外观设计、座舱布局到储物空间与乘坐感受，沉浸式感受它如何融入日常出行场景，发现每一处设计带来的便利与舒适。`,
      `欢迎预约到店体验${model}，找到适合自己的出行方式。`,
    ],
    notes: { left: '画面仅供参考，具体配置以实车为准', right: '欢迎预约到店试驾，详情咨询当地门店' },
  };
}

export function mixcutSectionGroups(body = '') {
  const shots = parseMixcutShots(body);
  const blocks = body.split(/(?=^镜头\s*[0-9一二三四五六七八九十百]+)/mu).filter(block => blockHeader.test(block));
  const groups = MIXCUT_SECTION_NAMES.map((name, index) => ({ name, index, shots: [] }));
  shots.forEach((shot, index) => {
    const section = index === 0 ? 0 : index === shots.length - 1 ? 2 : 1;
    groups[section].shots.push({ ...shot, index });
  });
  return groups.map(group => ({ ...group,
    text: [...new Set(group.shots.map(shot => shot.narration || (!/^旁白[：:]/mu.test(blocks[shot.index] || '') ? shot.subtitle : '') || '').filter(Boolean))].join('\n\n'),
  }));
}

/** Keep visual instructions, metadata and existing subtitle text intact while
 * editing the narration assigned to a section. */
export function replaceMixcutSection(body = '', section, text = '') {
  const groups = mixcutSectionGroups(body), group = groups[section];
  if (!group) return body;
  const blocks = body.split(/(?=^镜头\s*[0-9一二三四五六七八九十百]+)/mu);
  const shotBlocks = blocks.filter(block => blockHeader.test(block));
  if (!shotBlocks.length) {
    const values = groups.map((item, index) => index === section ? text : item.text);
    const metadata = (body.match(/^(?:主题|内容类型|任务序号)[：:][^\n]*/gmu) || []).join('\n');
    return (metadata ? metadata + '\n\n' : '') + values.map((value, index) => `镜头${index + 1}｜${MIXCUT_SECTION_NAMES[index]}\n画面：${value}\n旁白：${value}`).join('\n\n');
  }
  const paragraphs = text.split(/\n\s*\n/u);
  const changes = new Map(group.shots.map((shot, index) => [shot.index,
    paragraphs.length === group.shots.length ? paragraphs[index] : index === 0 ? text : '']));
  // A section absent from a short imported script can be filled without losing
  // any existing shot. Newly added sections use their own visual query.
  if (!group.shots.length && text.trim()) {
    const extra = index => `镜头${index + 1}｜${MIXCUT_SECTION_NAMES[index]}\n画面：${index === section ? text : ''}\n旁白：${index === section ? text : ''}`;
    const prefix = blocks.filter(block => !blockHeader.test(block)).join('');
    const result = shotBlocks.map(block => block.trim());
    if (result.length === 1) result.push(extra(1), extra(2));
    else if (section === 1) result.splice(result.length - 1, 0, extra(1));
    else result.push(extra(section));
    return prefix + result.map((block, index) => block.replace(/^镜头\s*[0-9一二三四五六七八九十百]+/u, '镜头' + (index + 1))).join('\n\n');
  }
  let index = -1;
  return blocks.map(block => {
    if (!blockHeader.test(block)) return block;
    index++;
    if (!changes.has(index)) return block;
    const narration = changes.get(index).replace(/\r?\n/gu, ' ');
    if (/^旁白[：:]/mu.test(block)) return block.replace(/^旁白[：:][^\n]*/mu, '旁白：' + narration);
    return block.trimEnd() + '\n旁白：' + narration + '\n\n';
  }).join('').trimEnd();
}

export function mixcutSubtitles(body = '') {
  return parseMixcutShots(body).map(shot => shot.subtitle || shot.narration).filter(Boolean).join('\n');
}

export function mixcutPresentation(task = {}, saved = {}, flowerText = '') {
  const points = Array.isArray(task.sellingPoints) ? task.sellingPoints
    : String(task.sellingPoints || '').split(/[；;，、\n]/u).map(value => value.trim()).filter(Boolean);
  return { aspectRatio: '9:16', bgmId: 'auto', guideArrow: false, coverEnabled: false, ...saved,
    voiceId: !saved.voiceId || saved.voiceId === 'mixcut-narrator' ? DEFAULT_MIXCUT_VOICE_ID : saved.voiceId,
    titles: saved.titles || (isLS9MixcutTask(task) && !flowerText ? [...LS9_MIXCUT_CONTENT]
      : flowerText ? flowerText.split('\n').slice(0, 3) : [task.theme || '', ...points.slice(0, 2)]),
    notes: { left: '', right: '', ...saved.notes } };
}

export function mixcutNarrationDuration(body = '') {
  const narration = mixcutSectionGroups(body).map(group => group.text).join('').replace(/\s/gu, '');
  return narration ? Math.max(3, Math.round(narration.length / 4.5)) : 0;
}


export function mixcutScriptCopyState(script, copy = {}, fallback = {}) {
  const presentation = mixcutPresentation({}, copy.presentation || fallback);
  let reason = '';
  if (!script || !script.content?.trim()) reason = '请先完成脚本生成';
  else if (['queued', 'generating', 'checking'].includes(script.production?.status)) reason = '请等待本组脚本生成完成';
  else if (['failed', 'interrupted'].includes(script.production?.status)) reason = '本组脚本生成失败，请重新生成';
  else if (!presentation.titles[0]?.trim()) reason = '请先填写一级花字文案';
  else if (!mixcutSectionGroups(script.content).every(group => group.text.trim())) reason = '请补齐开头、中段和结尾的旁白文案';
  else if (mixcutNarrationDuration(script.content) < 18) reason = '本组旁白不足 18 秒，请补充后继续';
  else if (copy.flowerConfirmedFor !== JSON.stringify(presentation.titles)) reason = '请先确认本组文案';
  return { ready: !reason, reason };
}


export function ls9MixcutScriptBody(task = {}) {
  const copy = mixcutMockCopy(task);
  const directions = ['驾驶及家庭乘坐空间', '驾驶与线控转向、后轮转向及窄路掉头', '舒适制动、预瞄及车身稳定', '底盘安全冗余与稳定控制', '线控底盘品牌主张', '门店展车与到店体验'];
  const paragraphs = copy.narration.flatMap(text => text.split('\n\n'));
  const header = `主题：${task.theme}\n内容类型：视频混剪\n任务序号：${task.sequence || 1}`;
  return `${header}\n固定花字：${copy.titles.join(' / ').replace(/\n/gu, ' ')}\n\n${paragraphs.map((text, index) => `镜头${index + 1}｜${directions[index]}\n画面：${directions[index]}，使用智己LS9对应实拍素材。\n旁白：${text.replace(/\n/gu, ' ')}`).join('\n\n')}`;
}
