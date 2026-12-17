import React, { useEffect, useMemo, useRef, useState } from 'react';
import { filterDirectories } from './im-canvas-directory-filter.jsx';
import { indexPublicMentionCatalog } from './im-canvas-asset-directory.js';
import { PublicFilterControls } from './im-canvas-public-filter-controls.jsx';
import { useAssetAvailability } from './im-canvas-asset-availability.js';

function filterPublicReferenceFacets(items, facets) {
  return items.filter(item => Object.entries(facets).every(([key, values]) =>
    !values.length || values.some(value => item.referenceFacets?.[key]?.includes(value))));
}

const categories = [['general', '通用'], ['vehicle', '车型'], ['creative', '创意'], ['people', '数字人']];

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

export function PublicAssetBrowser({ catalog, people, ready, view, onView, allowsReference, typeOf, renderHeader, renderCard }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterButton = useRef(null), filters = useRef(null), host = useRef(null), directoryPicker = useRef(null), results = useRef(null);
  const tabs = categories.filter(([key]) => catalog.some(root => root.category === key));
  const category = tabs.some(([key]) => key === view.category) ? view.category : tabs[0]?.[0];
  const roots = useMemo(() => catalog.filter(root => root.category === category), [catalog, category]);
  const branches = useMemo(() => roots.flatMap(root => root.children || []), [roots]);
  const branch = branches.find(folder => folder.id === view.folder || folder.children?.some(child => child.id === view.folder));
  const folder = branch?.children?.find(child => child.id === view.folder) || branch;
  const scope = folder ? [folder] : roots;
  const query = view.query.trim().toLowerCase();
  const facets = view.facets;
  const filtered = Object.values(facets).some(values => values.length);
  const filesIn = folders => indexPublicMentionCatalog(folders).items.filter(allowsReference);
  const candidates = filesIn(scope);
  const peopleCandidates = category === 'people' && !folder ? people.filter(allowsReference) : [];
  const availability = useAssetAvailability([...candidates, ...peopleCandidates], file => file.type === 'group' ? 'group' : typeOf(file));
  const available = candidates.filter(availability.available);
  const searched = query ? filesIn(filterDirectories(scope, query)).filter(availability.available) : available;
  const scopedPeople = peopleCandidates.filter(availability.available);
  const assets = [...available, ...scopedPeople];
  const matches = filterPublicReferenceFacets([...searched.filter(file => !filtered || file.type !== 'group'), ...scopedPeople.filter(person =>
    !query || [person.name, person.detail].some(text => text?.toLowerCase().includes(query)))], facets);
  const cards = overviewCards(matches, available, Boolean(query || filtered));
  const categoryLabel = tabs.find(([key]) => key === category)?.[1];
  const update = changes => onView(old => ({ ...old, ...changes }));
  useEffect(() => { if (results.current) results.current.scrollTop = 0; }, [category, folder, query, facets]);
  useEffect(() => () => directoryPicker.current?.close(), [branches]);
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
    update({ category:key, folder:'', facets:{} });
  }
  function chooseDirectory(event) {
    if (directoryPicker.current) { directoryPicker.current.close(true); return; }
    const trigger = event.currentTarget;
    directoryPicker.current = window.IMLibraryDirectoryPicker.open({
      container:host.current, trigger, name:categoryLabel, roots:branches, selectedId:folder?.id || '',
      path:branch && branch !== folder ? [branch] : [], children:id => branches.find(item => item.id === id)?.children || [],
      onSelect:id => { update({ folder:id }); trigger.focus({ preventScroll:true }); },
      onClose:() => { directoryPicker.current = null; }
    });
  }
  function navigateTabs(event) {
    const at = tabs.findIndex(([key]) => key === category);
    const next = { ArrowRight:(at + 1) % tabs.length, ArrowLeft:(at + tabs.length - 1) % tabs.length, Home:0, End:tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectCategory(tabs[next][0]);
    event.currentTarget.querySelectorAll('[role="tab"]')[next].focus();
  }
  return <>
    {renderHeader(<button type="button" className="canvas-public-folders" aria-haspopup="dialog" disabled={!branches.length}
      aria-label={'选择公共素材目录' + (folder ? '：' + folder.name : '')} title={folder?.name || '选择目录'} onClick={chooseDirectory}>
      <img src="assets/audio-node/settings-chevron.svg" alt="" /></button>)}
    <div ref={host} />
    <div className="canvas-public-body" onKeyDown={event => {
      if (event.key === 'Escape' && filtersOpen) {
        event.preventDefault(); event.stopPropagation(); setFiltersOpen(false); filterButton.current?.focus();
      }
    }}>
      <label className="canvas-assets-search canvas-public-search"><img src="assets/project-assets/search.svg" alt="" />
        <input type="search" aria-label="按名称、关键词搜索公共素材" placeholder="素材名称、关键词" value={view.query}
          onChange={event => update({ query:event.target.value, folder:'' })} /></label>
      <div className="canvas-public-navigation">
        <div role="tablist" aria-label="公共素材分类" onKeyDown={navigateTabs}>
          {tabs.map(([key, label]) => <button type="button" role="tab" key={key} id={'canvas-public-tab-' + key}
            aria-selected={key === category} tabIndex={key === category ? 0 : -1} aria-controls="canvas-directory-results"
            onClick={() => selectCategory(key)}>{label}</button>)}
        </div>
        <button type="button" className="canvas-public-filter" ref={filterButton} aria-label={filtered ? '筛选公共素材（已筛选）' : '筛选公共素材'}
          aria-expanded={filtersOpen} aria-controls="canvas-public-filter-fields" disabled={!category}
          onClick={() => setFiltersOpen(open => !open)}>
          <img src={filtersOpen || filtered ? 'assets/asset-picker/27e3b.svg' : 'assets/node-list/filter.svg'} alt="" /></button>
      </div>
      {filtersOpen && <div className="canvas-public-facets" ref={filters}>
        <PublicFilterControls category={category}
          assets={assets} facets={facets} onFacets={facets => update({ facets })}
          onClose={() => { setFiltersOpen(false); filterButton.current?.focus({ preventScroll:true }); }} />
      </div>}
      <div ref={results} className="canvas-public-results" role="tabpanel" id="canvas-directory-results" aria-labelledby={'canvas-public-tab-' + category}
        tabIndex={0}>
        {cards.length ? <div className="canvas-project-assets-grid">{cards.map(({ file, images }) => renderCard(file, images, categoryLabel, availability.markUnavailable))}</div>
          : <p className="canvas-public-no-results" role="status">{!ready || availability.loading ? '正在读取公共素材…' : query || filtered ? '未找到匹配的素材' : '暂无素材'}</p>}
      </div>
    </div>
  </>;
}
