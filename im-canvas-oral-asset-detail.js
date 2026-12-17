import { DIGITAL_HUMANS, ORAL_VOICES } from './im-canvas-production-assets.js';
import { oralBrollCatalog } from './im-canvas-oral-broll-catalog.js';

const publicSources = new Set(['public', 'public-person', 'public-group', 'demo']);

function libraryItem(asset, catalog) {
  const ref = asset.libraryRef || asset.ref;
  const matches = item => item.id === (ref?.id || asset.id) && (!ref?.projectId || item.projectId === ref.projectId);
  return catalog.find(item => matches(item) && (!ref?.source || item.source === ref.source))
    || catalog.find(item => matches(item) && item.src === asset.src);
}

/** Resolve live library metadata while keeping the production task's bound media. */
export function oralAssetDetailConfig({ kind, asset, catalog = [], people = [], voiceId }, detail) {
  const item = libraryItem(asset, catalog) || (kind === 'broll' ? libraryItem(asset, oralBrollCatalog()) : undefined);
  const file = { ...item, ...asset, type: kind === 'human' ? 'person' : kind === 'broll' ? 'video' : 'image' };
  if (kind === 'human') {
    const human = DIGITAL_HUMANS.find(person => person.id === asset.id || person.name === asset.name);
    const person = people.find(person => person.id === item?.id || person.id === asset.id)
      || people.find(person => person.name === asset.name) || item || {};
    const portrait = asset.src || person.preview || person.photos?.half || human?.avatar;
    const voice = ORAL_VOICES.find(voice => voice.id === voiceId) || ORAL_VOICES.find(voice => voice.id === human?.voiceId);
    return {
      header: '公共素材 / 数字人', title: file.name, type: 'person',
      file: { ...person, ...file, src: portrait, preview: portrait,
        photos: { ...person.photos, half: portrait,
          views: person.photos?.views || person.views || human?.views || (human && 'assets/digital-humans/three-views/' + human.name + '.png') },
        voiceSrc: person.voiceSrc || voice?.src },
      description: file.description || person.description || human?.positioning || '',
      rows: [['性别', person.gender], ['年龄', person.age], ['创建时间', detail.date(person.createdAt)], ['素材格式', human?.views ? 'PNG / PNG / MP3' : 'JPG / JPG / MP3']],
    };
  }
  const source = asset.libraryRef?.source || asset.ref?.source || item?.source;
  const publicAsset = publicSources.has(source) || item?.sourceGroup === 'public';
  const category = item?.category || item?.folderLabel?.split(' / ')[0] || '通用';
  return {
    header: publicAsset ? '公共素材 / ' + category.replace(/素材$/u, '') : '画布素材',
    title: file.name.replace(/\.[^.]+$/u, ''), type: file.type, file,
    description: file.description,
    rows: [['素材格式', detail.format(file)],
      ['素材尺寸', file.width && file.height ? file.width + '×' + file.height : file.dimensions || '—'],
      ['文件大小', detail.size(file.size || file.blob?.size)], ['创建时间', detail.date(file.createdAt || file.added)]],
    onDimensions: (width, height, rows) => { rows.children[1].querySelector('dd').textContent = width + '×' + height; },
  };
}
