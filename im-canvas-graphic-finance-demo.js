// Public policy snapshots plus reasonable assumptions for the local demo.
// These are normalized examples, not binding lender quotes.
export const COMPARISON_FINANCE_PLANS = Object.freeze({
  '智己LS8纯电': {
    name: '5年分期，前2年免息', annualFeeRate: 0.0199, interestFreeMonths: 24,
    source: 'https://dealer.autohome.com.cn/2215625/news_1591477214.html',
    sourceBasis: '智己体验中心公开的5年期、首2年0息方案。',
    assumption: '后36期按原贷款本金、年费率1.99%计费；该后段费率为演示补全。',
  },
  '理想i6': {
    name: '5年低息分期', annualFeeRate: 0.0199, interestFreeMonths: 0,
    source: 'https://post.smzdm.com/p/a5rx4927/',
    sourceBasis: '2026款i6购车金融报道中的年费率1.99%方案。',
    assumption: '按固定本金计费、60期等额还款，不采用带年度大额还本的随心还方案。',
  },
  '小鹏 G9L': {
    name: '5年优惠费率分期', annualFeeRate: 0.0249, interestFreeMonths: 0,
    source: 'https://www.xiaopeng.com/finance.html?financingMaturity=24&loanId=2009145209228947458&productId=2009145224461611010&rate=0&reserve_source=168801&vehicleSeriesSn=G9L&vehicleVersionSn=GBTTMAX&vehicleYearSn=G9L_702_MAX',
    sourceBasis: '小鹏官方2026年12月分期服务：年费率2.49%，1至5年可选。',
    assumption: '选择60期等额还款方案。',
  },
  '腾势N8': {
    name: '5年低息分期', annualFeeRate: 0.0299, interestFreeMonths: 0,
    source: 'https://www.denza.com/cn2_0/product-detail/N8-2026.html',
    sourceBasis: '腾势官方2026年11月12日至12月31日权益：1至5年，年费率2.99%起。',
    assumption: '采用2.99%起始费率和60期固定本金计费方案。',
  },
});

const principal = 100000, months = 60;
const money = value => value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '元';

// Solve the monthly IRR of the actual repayment schedule, then annualize as
// monthly rate × 12. A flat annual fee is not the same as this borrowing rate.
function annualBorrowingRate(payments) {
  let low = 0, high = 1;
  for (let step = 0; step < 80; step++) {
    const rate = (low + high) / 2;
    const present = payments.reduce((sum, payment, index) => sum + payment / (1 + rate) ** (index + 1), 0);
    if (present > principal) low = rate; else high = rate;
  }
  return (low + high) / 2 * 12;
}

export function comparisonFinanceExample(model) {
  const plan = COMPARISON_FINANCE_PLANS[model];
  if (!plan) return null;
  const payments = Array.from({ length: months }, (_, index) => principal / months
    + (index < plan.interestFreeMonths ? 0 : principal * plan.annualFeeRate / 12));
  const interest = payments.reduce((sum, payment) => sum + payment, 0) - principal;
  const periodic = divisor => plan.interestFreeMonths
    ? `前${plan.interestFreeMonths}期 ${money(payments[0] / divisor)}\n后${months - plan.interestFreeMonths}期 ${money(payments.at(-1) / divisor)}`
    : money(payments[0] / divisor);
  return { principal, months, payments, interest, annualRate: annualBorrowingRate(payments),
    parameters: {
      '金融方案': plan.name,
      '贷款金额': '100,000元',
      '年化利率': (annualBorrowingRate(payments) * 100).toFixed(2) + '%',
      '年化费率': plan.interestFreeMonths ? '前2年0%\n后3年1.99%' : (plan.annualFeeRate * 100).toFixed(2) + '%',
      '利息费用': money(interest),
      '月供': periodic(1),
      '日供': periodic(30),
    } };
}
