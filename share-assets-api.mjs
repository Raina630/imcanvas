import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { failure } from './feishu-client.mjs';
import { referencedUploads } from './im-canvas-share-refs.js';

const root = resolve(process.env.IM_CANVAS_SHARE_ASSETS_DIR || join(
  process.env.IM_CANVAS_SHARE_DIR || fileURLToPath(new URL('./.data/canvas-shares', import.meta.url)), 'assets'));
const limit = 128 * 1024 * 1024;

async function storeUpload(req, folder, target) {
  if (Number(req.headers['content-length']) > limit) throw failure(413, '单个共享附件不能超过 128 MiB。');
  const mime = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!/^(?:(?:image|audio|video)\/[a-z0-9.+-]+|text\/plain|application\/octet-stream)$/.test(mime)) {
    throw failure(415, '不支持此附件类型。');
  }
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const temp = await mkdtemp(join(folder, '.upload-'));
  try {
    const file = await open(join(temp, 'data'), 'wx', 0o600);
    try {
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > limit) throw failure(413, '单个共享附件不能超过 128 MiB。');
        await file.writeFile(chunk);
      }
    } finally { await file.close(); }
    await writeFile(join(temp, 'type'), mime, { mode: 0o600 });
    try { await rename(temp, target); }
    catch (error) { if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error; }
  } finally { await rm(temp, { recursive: true, force: true }); }
}

export async function handleShareAsset({ req, res, shareId, key, projectId, role, document }) {
  if (!['owner', 'manage', 'edit', 'read'].includes(role)) throw failure(403, '仅画布协作者可查看附件。');
  if (!['HEAD', 'GET', 'PUT'].includes(req.method)) throw failure(405, '请求方法不正确。');
  if (req.method === 'PUT' && role === 'read') throw failure(403, '当前画布为只读。');
  if (![shareId, key].every(id => /^[a-f0-9]{64}$/.test(id))) throw failure(404, '找不到画布附件。');
  const referenced = [...referencedUploads(projectId, document).keys()].some(ref =>
    createHash('sha256').update(ref).digest('hex') === key);
  if (!referenced) throw failure(404, '画布未引用此附件。');
  const folder = join(root, shareId);
  const target = join(folder, key);
  if (req.method === 'PUT') {
    await storeUpload(req, folder, target);
    res.writeHead(204);
    res.end();
    return;
  }
  let info, mime;
  try { [info, mime] = await Promise.all([stat(join(target, 'data')), readFile(join(target, 'type'), 'utf8')]); }
  catch (err) { if (err.code === 'ENOENT') throw failure(404, '未找到已上传的附件。'); throw err; }
  const headers = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'", 'Content-Disposition': 'attachment' };
  let range;
  if (req.headers.range) {
    const parts = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    const start = parts?.[1] ? Number(parts[1]) : Math.max(0, info.size - Number(parts?.[2]));
    const end = parts?.[1] && parts[2] ? Math.min(Number(parts[2]), info.size - 1) : info.size - 1;
    if (!parts || !Number.isSafeInteger(start) || start > end || info.size === 0) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + info.size }); res.end(); return;
    }
    range = { start, end };
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + info.size;
  }
  headers['Content-Length'] = range ? range.end - range.start + 1 : info.size;
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === 'HEAD' || !info.size) { res.end(); return; }
  try { await pipeline(createReadStream(join(target, 'data'), range), res); }
  catch (err) { if (!res.destroyed) res.destroy(err); }
}
