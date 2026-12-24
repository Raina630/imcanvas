import React, { useEffect, useMemo, useRef, useState } from 'react';
import { filterDirectories } from './im-canvas-directory-filter.jsx';
import { indexPublicMentionCatalog, publicAssetTabs } from './im-canvas-asset-directory.js';
import { PublicFilterControls } from './im-canvas-public-filter-controls.jsx';
import { useAssetAvailability } from './im-canvas-asset-availability.js';

function filterPublicReferenceFacets(items, facets) {
  return items.filter(item => Object.entries(facets).every(([key, values]) =>
    !values.length || values.some(value => item.referenceFacets?.[key]?.includes(value))));
}

export function PublicSeriesCover({ images, onUnavailable }) {
  return <span className="canvas-public-collage" data-count={Math.min(3, images.length)}>
    {images.slice(0, 3).map(item => <img key={item.id} src={item.src} alt="" loading="lazy" draggable="false"
      onError={() => onUnavailable?.(item)} />)}
  </span>;
}

export function PublicAssetUpcoming({ category }) {
  return <div className="canvas-public-upcoming" dangerouslySetInnerHTML={{ __html: window.IMLibrary.upcomingPlaceholder(category) }} />;
}

function overviewCards(files, groupFiles, filtered) {
  const groups = new Map(groupFiles.filter(file => file.type === 'group').map(group => [group.groupId, []]));
  for (const file of groupFiles) if (file.type === 'image') groups.get(file.groupId)?.push(file);
  const matchedGroups = new Set(files.filter(file => file.type === 'group').map(file => file.groupId));
  const seen = new Set();
  const cards = [];
  for (const file of files) {
    const members = groups.get(file.groupId);
    if ((!filtered || matchedGroups.has(file.groupId)) && members?.length) {
      if (seen.has(file.groupId)) continue;
      seen.add(file.groupId);
      const main = members.find(item => !item.parentId) || members[0];
      cards.push({ file:main, images:[main, ...members.filter(item => item !== main)] });
    } else if (file.type !== 'group') cards.push({ file });
  }
  if (filtered) return cards;
  const featured = [cards.find(card => card.images), ...['text','video','audio'].map(type => cards.find(card => card.file.type === type))].filter(Boolean);
  return [...featured, ...cards.filter(card => !featured.includes(card))];
}

export function PublicAssetBrowser({ catalog, ready, view, onView, allowsReference, typeOf, renderCard }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterButton = useRef(null), filters = useRef(null), results = useRef(null);
  const tabs = publicAssetTabs(catalog);
  const category = tabs.some(([key]) => key === view.category) ? view.category : tabs[0]?.[0];
  const scope = useMemo(() => catalog.filter(root => root.category === category), [catalog, category]);
  const query = view.query.trim().toLowerCase();
  const facets = view.facets;
  const filtered = Object.values(facets).some(values => values.length);
  const filesIn = folders => indexPublicMentionCatalog(folders).items.filter(allowsReference);
  const general = category === 'vehicle';
  const upcoming = window.IMLibrary.isUpcomingCategory(category);
  const candidates = upcoming ? [] : filesIn(scope).filter(file => !general || file.generalInfo);
  const { sort = 'recent' } = view;
  const availability = useAssetAvailability(candidates, file => file.type === 'group' ? 'group' : typeOf(file));
  // A click during media checks must not open or download a partial series.
  const pendingSeries = new Set(general && availability.loading
    ? candidates.filter(file => file.groupId && !availability.available(file)).map(file => file.groupId) : []);
  const available = candidates.filter(file => availability.available(file) && !pendingSeries.has(file.groupId));
  let cards = [];
  if (general) {
    cards = window.IMLibrary.generalCards(available, { query, facets, sort });
  } else if (!upcoming) {
    const searched = query ? filesIn(filterDirectories(scope, query)).filter(availability.available) : available;
    const matches = filterPublicReferenceFacets(searched.filter(file => !filtered || file.type !== 'group'), facets);
    cards = overviewCards(matches, available, Boolean(query || filtered));
  }
  const categoryLabel = tabs.find(([key]) => key === category)?.[1];
  const update = changes => onView(old => ({ ...old, ...changes }));
  useEffect(() => { if (results.current) results.current.scrollTop = 0; }, [category, query, facets, sort]);
  useEffect(() => {
    if (!filtersOpen) return;
    const outside = event => {
      if (!filters.current?.contains(event.target) && !filterButton.current?.contains(event.target)) setFiltersOpen(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [filtersOpen]);

  function selectCategory(key) {
    setFiltersOpen(false);
    if (key === category) return;
    update({ category:key, facets:{} });
  }
  function navigateTabs(event) {
    const at = tabs.findIndex(([key]) => key === category);
    const next = { ArrowRight:(at + 1) % tabs.length, ArrowLeft:(at + tabs.length - 1) % tabs.length, Home:0, End:tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectCategory(tabs[next][0]);
    event.currentTarget.querySelectorAll('[role="tab"]')[next].focus();
  }
  const filterToggle = <button type="button" className={'canvas-public-filter' + (general ? ' im-general-filter' : '') + (filtered ? ' is-filtered' : '')} ref={filterButton} aria-label={filtered ? '筛选公共素材（已筛选）' : '筛选公共素材'}
          aria-expanded={filtersOpen} aria-controls="canvas-public-filter-fields" disabled={!category}
          onClick={() => setFiltersOpen(open => !open)}>
           {general ? '筛选' : <img src={filtersOpen || filtered ? 'assets/asset-picker/27e3b.svg' : 'assets/node-list/filter.svg'} alt="" />}</button>;
  return (
    <div className="canvas-public-body" onKeyDown={event => {
      if (event.key === 'Escape' && filtersOpen) {
        event.preventDefault(); event.stopPropagation(); setFiltersOpen(false); filterButton.current?.focus();
      }
    }}>
      <label className="canvas-assets-search canvas-public-search"><img src="assets/project-assets/search.svg" alt="" />
        <input type="search" aria-label="按名称、关键词搜索公共素材" placeholder="素材名称、关键词" value={view.query}
          onChange={event => update({ query:event.target.value })} /></label>
      <div className="canvas-public-navigation">
        <div role="tablist" aria-label="公共素材分类" onKeyDown={navigateTabs}>
          {tabs.map(([key, label]) => <button type="button" role="tab" key={key} id={'canvas-public-tab-' + key}
            aria-selected={key === category} tabIndex={key === category ? 0 : -1} aria-controls="canvas-directory-results"
            onClick={() => selectCategory(key)}>{label}</button>)}
        </div>
        {!upcoming && !general && filterToggle}
      </div>
      {general && <div className="canvas-general-tools">
        <h3 aria-live="polite">素材列表<span className="im-general-count">{cards.length}</span></h3>
        {filterToggle}
        <span className="im-general-sort-field">
          <select className="im-general-sort" aria-label="排序方式" value={sort} onChange={event => update({ sort:event.target.value })}>
            {Object.entries(window.IMLibrary.generalSorts).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </span>
      </div>}
      {!upcoming && filtersOpen && <div className="canvas-public-facets" ref={filters}>
        <PublicFilterControls category={category}
          assets={available} facets={facets} onFacets={facets => update({ facets })}
          onClose={() => { setFiltersOpen(false); filterButton.current?.focus({ preventScroll:true }); }} />
      </div>}
      <div ref={results} className="canvas-public-results" role="tabpanel" id="canvas-directory-results" aria-labelledby={'canvas-public-tab-' + category}
        tabIndex={0}>
        {upcoming ? <PublicAssetUpcoming category={category} />
          : cards.length ? <div className="canvas-project-assets-grid">{cards.map(card => renderCard(card.file, card.images, categoryLabel, availability.markUnavailable, general ? card : null))}</div>
          : <p className="canvas-public-no-results" role="status">{!ready || availability.loading ? '正在读取公共素材…' : query || filtered ? '未找到匹配的素材' : '暂无素材'}
            {general && ready && !availability.loading && (query || filtered) &&
              <button className="canvas-general-reset" onClick={() => update({ query:'', facets:{} })}>重置搜索和筛选</button>}</p>}
      </div>
    </div>
  );
}
