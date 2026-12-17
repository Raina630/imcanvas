import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBrowserUrl, browserNodeDimensions } from './im-canvas-browser-node.js';
import { nodeSize, defaultNodeDimensions } from './im-canvas-human-nodes.js';
import { connectedAssets } from './im-canvas-connected-assets.js';

test('browser destinations reject executable URLs, invalid values and URL credentials', () => {
  for (const value of ['', 'example.com', 'javascript:alert(1)', 'data:text/html,test', 'file:///tmp/page.html',
    'https://user:secret@example.com/', 'https://example.com:bad', null]) {
    assert.ok(validateBrowserUrl(value).error, String(value));
    assert.equal(validateBrowserUrl(value).canEmbed, false);
  }
});

test('HTTP remains available through a new window on an HTTPS canvas', () => {
  const result = validateBrowserUrl(' http://example.com/tool?a=1#editor ', 'https:');
  assert.equal(result.url, 'http://example.com/tool?a=1#editor');
  assert.equal(result.error, '');
  assert.equal(result.canEmbed, false);
  assert.match(result.notice, /新窗口/u);
  assert.equal(validateBrowserUrl('http://localhost:4173/tool', 'http:').canEmbed, true);
  assert.equal(validateBrowserUrl('https://example.com/tool', 'https:').canEmbed, true);
});

test('browser dimensions survive serialization and support resizing to a usable minimum', () => {
  const created = { kind: '浏览器', ...defaultNodeDimensions('浏览器'), browser: { url: 'https://example.com/' } };
  assert.deepEqual(nodeSize(created), { width: 960, height: 640 });
  const restored = JSON.parse(JSON.stringify({ ...created, width: 620, height: 420 }));
  assert.deepEqual(nodeSize(restored), { width: 620, height: 420 });
  assert.deepEqual(nodeSize({ ...created, width: 1, height: 1 }), { width: 480, height: 320 });
  assert.deepEqual(browserNodeDimensions({ width: NaN, height: Infinity }), { width: 960, height: 640 });
});

test('legacy edges involving browser nodes cannot provide generation references', () => {
  const nodes = [{ id: 'browser', kind: '浏览器', content: '网页配置', browser: { url: 'https://example.com/' } },
    { id: 'text', kind: '文本', content: '已确认脚本' }, { id: 'image', kind: '图片' }];
  assert.deepEqual(connectedAssets(nodes, [{ from: 'browser', to: 'image' }], 'image'), []);
  assert.deepEqual(connectedAssets(nodes, [{ from: 'text', to: 'browser' }], 'browser'), []);
  assert.equal(connectedAssets(nodes, [{ from: 'text', to: 'image' }], 'image')[0].text, '已确认脚本');
});
