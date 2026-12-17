const frameTemplates = [
  ['复古报纸', '1.jpg', 'jpg'],
  ['荧光网格', '3.jpg', 'jpg'],
  ['竞速黄黑', '5.jpg', 'jpg'],
  ['青绿科技', 'image (4).png', 'png'],
  ['橙色竞速', 'image (5).png', 'png'],
  ['荧光点阵', 'image (6).png', 'png'],
  ['金色笔触', 'image (8).png', 'png'],
  ['荧光光束', 'image (9).png', 'png'],
  ['蓝色电路', 'image (10).png', 'png'],
];
export const MIXCUT_TEMPLATES = Object.freeze(frameTemplates.map(([name, sourceName, extension], index) => Object.freeze({
  id: 'style-' + (index + 1), name, sourceName,
  thumb: `assets/mixcut-frame-templates/frame-${String(index + 1).padStart(2, '0')}.${extension}`,
  preview: `assets/mixcut-frame-templates/frame-${String(index + 1).padStart(2, '0')}.${extension}`,
  subtitleStyle: Object.freeze({ id: 'white-outline-bottom', name: '白字黑描边 · 底部安全区',
    fontFamily: 'sans-serif', color: '#ffffff', outlineColor: '#000000', position: 'bottom-safe' }),
  version: 2,
})));

export function uploadedMixcutTemplate(asset) {
  const src = asset?.src;
  if (asset?.kind !== 'mixcut-template' || !/^asset-[a-f0-9]{32}$/u.test(asset.id || '') ||
    src !== `/IM_Canvas/api/production-jobs/assets/${asset.id}/file.${src?.split('.').at(-1)}` ||
    !/\.(?:png|jpg|webp)$/u.test(src || '')) return;
  return { id:asset.id, kind:'mixcut-template', name:String(asset.name || '上传模板').slice(0,240), src,
    preview:src, thumb:src, version:1, subtitleStyle:{ ...MIXCUT_TEMPLATES[0].subtitleStyle } };
}

export function resolveMixcutTemplate(id, uploaded) {
  return MIXCUT_TEMPLATES.find(template => template.id === id) || (uploaded?.id === id ? uploadedMixcutTemplate(uploaded) : undefined);
}

