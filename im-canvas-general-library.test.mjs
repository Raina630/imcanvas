import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import vm from 'node:vm';
import { generalReferenceRows, indexPublicMentionCatalog, publicAssetTabs } from './im-canvas-asset-directory.js';
import { assetMentionKey, referenceDetailFile, toAssetReference } from './im-canvas-asset-mentions.js';
import { imageSeriesLayout } from './im-canvas-image-series.js';
import { nodeBounds } from './im-canvas-human-nodes.js';

const window = { IMAssetDetail:{ format:file => file.name.split('.').pop().toUpperCase() } };
const code = await readFile(new URL('./im-canvas-library.js',import.meta.url),'utf8');
// Exercise the same private field definitions and legacy record projection as both UI mounts.
vm.runInNewContext(code.replace('window.IMLibrary = {', 'window.IMLibrary = { filterFields, publicRecords, defaultCatalog,'), { window, URL });
const { getCatalog, generalCards, generalDetail, filterFields, publicRecords, defaultCatalog } = window.IMLibrary;
const catalog = await getCatalog();
const files = indexPublicMentionCatalog(catalog.filter(folder => folder.category === 'vehicle')).items;
const browse = options => Array.from(generalCards(files,options));
const seriesId = 'public-ls8-exterior-details';

test('引用浮窗与公共素材使用相同的分类、默认顺序、系列封面和张数', () => {
  const items = indexPublicMentionCatalog(catalog).items;
  assert.deepEqual(publicAssetTabs(catalog).map(([, label]) => label), ['通用','创意','数字人']);
  for (const options of [{}, { query:'LS8外观细节' }, { facets:{ series:['LS9'] } }]) {
    const rows = Array.from(generalReferenceRows(items, options, generalCards));
    const cards = browse(options);
    assert.deepEqual(rows.map(row => row.cardTitle), cards.map(card => card.title));
    cards.forEach(({ id, images }, index) => {
      const row = rows[index];
      assert.equal(row.id, images ? 'group:' + id : id);
      if (!images) return;
      const reference = items.find(item => item.id === row.id);
      assert.equal(reference.coverSrc, images[0].src);
      assert.equal(reference.memberCount, images.length);
      assert.equal(row.memberCount, images.length);
      assert.deepEqual(Array.from(row.coverImages, file => file.id), Array.from(images.slice(0,3), file => file.id));
    });
  }
});

test('同名系列引用各自打开完整有序的图片，单张引用只打开自身', () => {
  const publicFiles = new Map(files.map(file => [file.id, file]));
  for (const { id, images } of browse().filter(card => card.images)) {
    const ref = toAssetReference(publicFiles.get('group:' + id));
    const file = referenceDetailFile(ref, { publicFiles, generalCards });
    assert.equal(file.detailSource, 'public');
    assert.equal(file.id, images[0].id);
    assert.deepEqual(Array.from(file.groupImages, image => image.id), Array.from(images, image => image.id));
    const single = referenceDetailFile(toAssetReference(images[1]), { publicFiles, generalCards });
    assert.equal(single.id, images[1].id);
    assert.equal(single.groupImages, undefined);
    assert.equal(referenceDetailFile({ ...ref, id:'group:missing' }, { publicFiles, generalCards }), null);
  }
});

test('同一素材按引用入口打开对应详情，画布文本使用原文件', () => {
  const image = browse().find(card => !card.images && card.file.type === 'image').file;
  const text = { source:'project', projectId:'p', id:'text', type:'text', name:'脚本', text:'完整脚本'.repeat(100) };
  const library = {
    publicFiles:new Map([[image.id, image]]), projects:[{ id:'p', title:'示例画布' }],
    projectFiles:[image,text].map(file => ({ ...file, key:assetMentionKey(file), canvasIds:['p'] })),
  };
  const fromCanvas = toAssetReference({ ...image, sourceGroup:'mine' });
  assert.equal(referenceDetailFile(image, library, toAssetReference(image)).detailSource, 'public');
  const local = referenceDetailFile(image, library, fromCanvas);
  assert.equal(local.detailSource, 'project');
  assert.equal(local.detailCanvas, '示例画布');
  assert.equal(referenceDetailFile(toAssetReference(text), library).text, text.text);
});

test('系列图按预览顺序为每张图创建独立节点，避开已有节点并保留标题空间', () => {
  const area = { x:0, y:0, width:1000, height:700 };
  for (const { id, images } of browse().filter(card => card.images)) {
    const occupied = [{ x:400, y:300, width:200, height:180 }];
    const { nodes } = imageSeriesLayout(images, { id, area, occupied, creationSettings:{ aspectRatio:'16:9' } });
    assert.deepEqual(Array.from(nodes, node => node.media.id), Array.from(images, image => image.id));
    assert.equal(new Set(nodes.map(node => node.id)).size, images.length);
    for (const node of nodes) {
      const box = nodeBounds(node);
      assert.ok(occupied.every(other => box.x >= other.x + other.width || other.x >= box.x + box.width ||
        box.y >= other.y + other.height || other.y >= box.y + box.height));
      occupied.push(box);
    }
  }
});

test('通用列表仅统计可见卡片，保留同名系列和旧素材引用', async () => {
  const cards = browse();
  assert.equal(cards.length,30);
  assert.equal(browse({type:'image'}).length,8);
  assert.equal(browse({type:'video'}).length,22);
  assert.deepEqual(cards.filter(card => card.images).map(card => card.images.length).sort((a,b)=>a-b),[3,3,4,15]);
  assert.equal(new Set(cards.filter(card => card.title === 'LS8 外观拍摄参考').map(card => card.id)).size,2);
  const media = cards.flatMap(card => card.images || [card.file]);
  assert.equal(new Set(media.map(file => file.id)).size,51);
  for (const file of media) {
    assert.ok(['image','video'].includes(file.type));
    await access(new URL(file.src,import.meta.url));
    if (file.poster) await access(new URL(file.poster,import.meta.url));
  }
  assert.ok(files.some(item => item.type === 'text'));
  assert.equal(browse({type:'text'}).length,0);
  assert.ok(!cards.some(card => card.id === 'demo-ls8-drive-video'));
});

test('按使用次数排序仅显示次数，按创建时间排序仅显示时间', () => {
  assert.equal(browse()[0].id,seriesId);
  for (const sort of ['most','least','oldest','recent']) {
    const cards = browse({sort});
    const usage = sort === 'most' || sort === 'least';
    const values = cards.map(card => usage ? card.usage : card.time || (sort === 'oldest' ? Infinity : 0));
    const direction = sort === 'most' || sort === 'recent' ? -1 : 1;
    assert.deepEqual(values,values.slice().sort((a,b)=>direction*(a-b)));
    assert.ok(cards.every(card => card.time > 0 && card.usageSort === usage));
    assert.ok(cards.every(card => usage ? card.subtitle === '已使用 ' + card.usage + ' 次' : card.subtitle.endsWith(' 创建')));
  }
});

test('筛选保留完整系列，搜索可单列成员，未发布的图片不进入预览', () => {
  const group = browse()[0];
  const changed = files.map(file => file.id === group.images[2].id
    ? {...file,referenceFacets:{...file.referenceFacets,point:['测试匹配']}} : file);
  const matching = generalCards(changed,{facets:{point:['测试匹配'], series:['LS8']}});
  assert.equal(matching.length,1);
  assert.equal(matching[0].images.length,4);
  const limited = changed.map(file => file.id === group.images[1].id ? {...file,reviewStatus:'unpublished'} : file);
  assert.equal(generalCards(limited)[0].images.length,3);
  assert.equal(browse({query:'LS8外观细节'}).length,5);
  assert.equal(browse({facets:{date:['2026-12']}, type:'image'})[0].id,seriesId);
  assert.equal(browse({facets:{series:['LS9'],year:['2099']}}).length,0);
});

test('通用筛选对齐字段、媒体格式与部门，选中多车型后不重复显示或保留车型分类和年款', () => {
  const records = files.filter(item => item.generalInfo).map(item => item.referenceFacets);
  const fields = filterFields('vehicle', records, new Map());
  assert.deepEqual(Array.from(fields, field => field.label), [
    '创建年月','车系','车型分类','年款','车系颜色','产品点','用车场景','营销阶段',
    '素材类型','素材格式','合作联名','产出部门','素材尺寸'
  ]);
  const options = Object.fromEntries(fields.map(field => [field.key, Array.from(field.choices)]));
  assert.deepEqual(options.format, ['图片','视频','JPG','JPEG','PNG','WEBP','GIF','BMP','AVIF','TIF','TIFF','HEIC','HEIF','MP4','MOV','WEBM','MKV','AVI']);
  assert.deepEqual(options.department, ['ATL','Studio','抖音','小红书','矩阵内容','三垂','海外']);
  assert.ok(options.point.includes('外饰'));
  const multi = filterFields('vehicle', records, new Map([['series',['多车型']]]));
  assert.equal(multi.find(field => field.key === 'series').choices.filter(value => value === '多车型').length,1);
  assert.ok(!multi.some(field => ['model','year'].includes(field.key)));
  assert.equal(browse({facets:{format:['图片']}}).length,8);
  assert.equal(browse({facets:{format:['视频']}}).length,22);
  assert.equal(browse({facets:{format:['图片','视频']}}).length,30);
});

test('系列与单张信息各自独立，图片和视频不提供素材管理回调', () => {
  const series = browse()[0];
  const detail = generalDetail(series.file,series.images);
  assert.equal(detail.title,'LS8外观细节');
  assert.equal(detail.imageInfo(series.images[2]).title,'车侧与轮毂');
  assert.equal(detail.imageInfo(series.images[2]).rows.find(([name])=>name==='素材格式')[1],'JPG');
  for (const type of ['image','video']) {
    const { file } = browse({type}).find(card=>!card.images);
    const info = generalDetail(file);
    assert.deepEqual(Array.from(info.rows, ([key])=>key), [
      '车系','车型年款','车型分类','车系颜色','产品点','用车场景','营销阶段','素材类型',
      '素材格式','合作联名','产出部门','素材尺寸','生效日期','到期日期','创建日期'
    ]);
    assert.ok(!info.rows.some(([key])=> key === '内容描述'));
    for (const key of ['onRemove','editSeries','onRemoveGroup']) assert.equal(info[key],undefined);
  }
});

test('缺少创建时间的示例使用稳定时间，列表、年月筛选与详情一致', async () => {
  const refreshed = indexPublicMentionCatalog(await getCatalog()).items;
  for (const id of ['public-l6-motion-video','public-ls8-interior','public-ls8-motion-video']) {
    const file = files.find(item => item.id === id);
    assert.equal(file.createdAt,refreshed.find(item => item.id === id).createdAt);
    const card = browse({facets:{date:['2026-07']}}).find(item => item.id === id);
    const created = generalDetail(file).rows.find(([key]) => key === '创建日期')[1];
    assert.equal(created,card.subtitle.slice(0,10));
  }
});

test('单图与视频共用Web版车型与有效期字段，系列详情区分整组与单图', () => {
  const clip = files.find(item => item.id === 'public-ls9-shot-01');
  const fields = Object.fromEntries(generalDetail({...clip,effectiveAt:'2026-09',expiresAt:'2026-11'}).rows);
  assert.equal(fields['车系'],'LS9');
  assert.deepEqual(Array.from(fields['车型年款']),['2027']);
  assert.equal(fields['车型分类'],'增程');
  assert.equal(fields['生效日期'],'2026-09-01');
  assert.equal(fields['到期日期'],'2026-11-30');
  const {file,images} = browse()[0];
  const group = generalDetail(file, images);
  assert.deepEqual(Array.from(group.rows, ([key])=>key),['车系','车型年款','车型分类','产出部门','营销阶段','素材分类','生效日期','到期日期']);
  assert.deepEqual(Array.from(group.imageInfo(images[1]).rows, ([key])=>key),['车系颜色','产品点','用车场景','合作联名','素材尺寸','素材格式','创建时间']);
});

test('浏览器读取的旧年款数组按值识别，不覆盖人工设置的年款', () => {
  const stored = structuredClone(defaultCatalog);
  const second = stored.assets.find(item => item.id === 'public-ls9-shot-02');
  second.modelYear = ['2025'];
  const { assets } = publicRecords(stored);
  assert.equal(assets.find(item=>item.id==='public-ls9-shot-01').modelYear,'2027');
  assert.deepEqual(assets.find(item=>item.id==='public-ls9-shot-02').modelYear,['2025']);
  assert.deepEqual(stored.assets.find(item=>item.id==='public-ls9-shot-01').modelYear,['LS9']);
});
