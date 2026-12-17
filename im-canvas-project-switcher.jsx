import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function useCanvasProjects(storageKey) {
  const readProjects = () => {
    try {
      const records = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(records) ? records.filter(item => item?.id && typeof item.title === 'string') : [];
    } catch {
      return [];
    }
  };
  const [projects, setProjects] = useState(readProjects);
  useEffect(() => {
    const refresh = () => setProjects(readProjects());
    const onStorage = event => { if (event.key === storageKey || event.key === null) refresh(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('im-canvas-projects-change', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('im-canvas-projects-change', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [storageKey]);
  return projects;
}

export default function ProjectSwitcher({ project, projects }) {
  const [open, setOpen] = useState(false);
  const openMethod = useRef('click');
  const group = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const hoverCloseTimer = useRef(null);
  const storedProject = projects.find(item => item.id === project.id);
  const current = storedProject || project;
  const menuProjects = storedProject ? projects : [current, ...projects];
  const canSwitch = projects.some(item => item.id !== current.id);
  const expanded = open && canSwitch;
  useEffect(() => { document.title = current.title + ' · IM 画布'; }, [current.title]);
  useEffect(() => { if (!canSwitch) setOpen(false); }, [canSwitch]);
  useLayoutEffect(() => {
    if (expanded && openMethod.current !== 'hover') (menu.current.querySelector('[aria-checked="true"]') || menu.current.firstElementChild)?.focus();
  }, [expanded]);
  useEffect(() => () => window.clearTimeout(hoverCloseTimer.current), []);
  useEffect(() => {
    if (!expanded) return;
    const outside = event => {
      if (!group.current?.contains(event.target)) {
        window.clearTimeout(hoverCloseTimer.current);
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [expanded]);

  const clearHoverClose = () => {
    window.clearTimeout(hoverCloseTimer.current);
    hoverCloseTimer.current = null;
  };
  const focusCurrentOption = () => (menu.current?.querySelector('[aria-checked="true"]') || menu.current?.firstElementChild)?.focus();
  const dismiss = () => { setOpen(false); trigger.current?.focus(); };
  const onMenuKey = event => {
    event.stopPropagation();
    const items = Array.from(menu.current.children);
    const index = items.indexOf(document.activeElement);
    switch (event.key) {
      case 'ArrowDown': items[(index + 1) % items.length].focus(); break;
      case 'ArrowUp': items[(index - 1 + items.length) % items.length].focus(); break;
      case 'Home': items[0].focus(); break;
      case 'End': items[items.length - 1].focus(); break;
      case 'Escape': dismiss(); break;
      case ' ': document.activeElement?.click(); break;
      default: return;
    }
    event.preventDefault();
  };
  const name = <span className="canvas-editor-project-name" title={current.title} aria-label={current.title}>{current.title}</span>;
  return <div className="canvas-project-switcher" ref={group}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) { clearHoverClose(); setOpen(false); } }}>
    {canSwitch ? <button type="button" ref={trigger} className="canvas-project-switch-trigger" title={current.title}
      aria-label={'切换项目，当前项目：' + current.title} aria-haspopup="menu" aria-expanded={expanded} aria-controls={expanded ? 'canvas-project-menu' : undefined}
      onClick={() => {
        clearHoverClose();
        const fromHover = openMethod.current === 'hover';
        openMethod.current = 'click';
        if (expanded && fromHover) { setOpen(true); focusCurrentOption(); }
        else setOpen(value => !value);
      }} onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          clearHoverClose();
          openMethod.current = 'keyboard';
          if (expanded) focusCurrentOption();
          else setOpen(true);
        }
      }}>
      {name}<img src={'assets/project-editor/chevron-' + (expanded ? 'up' : 'down') + '.svg'} alt="" width="15" height="15" />
    </button> : name}
    {expanded && <div id="canvas-project-menu" className="canvas-project-switch-menu" role="menu" aria-label="切换画布项目"
      ref={menu} onKeyDown={onMenuKey}>
      {menuProjects.map(item => <a key={item.id} role="menuitemradio" aria-checked={item.id === current.id} tabIndex={-1}
        href={'im-canvas-editor.html?' + new URLSearchParams({ project: item.id, title: item.title, characterType: item.characterType || '' })}
        onClick={event => { if (item.id === current.id) { event.preventDefault(); dismiss(); } }}>
        <span className="canvas-project-switch-name" title={item.title}>{item.title}</span>
        {item.id === current.id && <span className="canvas-project-switch-check"><img src="assets/project-editor/check.svg" alt="" /></span>}
      </a>)}
    </div>}
  </div>;
}
