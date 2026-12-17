import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

// Exercise the real review callbacks while leaving the existing dialog shallow.
const require = createRequire(import.meta.url);
const reactPath = require.resolve('react');
const directory = await mkdtemp(join(tmpdir(), 'production-review-'));
const output = join(directory, 'ui.cjs');
const built = await build({ stdin: { contents: `export {ProductionReviewActions} from './im-canvas-production-review-actions.jsx';
  export {setHarness} from 'react';`, resolveDir: fileURLToPath(new URL('.', import.meta.url)) },
  bundle: true, platform: 'node', format: 'cjs', write: false, outfile: output,
  plugins: [{ name: 'shallow-hooks', setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'shallow-hooks' }));
    builder.onLoad({ filter: /.*/, namespace: 'shallow-hooks' }, () => ({ loader: 'js', resolveDir: fileURLToPath(new URL('.', import.meta.url)), contents: `
      import React from ${JSON.stringify(reactPath)};
      export * from ${JSON.stringify(reactPath)};
      export default React;
      let harness;
      export const setHarness = value => { harness = value; };
      export const useState = value => harness.useState(value);
      export const useRef = value => harness.useRef(value);
    ` }));
  } }] });
await writeFile(output, built.outputFiles[0].contents);
const { ProductionReviewActions, setHarness } = require(output);
after(() => rm(directory, { recursive: true, force: true }));

function shallow(initialProps) {
  const slots = []; let cursor, tree, props = { label: '脚本 1 成片', ...initialProps };
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useRef(initial) { const index = cursor++; return slots[index] ||= { current: initial }; },
  };
  const render = (changes = {}) => {
    props = { ...props, ...changes }; cursor = 0; setHarness(hooks);
    tree = ProductionReviewActions(props); return tree;
  };
  render();
  return { render, get tree() { return tree; } };
}

function elements(tree, predicate) {
  const found = [];
  const visit = value => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object' || !value.props) return;
    if (predicate(value)) found.push(value);
    visit(value.props.children);
  };
  visit(tree); return found;
}
const text = tree => Array.isArray(tree) ? tree.map(text).join('') : tree?.props ? text(tree.props.children) : typeof tree === 'string' || typeof tree === 'number' ? String(tree) : '';
const button = (tree, label) => elements(tree, item => item.type === 'button' && text(item) === label)[0];
const dialog = view => elements(view.tree, item => item.type?.name === 'OralChoiceDialog')[0];
const reasonInput = view => elements(dialog(view), item => item.type === 'textarea')[0];
const confirm = view => elements(dialog(view)?.props.footer, item => item.type === 'button' && item.props.className === 'dc-primary')[0];
const cancel = view => button(dialog(view)?.props.footer, '取消');
const alerts = tree => elements(tree, item => item.props.role === 'alert').map(text);
const openReject = view => { button(view.tree, '未通过').props.onClick(); view.render(); };
const editReason = (view, value) => { reasonInput(view).props.onChange({ target: { value } }); view.render(); };
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

test('pending outputs offer two decisions and approved outputs display their status', async () => {
  const calls = [];
  const view = shallow({ reason: '历史原因', onReview: async (...args) => calls.push(args) });
  assert.deepEqual(elements(view.tree, item => item.type === 'button').map(text), ['通过', '未通过']);
  assert.equal(button(view.tree, '通过').props['aria-label'], '通过：脚本 1 成片');
  assert.equal(button(view.tree, '未通过').props['aria-label'], '未通过：脚本 1 成片');
  assert.equal(dialog(view), undefined);
  await button(view.tree, '通过').props.onClick(); view.render();
  assert.deepEqual(calls, [['approved', '']], 'approval never resubmits a previous rejection reason');
  view.render({ decision: 'approved', statusClassName: 'oral-output-review' });
  assert.equal(view.tree.props.role, 'status');
  assert.equal(view.tree.props['data-tone'], 'success');
  assert.equal(view.tree.props.className, 'oral-output-review');
  assert.equal(text(view.tree), '审核通过');
  assert.equal(elements(view.tree, item => item.type === 'button').length, 0);
});

test('cancelling a rejection leaves the saved decision and reason unchanged', () => {
  const calls = [];
  const view = shallow({ reason: '字幕有错字', onReview: (...args) => calls.push(args) });
  assert.doesNotMatch(text(view.tree), /未通过：字幕有错字/u);
  openReject(view);
  assert.equal(dialog(view).props.title, '意见反馈');
  assert.equal(reasonInput(view).props.placeholder, '请填写未通过的原因，以帮助后续优化');
  assert.equal(elements(dialog(view), item => ['label', 'span', 'p'].includes(item.type)).length, 0);
  assert.deepEqual(elements(dialog(view).props.footer, item => item.type === 'button').map(text), ['取消', '确认未通过并提交']);
  assert.equal(reasonInput(view).props.value, '字幕有错字');
  editReason(view, '未提交的新原因');
  cancel(view).props.onClick(); view.render();
  assert.equal(dialog(view), undefined);
  assert.doesNotMatch(text(view.tree), /未通过：字幕有错字/u);
  openReject(view);
  assert.equal(reasonInput(view).props.value, '字幕有错字', 'reopening starts from the saved reason');
  dialog(view).props.onClose(); view.render();
  assert.equal(dialog(view), undefined);
  assert.deepEqual(calls, []);
});

test('blank and whitespace-only reasons cannot submit a rejection', async () => {
  const calls = [];
  const view = shallow({ onReview: async (...args) => calls.push(args) });
  openReject(view);
  assert.equal(reasonInput(view).props.required, true);
  assert.equal(confirm(view).props.disabled, true);
  editReason(view, '  \n\t  ');
  assert.equal(confirm(view).props.disabled, true);
  await confirm(view).props.onClick(); view.render();
  assert.deepEqual(calls, []);
  assert.deepEqual(alerts(dialog(view)), ['请填写未通过的原因。']);
  assert.ok(dialog(view));
});

test('a valid reason is trimmed and submitted with rejected before the dialog closes', async () => {
  const calls = [];
  let savedDecision, savedReason;
  const view = shallow({ statusClassName: 'oral-output-review', onReview: async (...args) => {
    calls.push(args); [savedDecision, savedReason] = args;
  } });
  openReject(view); editReason(view, '  产品图与车型不符 \n');
  assert.equal(confirm(view).props.disabled, false);
  await confirm(view).props.onClick(); view.render({ decision: savedDecision, reason: savedReason });
  assert.deepEqual(calls, [['rejected', '产品图与车型不符']]);
  assert.equal(dialog(view), undefined);
  assert.equal(text(view.tree), '审核未通过');
  assert.equal(view.tree.props.role, 'status');
  assert.equal(view.tree.props['data-tone'], 'error');
  assert.equal(view.tree.props.className, 'oral-output-review');
  assert.equal(view.tree.props.title, '产品图与车型不符');
  assert.equal(elements(view.tree, item => item.type === 'button').length, 0);
  view.render({ decision: 'pending', reason: '' });
  assert.deepEqual(elements(view.tree, item => item.type === 'button').map(text), ['通过', '未通过']);
});

test('a pending request blocks repeated saves and prevents closing its reason dialog', async () => {
  const gate = deferred(), calls = [];
  const view = shallow({ onReview: async (...args) => { calls.push(args); await gate.promise; } });
  openReject(view); editReason(view, '字幕有错字');
  const save = confirm(view).props.onClick;
  const pending = save();
  await save(); // Exercise a second event before React has rendered the busy state.
  view.render();
  assert.equal(calls.length, 1);
  assert.equal(view.tree.props['aria-busy'], true);
  assert.equal(button(view.tree, '通过').props.disabled, true);
  assert.equal(button(view.tree, '未通过').props.disabled, true);
  assert.equal(confirm(view).props.disabled, true);
  assert.equal(text(confirm(view)), '提交中…');
  assert.equal(reasonInput(view).props.disabled, true);
  assert.equal(cancel(view).props.disabled, true);
  dialog(view).props.onClose(); view.render();
  assert.ok(dialog(view), 'Escape and the close button cannot dismiss an in-flight submission');
  gate.resolve(); await pending; view.render();
  assert.equal(dialog(view), undefined);
  assert.equal(button(view.tree, '通过').props.disabled, false);
  assert.deepEqual(calls, [['rejected', '字幕有错字']]);
});

test('failed rejection preserves its draft and error and permits a successful retry', async () => {
  const calls = []; let fail = true;
  const view = shallow({ onReview: async (...args) => { calls.push(args); if (fail) throw Error('网络异常，请重试'); } });
  openReject(view); editReason(view, '  封面有错字  ');
  await confirm(view).props.onClick(); view.render();
  assert.ok(dialog(view));
  assert.equal(reasonInput(view).props.value, '  封面有错字  ');
  assert.deepEqual(alerts(dialog(view)), ['网络异常，请重试']);
  assert.equal(confirm(view).props.disabled, false);
  fail = false;
  await confirm(view).props.onClick(); view.render();
  assert.deepEqual(calls, [['rejected', '封面有错字'], ['rejected', '封面有错字']]);
  assert.equal(dialog(view), undefined);
  assert.deepEqual(alerts(view.tree), []);
});

test('disabled, externally busy and unavailable review actions cannot write decisions', async () => {
  for (const lockedProps of [{ disabled: true }, { busy: true }, { onReview: undefined }]) {
    const calls = [];
    const view = shallow({ onReview: async (...args) => calls.push(args), ...lockedProps });
    assert.equal(button(view.tree, '通过').props.disabled, true);
    assert.equal(button(view.tree, '未通过').props.disabled, true);
    await button(view.tree, '通过').props.onClick();
    button(view.tree, '未通过').props.onClick(); view.render();
    assert.equal(dialog(view), undefined);
    assert.deepEqual(calls, []);
  }
  const calls = [], view = shallow({ onReview: async (...args) => calls.push(args) });
  openReject(view); editReason(view, '字幕有错字');
  view.render({ disabled: true });
  assert.equal(confirm(view).props.disabled, true);
  await confirm(view).props.onClick(); view.render();
  assert.deepEqual(calls, [], 'a permission change while the dialog is open prevents saving');
  assert.ok(dialog(view));
});
