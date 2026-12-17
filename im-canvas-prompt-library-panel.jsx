import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

const icons = 'assets/prompt-library/';
const empty = [];
const pickerLayout = { className:'canvas-prompt-cascade', columns:[220, 240], gap:4, maxHeight:302 };

function getCollections(items, filters) {
  const byName = new Map();
  for (const { id, label } of filters.collections) {
    if (!byName.has(label)) byName.set(label, { id, name:label, ids:[] });
    byName.get(label).ids.push(id);
  }
  for (const item of items) {
    if (!item.collections?.length && !byName.has(item.category)) {
      byName.set(item.category, { id:'category-' + item.category, name:item.category, ids:[] });
    }
  }
  return [...byName.values()].map(collection => {
    const members = items.filter(item => collection.ids.length
      ? item.collections?.some(id => collection.ids.includes(id)) : item.category === collection.name);
    const tagIds = new Set(members.flatMap(item => item.filterTags || []));
    const tags = new Map();
    for (const { id, label } of filters.tags) {
      if (!tagIds.has(id)) continue;
      if (!tags.has(label)) tags.set(label, { id:collection.id + '/' + id, name:label, ids:[] });
      tags.get(label).ids.push(id);
    }
    return { ...collection, members, children:[...tags.values()] };
  });
}

export function CanvasPromptLibrary({ projects, onApply }) {
  const items = globalThis.IMPromptCatalog || empty;
  const filters = globalThis.IMPromptFilters;
  const roots = useMemo(() => getCollections(items, filters || { collections:empty, tags:empty }), [items, filters]);
  const [selection, setSelection] = useState('');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const picker = useRef(null);
  const pickerHost = useRef(null);
  const searchButton = useRef(null);
  const searchInput = useRef(null);
  const results = useRef(null);

  const category = roots.find(item => item.id === selection || item.children.some(tag => tag.id === selection));
  const tag = category?.children.find(item => item.id === selection);
  const label = [category?.name, tag?.name].filter(Boolean).join(' / ') || '全部分类';
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = (category?.members || items).filter(item => {
    if (tag && !item.filterTags?.some(id => tag.ids.includes(id))) return false;
    const labels = filters?.tags.filter(entry => item.filterTags?.includes(entry.id)).map(entry => entry.label) || empty;
    const text = [item.title, item.text, item.panelTag, item.category, ...item.tags, ...labels].join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  });

  useLayoutEffect(() => () => picker.current?.close(), [roots]);
  useLayoutEffect(() => { if (searching) searchInput.current?.focus({ preventScroll:true }); }, [searching]);
  useLayoutEffect(() => { if (results.current) results.current.scrollTop = 0; }, [selection, query]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  function chooseCategory(trigger) {
    if (picker.current) {
      picker.current.close(true);
      return;
    }
    picker.current = window.IMLibraryDirectoryPicker.open({
      trigger, name:'提示词分类', container:pickerHost.current, layout:pickerLayout,
      roots, children:id => roots.find(item => item.id === id)?.children || empty,
      selectedId:selection, path:category ? [category] : [],
      onSelect(id) { setSelection(id); trigger.focus({ preventScroll:true }); },
      onClose() { picker.current = null; },
    });
  }

  function toggleSearch() {
    picker.current?.close();
    if (searching) {
      setQuery('');
      searchButton.current?.focus({ preventScroll:true });
    }
    setSearching(!searching);
  }

  function open(item) {
    setNotice('');
    window.IMPromptDetail.open(pickerHost.current, item, { readProjects:() => projects, onApply, canvasPanel:true });
  }

  return <div className="canvas-prompt-library-content" ref={pickerHost}>
    <div className="canvas-prompt-filter-row">
      {searching ? <label className="canvas-prompt-search-field">
        <img src={icons + 'search-active.svg'} alt="" />
        <input ref={searchInput} type="search" aria-label="搜索提示词" placeholder="标题、正文或标签" value={query}
          onChange={event => setQuery(event.target.value)} onKeyDown={event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            toggleSearch();
          }} />
      </label> : <button type="button" className="canvas-prompt-category-trigger" aria-haspopup="dialog" aria-expanded="false"
        aria-label={'提示词分类：' + label} title={label} onClick={event => chooseCategory(event.currentTarget)}
        onKeyDown={event => {
          if (event.key !== 'ArrowDown') return;
          event.preventDefault();
          chooseCategory(event.currentTarget);
        }}>
        <span>{label}</span><img src="assets/audio-node/settings-chevron.svg" alt="" /><img className="is-open" src={icons + 'up.svg'} alt="" />
      </button>}
      <button ref={searchButton} type="button" className="canvas-prompt-search-toggle" aria-label={searching ? '关闭搜索' : '搜索提示词'}
        aria-expanded={searching} onClick={toggleSearch}><img src={searching ? icons + 'close-search.svg' : 'assets/asset-picker/3950c.svg'} alt="" /></button>
    </div>
    <div className="canvas-prompt-results" ref={results} role="region" aria-label="提示词列表" tabIndex={0}>
      {filtered.length ? <div className="canvas-prompt-grid">
        {filtered.map(item => <article key={item.id} className="canvas-prompt-card">
          <button type="button" className="canvas-prompt-open" aria-label={'查看提示词：' + item.title} aria-haspopup="dialog" onClick={() => open(item)}>
            <span className="canvas-prompt-cover">{item.image && <img src={item.image} alt="" loading="lazy" decoding="async"
              style={item.position ? { objectPosition:item.position } : undefined} />}</span>
            <strong>{item.title}</strong><span className="canvas-prompt-excerpt">{item.excerpt || item.text}</span>
            <span className="canvas-prompt-tag">{item.panelTag || item.category}</span>
          </button>
          <button type="button" className="canvas-prompt-copy" aria-label={'复制提示词：' + item.title} title="复制提示词" onClick={async () => {
            try { await window.IMPromptDetail.copy(item.text); setNotice('提示词已复制'); }
            catch { open(item); }
          }}><img src="assets/workspace/prompt-copy.svg" alt="" /></button>
        </article>)}
      </div> : <p className="canvas-public-no-results" role="status">{items.length ? '没有匹配的提示词' : '提示词库暂不可用'}</p>}
    </div>
    {notice && <div className="canvas-prompt-notice" role="status">{notice}</div>}
  </div>;
}
