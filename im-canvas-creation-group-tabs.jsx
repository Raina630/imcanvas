import React, { useState } from 'react';
import { VideoGenerationState } from './im-canvas-video-generation-state.jsx';

export const creationGroupLabel = sequence => '第 ' + Number(sequence) + ' 组';
export function creationGroupAccess(groups, isComplete) {
  const allowed = new Set();
  for (const group of groups) {
    allowed.add(group.id || group.variantId || group.entry?.script.id);
    if (!isComplete(group)) break;
  }
  return allowed;
}

// Stateless markup shared by oral and mixcut workbenches; selection stays task-owned.
export function renderCreationGroupTabs({ groups, selectedId, onSelect, idPrefix, tabListRef, disabled = false, isGroupDisabled = () => false, label = '素材组', className = '' }) {
  const idOf = item => item.id || item.variantId;
  const navigate = event => {
    const allTabs = [...event.currentTarget.parentElement.querySelectorAll('[role="tab"]')];
    const tabs = allTabs.filter((tab, index) => !tab.disabled && !isGroupDisabled(groups[index], index));
    if (!tabs.length) return;
    const index = tabs.indexOf(event.currentTarget);
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0 || disabled) return;
    event.preventDefault();
    onSelect(idOf(groups[allTabs.indexOf(tabs[next])]));
    tabs[next].focus();
    tabs[next].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  };
  return <div className={'mixcut-group-tabs' + (className ? ' ' + className : '')} role="tablist" aria-label={label} ref={tabListRef}>
    {groups.map((item, index) => {
      const id = idOf(item), selected = selectedId === id, locked = disabled || isGroupDisabled(item, index);
      return <button type="button" role="tab" className="mixcut-group-tab" key={id} id={idPrefix + '-tab-' + id}
        aria-controls={idPrefix + '-panel-' + id} aria-selected={selected} tabIndex={selected ? 0 : -1}
        disabled={locked} data-variant-id={id} onClick={() => { if (!locked) onSelect(id); }} onKeyDown={navigate}>{creationGroupLabel(item.sequence || index + 1)}</button>;
    })}
  </div>;
}

// Result groups are freely navigable, including while another group is rendering.
export function useCreationOutputGroups(scope, groups = []) {
  const [selection, setSelection] = useState(null);
  const requestedId = selection?.scope === scope ? selection.id : undefined;
  const selectedId = groups.some(group => group.id === requestedId) ? requestedId : groups[0]?.id;
  const idPrefix = 'creation-output-' + scope;
  const onSelect = id => {
    if (typeof document !== 'undefined') document.getElementById?.(idPrefix + '-panel-' + selectedId)?.querySelectorAll('video, audio').forEach(media => media.pause());
    setSelection({ scope, id });
  };
  const index = groups.findIndex(group => group.id === selectedId);
  const previousGroup = groups[index - 1], nextGroup = groups[index + 1];
  const selectGroup = group => {
    if (!group) return;
    onSelect(group.id);
    if (typeof document !== 'undefined') document.getElementById?.(idPrefix + '-tab-' + group.id)?.focus();
  };
  return { selectedId, onSelect, idPrefix, previousGroup, nextGroup,
    onPreviousGroup: () => selectGroup(previousGroup), onNextGroup: () => selectGroup(nextGroup) };
}
export function renderCreationOutputGroups({ groups, selectedId, onSelect, idPrefix, renderGroup }) {
  const activeId = groups.some(group => group.id === selectedId) ? selectedId : groups[0]?.id;
  return <>
    {renderCreationGroupTabs({ groups, selectedId: activeId, onSelect, idPrefix, label: '成品分组' })}
    {groups.map(group => <div className="dc-output-group-panel" role="tabpanel" key={group.id}
      id={idPrefix + '-panel-' + group.id} aria-labelledby={idPrefix + '-tab-' + group.id}
      hidden={group.id !== activeId} tabIndex={0}>{renderGroup(group)}</div>)}
  </>;
}
export function DrawPlaceholder({ label, number, metadata = false }) {
  return <article className={'oral-result dc-draw-queued' + (metadata ? ' mixcut-result' : '')} data-state="generating" aria-busy="true" aria-label={label + '排队中'}><div className="oral-result-body">
    <VideoGenerationState label={label} queued progress={0} />
    <div className="oral-video-preview"><span className="oral-output-number">{number}</span>
  </div><div className="oral-generation-details">{metadata && <p className="mixcut-result-meta" data-pending="true" aria-hidden="true">9:16</p>}<div className="oral-result-actions dc-output-actions" data-pending="true" aria-hidden="true" /></div></div></article>;
}
