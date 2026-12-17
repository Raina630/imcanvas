import test from 'node:test';
import assert from 'node:assert/strict';
import { GRAPHIC_PALETTES, applyGraphicPalette } from './im-canvas-graphic-palettes.js';
import { renderGraphicPage } from './im-canvas-graphic-render.js';

const luminance = color => [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16) / 255)
  .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);

test('all palette comparison labels, values and headers have readable contrast', () => {
  for (const palette of GRAPHIC_PALETTES) {
    for (const surface of [palette.surface, palette.surfaceAlt, palette.labelBackground]) {
      assert.ok(contrast(palette.text, surface) >= 4.5, palette.id + ' body');
    }
    assert.ok(contrast(palette.headerText, palette.headerBackground) >= 4.5, palette.id + ' header');
    assert.ok(contrast(palette.mutedText, palette.gradientEnd) >= 4.5, palette.id + ' caption');
  }
});

test('actual comparison drawing changes its background, header and body colors per suite while old output stays stable', async t => {
  let recorded;
  const context = {
    save() {}, restore() {}, scale() {}, drawImage() {},
    measureText: value => ({ width: Array.from(value).length * 12 }),
    fillRect() { recorded.fills.push(this.fillStyle); },
    fillText(value) { recorded.text.push([value, this.fillStyle]); },
    createLinearGradient() { return { addColorStop: (_offset, color) => recorded.gradient.push(color) }; },
    createRadialGradient() { return { addColorStop() {} }; },
  };
  const document = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const image = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    fonts: { ready: Promise.resolve() }, createElement: () => ({ getContext: () => context,
      toBlob(callback) { callback(new Blob(['rendered'], { type: 'image/png' })); } }),
  } });
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: class {
    naturalWidth = 200; naturalHeight = 120;
    set src(_value) { queueMicrotask(() => this.onload()); }
  } });
  t.after(() => {
    for (const [name, descriptor] of [['document', document], ['Image', image]]) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
  });
  const template = { width: 1080, height: 1440, background: '#fff', accent: '#000', textSlots: [] };
  const page = { order: 1, copy: { title: '金融优惠对比', comparisonModels: ['本品', '竞品'],
    comparisonRows: [{ dimension: '月供', values: ['1,667', '1,791'] }] },
    assets: ['product', 'competitor'].map(slotId => ({ slotId, status: 'matched', ref: { id: slotId }, src: 'data:image/png;base64,AA==' })) };
  for (const palette of GRAPHIC_PALETTES) {
    recorded = { fills: [], text: [], gradient: [] };
    const blob = await renderGraphicPage({ template: applyGraphicPalette(template, palette.id), page });
    assert.equal(blob.type, 'image/png');
    assert.equal(recorded.gradient[0], palette.background);
    assert.ok(recorded.fills.includes(palette.headerBackground));
    assert.ok(recorded.text.some(([value, color]) => value === '1,667' && color === palette.text));
    assert.ok(recorded.text.some(([value, color]) => value === '对比维度' && color === palette.headerText));
  }
  recorded = { fills: [], text: [], gradient: [] };
  await renderGraphicPage({ template, page });
  assert.deepEqual(recorded.gradient, ['#e3effc', '#e8eaf8', '#e5edf8']);
  assert.ok(recorded.fills.includes('#294c78'));
  assert.ok(recorded.text.some(([value, color]) => value === '1,667' && color === '#2c405c'));
});

test('mock posters match template title typography, keep equal columns, wrap long values and omit demo captions', async t => {
  const drawn = [], rectangles = [];
  const noop = () => {};
  const context = { save:noop, restore:noop, scale:noop, transform:noop, beginPath:noop, moveTo:noop, lineTo:noop,
    closePath:noop, fill:noop, stroke:noop, clip:noop, roundRect:noop, setLineDash:noop, drawImage:noop,
    createLinearGradient:() => ({ addColorStop:noop }),
    measureText(value) { const size=Number(this.font.match(/([\d.]+)px/)?.[1] || 24); return {width:Array.from(value).reduce((sum,char) => sum + size * (/[^\x00-\xff]/u.test(char) ? 1 : .6),0)}; },
    fillRect(x,y,width,height) { rectangles.push({x,y,width,height}); },
    fillText(value,x,y) { drawn.push({value,x,y,font:this.font}); },
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable:true, value:{ fonts:{ready:Promise.resolve()},
    createElement:() => ({ getContext:() => context, toBlob:callback => callback(new Blob(['mock'], {type:'image/png'})) }) } });
  t.after(() => { if (original) Object.defineProperty(globalThis,'document',original); else delete globalThis.document; });
  const monthly='前24期1,666.67元\n后36期1,832.50元';
  const dimensions=['金融方案','贷款金额','年化利率','年化费率','利息费用','月供','日供'];
  const page={ order:1, copy:{title:'SUV金融优惠对比', primaryTitle:'同样贷十万谁更划算', secondaryTitle:'四款热门车型优惠对比', comparisonModels:['智己LS8纯电','理想i6','小鹏 G9L','腾势N8'],
    comparisonRows:dimensions.map(dimension => ({dimension,values:[dimension==='月供'?monthly:'示例值','值二','值三','值四']}))},assets:[] };
  const template=applyGraphicPalette({width:1080,height:1920,imageSlots:[],textSlots:[]},'black-gold');
  await renderGraphicPage({template,page,mock:true});
  assert.ok(drawn.some(item => item.value==='同样贷十万谁更划算' && item.font.startsWith('italic 900')));
  assert.ok(drawn.some(item => item.value==='四款热门车型优惠对比' && item.font.startsWith('italic 800')));
  assert.ok(drawn.every(item => !/MOCK|演示|模拟/u.test(item.value)));
  const columns=rectangles.filter(rect => rect.y===528 && rect.height===1316);
  assert.equal(columns.length,5);
  assert.ok(columns.every(rect => rect.width===984/5));
  const monthlyTop=528+324+5*((1844-528-324)/7);
  assert.equal(drawn.filter(item => Math.abs(item.x-(48+984/5*1.5))<.01 && item.y>=monthlyTop && item.y<monthlyTop+(1844-528-324)/7)
    .map(item => item.value).join(''), monthly.replaceAll('\n',''));
});
