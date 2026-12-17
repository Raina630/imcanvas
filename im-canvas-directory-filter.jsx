import React, { useLayoutEffect, useRef } from 'react';
import { CarFront, ChevronDown, Folder, Image, LayoutGrid, Users } from 'lucide-react';

function directoryLabel(folder) {
  return folder.name === '数字人素材' ? '数字人' : folder.name;
}

export function filterDirectories(directories, query) {
  if (!query) return directories;
  return directories.flatMap(directory => {
    if ([directory.name, directory.note].some(text => text?.toLowerCase().includes(query))) return [directory];
    const children = filterDirectories(directory.children || [], query);
    const samples = (directory.samples || []).filter(file =>
      [file.name, file.description, ...(file.aiTags || [])].some(text => text?.toLowerCase().includes(query)));
    return children.length || samples.length ? [{ ...directory, children, samples }] : [];
  });
}

export function collectDirectorySamples(directory) {
  const files = new Map();
  function visit(folder) {
    for (const file of folder.samples || []) files.set(file.id, file);
    for (const child of folder.children || []) visit(child);
  }
  if (directory) visit(directory);
  return Array.from(files.values());
}

const directoryIcons = { '车型素材': CarFront, '创意对标': Image, '数字人': Users };

export function DirectoryFilter({ tabs, category, subcategory, leaf, onSelect, typeFilters, typeFilter, onTypeFilter }) {
  const picker = useRef(null);
  const popupHost = useRef(null);
  useLayoutEffect(() => () => picker.current?.close(), [tabs]);

  function chooseCategory(item, trigger) {
    if (picker.current?.trigger === trigger) {
      picker.current.close(true);
      return;
    }
    picker.current?.close();
    const active = item && item.id === category?.id;
    if (!active) onSelect(item ? { category: item.id } : {});
    const branches = item?.children;
    if (!branches?.length) return;
    const path = active ? [subcategory, leaf].filter(Boolean) : [];
    picker.current = window.IMLibraryDirectoryPicker.open({
      container: popupHost.current, trigger, name: directoryLabel(item), roots: branches,
      selectedId: path.at(-1)?.id || '', path,
      children: id => branches.find(folder => folder.id === id)?.children || [],
      onSelect(id) {
        const branch = branches.find(folder => folder.id === id || folder.children?.some(child => child.id === id));
        onSelect({ category: item.id, subcategory: branch?.id, leaf: branch && branch.id !== id ? id : undefined });
        trigger.focus({ preventScroll: true });
      },
      onClose() { picker.current = null; },
    });
  }

  function switchType(event) {
    const buttons = [...event.currentTarget.querySelectorAll('[role="tab"]')];
    const index = buttons.indexOf(event.target);
    const next = {
      ArrowRight: (index + 1) % buttons.length,
      ArrowLeft: (index + buttons.length - 1) % buttons.length,
      Home: 0, End: buttons.length - 1
    }[event.key];
    if (next === undefined || index < 0) return;
    event.preventDefault();
    buttons[next].focus();
    buttons[next].click();
  }

  return <div className="canvas-directory-filter">
    <div className="canvas-directory-bar" role="group" aria-label="一级目录">
      <button type="button" aria-pressed={!category} onClick={event => chooseCategory(null, event.currentTarget)}>
        <LayoutGrid size={14} aria-hidden="true" /><span>全部</span>
      </button>
      {tabs.map(item => {
        const active = category?.id === item.id;
        const name = directoryLabel(item);
        const label = active && (leaf || subcategory)?.name || name;
        const Icon = directoryIcons[name] || Folder;
        const expandable = Boolean(item.children?.length);
        return <button type="button" key={item.id} aria-pressed={active} aria-haspopup={expandable ? 'dialog' : undefined}
          aria-expanded={expandable ? false : undefined} title={active ? [name, subcategory?.name, leaf?.name].filter(Boolean).join(' / ') : name}
          onClick={event => chooseCategory(item, event.currentTarget)} onKeyDown={event => {
            if (event.key === 'ArrowDown' && expandable) {
              event.preventDefault();
              chooseCategory(item, event.currentTarget);
            }
          }}>
          <Icon size={14} aria-hidden="true" /><span>{label}</span>{expandable && <ChevronDown size={12} aria-hidden="true" />}
        </button>;
      })}
    </div>
    <div className="canvas-assets-type-filter canvas-public-type-filter" role="tablist" aria-label="公共素材类型筛选" onKeyDown={switchType}>
      {typeFilters.map(option => <button key={option.value || 'all'} id={'canvas-public-asset-type-' + (option.value || 'all')}
        type="button" role="tab" className="canvas-assets-type-tab" aria-selected={typeFilter === option.value}
        aria-controls="canvas-directory-results" tabIndex={typeFilter === option.value ? 0 : -1}
        onClick={() => onTypeFilter(option.value)}>{option.label}</button>)}
    </div>
    <div ref={popupHost} />
  </div>;
}
