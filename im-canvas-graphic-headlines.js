import { limitGraphicField } from './im-canvas-graphic-copy-limit.js';

export function graphicPosterHeadlines(copy = {}) {
  const finance = copy.comparisonRows?.some(row => /金融|贷款|月供/u.test(row.dimension));
  return {
    primaryTitle: copy.primaryTitle ?? (finance ? '热门SUV金融优惠大比拼' : limitGraphicField(copy.title || '热门车型实力对比')),
    secondaryTitle: copy.secondaryTitle ?? (finance ? '同样贷10万，谁家月供更低' : '看懂产品细节，选出心仪座驾'),
  };
}
