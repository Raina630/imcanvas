import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export function AssetProjectFilter({ projects: records, value, onChange, onReturnToInput, includeAll = false, heading, currentProjectId }) {
  const projects = includeAll ? [{ id: "", title: "全部画布" }, ...records] : records;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(null);
  const [highlighted, setHighlighted] = useState(null);
  const root = useRef(null);
  const control = useRef(null);
  const list = useRef(null);
  const listId = useId();
  const selected = projects.find(project => project.id === value);
  const indicated = selected || (heading && projects.find(project => project.id === currentProjectId));
  const text = query ?? selected?.title ?? '';
  const hasContent = Boolean(text || selected);
  const search = (query || '').trim().toLocaleLowerCase();
  const options = search
    ? projects.filter(project => project.title.toLocaleLowerCase().includes(search))
    : projects;
  const match = options.findIndex(project => project.id === highlighted);
  const active = match >= 0 ? match : search && options.length ? 0 : -1;

  function close() {
    setOpen(false);
    setQuery(null);
    setHighlighted(null);
  }
  function choose(id) {
    onChange(id);
    close();
    if (onReturnToInput) onReturnToInput();
    else requestAnimationFrame(() => control.current?.focus({preventScroll:true}));
  }
  function clear() {
    onChange('');
    if (heading) close();
    else { setQuery(null); setHighlighted(null); }
    control.current?.focus({preventScroll:true});
  }
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) close(); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);
  useLayoutEffect(() => {
    const option = list.current?.children[active];
    if (!option) return;
    const menu = list.current.parentElement;
    const row = option.getBoundingClientRect(), bounds = menu.getBoundingClientRect();
    if (row.top < bounds.top) menu.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) menu.scrollTop += row.bottom - bounds.bottom;
  }, [open, active]);

  function onKeyDown(event) {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault(); event.stopPropagation(); close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation();
      setOpen(true);
      if (!options.length) return;
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const current = open && active >= 0 ? active : options.findIndex(project => project.id === indicated?.id);
      const next = current < 0 ? (direction > 0 ? 0 : options.length - 1) : (current + direction + options.length) % options.length;
      setHighlighted(options[next].id);
    } else if (event.key === 'Enter') {
      event.preventDefault(); event.stopPropagation();
      if (!open) { setOpen(true); setHighlighted(indicated?.id || ''); }
      else if (active >= 0) choose(options[active].id);
      else if (heading && indicated) choose(indicated.id);
    }
  }
  const combo = {
    ref:control, role:'combobox', 'aria-label':heading ? '筛选画布，当前：' + (selected?.title || '全部画布')
      : includeAll || onReturnToInput ? '筛选画布' : '按画布名称筛选', 'aria-haspopup':'listbox',
    'aria-expanded':open, 'aria-controls':open ? listId : undefined,
    'aria-activedescendant':open && active >= 0 ? listId + '-' + active : undefined, onKeyDown
  };
  return <div className={`im-asset-project-filter${heading ? ' im-asset-project-heading' : includeAll ? ' im-asset-project-dropdown' : ''}`} ref={root}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
    {heading ? <div className="im-asset-project-title-controls">
      <button {...combo} type="button" className="im-asset-project-title"
        onClick={() => { if (open) close(); else setOpen(true); }}>
        <span>{selected?.title || heading}</span>
        <span className="im-asset-project-title-arrow" aria-hidden="true">
          <img src="assets/project-assets/chevron.svg" alt="" />
        </span>
      </button>
      {selected && <button type="button" className="im-asset-project-title-clear" aria-label="清除画布筛选" title="清除画布筛选"
        onMouseDown={event => event.preventDefault()} onClick={clear}>
        <img src="assets/project-assets/clear.svg" alt="" />
      </button>}
    </div> : includeAll ? <button {...combo} type="button" className="im-asset-project-picker"
      onClick={() => { if (open) close(); else { setHighlighted(selected?.id ?? ''); setOpen(true); } }}>
      <span className={selected?.id ? '' : 'is-placeholder'}>{selected?.title ?? '全部画布'}</span>
      <img src={open ? 'assets/asset-picker/canvas-up.svg' : 'assets/asset-picker/canvas-down.svg'} alt="" />
    </button> : <div className={'im-asset-project-field' + (hasContent ? ' has-selection' : '')}>
      <input {...combo} type="text" aria-autocomplete="list" autoComplete="off" placeholder="全部画布" value={text} title={selected?.title}
          onClick={event => {
            if (!open) {
              if (selected) event.currentTarget.select();
              setHighlighted(selected?.id ?? null);
            }
            setOpen(true);
          }} onChange={event => {
            if (selected) onChange('');
            setQuery(event.target.value); setHighlighted(null); setOpen(true);
          }} />
      <span className="im-asset-project-affordance" aria-hidden="true">
        <ChevronDown className="im-asset-project-chevron"/>{!hasContent && !onReturnToInput && <Search className="im-asset-project-search"/>}
      </span>
      {hasContent && <button className="im-asset-project-clear" type="button" aria-label="清除画布筛选" title="清除画布筛选"
        onMouseDown={event => event.preventDefault()} onClick={clear}><X size={15} aria-hidden="true"/></button>}
      {onReturnToInput && !hasContent && <button className="im-asset-project-search-button" type="button" aria-label="搜索画布" title="搜索画布"
        onMouseDown={event => event.preventDefault()} onClick={() => { setOpen(true); control.current?.focus({preventScroll:true}); }}>
        <Search className="im-asset-project-search" size={15} aria-hidden="true"/>
      </button>}
    </div>}
    {open && <div className="im-asset-project-menu">
      <div id={listId} ref={list} role="listbox" aria-label="画布名称">
        {options.map((project, index) => <button key={project.id} id={listId + '-' + index} type="button" role="option"
          aria-selected={project.id === value} tabIndex={-1} data-highlighted={index === active || undefined}
          data-current={heading && project.id === indicated?.id || undefined}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(project.id)}>
          <span>{project.title}</span>{project.id === indicated?.id && (heading
            ? <span className="im-view-icon im-view-icon-check" aria-hidden="true" /> : includeAll
              ? <img src="assets/asset-picker/canvas-check.svg" alt="" /> : <Check size={14} aria-hidden="true" />)}
        </button>)}
      </div>
      {!options.length && <p role="status">没有匹配的画布</p>}
    </div>}
  </div>;
}
