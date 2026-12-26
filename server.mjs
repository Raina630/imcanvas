import { createServer } from 'node:http';
import { open, realpath } from 'node:fs/promises';
import { extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { build } from 'esbuild';
import { createFeishuRoutes } from './feishu-http.mjs';
import { batchImageConfigured, generateBatchReferenceImage } from './night-batch-image.mjs';
import { openNightBatches } from './night-batches.mjs';
import { openProductionJobs } from './production-jobs.mjs';
import { createProductionRoutes } from './production-http.mjs';
import { localBatchUsage } from './admin-usage-api.mjs';

const root = await realpath(fileURLToPath(new URL('.', import.meta.url)));
await build({
  entryPoints: ['im-canvas-editor.jsx', 'im-canvas-home-account.jsx', 'im-canvas-creation-preview.mjs'].map(name => resolve(root, name)),
  bundle: true,
  minify: true,
  charset: 'utf8',
  outdir: root,
});

const basePath = '/IM_Canvas';
const matrixPath = '/IM_Matrix';
const matrixRoot = resolve(root, 'IM_Matrix');
const batches = await openNightBatches({ root: resolve(process.env.IM_CANVAS_BATCH_DIR || resolve(root, '.data/night-batches')) });
const productionJobs = await openProductionJobs({ root:resolve(process.env.IM_CANVAS_PRODUCTION_DIR || resolve(root, '.data/production-jobs')) });
const handleFeishu = createFeishuRoutes({ productionApi:createProductionRoutes({ jobs:productionJobs, serveFile }), batchApi: async (req, res, path, query, owner, body) => {
  const [, , , id, action, ...extra] = path.split('/');
  let result;
  if (extra.length) return reply(res, 404, 'Not found');
  if (id === 'usage' && !action && owner.startsWith('local.') && req.method === 'GET') result = { tasks: await localBatchUsage(owner) };
  else if (id === 'capabilities' && !action && req.method === 'GET') result = { boardMode: batchImageConfigured() ? 'ai' : 'reference' };
  else if (id === 'generate-asset' && !action && req.method === 'POST') result = await generateBatchReferenceImage(await body());
  else if (!id && req.method === 'GET') result = batches.list(owner, query.get('project'));
  else if (!id && req.method === 'POST') result = await batches.create(owner, await body());
  else if (id === 'failure-example' && !action && req.method === 'POST') result = await batches.loadFailureExample(owner,(await body())?.project);
  else if (id === 'examples' && !action && req.method === 'POST') result = await batches.loadExamples(owner, (await body())?.project);
  else if (id && !action && req.method === 'GET') result = batches.detail(owner, id);
  else if (action === 'edit' && req.method === 'POST') result = await batches.edit(owner, id, await body());
  else if (action === 'approve' && req.method === 'POST') result = await batches.approve(owner, id, (await body()).runAt);
  else if (action === 'retry' && req.method === 'POST') { await body(); result = await batches.retry(owner, id); }
  else if (action === 'cancel' && req.method === 'POST') { await body(); result = await batches.cancel(owner, id); }
  else if (action === 'delete' && req.method === 'POST') { await body(); result = await batches.remove(owner, id); }
  else if (id && action && ['GET', 'HEAD'].includes(req.method)) {
    const file = batches.media(owner, id, action);
    return serveFile(req, res, file, types[extname(file)]);
  } else return reply(res, 405, 'Method not allowed');
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(result));
} });
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.avif': 'image/avif',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.ogg': 'audio/ogg', '.woff': 'font/woff', '.woff2': 'font/woff2'
};

function publicType(name) {
  const parts = name.split('/');
  if (parts.some(part => !part || part.startsWith('.'))) return;
  const ext = extname(name).toLowerCase();
  if (parts.length === 1) {
    if (!['.html', '.js', '.css'].includes(ext) && !name.endsWith('.LICENSE.txt')) return;
  } else if (parts[0] !== 'assets' || ['.html', '.js', '.css', '.txt'].includes(ext)) return;
  return types[ext];
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || size === 0) return;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end || start >= size) return;
  return { start, end };
}

function reply(res, code, text, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(text);
}

async function serveMatrix(req, res, pathname) {
  if (!['GET', 'HEAD'].includes(req.method)) return reply(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  const relativePath = pathname.slice(matrixPath.length).replace(/^\/+/, '') || 'index.html';
  if (!relativePath || relativePath.split('/').some(part => !part || part === '.' || part === '..' || part.startsWith('.'))) return reply(res, 404, 'Not found');
  const type = types[extname(relativePath).toLowerCase()];
  if (!type) return reply(res, 404, 'Not found');
  try {
    const sourcePath = relativePath === 'standalone.html' ? resolve(matrixRoot, 'standalone.html.gz') : resolve(matrixRoot, relativePath);
    const actual = await realpath(sourcePath);
    const normalizedRoot = matrixRoot.endsWith(sep) ? matrixRoot : matrixRoot + sep;
    if (actual !== matrixRoot && !actual.startsWith(normalizedRoot)) return reply(res, 404, 'Not found');
    const headers = relativePath === 'standalone.html' ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : undefined;
    return await serveFile(req, res, actual, type, headers);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'ELOOP', 'ENAMETOOLONG'].includes(error.code)) return reply(res, 404, 'Not found');
    return reply(res, 500, 'Unable to read file');
  }
}

async function serve(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  let pathname;
  try { pathname = decodeURIComponent(req.url.split('?')[0]); }
  catch { return reply(res, 400, 'Invalid URL'); }
  if (!pathname.startsWith('/') || /[\\\0]/.test(pathname)) return reply(res, 400, 'Invalid path');
  if (pathname === matrixPath) return reply(res, 302, '', { Location: matrixPath + '/' });
  if (pathname.startsWith(matrixPath + '/')) return serveMatrix(req, res, pathname);
  if (pathname === '/' || pathname === basePath) {
    const queryStart = req.url.indexOf('?');
    const query = queryStart < 0 ? '' : req.url.slice(queryStart);
    return reply(res, 302, '', { Location: basePath + '/' + query });
  }
  if (pathname.startsWith(basePath + '/')) pathname = pathname.slice(basePath.length);
  const queryStart = req.url.indexOf('?');
  const query = new URLSearchParams(queryStart < 0 ? '' : req.url.slice(queryStart + 1));
  if (await handleFeishu(req, res, pathname, query)) return;
  if (!['GET', 'HEAD'].includes(req.method)) return reply(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  const type = publicType(name);
  if (!type) return reply(res, 404, 'Not found');

  try {
    const actual = await realpath(resolve(root, name));
    const realName = relative(root, actual).split(sep).join('/');
    if (publicType(realName) !== type) return reply(res, 404, 'Not found');
    return await serveFile(req, res, actual, type);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'ELOOP', 'ENAMETOOLONG'].includes(error.code)) return reply(res, 404, 'Not found');
    reply(res, 500, 'Unable to read file');
  }
}

async function serveFile(req, res, path, type, extraHeaders = {}) {
  let file;
  try {
    file = await open(path, 'r');
    const stat = await file.stat();
    if (!stat.isFile()) return reply(res, 404, 'Not found');
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': res.getHeader('Cache-Control') || 'no-cache', ...extraHeaders };
    let range;
    if (req.headers.range) {
      range = byteRange(req.headers.range, stat.size);
      if (!range) return reply(res, 416, 'Range not satisfiable', { 'Content-Range': 'bytes */' + stat.size });
      headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + stat.size;
    }
    headers['Content-Length'] = range ? range.end - range.start + 1 : stat.size;
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD' || !stat.size) return res.end();
    await pipeline(file.createReadStream(range), res);
  } catch (error) {
    if (res.destroyed) return;
    if (res.headersSent) return res.destroy();
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'ELOOP', 'ENAMETOOLONG'].includes(error.code)) return reply(res, 404, 'Not found');
    console.error(error.message);
    reply(res, 500, 'Unable to read file');
  } finally {
    await file?.close();
  }
}

const host = process.env.IM_CANVAS_HOST || '0.0.0.0';
const port = Number(process.env.IM_CANVAS_PORT || process.env.PORT || 4175);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('IM_CANVAS_PORT 必须是 0 到 65535 之间的整数');
const server = createServer(serve);
server.on('error', error => {
  console.error('IM 画布启动失败：' + error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  const worker = setInterval(() => batches.tick().catch(error => console.error('跑批处理失败', error.message)), 750);
  worker.unref();
  const productionWorker = setInterval(() => productionJobs.tick().catch(error => console.error('成片处理失败', error.message)), 100);
  productionWorker.unref();
  server.once('close', () => clearInterval(productionWorker));
  server.once('close', () => clearInterval(worker));
  const hostname = host.includes(':') ? '[' + host + ']' : host;
  console.log('IM 画布 http://' + hostname + ':' + server.address().port + basePath + '/');
});
