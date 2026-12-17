export const ORAL_DEMO_COPY = `朋友们，看完全新智己LS9的实车，我现在有点纠结！到底先坐后排，还是先抢驾驶席？

上汽旗舰｜全新智己LS9 2.0，这套全新科技奢华座舱，温润木纹、精致绗缝，还有恰到好处的光影，老钱新贵的氛围感可太有了！

30英寸6K大屏融进内饰，全新UI加上智能交互，光看展示就想亲手划两下！

光是座舱就够让我心动了，没想到全球TOP级车评人哈蒙德的底盘实测也这么有看头！5米3的大六座，转弯半径仅4.77米，连转向比都能在屏幕上调！而且，他单手就把全新智己LS9开上了山，全程直呼"It's an amazing car！"

全新智己LS9 2.0 坐着有排面，开着也有技术底气！

12月10日预售亮相！这台LS9，我是真想把前后排都体验一遍！`;

export const ORAL_DEMO_PREFILL_VERSION = 'ls9-friends-first-review-v1';

export function isOralDemoTask(task = {}) {
  return /^mock-\d{4}-\d{2}-\d{2}-/u.test(task.sourceRowId || task.id || '');
}

export function oralDemoBody(task) {
  if (isOralDemoTask(task)) return ORAL_DEMO_COPY;
  const points = Array.isArray(task.sellingPoints) ? task.sellingPoints.join('；') : task.sellingPoints || '';
  const paragraphs = ORAL_DEMO_COPY.split('\n\n');
  return `主题：${task.theme}\n内容类型：数字人口播\n任务序号：${task.sequence || 1}\n${points ? '本次重点：' + points + '\n' : ''}\n【开场】\n${paragraphs[0]}\n\n【卖点讲解】\n${paragraphs.slice(1, -1).join('\n\n')}\n\n【收尾】\n${paragraphs.at(-1)}`;
}
