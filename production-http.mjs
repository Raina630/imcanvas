import { setTimeout as wait } from 'node:timers/promises';
import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';
import { usesLS9Cover } from './production-providers.mjs';

const fail = (code, message) => Object.assign(Error(message), { statusCode:code });
const types = { '.jpg':'image/jpeg', '.png':'image/png', '.mp4':'video/mp4' };
const json = (res, result) => { res.writeHead(200, { 'Content-Type':'application/json; charset=utf-8' }); res.end(JSON.stringify(result)); };

/** Authentication and CSRF checks are supplied by createFeishuRoutes. */
export function createProductionRoutes({ jobs, serveFile }) {
  return async (req, res, path, query, owner, body) => {
    const [, , , id, action, name, ...extra] = path.split('/');
    if (extra.length) throw fail(404, '口播接口不存在。');
    let result;
    if (id === 'assets' && !action && req.method === 'POST') result = await jobs.upload(owner, await body());
    else if (id === 'assets' && action && name && ['GET', 'HEAD'].includes(req.method)) {
      const file = jobs.assetMedia(owner, action, name);
      const extension = name.slice(name.lastIndexOf('.'));
      const type = { '.jpg':'image/jpeg', '.png':'image/png', '.webp':'image/webp', '.mp4':'video/mp4', '.webm':'video/webm' }[extension];
      return serveFile(req, res, file, type);
    } else if (id === 'config' && !action && req.method === 'POST') {
      try { result = await jobs.sync(owner, await body()); }
      catch (error) {
        if (!error.conflict) throw error;
        res.writeHead(error.statusCode, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
        res.end(JSON.stringify({ message:error.message, conflict:error.conflict }));
        return;
      }
    }
    else if (id === 'mixcut-plan' && !action && req.method === 'POST') result = await jobs.mixcutPlan(owner, await body());
    else if (id === 'mixcut-plan' && action === 'replace' && !name && req.method === 'POST') result = await jobs.replaceMixcutMaterial(owner, await body());
    else if (!id && req.method === 'GET') result = { jobs:jobs.list(owner, query.get('project') || query.get('projectId'), query.get('kind') || 'oral') };
    else if (!id && req.method === 'POST') result = await jobs.create(owner, await body());
    else if (id && !action && req.method === 'GET') result = jobs.detail(owner, id);
    else if (id && action && !name && req.method === 'POST') {
      const input = await body();
      if (action === 'retry') result = await jobs.retry(owner, id, input.rowId);
      else if (action === 'regenerate') result = await jobs.regenerate(owner, id, input.rowId);
      else if (action === 'keyframes') result = await jobs.keyframes(owner, id, input.rowId);
      else if (action === 'notify') result = await jobs.notify(owner, id, input.rowId);
      else if (action === 'review') result = await jobs.review(owner, id, input);
      else if (action === 'cover') {
        const started = Date.now();
        result = await jobs.cover(owner, id, input.rowId, { regenerate: input.regenerate });
        const row = result.rows.find(item => item.id === input.rowId);
        // Simulate only the manual preset action, outside the queue's write lock.
        const remaining = DEMO_GENERATION_MS - (Date.now() - started);
        if (remaining > 0 && row?.cover?.mode === 'preset' && usesLS9Cover(row.result)) await wait(remaining);
      }
      else if (action === 'cover-delete') result = await jobs.deleteCover(owner, id, input.rowId);
      else if (action === 'download') {
        const archive = await jobs.download(owner, id, input);
        res.writeHead(200, { 'Content-Type':'application/zip',
          'Content-Disposition':'attachment; filename="' + archive.filename + '"', 'Cache-Control':'no-store' });
        await pipeline(Readable.from(productionZip(archive.entries)), res);
        return;
      }
      else throw fail(404, '口播操作不存在。');
    } else if (id && action && name && ['GET', 'HEAD'].includes(req.method)) {
      const file = jobs.media(owner, id, action, name);
      return serveFile(req, res, file, types[name.slice(name.lastIndexOf('.'))]);
    } else throw fail(405, '口播接口请求方法不正确。');
    json(res, result);
  };
}
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { productionZip } from './production-zip.mjs';

