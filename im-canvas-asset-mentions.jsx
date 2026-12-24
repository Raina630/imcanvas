import { fillExample } from './im-canvas-prompt-examples.js';
import React, { Fragment, createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AudioLines, FileText, Film, Image as ImageIcon, Layers, Play, UserRound, X } from 'lucide-react';
import { assetDisplayName, assetMentionKey, toAssetReference, validMentions } from './im-canvas-asset-mentions.js';
import { filterAssetMentions, generalReferenceRows, resolveMentionDirectoryPath } from './im-canvas-asset-directory.js';
import { CanvasOverlayCamera, preservesCanvasOverlay } from './im-canvas-camera.jsx';
import { PublicAssetUpcoming, PublicSeriesCover } from './im-canvas-public-assets.jsx';
import { MentionFilters } from './im-canvas-mention-filters.jsx';
import { parseVehicleMentions } from './im-canvas-vehicle-mentions.js';
import { ConnectedThumbnail, ReferenceThumbnail } from './im-canvas-connected-previews.jsx';
export { insertConnectedMention } from './im-canvas-connected-previews.jsx';
export { validMentions } from './im-canvas-asset-mentions.js';

export const AssetMentionCatalogStatus = createContext({});
const empty = [];
const initialFilters = { source: 'mine', type: '', projectId: '', publicPath: empty, facets: {} };
const typeLabels = { image: '图片', video: '视频', audio: '音频', text: '文本', person: '数字人', group: '图片组' };
const glyphs = { image: ImageIcon, video: Film, audio: AudioLines, text: FileText, person: UserRound, group: Layers };
const tokenText = ref => '@' + ref.name;

function Thumb({ item, pickerSource }) {
  if (pickerSource === 'public' && item.coverImages?.length > 1) {
    return <span className="im-mention-thumb is-group" aria-hidden="true"><PublicSeriesCover images={item.coverImages} /></span>;
  }
  const Glyph = glyphs[item.type] || FileText;
  const image = item.type === 'video' ? item.poster : item.type === 'group' ? item.coverSrc || item.src :
    ['image', 'person'].includes(item.type) ? item.src : '';
  return <span aria-hidden="true" className={'im-mention-thumb is-' + item.type}>
    {item.type === 'audio' || item.type === 'text' ? <img className="im-mention-kind-icon" src={'assets/asset-picker/' + (item.type === 'audio' ? '35d70.svg' : '4b908.svg')} alt="" width="14" height="14" /> : <Glyph size={18} />}
    {image && <img key={image} src={image} alt="" loading="lazy" draggable="false" onError={e => { e.currentTarget.hidden = true; }} />}
    {item.type === 'video' && !image && item.src && <video muted playsInline preload="metadata" src={item.src} />}
    {item.type === 'video' && pickerSource !== 'public' && (pickerSource ? <img className="im-mention-video-play"
      src="assets/asset-picker/canvas-play.svg" alt="" />
      : <i><Play size={8} fill="currentColor" stroke="none" /></i>)}
  </span>;
}

function MentionOptionContents({ item, source }) {
  const title = item.cardTitle || (source === 'public' && item.type === 'audio' ? item.name : assetDisplayName(item.name));
  const subtitle = item.cardSubtitle || (source === 'public' ? item.folderLabel || item.detail : item.detail);
  const duration = source === 'public' && item.type === 'video' && window.IMLibrary.videoDuration(item.duration);
  const label = item.type === 'group' && item.memberCount ? item.memberCount + ' 张' : typeLabels[item.type];
  return <>
    <Thumb item={item} pickerSource={source} />
    <span className="im-mention-option-copy">
      <strong title={title}>{title}</strong>
      {subtitle && <small>{subtitle}</small>}
    </span>
    <small className="im-mention-type">{duration || label}</small>
  </>;
}

// Both the @ menu and the node reference picker use the same public result set.
function publicPicker(items, path, query, facets) {
  const category = path[0];
  if (!category || window.IMLibrary.isUpcomingCategory(category)) {
    return { candidates:empty, rows:empty, upcoming:category };
  }
  if (category === 'vehicle') {
    const shared = filterAssetMentions(items, { sourceGroup:'public' });
    const candidates = shared.filter(item => item.generalInfo);
    return { candidates, rows:generalReferenceRows(shared, { query, facets }, window.IMLibrary.generalCards) };
  }
  // Dedicated pickers such as oral B-roll supply their own directories.
  const candidates = filterAssetMentions(items, { sourceGroup:'public', query, folderIds:path });
  const rows = candidates.filter(item => Object.entries(facets).every(([key, values]) =>
    !values.length || values.some(value => item.referenceFacets?.[key]?.includes(value))));
  return { candidates, rows };
}

function Chip({ item, reference, editable, onClick, className = '', displayName = item.name, referenceThumbnail = false }) {
  const { onPreviewReference } = useContext(AssetMentionCatalogStatus);
  const standalone = !editable && Boolean(onPreviewReference);
  const openDetail = event => {
    event.preventDefault();
    event.stopPropagation();
    onPreviewReference(item, reference);
  };
  const connected = item.source === 'canvas-node';
  const isGroup = item.type === 'group';
  return <span className={'im-mention-chip' + (connected ? ' is-connected' : '') + (isGroup ? ' is-group' : '') + (className ? ' ' + className : '')} onPointerDown={e => e.stopPropagation()}
    role={standalone ? 'button' : undefined} tabIndex={standalone ? 0 : undefined} aria-haspopup={standalone ? 'dialog' : undefined}
    onKeyDown={standalone ? e => { if (e.key === 'Enter' || e.key === ' ') openDetail(e); } : undefined}
    onDoubleClick={editable ? e => e.stopPropagation() : undefined} onMouseDown={editable ? e => e.preventDefault() : undefined}
    onClick={standalone ? openDetail : onClick} title={(typeLabels[item.type] || '素材') + ' · ' + item.name}>
    {referenceThumbnail ? <ReferenceThumbnail item={item} compact /> : connected ? <ConnectedThumbnail item={item} compact />
      : <><Thumb item={item} /><Layers className="im-mention-inline-glyph" size={14} aria-hidden="true" /></>}
    <span className="im-mention-chip-copy"><span className="im-mention-chip-name">{displayName}</span></span>
    {isGroup && item.memberCount > 0 && <small className="im-mention-chip-kind" aria-label={`共 ${item.memberCount} 张图片`}>{item.memberCount}</small>}
    {editable && <span className="im-mention-chip-remove" data-remove-mention="" title={'移除 ' + item.name}>
      <X size={12} aria-hidden="true" /></span>}
  </span>;
}

export function AssetMentionPreview({ item, label = '车型素材', displayName = item?.name || label }) {
  if (item) return <Chip item={item} className="is-vehicle-preview" displayName={displayName} />;
  const fallback = { name: displayName, type: 'image' };
  return <span className="im-mention-chip is-vehicle-preview" title={label}>
    <Thumb item={fallback} /><span className="im-mention-chip-copy"><span className="im-mention-chip-name">{displayName}</span></span>
  </span>;
}

export function AssetMentionText({ value = '', mentions, assets = empty, renderText = text => text }) {
  const byKey = useMemo(() => new Map(assets.map(item => [assetMentionKey(item), item])), [assets]);
  const parts = [];
  let end = 0;
  for (const ref of validMentions(value, mentions)) {
    parts.push(<Fragment key={'text-' + end}>{renderText(value.slice(end, ref.start))}</Fragment>);
    const item = byKey.get(assetMentionKey(ref)) || ref;
    parts.push(<Chip key={'asset-' + ref.start} item={item} reference={ref} />);
    end = ref.end;
  }
  return <>{parts}{renderText(value.slice(end))}</>;
}

// Rich text is stored as plain text with UTF-16 ranges. Treat each chip as one
// DOM atom, regardless of the thumbnail or controls rendered inside it.
function readField(root) {
  const selection = root.ownerDocument.getSelection();
  let value = '', anchor = null, focus = null;
  const mentions = [];
  function boundary(node, offset) {
    if (selection?.anchorNode === node && selection.anchorOffset === offset) anchor = value.length;
    if (selection?.focusNode === node && selection.focusOffset === offset) focus = value.length;
  }
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (selection?.anchorNode === node) anchor = value.length + selection.anchorOffset;
      if (selection?.focusNode === node) focus = value.length + selection.focusOffset;
      value += node.data.replace(/\u00a0/g, ' ');
    } else if (node.dataset?.mentionRef) {
      const ref = JSON.parse(node.dataset.mentionRef);
      const start = value.length;
      value += tokenText(ref);
      mentions.push({ ...ref, start, end: value.length });
    } else if (node.nodeName === 'BR') {
      // Browsers leave a final BR as an empty line's caret target.
      if (node.nextSibling) value += '\n';
    } else {
      node.childNodes.forEach((child, index) => {
        if (index && /^(DIV|P)$/.test(child.nodeName)) value += '\n';
        boundary(node, index);
        visit(child);
      });
      boundary(node, node.childNodes.length);
    }
  }
  visit(root);
  return { value, mentions, anchor, focus };
}

// Position selection only after rebuilding the canonical flat run list.
function caretPoint(root, position) {
  let start = 0;
  for (let index = 0; index < root.childNodes.length; index++) {
    const node = root.childNodes[index];
    if (node.dataset?.mentionRef) {
      const end = start + tokenText(JSON.parse(node.dataset.mentionRef)).length;
      if (position <= end) return [root, position === start ? index : index + 1];
      start = end;
    } else {
      const text = node.nodeType === Node.TEXT_NODE ? node : node.firstChild;
      if (!text) continue;
      if (position <= start + text.length) return [text, Math.max(0, position - start)];
      start += text.length;
    }
  }
  return [root, root.childNodes.length];
}

function selectRange(root, start, end = start) {
  root.ownerDocument.getSelection()?.setBaseAndExtent(...caretPoint(root, start), ...caretPoint(root, end));
}

export function focusMentionEnd(root) {
  if (!root) return;
  root.focus({ preventScroll: true });
  const range = root.ownerDocument.createRange();
  range.selectNodeContents(root);
  range.collapse(false);
  const selection = root.ownerDocument.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

export function insertMentionTrigger(root) {
  root?.dispatchEvent(new Event('im-insert-mention-trigger'));
}

function appendPlain(fragment, text, modelCodes) {
  let end = 0;
  for (const mark of modelCodes ? parseVehicleMentions(text, modelCodes) : empty) {
    fragment.append(text.slice(end, mark.start));
    const el = document.createElement('mark');
    el.className = 'canvas-vehicle-tag';
    el.dataset.vehicleModel = mark.model;
    el.textContent = text.slice(mark.start, mark.end);
    fragment.append(el);
    end = mark.end;
  }
  if (end < text.length) fragment.append(text.slice(end));
}

function activeQuery(doc) {
  if (doc.anchor === null || doc.anchor !== doc.focus) return null;
  const end = doc.focus;
  let from = 0;
  for (const ref of doc.mentions) {
    if (ref.end <= end) from = ref.end;
    else break;
  }
  const match = /[@＠]([^@＠\r\n]*)$/.exec(doc.value.slice(from, end));
  return match ? { start: from + match.index, end, query: match[1] } : null;
}

// Mount outside the canvas' cropped and transformed layers, or inside the
// owning modal's top layer. Keep the menu visible above the mobile keyboard.
function Float({ anchor, children, popupRef, className, alignEnd = false, onKeyDown, ...props }) {
  const ref = useRef(null), reposition = useRef(null);
  const cameraView = useContext(CanvasOverlayCamera);
  const modal = anchor?.closest('dialog[open]');
  const nodeAnchor = Boolean(anchor?.closest('.canvas-node-prompt-anchor'));
  useLayoutEffect(() => {
    if (!modal) return;
    const panel = ref.current;
    panel.showPopover();
    return () => { panel.hidePopover(); };
  }, [modal]);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel || !anchor) return;
    const menuHeight = 400;
    function placeReferenceFilter() {
      const filter = panel.querySelector('.im-reference-filter-panel');
      if (!filter) return;
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop || 0;
      const bottom = top + (viewport?.height || innerHeight);
      const bounds = panel.getBoundingClientRect();
      const parentTop = bounds.top;
      const left = (viewport?.offsetLeft || 0) + 8;
      const right = left + (viewport?.width || innerWidth) - 16;
      const width = Math.min(285, bounds.width);
      filter.style.width = width + 'px';
      filter.style.left = (bounds.right + 10 + width <= right ? bounds.width + 8
        : bounds.left - 10 - width >= left ? -width - 10 : bounds.width - width - 2) + 'px';
      const filterTop = Math.max(top + 8, parentTop - 1);
      filter.style.top = (filterTop - parentTop) + 'px';
      filter.style.maxHeight = Math.max(0, bottom - filterTop - 8) + 'px';
    }
    function position() {
      const chatFooter = anchor.closest('.canvas-chat-composer')?.querySelector('.canvas-chat-composer-footer');
      const rect = (chatFooter || anchor).getBoundingClientRect();
      const promptRect = anchor.closest('.canvas-node-prompt')?.getBoundingClientRect();
      const anchorTop = alignEnd && promptRect ? promptRect.top - 4 : rect.top;
      const anchorLeft = promptRect ? promptRect.left : rect.left;
      const anchorRight = promptRect ? promptRect.right : rect.right;
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
      const right = left + (viewport?.width || innerWidth), bottom = top + (viewport?.height || innerHeight);
      const width = Math.max(0, Math.min(382, right - left - 16));
      panel.style.width = width + 'px';
      const x = alignEnd && !nodeAnchor ? anchorRight - width : anchorLeft;
      panel.style.left = Math.max(left + 8, Math.min(x, right - width - 8)) + 'px';
      if (nodeAnchor) {
        const edge = (promptRect?.top ?? rect.top) - 4;
        const height = Math.min(menuHeight, bottom - top - 16, Math.max(300, edge - top - 8));
        panel.style.height = height + 'px';
        panel.style.top = Math.max(top + 8, Math.min(edge - height, bottom - height - 8)) + 'px';
        placeReferenceFilter();
        return;
      }
      const below = bottom - rect.bottom - 14, above = anchorTop - top - 8;
      const preferAbove = alignEnd || chatFooter || promptRect;
      const opensBelow = !(preferAbove && above >= menuHeight) && (below >= menuHeight || below >= above);
      const availableHeight = Math.max(0, Math.min(bottom - top - 16, Math.max(50, opensBelow ? below : above)));
      const positionHeight = Math.min(menuHeight, availableHeight);
      const anchorGap = alignEnd && promptRect && !opensBelow ? 0 : 6;
      const panelTop = Math.max(top + 8, Math.min(bottom - positionHeight - 8,
        opensBelow ? rect.bottom + anchorGap : anchorTop - positionHeight - anchorGap));
      panel.style.height = menuHeight + 'px';
      panel.style.setProperty('--im-mention-available-height', availableHeight + 'px');
      panel.style.maxHeight = availableHeight + 'px';
      panel.style.top = panelTop + 'px';
      placeReferenceFilter();
    }
    reposition.current = position;
    position();
    const observer = new ResizeObserver(position);
    observer.observe(anchor);
    observer.observe(panel);
    const mutations = new MutationObserver(position);
    mutations.observe(panel, { childList: true, subtree: true });
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    window.visualViewport?.addEventListener('resize', position);
    window.visualViewport?.addEventListener('scroll', position);
    return () => {
      reposition.current = null;
      observer.disconnect();
      mutations.disconnect();
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('scroll', position);
    };
  }, [anchor, className, alignEnd, nodeAnchor]);
  useLayoutEffect(() => { if (nodeAnchor) reposition.current?.(); }, [cameraView, nodeAnchor]);
  if (!anchor) return null;
  return createPortal(<div {...props} ref={el => { ref.current = el; popupRef.current = el; }} data-camera-ignore=""
    popover={modal ? 'manual' : undefined}
    className={'im-mention-float ' + className} data-node-anchored={nodeAnchor || undefined} onPointerDown={e => e.stopPropagation()}
    onDoubleClick={e => e.stopPropagation()} onWheel={e => e.stopPropagation()} onKeyDown={event => {
      const close = event.key === 'Escape' && !event.defaultPrevented && ref.current.querySelector('.im-reference-filter-heading [aria-label="关闭筛选"]');
      if (close) { event.preventDefault(); event.stopPropagation(); close.click(); }
      else onKeyDown?.(event);
    }}>{children}</div>, modal || document.body);
}

export function NodeAssetMenu({ anchor, assets, references = empty, allowed, onSelect, onClose, publicOnly = false, hideTypeFilter = false, publicDirectories, initialSource = 'mine' }) {
  const popup = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!anchor) return;
    const outside = event => {
      if (popup.current && !popup.current.contains(event.target) && !anchor.contains(event.target)) closeRef.current();
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [anchor]);
  const [source, setSource] = useState(publicOnly ? 'public' : initialSource);
  const [type, setType] = useState('');
  const [projectId, setProject] = useState('');
  const [query, setQuery] = useState('');
  const [directory, setDirectory] = useState(empty);
  const [facets, setFacets] = useState({});
  const { projects = empty, directories, loading, error } = useContext(AssetMentionCatalogStatus);
  const folders = publicDirectories || directories?.public || empty;
  const path = resolveMentionDirectoryPath(folders, directory.length ? directory : folders[0] ? [folders[0].id] : empty);
  const available = useMemo(() => assets.filter(item =>
    item.source !== 'canvas-node' && allowed.includes(['person', 'group'].includes(item.type) ? 'image' : item.type)), [assets, allowed]);
  const mine = filterAssetMentions(available, { sourceGroup:'mine', type, projectId, query }).filter(item => item.type !== 'person');
  const { candidates, rows, upcoming } = source === 'public' ? publicPicker(available, path, query, facets) : { rows:mine };
  const selected = new Set(references.map(assetMentionKey));
  return <Float anchor={anchor} popupRef={popup} alignEnd className="im-mention-menu" role="dialog"
    id="canvas-node-asset-menu" aria-label="添加素材" data-canvas-side-panel="true" data-asset-source={source}
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); } }}>
    <MentionFilters source={source} onSource={setSource} publicOnly={publicOnly} hideTypeFilter={hideTypeFilter}
      type={type} onType={setType} projects={projects} projectId={projectId} onProject={setProject}
      directories={folders} path={path} onPath={setDirectory} query={query} onQuery={setQuery} searchablePublic
      facets={facets} onFacets={setFacets} assets={candidates} resultCount={rows.length} />
    <div className="im-mention-options" aria-label="匹配的素材">
      {upcoming && <PublicAssetUpcoming category={upcoming} />}
      {rows.map(item => <button type="button" className="im-mention-option" key={assetMentionKey(item)}
        aria-pressed={selected.has(assetMentionKey(item))} onClick={() => onSelect(toAssetReference(item))}>
        <MentionOptionContents item={item} source={source} />
      </button>)}
      {!upcoming && !rows.length && <p className="im-mention-empty" role="status">{source === 'mine' && loading ? '正在读取素材…' :
        source === 'mine' && error ? '素材读取失败' : '没有匹配的素材'}</p>}
    </div>
  </Float>;
}

export function AssetMentionInput({ value = '', mentions = empty, assets = empty, onChange, onSubmit, inputRef,
  modelCodes, className = '', rows = 3, placeholder, autoFocus, required, onKeyDown, onBlur, onClick, clickExample, referenceThumbnails = false, ...props }) {
  const root = useRef(null), popup = useRef(null), composing = useRef(false), savedSelection = useRef(null);
  const [hosts, setHosts] = useState(empty);
  const [query, setQuery] = useState(null), [active, setActive] = useState(0);
  const [filters, setFilters] = useState(initialFilters);
  const [pickerQuery, setPickerQuery] = useState(null);
  const { loading, error, directories, onPreviewReference, projects = empty, currentProjectId = '' } = useContext(AssetMentionCatalogStatus);
  const listId = useId();
  const byKey = useMemo(() => new Map(assets.map(item => [assetMentionKey(item), item])), [assets]);
  const keyword = (pickerQuery ?? query?.query ?? '').trim();
  const searching = Boolean(keyword);
  const open = Boolean(query);
  const requestedProjectId = filters.projectId ?? currentProjectId;
  const projectId = projects.some(project => project.id === requestedProjectId) ? requestedProjectId : '';
  const source = filters.source;
  const folders = directories?.public || empty;
  const path = useMemo(() => resolveMentionDirectoryPath(folders, filters.publicPath.length ? filters.publicPath : folders[0] ? [folders[0].id] : empty), [folders, filters.publicPath]);
  const nodeReference = Boolean(root.current?.closest('.canvas-node-prompt-anchor'));
  const { candidates, rows:choices, upcoming } = useMemo(() => {
    if (!open) return { rows:empty };
    if (source === 'public') return publicPicker(assets, path, keyword, filters.facets);
    const mine = filterAssetMentions(assets, { sourceGroup:'mine', projectId, query:keyword, type:filters.type });
    return { rows:mine.filter(item => item.type !== 'person') };
  }, [open, assets, keyword, source, filters.type, projectId, path, filters.facets]);
  const choice = Math.min(active, choices.length - 1);
  const refreshQuery = doc => {
    const next = activeQuery(doc);
    if (next && next.start !== query?.start) setFilters(initialFilters);
    if (next?.query !== query?.query || next?.start !== query?.start) setPickerQuery(null);
    setQuery(current => current?.start === next?.start && current?.end === next?.end && current?.query === next?.query ? current : next);
    setActive(0);
  };
  function changeFilters(update) {
    setActive(0);
    setFilters(current => ({ ...current, ...update }));
  }
  function focusQuery() {
    root.current.focus({ preventScroll: true });
    if (query) selectRange(root.current, query.end);
  }
  function filterKeys(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      focusQuery();
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = Array.from(popup.current.querySelectorAll(':is(button,input):not([tabindex="-1"]):not([disabled])'))
      .filter(control => control.getClientRects().length);
    if (event.target === (event.shiftKey ? controls[0] : controls.at(-1))) {
      event.preventDefault();
      event.stopPropagation();
      focusQuery();
    }
  }

  function draw(text, refs, selection) {
    const field = root.current, fragment = document.createDocumentFragment();
    const chips = [];
    let end = 0;
    for (const ref of refs) {
      appendPlain(fragment, text.slice(end, ref.start), modelCodes);
      const host = document.createElement('span');
      host.className = 'im-mention-token';
      host.contentEditable = 'false';
      host.dataset.mentionRef = JSON.stringify(toAssetReference(ref));
      host.tabIndex = 0;
      host.setAttribute('role', 'button');
      host.setAttribute('aria-haspopup', 'dialog');
      host.setAttribute('aria-label', '预览' + (typeLabels[ref.type] || '素材') + ' ' + ref.name);
      fragment.append(host);
      chips.push({ host, ref });
      end = ref.end;
    }
    appendPlain(fragment, text.slice(end), modelCodes);
    // A final BR anchors the caret on an otherwise empty last line in WebKit/Blink.
    if (text.endsWith('\n')) fragment.append(document.createElement('br'));
    field.replaceChildren(fragment);
    setHosts(chips);
    if (selection) selectRange(field, ...selection);
  }

  useLayoutEffect(() => {
    if (composing.current) return;
    const field = root.current;
    const current = readField(field);
    const refs = validMentions(value, mentions);
    const focused = document.activeElement === field && current.anchor !== null && current.focus !== null;
    // Repaint vehicle marks after ordinary edits only if the marked ranges changed.
    const vehicleParts = text => (modelCodes ? parseVehicleMentions(text, modelCodes) : empty).map(m => text.slice(m.start, m.end));
    const expected = [];
    let end = 0;
    for (const ref of refs) { expected.push(...vehicleParts(value.slice(end, ref.start))); end = ref.end; }
    expected.push(...vehicleParts(value.slice(end)));
    const actual = Array.from(field.querySelectorAll('mark'), mark => mark.textContent);
    if (current.value !== value || JSON.stringify(current.mentions) !== JSON.stringify(refs) ||
        JSON.stringify(expected) !== JSON.stringify(actual)) {
      draw(value, refs, focused ? [current.anchor, current.focus] : null);
    } else if (current.mentions.length !== hosts.length || hosts.some(({ host }) => !field.contains(host))) {
      // Native undo may restore cloned chip elements.
      draw(value, refs, focused ? [current.anchor, current.focus] : null);
    }
  }, [value, mentions, modelCodes]);

  useLayoutEffect(() => { if (autoFocus) focusMentionEnd(root.current); }, [autoFocus]);
  useLayoutEffect(() => {
    const field = root.current;
    function trigger() {
      const current = readField(field);
      const last = savedSelection.current;
      const selection = current.focus !== null ? [current.anchor, current.focus] :
        last?.value === current.value ? [last.anchor, last.focus] : [current.value.length, current.value.length];
      replace(current, Math.min(...selection), Math.max(...selection), '@', empty, true);
    }
    field.addEventListener('im-insert-mention-trigger', trigger);
    function appendConnected(event) {
      const ref = toAssetReference(event.detail), token = tokenText(ref);
      const doc = readField(field), end = doc.value.length;
      replace(doc, end, end, token, [{ ...ref, start: 0, end: token.length }]);
    }
    field.addEventListener('im-append-connected-mention', appendConnected);
    return () => {
      field.removeEventListener('im-insert-mention-trigger', trigger);
      field.removeEventListener('im-append-connected-mention', appendConnected);
    };
  });
  useEffect(() => {
    if (!query) return;
    function outside(e) {
      if (nodeReference && preservesCanvasOverlay(e)) return;
      if (!root.current?.contains(e.target) && !popup.current?.contains(e.target)) setQuery(null);
    }
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [Boolean(query), nodeReference]);
  useLayoutEffect(() => {
    const list = popup.current?.querySelector('.im-mention-options');
    const selected = list?.querySelector('[aria-selected="true"]');
    if (!selected) return;
    const row = selected.getBoundingClientRect(), bounds = list.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }, [choice, keyword, source, filters.type, projectId, path, filters.facets]);

  function replace(doc, start, end, text, inserted = empty, search = false) {
    const next = doc.value.slice(0, start) + text + doc.value.slice(end);
    const delta = text.length - (end - start);
    const refs = [...doc.mentions.filter(m => m.end <= start), ...inserted.map(m => ({ ...m, start: start + m.start, end: start + m.end })),
      ...doc.mentions.filter(m => m.start >= end).map(m => ({ ...m, start: m.start + delta, end: m.end + delta }))];
    const pos = start + text.length;
    root.current.focus({ preventScroll: true });
    draw(next, refs, [pos, pos]);
    savedSelection.current = { value: next, anchor: pos, focus: pos };
    onChange(next, refs);
    if (search) refreshQuery({ value: next, mentions: refs, anchor: pos, focus: pos });
    else setQuery(null);
  }
  function choose(item) {
    const doc = readField(root.current), ref = toAssetReference(item), text = tokenText(ref);
    if (!query || doc.value.slice(query.start + 1, query.end) !== query.query) return;
    replace(doc, query.start, query.end, text, [{ ...ref, start: 0, end: text.length }]);
  }
  function currentChip(target) {
    const host = target.closest?.('[data-mention-ref]');
    if (!host || !root.current.contains(host)) return null;
    const index = Array.from(root.current.querySelectorAll('[data-mention-ref]')).indexOf(host);
    const doc = readField(root.current), ref = doc.mentions[index];
    return { doc, ref };
  }
  function actOnChip(hit, remove) {
    if (remove) return replace(hit.doc, hit.ref.start, hit.ref.end, '');
    setQuery(null);
    root.current.focus({ preventScroll:true });
    selectRange(root.current, hit.ref.end);
    onPreviewReference(byKey.get(assetMentionKey(hit.ref)) || hit.ref, hit.ref);
  }
  function handleInput() {
    const doc = readField(root.current);
    if (doc.anchor !== null) savedSelection.current = doc;
    onChange(doc.value, doc.mentions);
    if (!composing.current) refreshQuery(doc);
  }
  function handleKey(e) {
    if (composing.current || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    const chip = currentChip(e.target);
    if (chip && ['Enter', ' ', 'Backspace', 'Delete'].includes(e.key)) {
      e.preventDefault(); e.stopPropagation(); actOnChip(chip, e.key === 'Backspace' || e.key === 'Delete'); return;
    }
    if (query && e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation(); setQuery(null); return;
    }
    if (query && ((e.key === 'Tab' && (e.shiftKey || !choices.length)) || (e.altKey && e.key === 'ArrowDown'))) {
      e.preventDefault(); e.stopPropagation();
      popup.current?.querySelector('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
      return;
    }
    if (query && choices.length && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(e.key) &&
        !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Enter' || e.key === 'Tab') { if (!e.repeat) choose(choices[choice]); }
      else setActive((choice + (e.key === 'ArrowDown' ? 1 : choices.length - 1)) % choices.length);
      return;
    }
    if (query && !choices.length && e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault(); e.stopPropagation(); setQuery(null); return;
    }
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (onSubmit && !e.shiftKey) { if (!e.repeat && value.trim()) onSubmit(e); }
      else {
        const doc = readField(root.current);
        replace(doc, Math.min(doc.anchor, doc.focus), Math.max(doc.anchor, doc.focus), '\n');
      }
    }
  }
  function copy(e, cut) {
    const doc = readField(root.current);
    if (doc.anchor === null || doc.focus === null || doc.anchor === doc.focus) return;
    const start = Math.min(doc.anchor, doc.focus), end = Math.max(doc.anchor, doc.focus);
    const text = doc.value.slice(start, end);
    const refs = doc.mentions.filter(m => m.start >= start && m.end <= end).map(m => ({ ...m, start: m.start - start, end: m.end - start }));
    e.preventDefault();
    e.clipboardData.setData('text/plain', text);
    if (refs.length) e.clipboardData.setData('application/x-im-asset-mentions', JSON.stringify(refs));
    if (cut) replace(doc, start, end, '');
  }
  function paste(e) {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
    let refs = [];
    try {
      refs = validMentions(text, JSON.parse(e.clipboardData.getData('application/x-im-asset-mentions')))
        .filter(m => byKey.has(assetMentionKey(m))).map(m => ({
          ...toAssetReference(m.source === 'canvas-node' ? m : { ...byKey.get(assetMentionKey(m)), sourceGroup:m.sourceGroup }),
          start: m.start, end: m.end,
        }));
    } catch { /* External plain text has no attachment metadata. */ }
    const doc = readField(root.current);
    replace(doc, Math.min(doc.anchor, doc.focus), Math.max(doc.anchor, doc.focus), text, refs, !refs.length);
  }

  return <>
    <div {...props} ref={el => { root.current = el; if (typeof inputRef === 'function') inputRef(el); else if (inputRef) inputRef.current = el; }}
      contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-required={required || undefined}
      aria-autocomplete="list" aria-controls={query ? listId : undefined}
      aria-keyshortcuts={query ? 'Shift+Tab Alt+ArrowDown' : undefined}
      aria-activedescendant={query && choice >= 0 ? listId + '-' + choice : undefined}
      className={'im-mention-input ' + className} data-placeholder={placeholder} aria-placeholder={placeholder || props['aria-placeholder']}
      data-empty={!value} style={{ '--im-mention-rows': rows, ...props.style }} onInput={handleInput} onKeyDown={handleKey}
      onKeyUp={e => {
        if (!composing.current && query && ['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) refreshQuery(readField(root.current));
      }}
      onSelect={() => { const doc = readField(root.current); if (doc.focus !== null) savedSelection.current = doc; }}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; handleInput(); }}
      onMouseDown={e => { if (currentChip(e.target)) e.preventDefault(); }}
      onClick={e => {
        const hit = currentChip(e.target);
        if (hit) { e.stopPropagation(); actOnChip(hit, Boolean(e.target.closest('[data-remove-mention]'))); }
        else {
          if (query) refreshQuery(readField(root.current));
          if (clickExample && !composing.current) {
            const doc = readField(root.current);
            fillExample(e, value || doc.value, clickExample, text => replace(doc, 0, 0, text));
          }
          onClick?.(e);
        }
      }}
      onBlur={e => {
        if (root.current?.contains(e.relatedTarget) || popup.current?.contains(e.relatedTarget)) return;
        if (e.relatedTarget?.closest?.('.im-asset-detail')) return;
        setQuery(null); onBlur?.(e);
      }} onCopy={e => copy(e, false)} onCut={e => copy(e, true)} onPaste={paste}
      onDrop={e => { e.preventDefault(); const text = e.dataTransfer.getData('text/plain'); if (text) document.execCommand('insertText', false, text); }} />
    {hosts.map(({ host, ref }, index) => createPortal(<Chip editable referenceThumbnail={referenceThumbnails} item={byKey.get(assetMentionKey(ref)) || ref}
      displayName={referenceThumbnails ? assetDisplayName(ref.name) : undefined}
      onClick={e => {
        e.stopPropagation();
        const hit = currentChip(host);
        if (hit) actOnChip(hit, Boolean(e.target.closest('[data-remove-mention]')));
      }} />, host, index))}
    {query && <Float anchor={root.current} popupRef={popup} className="im-mention-menu" data-asset-source={source} onMouseDown={e => e.preventDefault()}
      onKeyDown={filterKeys} onBlur={event => {
        if (event.relatedTarget && !popup.current?.contains(event.relatedTarget) && !root.current?.contains(event.relatedTarget)) {
          setQuery(null);
          onBlur?.(event);
        }
      }}>
      <MentionFilters source={source} onSource={source => { setPickerQuery(null); changeFilters({ source }); }} type={filters.type}
        projects={projects} projectId={projectId} onProject={projectId => changeFilters({ projectId })}
        onReturnToInput={focusQuery} onType={type => changeFilters({ type })} path={path} onPath={publicPath => changeFilters({ publicPath })}
        directories={folders} query={pickerQuery ?? query.query} onQuery={value => { setPickerQuery(value); setActive(0); }} searchablePublic searchableCanvas={false}
        facets={filters.facets} onFacets={facets => changeFilters({ facets })}
        assets={candidates} resultCount={choices.length} />
      <div id={listId} role="listbox" aria-label="匹配的素材" className="im-mention-options">
        {upcoming && <PublicAssetUpcoming category={upcoming} />}
        {choices.map((item, index) => <div key={assetMentionKey(item)} role="option" aria-selected={index === choice} id={listId + '-' + index}
          className="im-mention-option" onMouseMove={() => setActive(index)} onClick={() => choose(item)}>
          <MentionOptionContents item={item} source={source} />
        </div>)}
      </div>
      {!upcoming && !choices.length && <p className="im-mention-empty" role="status">{source === 'mine' && loading ? '正在读取素材…'
        : (searching || filters.type || Object.values(filters.facets).some(values => values.length)) ? '没有找到匹配的素材' : source === 'mine' && projectId ? '此画布暂无素材'
        : source === 'public' && path.length ? '此目录暂无素材' : '此素材库暂无素材'}</p>}
      {source === 'mine' && error && <p role="status">{error}</p>}
    </Float>}
  </>;
}
