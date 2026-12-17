const labels = {
  '画面描述': 'description', '画面': 'description', '时长': 'duration', '景别': 'framing',
  '光影氛围': 'lighting', '光影': 'lighting', '台词': 'dialogue', '对白': 'dialogue', '旁白': 'dialogue',
  '音效': 'sound', '运镜': 'camera', '最终提示词': 'prompt', '提示词': 'prompt',
  '角色': 'character', '人物': 'character', '场景': 'scene', '道具': 'prop'
};
export const fields = new RegExp('(?:^|[\\s|｜;；，,。])(' + Object.keys(labels).join('|') + ')\\s*[:：]\\s*', 'gu');
export const startsWithField = new RegExp('^(?:' + Object.keys(labels).join('|') + ')\\s*[:：]', 'u');
export const entities = {
  character: ['驾驶者|驾驶员|司机', '店长', '车主', '主持人', '销售顾问', '摄影师', '女孩', '男孩', '一家人|一家三口', '孩子|小朋友', '母亲|妈妈', '父亲|爸爸', '女儿', '儿子', '男主角', '女主角', '主理人'],
  scene: ['地下车库|地下停车场', '城市街道|城市道路|城市街头', '目的地广场|城市广场|广场', '咖啡馆|咖啡店', '展厅|展馆', '门店', '山路|山道', '湖畔|湖边', '高速公路|高速路|公路', '露营地|营地', '海边|海滩', '摄影棚', '办公室', '住宅门前|家门前', '座舱|车内', '客厅', '厨房'],
  prop: ['行李箱|行李', '安全带', '帐篷', '咖啡杯', '相机', '背包', '手机', '钥匙', '雨伞', '自行车']
};
export const compact = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[\s._—-]+/gu, '');
export const basename = value => (value || '').replace(/\.(?:jpe?g|png|webp|svg|avif|gif|bmp)$/iu, '').trim();
const modelCode = /(?<![A-Za-z\d])L\s*S?\s*\d{1,2}(?![A-Za-z\d])/giu;

export function readFields(text) {
  const matches = [...text.matchAll(fields)];
  const result = { description: matches.length ? text.slice(0, matches[0].index).replace(/[\s|｜;；]+$/gu, '').trim() : text };
  for (const [index, match] of matches.entries()) {
    const value = text.slice(match.index + match[0].length, matches[index + 1]?.index).replace(/[\s|｜;；]+$/gu, '').trim();
    const key = labels[match[1]];
    result[key] = [result[key], value].filter(Boolean).join(key === 'dialogue' ? '\n' : ' ');
  }
  return result;
}

export function findSubjects(description, metadata, candidates = [], vocabulary = entities) {
  const found = new Map();
  const put = (kind, name) => {
    if (name) found.set(kind + ':' + compact(name), { kind, name });
  };
  for (const [kind, entries] of Object.entries(vocabulary)) {
    if (metadata[kind]) {
      metadata[kind].split(/[、，,;；|｜]/u).forEach(item => put(kind, item.trim()));
      continue;
    }
    for (const entry of entries) {
      const matched = entry.split('|').find(word => description.includes(word));
      if (matched) put(kind, matched);
    }
  }
  if (!metadata.prop) {
    for (const match of description.matchAll(modelCode)) put('prop', match[0].replace(/\s/gu, '').toUpperCase());
  }
  const normalized = compact(description);
  for (const candidate of candidates) {
    const title = basename(candidate.name);
    if (!metadata[candidate.kind] && title.length >= 2 && normalized.includes(compact(title))) put(candidate.kind, title);
  }
  return [...found.values()];
}
