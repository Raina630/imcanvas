// Server-only client for a single enterprise's Feishu custom application.
const api = 'https://open.feishu.cn/open-apis';
const contactQuery = { user_id_type: 'open_id', department_id_type: 'open_department_id' };
const ttl = 5 * 60 * 1000;

export function failure(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

export function feishuConfig(env = process.env) {
  const appId = env.IM_CANVAS_FEISHU_APP_ID?.trim();
  const secret = env.IM_CANVAS_FEISHU_APP_SECRET?.trim();
  const redirect = env.IM_CANVAS_FEISHU_REDIRECT_URI?.trim();
  const tenantKey = env.IM_CANVAS_FEISHU_TENANT_KEY?.trim();
  if (!appId && !secret && !redirect && !tenantKey) return null;
  if (!appId || !secret || !redirect) throw Error('飞书配置不完整，需要 IM_CANVAS_FEISHU_APP_ID、IM_CANVAS_FEISHU_APP_SECRET 和 IM_CANVAS_FEISHU_REDIRECT_URI。');
  const url = new URL(redirect);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && loopback))
      || url.pathname !== '/IM_Canvas/auth/feishu/callback' || url.search || url.hash || url.username || url.password) {
    throw Error('飞书回调必须是 HTTPS 地址（本机可用 HTTP），路径为 /IM_Canvas/auth/feishu/callback。');
  }
  return { appId, secret, redirect, tenantKey };
}

export function createFeishuClient(config, { fetchImpl = globalThis.fetch, now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  let credential;
  let issuing;
  let snapshot;
  let syncing;
  const body = values => ({ method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(values) });

  async function request(url, options = {}, retry = true) {
    const message = '飞书请求失败，请检查网络和飞书应用权限后重试。';
    for (let attempt = 0; ; attempt++) {
      let result;
      try {
        result = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(15000), redirect: 'error' });
      } catch {
        if (retry && attempt < 2) { await sleep(200 * (2 ** attempt)); continue; }
        throw failure(503, message);
      }
      if (retry && attempt < 2 && (result.status === 429 || result.status >= 500)) {
        const seconds = Number(result.headers.get('retry-after') || result.headers.get('x-ogw-ratelimit-reset'));
        if (seconds > 5) throw failure(503, '飞书接口限流，请稍后重试。');
        await result.body?.cancel();
        await sleep(seconds > 0 ? seconds * 1000 : 250 * (2 ** attempt));
        continue;
      }
      let data;
      try { data = await result.json(); } catch { throw failure(502, message); }
      if (result.ok && data && !data.error && (data.code == null || Number(data.code) === 0)) return data;
      // Relay only a numeric provider code, never provider text or request credentials.
      const code = Number(data?.code);
      const error = failure(502, Number.isInteger(code) ? message + '（' + code + '）' : message);
      error.providerCode = code;
      error.providerStatus = result.status;
      throw error;
    }
  }

  async function tenantToken() {
    if (credential?.expires > now()) return credential.token;
    if (!issuing) issuing = request('https://accounts.feishu.cn/oauth/v3/token', body({
      grant_type: 'client_credentials', client_id: config.appId, client_secret: config.secret,
    })).then(data => {
      const lifetime = Number(data.expires_in);
      if (!data.access_token || !(lifetime > 0)) throw failure(502, '无法取得飞书应用凭证。');
      credential = { token: data.access_token, expires: now() + (lifetime - Math.min(90, lifetime / 10)) * 1000 };
      return credential.token;
    }).finally(() => { issuing = undefined; });
    return issuing;
  }

  async function contact(route, params = {}) {
    const url = new URL(api + '/contact/v3/' + route);
    url.search = new URLSearchParams(params);
    for (let attempt = 0; ; attempt++) {
      const token = await tenantToken();
      try {
        const data = await request(url, { headers: { Authorization: 'Bearer ' + token } });
        if (!data.data) throw failure(502, '飞书通讯录响应缺少数据。');
        return data.data;
      } catch (error) {
        if (attempt || !(error.providerStatus === 401 || [99991663, 99991664, 99991668, 99991671].includes(error.providerCode))) throw error;
        if (credential?.token === token) credential = undefined;
      }
    }
  }

  async function pages(route, params, collect) {
    const seen = new Set();
    let token;
    do {
      const data = await contact(route, { ...params, page_size: '50', ...(token ? { page_token: token } : {}) });
      collect(data);
      if (!data.has_more) break;
      token = data.page_token;
      if (!token || seen.has(token)) throw failure(502, '飞书通讯录分页响应无效，请重试。');
      seen.add(token);
    } while (true);
  }

  async function loadDirectory() {
    const departments = new Map();
    const members = new Map();
    const rootIds = new Set();
    const userIds = new Set();
    const groupIds = new Set();
    function recordDepartment(dept) {
      if (!dept?.open_department_id || dept.status?.is_deleted) return;
      departments.set(dept.open_department_id, {
        id: dept.open_department_id, name: dept.name || dept.i18n_name?.zh_cn || dept.open_department_id,
        parentId: dept.parent_department_id || null,
      });
    }
    function recordMember(user, parent) {
      const status = user?.status;
      if (!user?.open_id || status?.is_frozen || status?.is_resigned || status?.is_exited || status?.is_activated === false) return;
      const prev = members.get(user.open_id);
      const affiliations = [...(prev?.departmentIds || []), ...(user.department_ids || []), ...(parent ? [parent] : [])];
      members.set(user.open_id, { id: user.open_id, name: user.name || user.en_name || user.open_id,
        account: user.user_id || user.employee_no || user.enterprise_email || user.email || '',
        avatar: user.avatar?.avatar_72 || user.avatar?.avatar_240 || '',
        email: user.email || '', mobile: user.mobile || '', departmentIds: [...new Set(affiliations)] });
    }
    let allEmployees = false;
    try {
      const data = await contact('departments/0', contactQuery);
      allEmployees = true;
      recordDepartment({ ...data.department, open_department_id: '0', parent_department_id: null, name: data.department?.name || '全公司' });
      rootIds.add('0');
    } catch (error) {
      // A restricted application may not query department 0. Start at the granted roots instead.
      if (error.providerStatus !== 403 && ![40004, 40014, 41050, 43007].includes(error.providerCode)) throw error;
    }
    if (!allEmployees) {
      await pages('scopes', contactQuery, data => {
        for (const id of data.department_ids || []) rootIds.add(id);
        for (const id of data.user_ids || []) userIds.add(id);
        for (const id of data.group_ids || []) groupIds.add(id);
      });
      for (const group of groupIds) {
        for (const [type, idType, ids] of [['department', 'open_department_id', rootIds], ['user', 'open_id', userIds]]) {
          await pages('group/' + encodeURIComponent(group) + '/member/simplelist', { member_type: type, member_id_type: idType }, data => {
            for (const member of data.memberlist || []) if (member.member_id) ids.add(member.member_id);
          });
        }
      }
    }
    for (const id of rootIds) {
      if (!departments.has(id)) recordDepartment((await contact('departments/' + encodeURIComponent(id), contactQuery)).department);
      await pages('departments/' + encodeURIComponent(id) + '/children', { ...contactQuery, fetch_child: 'true' }, data => {
        for (const child of data.items || []) recordDepartment(child);
      });
    }
    for (const dept of departments.values()) {
      if (!departments.has(dept.parentId) || dept.parentId === dept.id) dept.parentId = null;
      await pages('users/find_by_department', { ...contactQuery, department_id: dept.id }, data => {
        for (const user of data.items || []) recordMember(user, dept.id);
      });
    }
    for (const id of userIds) {
      if (!members.has(id)) recordMember((await contact('users/' + encodeURIComponent(id), contactQuery)).user);
    }
    for (const member of members.values()) member.departmentIds = member.departmentIds.filter(id => departments.has(id));
    return { departments: [...departments.values()], members: [...members.values()], source: 'feishu', syncedAt: new Date(now()).toISOString() };
  }

  return {
    async authenticate(code, verifier) {
      const token = await request(api + '/authen/v2/oauth/token', body({ grant_type: 'authorization_code', code, code_verifier: verifier,
        redirect_uri: config.redirect, client_id: config.appId, client_secret: config.secret }), false);
      if (!token.access_token) throw failure(401, '飞书授权已失效，请重新登录。');
      const response = await request(api + '/authen/v1/user_info', { headers: { Authorization: 'Bearer ' + token.access_token } });
      const user = response.data;
      if (!user?.open_id || !user.tenant_key || (config.tenantKey && user.tenant_key !== config.tenantKey)) throw failure(403, '此账号不在应用的飞书租户范围内。');
      return { id: user.open_id, name: user.name || '', avatar: user.avatar_thumb || user.avatar_url || '' };
    },
    async directory(force = false, { includeContacts = false } = {}) {
      if (force || !snapshot || Date.parse(snapshot.basic.syncedAt) + ttl <= now()) {
        if (!syncing) syncing = loadDirectory().then(full => {
          const members = full.members.map(({ id, name, avatar, departmentIds }) => ({ id, name, avatar, departmentIds }));
          snapshot = { full, basic:{ ...full, members } };
        }).finally(() => { syncing = undefined; });
        await syncing;
      }
      return includeContacts ? snapshot.full : snapshot.basic;
    },
  };
}
