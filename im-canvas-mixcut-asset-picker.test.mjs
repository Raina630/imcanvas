import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import { build } from 'esbuild';

// Exercise real picker/drawer callbacks with the repository's shallow hook
// approach. Media metadata is the only browser behavior replaced here.
const require = createRequire(import.meta.url), reactPath = require.resolve('react');
const directory = await mkdtemp(join(tmpdir(), 'mixcut-picker-')), output = join(directory, 'ui.cjs');
const bundled = await build({ stdin: { contents: `export {MixcutAssetPicker} from './im-canvas-mixcut-asset-picker.jsx';
  export {AssetDrawer} from './im-canvas-night-batch-review.jsx'; export {setHarness} from 'react';`,
  resolveDir: fileURLToPath(new URL('.', import.meta.url)) }, bundle: true, platform: 'node', format: 'cjs', write: false, outfile: output,
  plugins: [{ name: 'shallow-hooks', setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'shallow-hooks' }));
    builder.onLoad({ filter: /.*/, namespace: 'shallow-hooks' }, () => ({ loader: 'js', resolveDir: fileURLToPath(new URL('.', import.meta.url)), contents: `
      import React from ${JSON.stringify(reactPath)}; export * from ${JSON.stringify(reactPath)}; export default React;
      let harness; export const setHarness = value => { harness = value; };
      export const useState = value => harness.useState(value);
      export const useRef = value => harness.useRef(value);
      export const useEffect = (callback, deps) => harness.useEffect(callback, deps);
      export const useId = () => harness.useId();
    ` }));
  } }] });
await writeFile(output, bundled.outputFiles[0].contents);
const { MixcutAssetPicker, AssetDrawer, setHarness } = require(output);
after(() => rm(directory, { recursive: true, force: true }));

function elements(tree, predicate) {
  const found = [];
  const visit = value => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object' || !value.props) return;
    if (value.type?.name === 'MatchAssetsButton') return visit(value.type(value.props));
    if (predicate(value)) found.push(value);
    visit(value.props.children);
  };
  visit(tree); return found;
}
const label = value => typeof value === 'string' ? value : Array.isArray(value) ? value.map(label).join('') : value?.props ? label(value.props.children) : '';
const button = (tree, text) => elements(tree, value => value.type === 'button' && label(value) === text)[0];
function shallow(Component, initialProps) {
  const slots = []; let cursor, dirty, queued, tree, props = initialProps;
  const hooks = {
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => { const next = typeof value === 'function' ? value(slots[index]) : value;
        if (!Object.is(next, slots[index])) { slots[index] = next; dirty = true; } }]; },
    useRef(initial) { const index = cursor++; return slots[index] ||= { current: initial }; },
    useId() { return 'test-' + cursor++; },
    useEffect(callback, deps) { const index = cursor++, previous = slots[index];
      if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps?.[i]))) {
        slots[index] = { deps }; queued.push(() => { previous?.cleanup?.(); slots[index].cleanup = callback(); }); } },
  };
  const render = (nextProps = props) => {
    props = nextProps; let count = 0;
    do {
      cursor = 0; dirty = false; queued = []; setHarness(hooks); tree = Component(props);
      for (const element of elements(tree, value => typeof value.type === 'string' && value.ref)) {
        if (!element.ref.current) element.ref.current = { showModal() {}, close() {}, querySelectorAll: () => [], click() {} };
      }
      for (const effect of queued) effect();
      assert.ok(++count < 10, 'picker state should settle');
    } while (dirty);
    return tree;
  };
  render();
  return { render, get tree() { return tree; }, unmount() { slots.forEach(slot => slot?.cleanup?.()); } };
}
const asset = (assetId, duration = 20) => ({ assetId, name: assetId, src: 'assets/' + assetId + '.mp4', duration });
function fixture(extra = {}) {
  const saved = [], closed = [];
  const picker = shallow(MixcutAssetPicker, { assets: [asset('selected'), asset('too-short', 2), asset('new')], selectedIds: ['selected'],
    shot: { shotId: 'shot-1', duration: 5 }, onSave: value => saved.push(value), onClose: () => closed.push(true), ...extra });
  const drawer = shallow(AssetDrawer, picker.tree.props);
  return { picker, drawer, saved, closed, render() { picker.render(); return drawer.render(picker.tree.props); },
    unmount() { drawer.unmount(); picker.unmount(); } };
}

test('matching stages only a new sufficiently long video and cancel never saves it', async () => {
  const f = fixture();
  assert.equal(button(f.drawer.tree, '保存').props.disabled, true);
  button(f.drawer.tree, '匹配素材').props.onClick(); await setImmediate(); f.render();
  assert.equal(elements(f.drawer.tree, value => value.type === 'video')[0].props.src, 'assets/new.mp4');
  assert.equal(button(f.drawer.tree, '保存').props.disabled, false);
  assert.deepEqual(f.saved, []);
  button(f.drawer.tree, '取消').props.onClick();
  assert.equal(f.closed.length, 1); assert.deepEqual(f.saved, []); f.unmount();
});

test('auto matching opens with the first new compatible video staged and only Save commits it', async () => {
  const f = fixture({ autoMatch: true, assets: [asset('selected'), asset('too-short', 2),
    { ...asset('unavailable'), src: '' }, asset('new'), asset('later')] });
  assert.equal(elements(f.drawer.tree, value => value.type === 'video')[0].props.src, 'assets/new.mp4');
  assert.equal(button(f.drawer.tree, '保存').props.disabled, false);
  assert.deepEqual(f.saved, [], 'opening matching does not change the saved material collection');
  button(f.drawer.tree, '保存').props.onClick(); await setImmediate(); f.render();
  assert.equal(f.saved.length, 1);
  assert.equal(f.saved[0].assetId, 'new');
  f.unmount();
});

test('cancelling an automatically matched preview never writes the staged material', () => {
  const f = fixture({ autoMatch: true });
  assert.equal(elements(f.drawer.tree, value => value.type === 'video')[0].props.src, 'assets/new.mp4');
  button(f.drawer.tree, '取消').props.onClick();
  assert.equal(f.closed.length, 1);
  assert.deepEqual(f.saved, []);
  f.unmount();
});

test('auto matching without a compatible video keeps Save disabled and offers recoverable matching, library and upload actions', async () => {
  const f = fixture({ autoMatch: true, assets: [asset('selected'), asset('too-short', 2), { ...asset('unavailable'), src: '' }] });
  const alerts = () => elements(f.drawer.tree, value => value.props.role === 'alert').map(label);
  const noMatch = '未找到新的匹配素材，请添加或上传视频。';
  assert.deepEqual(alerts(), [noMatch]);
  assert.equal(elements(f.drawer.tree, value => value.type === 'video').length, 0);
  assert.equal(button(f.drawer.tree, '保存').props.disabled, true);
  for (const action of ['匹配素材', '添加素材', '上传素材']) assert.equal(button(f.drawer.tree, action).props.disabled, false);
  button(f.drawer.tree, '匹配素材').props.onClick(); await setImmediate(); f.render();
  assert.deepEqual(alerts(), [noMatch], 'retry uses one error message rather than duplicating the initial notice');
  assert.equal(button(f.drawer.tree, '保存').props.disabled, true);
  button(f.drawer.tree, '取消').props.onClick();
  assert.equal(f.closed.length, 1);
  assert.deepEqual(f.saved, []);
  f.unmount();
});

test('library selection stages the chosen video and only Save commits it', async () => {
  const f = fixture();
  button(f.drawer.tree, '添加素材').props.onClick({ currentTarget: {} }); f.render();
  const menu = elements(f.drawer.tree, value => value.type?.name === 'NodeAssetMenu')[0];
  assert.deepEqual(menu.props.assets.map(value => value.id), ['new']);
  menu.props.onSelect(menu.props.assets[0]); await setImmediate(); f.render();
  assert.deepEqual(f.saved, []);
  button(f.drawer.tree, '保存').props.onClick(); await setImmediate(); f.render();
  assert.equal(f.saved.length, 1); assert.equal(f.saved[0].assetId, 'new'); f.unmount();
});

test('uploaded video stays local until Save and cancel releases its preview URL', async () => {
  const originalDocument = globalThis.document, originalRevoke = URL.revokeObjectURL, revoked = [];
  globalThis.document = { createElement: () => ({ duration: 12, removeAttribute() {}, load() {},
    set src(value) { queueMicrotask(() => this.onloadedmetadata()); } }) };
  URL.revokeObjectURL = value => { revoked.push(value); originalRevoke(value); };
  const f = fixture();
  try {
    const file = new File(['preview bytes'], 'uploaded.mp4', { type: 'video/mp4' });
    elements(f.drawer.tree, value => value.type === 'input' && value.props.type === 'file')[0].props.onChange({ target: { files: [file], value: '' } });
    await setImmediate(); f.render();
    const preview = elements(f.drawer.tree, value => value.type === 'video')[0].props.src;
    assert.match(preview, /^blob:/u); assert.deepEqual(f.saved, []);
    button(f.drawer.tree, '取消').props.onClick(); f.unmount();
    assert.deepEqual(f.saved, []); assert.deepEqual(revoked, [preview]);
  } finally { globalThis.document = originalDocument; URL.revokeObjectURL = originalRevoke; }
});

test('failed async Save keeps the draft for retry and duplicate clicks do not commit twice', async () => {
  let attempts = 0, resolveSave;
  const f = fixture({ onSave: async () => { if (++attempts === 1) throw Error('保存失败，请重试'); await new Promise(resolve => { resolveSave = resolve; }); } });
  button(f.drawer.tree, '匹配素材').props.onClick(); await setImmediate(); f.render();
  button(f.drawer.tree, '保存').props.onClick(); await setImmediate(); f.render();
  assert.equal(attempts, 1); assert.equal(f.closed.length, 0);
  assert.equal(elements(f.drawer.tree, value => value.props.role === 'alert').map(label).join(''), '保存失败，请重试');
  assert.equal(elements(f.drawer.tree, value => value.type === 'video')[0].props.src, 'assets/new.mp4');
  const save = button(f.drawer.tree, '保存'); save.props.onClick(); save.props.onClick(); f.render();
  assert.equal(attempts, 2); assert.equal(button(f.drawer.tree, '保存').props.disabled, true);
  assert.equal(button(f.drawer.tree, '取消').props.disabled, true);
  assert.equal(elements(f.drawer.tree, value => value.props['aria-label'] === '关闭资产编辑')[0].props.disabled, true);
  f.drawer.tree.props.onCancel({ preventDefault() {}, stopPropagation() {} });
  assert.equal(f.closed.length, 0, 'Escape cannot close a save still in progress');
  resolveSave(); await setImmediate(); f.render();
  assert.equal(button(f.drawer.tree, '保存').props.disabled, false);
  assert.equal(button(f.drawer.tree, '取消').props.disabled, false); f.unmount();
});

test('the picker excludes renamed copies of selected videos and shows each remaining file once', () => {
  const f = fixture({ assets:[{ ...asset('selected'), contentFingerprint:'same-file' },
    { ...asset('renamed'), contentFingerprint:'same-file' }, { ...asset('new'), contentFingerprint:'new-file' },
    { ...asset('new-copy'), contentFingerprint:'new-file' }] });
  button(f.drawer.tree, '添加素材').props.onClick({ currentTarget:{} }); f.render();
  const menu = elements(f.drawer.tree, value => value.type?.name === 'NodeAssetMenu')[0];
  assert.deepEqual(menu.props.assets.map(item => item.id), ['new']);
  f.unmount();
});
