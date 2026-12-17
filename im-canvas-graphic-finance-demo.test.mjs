import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPARISON_FINANCE_PLANS, comparisonFinanceExample } from './im-canvas-graphic-finance-demo.js';
import { comparisonDemoWiki } from './im-canvas-graphic-mock.js';
import { GRAPHIC_TEMPLATES, generateGraphicContent } from './im-canvas-graphic-adapters.js';
import { graphicCopyIssues } from './im-canvas-graphic-workflow.js';

test('financial demo fills all 28 cells and retains the policy sources outside the table', () => {
  const template = GRAPHIC_TEMPLATES.find(item => item.id === 'graphic-suv-finance');
  const row = { template, theme: '竞品对比（理想i6、小鹏 G9L、腾势N8）', wiki: comparisonDemoWiki() };
  const { pages } = generateGraphicContent({ row, template, wiki: row.wiki });
  const copy = pages[0].copy;
  assert.deepEqual(copy.comparisonModels, Object.keys(COMPARISON_FINANCE_PLANS));
  assert.deepEqual(copy.comparisonRows.map(item => item.dimension), template.comparisonDimensions);
  assert.equal(copy.comparisonRows.flatMap(item => item.values).length, 28);
  assert.ok(copy.comparisonRows.every(item => item.values.every(value => value.trim() && !/待补充|演示|mock/iu.test(value))));
  assert.deepEqual(graphicCopyIssues({ ...row, pages }), []);
  assert.ok(row.wiki.records.every(record => record.financeSource.source.startsWith('https://')));
});

test('all plans repay 100000 over 60 months with consistent interest and cash-flow annualization', () => {
  const expectedInterest = [5970, 9950, 12450, 14950];
  Object.keys(COMPARISON_FINANCE_PLANS).forEach((model, index) => {
    const example = comparisonFinanceExample(model);
    assert.equal(example.months, 60);
    assert.equal(example.payments.length, 60);
    assert.ok(Math.abs(example.interest - expectedInterest[index]) < 0.000001);
    assert.ok(Math.abs(example.payments.reduce((sum, payment) => sum + payment, 0) - 100000 - example.interest) < 0.000001);
    const monthlyRate = example.annualRate / 12;
    const presentValue = example.payments.reduce((sum, payment, at) => sum + payment / (1 + monthlyRate) ** (at + 1), 0);
    assert.ok(Math.abs(presentValue - 100000) < 0.000001);
  });
});

test('the product keeps the first 24 months interest-free and displays both repayment phases', () => {
  const example = comparisonFinanceExample('智己LS8纯电');
  assert.ok(Math.abs(example.payments[0] - 100000 / 60) < 0.000001);
  assert.equal(example.payments[23], example.payments[0]);
  assert.ok(Math.abs(example.payments[24] - 1832.5) < 0.000001);
  assert.match(example.parameters['月供'], /前24期 1,666\.67元\n后36期 1,832\.50元/u);
  assert.match(example.parameters['日供'], /前24期 55\.56元\n后36期 61\.08元/u);
});
