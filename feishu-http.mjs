import { createHash, randomBytes } from 'node:crypto';
import { createFeishuClient, failure, feishuConfig } from './feishu-client.mjs';
import { effectivePermissions, getPolicy, savePolicy } from './permission-store.mjs';
import { handleUsageApi } from './admin-usage-api.mjs';
import { handleOperationsApi } from './admin-operations.mjs';
import { handleCanvasShare } from './canvas-share-api.mjs';
import { localShareDirectory } from './canvas-share-directory.mjs';
import { handleRecoveryApi } from './canvas-recovery-api.mjs';

const base = '/IM_Canvas';
const loginUrl = base + '/auth/feishu/login';
const logoutUrl = base + '/auth/feishu/logout';
const sessionKey = 'im_canvas_session';
const stateKey = 'im_canvas_signin';
const random = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('base64url');
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(value => value.trim().split('=')));
const json = (res, status, value) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
};
const redirect = (res, where) => { res.writeHead(302, { Location: where }); res.end(); };

async function readJSON(req, subject = '权限配置', limitMiB = 1) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw failure(415, '请发送 JSON 格式的' + subject + '。');
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limitMiB * 1024 * 1024) throw failure(413, subject + '超过 ' + limitMiB + ' MiB，请缩小后提交。');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw failure(400, subject + ' JSON 格式错误。'); }
}

export function createFeishuRoutes({ config = feishuConfig(), client = config && createFeishuClient(config), now = Date.now, batchApi, productionApi } = {}) {
  const pending = new Map();
  const sessions = new Map();
  const origin = config && new URL(config.redirect).origin;
  const cookieFlags = '; Path=' + base + '/; HttpOnly; SameSite=Lax' + (origin?.startsWith('https://') ? '; Secure' : '');
  const cookie = (name, value, age) => name + '=' + value + '; Max-Age=' + age + cookieFlags;
  function put(table, key, data, duration, limit) {
    if (table.size >= limit) {
      for (const [id, entry] of table) if (entry.expiry <= now()) table.delete(id);
      if (table.size >= limit) throw failure(503, '当前登录请求较多，请稍后重试。');
    }
    table.set(key, { ...data, expiry: now() + duration * 1000 });
  }
  function lookup(table, key) {
    const entry = table.get(key);
    if (entry && entry.expiry > now()) return entry;
    table.delete(key);
    return null;
  }
  function safeReturn(raw) {
    if (!raw) return base + '/';
    try {
      const url = new URL(raw, origin);
      if (url.origin === origin && [base + '/', base + '/index.html', base + '/im-canvas-editor.html'].includes(url.pathname)) {
        return url.pathname + url.search + url.hash;
      }
    } catch { /* Return to the workspace if a link is malformed. */ }
    return base + '/';
  }
  function profileFor(identity, directory, policy) {
    const member = directory.members.find(item => item.id === identity.id);
    if (!member) throw failure(403, '此账号不在应用可用的飞书通讯录范围内。');
    if (policy?.disabledMembers?.includes(identity.id) || policy?.removedMembers?.includes(identity.id)) throw failure(403, '此账号已停止访问，请联系工作区管理员。');
    const departments = new Map(directory.departments.map(item => [item.id, item.name]));
    return { ...member, name: member.name || identity.name, avatar: member.avatar || identity.avatar,
      department: member.departmentIds.map(id => departments.get(id)).filter(Boolean).join('、') };
  }

  return async function handle(req, res, path, query) {
    const api = path.startsWith('/api/');
    const auth = path.startsWith('/auth/feishu/');
    const editor = path === '/im-canvas-editor.html';
    if (!(api || auth || (config && editor))) return false;
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Vary', 'Cookie');
    try {
      const method = (wanted) => {
        if (req.method !== wanted) { res.setHeader('Allow', wanted); throw failure(405, '请求方法不正确。'); }
      };
      const sameOrigin = () => { if (req.headers.origin !== origin) throw failure(403, '来源不匹配，请从 IM 画布发起操作。'); };
      const publicSession = { mode: config ? 'feishu' : 'local', authenticated: false, profile: null, effectivePermissions: [],
        ...(config ? { loginUrl, logoutUrl } : {}) };
      const batch = batchApi && (path === '/api/night-batches' || path.startsWith('/api/night-batches/'));
      const runBatch = async owner => {
        const hasScripts = path === '/api/night-batches' || path.endsWith('/edit');
        await batchApi(req, res, path, query, owner, () => readJSON(req, '跑批请求', hasScripts ? 32 : 1));
        return true;
      };
      const production = productionApi && (path === '/api/production-jobs' || path.startsWith('/api/production-jobs/'));
      const runProduction = async owner => {
        await productionApi(req, res, path, query, owner, () => readJSON(req, '口播任务请求', 32));
        return true;
      };
      const share = path === '/api/canvas-shares' || path.startsWith('/api/canvas-shares/');
      const runShare = async (profile, directory, policy, namespace) => {
        const body = () => readJSON(req, '画布分享请求', 8);
        const data = await handleCanvasShare({ req, res, path, query, profile, directory, policy, namespace, body });
        if (!res.headersSent) json(res, 200, data);
        return true;
      };
      if (!config) {
        if (share || path === '/api/session') {
          if (!['GET', 'HEAD'].includes(req.method) && (!req.headers.origin || new URL(req.headers.origin).host !== req.headers.host)) {
            throw failure(403, '请从当前画布发起分享操作。');
          }
          let key = cookies(req).im_share_workspace;
          if (!/^[A-Za-z0-9_-]{43}$/.test(key || '')) {
            key = random();
            res.setHeader('Set-Cookie', cookie('im_share_workspace', key, 31536000));
          }
          if (share) {
            const directory = localShareDirectory();
            const user = directory.members.find(m => m.id === 'hmy');
            return await runShare({ ...user, id: 'local.' + digest(key), department: '体验创新' }, directory, {}, 'local');
          }
        }
        if (production) {
          if (!['GET', 'HEAD'].includes(req.method) && (!req.headers.origin || new URL(req.headers.origin).host !== req.headers.host)) {
            throw failure(403, '请从当前画布提交口播任务。');
          }
          let key = cookies(req).im_production_workspace;
          if (!/^[A-Za-z0-9_-]{43}$/.test(key || '')) {
            key = random();
            res.setHeader('Set-Cookie', 'im_production_workspace=' + key + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000');
          }
          return await runProduction('local.' + digest(key));
        }
        if (batch) {
          if (req.method === 'POST' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
            throw failure(403, '请从当前画布提交跑批任务。');
          }
          let key = cookies(req).im_batch_workspace;
          if (!/^[A-Za-z0-9_-]{43}$/.test(key || '')) {
            key = random();
            res.setHeader('Set-Cookie', 'im_batch_workspace=' + key + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000');
          }
          return await runBatch('local.' + digest(key));
        }
        if (path !== '/api/session') throw failure(404, '当前为本地模式。');
        method('GET'); json(res, 200, publicSession); return true;
      }

      const jar = cookies(req);
      if (path === '/auth/feishu/login') {
        method('GET');
        const state = random(), verifier = random(), browser = random();
        put(pending, state, { verifier, browser, returnTo: safeReturn(query.get('returnTo')) }, 600, 10000);
        res.setHeader('Set-Cookie', cookie(stateKey, browser, 600));
        const to = new URL('https://accounts.feishu.cn/open-apis/authen/v1/authorize');
        to.search = new URLSearchParams({ client_id: config.appId, response_type: 'code', redirect_uri: config.redirect, state,
          code_challenge: digest(verifier), code_challenge_method: 'S256', ...(config.tenantKey ? { target_tenant: config.tenantKey } : {}) });
        redirect(res, to.href);
        return true;
      }

      if (path === '/auth/feishu/callback') {
        method('GET');
        const state = query.get('state');
        const entry = lookup(pending, state);
        if (!entry || !jar[stateKey] || entry.browser !== jar[stateKey]) throw failure(400, '飞书登录请求已失效，请重新登录。');
        pending.delete(state);
        res.setHeader('Set-Cookie', cookie(stateKey, '', 0));
        if (query.has('error') || !query.get('code')) throw failure(401, '未完成飞书授权，请重新登录。');
        const identity = await client.authenticate(query.get('code'), entry.verifier);
        profileFor(identity, await client.directory(), await getPolicy());
        const token = random();
        if (jar[sessionKey]) sessions.delete(digest(jar[sessionKey]));
        put(sessions, digest(token), { identity }, 8 * 60 * 60, 50000);
        res.setHeader('Set-Cookie', [cookie(stateKey, '', 0), cookie(sessionKey, token, 8 * 60 * 60)]);
        redirect(res, entry.returnTo);
        return true;
      }
      if (path === '/auth/feishu/logout') {
        method('POST'); sameOrigin();
        if (jar[sessionKey]) sessions.delete(digest(jar[sessionKey]));
        res.setHeader('Set-Cookie', cookie(sessionKey, '', 0));
        json(res, 200, { ok: true }); return true;
      }
      const session = jar[sessionKey] && lookup(sessions, digest(jar[sessionKey]));
      if (!session) {
        if (editor) redirect(res, loginUrl + '?' + new URLSearchParams({ returnTo: base + path + (query.toString() ? '?' + query : '') }));
        else if (path === '/api/session') { method('GET'); json(res, 200, publicSession); }
        else throw failure(401, '请先使用飞书登录。');
        return true;
      }

      const directory = await client.directory();
      const policy = await getPolicy();
      const profile = profileFor(session.identity, directory, policy);
      if (editor) return false;
      const permissions = effectivePermissions(profile, directory, policy);
      if (path === '/api/session') {
        method('GET'); json(res, 200, { ...publicSession, authenticated: true, profile, effectivePermissions: permissions }); return true;
      }
      const can = action => permissions.includes('admin.access') || permissions.includes(action);
      const requireAny = (...actions) => {
        if (!actions.some(can)) throw failure(403, '当前账号没有权限执行此操作。');
      };
      if (share) {
        if (!['GET', 'HEAD'].includes(req.method)) sameOrigin();
        if (path === '/api/canvas-shares' && req.method === 'POST') requireAny('canvas.create');
        return await runShare(profile, directory, policy, 'feishu.' + config.appId);
      }
      if (production) {
        requireAny('canvas.create');
        if (!['GET', 'HEAD'].includes(req.method)) sameOrigin();
        return await runProduction('feishu.' + config.appId + '.' + profile.id);
      }
      if (batch) {
        requireAny('canvas.create');
        if (req.method === 'POST') sameOrigin();
        return await runBatch('feishu.' + profile.id);
      }
      const handler = path.startsWith('/api/operations/') ? handleOperationsApi :
        path.startsWith('/api/recovery/') ? handleRecoveryApi : path.startsWith('/api/usage/') ? handleUsageApi : null;
      if (handler) {
        if (!['GET', 'HEAD'].includes(req.method)) sameOrigin();
        const limit = path === '/api/recovery/save' ? 8 : path === '/api/operations/feedback' ? 7 : 1;
        const body = () => readJSON(req, '请求数据', limit);
        const data = await handler({path, query, method:req.method, profile, directory, policy, can, requireAny, body});
        json(res, 200, data);
        return true;
      }
      if (path === '/api/directory') {
        method('GET'); requireAny('account.manage','permissions.manage','usage.view');
        json(res, 200, await client.directory(false, { includeContacts:true }));
      } else if (path === '/api/directory/sync') {
        method('POST'); sameOrigin();
        requireAny('account.manage','permissions.manage');
        const fresh = await client.directory(true, { includeContacts:true });
        const freshPolicy = await getPolicy();
        const freshProfile = profileFor(session.identity, fresh, freshPolicy);
        const freshPermissions = effectivePermissions(freshProfile, fresh, freshPolicy);
        if (!freshPermissions.some(action => ['admin.access','account.manage','permissions.manage'].includes(action))) throw failure(403, '当前账号没有权限同步通讯录。');
        json(res, 200, fresh);
      } else if (path === '/api/policy' && req.method === 'GET') {
        requireAny('account.manage','permissions.manage','usage.view');
        json(res, 200, policy);
      } else if (path === '/api/policy') {
        method('PUT'); sameOrigin();
        const input = await readJSON(req);
        const permission = input.permission || 'permissions.manage';
        requireAny(permission);
        json(res, 200, await savePolicy(input, directory, profile, permission));
      } else throw failure(404, '接口不存在。');
    } catch (error) {
      const status = error.statusCode || 500;
      const message = error.statusCode ? error.message : '服务暂时不可用，请稍后重试。';
      if (auth && req.method === 'GET') {
        const escaped = message.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
        res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>飞书登录 · IM 画布</title><main><p>' + escaped + '</p><a href="' + loginUrl + '">重新登录</a> · <a href="' + base + '/">返回 IM 画布</a></main></html>');
      } else json(res, status, { error: message, message });
    }
    return true;
  };
}
