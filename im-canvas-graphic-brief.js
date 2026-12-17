import { graphicComparisonModels } from './im-canvas-graphic-comparison.js';

export function graphicBriefText(row) {
  const value = Array.isArray(row.sellingPoints) ? row.sellingPoints.join('；') : String(row.sellingPoints || '');
  if (!/竞品|对比|比较/u.test(row.theme || '')) return value;
  const models = graphicComparisonModels(row);
  const brief = `制作一张面向家庭购车人群的SUV金融优惠对比长图，本品为${models[0]}，竞品为${models.slice(1).join('、')}。主题是“同样贷10万元，谁的购车负担更轻？”，突出本品的免息与月供优势。

对比维度：金融方案、贷款金额、年化利率、年化费率、利息费用、月供、日供。`;
  // Recognize the previous generated default so saved demo tasks update too.
  const rates = ['2.88%', '3.60%', '3.20%'];
  const plans = models.map((model, index) => index === 0 ? `${model}享5年0息`
    : `${model}享5年低息，年化利率${rates[(index - 1) % rates.length]}`).join('；');
  const previous = `${brief}统一按贷款10万元、60期、等额本息计算，不含手续费；年化费率按总利息÷贷款本金÷5年计算，日供按月供÷30计算。

虚构金融方案（仅作Mock演示）：${plans}。根据上述设定计算各车型的利息费用、月供与日供，清楚展示同一贷款口径下的费用差异。

沿用模板的黑金配色与四车横向对照布局，各车型配对应车辆图片，左侧展示对比维度，重点标亮本品的0利息、低月供和低日供。以上车型金融政策均为虚构，图底标注“演示数据，非真实购车政策”。`;
  const legacy = value.split(/[；;、]/u).map(item => item.trim()).filter(Boolean);
  if (value.trim() && value !== previous && !legacy.every(item => /竞品对比$/u.test(item))) return value;
  return brief;
}
