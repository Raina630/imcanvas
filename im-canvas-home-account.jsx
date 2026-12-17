import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { AccountMenu, useAccountTheme } from './im-canvas-account-menu.jsx';
import {
  AccountPreferencesDialog, AccountFeedbackDialog, loadAccountPreferences, loadAccountShortcuts,
} from './im-canvas-account-panels.jsx';

function HomeAccount({ profile, adminHref, workspaceHref, onLogout, projectsPage, readProjects, toast }) {
  const [panel, setPanel] = useState(null);
  const [projects, setProjects] = useState([]);
  const [theme, setTheme] = useAccountTheme();
  function openPanel(name) {
    if (name === 'feedback') {
      try { setProjects(readProjects()); }
      catch { setProjects([]); toast('暂时无法读取画布列表'); }
    }
    setPanel(name);
  }
  function save(key, value, success) {
    try { localStorage.setItem(key, JSON.stringify(value)); toast(success); }
    catch { toast('浏览器未能保存设置，请检查本机存储空间'); }
  }
  return <>
    <AccountMenu home projectsPage={projectsPage} profile={profile} adminHref={adminHref} workspaceHref={workspaceHref} onLogout={onLogout} onPanel={openPanel} theme={theme} onTheme={setTheme} />
    {panel === 'preferences' && createPortal(<AccountPreferencesDialog value={loadAccountPreferences()} shortcuts={loadAccountShortcuts()}
      onSave={value => save('imCanvas.userPreferences.v1', value, '偏好设置已保存')}
      onSaveShortcuts={value => save('imCanvas.accountShortcuts.v1', value, '快捷键已保存')}
      onClose={() => setPanel(null)} />, document.body)}
    {panel === 'feedback' && createPortal(<AccountFeedbackDialog projects={projects} projectId="" projectTitle="首页工作区"
      diagnostics={{ theme, page: 'workspace' }} onClose={() => setPanel(null)} />, document.body)}
  </>;
}

const host = document.getElementById('im-home-account');
const root = createRoot(host);
window.IMHomeAccount = Object.freeze({
  render(options) {
    const profile = options.profile;
    host.hidden = !profile;
    root.render(profile ? <HomeAccount key={profile.id} {...options} /> : null);
  },
});
