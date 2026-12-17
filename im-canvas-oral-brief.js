export const LS9_ORAL_BRIEF = `旗舰进阶｜上汽旗舰全面进化

核心信息：上一代智己LS9已经建立“上汽旗舰”的身份，也有线控底盘的技术基础。全新LS9要让人看到这次进阶具体发生在哪里：驾驶延续全线控优势，感知增加两颗侧向补盲激光雷达，座舱则从内饰设计、屏幕布局到交互系统一起焕新。`;

export const LS6_ORAL_BRIEF = LS9_ORAL_BRIEF.replaceAll('LS9', 'LS6纯电');

const previousBrief = `一、旗舰进阶｜上汽旗舰全面进化

核心信息：上一代智己LS9已经建立“上汽旗舰”的身份，也有线控底盘的技术基础。全新LS9要让人看到这次进阶具体发生在哪里：驾驶延续全线控优势，感知增加两颗侧向补盲激光雷达，座舱则从内饰设计、屏幕布局到交互系统一起焕新。

- 《上汽旗舰第二次交卷，全新智己LS9改了哪三件大事？》
- 《已经是上汽旗舰，全新智己LS9这次还要往哪里走？》
- 《从驾驶席到整座舱，看懂上汽旗舰的三处变化》`;

export function oralBriefText(row) {
  const value = Array.isArray(row.sellingPoints) ? row.sellingPoints.join('；') : String(row.sellingPoints || '');
  const preset = /^mock-\d{4}-\d{2}-\d{2}-(?:ls8-neo-pure-electric|electric-family-double12)$/u.test(row.id || '');
  const ls6 = /-electric-family-double12$/u.test(row.id || '');
  const legacy = ['LS8 NEO纯电传播', 'LS8 NEO/L6/LS6纯电家族；双十二促销', previousBrief, '一、' + LS9_ORAL_BRIEF, ...(ls6 ? [LS9_ORAL_BRIEF] : [])];
  return preset && legacy.includes(value.trim()) ? (ls6 ? LS6_ORAL_BRIEF : LS9_ORAL_BRIEF) : value;
}
