import { defaultNodeDimensions, freeCardPosition, nodeBounds } from './im-canvas-human-nodes.js';

// Reserve the whole grid as one rectangle so occupied space cannot break the series order.
export function imageSeriesLayout(images, { id, area, position, occupied, creationSettings, generationQuantity }) {
  const template = { kind:'图片', groupId:null, ...defaultNodeDimensions('图片'), creationSettings, generationQuantity };
  const box = nodeBounds({ ...template, x:0, y:0 });
  const dx = box.width + 40, dy = box.height + 40;
  const columns = Math.ceil(Math.sqrt(images.length));
  const width = columns * dx - 40, height = Math.ceil(images.length / columns) * dy - 40;
  const left = position ? position.x - width / 2 : area.x + Math.max(0, (area.width - width) / 2);
  const top = position ? position.y - height / 2 : area.y + Math.max(0, (area.height - height) / 2);
  const { x, y } = freeCardPosition(left, top, left + width, width, height, occupied);
  const nodes = images.map((image, index) => ({
    ...template, id:id + '-' + index, content:'公共素材：' + image.name,
    x:x + (index % columns) * dx, y:y + Math.floor(index / columns) * dy - box.y,
    media:{ source:'public', id:image.id, type:'image', name:image.name },
  }));
  return { nodes, bounds:{ x, y, width, height } };
}
