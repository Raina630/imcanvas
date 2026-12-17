import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFeishuClient, feishuConfig } from './feishu-client.mjs';

const temp = await mkdtemp(join(tmpdir(), 'im-canvas-auth-'));
process.env.IM_CANVAS_POLICY_FILE = join(temp, 'policy.json');
process.env.IM_CANVAS_FEISHU_ADMIN_IDS = 'ou_owner';
const { createFeishuRoutes } = await import('./feishu-http.mjs');
after(() => rm(temp, { recursive: true, force: true }));
const config = { appId: 'test-app', secret: 'mock-secret', redirect: 'https://canvas.example/IM_Canvas/auth/feishu/callback', tenantKey: 'test-tenant' };
const answer = (data, status = 200) => Response.json(data, { status });
const options = { sleep: async () => {} };

test('both scoped and whole-company directories use complete paged snapshots, renewable credentials and stable IDs', async () => {
  for (const restricted of [true, false]) {
    let grants = 0, rejected = false, throttled = false;
    let failOnce = false;
    const fetchImpl = async (raw, init) => {
      const url = new URL(raw), route = url.pathname, params = url.searchParams;
      if (route === '/oauth/v3/token') {
        assert.equal(JSON.parse(init.body).grant_type, 'client_credentials');
        return answer({ access_token: 'server-token-' + ++grants, expires_in: 7200 });
      }
      assert(init.headers.Authorization?.startsWith('Bearer server-token-'));
      if (!rejected) { rejected = true; return answer({ code: 99991663 }, 401); }
      if (!throttled) { throttled = true; return answer({ code: 99991400 }, 429); }
      const data = contents => answer({ code: 0, data: contents });
      const dept = (id, parent) => ({ open_department_id: id, parent_department_id: parent, name: id });
      const person = (id, departments) => ({ open_id: id, name: id, avatar: { avatar_72: 'avatar' }, department_ids: departments, mobile: 'omitted', email: 'omitted' });
      if (route.endsWith('/departments/0')) return restricted ? answer({ code: 40004 }, 403) : data({ department: dept('0', null) });
      if (route.endsWith('/scopes')) return data(params.has('page_token') ? { user_ids: ['ou_individual'], group_ids: ['grp'] } : { department_ids: ['od_parent'], has_more: true, page_token: 'next' });
      if (route.includes('/member/simplelist')) return data({ memberlist: params.get('member_type') === 'user' ? [{ member_id: 'ou_group' }] : [] });
      if (route.endsWith('/departments/od_parent')) return data({ department: dept('od_parent', '0') });
      if (route.endsWith('/children')) return data(params.has('page_token') ? { items: [dept('od_leaf', 'od_parent')] }
        : { items: [dept('od_parent','0')], has_more: true, page_token: 'departments2' });
      if (route.endsWith('/find_by_department')) {
        if (failOnce) return answer({ code: 99991672 }, 403);
        const id = params.get('department_id');
        return data(id === 'od_leaf' ? { items: [person('ou_shared', ['od_leaf'])] }
          : params.has('page_token') ? { items: [person('ou_existing', [id])] }
          : { items: [person('ou_shared',[id]), { ...person('ou_left',[id]), status: { is_resigned: true } }], has_more: true, page_token:'people2' });
      }
      if (route.includes('/users/ou_')) return data({ user: person(route.split('/').at(-1), ['hidden']) });
      assert.fail('Unexpected route: ' + route);
    };
    const client = createFeishuClient(config, { fetchImpl, ...options });
    const [data, same] = await Promise.all([client.directory(), client.directory()]);
    assert.equal(data, same);
    assert.equal(grants, 2);
    assert.equal(data.departments.find(d=>d.id==='od_leaf').parentId,'od_parent');
    assert.equal(data.departments.find(d=>d.id==='od_parent').parentId,restricted ? null : '0');
    assert(data.members.find(p=>p.id==='ou_shared').departmentIds.includes('od_parent'));
    assert(data.members.find(p=>p.id==='ou_shared').departmentIds.includes('od_leaf'));
    assert.equal(data.members.find(p=>p.id==='ou_left'),undefined);
    assert.equal(data.members.some(p=>p.id==='ou_group'),restricted);
    assert.equal(data.members.some(p=>p.id==='ou_individual'),restricted);
    assert(!JSON.stringify(data).includes('omitted'));
    const full = await client.directory(false, { includeContacts:true });
    assert.equal(full.members.find(member => member.id === 'ou_shared').mobile, 'omitted');
    assert.equal(await client.directory(), data);
    failOnce = true;
    await assert.rejects(client.directory(true));
    assert.equal(await client.directory(), data);
  }
});

test('user login exchanges a PKCE-bound code and validates Feishu tenant identity', async () => {
  const client = createFeishuClient(config, { fetchImpl: async (url, init) => {
    if (String(url).endsWith('/oauth/token')) {
      const values=JSON.parse(init.body);
      assert.deepEqual([values.grant_type,values.code_verifier,values.redirect_uri], ['authorization_code','verifier',config.redirect]);
      return answer({ code:0, access_token:'user-only-token' });
    }
    assert.equal(init.headers.Authorization,'Bearer user-only-token');
    return answer({ code:0,data:{open_id:'ou_owner',name:'Owner',tenant_key:'other-tenant'} });
  }});
  await assert.rejects(client.authenticate('code','verifier'), {statusCode:403});
  assert.throws(()=>feishuConfig({ IM_CANVAS_FEISHU_APP_ID:'id' }), /配置不完整/);
  assert.equal(feishuConfig({}),null);
});

test('session, directory and policy endpoints respect the browser, tenant, membership and admin boundary', async () => {
  const directory={ source:'feishu',syncedAt:new Date().toISOString(),departments:[{id:'od_a', name:'组',parentId:null}],
    members:['ou_owner','ou_reader'].map(id=>({id,name:id,avatar:'',departmentIds:['od_a']})) };
  let clock=Date.now(), verifier, authCount=0;
  const client={directory:async()=>directory,authenticate:async(code,v)=>{verifier=v;authCount++;return {id:code};}};
  const routes=createFeishuRoutes({config,client,now:()=>clock});
  const userCall=async (path, {method='GET',cookie='',origin,body,handler=routes}={})=>{
    const url=new URL(path,'https://canvas.example');
    const req=Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    Object.assign(req,{method,headers:{cookie,origin,'content-type':'application/json'}});
    const res={headers:{},setHeader(k,v){this.headers[k]=v;},writeHead(status,headers){this.status=status;Object.assign(this.headers,headers);},end(value){this.body=value;}};
    res.handled=await handler(req,res,url.pathname,url.searchParams);
    return res;
  };
  let r=await userCall('/api/session');
  assert.deepEqual([r.status,JSON.parse(r.body).authenticated],[200,false]);
  for (const route of ['/api/policy','/api/directory','/api/directory/sync']) assert.equal((await userCall(route)).status,401);
  r=await userCall('/im-canvas-editor.html?project=A%26B');
  assert.equal(r.status,302);
  const original=new URL(r.headers.Location,'https://canvas.example').searchParams.get('returnTo');
  assert.equal(original,'/IM_Canvas/im-canvas-editor.html?project=A%26B');

  async function signIn(id, returnTo, expectedPath) {
    const login=await userCall('/auth/feishu/login?'+new URLSearchParams({returnTo}));
    const authURL=new URL(login.headers.Location);
    const state=authURL.searchParams.get('state');
    const cookie=login.headers['Set-Cookie'].split(';')[0];
    assert.match(login.headers['Set-Cookie'],/HttpOnly; SameSite=Lax; Secure/);
    const callback='/auth/feishu/callback?'+new URLSearchParams({state,code:id});
    assert.equal((await userCall(callback)).status,400);
    const success=await userCall(callback,{cookie});
    assert.equal(success.headers.Location,expectedPath);
    assert.equal(createHash('sha256').update(verifier).digest('base64url'),authURL.searchParams.get('code_challenge'));
    assert.equal((await userCall(callback,{cookie})).status,400);
    return success.headers['Set-Cookie'][1].split(';')[0];
  }
  const reader=await signIn('ou_reader','https://other.example/','/IM_Canvas/');
  const owner=await signIn('ou_owner',original,original);
  assert.equal(authCount,2);
  const session=JSON.parse((await userCall('/api/session',{cookie:reader})).body);
  assert.equal(session.profile.department,'组');
  assert(!JSON.stringify(session).includes('ou_owner'));
  assert(!session.effectivePermissions.includes('admin.access'));
  assert.equal((await userCall('/api/directory',{cookie:reader})).status,403);
  assert.equal((await userCall('/api/policy',{cookie:reader})).status,403);
  assert.equal((await userCall('/api/directory',{cookie:owner})).status,200);
  assert.equal((await userCall('/im-canvas-editor.html',{cookie:reader})).handled,false);
  const policy=JSON.parse((await userCall('/api/policy',{cookie:owner})).body);
  const update={method:'PUT',cookie:owner,body:policy};
  assert.equal((await userCall('/api/policy',{...update,origin:'https://elsewhere.example'})).status,403);
  assert.equal((await userCall('/api/policy',{...update,origin:'https://canvas.example'})).status,200);
  assert.equal((await userCall('/api/policy',{...update,origin:'https://canvas.example'})).status,409);
  directory.members=directory.members.filter(p=>p.id!=='ou_reader');
  assert.equal((await userCall('/im-canvas-editor.html',{cookie:reader})).status,403);
  assert.equal((await userCall('/auth/feishu/logout',{method:'POST',cookie:owner,origin:'https://canvas.example'})).status,200);
  assert.equal((await userCall('/api/directory',{cookie:owner})).status,401);
  const later=await signIn('ou_owner','/IM_Canvas/','/IM_Canvas/');
  clock+=9*3600000;
  assert.equal((await userCall('/api/directory',{cookie:later})).status,401);
  const local=createFeishuRoutes({config:null});
  assert.equal((await userCall('/im-canvas-editor.html',{handler:local})).handled,false);
  assert.equal(JSON.parse((await userCall('/api/session',{handler:local})).body).mode,'local');
});
