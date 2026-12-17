import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Share2 } from 'lucide-react';

const roleNames = { owner: '所有者', manage: '可管理', edit: '可编辑', read: '可阅读' };
const assignableRoles = ['manage', 'edit', 'read'];
const canManage = share => share?.role === 'owner' || share?.role === 'manage';

async function shareRequest(id, resource, { method = 'GET', body, signal } = {}) {
  const url = new URL('api/canvas-shares/' + encodeURIComponent(id) + resource, document.baseURI);
  const response = await fetch(url, {
    method, credentials: 'same-origin', cache: 'no-store', signal,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || data.message || '操作失败，请重试。');
  return data;
}

const roleArrow = 'assets/project-editor/chevron-up.svg';

function Avatar({ member }) {
  const [failed, setFailed] = useState('');
  return <span className="im-share-avatar" aria-hidden="true">
    {member.avatar && failed !== member.avatar
      ? <img src={member.avatar} alt="" onError={() => setFailed(member.avatar)} />
      : Array.from(member.name || '成员')[0]}
  </span>;
}

function Member({ member }) {
  return <><Avatar member={member} /><span className="im-share-identity">
    <span>{member.name}</span>
    {member.department && <small title={member.department}>{member.department}</small>}
  </span></>;
}

function RoleMenu({ menu, actions, onChoose, dismiss }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const position = () => {
      const rect = menu.anchor.getBoundingClientRect();
      const top = rect.bottom + el.offsetHeight <= window.innerHeight - 8 ? rect.bottom : rect.top - el.offsetHeight;
      el.style.top = Math.max(8, top) + 'px';
      el.style.left = Math.max(8, Math.min(rect.right + (menu.person ? 7 : 0) - el.offsetWidth, innerWidth - el.offsetWidth - 8)) + 'px';
    };
    position();
    (el.querySelector('[aria-checked="true"]') || el.querySelector('button'))?.focus({preventScroll: true});
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => { window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true); };
  }, [menu]);
  return <div ref={ref} className="im-share-role-menu" role="menu" aria-label="协作权限" onKeyDown={e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss(); return; }
    const buttons = Array.from(ref.current.querySelectorAll('button'));
    const i = buttons.indexOf(document.activeElement);
    const index = {ArrowDown: (i + 1) % buttons.length, ArrowUp: (i - 1 + buttons.length) % buttons.length, Home: 0, End: buttons.length - 1}[e.key];
    if (index !== undefined) { e.preventDefault(); buttons[index].focus(); }
  }}>
    {actions.map((value, index) => <React.Fragment key={value}>
      {index === assignableRoles.length && <hr role="separator" />}
      <button type="button" role={assignableRoles.includes(value) ? 'menuitemradio' : 'menuitem'}
      aria-checked={assignableRoles.includes(value) ? value === menu.role : undefined} className={'im-share-choice is-' + value}
      onClick={() => onChoose(value)}><span>{value === 'remove' ? '移除' : value === 'owner' ? '设为所有者' : roleNames[value]}</span>
      {value === menu.role && <span className="im-share-selected"><img src="assets/view-tools/check.svg" alt="" /></span>}</button>
    </React.Fragment>)}
  </div>;
}

async function copyLink(text) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return; } catch { /* Try the selection clipboard on older embeds. */ }
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.style.cssText = 'position:fixed;left:-10000px;top:0';
  document.body.appendChild(field);
  const previous = document.activeElement;
  try {
    field.select();
    if (!document.execCommand('copy')) throw new Error('复制失败，请检查浏览器剪贴板权限。');
  } finally { field.remove(); previous?.focus({ preventScroll: true }); }
}

export function CanvasShare({ project, onNotify, onAccessChange, prepareShare }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const popupId = useId();
  return <>
    <button type="button" ref={trigger} className="canvas-account-icon-button im-share-trigger" aria-label="分享画布" title="分享画布"
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? popupId : undefined} onClick={() => setOpen(!open)}><Share2 size={18} aria-hidden="true" /></button>
    {open && createPortal(<SharePanel key={project.id} id={popupId} trigger={trigger} prepareShare={prepareShare} onAccessChange={onAccessChange}
      onNotify={onNotify} close={(focus = true) => { setOpen(false); if (focus) trigger.current?.focus({ preventScroll: true }); }} />, document.body)}
  </>;
}

function SharePanel({ id, trigger, prepareShare, close, onNotify, onAccessChange }) {
  const panel = useRef(null);
  const input = useRef(null);
  const prepare = useRef(prepareShare);
  const [share, setShare] = useState(null);
  const [reload, setReload] = useState(0);
  const [view, setView] = useState('home');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState(null);
  const [selected, setSelected] = useState([]);
  const [inviteRole, setInviteRole] = useState('read');
  const [menu, setMenu] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const locked = useRef(false);
  const [searchRetry, setSearchRetry] = useState(0);
  const members = share?.members || [];
  const updatingMembers = selected.some(person => person.grantedRole);
  const term = query.trim();
  const searching = view !== 'manage' && canManage(share) && Boolean(term);
  const currentSearch = search?.term === term ? search : null;

  useLayoutEffect(() => {
    const position = () => {
      const rect = trigger.current.getBoundingClientRect();
      const el = panel.current;
      el.style.left = Math.max(8, Math.min(rect.right - 7 - el.offsetWidth, innerWidth - el.offsetWidth - 8)) + 'px';
      el.style.top = rect.bottom + 12 + 'px';
      el.style.maxHeight = Math.max(80, innerHeight - rect.bottom - 20) + 'px';
    };
    position(); panel.current.focus({preventScroll: true});
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [trigger]);
  useEffect(() => {
    let active = true;
    setError('');
    Promise.resolve().then(() => prepare.current()).then(value => { if (active) setShare(value); })
      .catch(reason => { if (active) setError(reason.message || '暂时无法读取分享设置。'); });
    return () => { active = false; };
  }, [reload]);
  useEffect(() => {
    const outside = event => {
      if (!panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) close(false);
      else if (!event.target.closest('.im-share-role-menu, .im-share-role-trigger')) setMenu(null);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [close, trigger]);
  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await shareRequest(share.id, '/search?q=' + encodeURIComponent(term), { signal: controller.signal });
        if (!controller.signal.aborted) setSearch({ term, members: data.members });
      } catch (e) { if (!controller.signal.aborted) setSearch({ term, error: e.message || '搜索失败，请重试。' }); }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [searching, share?.id, term, searchRetry]);

  function go(to) {
    setView(to); setMenu(null); setConfirm(null); setError('');
    setSelected([]); setQuery(''); setInviteRole('read'); setSearch(null);
  }
  function toggleMember(person) {
    if (person.grantedRole === 'owner') return;
    if (!selected.length) setInviteRole(person.grantedRole || 'read');
    setSelected(old => old.some(p => p.id === person.id) ? old.filter(p => p.id !== person.id) : [...old, person]);
    setQuery(''); setSearch(null); input.current?.focus();
  }
  function roleButton(role, person) {
    return <button type="button" disabled={saving} className="im-share-role-trigger" aria-haspopup="menu" aria-expanded={!!menu && menu.person === person}
      aria-label={(person?.name || '邀请协作者') + '的权限，' + roleNames[role]} onClick={e => setMenu(menu?.anchor === e.currentTarget ? null : {role, person, anchor: e.currentTarget})}>
      {roleNames[role]}<img className="im-share-role-arrow" src={roleArrow} alt="" /></button>;
  }
  async function change(method, body, message) {
    if (locked.current) return;
    locked.current = true; setSaving(true); setError('');
    try {
      const updated = await shareRequest(share.id, '/members', { method, body });
      setShare(updated); onAccessChange?.(updated);
      if (method === 'POST') close(); else go('manage');
      onNotify(message);
    } catch (reason) { setError(reason.message || '暂时无法保存权限，请重试。'); }
    finally { locked.current = false; setSaving(false); }
  }
  function menuChoice(value) {
    const { person, anchor, role } = menu;
    setMenu(null); anchor.focus({preventScroll: true});
    if (!person) { setInviteRole(value); return; }
    if (value === 'owner' || value === 'remove') { setConfirm({person, action: value}); return; }
    if (value !== role) change('PATCH', {id: person.id, role: value}, '协作权限已更新');
  }
  async function copy() {
    const url = new URL('im-canvas-editor.html', document.baseURI);
    url.searchParams.set('share', share.id);
    try { await copyLink(url.href); onNotify('复制成功，仅本画布协作者可查看链接'); }
    catch (reason) { setError(reason.message || '复制失败，请重试。'); }
  }
  const back = () => go('home');
  const confirmTitle = confirm?.action === 'owner' ? '转移画布所有权' : '移除协作者';
  const title = confirm ? confirmTitle : view === 'manage' ? (share && !canManage(share) ? '查看协作者' : '管理协作者') : '分享画布';
  return <section className="im-share-panel" ref={panel} id={id} role="dialog" aria-label={title} tabIndex={-1}
    onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); if (confirm) setConfirm(null); else close(); } }}>
    <header className="im-share-header">{(view !== 'home') && <button type="button" className="im-share-icon" aria-label="返回" onClick={confirm ? () => setConfirm(null) : back}><img src="assets/canvas-sharing/back.svg" alt="" /></button>}
      <h2>{title}</h2><button type="button" className="im-share-icon im-share-close" aria-label="关闭分享浮窗" onClick={() => close()}><img src="assets/project-editor/close.svg" alt="" /></button></header>
    {error && <div className="im-share-error" role="alert">{error}{!share && <button type="button" onClick={() => setReload(n => n+1)}>重试</button>}</div>}
    {!share && !error && <p role="status" className="im-share-status">正在读取分享设置…</p>}
    {share && view !== 'manage' && <>
      <div className="im-share-main">
        <div className="im-share-section-row">
          <h3>{canManage(share) ? '邀请协作者' : '画布协作者'}</h3>
          <button type="button" className="im-share-members" aria-label="查看协作者列表" title={`${canManage(share) ? '管理' : '查看'}协作者（${members.length} 人）`} onClick={() => go('manage')}>
            <span className="im-share-stack">{members.slice(0,3).map(p => <Avatar key={p.id} member={p} />)}</span><img className="im-share-member-arrow" src={roleArrow} alt="" />
          </button>
        </div>
        {canManage(share) && <div className="im-share-input">
          <div className="im-share-input-values">
            {selected.map(p => <button type="button" className="im-share-chip" key={p.id} aria-label={'取消选择' + p.name} disabled={saving} onClick={() => toggleMember(p)}>
              <Avatar member={p}/><span className="im-share-chip-name">{p.name}</span><img src="assets/canvas-sharing/remove-chip.svg" alt="" />
            </button>)}
            <input ref={input} disabled={saving} aria-label="搜索飞书组织成员" aria-controls={searching ? id + '-matches' : undefined}
              placeholder={selected.length ? '' : '搜索用户名称'} value={query} onChange={e => {
                const next = e.target.value;
                if (next.trim() !== term) setSearch(null);
                setQuery(next);
              }} />
          </div>
          {selected.length > 0 && roleButton(inviteRole, null)}
        </div>}
      </div>
      {searching && <div id={id + '-matches'} className="im-share-results" aria-label="搜索结果" aria-busy={!currentSearch}>
        {!currentSearch ? <p className="im-share-status" role="status">正在搜索成员…</p>
          : currentSearch.error ? <p className="im-share-status" role="alert">{currentSearch.error} <button type="button" onClick={() => { setSearch(null); setSearchRetry(n => n + 1); }}>重试</button></p>
          : currentSearch.members.length ? currentSearch.members.map(p => {
            const details = <><Member member={p} />
              {p.grantedRole && <span className="im-share-granted">{p.grantedRole === 'owner' ? '所有者' : '已授予' + roleNames[p.grantedRole] + '权限'}</span>}
            </>;
            return p.grantedRole === 'owner' ? <div className="im-share-row" key={p.id}>{details}</div>
              : <button type="button" className="im-share-row im-share-option" key={p.id}
                aria-label={'选择' + p.name} aria-pressed={selected.some(s => s.id === p.id)}
                disabled={saving} onClick={() => toggleMember(p)}>{details}</button>;
          }) : <p className="im-share-status">未找到匹配的成员</p>}
      </div>}
      {selected.length > 0 ? <footer className="im-share-footer im-share-actions"><button type="button" className="im-share-secondary" onClick={back}>取消</button>
        <button type="button" className="im-share-primary" disabled={saving || !selected.length} onClick={() => change('POST', {ids: selected.map(p => p.id), role: inviteRole, updateExisting:updatingMembers}, updatingMembers ? '协作权限已更新' : '已添加协作者')}>{saving ? '保存中…' : '分享'}</button></footer>
      : !searching && <footer className="im-share-footer"><button type="button" className="im-share-copy" onClick={copy}><span className="im-share-link-icon"><img src="assets/canvas-sharing/link.svg" alt="" /></span>复制链接</button></footer>}
    </>}
    {share && view === 'manage' && !confirm && <div className="im-share-main im-share-manage">
      <div className="im-share-section-row"><p>所有可访问此画布的用户</p>
        <span className="im-share-member-count">{members.length} 人 <span aria-hidden="true">›</span></span>
      </div>
      <div className="im-share-members-list">{members.map(p => <div className="im-share-row" key={p.id}><Member member={p}/>
        {p.role === 'owner' || !canManage(share)
          ? (share.role === 'read' && p.role === 'read' ? null : <span className="im-share-fixed-role">{roleNames[p.role]}
            {p.role === 'owner' && <img className="im-share-role-arrow" src={roleArrow} alt="" />}
          </span>)
          : roleButton(p.role, p)}</div>)}</div>
    </div>}
    {menu && <RoleMenu menu={menu} actions={menu.person ? [...assignableRoles, ...(share.role === 'owner' ? ['owner'] : []), 'remove'] : assignableRoles} onChoose={menuChoice} dismiss={() => { menu.anchor.focus(); setMenu(null); }} />}
    {confirm && <div className="im-share-confirm" role="alertdialog" aria-label={confirmTitle}>
      <p>{confirm.action === 'owner' ? `将「${confirm.person.name}」设为画布所有者？移交后，你将保留管理权限。` : `移除「${confirm.person.name}」后，对方将无法通过分享链接访问此画布。`}</p>
      <div><button type="button" autoFocus disabled={saving} className="im-share-secondary" onClick={() => setConfirm(null)}>取消</button>
        <button type="button" disabled={saving} className="im-share-primary" onClick={() => { const { person, action } = confirm; setConfirm(null); if (action === 'owner') change('PATCH', {id: person.id, role: 'owner'}, '已转移所有权'); else change('DELETE', {id: person.id}, '已移除协作者'); }}>{confirm.action === 'owner' ? '确认转移' : '确认移除'}</button></div></div>}
  </section>;
}
