import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { PublicFilterControls } from './im-canvas-public-filter-controls.jsx';
import { AssetProjectFilter } from './im-canvas-asset-project-filter.jsx';
import { mentionFacetLabels, mentionFacetOptions } from './im-canvas-asset-directory.js';

const sources = [['mine', '画布素材'], ['public', '公共素材']];
const types = [['', '全部'], ['text', '文本'], ['image', '图片'], ['video', '视频'], ['audio', '音频']];
const icon = name => 'assets/asset-picker/' + name;

function tabKeys(event) {
  const buttons = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
  const index = buttons.indexOf(event.target);
  const next = { ArrowLeft: (index + buttons.length - 1) % buttons.length,
    ArrowRight: (index + 1) % buttons.length, Home: 0, End: buttons.length - 1 }[event.key];
  if (index < 0 || next === undefined) return;
  event.preventDefault(); event.stopPropagation(); buttons[next].focus(); buttons[next].click();
}

export function FacetField({ name, label, options, value = [], onChange, chevron }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null), trigger = useRef(null);
  const listId = useId();
  const multiple = name === 'point';
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);
  function select(option) {
    onChange(!option ? [] : multiple ? value.includes(option) ? value.filter(v => v !== option) : [...value, option] : [option]);
    if (!multiple || !option) { setOpen(false); trigger.current?.focus(); }
  }
  return <div className="im-mention-facet" ref={root} onKeyDown={event => {
    if (event.key === 'Escape' && open) {
      event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus();
    }
  }}>
    <span id={listId + '-label'}>{label}</span>
    <button type="button" ref={trigger} className="im-mention-facet-trigger" aria-labelledby={listId + '-label'}
      aria-expanded={open} aria-haspopup="listbox" aria-controls={open ? listId : undefined} onClick={() => setOpen(v => !v)}>
      <span className={value.length ? '' : 'is-placeholder'}>{value.join('、') || '全部'}</span>{chevron || <ChevronDown size={16} />}
    </button>
    {open && <div id={listId} className="im-mention-facet-options" role="listbox" aria-label={label} aria-multiselectable={multiple || undefined}>
      <button type="button" role="option" aria-selected={!value.length} onClick={() => select('')}>全部{!value.length && <Check size={14} />}</button>
      {options.map(option => <button type="button" role="option" aria-selected={value.includes(option)} key={option} onClick={() => select(option)}>
        {option}{value.includes(option) && <Check size={14} />}</button>)}
      {!options.length && <p role="status">暂无可筛选的{label}</p>}
    </div>}
  </div>;
}

export function ReferenceFilterPanel({ id, assets, facets, onFacets, onClose }) {
  return <PublicFilterControls id={id} className="im-reference-filter-panel" assets={assets}
    facets={facets} onFacets={onFacets} onClose={onClose} />;
}

export function MentionFilters({ source, onSource, type, onType, directories = [], path = [], onPath,
  projects = [], projectId = '', onProject, onReturnToInput, query = '', onQuery,
  searchablePublic = false, searchableCanvas = true, nodeReference = false, publicOnly = false, hideTypeFilter = false, facets = {}, onFacets, assets = [], resultCount = 0 }) {
  const [searchOpen, setSearchOpen] = useState(false), [filterOpen, setFilterOpen] = useState(false);
  const searchRef = useRef(null), searchButton = useRef(null), filterButton = useRef(null);
  const fieldsId = useId();
  const publicSearch = source === 'public' && searchablePublic;
  const activeDirectory = path[0] || directories[0]?.id;
  const facetCount = Object.values(facets).reduce((sum, values) => sum + values.length, 0);
  useEffect(() => { if (searchOpen) searchRef.current?.focus({ preventScroll: true }); }, [searchOpen]);
  function closeSearch() { setSearchOpen(false); onQuery?.(''); searchButton.current?.focus(); }
  function closeFilters() {
    setFilterOpen(false);
    filterButton.current?.focus({ preventScroll:true });
  }
  return <div className="im-mention-filters" data-reference-filters={nodeReference || undefined} onMouseDown={event => event.preventDefault()} onKeyDown={event => {
    if (event.key !== 'Escape' || !filterOpen || event.defaultPrevented) return;
    event.preventDefault(); event.stopPropagation(); closeFilters();
  }}>
    <div className="im-mention-sources" role="tablist" aria-label="素材来源" onKeyDown={tabKeys}>
      {sources.filter(([id]) => !publicOnly || id === 'public').map(([id, name]) => <button type="button" key={id} role="tab" aria-label={name}
        tabIndex={source === id ? 0 : -1} aria-selected={source === id} onClick={event => {
          if (id === source) return;
          setFilterOpen(false); onType(''); onSource(id);
          if (id === 'public' && !path.length && directories[0]) onPath([directories[0].id]);
          if (event.detail > 0) onReturnToInput?.();
        }}>{name}</button>)}
    </div>
    {(source === 'mine' || publicSearch) && <div className="im-mention-project-row" onMouseDown={event => event.stopPropagation()}>
      {searchOpen || publicSearch ? <label className={"im-mention-search-field" + (publicSearch ? " is-public" : "")}>
        <img src={icon('3950c.svg')} alt="" width="20" height="20" />
        <input ref={searchRef} type="search" aria-label="搜索参考素材" placeholder={publicSearch ? '素材名称、关键词' : '素材名称'} value={query}
          onChange={event => onQuery?.(event.target.value)} onKeyDown={event => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeSearch(); }
          }} />
      </label> : <AssetProjectFilter includeAll projects={projects} value={projectId} onChange={onProject} onReturnToInput={onReturnToInput} />}
      {!publicSearch && searchableCanvas && <button type="button" ref={searchButton} className="im-mention-search-toggle" aria-label={searchOpen ? '收起素材搜索' : '搜索素材'}
        onClick={() => searchOpen ? closeSearch() : setSearchOpen(true)}>{searchOpen ? <X size={20} /> : <img src={icon('3950c.svg')} alt="" width="20" height="20" />}</button>}
    </div>}
    {source === 'mine' ? !hideTypeFilter && <div className="im-mention-types" role="group" aria-label="素材类型">
      {types.map(([id, name]) => <button type="button" key={id} aria-pressed={id === type} onClick={() => onType(id)}>{name}</button>)}
    </div> : <>
      <div className="im-mention-directory-tabs">
        <div className="im-mention-directory-tab-list" role="tablist" aria-label="素材目录分类" onKeyDown={tabKeys}>
          {directories.map(folder => <button type="button" role="tab" key={folder.id} aria-selected={folder.id === activeDirectory}
            tabIndex={folder.id === activeDirectory ? 0 : -1} onClick={() => { onPath([folder.id]); onFacets?.({}); }}>
            {folder.name.replace(/^公共数字人$/, '数字人').replace(/^创意对标(?:素材)?$/, '创意').replace(/素材$/, '')}</button>)}
        </div>
        <button type="button" ref={filterButton} className="im-mention-directory-filter" aria-label="筛选素材" aria-expanded={filterOpen}
          aria-controls={filterOpen ? fieldsId : undefined} onClick={() => {
            if (filterOpen) closeFilters();
            else { setFilterOpen(true); filterButton.current?.focus({ preventScroll:true }); }
          }}>
          <img src={icon('27e3b.svg')} alt="" width="18" height="18" />{facetCount > 0 && <b>{facetCount}</b>}
        </button>
      </div>
      {filterOpen && (nodeReference ? <ReferenceFilterPanel id={fieldsId} assets={assets}
        facets={facets} onFacets={onFacets} onClose={closeFilters} /> : <div id={fieldsId} className="im-mention-facet-fields" role="group" aria-label="公共素材筛选条件"
        onMouseDown={event => event.stopPropagation()}>
        {mentionFacetLabels.map(([name, label]) => <FacetField key={name} name={name} label={label}
          chevron={<span className="im-mention-facet-chevron"><img src="assets/workspace/public-filter-chevron.svg" alt="" /></span>}
          options={mentionFacetOptions(assets, name)} value={facets[name]} onChange={value => onFacets({ ...facets, [name]: value })} />)}
        <div className="im-mention-facet-actions"><button type="button" onClick={() => onFacets({})} disabled={!facetCount}>重置筛选</button>
          <button type="button" onClick={() => { closeFilters(); onReturnToInput?.(); }}>查看 {resultCount} 项素材</button></div>
      </div>)}
    </>}
  </div>;
}
