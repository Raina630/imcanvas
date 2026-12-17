import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url), reactPath = require.resolve('react');
const directory = await mkdtemp(join(tmpdir(), 'mixcut-material-card-'));
const output = join(directory, 'card.cjs');
const built = await build({
  stdin: { contents: `export {MixcutMaterialCard,MixcutSequencePreview} from './im-canvas-mixcut-materials.jsx'; export {setHarness} from 'react';`,
    resolveDir: fileURLToPath(new URL('.', import.meta.url)) },
  bundle: true, platform: 'node', format: 'cjs', write: false, outfile: output,
  plugins: [{ name: 'card-hooks', setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'card-hooks' }));
    builder.onLoad({ filter: /.*/, namespace: 'card-hooks' }, () => ({ loader: 'js', resolveDir: fileURLToPath(new URL('.', import.meta.url)), contents: `
      import React from ${JSON.stringify(reactPath)};
      export * from ${JSON.stringify(reactPath)}; export default React;
      let harness; export const setHarness = value => { harness = value; };
      export const useRef = value => harness.useRef(value);
      export const useState = value => harness.useState(value);
      export const useEffect = (callback, deps) => harness.useEffect(callback, deps);
    ` }));
  } }],
});
await writeFile(output, built.outputFiles[0].contents);
const { MixcutMaterialCard, MixcutSequencePreview, setHarness } = require(output);
after(() => rm(directory, { recursive: true, force: true }));

const asset = { assetId: 'clip-a', name: '座舱细节', src: 'assets/clip.mp4', duration: 24 };
const render = props => shallow(MixcutMaterialCard, { asset, index: 0, selected: true, ...props }).tree;
function elements(tree, predicate) {
  const result = [];
  const visit = value => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value?.props) return;
    if (predicate(value)) result.push(value);
    visit(value.props.children);
  };
  visit(tree); return result;
}
const selectButton = tree => elements(tree, item => item.type === 'button' && item.props.className.includes('mixcut-material-select'))[0];
const playButton = tree => elements(tree, item => item.type === 'button' && item.props.className === 'mixcut-material-play')[0];
const text = value => Array.isArray(value) ? value.map(text).join('') : value?.props ? text(value.props.children) : typeof value === 'string' ? value : '';

function shallow(Component, initialProps, playback = {}) {
  const slots = []; let props = initialProps, cursor, queued, dirty, tree;
  const hooks = {
    useRef(initial) { const index = cursor++; return slots[index] ||= { current: initial }; },
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => { const next = typeof value === 'function' ? value(slots[index]) : value;
        if (!Object.is(next, slots[index])) { slots[index] = next; dirty = true; } }]; },
    useEffect(callback, deps) { const index = cursor++, previous = slots[index];
      if (!previous || deps.some((value, i) => value !== previous.deps[i])) {
        slots[index] = { deps }; queued.push(() => { previous?.cleanup?.(); slots[index].cleanup = callback(); });
      } },
  };
  const rerender = (next = props) => {
    props = next; let count = 0;
    do {
      cursor = 0; queued = []; dirty = false; setHarness(hooks); tree = Component(props);
      for (const element of elements(tree, item => item.type === 'video' && item.ref)) {
        if (!element.ref.current) element.ref.current = { muted: false, paused: true, currentTime: 9, duration: 24, playCalls: 0, pauseCalls: 0,
          play() { this.playCalls++; if (playback.error) return Promise.reject(playback.error); this.paused = false; this.props.onPlay?.(); return Promise.resolve(); },
          pause() { this.pauseCalls++; this.paused = true; this.props.onPause?.(); }, load() {} };
        element.ref.current.props = element.props;
        element.ref.current.muted = element.props.muted;
      }
      for (const effect of queued) effect();
      assert.ok(++count < 10, 'media state should settle');
    } while (dirty);
    return tree;
  };
  rerender(); return { render: rerender, get tree() { return tree; }, unmount() { slots.forEach(slot => slot?.cleanup?.()); } };
}

test('material cards retain selection semantics and the thumbnail duration without duplicate metadata or a selected tag', () => {
  for (const selected of [true, false]) {
    const tree = render({ selected });
    assert.equal(tree.props['data-selected'], selected);
    assert.equal(selectButton(tree).props['aria-pressed'], selected);
    assert.equal(elements(tree, item => item.type === 'small').length, 0);
    assert.equal(elements(tree, item => item.props.className === 'mixcut-material-selected').length, 0);
    assert.equal(text(tree).includes('已选'), false);
    assert.equal(text(tree).includes('视频素材 ·'), false);
    const durations = elements(tree, item => item.props.className === 'mixcut-material-duration');
    assert.equal(durations.length, 1);
    assert.equal(text(durations[0]), '00:24');
    assert.equal(selectButton(tree).props.title, asset.name);
  }
});

test('editable material cards forward drag callbacks and only select the material when clicked', () => {
  const seen = [];
  const callbacks = Object.fromEntries(['onDragStart', 'onDragOver', 'onDrop', 'onDragEnd'].map(key => [key, event => seen.push([key, event])]));
  let selected = 0;
  const tree = render({ ...callbacks, onSelect: () => { selected++; }, reorderHintId: 'material-reorder-hint' });
  assert.equal(tree.props.draggable, true);
  for (const [key, callback] of Object.entries(callbacks)) {
    assert.equal(tree.props[key], callback);
    const event = { type: key };
    tree.props[key](event);
    assert.deepEqual(seen.at(-1), [key, event]);
  }
  assert.equal(selectButton(tree).props['aria-describedby'], 'material-reorder-hint');
  assert.equal(selected, 0, 'dragging must not select the material');
  selectButton(tree).props.onClick();
  assert.equal(selected, 1);
  assert.equal(playButton(tree), undefined);
  assert.equal(render().props.draggable, false, 'cards without a drag action do not advertise dragging');
});

test('drag feedback exposes the source and insertion side while preserving stable material identity and sequence', () => {
  const tree = render({ index: 2, onDragStart() {}, dragging: true, dropPosition: 'before' });
  assert.equal(tree.props['data-material-id'], asset.assetId);
  assert.equal(tree.props['data-dragging'], true);
  assert.equal(tree.props['data-drop-position'], 'before');
  const order = elements(tree, item => item.props.className === 'mixcut-material-order');
  assert.equal(order.length, 1);
  assert.equal(text(order[0]), '03');
  assert.equal(order[0].props['aria-hidden'], 'true');
  assert.equal(selectButton(tree).props['aria-description'], '第 3 段视频');
  assert.equal(elements(tree, item => item.props.className === 'mixcut-material-grip').length, 0);
  assert.equal(render({ onDragStart() {}, dropPosition: 'after' }).props['data-drop-position'], 'after');
  assert.equal(render({ onDragStart() {}, dropPosition: 'invalid' }).props['data-drop-position'], undefined);
  assert.equal(render({ dragging: true, dropPosition: 'after' }).props['data-dragging'], false);
  assert.equal(render({ dragging: true, dropPosition: 'after' }).props['data-drop-position'], undefined);
});

test('Alt and horizontal arrow keys reorder without selecting the card or moving focus', () => {
  const moved = [];
  let prevented = 0, selected = 0;
  const tree = render({ onMove: delta => moved.push(delta), onSelect: () => { selected++; }, reorderHintId: 'reorder-help' });
  const button = selectButton(tree);
  assert.equal(button.props['aria-keyshortcuts'], 'Alt+ArrowLeft Alt+ArrowRight');
  for (const key of ['ArrowLeft', 'ArrowRight']) button.props.onKeyDown({ key, altKey: true, preventDefault() { prevented++; } });
  assert.deepEqual(moved, [-1, 1]);
  assert.equal(prevented, 2);
  assert.equal(selected, 0);
  for (const event of [{ key: 'ArrowLeft' }, { key: 'ArrowUp', altKey: true }, { key: 'ArrowRight', altKey: true, metaKey: true },
    { key: 'ArrowLeft', altKey: true, ctrlKey: true }, { key: 'ArrowLeft', altKey: true, shiftKey: true }]) {
    button.props.onKeyDown({ ...event, preventDefault() { throw Error('unrelated keyboard action should retain its default'); } });
  }
  assert.deepEqual(moved, [-1, 1]);
});

test('read-only or busy cards disable reordering and never expose left-side playback', () => {
  for (const constraints of [{ draggableDisabled: true }, { disabled: true }]) {
    const moved = [];
    const tree = render({ ...constraints, dragging: true, dropPosition: 'before', onMove: delta => moved.push(delta), reorderHintId: 'reorder-help',
      onDragStart() {}, onDragOver() {}, onDrop() {}, onDragEnd() {} });
    assert.equal(tree.props.draggable, false);
    assert.equal(tree.props['data-dragging'], false);
    assert.equal(tree.props['data-drop-position'], undefined);
    assert.equal(elements(tree, item => item.props.className === 'mixcut-material-grip').length, 0);
    for (const name of ['onDragStart', 'onDragOver', 'onDrop', 'onDragEnd']) assert.equal(tree.props[name], undefined);
    const button = selectButton(tree);
    assert.equal(button.props['aria-keyshortcuts'], undefined);
    assert.equal(button.props['aria-describedby'], undefined);
    button.props.onKeyDown({ key: 'ArrowLeft', altKey: true, preventDefault() { throw Error('disabled reordering must not intercept keys'); } });
    assert.deepEqual(moved, []);
    assert.equal(playButton(tree), undefined);
    assert.equal(Boolean(button.props.disabled), Boolean(constraints.disabled), 'disabling reordering alone does not disable selection');
  }
});

test('left material thumbnails are still frames without playback controls or autoplay', () => {
  const tree = render({ onRemove() {} });
  const thumbnail = elements(tree, item => item.type === 'video')[0];
  assert.equal(thumbnail.props.autoPlay, undefined);
  assert.equal(thumbnail.props.controls, undefined);
  assert.equal(thumbnail.props.loop, undefined);
  assert.equal(playButton(tree), undefined);
  let paused = 0;
  thumbnail.props.onPlay({ currentTarget: { pause() { paused++; } } });
  assert.equal(paused, 1, 'a media-key or programmatic play is stopped on the left');
  const media = { paused: true, currentTime: 0, duration: 24 };
  thumbnail.props.onLoadedMetadata({ currentTarget: media });
  assert.equal(media.currentTime, .1);
  assert.equal(elements(tree, item => item.props.className === 'oral-asset-remove').length, 1);
});

const previewProps = () => ({
  shots: [{ shotId: 'one', duration: 5, subtitle: '开头字幕' }, { shotId: 'two', duration: 6, narration: '中段旁白' }],
  materials: [{ shotId: 'one', assetId: 'a', src: 'assets/a.mp4', duration: 24 },
    { shotId: 'two', assetId: 'b', src: 'assets/b.mp4', duration: 24 }],
  activeShotId: 'one', presentation: { titles: ['标题'], notes: { left: '左备注', right: '右备注' } }, templateId: 'default',
});
const previewVideo = page => elements(page.tree, item => item.type === 'video')[0];
const previewButton = (page, className) => elements(page.tree, item => item.type === 'button' && item.props.className === className)[0];

test('the right preview automatically plays the selected clip muted and loops that clip without advancing', () => {
  const changes = [], props = { ...previewProps(), onActiveShotChange: id => changes.push(id) };
  const page = shallow(MixcutSequencePreview, props);
  const video = previewVideo(page), media = video.ref.current;
  assert.equal(video.props.autoPlay, true);
  assert.equal(video.props.muted, true);
  assert.equal(video.props.playsInline, true);
  assert.equal(video.props.loop, true);
  assert.equal(video.props.controls, undefined);
  assert.equal(media.playCalls, 1);
  assert.equal(media.currentTime, 0);
  assert.equal(media.muted, true);
  media.currentTime = 5;
  video.props.onTimeUpdate({ currentTarget: media });
  assert.equal(media.currentTime, 0);
  assert.equal(video.props.onEnded, undefined);
  assert.deepEqual(changes, []);
  assert.match(text(page.tree), /标题开头字幕左备注右备注/u);
  assert.equal(elements(page.tree, item => ['mixcut-preview-transport', 'mixcut-preview-timeline', 'mixcut-preview-hint'].includes(item.props.className)).length, 0);
  page.unmount();
});

test('switching the right preview source resets time and sound while retaining pause and mute controls', async () => {
  const props = previewProps(), page = shallow(MixcutSequencePreview, props);
  previewButton(page, 'mixcut-preview-mute').props.onClick(); page.render();
  assert.equal(previewVideo(page).props.muted, false);
  await previewButton(page, 'mixcut-sequence-play').props.onClick(); page.render();
  assert.equal(previewVideo(page).ref.current.paused, true);
  await previewButton(page, 'mixcut-sequence-play').props.onClick(); page.render();
  assert.equal(previewVideo(page).ref.current.paused, false);
  previewVideo(page).ref.current.currentTime = 3;
  const previousCalls = previewVideo(page).ref.current.playCalls;
  page.render({ ...props, activeShotId: 'two' });
  const selected = previewVideo(page);
  assert.equal(selected.props.src, 'assets/b.mp4');
  assert.equal(selected.props.muted, true);
  assert.equal(selected.ref.current.muted, true);
  assert.equal(selected.ref.current.currentTime, 0);
  assert.equal(selected.ref.current.playCalls, previousCalls + 1);
  assert.equal(previewButton(page, 'mixcut-preview-mute').props['aria-label'], '开启视频原声');
  assert.equal(elements(page.tree, item => item.props['aria-label'] === '全屏效果预览').length, 1);
  page.unmount();
});

test('blocked autoplay shows a recoverable right-side message and a play action', async () => {
  const playback = { error: Error('autoplay blocked') }, page = shallow(MixcutSequencePreview, previewProps(), playback);
  await Promise.resolve(); page.render();
  assert.match(text(page.tree), /自动预览暂不可用，点击播放重试。/u);
  playback.error = null;
  await previewButton(page, 'mixcut-sequence-play').props.onClick(); page.render();
  assert.equal(previewVideo(page).ref.current.paused, false);
  assert.equal(text(page.tree).includes('自动预览暂不可用'), false);
  page.unmount();
});

test('preview captions advance with playback, preserve the full narration and reset for another clip', () => {
  const props = previewProps();
  const narration = '旗舰大六座的吸引力，全新智己LS9有明确答案：驾驶者拥有灵活、轻快、精准的驾驶感受，乘坐的家人能享受大车的舒适空间。';
  props.shots[0] = { ...props.shots[0], narration };
  const page = shallow(MixcutSequencePreview, props);
  const caption = () => text(elements(page.tree, item => item.props['aria-label'] === '当前旁白字幕')[0]);
  const beginning = caption();
  assert.ok(beginning.includes('旗舰大六座'));
  assert.ok(!beginning.includes('乘坐的家人'));
  previewVideo(page).props.onTimeUpdate({ currentTarget:{ currentTime:4.9 } }); page.render();
  assert.ok(caption().includes('乘坐的家人'));
  assert.notEqual(caption(), beginning);
  assert.ok(caption().split('\n').length <= 2);
  assert.equal(props.shots[0].narration, narration);
  page.render({ ...props, activeShotId:'two' });
  assert.equal(caption(), '中段旁白');
  page.render(props);
  assert.equal(caption(), beginning);
  assert.equal(elements(page.tree, item => item.props.className === 'mixcut-preview-frame').length, 1);
  page.unmount();
});
