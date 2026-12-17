/*! Bundled dependency licenses: im-canvas-editor.LICENSE.txt */
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, ChevronRight, LogOut, MessageCircle, Settings2, ShieldCheck, Sun, Wallet, X } from 'lucide-react';

const welcomeMessages = [
  { id: 'welcome', title: '欢迎使用 IM 画布', detail: '开始创建你的创意画布吧', time: '刚刚' },
];
const readKey = 'imCanvas.readNotifications';
const themeKey = 'imCanvas.accountTheme';
const themes = [['light', '浅色'], ['dark', '深色'], ['system', '系统']];

function readNotifications(key) {
  try {
    const ids = JSON.parse(localStorage.getItem(key) || localStorage.getItem(readKey));
    return new Set(Array.isArray(ids) ? ids : []);
  } catch { return new Set(); }
}

function readTheme() {
  try {
    const value = localStorage.getItem(themeKey);
    return themes.some(([key]) => key === value) ? value : 'light';
  } catch { return 'light'; }
}

export function useAccountTheme() {
  const [theme, setTheme] = useState(readTheme);
  useLayoutEffect(() => {
    const system = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { document.documentElement.dataset.theme = theme === 'system' ? (system.matches ? 'dark' : 'light') : theme; };
    apply();
    if (theme !== 'system') return;
    system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => {
    const sync = event => { if (!event.key || event.key === themeKey) setTheme(readTheme()); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  return [theme, value => {
    setTheme(value);
    try { localStorage.setItem(themeKey, value); } catch {}
  }];
}

function Avatar({ profile }) {
  const [broken, setBroken] = useState(null);
  return profile.avatar && profile.avatar !== broken
    ? <img src={profile.avatar} alt="" onError={() => setBroken(profile.avatar)} />
    : <span>{Array.from(profile.name || '用户')[0]}</span>;
}

function ProfileIcon({ home, name, Glyph, size }) {
  if (home) return <Glyph size={size} aria-hidden="true" />;
  return <span className={'im-editor-account-glyph is-' + name} aria-hidden="true">
    <img src={`assets/canvas-sharing/${name}.svg`} alt="" />
  </span>;
}

function ProfileArrow({ home }) {
  return home ? <ChevronRight size={15} aria-hidden="true" /> : <span className="im-editor-account-arrow" aria-hidden="true">›</span>;
}

export function AccountMenu({ home, projectsPage, profile, adminHref, workspaceHref, onLogout, onPanel, theme, onTheme, shareControl, hidePreferences = false }) {
  const [menu, setMenu] = useState(null);
  const memberReadKey = readKey + '.' + profile.id;
  const [read, setRead] = useState(() => readNotifications(memberReadKey));
  const [announcements, setAnnouncements] = useState([]);
  const [workspace, setWorkspace] = useState(() => !document.querySelector('.im-shell.admin-mode'));
  const [message, setMessage] = useState(null);
  const alertDialog = useRef(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const controls = useRef(null);
  const popup = useRef(null);
  const trigger = useRef(null);
  const popupId = useId();
  const activeAnnouncements = announcements.filter(item => !item.endAt || Date.parse(item.endAt) > Date.now());
  const notifications = [...activeAnnouncements.map(item => ({...item, detail:item.content, time:new Date(item.startAt).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric',timeZone:'Asia/Shanghai'})})), ...welcomeMessages];
  const reminder = workspace && activeAnnouncements.find(item => !read.has(item.id));
  const opened = activeAnnouncements.find(item => item.id === message) || (reminder?.delivery === 'popup' && reminder);
  const unread = notifications.filter(item => !read.has(item.id)).length;
  const credits = profile.credits ?? (window.IMAccess.session.mode === 'local' ? 854 : '—');
  const close = () => { setMenu(null); trigger.current?.focus({ preventScroll: true }); };
  const openPanel = name => { close(); onPanel(name); };
  function toggle(name, event) {
    trigger.current = event.currentTarget;
    setMenu(current => current === name ? null : name);
  }
  function markRead(id) {
    const next = new Set([...read, ...readNotifications(memberReadKey), id]);
    setRead(next);
    try { localStorage.setItem(memberReadKey, JSON.stringify([...next])); } catch {}
  }
  useEffect(() => {
    let live = true, version = 0;
    const refresh = async () => {
      const current = ++version;
      setWorkspace(!document.querySelector('.im-shell.admin-mode'));
      try { const items = await window.IMOperations.request('inbox'); if (live && current === version) setAnnouncements(items); }
      catch { if (live && current === version) setAnnouncements([]); }
    };
    const sync = event => {
      if (!event.key || event.key === memberReadKey) setRead(readNotifications(memberReadKey));
      if (!event.key || event.key === 'imCanvas.announcements.v1') refresh();
    };
    const changed = event => { if (event.detail === 'announcements') refresh(); };
    const visible = () => { if (!document.hidden) refresh(); };
    refresh();
    const interval = setInterval(visible, 15000);
    window.addEventListener('storage', sync);
    window.addEventListener('im-operations-updated', changed);
    window.addEventListener('hashchange', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      live = false; clearInterval(interval);
      window.removeEventListener('storage', sync);
      window.removeEventListener('im-operations-updated', changed);
      window.removeEventListener('hashchange', refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [memberReadKey]);
  useEffect(() => {
    if (opened && !alertDialog.current?.open) alertDialog.current?.showModal();
  }, [opened?.id]);
  const dismissMessage = () => { if (opened) markRead(opened.id); setMessage(null); };
  useLayoutEffect(() => {
    if (!menu) return;
    const anchor = controls.current;
    const panel = popup.current;
    function position() {
      if (!home) return;
      if (getComputedStyle(anchor).visibility === 'hidden') { setMenu(null); return; }
      const sidebar = anchor.closest('aside');
      const sideBounds = sidebar.getBoundingClientRect();
      const rect = anchor.getBoundingClientRect();
      const width = panel.offsetWidth;
      const mobile = window.matchMedia('(max-width: 760px)').matches;
      const aboveProfile = projectsPage && !sidebar.closest('.sidebar-collapsed');
      const left = aboveProfile ? rect.left : mobile ? sideBounds.left + 10 : sideBounds.right + 8;
      const anchorY = aboveProfile ? rect.top : mobile ? rect.top - 6 : rect.bottom;
      panel.style.left = Math.max(10, Math.min(left, innerWidth - width - 10)) + 'px';
      const desiredBottom = innerHeight - anchorY;
      const bottom = Math.max(10, Math.min(desiredBottom, innerHeight - panel.offsetHeight - 10));
      panel.style.bottom = bottom + 'px';
    }
    position();
    panel.focus({ preventScroll: true });
    const outside = event => {
      if (!panel.contains(event.target) && !anchor.contains(event.target)) setMenu(null);
    };
    const dismiss = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    };
    const leavePage = () => setMenu(null);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', dismiss, true);
    window.addEventListener('hashchange', leavePage);
    const observer = new ResizeObserver(position);
    if (home) {
      observer.observe(anchor);
      observer.observe(panel);
      window.addEventListener('resize', position);
      window.addEventListener('scroll', position, true);
    }
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', dismiss, true);
      window.removeEventListener('hashchange', leavePage);
      observer.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [home, menu, projectsPage]);

  const bell = <button type="button" className="canvas-account-icon-button canvas-account-notifications"
    aria-label={unread ? '通知，' + unread + ' 条未读' : '通知'} title="通知" aria-expanded={menu === 'notifications'}
    aria-controls={menu === 'notifications' ? popupId : undefined} onClick={event => toggle('notifications', event)}>
    {home ? <img src="assets/workspace/753a7.svg" alt=""/> : <Bell size={19} aria-hidden="true" />}{unread > 0 && <span className="canvas-account-badge">{unread > 99 ? '99+' : unread}</span>}
  </button>;
  const avatar = <button type="button" className={home ? 'im-home-profile-button' : 'canvas-account-avatar-button'} title="个人中心"
    aria-label="个人中心" aria-expanded={menu === 'profile'} aria-controls={menu === 'profile' ? popupId : undefined}
    onClick={event => toggle('profile', event)}>
    {home ? <><span className="canvas-account-profile-avatar"><Avatar profile={profile} /></span>
      <span className="im-home-profile-label"><strong>{profile.name || '用户'}</strong><small>体验创新</small></span></> : <Avatar profile={profile} />}
  </button>;
  const profileOpen = menu === 'profile';
  const popover = menu && <section id={popupId} ref={popup} tabIndex={-1} role="dialog" aria-label={profileOpen ? '个人中心' : '通知面板'}
    className={'canvas-account-popover ' + (profileOpen ? 'canvas-account-profile' : 'canvas-account-notification-panel') + (home ? ' im-home-account-popover' : '') + (profileOpen ? (projectsPage ? ' im-projects-account-profile' : !home ? ' im-editor-account-profile' : '') : (projectsPage ? ' im-projects-account-notification' : ''))}>
    {profileOpen ? <>
      <div aria-label="个人信息" className="canvas-account-profile-header">
        <span className="canvas-account-profile-avatar"><Avatar profile={profile} /></span>
        <span className="canvas-account-profile-identity"><strong>{profile.name || '用户'}</strong><small>体验创新</small></span>
      </div>
      <section className="canvas-account-credit-card" aria-label="积分消耗">
        <div className="canvas-account-credit-label"><ProfileIcon home={home} name="wallet" Glyph={Wallet} size={16} />积分消耗<small>本月累计</small></div>
        <strong aria-label={credits === '—' ? '暂无积分数据' : undefined}>{credits}</strong>
      </section>
      <div className="canvas-account-settings-list">
        {!hidePreferences && <button type="button" onClick={() => openPanel('preferences')}><ProfileIcon home={home} name="preferences" Glyph={Settings2} size={17} /><span>偏好设置</span><ProfileArrow home={home} /></button>}
        <div className="canvas-account-theme-row"><span><ProfileIcon home={home} name="appearance" Glyph={Sun} size={17} />外观设置</span>
          <div role="group" aria-label="外观模式" className="canvas-account-theme-options">
            {themes.map(([key, label]) => <button type="button" key={key} aria-pressed={theme === key} onClick={() => onTheme(key)}>{label}</button>)}
          </div>
        </div>
        <button type="button" onClick={() => openPanel('feedback')}><ProfileIcon home={home} name="feedback" Glyph={MessageCircle} size={17} /><span>问题反馈</span><ProfileArrow home={home} /></button>
      </div>
      {(adminHref || workspaceHref || onLogout) && <div className="canvas-account-settings-list canvas-account-admin-list">
        {workspaceHref && <a id="im-back-to-workspace" href={workspaceHref} onClick={() => setMenu(null)}><img src="assets/workspace/53da7.svg" alt=""/><span>前往画布</span><ChevronRight size={15}/></a>}
        {adminHref && <a href={adminHref} onClick={() => setMenu(null)}><ProfileIcon home={home} name="admin" Glyph={ShieldCheck} size={17} /><span>管理后台</span><ProfileArrow home={home} /></a>}
        {onLogout && <button type="button" disabled={loggingOut} onClick={async () => {
          setLoggingOut(true);
          try { await onLogout(); } finally { setLoggingOut(false); }
        }}><LogOut size={17} /><span>退出登录</span></button>}
      </div>}
    </> : <>
      <header><strong>通知</strong><button type="button" onClick={close} aria-label="关闭通知"><X size={17} /></button></header>
      {notifications.map(item => <button key={item.id} type="button" className={'canvas-account-notification-item' + (read.has(item.id) ? ' is-read' : '')}
        onClick={() => { markRead(item.id); if (item.delivery) { close(); setMessage(item.id); } }}>
        <span className="canvas-account-notification-dot" hidden={read.has(item.id)} />
        <span><strong>{item.title}</strong><small>{item.detail}</small></span><time>{item.time}</time>
      </button>)}
    </>}
  </section>;
  return <div className={home ? 'im-home-account-area' : 'canvas-account-area'} ref={controls}>
    {home ? <>{avatar}{bell}</> : <>{shareControl}<div className="canvas-account-pill" aria-label="账号信息">{bell}{avatar}</div></>}
    {popover && (home ? createPortal(popover, document.body) : popover)}
    {reminder?.delivery === 'banner' && !opened && createPortal(<aside className="imo-member-banner" aria-label="公告" role="status">
      <Bell size={17} aria-hidden="true"/><button type="button" onClick={() => setMessage(reminder.id)}>{reminder.title}</button>
      <button type="button" onClick={() => markRead(reminder.id)} aria-label="关闭公告横幅"><X size={16}/></button>
    </aside>, document.body)}
    {opened && createPortal(<dialog key={opened.id} className="imo-dialog imo-member-dialog" ref={alertDialog} aria-label="公告详情"
      onCancel={event => { event.preventDefault(); dismissMessage(); }}>
      <header><h2>{opened.title}</h2><button className="imo-icon" type="button" onClick={dismissMessage} aria-label="关闭公告"><X size={18}/></button></header>
      {opened.content && <div className="imo-fields"><p className="imo-prose">{opened.content}</p></div>}
      <footer><button className="imo-btn is-primary" type="button" onClick={dismissMessage}>我知道了</button></footer>
    </dialog>, document.body)}
  </div>;
}
