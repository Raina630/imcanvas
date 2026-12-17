// Store encoded PNGs unchanged, following the existing cover studio ZIP writer.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});
export const safeGraphicFilename = value => String(value || '图文任务').replace(/[\\/:*?"<>|\u0000-\u001f]/gu, '_').slice(0, 100).trim().replace(/[. ]+$/u, '') || '图文任务';
export async function createGraphicZip(entries) {
  if (entries.length > 65535) throw Error('导出文件数量超出 ZIP 限制，请分批导出。');
  const files = [], directory = []; let offset = 0, directorySize = 0;
  for (const entry of entries) {
    const name = new TextEncoder().encode(entry.name), data = new Uint8Array(await entry.blob.arrayBuffer());
    let crc = 0xffffffff;
    for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    const local = new Uint8Array(30 + name.length), central = new Uint8Array(46 + name.length);
    for (const [bytes, isCentral] of [[local, false], [central, true]]) {
      const view = new DataView(bytes.buffer), base = isCentral ? 6 : 4;
      view.setUint32(0, isCentral ? 0x02014b50 : 0x04034b50, true);
      if (isCentral) { view.setUint16(4, 20, true); view.setUint32(42, offset, true); }
      view.setUint16(base, 20, true); view.setUint16(base + 2, 0x0800, true);
      view.setUint32(base + 10, (crc ^ 0xffffffff) >>> 0, true);
      view.setUint32(base + 14, data.byteLength, true); view.setUint32(base + 18, data.byteLength, true);
      view.setUint16(base + 22, name.length, true); bytes.set(name, isCentral ? 46 : 30);
    }
    files.push(local, entry.blob); directory.push(central); offset += local.length + data.byteLength; directorySize += central.length;
    if (offset + directorySize > 0xffffffff) throw Error('导出文件包超过 ZIP 大小限制，请分批导出。');
  }
  const end = new Uint8Array(22), header = new DataView(end.buffer);
  header.setUint32(0, 0x06054b50, true); header.setUint16(8, entries.length, true); header.setUint16(10, entries.length, true);
  header.setUint32(12, directorySize, true); header.setUint32(16, offset, true);
  return new Blob([...files, ...directory, end], { type: 'application/zip' });
}
export function graphicExportEntries(manifest, blobs) {
  const entries = [];
  for (const set of manifest.sets) for (const page of set.pages) {
    const blob = blobs.get(page.version.ref.id);
    if (!blob) throw Error('第 ' + page.order + ' 页成图文件不可读取。');
    entries.push({ name: safeGraphicFilename(manifest.task.theme) + '/' + String(set.sequence).padStart(2, '0') + '-' + safeGraphicFilename(set.theme) + (set.paletteId ? '-' + safeGraphicFilename(set.paletteName || set.paletteId) : '') + '/'
      + (page.drawIndex !== undefined ? 'draw-' + String(page.drawIndex).padStart(2, '0') + '-' : '') + String(page.order).padStart(2, '0') + '.png', blob });
  }
  entries.push({ name: 'manifest.json', blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }) });
  return entries;
}
