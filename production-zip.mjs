import { createReadStream } from 'node:fs';

const table = new Uint32Array(256);
for (let index = 0; index < 256; index++) {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  table[index] = value >>> 0;
}
const crcUpdate = (crc, data) => {
  for (const byte of data) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return crc >>> 0;
};

/** Streaming ZIP (stored entries): media bytes are never buffered as a whole batch. */
export async function* productionZip(entries) {
  let offset = 0;
  const directory = [];
  if (entries.length > 65535) throw Error('下载文件数量超限。');
  for (const entry of entries) {
    if (!entry.name || /(^|\/)\.\.(\/|$)|[\\\0]/u.test(entry.name) || entry.name.startsWith('/')) throw Error('下载文件名无效。');
    const name = Buffer.from(entry.name, 'utf8');
    const start = offset;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0808, 6); header.writeUInt16LE(33, 12);
    header.writeUInt16LE(name.length, 26);
    yield header; yield name; offset += header.length + name.length;
    let crc = 0xffffffff, size = 0;
    const source = entry.path ? createReadStream(entry.path) : [Buffer.from(entry.data || '')];
    for await (const value of source) {
      const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
      crc = crcUpdate(crc, chunk); size += chunk.length; offset += chunk.length;
      if (offset > 0xffffffff) throw Error('下载包超过 ZIP 支持大小。');
      yield chunk;
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0); descriptor.writeUInt32LE(crc, 4);
    descriptor.writeUInt32LE(size, 8); descriptor.writeUInt32LE(size, 12);
    yield descriptor; offset += descriptor.length;
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0808, 8); central.writeUInt16LE(33, 14);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(size, 20); central.writeUInt32LE(size, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE(start, 42);
    directory.push(central, name);
  }
  const centralStart = offset;
  for (const chunk of directory) { yield chunk; offset += chunk.length; }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(offset - centralStart, 12); end.writeUInt32LE(centralStart, 16);
  yield end;
}
