import test from 'node:test';
import assert from 'node:assert/strict';
import { filterAssetMentions, filterMentionFacets, mentionFacetOptions, indexPublicMentionCatalog, resolveMentionDirectoryPath } from './im-canvas-asset-directory.js';

test('browsing uses stable paths, includes empty folders and keeps 本级素材 addressable', () => {
  const direct = { id: 'direct-asset', name: '宣传片', type: 'video' };
  const catalog = indexPublicMentionCatalog([{
    id: 'brand', name: '品牌', children: [
      { id: 'ls8', name: '车型 / LS8', samples: [direct], children: [
        { id: 'ls8-direct', name: '本级素材', samples: [direct] },
        { id: 'ls8-origin', name: '实拍', samples: [{ id: 'photo', name: '主视觉', type: 'image' }] },
        { id: 'ls8-empty', name: '待补充' }
      ] },
      { id: 'ls9', name: '车型 / LS9', children: [{ id: 'ls9-origin', name: '实拍' }] }
    ]
  }]);
  assert.deepEqual(catalog.directories[0].children[0].children.at(-1), { id: 'ls8-empty', name: '待补充', children: [] });
  const browse = (folderIds, type = '') => filterAssetMentions(catalog.items, { sourceGroup: 'public', folderIds, type }).map(item => item.id);
  assert.deepEqual(browse(['brand', 'ls8']), ['direct-asset', 'photo']);
  assert.deepEqual(browse(['brand', 'ls8', 'ls8-direct']), ['direct-asset']);
  assert.deepEqual(browse(['brand', 'ls8-origin']), []);
  assert.deepEqual(browse(['brand', 'ls8'], 'image'), ['photo']);
  assert.deepEqual(browse(['brand', 'ls9', 'ls9-origin']), []);
  const current = ['brand', 'ls8', 'ls8-origin'];
  assert.equal(resolveMentionDirectoryPath(catalog.directories, current), current);
  assert.deepEqual(resolveMentionDirectoryPath(catalog.directories, ['brand', 'ls9', 'deleted']), ['brand', 'ls9']);
  assert.deepEqual(resolveMentionDirectoryPath(catalog.directories, ['deleted']), []);
});

test('keyword search covers the selected source and type independently of the last browsed folder', () => {
  const items = [
    { source: 'project', id: 'upload', type: 'text', name: '宣传脚本', folderIds: ['project:p1'] },
    { source: 'sample', id: 'sample', type: 'video', name: '宣传片', folderIds: ['shared-samples'] },
    { source: 'public', id: 'clip', type: 'video', name: '宣传片', keywords: ['城市夜景'], aiTags: ['街拍'] },
    { source: 'public-person', id: 'person', type: 'person', name: '宣传主播' },
    { source: 'personal-person', id: 'copy', type: 'person', name: '宣传主播' }
  ];
  const ids = filters => filterAssetMentions(items, filters).map(item => item.id);
  assert.deepEqual(ids({ sourceGroup: 'mine', folderIds: ['project:p1'], query: '宣传', type: 'video' }), ['sample']);
  assert.deepEqual(ids({ sourceGroup: 'public', query: '宣传', type: 'person' }), ['person']);
  assert.deepEqual(ids({ sourceGroup: 'public', query: '城市夜景 街拍', type: 'video' }), ['clip']);
  assert.deepEqual(ids({ sourceGroup: 'mine', query: '宣传', type: 'person' }), ['copy']);
  assert.deepEqual(ids({ sourceGroup: 'mine', folderIds: ['project:p1'], query: '  ' }), ['upload']);
});

test('canvas scope also applies during keyword search with matching asset names', () => {
  const script = { source: 'project', type: 'text', name: '宣传脚本' };
  const first = { ...script, projectId: 'first', id: 'a' };
  const second = { ...script, projectId: 'second', id: 'b' };
  const assets = [first, second, { source: 'sample', type: 'video', name: '宣传短片', id: 'sample' }];
  for (const query of ['', '宣传']) {
    assert.deepEqual(filterAssetMentions(assets, { projectId: 'first', query }), [first]);
    assert.deepEqual(filterAssetMentions(assets, { projectId: 'empty', query }), []);
    assert.deepEqual(filterAssetMentions(assets, { projectId: '', query, type: 'text' }), [first, second]);
  }
});


test('public facets combine with source, category and keyword filters and can be reset', () => {
  const items = [
    { id: 'ls8', source: 'public', name: '外观.jpg', type: 'image', folderIds: ['vehicle'], modelYear: 'LS8 2026', productAttributes: { productPoint: '外观' }, marketingStage: '上市', scene: '城市' },
    { id: 'ls9', source: 'public', name: '座舱.mp4', type: 'video', folderIds: ['vehicle'], modelYear: 'LS9 2026', productAttributes: { productPoint: '内饰' }, marketingStage: '上市' },
    { id: 'general', source: 'public', name: '城市.jpg', type: 'image', folderIds: ['general'] },
    { id: 'mine', source: 'project', name: '外观.jpg', type: 'image', modelYear: 'LS8 2026' },
  ];
  const vehicle = filterAssetMentions(items, { sourceGroup: 'public', folderIds: ['vehicle'] });
  assert.deepEqual(filterMentionFacets(vehicle, { model: ['LS8 2026'], point: ['外观', '内饰'], stage: ['上市'] }).map(item => item.id), ['ls8']);
  assert.deepEqual(filterMentionFacets(vehicle, { model: ['LS9 2026'], format: ['图片'] }), []);
  assert.deepEqual(filterMentionFacets(vehicle, {}), vehicle);
  assert.deepEqual(mentionFacetOptions(vehicle, 'model'), ['LS8 2026', 'LS9 2026']);
  assert.deepEqual(mentionFacetOptions(vehicle, 'partner'), []);
});

test('image groups remain available in the image type filter', () => {
  const group = { id: 'group', source: 'public-group', type: 'group', name: '外观参考组' };
  assert.deepEqual(filterAssetMentions([group], { sourceGroup: 'public', type: 'image' }), [group]);
});
