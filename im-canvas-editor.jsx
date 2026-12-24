// Source for the offline editor bundle. Build with React 18.3.1, react-dom 18.3.1
// and lucide-react 0.475.0 installed:
// esbuild im-canvas-editor.jsx --bundle --minify --charset=utf8 --outfile=im-canvas-editor.js
import React, { useCallback, useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { advanceAgentTasks } from './im-canvas-agent-plan.js';
import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';
import { composeLegacyHumanViews, createHumanAssetGroup } from './im-canvas-human-asset.js';
import { resolveNodeSettings } from './im-canvas-node-settings.jsx';
import { resolveAudioSettings } from './im-canvas-audio-settings.jsx';
import { AudioNodeIcon, AudioTrimControls, createTrimmedAudio } from './im-canvas-audio-node.jsx';
import { AssetMentionCatalogStatus, NodeAssetMenu, AssetMentionInput, AssetMentionText } from './im-canvas-asset-mentions.jsx';
import { assetMentionKey, referenceDetailFile, toAssetReference, useAssetMentionCatalog } from './im-canvas-asset-mentions.js';
import { useAssetAvailability } from './im-canvas-asset-availability.js';
import { matchNodeAssets } from './im-canvas-asset-match.js';
import InlineName from './im-canvas-inline-name.jsx';
import { TextAssetPreview } from './im-canvas-text-actions.jsx';
import { NodeDownload } from './im-canvas-download.jsx';
import { CanvasToolbar } from './im-canvas-toolbar.jsx';
import { finishReadyGenerations, useCanvasExecution } from './im-canvas-group-execution.jsx';
import { appendCanvasNodes } from './im-canvas-node-names.js';
import { imageSeriesLayout } from './im-canvas-image-series.js';
import { canvasHistoryReducer, createCanvasHistory } from './im-canvas-history.js';
import { AssetProjectFilter } from './im-canvas-asset-project-filter.jsx';
import { collectDirectorySamples } from './im-canvas-directory-filter.jsx';
import { PublicAssetBrowser, PublicSeriesCover } from './im-canvas-public-assets.jsx';
import { MediaNodeBody, MediaNodeThumbnail, NodeMediaUpload, mediaNodeKind } from './im-canvas-media-node.jsx';
import { NodeViewer } from './im-canvas-node-viewer.jsx';
import { BrowserNode } from './im-canvas-browser-node.jsx';
import { browserNodeMinimum } from './im-canvas-browser-node.js';
import { ClipImportPanel, ClipNodeCard, ClipNodePrompt, ClipNodeUpload, ClipStudio, clipVideoLimit, prepareClipImport } from './im-canvas-clip-node.jsx';
import { CanvasOverlayCamera, canvasPanPointer, preservesCanvasOverlay, useCanvasCamera, DEFAULT_CANVAS_ZOOM, MIN_ZOOM, MAX_ZOOM } from './im-canvas-camera.jsx';
import { dragGeometry, snapDrag } from './im-canvas-alignment.js';
import { arrangeCanvasNodes } from './im-canvas-auto-layout.js';
import {useViewOptions} from './im-canvas-view-options.jsx';
import { ViewControls } from './im-canvas-view-controls.jsx';
import { CanvasMinimap } from './im-canvas-minimap.jsx';
import { referenceTypes } from './im-canvas-node-references.jsx';
import { ConnectedNodePrompt, NodePromptEditor } from './im-canvas-node-prompt.jsx';
import { CanvasPromptLibrary } from './im-canvas-prompt-library-panel.jsx';
import { canvasNodeOutput, cleanDisconnectedAssets, connectedAssets } from './im-canvas-connected-assets.js';
import { ConnectedMediaPreview, usePreviewSource } from './im-canvas-connected-previews.jsx';
import { agentTaskActive, draftFromNode, promptValue } from './im-canvas-generation-draft.js';
import { ScreenplayCard, ScreenplayStudio, screenplayAssets } from './im-canvas-screenplay.jsx';
import { isScreenplayNode, screenplayTitle } from './im-canvas-screenplay.js';
import { TextPromptEditor } from './im-canvas-text-prompt.jsx';
import { defaultTextFontSize, TextNodeInfo } from './im-canvas-text-node-info.jsx';
import { StoryboardCard, StoryboardEditor } from './im-canvas-storyboard.jsx';
import { resolveStoryboardForm, resolveStoryboardPlan } from './im-canvas-storyboard.js';
import { expandStoryboardShots, storyboardIsExpanded } from './im-canvas-storyboard-expansion.js';
import { finishStoryboardWorkflows } from './im-canvas-storyboard-workflow.js';
import { ColorLabelPicker, ColorMark, labelColor } from './im-canvas-color-labels.jsx';
import { OpenCanvasDocument } from './im-canvas-open-document.jsx';
import { CanvasShare } from './im-canvas-share.jsx';
import { AccountMenu, useAccountTheme } from './im-canvas-account-menu.jsx';
import { AccountFeedbackDialog, AccountGenerationConfirmDialog, AccountPreferencesDialog,
  defaultAccountPreferences, loadAccountPreferences, loadAccountShortcuts, shortcutMatches } from './im-canvas-account-panels.jsx';
import ProjectSwitcher, { useCanvasProjects } from './im-canvas-project-switcher.jsx';
import { CanvasProjectEditDialog } from './im-canvas-project-edit-dialog.jsx';
import { shareRequest } from './im-canvas-shared-document.js';
import CanvasSelect from './im-canvas-select.jsx';
import { defaultNodeDimensions, freeCardPosition, groupBounds, groupFrameBounds, humanGroupFrames, nodeBounds, nodeSize, restoreNodeLayout } from './im-canvas-human-nodes.js';
import { appendNightBatch } from './im-canvas-night-batch-graph.js';
import { useNightBatchJobs } from './im-canvas-night-batch-jobs.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';
import { prefillMockOralTasks } from './im-canvas-oral-demo-prefill.js';
import { isProductionControlNode } from './im-canvas-production-nodes.jsx';
import { DailyCreationList, DailyCreationPage } from './im-canvas-daily-creation.jsx';
import { DailyCreationDatePicker } from './im-canvas-daily-date-picker.jsx';
import { resetDailyProgress, resetDailyDownstream, commitDailyScriptDraft } from './im-canvas-daily-reset.js';
import { useProductionExecution } from './im-canvas-production-execution.jsx';
import { useOralProduction, productionTimeline, applyRegisteredOralConfig } from './im-canvas-production-jobs.js';
import { useGraphicProduction } from './im-canvas-graphic-jobs.jsx';
import { regenerateDailyGraphicTask } from './im-canvas-graphic-task-source.js';
import { ImageRepaintDialog } from './im-canvas-image-repaint.jsx';
import { imageNodeVersion, adoptNodeRepaint } from './im-canvas-image-version.js';
import { useMixcutProduction, applyRegisteredMixcutConfig } from './im-canvas-mixcut-jobs.js';
import { mixcutMockCopy, mixcutPresentation } from './im-canvas-mixcut-input.js';
import { migrateMixcutCopy } from './im-canvas-mixcut-copy-migration.js';
import { normalizeProductionType } from './im-canvas-production-types.js';
import { SCHEDULE_SOURCE, BUSINESS_TIME_ZONE, businessDate, normalizeScheduleRows,
  confirmProductionTasks, normalizeProductionEdits, approveProductionScripts, detachProductionCopy,
  ensureDailyTask, updateDailyTaskBrief, regenerateDailyTask, restoreDailyCreationCanvas, parseDailyCreationEntry, dailyCreationHash, isCurrentDailyMixcutScript, createDailyMixcutResolver } from './im-canvas-production-workflow.js';
import {
  ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, BookOpen, Bot, CalendarDays, Check, ChevronDown, File, FileText, Filter,
  Film, FolderOpen, Globe, Hourglass, Image, Layers, Library, Maximize2,
  LockKeyhole, MessageCircle, Moon, MousePointer2, Music, PanelsTopLeft, Pencil, Play, Plus,
  RefreshCw, Search, Share2, Sparkles, Trash2, Type,
  Upload, UserRound, Video, X,
} from 'lucide-react';

const iconMap = {
  'arrow-left': ArrowLeft, 'arrow-right': ArrowRight, 'arrow-up': ArrowUp, bot: Bot,
  'book-open': BookOpen, 'calendar-days': CalendarDays, 'chevron-down': ChevronDown, file: File, 'file-text': FileText,
  film: Film, 'folder-open': FolderOpen, globe: Globe, hourglass: Hourglass,
  image: Image, layers: Layers, library: Library,
  'message-circle': MessageCircle, moon: Moon, 'mouse-pointer-2': MousePointer2,
  music: Music, 'panels-top-left': PanelsTopLeft, pencil: Pencil, play: Play, plus: Plus,
  search: Search, 'share-2': Share2,
  filter: Filter, lock: LockKeyhole, sparkles: Sparkles, type: Type,
  upload: Upload, 'user-round': UserRound, video: Video,
  x: X,
};

function Icon({ name, size = 16, style }) {
  const Glyph = iconMap[name] || File;
  return <Glyph size={size} strokeWidth={1.8} stroke={name === 'play' ? 'none' : 'currentColor'} fill={name === 'play' ? 'currentColor' : 'none'} style={style} aria-hidden="true" />;
}

function SelectionGroupIcon({ separate = false }) {
  return <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.1"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {separate ? <path d="M1.5 5V2.5a1 1 0 0 1 1-1H5m5 0h2.5a1 1 0 0 1 1 1V5m0 5v2.5a1 1 0 0 1-1 1H10m-5 0H2.5a1 1 0 0 1-1-1V10" />
      : <rect x="1.5" y="1.5" width="12" height="12" rx="2" />}
    <rect x="3.8" y="3.8" width="3" height="3" rx=".65" />
    <rect x="8.2" y="8.2" width="3" height="3" rx=".65" />
  </svg>;
}

function selectionFromNodes(nodes, individualGroups = new Set()) {
  const nodeIds = [], groupIds = new Set();
  for (const node of nodes) {
    if (node.groupId && !individualGroups.has(node.groupId)) groupIds.add(node.groupId);
    else nodeIds.push(node.id);
  }
  return { nodeIds, groupIds: [...groupIds] };
}

function NodePickerIcon({ name }) {
  if (name === 'browser') return <span className="canvas-node-picker-icon" aria-hidden="true"><Globe size={23} /></span>;
  const src = name === 'image' ? 'assets/image-node/menu-image.svg'
    : name === 'audio' ? 'assets/audio-node/picker.svg'
    : name === 'edit' ? 'assets/clip-node/menu.svg' : `assets/node-picker/${name}.svg`;
  return <span className="canvas-node-picker-icon" aria-hidden="true"><img src={src} alt="" draggable={false} /></span>;
}

const mediaKinds = ['图片', '视频', '音频'];
const cardKinds = ['文本', '分镜', ...mediaKinds, '剪辑', '浏览器'];
const GRID_BASE_WORLD_PITCH = 20 / DEFAULT_CANVAS_ZOOM;
const GRID_TARGET_SCREEN_PITCH = 24;
const GRID_MIN_SCREEN_PITCH = 17;
const GRID_MAX_SCREEN_PITCH = 35;
const nodeTitle = node => node.title || node.humanPromptTitle || (node.kind === '剪辑' ? '剪辑台' : node.kind + '节点');
const newNodeContent = kind => cardKinds.includes(kind) ? '' : '新建' + kind + '节点';
function nearestGridLevel(scale) {
  return Math.round(Math.log2(GRID_TARGET_SCREEN_PITCH / (GRID_BASE_WORLD_PITCH * scale)));
}
function stabilizeGridLevel(scale, currentLevel) {
  let level = currentLevel;
  let pitch = GRID_BASE_WORLD_PITCH * scale * 2 ** level;
  while (pitch < GRID_MIN_SCREEN_PITCH) { level += 1; pitch *= 2; }
  while (pitch > GRID_MAX_SCREEN_PITCH) { level -= 1; pitch /= 2; }
  return level;
}
function connectionPath(start, end) {
  const bend = Math.max(28, Math.abs(end.x - start.x) / 2);
  const startBend = start.side === 'left' ? -bend : bend;
  const endBend = end.side === 'right' ? bend : -bend;
  return `M ${start.x} ${start.y} C ${start.x + startBend} ${start.y}, ${end.x + endBend} ${end.y}, ${end.x} ${end.y}`;
}

function ToolPanelHeader({ title, titleControl, count, children, onClose, closeIcon = <Icon name="x" size={18} /> }) {
  return <div className="canvas-node-list-header">
    {titleControl || <div className="canvas-node-list-title">{title}{count!=null && <small className="nb-task-total">{count}</small>}</div>}
    <div className="canvas-node-list-tools">{children}
      <button type="button" aria-label={'关闭' + title} onClick={onClose}>{closeIcon}</button>
    </div>
  </div>;
}

const nodeListType = node => isScreenplayNode(node) ? screenplayTitle : node.kind;
const nodeListTypes = [
  { value: '', label: '全部' },
  ...['文本', '图片', '视频', '音频'].map(kind => ({ value: kind, label: kind })),
  { value: '分镜', label: '分镜故事版' },
  { value: screenplayTitle, label: screenplayTitle },
  { value: '剪辑', label: '剪辑台' },
  { value: '浏览器', label: '浏览器' },
];
const nodeListIcons = { 文本: 'text', 音频: 'audio', 分镜: 'storyboard', 剪辑: 'clip' };

function NodeListEmpty({ children }) {
  return <div className="canvas-node-list-empty" role="status">
    <span className="canvas-node-list-empty-icon"><img src="assets/node-list/empty.svg" alt="" /></span>
    {children}
  </div>;
}

function NodeListItems({ nodes, groupNames, groupColors, selection, collapsedGroups, toggleGroup, locateNode, locateGroup, getNodeIcon, publicFiles }) {
  const rows = [], groups = new Map();
  nodes.forEach(node => {
    const entry = { node };
    if (!node.groupId) { rows.push(entry); return; }
    if (!groups.has(node.groupId)) {
      const group = { id: node.groupId, children: [] };
      groups.set(group.id, group);
      rows.push(group);
    }
    groups.get(node.groupId).children.push(entry);
  });
  function nodeRow({node}) {
    const name = nodeTitle(node);
    const selected = selection.nodeIds.includes(node.id);
    const color = labelColor(node.labelColor);
    const icon = nodeListIcons[node.kind];
    return <div key={'node-' + node.id} className={'canvas-node-list-row' + (selected ? ' selected' : '')}>
      <button type="button" data-list-node={node.id} className="canvas-node-list-item"
        aria-label={name} aria-pressed={selected}
        aria-description={'节点颜色，' + (color?.label || '无颜色')}
        onClick={() => locateNode(node)}>
        <span className="canvas-node-list-icon" aria-hidden="true">{['图片', '视频', '数字人'].includes(node.kind)
          ? <MediaNodeThumbnail node={node} publicFiles={publicFiles} />
          : isScreenplayNode(node) ? <img src={screenplayAssets + 'title.svg'} alt="" />
            : icon ? <img className={icon === 'audio' ? 'canvas-node-list-audio-icon' : undefined} src={'assets/node-list/' + icon + '.svg'} alt="" />
            : <Icon name={getNodeIcon(node.kind)} size={22} />}</span>
        <span className="canvas-node-list-name">{name}</span>
        {color && <span className="canvas-node-list-color-mark" title={color.label} aria-hidden="true"
          style={{ backgroundColor: color.dot }} />}
      </button>
    </div>;
  }
  return <div className="canvas-node-list-items">{rows.map(row => {
    if (row.node) return nodeRow(row);
    const name = groupNames.byId[row.id], color = labelColor(groupColors[row.id]);
    const selected = selection.groupIds.includes(row.id);
    const expanded = !collapsedGroups.has(row.id);
    const childrenId = 'canvas-node-list-children-' + encodeURIComponent(row.id);
    const toggleLabel = (expanded ? '收起' : '展开') + name;
    return <div className="canvas-node-list-group" key={'group-' + row.id} role="group" aria-label={name}>
      <div className="canvas-node-list-group-heading">
        <button type="button" className="canvas-node-list-disclosure" aria-label={toggleLabel} title={toggleLabel}
          aria-expanded={expanded} aria-controls={childrenId} onClick={() => toggleGroup(row.id)}>
          <img src="assets/audio-node/settings-chevron.svg" alt="" />
        </button>
        <button type="button" data-list-group={row.id} className={'canvas-node-list-group-name' + (selected ? ' selected' : '')} aria-label={name}
          aria-pressed={selected} aria-expanded={expanded} aria-controls={childrenId}
          aria-description={'组颜色，' + (color?.label || '无颜色')}
          onClick={event => {
            toggleGroup(row.id);
            locateGroup(row.id);
            if (event.detail === 0) event.currentTarget.focus({preventScroll:true});
          }}>
          <span className="canvas-node-list-name">{name}</span>
          {color && <span className="canvas-node-list-color-mark" title={color.label} aria-hidden="true"
            style={{ backgroundColor: color.dot }} />}
        </button>
      </div>
      <div id={childrenId} className="canvas-node-list-children" hidden={!expanded}>{expanded && row.children.map(nodeRow)}</div>
    </div>;
  })}</div>;
}

function FilterableNodeList({ nodes, collapsedGroups, toggleGroup, ...rowProps }) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [collapsedMatches, setCollapsedMatches] = useState(() => new Set());
  if (!nodes.length) return <NodeListEmpty>暂无内容</NodeListEmpty>;

  const needle = query.trim().toLowerCase();
  const filtering = Boolean(needle || kind);
  const matches = filtering ? nodes.filter(node => (!kind || nodeListType(node) === kind)
    && nodeTitle(node).toLowerCase().includes(needle)) : nodes;
  const options = new Map(nodeListTypes.map(option => [option.value, option]));
  for (const node of nodes) {
    const type = nodeListType(node);
    if (type && !options.has(type)) options.set(type, { value: type, label: type });
  }
  const selectedType = options.get(kind);

  return <>
    <div className="canvas-node-list-search-row" role="group" aria-label="搜索节点">
      <label className="canvas-assets-search canvas-node-list-search"><img src="assets/asset-picker/3950c.svg" alt="" />
        <input type="search" aria-label="搜索节点名称" placeholder="节点名称" value={query} onChange={event => {
          setQuery(event.target.value);
          setCollapsedMatches(new Set());
        }} />
      </label>
      <CanvasSelect className="canvas-node-list-type-filter" compact
        icon={<img src={kind ? 'assets/node-list/filter-active.svg' : 'assets/node-list/filter.svg'} alt="" />}
        checkIcon={<img src="assets/node-list/check.svg" alt="" />}
        menuClassName="canvas-node-list-filter-menu" menuWidth={160} menuMaxHeight={356} menuGap={3}
        ariaLabel={'筛选节点类型，当前：' + (selectedType?.label || kind)} value={kind}
        options={[...options.values()]}
        onChange={value => { setKind(value); setCollapsedMatches(new Set()); }} />
    </div>
    <div className="canvas-node-list-results" role="region" aria-label="节点列表结果" tabIndex={0}>
      {!matches.length
        ? <NodeListEmpty>没有匹配的节点</NodeListEmpty>
        : <NodeListItems {...rowProps} nodes={matches} collapsedGroups={filtering ? collapsedMatches : collapsedGroups}
            toggleGroup={filtering ? id => setCollapsedMatches(previous => toggledGroup(previous, id)) : toggleGroup} />}
    </div>
  </>;
}

function toggledGroup(previous, id) {
  const next = new Set(previous);
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
}

function assetType(file) {
  if (file.assetType) return file.assetType;
  if (window.IMCanvasProjectFiles.isTextAsset(file)) return 'text';
  return file.type === 'digital-human' ? 'person' : window.IMLibrary.fileType(file);
}

const assetTypeLabels = { image: '图片', video: '视频', audio: '音频', text: '文本', person: '数字人' };
const publicTypeFilters = ['', 'image', 'video', 'audio', 'text'].map(value => ({ value, label: assetTypeLabels[value] || '全部' }));
const assetTypeFilters = ['', 'text', 'image', 'video', 'audio'].map(value => ({ value, label: assetTypeLabels[value] || '全部' }));
const canvasAssetDragType = 'application/x-im-canvas-asset';

function formatAssetGeneratedAt(file) {
  const timestamp = Number(file.createdAt ?? file.generatedAt ?? String(file.id || '').split('-')[0]);
  return Number.isFinite(timestamp) && timestamp > 0
    ? new Date(timestamp).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '生成时间未记录';
}

function AssetCard({ file, owner, onPreview, onAdd, onDragStart, onDragEnd, onUnavailable, targetName, referenced, showTypeLabel = false, groupImages, tags, generalCard }) {
  const type = assetType(file);
  const [failedPoster, setFailedPoster] = useState(null);
  const label = generalCard?.title || file.name;
  const badge = generalCard && (groupImages ? groupImages.length + ' 张' : type === 'video' ? window.IMLibrary.videoDuration(file.duration) : '');
  return <div className="canvas-project-asset-card">
    <button type="button" className="canvas-asset-preview-trigger" draggable="true"
      onDragStart={event => onDragStart?.(event, file)} onDragEnd={onDragEnd}
      onClick={() => onPreview(file)} aria-description={owner ? owner + '。可拖动到画布创建对应节点' : '可拖动到画布创建对应节点'}
      aria-label={(type === 'video' || type === 'audio' ? '全屏播放：' : '全屏查看：') + label}>
      <div className="canvas-project-asset-preview">
        {showTypeLabel && !groupImages && type !== 'image' && type !== 'video' &&
          <span className="canvas-project-asset-type-tag">{assetTypeLabels[type] || '其他'}</span>}
        {badge && <span className="canvas-general-badge">{badge}</span>}
        {groupImages?.length > 1 ? <PublicSeriesCover images={groupImages} onUnavailable={onUnavailable} /> :
          type === 'image' || type === 'person' ? <img src={file.src} alt="" loading="lazy" onError={() => onUnavailable?.(file)} /> :
          type === 'video' ? <>{showTypeLabel && file.poster && failedPoster !== file.poster
            ? <img src={file.poster} alt="" loading="lazy" onError={() => setFailedPoster(file.poster)} />
            : <video src={file.src} poster={failedPoster === file.poster ? undefined : file.poster || undefined} muted playsInline
              preload="metadata" onError={() => onUnavailable?.(file)} />}
            {!badge && <span className="canvas-project-asset-play">{showTypeLabel
              ? <img src="assets/project-assets/play.svg" alt="" /> : <Icon name="play" size={12} />}</span>}</> :
          type === 'text' ? <div className="canvas-project-asset-text" aria-hidden="true"><TextAssetPreview file={file} compact /></div> :
          type === 'audio' && showTypeLabel ? <img className="canvas-project-asset-wave" src="assets/project-assets/audio.svg" alt="" /> :
          <Icon name={type === 'audio' ? 'music' : type === 'text' ? 'file-text' : 'file'} size={25} />}
      </div>
      <div className="canvas-project-asset-info"><div className="canvas-project-asset-name" title={showTypeLabel ? [label, owner].filter(Boolean).join(' · ') : undefined}>{label}</div>
        {generalCard && <small className="canvas-general-subtitle">{generalCard.subtitle}</small>}
        {tags && <div className="canvas-public-card-tags">{tags.map(tag => <span key={tag}>{tag}</span>)}</div>}
        {owner && !showTypeLabel && <div className="canvas-project-asset-owner">{owner}</div>}
      </div>
    </button>
    <button type="button" className="canvas-project-asset-add" aria-pressed={Boolean(referenced)}
      aria-label={referenced ? '移除引用：' + file.name : '添加' + (groupImages ? label + '（共' + groupImages.length + '张）' : file.name) + '到' + (targetName || '画布')}
      title={referenced ? '点击移除引用' : groupImages ? '添加整组 ' + groupImages.length + ' 张图片到画布' : '添加到' + (targetName || '画布')}
      onClick={() => onAdd(file)}>{referenced ? <Check size={16} /> : <Icon name="plus" size={16} />}</button>
  </div>;
}

function LibraryAssetDetail({ file, onClose, onAdd }) {
  useEffect(() => {
    const detail = window.IMAssetDetail;
    const type = assetType(file);
    const project = file.detailSource ? file.detailSource === 'project' : file.ref?.source !== 'public';
    const add = selected => onAdd(selected === file ? file : { ...selected, detailSource:file.detailSource });
    if (!project && file.generalInfo) {
      const dialog = detail.open(document.body, { ...window.IMLibrary.generalDetail(file, file.groupImages), onClose, onAdd:add });
      return () => { if (dialog.open) dialog.close(); };
    }
    const d = detail.open(document.body, {
      header:project ? '画布素材' + (file.detailCanvas ? ' / ' + file.detailCanvas : '') : '公共素材 / ' + (file.category || '通用'),
      title:file.name.replace(/\.[^.]+$/u,''), type, file, images:file.groupImages,
      description:project ? '' : file.description,
      rows:[['素材格式',detail.format(file)],['素材尺寸',file.width && file.height ? file.width + '×' + file.height : '—'],['文件大小',detail.size(file.size || file.blob?.size)],['创建时间',detail.date(file.createdAt || file.added)]],
      onClose, onAdd:add,
      onDimensions:(w,h,rows) => {rows.children[1].querySelector('dd').textContent=w+'×'+h;}
    });
    return () => { if(d.open)d.close(); };
  }, [file]);
  return null;
}
function AssetLightbox({ file, onClose, onAdd }) {
  if (file.source === 'canvas-node' && window.IMAssetDetail) return <ConnectedAssetDetail file={file} onClose={onClose} onAdd={onAdd} />;
  if (file.source !== 'canvas-node' && window.IMAssetDetail) return <LibraryAssetDetail file={file} onClose={onClose} onAdd={onAdd} />;
  return <ConnectedAssetLightbox file={file} onClose={onClose} />;
}
function LoadingAssetDetail({ name, onClose }) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => { if (dialog.open) dialog.close(); }; }, []);
  return <dialog ref={ref} className="im-asset-detail" aria-label={'读取素材：' + name} onCancel={onClose}>
    <header className="iad-header"><h2>画布素材</h2><button type="button" aria-label="关闭详情" onClick={onClose}><Icon name="x" size={16} /></button></header>
    <div className="iad-body" role="status">正在读取素材…</div>
  </dialog>;
}
function ConnectedAssetDetail({ file, onClose, onAdd }) {
  const { src, text, loading, error } = usePreviewSource(file, true);
  const resolved = React.useMemo(() => ({ ...file, src, text, assetType:file.type,
    type:file.blob?.type || file.type, ref:file.media || undefined, projectId:file.media?.projectId,
    detailSource:file.media?.source === 'public' ? 'public' : 'project',
    description:error ? '素材暂时无法读取，可能已被移除。' : file.description
  }), [file, src, text, error]);
  if (loading) return <LoadingAssetDetail name={file.name} onClose={onClose} />;
  return <LibraryAssetDetail file={resolved} onClose={onClose} onAdd={onAdd} />;
}
function ConnectedAssetLightbox({ file, onClose }) {
  const dialogRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const connected = file.source === 'canvas-node';
  const type = connected ? file.type : assetType(file);
  React.useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => { dialog.querySelectorAll('audio,video').forEach(player => player.pause()); dialog.close(); };
  }, []);
  return <dialog ref={dialogRef} className="canvas-editor-lightbox" aria-label={file.name} onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialogRef.current) onClose(); }}>
    <span className="canvas-lightbox-title">{file.name}</span>
    <button type="button" aria-label={'关闭' + ({image:'图片', video:'视频', audio:'音频', text:'文本'}[type] || '素材') + '预览'}
      onClick={onClose}><Icon name="x" size={20} /></button>
    {failed ? <p role="status">此素材暂时无法预览</p> :
      connected ? <ConnectedMediaPreview item={file} fullSize onError={() => setFailed(true)} /> :
      type === 'text' ? <TextAssetPreview file={file} /> :
      !['image','video','audio','person'].includes(type) ? <p role="status">此素材暂时无法预览</p> :
      type === 'image' || type === 'person' ? <img src={file.src} alt={file.name} onError={() => setFailed(true)} /> :
      type === 'video' ? <video src={file.src} poster={file.poster} controls preload="metadata" playsInline onError={() => setFailed(true)} /> :
      <audio src={file.src} controls preload="metadata" onError={() => setFailed(true)} />}
  </dialog>;
}

function markProjectUpdated(projectId, projectListKey) {
  const projects = JSON.parse(localStorage.getItem(projectListKey) || '[]');
  const project = projects.find(item => item.id === projectId);
  if (!project) return;
  const now = new Date();
  project.updatedAt = now.toISOString();
  project.date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  localStorage.setItem(projectListKey, JSON.stringify(projects));
}

function assignGroupNames(current, ids) {
  const byId = { ...current.byId };
  const used = new Set(Object.values(byId));
  let { nextNumber, nextManualNumber } = current;
  for (const id of ids) {
    if (Object.hasOwn(byId, id)) continue;
    // Manual groups use group-<timestamp>. Generated workflows have their own ID prefixes.
    const manual = /^group-\d+$/.test(id);
    const prefix = manual ? '编组' : '数字人';
    let number = manual ? nextManualNumber : nextNumber;
    while (used.has(prefix + number)) number++;
    const name = prefix + number;
    if (manual) nextManualNumber = number + 1;
    else nextNumber = number + 1;
    byId[id] = name;
    used.add(name);
  }
  return { byId, nextNumber, nextManualNumber };
}

function initialCanvasHistory(doc, resetProgress = false) {
  const migrated = restoreDailyCreationCanvas(doc);
  if (resetProgress) migrated.dailyCreation = resetDailyProgress(migrated.dailyCreation);
  const restored = restoreNodeLayout({ ...doc, nodes: migrated.nodes }).map(node => {
    if (isScreenplayNode(node) && !node.screenplay) return { ...node, screenplay: true };
    if (node.title !== '数字人四视图' && node.humanPromptTitle !== '数字人四视图') return node;
    const updatePrompt = value => typeof value === 'string' ? value
      .replaceAll('正面、左侧面、背面和右侧面', '正面、侧面和背面')
      .replaceAll('正面、背面和左右侧面', '正面、侧面和背面')
      .replaceAll('全身四视图', '全身三视图')
      .replaceAll('四幅并排', '三幅并排')
      .replaceAll('四个视角', '三个视角')
      .replaceAll('四幅图', '三幅图') : value;
    return {
      ...node,
      ...(node.title === '数字人四视图' && { title: '数字人三视图' }),
      ...(node.humanPromptTitle === '数字人四视图' && { humanPromptTitle: '数字人三视图' }),
      ...(typeof node.content === 'string' && { content: updatePrompt(node.content) }),
    };
  });
  const cards = doc.inlineTextVersion ? restored : restored.map(node => node.kind === '文本' && node.content === '新建文本节点' && !node.humanPromptTitle
    ? { ...node, content: '' } : node);
  const nodeState = appendCanvasNodes({ nodes: [], lastNodeNumbers: doc.lastNodeNumbers }, cards);
  const saved = doc.groupNames;
  const nextNumber = Number.isSafeInteger(saved?.nextNumber) && saved.nextNumber > 0 ? saved.nextNumber : 1;
  const nextManualNumber = Number.isSafeInteger(saved?.nextManualNumber) && saved.nextManualNumber > 0 ? saved.nextManualNumber : 1;
  const ids = new Set(cards.map(node => node.groupId).filter(Boolean));
  const byId = Object.fromEntries([...ids].filter(id => typeof saved?.byId?.[id] === 'string' && saved.byId[id].trim())
    .map(id => [id, saved.byId[id]]));
  const edges = migrated.edges;
  const edgeIds = new Set(edges.map(edge => edge.id));
  let nextEdgeNumber = 0;
  const nodeEdges = edges.map(edge => {
    if (edge.id != null && edge.id !== '') return edge;
    let id;
    do { id = 'legacy-edge-' + nextEdgeNumber++; } while (edgeIds.has(id));
    edgeIds.add(id);
    return { ...edge, id };
  });
  return createCanvasHistory({ ...nodeState, nodeEdges, dailyCreation: migrated.dailyCreation, groupColors: doc.groupColors || {},
    groupNames: assignGroupNames({ byId, nextNumber, nextManualNumber }, ids) });
}

function registerGroup({ nodes, groupNames }, id) {
  const active = new Set(nodes.map(node => node.groupId));
  const byId = Object.fromEntries(Object.entries(groupNames.byId).filter(([key]) => active.has(key)));
  return assignGroupNames({ ...groupNames, byId }, [id]);
}

function CanvasEditorPage({ project, initialDocument, projectListKey, documentKey, onBack, initialToast = '', prepareShare, onAccessChange, sharedWriter, shareId, shareRole }) {
  const [activeTool, setActiveTool] = useState(null);
  const [openPanel, setOpenPanel] = useState(null);
  const [accountPanel, setAccountPanel] = useState(null);
  const [projectEditOpen, setProjectEditOpen] = useState(false);
  const [pendingGeneration, setPendingGeneration] = useState(null);
  const [accountPreferences, setAccountPreferences] = useState(loadAccountPreferences);
  const [accountShortcuts, setAccountShortcuts] = useState(loadAccountShortcuts);
  const [referenceTargetId, setReferenceTargetId] = useState(null);
  const referenceTrigger = useRef(null);
  const [collapsedNodeGroups, setCollapsedNodeGroups] = useState(() => new Set());
  const toggleNodeGroup = id => setCollapsedNodeGroups(previous => toggledGroup(previous, id));
  const [dailyEntry, setDailyEntry] = useState(() => parseDailyCreationEntry(location.hash));
  const dailyCreationOpen = Boolean(dailyEntry?.rowId);
  const fullWorkspaceOpen = dailyCreationOpen;
  useEffect(() => {
    if (!fullWorkspaceOpen) return;
    // The canvas stays mounted behind daily creation; hidden media must stop.
    document.querySelector('.canvas-editor')?.querySelectorAll('audio,video').forEach(player => player.pause());
    setPreviewAsset(null);
    setViewingNodeId(null);
  }, [fullWorkspaceOpen]);
  const dailyReturnFocus = useRef(null);
  useEffect(() => {
    if (!dailyCreationOpen && dailyReturnFocus.current) {
      const target = dailyReturnFocus.current.isConnected ? dailyReturnFocus.current : document.getElementById('canvas-tool-daily-creation');
      target?.focus({ preventScroll: true });
      dailyReturnFocus.current = null;
    }
  }, [dailyCreationOpen]);
  useEffect(() => {
    const followDailyLocation = () => setDailyEntry(parseDailyCreationEntry(location.hash));
    window.addEventListener('hashchange', followDailyLocation);
    window.addEventListener('popstate', followDailyLocation);
    return () => {
      window.removeEventListener('hashchange', followDailyLocation);
      window.removeEventListener('popstate', followDailyLocation);
    };
  }, [project.id]);
  const [history, dispatch] = React.useReducer(canvasHistoryReducer, initialDocument, doc => initialCanvasHistory(doc,
    shareRole !== 'read' && performance.getEntriesByType('navigation')[0]?.type === 'reload'));
  const { nodes, lastNodeNumbers, groupNames, groupColors, nodeEdges, dailyCreation } = history.present;
  const operationLog = useRef([]);
  useEffect(() => {
    operationLog.current = [...operationLog.current, {
      at: new Date().toISOString(), type: '画布内容更新', nodes: nodes.length, edges: nodeEdges.length,
    }].slice(-27);
  }, [nodes, nodeEdges]);
  const textEditGroup = useRef(null);
  const editCanvas = update => dispatch({ type: 'edit', update: current => {
    const changes = update(current);
    if (!changes.nodeEdges) return changes.nodes
      ? { ...changes, nodes: normalizeProductionEdits(current.nodes, changes.nodes) } : changes;
    const nodes = cleanDisconnectedAssets(changes.nodes || current.nodes, changes.nodeEdges, current.nodeEdges);
    return { ...changes, nodes: normalizeProductionEdits(current.nodes, nodes) };
  } });
  const importedBatches = useRef(new Set((initialDocument.importedNightBatches || []).filter(id =>
    !(initialDocument.nodes || []).some(node => node.nightBatchId === id && node.nightBatchReferenceVersion !== 1))));
  function receiveBatch(job, options) {
    if (job.status === 'done') importedBatches.current.add(job.id);
    editCanvas(current => appendNightBatch(current, job, options));
  }
  // Keep receiving any previously submitted jobs without exposing batch creation UI.
  useNightBatchJobs(project.id, importedBatches, receiveBatch);
  function setGroupColor(id, color) {
    editCanvas(({ groupColors }) => {
      const next = color === 'clear' ? null : color;
      return (groupColors[id] ?? null) === next ? {} : { groupColors: { ...groupColors, [id]: next } };
    });
  }
  const setNodes = useCallback((update, editGroup = null) => dispatch({
    type: 'edit', editGroup, update: current => ({ nodes: normalizeProductionEdits(current.nodes, update(current.nodes)) }),
  }), []);
  function setNodeColor(id, color) {
    const labelColor = color === 'clear' ? undefined : color;
    setNodes(items => items.map(node => node.id === id ? { ...node, labelColor } : node));
  }
  const settleNodes = useCallback(update => dispatch({ type: 'settle',
    update: current => ({ nodes: update(current.nodes) }),
  }), []);
  const nodeIds = React.useMemo(() => new Set(nodes.map(node => node.id)), [nodes]);
  const nodesById = React.useMemo(() => new Map(nodes.map(node => [node.id, node])), [nodes]);
  function patchNode(id, patch) {
    setNodes(items => items.map(node => {
      if (node.id !== id) return node;
      const changes = typeof patch === 'function' ? patch(node) : patch;
      if (changes.storyboardPlan && changes.storyboardPlan !== node.storyboardPlan) {
        const revision = (node.storyboardPlan?.revision || 0) + 1;
        return { ...node, ...changes, storyboardPlan: { ...changes.storyboardPlan, revision } };
      }
      if (changes.creationSettings && (node.kind === '图片' || node.kind === '视频')) {
        const before = node.creationSettings;
        const after = changes.creationSettings;
        const resized = (after.aspectRatio ?? '16:9') !== (before?.aspectRatio ?? '16:9') ||
          (after.aspectRatio === '自定义' && (after.customWidth !== before?.customWidth || after.customHeight !== before?.customHeight));
        const size = nodeSize(node);
        const next = { ...node, ...changes, ...(resized && !node.previewLongSide && defaultNodeDimensions(node.kind)) };
        return { ...next, x: next.x + (size.width - nodeSize(next).width) / 2 };
      }
      return { ...node, ...changes };
    }), textEditGroup.current);
  }
  function updateVideoDimensions(id, width, height) {
    const videoAspectRatio = width + ':' + height;
    settleNodes(items => items.map(node => {
      if (node.id !== id || node.videoAspectRatio === videoAspectRatio) return node;
      const next = { ...node, videoAspectRatio };
      return { ...next, x: node.x + (nodeSize(node).width - nodeSize(next).width) / 2 };
    }));
  }
  const projects = useCanvasProjects(projectListKey);
  const currentProject = projects.find(item => item.id === project.id) || project;
  const canManageProject = projects.some(item => item.id === project.id) && (!sharedWriter || ['owner', 'manage'].includes(shareRole));
  useEffect(() => {
    document.title = (dailyCreationOpen ? '每日创作 · ' : '') + currentProject.title + ' · IM 画布';
  }, [dailyCreationOpen, currentProject.title]);
  async function saveProjectSettings({title, characterType}) {
    if (!['real', 'non-real'].includes(characterType)) throw Error('请选择人物类型');
    if (window.IMCanvasProjectFiles.projectListKey() !== projectListKey) throw Error('账号已切换，请重新打开画布后再修改。');
    const items = JSON.parse(localStorage.getItem(projectListKey) || '[]');
    const savedProject = items.find(item => item.id === project.id);
    if (!savedProject) throw Error('找不到当前画布，请返回画布列表后重试。');
    if (shareId) {
      const share = await shareRequest('/' + encodeURIComponent(shareId));
      if (!['owner', 'manage'].includes(share.role)) throw Error('当前账号没有修改画布设置的权限。');
      if (share.title !== title) {
        const updatedShare = await shareRequest('/' + encodeURIComponent(shareId), 'PATCH', {title});
        onAccessChange?.(updatedShare);
      }
    }
    if (window.IMCanvasProjectFiles.projectListKey() !== projectListKey) throw Error('账号已切换，请重新打开画布后再修改。');
    const now = new Date();
    Object.assign(savedProject, {title, characterType, date:now.toISOString().slice(0,10), updatedAt:now.toISOString()});
    localStorage.setItem(projectListKey, JSON.stringify(items));
    window.dispatchEvent(new Event('im-canvas-projects-change'));
    setToast('画布设置已保存');
  }
  const renameGroup = (id, name) => editCanvas(({ groupNames }) => ({
    groupNames: { ...groupNames, byId: { ...groupNames.byId, [id]: name } },
  }));
  const assetProjects = React.useMemo(() => projects.some(item => item.id === project.id) ? projects : [project, ...projects], [projects, project]);
  const [assetProjectId, setAssetProjectId] = useState(() => project.id);
  useEffect(() => {
    setAssetProjectId(project.id);
  }, [project.id]);
  const [projectAssetSearch, setProjectAssetSearch] = useState('');
  useEffect(() => {
    if (openPanel !== 'project-assets') setProjectAssetSearch('');
  }, [openPanel]);
  const [assetTypeFilter, setAssetTypeFilter] = useState('');
  const [publicView, setPublicView] = useState({ category:'vehicle', query:'', facets:{} });
  const [previewAsset, setPreviewAsset] = useState(null);
  const [viewingNodeId, setViewingNodeId] = useState(null);
  const [textInfoNodeId, setTextInfoNodeId] = useState(null);
  const [storyDetailsId, setStoryDetailsId] = useState(null);
  const [selectedMediaElement, setSelectedMediaElement] = useState(null);
  const [repaintNode, setRepaintNode] = useState(null);
  const [audioTrimDraft, setAudioTrimDraft] = useState(null);
  const audioTrimRequest = useRef(null);
  const [screenplayStudioId, setScreenplayStudioId] = useState(null);
  const screenplayStudioNode = nodesById.get(screenplayStudioId);
  const [clipStudioNodeId, setClipStudioNodeId] = useState(null);
  const [clipPromptNodeId, setClipPromptNodeId] = useState(null);
  const [clipPicker, setClipPicker] = useState(null);
  const clipImportFocus = useRef(null);
  const [previewPages, setPreviewPages] = useState({});
  const viewingNode = viewingNodeId && nodes.find(node => node.id === viewingNodeId);
  const textInfoNode = textInfoNodeId && nodes.find(node => node.id === textInfoNodeId);
  function previewPageProps(node) {
    const revision = node.generatedPreview?.revision;
    const page = previewPages[node.id];
    return {
      previewIndex: page?.revision === revision ? page?.index ?? 0 : 0,
      onPreviewIndexChange: index => setPreviewPages(pages => ({ ...pages, [node.id]: { revision, index } })),
    };
  }
  const [requestedSelection, setSelection] = useState({ nodeIds: [], groupIds: [] });
  const [dismissedPromptNodeId, setDismissedPromptNodeId] = useState(null);
  const selection = React.useMemo(() => {
    const groups = new Set(nodes.map(node => node.groupId));
    const groupIds = requestedSelection.groupIds.filter(id => groups.has(id));
    const selectedGroups = new Set(groupIds);
    return { nodeIds: requestedSelection.nodeIds.filter(id => nodesById.has(id) && !selectedGroups.has(nodesById.get(id).groupId)), groupIds };
  }, [nodes, nodesById, requestedSelection]);
  const selectedGroupId = selection.groupIds.length === 1 && !selection.nodeIds.length ? selection.groupIds[0] : null;
  const selectedNodeIds = React.useMemo(() => {
    if (!selection.groupIds.length) return selection.nodeIds;
    const groups = new Set(selection.groupIds);
    return [...selection.nodeIds, ...nodes.filter(node => groups.has(node.groupId)).map(node => node.id)];
  }, [selection, nodes]);
  const setSelectedNodeIds = ids => setSelection({ nodeIds: ids, groupIds: [] });
  function addSelection(base, added) {
    const groups = new Set([...base.groupIds, ...added.groupIds]);
    const ids = new Set([...base.nodeIds, ...added.nodeIds]);
    // Selecting a frame also selects its children, so store those IDs just once.
    return { groupIds: [...groups], nodeIds: [...ids].filter(id => !groups.has(nodesById.get(id)?.groupId)) };
  }
  const selectedEdge = nodeEdges.find(edge => edge.id === requestedSelection.edgeId);
  const selectEdge = edge => {
    setSelection({ nodeIds: [], groupIds: [], edgeId: edge.id });
    setInlineTextId(null);
    setNodeTypePicker(null);
  };
  const selectGroup = id => setSelection({ nodeIds: [], groupIds: [id] });
  const [selectionBox, setSelectionBox] = useState(null);
  const nodeClipboard = useRef(null);
  const toolPanelHoverTimer = useRef(null);
  const toolPanelHoverActive = useRef(false);
  const toolPanelHoverId = useRef(null);
  const nodePickerHoverTimer = useRef(null);
  const nodePickerHoverActive = useRef(false);
  const [alignmentGuides, setAlignmentGuides] = useState(null);
  const [connectionDraft, setConnectionDraft] = useState(null);
  const reconnectingEdgeId = connectionDraft?.edgeId;
  const activeConnections = React.useMemo(() => {
    const edgeIds = new Set();
    const nodeIds = new Set();
    if (selectedEdge || selectedNodeIds.length) {
      const selectedIds = new Set(selectedNodeIds);
      for (const edge of nodeEdges) {
        if (edge.id === reconnectingEdgeId || !nodesById.has(edge.from) || !nodesById.has(edge.to)) continue;
        if (edge.id !== selectedEdge?.id && !selectedIds.has(edge.from) && !selectedIds.has(edge.to)) continue;
        edgeIds.add(edge.id);
        nodeIds.add(edge.from);
        nodeIds.add(edge.to);
      }
    }
    return { edgeIds, nodeIds };
  }, [nodeEdges, nodesById, selectedNodeIds, selectedEdge, reconnectingEdgeId]);
  const [nodeTypePicker, setNodeTypePicker] = useState(null);
  const [inlineTextId, setInlineTextId] = useState(null);
  const [publicAssetCatalog, setPublicAssetCatalog] = useState([]);
  const [publicCatalogReady, setPublicCatalogReady] = useState(false);
  const [assetMatchRequests, setAssetMatchRequests] = useState(() => new Map());
  const mentionCatalog = useAssetMentionCatalog(assetProjects, publicAssetCatalog, project.id);
  const mentionAssets = mentionCatalog.items;
  const modelCodes = React.useMemo(() => window.IMLibrary.getVehicleModelCodes(publicAssetCatalog), [publicAssetCatalog]);
  const [toast, setToast] = useState(initialToast);
  const productionAdapters = useRef(createProductionAdapters()).current;
  const productionReadOnly = shareRole === 'read';
  const dailyReadRequest = useRef(null);
  const dailyMounted = useRef(true);
  const [dailyCalendar, setDailyCalendar] = useState({ date: businessDate(), rows: [], issues: [], loading: true, error: '' });
  const dailyCalendarRef = useRef(dailyCalendar);
  dailyCalendarRef.current = dailyCalendar;
  useEffect(() => {
    dailyMounted.current = true;
    return () => {
      dailyMounted.current = false;
      dailyReadRequest.current?.abort();
    };
  }, [project.id, projectListKey]);
  const updateDailyNodes = useCallback((update, type) => dispatch({ type, update: current => {
    const before = current.dailyCreation.nodes;
    const next = normalizeProductionEdits(before, update(before));
    return next === before ? {} : { dailyCreation: { ...current.dailyCreation, nodes: next } };
  } }), []);
  const editDailyNodes = useCallback(update => updateDailyNodes(update, 'edit'), [updateDailyNodes]);
  const settleDailyNodes = useCallback(update => updateDailyNodes(update, 'settle'), [updateDailyNodes]);
  const changeProductionRun = useCallback((collection, scheduleId, update, settle = false) => dispatch({ type: settle ? 'settle' : 'edit', update: current => {
    if (!dailyMounted.current || window.IMCanvasProjectFiles.projectListKey() !== projectListKey) return {};
    const before = current.dailyCreation[collection]?.[scheduleId];
    const after = typeof update === 'function' ? update(before || {}) : update;
    return after === before ? {} : { dailyCreation: { ...current.dailyCreation,
      [collection]: { ...current.dailyCreation[collection], [scheduleId]: after } } };
  } }), [projectListKey]);
  const changeOralRun = useCallback((...args) => changeProductionRun('oral', ...args), [changeProductionRun]);
  const syncOralConfig = useCallback((scheduleId, original, registered) => dispatch({ type:'settle', update: current => {
    if (!dailyMounted.current || window.IMCanvasProjectFiles.projectListKey() !== projectListKey) return {};
    const next = applyRegisteredOralConfig(current.dailyCreation, scheduleId, original, registered);
    return next === current.dailyCreation ? {} : { dailyCreation:next };
  } }), [projectListKey]);
  const changeMixcutRun = useCallback((...args) => changeProductionRun('mixcut', ...args), [changeProductionRun]);
  const syncMixcutConfig = useCallback((scheduleId, original, registered) => {
    // The next service request must use the exact version just accepted by the server.
    flushSync(() => dispatch({ type:'settle', update: current => {
      if (!dailyMounted.current || window.IMCanvasProjectFiles.projectListKey() !== projectListKey) return {};
      const next = applyRegisteredMixcutConfig(current.dailyCreation, scheduleId, original, registered);
      return next === current.dailyCreation ? {} : { dailyCreation:next };
    } }));
  }, [projectListKey]);
  const changeGraphicRun = useCallback((...args) => changeProductionRun('graphic', ...args), [changeProductionRun]);
  const archiveProductionResult = useCallback(async (job, row, signal) => {
    const checkTarget = () => {
      if (!dailyMounted.current || window.IMCanvasProjectFiles.projectListKey() !== projectListKey || signal?.aborted)
        throw Error('项目或账号已切换，稍后将继续归档成片。');
    };
    checkTarget();
    const id = row.result.assetId;
    const mixcut = job.kind === 'mixcut';
    const name = mixcut
      ? (row.snapshot?.task?.theme || '视频混剪') + ' · 视频混剪_mock示例_版本' + (row.sequence || row.snapshot?.sequence || job.rows.indexOf(row) + 1) + '.mp4'
      : (row.snapshot?.task?.theme || '数字人口播') + ' · 口播' + (row.snapshot?.task?.sequence || 1) +
        ' · 脚本v' + row.snapshot.scriptRevision + '-配置v' + row.snapshot.configRevision + '.mp4';
    const reference = { source: 'project', projectId: project.id, id, type: 'video', name,
      ...(!mixcut && { clipTimeline: productionTimeline(job, row) }) };
    for (const item of [{ id: id + '-human', src: row.result.humanSrc, name: name.replace('.mp4', ' · 口播片段.mp4') },
      { id: id + '-broll', src: row.result.brollSrc, name: name.replace('.mp4', ' · 产品空镜.mp4') },
      { id, src: row.result.src, name }]) {
      if (!item.src || await window.IMCanvasProjectFiles.get(project.id, item.id)) continue;
      const response = await fetch(item.src, { credentials: 'same-origin', signal });
      if (!response.ok) throw Error('成片素材归档失败，可保留任务记录后重试。');
      const blob = await response.blob();
      checkTarget();
      await window.IMCanvasProjectFiles.addIfAbsent(project.id, item.id,
        new globalThis.File([blob], item.name, { type: 'video/mp4' }), checkTarget);
    }
    return reference;
  }, [project.id, projectListKey]);
  useEffect(() => {
    if (productionReadOnly || !dailyMounted.current) return;
    dispatch({ type: 'settle', update: current => {
      const next = migrateMixcutCopy(current.dailyCreation);
      return next === current.dailyCreation ? {} : { dailyCreation: next };
    } });
  }, [dailyCreation.nodes, dailyCreation.mixcut, productionReadOnly]);
  useEffect(() => {
    if (productionReadOnly || !dailyMounted.current || window.IMCanvasProjectFiles.projectListKey() !== projectListKey) return;
    dispatch({ type: 'settle', update: current => {
      if (!dailyMounted.current || window.IMCanvasProjectFiles.projectListKey() !== projectListKey) return {};
      const next = prefillMockOralTasks(current.dailyCreation, mentionAssets);
      return next === current.dailyCreation ? {} : { dailyCreation: next };
    } });
  }, [dailyCreation.nodes, dailyCreation.oral, mentionAssets, productionReadOnly, projectListKey, project.id]);
  const oralActions = useOralProduction({ projectId: project.id, scopeKey: projectListKey + ':' + project.id,
    dailyCreation, onChange: changeOralRun, onSyncConfig: syncOralConfig, onArchive: archiveProductionResult, catalog: mentionAssets, readOnly: productionReadOnly,
    adapters: productionAdapters,
    isCurrent: () => dailyMounted.current && window.IMCanvasProjectFiles.projectListKey() === projectListKey });
  const mixcutActions = useMixcutProduction({ projectId: project.id, scopeKey: projectListKey + ':' + project.id,
    dailyCreation, onChange: changeMixcutRun, onSyncConfig:syncMixcutConfig, onArchive: archiveProductionResult, readOnly: productionReadOnly,
    isCurrent: () => dailyMounted.current && window.IMCanvasProjectFiles.projectListKey() === projectListKey });
  const graphicActions = useGraphicProduction({ projectId: project.id, scopeKey: projectListKey + ':' + project.id,
    dailyCreation, onChange: changeGraphicRun, catalog: mentionAssets, readOnly: productionReadOnly,
    isCurrent: () => dailyMounted.current && window.IMCanvasProjectFiles.projectListKey() === projectListKey });
  const resolveDailyMixcutScript = useMemo(() => createDailyMixcutResolver(), [projectListKey, project.id]);
  const dailyScriptEligible = useCallback((currentNodes, node) => {
    const scheduleId = node.production.scheduleId;
    const selected = resolveDailyMixcutScript(currentNodes, scheduleId, dailyCreation.mixcut?.[scheduleId]?.scriptId);
    return isCurrentDailyMixcutScript(currentNodes, node, { [scheduleId]: { scriptId: selected?.id } });
  }, [dailyCreation.mixcut, resolveDailyMixcutScript]);
  const dailyExecution = useProductionExecution({ nodes: dailyCreation.nodes, onEdit: editDailyNodes,
    onSettle: settleDailyNodes, scopeKey: projectListKey + ':' + project.id, readOnly: productionReadOnly,
    isEligible: dailyScriptEligible,
    isCurrent: () => dailyMounted.current && window.IMCanvasProjectFiles.projectListKey() === projectListKey,
    adapters: productionAdapters });
  const [accountTheme, setAccountTheme] = useAccountTheme();
  const adminRoute = window.IMAccess.firstAdminRoute();
  const resolvePreferredNodeSettings = useCallback((kind, saved, node) => {
    let defaults = {};
    if (kind === '图片') defaults = { model: accountPreferences.defaultModels['图片'], aspectRatio: accountPreferences.imageRatio,
      resolution: accountPreferences.imageResolution };
    if (kind === '视频') defaults = { model: accountPreferences.defaultModels['视频'], aspectRatio: accountPreferences.videoRatio,
      resolution: accountPreferences.videoResolution };
    if (kind === '文本') defaults = { model: accountPreferences.defaultModels['文本'] };
    if (kind === '音频') return resolveAudioSettings(saved, { format: accountPreferences.audioFormat, speed: accountPreferences.audioSpeed,
      voice: accountPreferences.audioVoice, voiceInstruction: accountPreferences.audioInstruction });
    return resolveNodeSettings(kind, { ...defaults, ...(saved || {}) }, node);
  }, [accountPreferences]);
  function saveAccountPreferences(value) {
    const next = { ...defaultAccountPreferences, ...value, defaultModels: { ...defaultAccountPreferences.defaultModels, ...value.defaultModels } };
    setAccountPreferences(next);
    try { localStorage.setItem('imCanvas.userPreferences.v1', JSON.stringify(next)); setToast('偏好设置已保存'); }
    catch { setToast('设置已应用，但浏览器未能保存到本机'); }
  }
  function saveAccountShortcuts(value) {
    setAccountShortcuts(value);
    try { localStorage.setItem('imCanvas.accountShortcuts.v1', JSON.stringify(value)); setToast('快捷键已保存'); }
    catch { setToast('快捷键已应用，但浏览器未能保存到本机'); }
  }
  const inputsForNode = id => connectedAssets(nodes, nodeEdges, id, { catalog: mentionAssets, previewPages });
  const clipPickTarget = clipPicker && nodesById.get(clipPicker.nodeId);
  const choosingClipSources = Boolean(clipPickTarget);
  const clipSources = React.useMemo(() => {
    const choices = new Map();
    if (!choosingClipSources) return choices;
    for (const node of nodes) {
      if (node.kind !== '视频') continue;
      const item = canvasNodeOutput(node, { catalog:mentionAssets, previewPage:previewPages[node.id] });
      if (item.media?.id && (item.available || item.media.source === 'project')) {
        choices.set(node.id, { ...item.media, name:item.name, type:'video' });
      }
    }
    return choices;
  }, [choosingClipSources, nodes, mentionAssets, previewPages]);
  const clipSelection = clipPicker?.ids.filter(id => clipSources.has(id)) || [];
  const clipOrder = new Map(clipSelection.map((id, index) => [id, index + 1]));

  function finishClipPicker() {
    const id = clipPicker.nodeId;
    cancelPointerAction();
    setClipPicker(null);
    requestAnimationFrame(() => {
      const trigger = canvasViewportRef.current?.querySelector(`[data-canvas-node="${CSS.escape(id)}"] .canvas-clip-add`);
      (trigger || canvasViewportRef.current)?.focus({ preventScroll:true });
    });
  }

  function openClipPicker(node) {
    if (node.locked) return;
    cancelPointerAction();
    setOpenPanel(null);
    setNodeTypePicker(null);
    setClipPromptNodeId(null);
    setSelectedNodeIds([node.id]);
    setClipPicker({ nodeId:node.id, ids:[], frame:null });
  }

  function selectClipSources(ids, toggle = false) {
    setClipPicker(current => {
      if (!current) return current;
      const selected = new Set(current.ids.filter(id => clipSources.has(id)));
      for (const id of ids) {
        if (toggle && selected.has(id)) selected.delete(id);
        else if (selected.size < clipVideoLimit) selected.add(id);
      }
      return { ...current, ids:[...selected] };
    });
  }

  function confirmClipImport() {
    if (!clipPickTarget || clipPickTarget.locked || !clipSelection.length) return;
    const apply = prepareClipImport(clipSelection.map(id => clipSources.get(id)), clipPicker.frame);
    patchNode(clipPickTarget.id, current => current.locked ? {} : apply(current));
    const studioId = clipPickTarget.id;
    finishClipPicker();
    setViewingNodeId(null);
    setClipStudioNodeId(studioId);
    setToast(`已导入 ${clipSelection.length} 个视频`);
  }

  useEffect(() => {
    if (choosingClipSources) clipImportFocus.current?.focus({ preventScroll:true });
  }, [choosingClipSources]);

  useEffect(() => {
    if (clipPicker && (!clipPickTarget || clipPickTarget.locked || fullWorkspaceOpen)) setClipPicker(null);
  }, [clipPicker, clipPickTarget, fullWorkspaceOpen]);
  function startAssetMatch(id) {
    setAssetMatchRequests(current => current.has(id) ? current : new Map(current).set(id, Date.now() + 350));
  }
  useEffect(() => {
    if (!assetMatchRequests.size || mentionCatalog.loading || !publicCatalogReady) return;
    const deadline = Math.min(...assetMatchRequests.values());
    const timer = setTimeout(() => {
      const completed = [];
      const now = Date.now();
      for (const [id, readyAt] of assetMatchRequests) {
        if (now < readyAt) continue;
        completed.push(id);
        const node = nodesById.get(id);
        if (!node) continue;
        const candidates = [...inputsForNode(id), ...mentionAssets];
        const options = { projectId: project.id, modelCodes };
        const match = current => {
          if (current.kind !== '分镜') return matchNodeAssets(current, candidates, referenceTypes[current.kind], options);
          const form = resolveStoryboardForm(current.storyboardForm);
          const key = form.mode === 'script' ? 'script' : 'idea';
          const mentionsKey = key + 'Mentions';
          const protectedRanges = key === 'script' ? [...form.script.matchAll(/(?:人物|角色|主角|场景|地点|道具|物件)\s*[:：][^；;。！？\r\n]*/gu)]
            .map(match => ({ start: match.index, end: match.index + match[0].length })) : [];
          const result = matchNodeAssets({ ...current, content: form[key], promptMentions: form[mentionsKey] },
            candidates, ['image'], { ...options, protectedRanges });
          if (!result.patch) return result;
          return { ...result, patch: { storyboardForm: { ...form, [key]: result.patch.content, [mentionsKey]: result.patch.promptMentions } } };
        };
        const result = match(node);
        if (result.patch) {
          setNodes(items => items.map(current => {
            if (current.id !== id) return current;
            const patch = current === node ? result.patch : match(current).patch;
            return patch ? { ...current, ...patch } : current;
          }));
        }
        const notice = {
          empty: '先输入提示词，再匹配素材',
          existing: '提示词已引用匹配到的素材',
          'no-match': '未找到匹配素材，可输入 @ 手动引用',
          'too-long': '插入素材会超过音频提示词字数上限',
          matched: `已匹配并引用 ${result.count} 项素材`
        };
        setToast(notice[result.status]);
      }
      setAssetMatchRequests(current => new Map([...current].filter(([id]) => !completed.includes(id))));
    }, Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [assetMatchRequests, mentionCatalog.loading, publicCatalogReady, nodesById, nodeEdges, mentionAssets, previewPages, project.id, modelCodes, setNodes]);
  const { generateNode } = useCanvasExecution({ nodes, setNodes, settleNodes, setToast });
  const requestGenerateNode = (id, draft) => {
    if (accountPreferences.remindUnusedReference) {
      const incoming = new Set(nodeEdges.filter(edge => edge.to === id).map(edge => edge.from));
      const prompt = draft?.prompt || '';
      const explicitlyReferenced = new Set((draft?.references || []).filter(reference => reference.nodeId && reference.name &&
        prompt.includes('@' + reference.name)).map(reference => reference.nodeId));
      if ([...incoming].some(nodeId => !explicitlyReferenced.has(nodeId))) {
        setToast('已连接素材尚未在提示词中使用 @ 引用；生成仍会使用这些连接素材。');
      }
    }
    if (accountPreferences.confirmGeneration) setPendingGeneration({ nodeId: id, draft });
    else generateNode(id, draft);
  };
  useEffect(() => {
    if (!nodes.some(agentTaskActive)) return;
    const now = Date.now();
    const advanced = advanceAgentTasks(nodes, now, resolvePreferredNodeSettings);
    if (advanced !== nodes) {
      settleNodes(current => current === nodes ? advanced : advanceAgentTasks(current, now, resolvePreferredNodeSettings));
      return;
    }
    const readyAt = nodes.reduce((time, node) => Math.min(time,
      node.agentTask?.status === 'running' ? node.agentTask.readyAt : Infinity), Infinity);
    if (!Number.isFinite(readyAt)) return;
    const timer = setTimeout(() => {
      const time = Math.max(Date.now(), readyAt);
      settleNodes(current => advanceAgentTasks(current, time, resolvePreferredNodeSettings));
    }, Math.max(0, readyAt - now));
    return () => clearTimeout(timer);
  }, [nodes, settleNodes, resolvePreferredNodeSettings]);
  const nextStoryboardCompletion = nodes.reduce((next, node) => Math.min(next, node.storyboardPending?.readyAt ?? Infinity), Infinity);
  useEffect(() => {
    if (!Number.isFinite(nextStoryboardCompletion)) return;
    const timer = setTimeout(() => dispatch({ type: 'settle', update: current => finishStoryboardWorkflows(current, Math.max(nextStoryboardCompletion, Date.now())) }),
      Math.max(0, nextStoryboardCompletion - Date.now()));
    return () => clearTimeout(timer);
  }, [nextStoryboardCompletion]);
  function startStoryboard(id, form) {
    const board = nodes.find(node => node.id === id);
    if (!board || board.storyboardPending || agentTaskActive(board)) return;
    editCanvas(current => ({ nodes: current.nodes.map(node => node.id === id && !node.storyboardPending
      ? { ...node, storyboardPending: { form, readyAt: Date.now() + DEMO_GENERATION_MS } } : node) }));
  }

  const canvasViewportRef = useRef(null);
  const workspaceRef = useRef(null);
  const nodeTypePickerRef = useRef(null);
  const [promptPanel, setPromptPanel] = useState(null);
  const [panelLayout, setPanelLayout] = useState({ width: 0, height: 0, panelHeight: 0 });
  const pointerActionRef = useRef(null);
  const draggedPlayButton = useRef(null);
  const assetUploadRef = useRef(null);
  const resourceAnchorRef = useRef(null);
  const pickerActionTimerRef = useRef(null);
  const [viewMode, setViewMode] = useState('select');
  const [draggingNodes, setDraggingNodes] = useState(false);
  const [temporaryHand, setTemporaryHand] = useState(false);
  const [panning, setPanning] = useState(false);
  const [fileDragActive, setFileDragActive] = useState(false);
  const libraryAssetDragRef = useRef(null);
  useEffect(() => {
    if (!accountPreferences.showNodeNavigation && openPanel === 'node-list') setOpenPanel(null);
  }, [accountPreferences.showNodeNavigation, openPanel]);
  const cancelPointerAction = () => {
    pointerActionRef.current = null;
    setSelectionBox(null);
    setAlignmentGuides(null);
    setConnectionDraft(null);
    setPanning(false);
    setDraggingNodes(false);
  };
  useEffect(() => {
    if (fullWorkspaceOpen) return;
    const handleHistoryShortcut = event => {
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target;
      if (target?.isContentEditable || target?.closest?.('input, textarea, select, dialog, [role="dialog"]')) return;
      const undo = shortcutMatches(event, accountShortcuts.undo);
      const redo = shortcutMatches(event, accountShortcuts.redo);
      if (!undo && !redo) return;
      event.preventDefault();
      cancelPointerAction();
      setNodeTypePicker(null);
      const targetState = redo ? history.future.at(-1) : history.past.at(-1);
      if (targetState) {
        const futureIds = new Set(targetState.nodes.map(n => n.id));
        nodes.filter(n => !futureIds.has(n.id)).forEach(n => explainedDeletions.current.add(n.id));
      }
      dispatch({ type: redo ? 'redo' : 'undo' });
      // A restored snapshot can contain a preview whose generation already finished.
      const now = Date.now();
      settleNodes(items => finishReadyGenerations(items, now));
    };
    // Floating canvas controls handle their own bubbling key events.
    window.addEventListener('keydown', handleHistoryShortcut, true);
    return () => window.removeEventListener('keydown', handleHistoryShortcut, true);
  }, [settleNodes, accountShortcuts, history, nodes, fullWorkspaceOpen]);
  const camera = useCanvasCamera(canvasViewportRef, { storageKey: documentKey + '.viewport', onGestureStart: cancelPointerAction });
  const { x: viewX, y: viewY, scale } = camera.view;
  const [options, changeOptions] = useViewOptions(documentKey + '.view-options');
  const [gridLevel, setGridLevel] = useState(() => nearestGridLevel(scale));
  const nextGridLevel = stabilizeGridLevel(scale, gridLevel);
  if (nextGridLevel !== gridLevel) setGridLevel(nextGridLevel);
  const [hoverNode, setHoverNode] = useState(null);
  const focusNodes = new Set(selectedNodeIds.length ? selectedNodeIds : hoverNode ? [hoverNode] : []);
  function inViewport(node) {
    const size = compactSizes.get(node.id) || nodeSize(node);
    const pos = worldToScreen(node.x,node.y);
    return pos.x < panelLayout.width && pos.y < panelLayout.height && pos.x + size.width * scale >= 0 && pos.y + size.height * scale >= 0;
  }
  // Keep grid points world-aligned while switching density at zoom thresholds.
  const gridPitch = GRID_BASE_WORLD_PITCH * scale * 2 ** nextGridLevel;
  const worldToScreen = (x, y) => ({ x: viewX + x * scale, y: viewY + y * scale });
  const compactIds = JSON.stringify(nodes.filter(node => !cardKinds.includes(node.kind)).map(node => node.id));
  const [compactSizes, setCompactSizes] = useState(() => new Map());
  React.useLayoutEffect(() => {
    const elements = Array.from(workspaceRef.current.querySelectorAll('.canvas-editor-node:not(.canvas-content-node)'));
    const measure = () => setCompactSizes(new Map(elements.map(element =>
      [element.dataset.canvasNode, { width: element.offsetWidth, height: element.offsetHeight }])));
    measure();
    if (!elements.length) return;
    const observer = new ResizeObserver(measure);
    elements.forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [compactIds]);
  function connectionPort(node, side) {
    const { width, height } = compactSizes.get(node.id) || nodeSize(node);
    return { x: node.x + (side === 'right' ? width : 0), y: node.y + height / 2, side };
  }
  React.useLayoutEffect(() => {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;
    const measure = () => {
      const width = viewport.clientWidth, height = viewport.clientHeight;
      const panelHeight = promptPanel?.offsetHeight || 0;
      setPanelLayout(old => old.width === width && old.height === height && old.panelHeight === panelHeight
        ? old : { width, height, panelHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    if (promptPanel) observer.observe(promptPanel);
    return () => observer.disconnect();
  }, [promptPanel]);
  React.useLayoutEffect(() => { setNodeTypePicker(null); }, [viewX, viewY, scale]);
  useEffect(() => {
    window.addEventListener('blur', cancelPointerAction);
    return () => window.removeEventListener('blur', cancelPointerAction);
  }, []);
  React.useLayoutEffect(() => {
    if (!nodeTypePicker || nodeTypePicker.openSource || nodeTypePicker.left != null || !nodeTypePickerRef.current || !workspaceRef.current) return;
    const viewport = canvasViewportRef.current;
    const picker = nodeTypePickerRef.current;
    const width = picker.offsetWidth;
    const height = picker.offsetHeight;
    const anchor = nodeTypePicker.screen;
    const gap = 8;
    function placeOnAxis(pointer, size, viewportSize) {
      const after = pointer + gap;
      const before = pointer - gap - size;
      const limit = viewportSize - gap - size;
      const positions = nodeTypePicker.placement === 'bottom-right' ? [after, before] : [before, after];
      return positions.find(position => position >= gap && position <= limit) ?? Math.max(gap, Math.min(after, limit));
    }
    const pos = {
      left: placeOnAxis(anchor.x, width, viewport.clientWidth),
      top: placeOnAxis(anchor.y, height, viewport.clientHeight),
    };
    setNodeTypePicker(current => current && current.left == null ? { ...current, left: pos.left, top: pos.top } : current);
  }, [nodeTypePicker]);
  useEffect(() => {
    if (!nodeTypePicker) return;
    const handleOutsidePointerDown = event => {
      if (!event.target.closest?.('.canvas-node-type-picker')) setNodeTypePicker(null);
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [nodeTypePicker]);
  const cameraPadding = () => {
    const viewport = canvasViewportRef.current;
    const dock = viewport.parentElement.querySelector('.canvas-editor-tool-dock');
    const rail = dock.querySelector('.canvas-editor-rail');
    const viewportRect = viewport.getBoundingClientRect();
    const panel = dock.querySelector('[data-canvas-side-panel]');
    const left = (panel || rail).getBoundingClientRect().right - viewportRect.left;
    return { left: left + 16, top: 72, right: 24, bottom: 80 };
  };
  const fitCanvas = (fitNodes = nodes) => {
    setNodeTypePicker(null);
    if (!fitNodes.length) { camera.reset(); return; }
    const nodeBoxes = fitNodes.map(node => {
      const box = nodeBounds(node), measured = compactSizes.get(node.id);
      return measured && !cardKinds.includes(node.kind)
        ? { ...box, width: measured.width, height: measured.height }
        : box;
    });
    const boxes = [...nodeBoxes, ...humanGroupFrames(fitNodes).map(groupBounds)];
    const rendered = workspaceRef.current.querySelectorAll('.canvas-world [data-canvas-node], .canvas-world [data-canvas-group], .canvas-world .canvas-group-name');
    boxes.push(...[...rendered].flatMap(element => {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return [];
      const topLeft = camera.clientToWorld(rect.left, rect.top);
      const bottomRight = camera.clientToWorld(rect.right, rect.bottom);
      return [{ x:topLeft.x, y:topLeft.y, width:bottomRight.x - topLeft.x, height:bottomRight.y - topLeft.y }];
    }));
    const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
    const right = Math.max(...boxes.map(box => box.x + box.width)), bottom = Math.max(...boxes.map(box => box.y + box.height));
    camera.fitBounds({ x, y, width: right - x, height: bottom - y }, cameraPadding());
  };
  const arrangeCanvas = mode => {
    if (nodes.length < 2) return;
    cancelPointerAction();
    setNodeTypePicker(null);
    const arranged = arrangeCanvasNodes(nodes, nodeEdges, mode, compactSizes);
    setNodes(() => arranged);
    setSelectedNodeIds([]);
    const labels = { grid:'网格整理', type:'按类型分区', lineage:'按连线族谱', name:'按名称编号' };
    setToast(`已用“${labels[mode]}”整理画布`);
    requestAnimationFrame(() => requestAnimationFrame(() => fitCanvas(arranged)));
  };
  const locateNode = (node, fit = false) => {
    setSelectedNodeIds([node.id]);
    const viewport = canvasViewportRef.current;
    const padding = cameraPadding();
    if (fit) camera.fitBounds(nodeBounds(node), padding);
    else {
      const { width, height } = nodeSize(node);
      camera.centerOn(node.x + width / 2, node.y + height / 2, (viewport.clientWidth + padding.left - padding.right) / 2, viewport.clientHeight / 2);
    }
    viewport.focus({preventScroll:true});
  };
  function dailyContextCurrent() {
    return dailyMounted.current && !productionReadOnly && window.IMCanvasProjectFiles.projectListKey() === projectListKey;
  }
  async function refreshDailyCalendar(requestedDate) {
    const date = typeof requestedDate === 'string' ? requestedDate : dailyEntry?.date || dailyCalendarRef.current.date || businessDate();
    dailyReadRequest.current?.abort();
    const controller = new AbortController();
    dailyReadRequest.current = controller;
    setDailyCalendar(current => ({ ...current, date, rows: current.date === date ? current.rows : [], loading: true, error: '' }));
    try {
      const result = await productionAdapters.schedule.read({ date, timeZone: BUSINESS_TIME_ZONE,
        sourceUrl: SCHEDULE_SOURCE, signal: controller.signal });
      if (!dailyMounted.current || controller.signal.aborted || window.IMCanvasProjectFiles.projectListKey() !== projectListKey) return;
      const normalized = normalizeScheduleRows(result.rows, date);
      setDailyCalendar({ ...normalized, date, loading: false, error: '' });
    } catch (error) {
      if (error.name !== 'AbortError' && dailyMounted.current && !controller.signal.aborted &&
          window.IMCanvasProjectFiles.projectListKey() === projectListKey) {
        setDailyCalendar(current => ({ ...current, date, loading: false, error: error.message || '营销日历读取失败，请重试。' }));
      }
    } finally {
      if (dailyReadRequest.current === controller) dailyReadRequest.current = null;
    }
  }
  useEffect(() => {
    const refresh = () => refreshDailyCalendar(dailyEntry?.date || dailyCalendarRef.current.date || businessDate());
    const visible = () => { if (!document.hidden) refresh(); };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', visible);
      dailyReadRequest.current?.abort();
    };
  }, [project.id, projectListKey, dailyEntry?.date, dailyEntry?.rowId]);
  useEffect(() => {
    if (openPanel === 'daily-creation' && !fullWorkspaceOpen) refreshDailyCalendar(businessDate());
  }, [openPanel, fullWorkspaceOpen]);
  function openDailyCreation(row, date = dailyCalendarRef.current.date || businessDate()) {
    if (!row?.id) return;
    if (!dailyCreationOpen) dailyReturnFocus.current = document.activeElement;
    clearToolPanelHoverTimer();
    toolPanelHoverActive.current = false;
    toolPanelHoverId.current = null;
    clearNodePickerHoverTimer();
    nodePickerHoverActive.current = false;
    if (row && !productionReadOnly && dailyContextCurrent()) {
      dispatch({ type: 'edit', update: current => {
        const result = ensureDailyTask(current.dailyCreation, { row, sourceUrl: SCHEDULE_SOURCE });
        return result.state === current.dailyCreation ? {} : { dailyCreation: result.state };
      } });
    }
    const entry = { date, rowId: row.id };
    const hash = dailyCreationHash(entry);
    if (location.hash !== hash) {
      window.history.pushState({ ...window.history.state, dailyCreationFromCanvas: project.id }, '', hash);
    }
    setDailyEntry(entry);
    setOpenPanel(null);
    setNodeTypePicker(null);
    setInlineTextId(null);
    setSelectedNodeIds([]);
    setAccountPanel(null);
  }
  function returnFromDailyCreation() {
    const url = new URL(location.href);
    url.hash = '';
    window.history.replaceState(window.history.state, '', url);
    setDailyEntry(null);
  }
  useEffect(() => {
    if (!dailyEntry?.rowId || !dailyContextCurrent() || dailyCalendar.date !== dailyEntry.date) return;
    const row = dailyCalendar.rows.find(item => item.id === dailyEntry.rowId);
    if (!row) return;
    dispatch({ type: 'settle', update: current => {
      const result = ensureDailyTask(current.dailyCreation, { row, sourceUrl: SCHEDULE_SOURCE });
      return result.state === current.dailyCreation ? {} : { dailyCreation: result.state };
    } });
  }, [dailyEntry?.date, dailyEntry?.rowId, dailyCalendar.date, dailyCalendar.rows]);
  function editDailyTaskBrief(id, brief) {
    if (dailyContextCurrent()) editDailyNodes(current => updateDailyTaskBrief(current, id, brief));
  }
  function confirmDailyTask(id, brief) {
    if (!Number.isSafeInteger(brief?.quantity) || brief.quantity < 1 || typeof brief.sellingPoints !== 'string') return;
    if (dailyContextCurrent()) dispatch({ type: 'edit', update: current => {
      const daily = current.dailyCreation;
      const control = daily.nodes.find(node => node.id === id && node.production?.role === 'schedule');
      const graphicTask = control?.production.rows?.[0]?.contentType === '图文讲解';
      const nodes = (graphicTask ? regenerateDailyGraphicTask : regenerateDailyTask)(daily.nodes, id, brief);
      if (nodes === daily.nodes) return {};
      const next = { ...resetDailyDownstream(daily, id), nodes };
      const task = nodes.find(node => node.id === id)?.production.rows?.[0];
      if (normalizeProductionType(task?.contentType) === '数字人口播') {
        next.oral[id] = { ...next.oral[id], autoPrepare: true };
      }
      if (normalizeProductionType(task?.contentType) === '产品混剪') {
        const copy = mixcutMockCopy(task);
        const scripts = nodes.filter(node => node.production?.scheduleId === id && node.production?.role === 'script');
        const presentation = mixcutPresentation(task, { titles: copy.titles, notes: copy.notes });
        next.mixcut[id] = { ...next.mixcut[id], stage: 1, scriptGroupsEnabled: true, count: brief.quantity,
          scriptCopies: Object.fromEntries(scripts.map(script => [script.id, { presentation }])),
          presentation: mixcutPresentation(task, { titles: copy.titles, notes: copy.notes }),
          flowerText: copy.titles.join('\n') };
      }
      return { dailyCreation: next };
    } });
  }
  function editDailyScript(id, content) {
    if (dailyContextCurrent()) editDailyNodes(current => current.map(node => node.id === id && !node.locked
      ? { ...node, content } : node));
  }
  function approveDailyScripts(id, scriptIds) {
    if (dailyContextCurrent()) editDailyNodes(current => approveProductionScripts(current, id, scriptIds));
  }
  function commitDailyScripts(id, draftNodes, scriptIds, resetDownstream) {
    if (!dailyContextCurrent() || productionReadOnly) return;
    dispatch({ type: 'edit', update: current => {
      const daily = current.dailyCreation;
      const next = commitDailyScriptDraft(daily, id, draftNodes, scriptIds, resetDownstream);
      return next === daily ? {} : { dailyCreation: next };
    } });
  }
  const locateGroup = (id, fit = false) => {
    const frame = frames.find(item => item.id === id);
    if (!frame) return;
    selectGroup(id);
    const padding = cameraPadding(), viewport = canvasViewportRef.current;
    const box = groupBounds(frame);
    if (fit || box.width * scale > viewport.clientWidth - padding.left - padding.right || box.height * scale > viewport.clientHeight - padding.top - padding.bottom) {
      camera.fitBounds(box, padding, 1);
    } else {
      camera.centerOn(box.x + box.width / 2, box.y + box.height / 2, (viewport.clientWidth + padding.left - padding.right) / 2, viewport.clientHeight / 2);
    }
    viewport.focus({ preventScroll: true });
  };
  function makeRoomForStoryboard(board) {
    const viewport = canvasViewportRef.current;
    const nodeTop = camera.worldToClient(board.x, board.y).y - viewport.getBoundingClientRect().top;
    const cardHeight = nodeSize(board).height * scale;
    const panelHeight = Math.min(263, viewport.clientHeight * 0.65);
    const targetTop = Math.max(110, (viewport.clientHeight - cardHeight - panelHeight - 73) / 2 + 49);
    if (nodeTop > targetTop) camera.panBy(0, targetTop - nodeTop);
  }
  function expandStoryboard(board) {
    if (board.storyboardPending || agentTaskActive(board)) return;
    const padding = cameraPadding();
    const expansion = expandStoryboardShots(board, nodes);
    if (!expansion) return;
    const { groupId, version, revision, additions, boardPatch, edges } = expansion;
    const title = board.storyboardPlan.title || nodeTitle(board);
    editCanvas(current => {
      const source = current.nodes.find(node => node.id === board.id);
      if (!source || source.storyboardPending || source.storyboardPlan !== board.storyboardPlan) return {};
      const ids = new Set(current.nodes.map(node => node.id));
      const missing = additions.filter(node => !ids.has(node.id));
      if (!missing.length) return {};
      const existingEdges = new Set(current.nodeEdges.map(edge => edge.id));
      const keepEdge = edge => !boardPatch.groupId || !edge.storyboardStructure || edge.from !== board.id;
      return { ...appendCanvasNodes({ ...current, nodes: current.nodes.map(node => node.id === board.id
        ? { ...node, ...boardPatch, storyboardLastExpansion: { revision, version } } : node) }, missing),
        nodeEdges: [...current.nodeEdges.filter(keepEdge), ...edges.filter(edge => !existingEdges.has(edge.id))],
        groupNames: { ...current.groupNames, byId: { ...current.groupNames.byId,
          [groupId]: current.groupNames.byId[groupId] || (title + ' · 分镜方案 ' + version) } } };
    });
    setOpenPanel(null);
    setSelectedNodeIds([]);
    const source = { ...board, ...boardPatch, storyboardLastExpansion: { revision, version } };
    const groupNodes = nodes.filter(node => node.groupId === groupId && node.id !== board.id).concat(additions);
    if (source.groupId === groupId) groupNodes.push(source);
    const groupBox = groupBounds(humanGroupFrames(groupNodes)[0]);
    const sourceBox = nodeBounds(source);
    const left = Math.min(groupBox.x, sourceBox.x), top = Math.min(groupBox.y, sourceBox.y);
    const width = Math.max(groupBox.x + groupBox.width, sourceBox.x + sourceBox.width) - left;
    const height = Math.max(groupBox.y + groupBox.height, sourceBox.y + sourceBox.height) - top;
    // Include the nearby source. A group moved across the canvas still gets a readable frame.
    camera.fitBounds(width < groupBox.width * 1.6 && height < groupBox.height * 1.6
      ? { x: left, y: top, width, height } : groupBox, padding);
    setToast('已将分镜脚本、参考图和合成故事板编组');
  }
  const addNode = (content, kind = '创作', position = null, media = null, suppressAutoCenter = false, options = {}) => {
    const view = camera.getWorldViewport();
    const creationSettings = ['图片', '视频', '音频', '文本'].includes(kind) ? resolvePreferredNodeSettings(kind, {}) : undefined;
    const sizing = options.screenplay ? {} : defaultNodeDimensions(kind);
    const size = nodeSize({ kind, creationSettings, ...sizing, screenplay: options.screenplay });
    const id = `node-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    // Keep earlier videos in view when adding another from the library.
    const libraryVideo = !position && kind === '视频' && media;
    const padding = libraryVideo ? cameraPadding() : null;
    const { x, y } = position ? { x: position.x - size.width / 2, y: position.y } :
      libraryVideo ? freeCardPosition(view.x + padding.left / scale, view.y + (padding.top + 36) / scale,
        view.x + view.width - padding.right / scale, size.width, size.height, nodes.map(nodeBounds)) :
      freeCardPosition(view.x + 94 / scale, view.y + (kind === '音频' ? 140 : 108) / scale, view.x + view.width - 16 / scale,
        size.width, size.height, nodes.map(nodeBounds));
    const visibleVideo = libraryVideo && nodes.some(node => node.kind === '视频') &&
      x + size.width <= view.x + view.width - padding.right / scale &&
      y + size.height <= view.y + view.height - padding.bottom / scale;
    if ((!visibleVideo && !suppressAutoCenter && accountPreferences.autoCenterNewNodes && !options.screenplay) || (!position && y + size.height > view.y + view.height)) {
      const panelOffset = kind === '文本' ? 112 : 120;
      camera.centerOn(x + size.width / 2, y + size.height / 2 + (creationSettings ? Math.min(panelOffset / scale, view.height / 6) : 0),
        undefined, kind === '剪辑' ? canvasViewportRef.current.clientHeight / 2 + 30 : undefined);
    }
    if (kind === '分镜' && !suppressAutoCenter && accountPreferences.autoCenterNewNodes) makeRoomForStoryboard({ kind, x, y });
    editCanvas(current => appendCanvasNodes(current, [{ id, content, kind, x, y, ...sizing, groupId: null,
      ...(options.title && { title: options.title }), ...(options.screenplay && { screenplay: true }),
      ...(kind === '浏览器' && { browser: { url: '' } }),
      ...(creationSettings && { creationSettings }), ...(kind === '图片' && { generationQuantity: accountPreferences.imageCount }),
      ...(media && { media }) }]));
    setSelectedNodeIds([id]);
  };
  const centerOnNewItems = items => {
    if (!accountPreferences.autoCenterNewNodes || !items.length) return;
    const boxes = items.map(nodeBounds);
    const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
    const right = Math.max(...boxes.map(box => box.x + box.width)), bottom = Math.max(...boxes.map(box => box.y + box.height));
    camera.fitBounds({ x, y, width: right - x, height: bottom - y }, cameraPadding());
  };
  const createImageToVideoFlow = () => {
    const view = camera.getWorldViewport();
    const imageSettings = resolvePreferredNodeSettings('图片', {});
    const videoSettings = resolvePreferredNodeSettings('视频', {});
    const imageSizing = defaultNodeDimensions('图片'), videoSizing = defaultNodeDimensions('视频');
    const image = nodeSize({ kind:'图片', ...imageSizing, creationSettings:imageSettings });
    const video = nodeSize({ kind:'视频', ...videoSizing, creationSettings:videoSettings });
    const stacked = view.width < image.width + video.width + 156;
    const gap = 56;
    const imageId = `node-image-${Date.now()}`;
    const videoId = `node-video-${Date.now() + 1}`;
    const groupId = `group-image-video-${Date.now()}`;
    const flowWidth = stacked ? Math.max(image.width, video.width) : image.width + gap + video.width;
    const flowHeight = stacked ? image.height + gap + video.height : Math.max(image.height, video.height);
    const startX = view.x + Math.max(84 / scale, (view.width - flowWidth) / 2);
    const startY = view.y + Math.max(108 / scale, (view.height - flowHeight) / 2);
    const { x: imageX, y: imageY } = freeCardPosition(startX, startY, view.x + view.width - 12,
      flowWidth, flowHeight, nodes.map(nodeBounds));
    const videoX = stacked ? imageX : imageX + image.width + gap;
    const videoY = stacked ? imageY + image.height + gap : imageY + (image.height - video.height) / 2;
    const newNodes = [
      { id: imageId, content: '添加或生成一张图片', kind: '图片', x: imageX, y: imageY, groupId,
        ...imageSizing, creationSettings:imageSettings, generationQuantity: accountPreferences.imageCount },
      { id: videoId, content: '根据图片生成视频', kind: '视频', x: videoX, y: videoY, groupId,
        ...videoSizing, creationSettings:videoSettings },
    ];
    if (accountPreferences.autoCenterNewNodes || imageY > startY || flowHeight + 108 / scale > view.height || flowWidth + 84 / scale > view.width) {
      camera.fitBounds(groupBounds(humanGroupFrames(newNodes)[0]), cameraPadding());
    }
    editCanvas(current => ({ ...appendCanvasNodes(current, newNodes), groupNames: registerGroup(current, groupId),
      nodeEdges: [...current.nodeEdges, { id: `${imageId}-${videoId}`, from: imageId, to: videoId, fromSide: 'right', toSide: stacked ? 'right' : 'left' }] }));
    selectGroup(groupId);
  };
  const explainedDeletions = useRef(new Set());
  function clearCanvas() {
    cancelPointerAction();
    nodes.forEach(node => explainedDeletions.current.add(node.id));
    editCanvas(() => ({nodes:[], nodeEdges:[], groupNames:{...groupNames, byId:{}}, groupColors:{}}));
    setSelectedNodeIds([]);
    setToast('画布已清空，可使用撤销恢复');
  }
  async function deleteCanvas() {
    if (window.IMCanvasProjectFiles.projectListKey() !== projectListKey) throw Error('账号已切换，请重新打开画布后再删除。');
    const items = JSON.parse(localStorage.getItem(projectListKey) || '[]');
    const savedProject = items.find(item => item.id === project.id);
    if (!savedProject) throw Error('找不到当前画布，请返回画布列表后重试。');
    if (shareId) {
      const share = await shareRequest('/' + encodeURIComponent(shareId));
      if (share.role !== 'owner') throw Error('仅画布所有者可以删除画布。');
    }
    if (sharedWriter) await sharedWriter.saveAndWait(latestSnapshot.current);
    else if (window.IMCanvasRecovery) {
      window.IMCanvasRecovery.saveDocument(savedProject, latestSnapshot.current, [], window.IMCanvasRecovery.epoch(project.id));
    } else localStorage.setItem(documentKey, latestSnapshot.current);
    await window.IMCanvasRecovery?.beforeDelete(savedProject);
    if (shareId) await shareRequest('/' + encodeURIComponent(shareId), 'DELETE');
    if (window.IMCanvasProjectFiles.projectListKey() !== projectListKey) throw Error('账号已切换，请重新打开画布后再删除。');
    localStorage.setItem(projectListKey, JSON.stringify(items.filter(item => item.id !== project.id)));
    localStorage.removeItem(documentKey);
    try { await window.IMCanvasProjectFiles.removeProject(project.id); }
    catch { setToast('画布已删除，部分本地缓存未能清除'); }
    location.assign('index.html');
  }
  const deleteSelection = () => {
    cancelPointerAction();
    if (selectedEdge) {
      editCanvas(({ nodeEdges }) => ({ nodeEdges: nodeEdges.filter(edge => edge.id !== selectedEdge.id) }));
      canvasViewportRef.current?.focus({ preventScroll: true });
    } else {
      nodes.filter(node => selectedNodeIds.includes(node.id) && !node.locked).forEach(node => explainedDeletions.current.add(node.id));
      editCanvas(current => ({
        nodes: current.nodes.filter(node => !selectedNodeIds.includes(node.id) || node.locked),
        nodeEdges: current.nodeEdges.filter(edge => !selectedNodeIds.includes(edge.from) || current.nodes.find(node => node.id === edge.from)?.locked)
          .filter(edge => !selectedNodeIds.includes(edge.to) || current.nodes.find(node => node.id === edge.to)?.locked),
      }));
    }
    setSelectedNodeIds([]);
  };
  const invertSelection = () => {
    const selectedIds = new Set(selectedNodeIds);
    const groupsWithSelectedNodes = new Set(nodes.filter(node => selectedIds.has(node.id)).map(node => node.groupId));
    const unselectedNodes = nodes.filter(node => !selectedIds.has(node.id));
    setSelection(selectionFromNodes(unselectedNodes, groupsWithSelectedNodes));
    canvasViewportRef.current?.focus({ preventScroll: true });
  };
  const groupSelectedNodes = () => {
    if (selectedGroupId || selectedNodeIds.length < 2) return;
    const groupId = `group-${Date.now()}`;
    editCanvas(current => ({ groupNames: registerGroup(current, groupId),
      nodes: current.nodes.map(node => selectedNodeIds.includes(node.id) ? { ...node, groupId } : node) }));
    selectGroup(groupId);
  };
  const ungroupSelectedNodes = () => {
    const selectedGroups = new Set(nodes.filter(node => selectedNodeIds.includes(node.id) && node.groupId).map(node => node.groupId));
    if (!selectedGroups.size) return;
    setNodes(items => items.map(node => selectedGroups.has(node.groupId) ? { ...node, groupId: null } : node));
    setSelectedNodeIds(selectedGroupId ? [] : selectedNodeIds);
  };
  const beginPan = event => {
    if (camera.gestureActive() || pointerActionRef.current) return;
    if (!canvasPanPointer(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerActionRef.current = { type: 'pan', clearOnClick: event.button === 0 && !temporaryHand && !clipPicker, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY };
    setNodeTypePicker(null);
    setPanning(true);
  };
  const startNodeDrag = (event, moving, clickTarget = {}) => {
    moving = moving.filter(node => !node.locked);
    if (!moving.length) return;
    const start = camera.clientToWorld(event.clientX, event.clientY);
    const origin = new Map(moving.map(node => [node.id, { x: node.x, y: node.y }]));
    canvasViewportRef.current.focus({ preventScroll: true });
    pointerActionRef.current = {
      type: 'drag', pointerId: event.pointerId, editGroup: Symbol(), start, origin, ...clickTarget,
      alignment: dragGeometry(nodes, origin, frames, compactSizes),
    };
    const captureTarget = event.target.closest('button') || event.currentTarget;
    if (captureTarget.hasAttribute('data-canvas-media-play')) {
      pointerActionRef.current.playButton = captureTarget;
    }
    captureTarget.setPointerCapture(event.pointerId);
  };
  function beginItemSelection(event, target, alreadySelected, removeTarget) {
    event.preventDefault();
    event.stopPropagation();
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const clickedLockedNode = target.nodeIds.some(id => nodesById.get(id)?.locked);
    if (clickedLockedNode) {
      setSelection(additive ? (alreadySelected ? removeTarget() : addSelection(selection, target)) : target);
      return;
    }
    if (alreadySelected) {
      const ids = new Set(selectedNodeIds);
      // Decide between a click and a drag on release, so a selected item can still drag the entire selection.
      startNodeDrag(event, nodes.filter(node => ids.has(node.id)), { clickSelection: additive ? removeTarget() : target });
      return;
    }
    const next = additive ? addSelection(selection, target) : target;
    setSelection(next);
    const ids = new Set(next.nodeIds), groups = new Set(next.groupIds);
    startNodeDrag(event, nodes.filter(node => ids.has(node.id) || groups.has(node.groupId)));
  }
  const handleNodePointerDown = (event, node) => {
    if (clipPicker || event.button !== 0 || camera.gestureActive() || temporaryHand) return;
    setDismissedPromptNodeId(null);
    // Drag an unselected group as a unit, but keep a click available for editing one member.
    if (node.groupId && !node.locked && !selectedNodeIds.includes(node.id) &&
        !event.shiftKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      event.stopPropagation();
      selectGroup(node.groupId);
      startNodeDrag(event, nodes.filter(item => item.groupId === node.groupId),
        { clickSelection: { nodeIds: [node.id], groupIds: [] } });
      return;
    }
    beginItemSelection(event, {nodeIds:[node.id], groupIds:[]}, selectedNodeIds.includes(node.id), () => {
      if (!selection.groupIds.includes(node.groupId)) return { ...selection, nodeIds: selection.nodeIds.filter(id => id !== node.id) };
      // Removing one member from a selected frame leaves all of its siblings selected.
      const siblings = nodes.filter(item => item.groupId === node.groupId && item.id !== node.id);
      return { groupIds: selection.groupIds.filter(id => id !== node.groupId), nodeIds: [...selection.nodeIds, ...siblings.map(item => item.id)] };
    });
  };
  const handleGroupPointerDown = (event, groupId) => {
    if (clipPicker || event.button !== 0 || camera.gestureActive() || temporaryHand || event.target.closest('input, button')) return;
    beginItemSelection(event, {nodeIds:[], groupIds:[groupId]}, selection.groupIds.includes(groupId), () => ({
      ...selection, groupIds: selection.groupIds.filter(id => id !== groupId),
    }));
  };
  const resizeNode = (id, width, height, editGroup = null) => {
    setNodes(items => items.map(node => {
      if (node.id !== id) return node;
      const minimum = node.kind === '浏览器' ? browserNodeMinimum : nodeSize(node.kind);
      return { ...node, width: Math.max(minimum.width, Math.round(width)), height: Math.max(minimum.height, Math.round(height)) };
    }), editGroup);
  };
  const startResize = (event, node) => {
    if (event.button !== 0 || temporaryHand || camera.gestureActive() || node.locked) return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedNodeIds([node.id]);
    setInlineTextId(null);
    canvasViewportRef.current.focus({ preventScroll: true });
    pointerActionRef.current = { type: 'resize', pointerId: event.pointerId, editGroup: Symbol(), id: node.id,
      size: nodeSize(node), start: camera.clientToWorld(event.clientX, event.clientY) };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const startConnectionDrag = (event, fixedId, fixedSide, movingEnd, edgeId, openPickerOnClick = false) => {
    if (clipPicker || event.button !== 0 || camera.gestureActive() || temporaryHand) return;
    event.preventDefault();
    event.stopPropagation();
    const drag = { type: 'connect', pointerId: event.pointerId, fixedId, fixedSide, movingEnd, edgeId,
      openPickerOnClick, startClientX: event.clientX, startClientY: event.clientY, moved: false };
    pointerActionRef.current = drag;
    setConnectionDraft({ ...drag, ...camera.clientToWorld(event.clientX, event.clientY) });
    canvasViewportRef.current.focus({ preventScroll: true });
    canvasViewportRef.current.setPointerCapture(event.pointerId);
  };
  const handleConnectionStart = (event, node, side) => startConnectionDrag(event, node.id, side, 'to', null, true);
  function connectionTarget(event, drag) {
    const element = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-canvas-node]');
    const id = element?.dataset.canvasNode;
    if (!id || id === drag.fixedId || nodesById.get(id)?.kind === '浏览器' || nodesById.get(drag.fixedId)?.kind === '浏览器') return null;
    const from = drag.movingEnd === 'from' ? id : drag.fixedId;
    const to = drag.movingEnd === 'to' ? id : drag.fixedId;
    if (nodeEdges.some(edge => edge.id !== drag.edgeId && edge.from === from && edge.to === to)) return null;
    const rect = element.getBoundingClientRect();
    return { id, side: event.clientX < rect.left + rect.width / 2 ? 'left' : 'right' };
  }
  const handleWorkspacePointerDown = (event) => {
    if (event.button !== 0 || temporaryHand || camera.gestureActive() || event.target.closest('button, input, textarea, .canvas-editor-node, .canvas-editor-center, .canvas-node-type-picker, .canvas-node-config, .canvas-selection-toolbar')) return;
    if (pointerActionRef.current) return;
    event.preventDefault();
    const { x, y } = camera.clientToWorld(event.clientX, event.clientY);
    pointerActionRef.current = { type: 'select', clipImport: Boolean(clipPicker), pointerId: event.pointerId, originX: x, originY: y,
      baseSelection: event.shiftKey || event.metaKey || event.ctrlKey ? selection : null };
    setSelectionBox({ x, y, width: 0, height: 0 });
    canvasViewportRef.current.focus({ preventScroll: true });
    canvasViewportRef.current.setPointerCapture(event.pointerId);
  };
  const handleWorkspacePointerMove = (event) => {
    const action = pointerActionRef.current;
    if (!action || action.pointerId !== event.pointerId || camera.gestureActive()) return;
    if (action.type === 'pan') {
      if (action.clearOnClick) {
        if (Math.hypot(event.clientX - action.clientX, event.clientY - action.clientY) < 3) return;
        action.clearOnClick = false;
      }
      camera.panBy(event.clientX - action.clientX, event.clientY - action.clientY);
      action.clientX = event.clientX;
      action.clientY = event.clientY;
      return;
    }
    const { x, y } = camera.clientToWorld(event.clientX, event.clientY);
    if (action.type === 'resize') {
      resizeNode(action.id, action.size.width + x - action.start.x, action.size.height + y - action.start.y, action.editGroup);
      return;
    }
    if (action.type === 'connect') {
      if (!action.moved && Math.hypot(event.clientX - action.startClientX, event.clientY - action.startClientY) >= 4) action.moved = true;
      setConnectionDraft({ ...action, x, y, target: connectionTarget(event, action) });
      return;
    }
    if (action.type === 'drag') {
      const pointerDX = x - action.start.x, pointerDY = y - action.start.y;
      if (!action.dragging && Math.hypot(pointerDX, pointerDY) * scale < 2) return;
      if (action.playButton) draggedPlayButton.current = action.playButton;
      if (!action.dragging) setDraggingNodes(true);
      action.dragging = true;
      const { dx, dy, guides } = event.altKey ? { dx: pointerDX, dy: pointerDY, guides: [] }
        : snapDrag(action.alignment, pointerDX, pointerDY, scale);
      setAlignmentGuides(guides.length ? guides : null);
      setNodes(items => items.map(node => action.origin.has(node.id) ? {
        ...node,
        x: action.origin.get(node.id).x + dx,
        y: action.origin.get(node.id).y + dy,
      } : node), action.editGroup);
    } else {
      setSelectionBox({ x: Math.min(action.originX, x), y: Math.min(action.originY, y), width: Math.abs(x - action.originX), height: Math.abs(y - action.originY) });
    }
  };
  const handleWorkspacePointerUp = (event) => {
    const action = pointerActionRef.current;
    if (!action || action.pointerId !== event.pointerId) return;
    if (action?.type === 'connect') {
      const target = connectionTarget(event, action);
      if (target) {
        const { edgeId, fixedId, fixedSide, movingEnd } = action;
        const ends = movingEnd === 'from'
          ? { from: target.id, fromSide: target.side, to: fixedId, toSide: fixedSide }
          : { from: fixedId, fromSide: fixedSide, to: target.id, toSide: target.side };
        const id = edgeId ?? `${ends.from}-${ends.to}-${Date.now()}`;
        editCanvas(({ nodes, nodeEdges }) => {
          if (!nodes.some(node => node.id === ends.from) || !nodes.some(node => node.id === ends.to) ||
              nodeEdges.some(edge => edge.id !== id && edge.from === ends.from && edge.to === ends.to)) return {};
          return { nodeEdges: edgeId != null
            ? nodeEdges.map(edge => edge.id === edgeId ? { ...edge, ...ends } : edge)
            : [...nodeEdges, { id, ...ends }] };
        });
      }
      if (!target && action.openPickerOnClick && !action.moved) {
        const viewportRect = canvasViewportRef.current.getBoundingClientRect();
        setNodeTypePicker({
          ...camera.clientToWorld(event.clientX, event.clientY),
          screen: { x: event.clientX - viewportRect.left, y: event.clientY - viewportRect.top },
        });
      }
      pointerActionRef.current = null;
      setConnectionDraft(null);
      return;
    }
    if (action.type === 'pan' && action.clearOnClick) setSelectedNodeIds([]);
    if (action.type === 'drag' && !action.dragging) {
      if (action.clickSelection) setSelection(action.clickSelection);
    }
    if (action.type === 'select') {
      const { x, y } = camera.clientToWorld(event.clientX, event.clientY);
      const left = Math.min(x, action.originX), top = Math.min(y, action.originY);
      const right = Math.max(x, action.originX), bottom = Math.max(y, action.originY);
      const hits = nodes.filter(node => {
        if (action.clipImport && !clipSources.has(node.id)) return false;
        const box = nodeBounds(node);
        return box.x < right && box.x + box.width > left && box.y < bottom && box.y + box.height > top;
      });
      if (action.clipImport) {
        selectClipSources(hits.map(node => node.id));
        cancelPointerAction();
        return;
      }
      const hitSelection = selectionFromNodes(hits);
      setSelection(action.baseSelection ? addSelection(action.baseSelection, hitSelection) : hitSelection);
    }
    cancelPointerAction();
  };
  useEffect(() => {
    if (fullWorkspaceOpen) return;
    const handleKeyDown = (event) => {
      if (clipPicker) {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          finishClipPicker();
        }
        return;
      }
      const target = event.target;
      if (target?.isContentEditable || target?.closest?.('input, textarea, select, dialog, [role="dialog"]')) return;
      if (event.defaultPrevented || event.isComposing) return;
      const key = event.key.toLowerCase();
      if (shortcutMatches(event, accountShortcuts.selectAll)) {
        event.preventDefault();
        setSelection(selectionFromNodes(nodes));
      } else if (shortcutMatches(event, accountShortcuts.copy) && selectedNodeIds.length) {
        event.preventDefault();
        const copiedIds = new Set(selectedNodeIds);
        const copiedNodes = nodes.filter(node => copiedIds.has(node.id)).map(node => {
          const copy = { ...node };
          if (!accountPreferences.keepConnectionsOnCopy) copy.groupId = null;
          delete copy.pendingGeneration;
          delete copy.agentTask;
          delete copy.storyboardPending;
          return detachProductionCopy(copy);
        });
        const copiedEdges = accountPreferences.keepConnectionsOnCopy
          ? nodeEdges.filter(edge => copiedIds.has(edge.from) && copiedIds.has(edge.to)) : [];
        nodeClipboard.current = { documentKey, nodes: copiedNodes, edges: copiedEdges, pasteCount: 0 };
      } else if (shortcutMatches(event, accountShortcuts.paste) && nodeClipboard.current?.documentKey === documentKey) {
        const clipboard = nodeClipboard.current;
        if (!clipboard.nodes.length) return;
        event.preventDefault();
        const pasteId = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
        const idMap = new Map(clipboard.nodes.map((node, index) => [node.id, 'node-copy-' + pasteId + '-' + index]));
        const groupIds = [...new Set(clipboard.nodes.map(node => node.groupId).filter(Boolean))];
        const groupIdMap = new Map(groupIds.map((id, index) => [id, 'group-copy-' + pasteId + '-' + index]));
        const offset = 36 * (clipboard.pasteCount + 1) / scale;
        const additions = clipboard.nodes.map(node => ({
          ...node,
          id: idMap.get(node.id),
          groupId: node.groupId ? groupIdMap.get(node.groupId) : null,
          x: node.x + offset,
          y: node.y + offset,
        }));
        const edges = clipboard.edges.map((edge, index) => ({
          ...edge,
          id: 'edge-copy-' + pasteId + '-' + index,
          from: idMap.get(edge.from),
          to: idMap.get(edge.to),
        }));
        editCanvas(current => {
          const named = appendCanvasNodes(current, additions);
          const groupColors = { ...current.groupColors };
          for (const [sourceId, copyId] of groupIdMap) {
            if (current.groupColors[sourceId]) groupColors[copyId] = current.groupColors[sourceId];
          }
          return {
            ...named,
            nodeEdges: [...current.nodeEdges, ...edges],
            groupNames: assignGroupNames(current.groupNames, [...groupIdMap.values()]),
            groupColors,
          };
        });
        setSelection({
          nodeIds: additions.filter(node => !node.groupId).map(node => node.id),
          groupIds: [...groupIdMap.values()],
        });
        centerOnNewItems(additions);
        nodeClipboard.current = { ...clipboard, pasteCount: clipboard.pasteCount + 1 };
        setToast('已粘贴 ' + additions.length + ' 个节点');
      } else if (shortcutMatches(event, accountShortcuts.delete) && (selectedEdge || selectedNodeIds.length)) {
        event.preventDefault();
        deleteSelection();
      } else if (shortcutMatches(event, accountShortcuts.lock)) {
        event.preventDefault();
        if (!selectedNodeIds.length) { setToast('请先选择要锁定或解锁的节点'); return; }
        const selected = new Set(selectedNodeIds);
        const selectedNodes = nodes.filter(node => selected.has(node.id));
        const nextLocked = !selectedNodes.every(node => node.locked);
        editCanvas(current => ({ nodes: current.nodes.map(node => selected.has(node.id) ? { ...node, locked: nextLocked } : node) }));
        setToast(nextLocked ? '已锁定所选节点' : '已解锁所选节点');
      } else if ((event.metaKey || event.ctrlKey) && key === 'g') {
        if (event.altKey) return;
        event.preventDefault();
        if (event.shiftKey) ungroupSelectedNodes(); else groupSelectedNodes();
      } else if (event.key === 'Escape') {
        cancelPointerAction();
        setSelectedNodeIds([]);
        setNodeTypePicker(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNodeIds, selectedGroupId, selectedEdge, nodes, nodeEdges, documentKey, scale, accountShortcuts,
    accountPreferences.keepConnectionsOnCopy, accountPreferences.autoCenterNewNodes, fullWorkspaceOpen, clipPicker]);
  const frames = humanGroupFrames(nodes);
  const panelTools = [
    { id: 'daily-creation', label: '每日创作', icon: 'calendar-days' },
    { id: 'node-list', label: '节点列表', icon: 'layers' },
    { id: 'project-assets', label: '画布素材', icon: 'folder-open' },
    { id: 'public-assets', label: '公共素材', icon: 'library' },
  ];
  const nodeTools = [
    { id: 'text', label: '文本', icon: 'type', subtitle: '脚本、广告词、品牌文案' },
    { id: 'image', label: '图片', icon: 'image', subtitle: '宣传图、海报、封面' },
    { id: 'video', label: '视频', icon: 'video', subtitle: '宣传视频、动画、短视频' },
    { id: 'audio', label: '音频', icon: 'music', subtitle: '音乐、配音、音效' },
    { id: 'storyboard', label: '分镜', icon: 'panels-top-left', subtitle: '一句话创意生成分镜方案' },
    { id: 'edit', label: '剪辑', icon: 'film', subtitle: 'AI 智能剪辑' },
    { id: 'browser', label: '浏览器', icon: 'globe', subtitle: '在画布里打开网页工具' },
  ];
  const nodePickerTools = [
    { id: 'text', kind: '文本', label: '文本生成', subtitle: '脚本、广告词、品牌文案' },
    { id: 'image', kind: '图片', label: '图片生成', subtitle: '宣传图、海报、封面' },
    { id: 'video', kind: '视频', label: '视频生成', subtitle: '宣传视频、动画、短视频' },
    { id: 'audio', kind: '音频', label: '音频生成', subtitle: '音乐、配音、音效' },
    { id: 'storyboard', kind: '分镜', label: '分镜故事板', subtitle: '由创意或脚本生成分镜方案' },
    { id: 'screenplay', kind: '文本', label: screenplayTitle, subtitle: '编写并完成剧本创作' },
    { id: 'edit', kind: '剪辑', label: '剪辑台', subtitle: '添加素材制作成片' },
  ];
  const getNodeIcon = kind => nodeTools.find(tool => tool.label === kind)?.icon || (kind === '资源' ? 'folder-open' : 'sparkles');
  const publicMediaFiles = React.useMemo(() => {
    const files = collectDirectorySamples({ children: publicAssetCatalog });
    return new Map(files.map(file => [file.id, file]));
  }, [publicAssetCatalog]);
  const mentionContext = useMemo(() => ({
    ...mentionCatalog,
    onPreviewReference(item, reference) {
      const file = referenceDetailFile(item, {
        publicFiles:publicMediaFiles, projectFiles:mentionCatalog.projectFiles, projects:mentionCatalog.projects,
        samples:window.IMCanvasProjectFiles.samples, generalCards:window.IMLibrary.generalCards,
      }, reference);
      if (file) setPreviewAsset(file);
      else setToast(!publicCatalogReady || mentionCatalog.loading ? '正在读取素材，请稍后重试' : '该引用素材已不可用');
    },
  }), [mentionCatalog, publicMediaFiles, publicCatalogReady]);
  const runPickerAction = action => {
    if (pickerActionTimerRef.current) clearTimeout(pickerActionTimerRef.current);
    pickerActionTimerRef.current = setTimeout(() => {
      pickerActionTimerRef.current = null;
      action();
    }, 240);
  };
  const cancelPickerActionOnDoubleClick = event => {
    if (pickerActionTimerRef.current) clearTimeout(pickerActionTimerRef.current);
    pickerActionTimerRef.current = null;
    event.stopPropagation();
  };
  const selectedNode = !selectedGroupId && selectedNodeIds.length === 1 ? nodes.find(node => node.id === selectedNodeIds[0]) : null;
  const selectedControlNode = selectedNode && isProductionControlNode(selectedNode);
  const selectedScreenplay = isScreenplayNode(selectedNode);
  const selectedImage = selectedNode?.kind === '图片';
  const selectedAudio = selectedNode?.kind === '音频';
  const selectedAudioElement = selectedAudio && selectedMediaElement?.tagName === 'AUDIO' ? selectedMediaElement : null;
  const audioTrim = selectedAudio && audioTrimDraft?.id === selectedNode.id && audioTrimDraft.element === selectedAudioElement
    && !selectedNode.locked ? audioTrimDraft : null;
  useEffect(() => {
    if (audioTrimDraft && !audioTrim) cancelAudioTrim();
  }, [audioTrimDraft, audioTrim]);
  useEffect(() => () => audioTrimRequest.current?.abort(), []);
  const selectedImageHasMedia = selectedImage && Boolean(selectedNode.media || selectedNode.generatedPreview?.items?.length);
  const selectedStoryboard = selectedNode?.kind === '分镜';
  const selectedVideo = selectedNode?.kind === '视频';
  const selectedClip = selectedNode?.kind === '剪辑';
  const selectedVideoHasMedia = selectedVideo && Boolean(selectedNode.media || selectedNode.generatedPreview?.items?.length);
  const inputItems = React.useMemo(() => selectedNode ? inputsForNode(selectedNode.id) : [],
    [selectedNode, nodes, nodeEdges, mentionAssets, previewPages]);
  const promptAssets = React.useMemo(() => inputItems.length ? [...mentionAssets, ...inputItems] : mentionAssets, [mentionAssets, inputItems]);
  function disconnectInput(source) {
    editCanvas(({ nodeEdges }) => ({
      nodeEdges: nodeEdges.filter(edge => edge.from !== source.id || edge.to !== selectedNode.id)
    }));
  }
  const referenceTarget = openPanel && selectedNode?.id === referenceTargetId ? selectedNode : null;
  const clearToolPanelHoverTimer = () => {
    if (toolPanelHoverTimer.current) clearTimeout(toolPanelHoverTimer.current);
    toolPanelHoverTimer.current = null;
  };
  const clearNodePickerHoverTimer = () => {
    if (nodePickerHoverTimer.current) clearTimeout(nodePickerHoverTimer.current);
    nodePickerHoverTimer.current = null;
  };
  const openNodePickerFromTool = (event, hover = false) => {
    if (hover && event.pointerType === 'touch') return;
    setOpenPanel(null);
    clearNodePickerHoverTimer();
    // Re-entering a clicked tool must preserve its persistent open state.
    if (hover && nodeTypePicker?.openSource === 'tool-click') return;
    nodePickerHoverActive.current = hover;
    const viewport = canvasViewportRef.current;
    if (!viewport) return;
    const viewportRect = viewport.getBoundingClientRect();
    const triggerRect = event.currentTarget.getBoundingClientRect();
    const rail = event.currentTarget.closest('.canvas-editor-rail');
    const clientX = Math.min(viewportRect.right - 8, rail.getBoundingClientRect().right + 6);
    const clientY = triggerRect.top + triggerRect.height / 2;
    const world = camera.clientToWorld(clientX, clientY);
    setNodeTypePicker({ ...world, openSource: hover ? 'tool-hover' : 'tool-click',
      screen: { x: clientX - viewportRect.left, y: clientY - viewportRect.top } });
  };
  const scheduleNodePickerHoverClose = event => {
    if (event.pointerType === 'touch' || !nodePickerHoverActive.current) return;
    clearNodePickerHoverTimer();
    nodePickerHoverTimer.current = setTimeout(() => {
      nodePickerHoverTimer.current = null;
      nodePickerHoverActive.current = false;
      setNodeTypePicker(current => current?.openSource === 'tool-hover' ? null : current);
    }, 400);
  };
  const showToolPanel = (panelId, targetId = null, trigger = null, { hover = false } = {}) => {
    clearNodePickerHoverTimer();
    nodePickerHoverActive.current = false;
    setNodeTypePicker(null);
    if (!hover) {
      clearToolPanelHoverTimer();
      toolPanelHoverActive.current = false;
      toolPanelHoverId.current = null;
    }
    referenceTrigger.current = trigger;
    setReferenceTargetId(targetId);
    setActiveTool(null);
    setOpenPanel(panelId);
  };
  const openToolPanelOnHover = (panelId, event) => {
    if (event.pointerType === 'touch') return;
    clearToolPanelHoverTimer();
    // Hover may preview another tool, but must not unpin the current panel.
    if (openPanel === panelId && !toolPanelHoverActive.current) return;
    toolPanelHoverActive.current = true;
    toolPanelHoverId.current = panelId;
    showToolPanel(panelId, null, null, { hover: true });
  };
  const keepToolPanelOpenOnHover = event => {
    if (event.pointerType !== 'touch') clearToolPanelHoverTimer();
  };
  const scheduleToolPanelHoverClose = (panelId, event) => {
    if (event.pointerType === 'touch' || !toolPanelHoverActive.current || toolPanelHoverId.current !== panelId) return;
    clearToolPanelHoverTimer();
    toolPanelHoverTimer.current = setTimeout(() => {
      toolPanelHoverTimer.current = null;
      toolPanelHoverActive.current = false;
      toolPanelHoverId.current = null;
      setOpenPanel(current => current === panelId ? null : current);
    }, 400);
  };
  useEffect(() => () => {
    clearToolPanelHoverTimer();
    clearNodePickerHoverTimer();
  }, []);
  const closeToolPanel = () => {
    clearToolPanelHoverTimer();
    toolPanelHoverActive.current = false;
    toolPanelHoverId.current = null;
    (referenceTrigger.current?.isConnected ? referenceTrigger.current : document.getElementById('canvas-tool-' + openPanel))?.focus({ preventScroll: true });
    setOpenPanel(null);
  };
  useEffect(() => {
    if (!openPanel || fullWorkspaceOpen) return;
    const dismissOutside = event => {
      if (referenceTrigger.current?.closest('.canvas-node-prompt-anchor') && preservesCanvasOverlay(event)) return;
      if (!event.target.closest?.('[data-canvas-side-panel], [data-canvas-panel-trigger], .canvas-node-list-filter-menu, .canvas-editor-lightbox, .im-asset-detail, .iad-full, .iad-destination')) {
        clearToolPanelHoverTimer();
        toolPanelHoverActive.current = false;
        toolPanelHoverId.current = null;
        setOpenPanel(null);
      }
    };
    document.addEventListener('click', dismissOutside, true);
    return () => document.removeEventListener('click', dismissOutside, true);
  }, [openPanel, fullWorkspaceOpen]);
  useEffect(() => {
    if (fullWorkspaceOpen || !selectedNode || !promptPanel || dismissedPromptNodeId === selectedNode.id) return;
    const dismissPromptOutside = event => {
      if (promptPanel.contains(event.target) || preservesCanvasOverlay(event)) return;
      if (selectedStoryboard && event.target.closest?.('.canvas-storyboard-node-config, .canvas-node-color-popover, .im-story-dialog')) return;
      if (selectedAudio && event.target.closest?.('.canvas-audio-node-config, .canvas-node-color-popover, .canvas-audio-node-player, .im-voice-dialog, .canvas-node-viewer')) return;
      if (selectedImage && event.target.closest?.('.canvas-image-node-config, .canvas-node-color-popover, .canvas-node-viewer')) return;
      if (selectedVideo && event.target.closest?.('.canvas-video-node-config, .canvas-node-color-popover')) return;
      if (selectedClip && event.target.closest?.('.canvas-clip-node-config, .canvas-node-color-popover')) return;
      if (selectedNode.kind === '文本' &&
        (event.target.closest?.('[data-canvas-node]')?.dataset.canvasNode === selectedNode.id ||
          event.target.closest?.('.canvas-text-node-config, .canvas-text-node-info, .canvas-node-color-popover'))) return;
      if (event.target.closest?.('.im-asset-detail, .iad-full, .iad-destination, .canvas-editor-lightbox')) return;
      const ownedPanel = event.target.closest?.('[data-canvas-side-panel]');
      if (ownedPanel && referenceTrigger.current && promptPanel.contains(referenceTrigger.current)) return;
      // Node settings render in a portal outside their owning prompt panel.
      const popup = event.target.closest?.('.im-node-settings-popup, .canvas-select-menu');
      if (popup && promptPanel.querySelector(`[aria-controls="${CSS.escape(popup.id)}"]`)) return;
      // Mention menus are portaled to the document body; keep clicks in the
      // menu inside the prompt panel that owns its controlled listbox.
      const mentionListId = event.target.closest?.('.im-mention-menu')?.querySelector(':scope > .im-mention-options[role="listbox"]')?.id;
      if (mentionListId && promptPanel.querySelector(`[aria-controls="${CSS.escape(mentionListId)}"]`)) return;
      setDismissedPromptNodeId(selectedNode.id);
    };
    document.addEventListener('pointerdown', dismissPromptOutside, true);
    return () => document.removeEventListener('pointerdown', dismissPromptOutside, true);
  }, [promptPanel, selectedNode?.id, selectedNode?.kind, selectedImage, selectedVideo, selectedAudio, selectedStoryboard, selectedClip, dismissedPromptNodeId, fullWorkspaceOpen]);
  const documentSnapshot = JSON.stringify({ ...initialDocument, inlineTextVersion: 1, nodeLayoutVersion: 2, nodes, dailyCreation, lastNodeNumbers, edges: nodeEdges, importedNightBatches: [...importedBatches.current], conversationOpen: false,
    groupNames: { ...groupNames, byId: Object.fromEntries(frames.map(frame => [frame.id, groupNames.byId[frame.id]])) },
    groupColors: Object.fromEntries(frames.filter(frame => groupColors[frame.id]).map(frame => [frame.id, groupColors[frame.id]])),
  });
  const latestSnapshot = useRef(documentSnapshot);
  latestSnapshot.current = documentSnapshot;
  const recoveredDailyRequest = (initialDocument.dailyCreation?.nodes || []).some(node =>
    node.production?.role === 'script' && ['queued', 'generating', 'checking'].includes(node.production.status));
  const lastSaved = useRef((initialDocument.nodes || []).some(node => node.production) || recoveredDailyRequest || dailyCreation !== initialDocument.dailyCreation ? null : documentSnapshot);
  const editorEpoch = useRef(window.IMCanvasRecovery?.epoch(project.id));
  useEffect(() => {
    const recovery = window.IMCanvasRecovery;
    if (!recovery || sharedWriter) return;
    const reopened = event => { if (event.detail.id === project.id) location.reload(); };
    const changed = event => {
      if (event.key === recovery.epochKey(project.id) && recovery.epoch(project.id) !== editorEpoch.current) location.reload();
    };
    const failed = e => setToast('画布已在本机保存，历史快照同步失败：' + e.detail);
    const check = () => { if (!document.hidden) recovery.checkEpoch(project).catch(e => failed({detail:e.message})); };
    window.addEventListener('im-canvas-restored',reopened);
    window.addEventListener('im-canvas-archive-error',failed);
    window.addEventListener('storage',changed);
    window.addEventListener('focus',check);
    const timer = window.setInterval(check,30000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('im-canvas-restored',reopened);
      window.removeEventListener('im-canvas-archive-error',failed);
      window.removeEventListener('storage',changed);
      window.removeEventListener('focus',check);
      recovery.flush(project.id);
    };
  }, [project.id, documentKey, sharedWriter]);
  useEffect(() => {
    if (lastSaved.current === documentSnapshot) return;
    if (sharedWriter) {
      sharedWriter.save(documentSnapshot);
      lastSaved.current = documentSnapshot;
      return;
    }
    try {
      if (window.IMCanvasProjectFiles.projectListKey() !== projectListKey) return;
      if (window.IMCanvasRecovery && window.IMCanvasRecovery.epoch(project.id) !== editorEpoch.current) {
        location.reload();
        return;
      }
      if (window.IMCanvasRecovery) {
        window.IMCanvasRecovery.saveDocument(project,documentSnapshot,[...explainedDeletions.current],editorEpoch.current);
      } else localStorage.setItem(documentKey, documentSnapshot);
      explainedDeletions.current.clear();
      lastSaved.current = documentSnapshot;
      window.IMCanvasProjectFiles.notifyCanvasChanged(project.id);
      markProjectUpdated(project.id, projectListKey);
    } catch {
      setToast('浏览器存储空间不足或不可用，画布更改未能完整保存');
    }
  }, [documentSnapshot, project.id, projectListKey, documentKey, sharedWriter]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let generation = 0;
    const refresh = async () => {
      const token = ++generation;
      try {
        const catalog = await window.IMLibrary.getCatalog();
        if (token === generation) setPublicAssetCatalog(catalog);
      } catch {
        if (token === generation) setToast('公共素材读取失败，请刷新页面重试');
      } finally {
        if (token === generation) setPublicCatalogReady(true);
      }
    };
    const onVisible = () => { if (!document.hidden) refresh(); };
    refresh();
    window.addEventListener('im-library-change', refresh);
    window.addEventListener('im-permissions-changed', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      generation++;
      window.removeEventListener('im-library-change', refresh);
      window.removeEventListener('im-permissions-changed', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const saveUploads = async files => {
    let ids;
    try {
      if (window.IMCanvasProjectFiles.projectListKey() !== projectListKey) return false;
      ids = await window.IMCanvasProjectFiles.add(project.id, files);
    } catch {
      setToast('素材保存失败，请检查浏览器存储空间后重试');
      return false;
    }
    try {
      markProjectUpdated(project.id, projectListKey);
    } catch {
      setToast('素材已保存，项目更新时间未能同步');
    }
    return ids;
  };
  async function uploadClipSources(node, files) {
    const ids = await saveUploads(files);
    if (!ids) return;
    const sources = files.map((file, index) => ({
      id:ids[index], projectId:project.id, source:'project', type:file.type.split('/')[0], name:file.name,
    }));
    const addSources = prepareClipImport(sources);
    patchNode(node.id, current => current.locked ? {} : addSources(current));
    setToast('已上传 ' + ids.length + ' 个素材');
  }
  const pasteCanvasContent = async event => {
    if (clipPicker) return;
    if (event.target.closest?.('input, textarea, [contenteditable="true"], dialog, [role="dialog"]')) return;
    const clipboardItems = Array.from(event.clipboardData?.items || []);
    const files = clipboardItems.map(item => item.kind === 'file' ? item.getAsFile() : null).filter(file =>
      file && /^(image|video|audio)\//u.test(file.type));
    const plainText = event.clipboardData?.getData('text/plain') || '';
    if (!files.length && !plainText.trim()) return;
    event.preventDefault();
    const rect = canvasViewportRef.current.getBoundingClientRect();
    const center = camera.clientToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (files.length) {
      const ids = await saveUploads(files);
      if (!ids) return;
      files.forEach((file, index) => {
        const kind = mediaNodeKind(file);
        addNode('已上传：' + file.name, kind, { x: center.x + (index - (files.length - 1) / 2) * 28, y: center.y },
          { source: 'project', projectId: project.id, id: ids[index], name: file.name }, files.length > 1);
      });
      if (files.length > 1) centerOnNewItems(files.map((file, index) => {
        const kind = mediaNodeKind(file), size = nodeSize(kind);
        return { kind, x: center.x + (index - (files.length - 1) / 2) * 28 - size.width / 2, y: center.y };
      }));
      return;
    }
    addNode(plainText.trim(), '文本', center);
  };
  const startLibraryAssetDrag = (event, file, source) => {
    const token = `asset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    libraryAssetDragRef.current = { token, file, source };
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData(canvasAssetDragType, token);
    event.dataTransfer.setData('text/plain', file.name || '画布素材');
  };
  const endLibraryAssetDrag = () => {
    libraryAssetDragRef.current = null;
    setFileDragActive(false);
  };
  const handleCanvasFileDrop = async event => {
    event.preventDefault();
    setFileDragActive(false);
    const dragToken = event.dataTransfer?.getData(canvasAssetDragType);
    const libraryAsset = libraryAssetDragRef.current;
    if (dragToken && libraryAsset?.token === dragToken) {
      const position = camera.clientToWorld(event.clientX, event.clientY);
      if (libraryAsset.source === 'public') await addPublicAsset(libraryAsset.file, position);
      else await addProjectAsset(libraryAsset.file, position);
      return;
    }
    const files = Array.from(event.dataTransfer?.files || []).filter(file => /^(image|video|audio)\//u.test(file.type));
    if (!files.length) return;
    const ids = await saveUploads(files);
    if (!ids) return;
    const position = camera.clientToWorld(event.clientX, event.clientY);
    files.forEach((file, index) => {
      const kind = mediaNodeKind(file);
      addNode('已上传：' + file.name, kind, { x: position.x + index * 36, y: position.y },
        { source: 'project', projectId: project.id, id: ids[index], name: file.name }, files.length > 1);
    });
    if (files.length > 1) centerOnNewItems(files.map((file, index) => {
      const kind = mediaNodeKind(file), size = nodeSize(kind);
      return { kind, x: position.x + index * 36 - size.width / 2, y: position.y };
    }));
  };
  const pendingHumanAssetFocus = useRef(null);
  React.useLayoutEffect(() => {
    const focus = pendingHumanAssetFocus.current;
    if (!focus) return;
    const frame = frames.find(item => item.id === focus.id);
    if (!frame) return;
    pendingHumanAssetFocus.current = null;
    const box = groupBounds(frame), view = camera.getWorldViewport(), padding = cameraPadding();
    if (accountPreferences.autoCenterNewNodes || (!focus.position &&
      (box.x < view.x + padding.left / scale || box.x + box.width > view.x + view.width - padding.right / scale ||
       box.y < view.y + padding.top / scale || box.y + box.height > view.y + view.height - padding.bottom / scale))) {
      camera.fitBounds(box, padding, 1);
    }
  }, [frames]);
  const addHumanAsset = async (file, position) => {
    if (!file.person) {
      setToast('数字人素材读取失败，请重新打开画布素材');
      return;
    }
    const files = window.IMCanvasProjectFiles;
    const checkTarget = () => {
      if (!canvasViewportRef.current || files.projectListKey() !== projectListKey) throw Error('画布已切换');
    };
    let combinedViews;
    try {
      combinedViews = await composeLegacyHumanViews(file, project.id, checkTarget);
    } catch {
      setToast('未能合成三视图，原图已保留在三视图节点的参考素材中');
    }
    try { checkTarget(); } catch { return; }
    const groupId = 'human-asset-' + (globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2));
    const view = camera.getWorldViewport();
    pendingHumanAssetFocus.current = { id: groupId, position };
    editCanvas(current => {
      const occupied = [...current.nodes.map(nodeBounds), ...humanGroupFrames(current.nodes).map(groupBounds)];
      const { nodes: members, edges } = createHumanAssetGroup(file, { groupId, view, position, occupied, combinedViews });
      files.markHumanAssetCopy(file, members);
      return { ...appendCanvasNodes(current, members), nodeEdges: [...current.nodeEdges, ...edges],
        groupNames: { ...current.groupNames, byId: { ...current.groupNames.byId, [groupId]: file.name } } };
    });
    selectGroup(groupId);
    setOpenPanel(null);
  };
  function addPublicSeries(images, position, id = 'series-' + (crypto.randomUUID?.() || Date.now())) {
    const view = camera.getWorldViewport(), padding = cameraPadding();
    const area = {
      x:view.x + padding.left / scale, y:view.y + padding.top / scale,
      width:view.width - (padding.left + padding.right) / scale,
      height:view.height - (padding.top + padding.bottom) / scale,
    };
    const { nodes: additions, bounds } = imageSeriesLayout(images, {
      id, area, position, occupied:[...nodes.map(nodeBounds), ...frames.map(groupBounds)],
      creationSettings:resolvePreferredNodeSettings('图片', {}), generationQuantity:accountPreferences.imageCount,
    });
    editCanvas(current => appendCanvasNodes(current, additions));
    setSelectedNodeIds(additions.map(node => node.id));
    if (accountPreferences.autoCenterNewNodes || bounds.x < area.x || bounds.y < area.y ||
        bounds.x + bounds.width > area.x + area.width || bounds.y + bounds.height > area.y + area.height) {
      camera.fitBounds(bounds, padding, 1);
    }
    setToast('已添加 ' + additions.length + ' 张图片到画布');
  }
  const [incomingSeries, setIncomingSeries] = useState(null);
  useEffect(() => {
    if (shareRole && shareRole !== 'owner') return;
    const api = window.IMCanvasProjectFiles;
    const receive = event => {
      if (event && event.detail.projectId !== project.id) return;
      if (api.projectListKey() !== projectListKey) return;
      const next = api.nextPublicSeries(project.id);
      setIncomingSeries(current => current?.id === next?.id ? current : next);
    };
    receive();
    window.addEventListener('im-canvas-assets-change', receive);
    return () => window.removeEventListener('im-canvas-assets-change', receive);
  }, [project.id, projectListKey, shareRole]);
  useEffect(() => {
    if (incomingSeries && !nodes.some(node => node.id === incomingSeries.id + '-0')) {
      addPublicSeries(incomingSeries.images, null, incomingSeries.id);
    }
  }, [incomingSeries?.id]);
  const addPublicAsset = async (file, position = null) => {
    if (file.groupImages?.length) return addPublicSeries(file.groupImages, position);
    const type = assetType(file);
    if (type === 'person') {
      const profile = file.source === 'public-person' ? file : mentionAssets.find(item => item.source === 'public-person' && item.name === file.name);
      if (profile) {
        try {
          const resolved = await window.IMCanvasProjectFiles.resolveCanvasAsset(profile);
          if (resolved?.person) return addHumanAsset(resolved, position);
        } catch { setToast('数字人素材读取失败，请重试'); return; }
      }
      if (file.person) return addHumanAsset(file, position);
      if (file.source === 'public-person') { setToast('数字人素材已不可用'); return; }
      const ref = { source:'public', id:file.id, type:'image', name:file.name };
      return addHumanAsset({ ...file, ref, person:{ faceRef:ref } }, position);
    }
    const ref = { source: 'public', id: file.id, name: file.name, type };
    if (type === 'text') {
      try {
        const content = file.text ?? await file.blob.text();
        addNode(content, '文本', position, ref);
      } catch {
        setToast('文本素材读取失败，请重试');
      }
      return;
    }
    addNode('公共素材：' + file.name, mediaNodeKind(file), position, ref);
  };
  const addProjectAsset = async (file, position = null) => {
    const type = assetType(file);
    if (type === 'person') return addHumanAsset(file, position);
    const ref = file.ref || { source: file.sample ? 'sample' : 'project', id: file.id, name: file.name, type,
      ...(file.projectId && { projectId: file.projectId }) };
    if (type === 'text') {
      try {
        const content = file.text ?? await file.blob.text();
        addNode(content, '文本', position, ref);
      } catch {
        setToast('文本素材读取失败，请重试');
      }
      return;
    }
    addNode('我的素材：' + file.name, mediaNodeKind(file), position, ref);
  };
  const attachNodeMedia = async (nodeId, file, trimRequest) => {
    const target = nodes.find(node => node.id === nodeId);
    if (!target) return false;
    if (mediaNodeKind(file) !== target.kind) {
      setToast('请选择' + target.kind + '文件');
      return false;
    }
    const ids = await saveUploads([file]);
    if (!ids || trimRequest?.signal.aborted) return false;
    const media = { source: 'project', projectId: project.id, id: ids[0], name: file.name };
    setNodes(items => items.map(node => node.id === nodeId && (!trimRequest || (!node.locked && node.media === target.media && node.generatedPreview === target.generatedPreview))
      ? { ...node, content: promptValue(node), media, generatedPreview: undefined, pendingGeneration: undefined } : node));
    return true;
  };
  function cancelAudioTrim() {
    audioTrimRequest.current?.abort();
    audioTrimRequest.current = null;
    setAudioTrimDraft(null);
  }
  function toggleAudioTrim() {
    if (audioTrim) { cancelAudioTrim(); return; }
    const element = selectedAudioElement;
    if (!element || !Number.isFinite(element.duration) || element.duration <= 0) {
      setToast('音频加载完成后即可截取');
      return;
    }
    setDismissedPromptNodeId(null);
    setAudioTrimDraft({ id: selectedNode.id, element, start: 0, end: element.duration / 2 });
  }
  async function saveAudioTrim() {
    if (!audioTrim || audioTrimRequest.current) return;
    const request = new AbortController();
    audioTrimRequest.current = request;
    setAudioTrimDraft({ ...audioTrim, busy: true });
    const { id, element, start, end } = audioTrim;
    element.pause();
    try {
      const file = await createTrimmedAudio(element.currentSrc || element.src, start, end,
        element.dataset.downloadName || nodeTitle(selectedNode), request.signal);
      if (await attachNodeMedia(id, file, request)) setAudioTrimDraft(null);
    } catch {
      if (!request.signal.aborted) setToast('截取失败，请检查音频文件后重试');
    } finally {
      if (audioTrimRequest.current === request) {
        audioTrimRequest.current = null;
        setAudioTrimDraft(draft => draft && { ...draft, busy: false });
      }
    }
  }
  const canvasNames = new Map(assetProjects.map(item => [item.id, item.title]));
  const selectedAssetProject = canvasNames.has(assetProjectId) ? assetProjectId : '';
  useEffect(() => {
    if (assetProjectId && !selectedAssetProject) setAssetProjectId('');
  }, [assetProjectId, selectedAssetProject]);
  const files = selectedAssetProject
    ? mentionCatalog.projectFiles.filter(file => file.canvasIds.includes(selectedAssetProject))
    : mentionCatalog.projectFiles;
  const usedSamples = new Set(files.filter(file => file.ref.source === 'sample').map(file => file.ref.id));
  const assets = [...files, ...window.IMCanvasProjectFiles.samples.filter(file => !usedSamples.has(file.id) &&
    (!selectedAssetProject || file.demoCanvasId === selectedAssetProject))];
  const allowsReference = file => !referenceTarget || referenceTypes[referenceTarget.kind]?.includes(assetType(file) === 'person' ? 'image' : assetType(file));
  const assetNameQuery = projectAssetSearch.trim().toLocaleLowerCase();
  const projectCandidates = assets.filter(file => assetType(file) !== 'person' && allowsReference(file) && (!assetTypeFilter || assetType(file) === assetTypeFilter)
    && (!assetNameQuery || file.name?.toLocaleLowerCase().includes(assetNameQuery)));
  const projectAvailability = useAssetAvailability(projectCandidates, assetType, openPanel === 'project-assets' && !referenceTarget);
  const projectChoices = projectCandidates.filter(projectAvailability.available);
  function libraryCardProps(file, source) {
    return { onAdd: source === 'public' ? addPublicAsset : addProjectAsset,
      onDragStart: (event, dragged) => startLibraryAssetDrag(event, dragged, source), onDragEnd: endLibraryAssetDrag };
  }
  function pickReference(ref) {
    patchNode(referenceTarget.id, current => {
      const refs = current.references || [];
      const key = assetMentionKey(ref);
      if (refs.some(item => assetMentionKey(item) === key)) return { references:refs.filter(item => assetMentionKey(item) !== key) };
      const patch = { references:[...refs, ref] };
      if (current.kind === '视频' && !['首尾帧', '参考生视频', '全能参考'].includes(current.creationSettings?.referenceMode)) {
        patch.creationSettings = { ...current.creationSettings, referenceMode:ref.type === 'image' && !refs.length ? '图生视频' : '参考生视频' };
      }
      return patch;
    });
  }
  function onLibraryKeyDown(event) {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      closeToolPanel();
    }
  }
  React.useEffect(() => {
    if (!openPanel || !referenceTargetId) return;
    if (!referenceTarget) { setOpenPanel(null); return; }
    document.querySelector('#canvas-panel-' + openPanel + ' .canvas-node-list-tools button')?.focus({ preventScroll: true });
  }, [openPanel, referenceTargetId, referenceTarget?.id]);

  return (
    <AssetMentionCatalogStatus.Provider value={mentionContext}>
    <CanvasOverlayCamera.Provider value={camera.view}>
    <main className="canvas-editor" hidden={fullWorkspaceOpen} data-canvas-motion={accountPreferences.canvasMotion ? 'true' : 'false'} onFocusCapture={event => {
      textEditGroup.current = event.target.matches('textarea, [contenteditable="true"], input:not([type]), input[type="text"]') ? Symbol() : null;
    }} onBlurCapture={() => { textEditGroup.current = null; }}>
      <header className="canvas-editor-topbar">
        <div className="canvas-editor-project-pill">
          <button className="canvas-editor-back" aria-label="返回画布项目" title="返回 IM 画布" onClick={onBack}><img src="assets/project-editor/arrow-left.svg" alt="" /></button>
          <ProjectSwitcher project={project} projects={projects} />
          {canManageProject && <button type="button" className="canvas-editor-edit-project" aria-label="编辑画布" title="编辑画布"
            onClick={() => setProjectEditOpen(true)}><img src="assets/project-editor/pencil.svg" alt="" /></button>}
        </div>
        {window.IMAccess.session.profile && <AccountMenu profile={window.IMAccess.session.profile} onPanel={setAccountPanel}
          shareControl={<CanvasShare project={project} onNotify={setToast} onAccessChange={onAccessChange} prepareShare={() => prepareShare(() => latestSnapshot.current)} />}
          theme={accountTheme} onTheme={setAccountTheme} adminHref={adminRoute ? 'index.html#' + adminRoute : null} />}
      </header>
      <div className="canvas-editor-body">
        <div className="canvas-editor-tool-dock">
        <nav className="canvas-editor-rail" aria-label="画布工具">
          <button type="button" id="canvas-tool-add-node" className={'canvas-editor-tool' + (selectedClip || selectedScreenplay || clipPicker || nodeTypePicker?.openSource ? ' active' : '')} aria-haspopup="menu"
            aria-expanded={Boolean(nodeTypePicker)} aria-controls={nodeTypePicker ? 'canvas-node-type-picker' : undefined}
            onPointerEnter={event => openNodePickerFromTool(event, true)} onPointerLeave={scheduleNodePickerHoverClose}
            onClick={event => openNodePickerFromTool(event)}><Icon name="plus" size={20} /><span>添加节点</span></button>
          <div className="canvas-editor-rail-rule" />
          {panelTools.filter(tool => tool.id !== 'public-assets' && (tool.id !== 'node-list' || accountPreferences.showNodeNavigation)).map(tool => <button key={tool.id} type="button" id={'canvas-tool-' + tool.id}
            className={`canvas-editor-tool ${openPanel === tool.id ? 'active' : ''}`} data-canvas-panel-trigger={tool.id}
            aria-expanded={openPanel === tool.id} aria-controls={openPanel === tool.id ? 'canvas-panel-' + tool.id : undefined}
            onPointerEnter={event => openToolPanelOnHover(tool.id, event)}
            onPointerLeave={event => scheduleToolPanelHoverClose(tool.id, event)}
            onClick={() => {
              showToolPanel(tool.id);
            }}><Icon name={tool.icon} size={20} /><span>{tool.label}</span></button>)}
          <div className="canvas-editor-rail-rule" />
          {panelTools.filter(tool => tool.id === 'public-assets').map(tool => <button key={tool.id} type="button" id={'canvas-tool-' + tool.id}
            className={`canvas-editor-tool ${openPanel === tool.id ? 'active' : ''}`} data-canvas-panel-trigger={tool.id}
            aria-expanded={openPanel === tool.id} aria-controls={openPanel === tool.id ? 'canvas-panel-' + tool.id : undefined}
            onPointerEnter={event => openToolPanelOnHover(tool.id, event)}
            onPointerLeave={event => scheduleToolPanelHoverClose(tool.id, event)}
            onClick={() => showToolPanel(tool.id)}><Icon name={tool.icon} size={20} /><span>{tool.label}</span></button>)}
          <button type="button" id="canvas-tool-prompt-library" className={`canvas-editor-tool ${openPanel === 'prompt-library' ? 'active' : ''}`}
            data-canvas-panel-trigger="prompt-library" aria-expanded={openPanel === 'prompt-library'}
            aria-controls={openPanel === 'prompt-library' ? 'canvas-panel-prompt-library' : undefined}
            onPointerEnter={event => openToolPanelOnHover('prompt-library', event)}
            onPointerLeave={event => scheduleToolPanelHoverClose('prompt-library', event)}
            onClick={() => showToolPanel('prompt-library')}>
            <Icon name="file-text" size={20} /><span>提示词库</span></button>
        </nav>
        {openPanel === 'node-list' && <aside id="canvas-panel-node-list" className="canvas-node-list-panel" data-canvas-side-panel="true" aria-label="节点列表"
          data-empty={nodes.length ? undefined : 'true'} onKeyDown={onLibraryKeyDown}
          onPointerEnter={keepToolPanelOpenOnHover} onPointerLeave={event => scheduleToolPanelHoverClose('node-list', event)}>
          <ToolPanelHeader title="节点列表" onClose={closeToolPanel}
            closeIcon={<img src={nodes.length ? 'assets/project-editor/close.svg' : 'assets/workspace/detail-close.svg'} alt="" />} />
          <FilterableNodeList nodes={nodes} groupNames={groupNames} groupColors={groupColors}
            collapsedGroups={collapsedNodeGroups} toggleGroup={toggleNodeGroup}
            selection={selection} locateNode={locateNode} locateGroup={locateGroup} getNodeIcon={getNodeIcon} publicFiles={publicMediaFiles} />
        </aside>}
        {openPanel === 'daily-creation' && <aside id="canvas-panel-daily-creation" className="canvas-node-list-panel dc-sidebar-panel"
          data-canvas-side-panel="true" data-empty={!dailyCalendar.rows.length ? 'true' : undefined}
          aria-label="每日创作" onKeyDown={onLibraryKeyDown}
          onPointerEnter={keepToolPanelOpenOnHover} onPointerLeave={event => scheduleToolPanelHoverClose('daily-creation', event)}>
          <ToolPanelHeader title="每日创作" onClose={closeToolPanel}
            titleControl={<DailyCreationDatePicker date={dailyCalendar.date} onChange={refreshDailyCalendar}
              onOpen={() => {
                clearToolPanelHoverTimer();
                toolPanelHoverActive.current = false;
                toolPanelHoverId.current = null;
              }} />}
            closeIcon={<img src={dailyCalendar.rows.length ? 'assets/project-editor/close.svg' : 'assets/workspace/detail-close.svg'} alt="" />}>
            <button type="button" aria-label={dailyCalendar.loading ? '正在刷新每日任务' : '刷新每日任务'}
              title={dailyCalendar.loading ? '正在刷新每日任务' : '刷新每日任务'} aria-busy={dailyCalendar.loading} disabled={dailyCalendar.loading}
              onClick={() => refreshDailyCalendar(dailyCalendar.date)}>
              <RefreshCw size={16} aria-hidden="true" className={dailyCalendar.loading ? 'dc-spinner' : undefined} />
            </button>
          </ToolPanelHeader>
          <DailyCreationList variant="sidebar" rows={dailyCalendar.rows} date={dailyCalendar.date} nodes={dailyCreation.nodes} oralBySchedule={dailyCreation.oral}
            graphicBySchedule={dailyCreation.graphic}
            mixcutBySchedule={dailyCreation.mixcut}
            resolveMixcutScript={resolveDailyMixcutScript}
            loading={dailyCalendar.loading} error={dailyCalendar.error} sourceUrl={SCHEDULE_SOURCE}
            onRefresh={refreshDailyCalendar} onOpen={openDailyCreation} />
        </aside>}
        {referenceTarget && openPanel === 'project-assets' && <NodeAssetMenu anchor={referenceTrigger.current} assets={mentionAssets} references={referenceTarget.references}
          allowed={referenceTypes[referenceTarget.kind]} onSelect={pickReference} onClose={closeToolPanel} />}
        {openPanel === 'project-assets' && !referenceTarget && <aside id="canvas-panel-project-assets" className="canvas-assets-panel canvas-project-assets-panel" onKeyDown={onLibraryKeyDown}
          onPointerEnter={keepToolPanelOpenOnHover} onPointerLeave={event => scheduleToolPanelHoverClose('project-assets', event)}
          data-canvas-side-panel="true" aria-label="画布素材">
          <ToolPanelHeader title="画布素材" onClose={closeToolPanel} closeIcon={<img src="assets/workspace/detail-close.svg" alt="" />}
            titleControl={<AssetProjectFilter heading="画布素材" currentProjectId={project.id}
              projects={assetProjects} value={selectedAssetProject} onChange={setAssetProjectId} />} />
          <div className="canvas-assets-toolbar canvas-project-asset-controls">
            <label className="canvas-assets-search"><img src="assets/project-assets/search.svg" alt="" />
                <input id="canvas-project-asset-search" type="search" aria-label="搜索名称"
                  aria-controls="canvas-project-assets-results" placeholder="搜索名称" value={projectAssetSearch}
                  onChange={event => setProjectAssetSearch(event.target.value)} onKeyDown={event => {
                    if (event.key !== 'Escape' || (!projectAssetSearch && !event.nativeEvent.isComposing)) return;
                    event.stopPropagation();
                    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                    event.preventDefault();
                    setProjectAssetSearch('');
                  }} />
            </label>
          </div>
          <div className="canvas-assets-type-filter" role="tablist" aria-label="素材类型筛选" onKeyDown={event => {
            const current = assetTypeFilters.findIndex(option => option.value === assetTypeFilter);
            const next = { ArrowRight: (current + 1) % assetTypeFilters.length, ArrowLeft: (current + assetTypeFilters.length - 1) % assetTypeFilters.length,
              Home: 0, End: assetTypeFilters.length - 1 }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            const value = assetTypeFilters[next].value;
            setAssetTypeFilter(value);
            requestAnimationFrame(() => document.getElementById('canvas-project-asset-type-' + (value || 'all'))?.focus({ preventScroll: true }));
          }}>
            <div className="canvas-assets-type-tabs">
              {assetTypeFilters.map(option => {
                const id = 'canvas-project-asset-type-' + (option.value || 'all');
                return <button key={option.value || 'all'} id={id} type="button" role="tab" className="canvas-assets-type-tab"
                  aria-selected={assetTypeFilter === option.value} aria-controls="canvas-project-assets-results"
                  tabIndex={assetTypeFilter === option.value ? 0 : -1} onClick={() => setAssetTypeFilter(option.value)}>
                  {option.label}
                </button>;
              })}
            </div>
          </div>
          <div className="canvas-project-assets-list" id="canvas-project-assets-results" role="tabpanel"
            aria-labelledby={'canvas-project-asset-type-' + (assetTypeFilter || 'all')}>
            {mentionCatalog.error && <p className="canvas-project-assets-empty" role="status">素材读取失败，请重新打开「画布素材」重试</p>}
            {projectChoices.length > 0 && <div className="canvas-project-assets-grid">
            {projectChoices.map(file => <AssetCard key={file.key || file.id} file={file}
              owner={!selectedAssetProject && [file.canvasIds?.map(id => canvasNames.get(id)).join('、') || '共享示例素材',
                (file.createdAt || file.generatedAt) && formatAssetGeneratedAt(file)].filter(Boolean).join(' · ')}
              showTypeLabel onUnavailable={projectAvailability.markUnavailable} onPreview={file => setPreviewAsset({...file, detailSource:'project',
                detailCanvas:canvasNames.get(selectedAssetProject || file.demoCanvasId || file.canvasIds?.[0]) || ''})} {...libraryCardProps(file, 'project')} />)}
            </div>}
            {!projectChoices.length && !mentionCatalog.error && <div className="canvas-project-assets-empty" role="status"><Icon name="folder-open" size={25} />
              <span>{mentionCatalog.loading || projectAvailability.loading ? '正在读取素材…' : assetNameQuery ? '未找到匹配的素材' : '此画布暂无素材'}</span></div>}
          </div>
        </aside>}
        {openPanel === 'public-assets' && <aside id="canvas-panel-public-assets" className="canvas-assets-panel" onKeyDown={onLibraryKeyDown}
          onPointerEnter={keepToolPanelOpenOnHover} onPointerLeave={event => scheduleToolPanelHoverClose('public-assets', event)}
          data-canvas-side-panel="true" aria-label="公共素材">
          <ToolPanelHeader title="公共素材" onClose={closeToolPanel} closeIcon={<img src="assets/workspace/detail-close.svg" alt="" />} />
          <PublicAssetBrowser catalog={publicAssetCatalog} ready={publicCatalogReady}
            view={publicView} onView={setPublicView} allowsReference={allowsReference} typeOf={assetType}
            renderCard={(file, images, category, onUnavailable, card) => <AssetCard key={card?.id || file.key || file.id} file={images ? { ...file, groupImages:images } : file} showTypeLabel groupImages={images}
              onUnavailable={onUnavailable} generalCard={card}
              tags={card ? null : [...new Set(file.aiTags || file.keywords || [])]}
              onPreview={asset => setPreviewAsset({ ...asset, category, detailSource:'public' })} {...libraryCardProps(file, 'public')} />} />
        </aside>}
        {openPanel === 'prompt-library' && <aside id="canvas-panel-prompt-library" className="canvas-assets-panel canvas-prompt-library-panel"
          onPointerEnter={keepToolPanelOpenOnHover} onPointerLeave={event => scheduleToolPanelHoverClose('prompt-library', event)}
          onPointerDown={() => {
            clearToolPanelHoverTimer();
            toolPanelHoverActive.current = false;
            toolPanelHoverId.current = null;
          }} onKeyDown={event => { if (!event.target.closest('dialog[open]')) onLibraryKeyDown(event); }}
          data-canvas-side-panel="true" aria-label="提示词库">
          <ToolPanelHeader title="提示词库" onClose={closeToolPanel} closeIcon={<img src="assets/night-batch-tasks/close-empty.svg" alt="" />} />
          <CanvasPromptLibrary projects={projects} onApply={referenceTarget ? text => {
            const key = referenceTarget.kind === '文本' ? 'textPrompt' : 'content';
            patchNode(referenceTarget.id, { [key]:text, promptMentions:[] });
            closeToolPanel();
          } : undefined} />
        </aside>}
        </div>
        <section ref={canvasViewportRef} className={`canvas-viewport ${temporaryHand || (viewMode === 'hand' && !clipPicker) ? 'is-hand' : ''} ${temporaryHand ? 'is-space-hand' : ''} ${panning ? 'is-panning' : ''} ${draggingNodes ? 'is-dragging-nodes' : ''} ${fileDragActive ? 'is-file-dragging' : ''}`} aria-label="画布工作区"
          aria-keyshortcuts="Meta+Z Control+Z Meta+Shift+Z Control+Shift+Z Control+Y" tabIndex={0}
          onPaste={pasteCanvasContent}
          onDragOver={event => {
            const types = Array.from(event.dataTransfer?.types || []);
            if (types.includes('Files') || types.includes(canvasAssetDragType)) {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'copy';
              setFileDragActive(true);
            }
          }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFileDragActive(false); }}
          onDrop={clipPicker ? undefined : handleCanvasFileDrop}
          onPointerDownCapture={beginPan} onPointerDown={handleWorkspacePointerDown} onPointerMove={handleWorkspacePointerMove} onPointerUp={handleWorkspacePointerUp}
          onPointerCancel={cancelPointerAction} onLostPointerCapture={event => { if (pointerActionRef.current?.pointerId === event.pointerId) cancelPointerAction(); }}
          onClickCapture={event => { if (temporaryHand && event.target.closest('.canvas-world')) { event.preventDefault(); event.stopPropagation(); } }}
          onDoubleClick={event => {
            if (!clipPicker && !temporaryHand && !camera.gestureActive() && !event.target.closest('.canvas-editor-node, .canvas-selection-toolbar, .canvas-node-type-picker, button, input, form')) {
              const rect = event.currentTarget.getBoundingClientRect();
              const world = camera.clientToWorld(event.clientX, event.clientY);
              setNodeTypePicker({ ...world, placement: 'bottom-right', screen: { x: event.clientX - rect.left, y: event.clientY - rect.top } });
            }
          }}>
        <div ref={workspaceRef} className="canvas-editor-workspace" data-clip-import={Boolean(clipPickTarget) || undefined} data-grid={options.grid} style={{ backgroundPosition: `${viewX}px ${viewY}px`, '--canvas-grid-pitch': `${gridPitch}px` }}>
          {!clipPicker && (selectedGroupId || selectedNodeIds.length > 1 || selectedControlNode) && (() => {
            const ids = new Set(selectedNodeIds);
            const selectedNodes = nodes.filter(node => ids.has(node.id));
            const center = (Math.min(...selectedNodes.map(node => node.x)) + Math.max(...selectedNodes.map(node => node.x + nodeSize(node).width))) / 2;
            const selectedFrames = frames.filter(frame => selection.groupIds.includes(frame.id));
            const top = Math.min(...selectedNodes.map(node => nodeBounds(node).y), ...selectedFrames.map(frame => groupBounds(frame).y));
            const pos = worldToScreen(center, top);
            return <CanvasToolbar key={selectedGroupId || 'selection'} className="canvas-selection-toolbar" label={selectedGroupId ? '编组操作' : '所选节点操作'}
              anchor={pos}>
            {selectedGroupId && <ColorLabelPicker palette label="设置编组颜色" value={groupColors[selectedGroupId]}
              onChange={color => setGroupColor(selectedGroupId, color)} />}
            {!selectedGroupId && selectedNodeIds.length > 1 &&
              <button type="button" onClick={groupSelectedNodes}><SelectionGroupIcon />编组</button>}
            {selectedNodes.some(node => node.groupId) && <button type="button" onClick={ungroupSelectedNodes}><SelectionGroupIcon separate />解组</button>}
            <button type="button" onClick={invertSelection}><ArrowLeftRight size={15} aria-hidden="true" />反选</button>
          </CanvasToolbar>;
          })()}
          <div className="canvas-world" style={{ ...camera.worldStyle, '--canvas-mark-size': `${8 / scale}px` }}>
          {alignmentGuides && <svg className="canvas-alignment-guides" aria-hidden="true">
            {alignmentGuides.map((line, i) => <line key={i} {...line} vectorEffect="non-scaling-stroke" />)}
          </svg>}
          {selectionBox && <div className="canvas-selection-box" style={{ left: selectionBox.x, top: selectionBox.y, width: selectionBox.width, height: selectionBox.height, borderWidth: 1 / scale }} />}
          {frames.map(frame => {
            const box = groupFrameBounds(frame);
            return <div key={frame.id} data-canvas-group={frame.id}
              data-human-group={frame.human || undefined}
              data-storyboard-group={String(frame.id).startsWith('storyboard-images-') || undefined}
              data-storyboard-focus={String(frame.id).startsWith('storyboard-images-') && (selectedNode?.groupId === frame.id || selectedGroupId === frame.id) || undefined}
              className={'im-human-group-frame' + (selection.groupIds.includes(frame.id) ? ' selected' : '')}
              role="group" tabIndex={0} aria-label={groupNames.byId[frame.id]}
              onPointerDownCapture={event => handleGroupPointerDown(event, frame.id)}
              onDoubleClick={event => event.stopPropagation()}
              onKeyDown={event => {
                if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
                event.preventDefault(); selectGroup(frame.id);
              }} style={{
            left:box.x, top:box.y, width:box.width, height:box.height
          }}><div className="canvas-group-name">{frame.human ? <img src="assets/human-creation/group.svg" alt="" /> :
            String(frame.id).startsWith('storyboard-images-') && <img src="assets/storyboard-node/group.svg" alt="" />}
            <InlineName value={groupNames.byId[frame.id]} label="组名" onCommit={name => renameGroup(frame.id, name)} />
            <ColorMark color={labelColor(groupColors[frame.id])} label={groupNames.byId[frame.id]} onLocate={() => locateGroup(frame.id, true)} /></div></div>;
          })}
          <svg className="canvas-editor-connections" role="group" aria-label="节点连线"
            style={{ '--edge-hit-width': 16 / scale + 'px', '--edge-active-width': 3 / scale + 'px' }}>
            {nodeEdges.map(edge => {
              const from = nodesById.get(edge.from);
              const to = nodesById.get(edge.to);
              if (!from || !to) return null;
              const related = focusNodes.has(from.id) || focusNodes.has(to.id) || selection.groupIds.includes(from.groupId) || selection.groupIds.includes(to.groupId) || selectedEdge?.id === edge.id;
              if (!related && (options.lines === 'related' || (options.lines === 'smart' && !inViewport(from) && !inViewport(to)))) return null;
              const start = connectionPort(from, edge.fromSide || 'right');
              const end = connectionPort(to, edge.toSide || 'left');
              const path = connectionPath(start, end);
              const edgeSelected = selectedEdge?.id === edge.id;
              const showFlow = activeConnections.edgeIds.has(edge.id);
              return <g key={edge.id} data-canvas-edge={edge.id}
                role="button" tabIndex={0} display={connectionDraft?.edgeId === edge.id ? 'none' : undefined}
                aria-label={'连线：' + nodeTitle(from) + ' → ' + nodeTitle(to)} aria-pressed={edgeSelected}
                onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
                onClick={event => { if (!temporaryHand && !camera.gestureActive()) { selectEdge(edge); event.currentTarget.focus({ preventScroll: true }); } }}
                onKeyDown={event => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault(); event.stopPropagation(); selectEdge(edge);
                }}>
                <path className="canvas-edge-hit" d={path} fill="none" />
                <path className={showFlow ? 'canvas-edge-line is-flowing' : 'canvas-edge-line'} d={path} fill="none" strokeWidth="2" />
                {showFlow && <path className="canvas-edge-flow" d={path} fill="none" aria-hidden="true" />}
              </g>;
            })}
            {connectionDraft && (() => {
              const { fixedId, fixedSide, target, movingEnd, x, y } = connectionDraft;
              const fixedNode = nodesById.get(fixedId);
              if (!fixedNode) return null;
              const fixed = connectionPort(fixedNode, fixedSide);
              const targetNode = target && nodesById.get(target.id);
              const free = targetNode ? connectionPort(targetNode, target.side) : { x, y, side: x > fixed.x ? 'left' : 'right' };
              return <path d={movingEnd === 'from' ? connectionPath(free, fixed) : connectionPath(fixed, free)} fill="none"
                strokeWidth="2" strokeDasharray="5 4" />;
            })()}
          </svg>
          {nodes.map(node => {
            const card = cardKinds.includes(node.kind);
            const mediaNode = mediaKinds.includes(node.kind);
            const imageCard = node.kind === '图片';
            const videoCard = node.kind === '视频';
            const audioCard = node.kind === '音频';
            const clipCard = node.kind === '剪辑';
            const browserCard = node.kind === '浏览器';
            const clipCandidate = clipSources.has(node.id);
            const pickedOrder = clipOrder.get(node.id) || 0;
            const screenplay = isScreenplayNode(node);
            const nodeType = screenplay ? screenplayTitle : node.kind;
            const connector = screenplay ? <img src={screenplayAssets + 'connector.svg'} alt="" /> : <Icon name="plus" size={14} />;
            const storyboard = node.kind === '分镜';
            const name = nodeTitle(node);
            const isSelected = !clipPicker && selection.nodeIds.includes(node.id);
            const mediaRef = selectedNode?.id === node.id ? setSelectedMediaElement : undefined;
            const dropSide = connectionDraft?.target?.id === node.id ? connectionDraft.target.side : undefined;
            return <div key={node.id} data-canvas-node={node.id} data-human-role={node.humanRole} data-clip-node={clipCard || undefined} data-clip-candidate={clipCandidate || undefined}
              data-clip-picked={Boolean(pickedOrder) || undefined} data-clip-import-target={clipPickTarget?.id === node.id || undefined}
              data-production-role={node.production?.role} data-browser-node={browserCard || undefined}
              onPointerEnter={() => setHoverNode(node.id)} onPointerLeave={() => setHoverNode(null)} data-connection-side={dropSide} className={`canvas-editor-node ${card ? 'canvas-content-node' : ''} ${screenplay ? 'canvas-screenplay-node' : node.kind === '文本' ? 'canvas-text-node' : ''} ${imageCard ? 'canvas-image-node' : ''} ${videoCard ? 'canvas-video-node' : ''} ${audioCard ? 'canvas-audio-node' : ''} ${storyboard ? 'canvas-storyboard-node' : ''} ${isProductionControlNode(node) ? 'canvas-production-control' : node.production?.role === 'script' ? 'canvas-production-script' : ''} ${dropSide ? 'canvas-connection-target' : ''} ${isSelected ? 'selected' : ''} ${node.groupId ? 'grouped' : ''}`}
              data-storyboard-role={node.storyboardRole} data-flow-endpoint={activeConnections.nodeIds.has(node.id) || undefined}
              style={{ left: node.x, top: node.y, ...(card && nodeSize(node)) }}
              onPointerDownCapture={event => {
                if (clipPicker || !audioCard || event.button !== 0 || temporaryHand || camera.gestureActive() ||
                    !event.target.closest('.canvas-audio-node-player')) return;
                if (event.shiftKey || event.metaKey || event.ctrlKey) { handleNodePointerDown(event, node); return; }
                setDismissedPromptNodeId(null);
                setSelectedNodeIds([node.id]);
              }}
              onPointerDown={event => handleNodePointerDown(event, node)} onDoubleClick={event => {
                event.stopPropagation();
                if (clipPicker) return;
                if (!event.shiftKey && !temporaryHand && !screenplay && !isProductionControlNode(node) && node.kind === '文本') {
                  setSelectedNodeIds([node.id]);
                  setInlineTextId(node.id);
                }
                if (!event.shiftKey && !temporaryHand && audioCard && !audioTrim) {
                  event.currentTarget.querySelector('audio')?.pause();
                  setViewingNodeId(node.id);
                }
              }}>
              {!clipPicker && !browserCard && <><button type="button" className="canvas-node-connect-handle left" aria-label={`从${nodeType}节点左侧连线`} onPointerDown={event => handleConnectionStart(event, node, 'left')}>{audioCard ? <AudioNodeIcon name="connector" /> : connector}</button>
              <button type="button" className="canvas-node-connect-handle right" aria-label={`从${nodeType}节点右侧连线`} onPointerDown={event => handleConnectionStart(event, node, 'right')}>{audioCard ? <AudioNodeIcon name="connector" /> : connector}</button></>}
              <div className="canvas-editor-node-title" inert={clipPicker ? '' : undefined}>{audioCard ? <AudioNodeIcon name="title" /> : imageCard ? <img src="assets/image-node/image-title.svg" alt="" />
                : clipCard ? <img src="assets/clip-node/title.svg" alt="" />
                : videoCard ? <img src={clipCandidate ? 'assets/clip-node/video-title.svg' : 'assets/video-node/title.svg'} alt="" />
                : storyboard ? <img src={node.groupId?.startsWith('storyboard-images-') && !isSelected ? 'assets/storyboard-node/title-in-group.svg' : 'assets/storyboard-node/title.svg'} alt="" />
                : screenplay ? <img src={screenplayAssets + 'title.svg'} alt="" />
                : node.kind === '文本'
                ? <img src="assets/text-node/type.svg" width="15" height="15" alt="" />
                : <Icon name={getNodeIcon(node.kind)} size={15} />}
                <InlineName value={name} label="节点名称" onCommit={title => setNodes(items => items.map(item => item.id === node.id ? { ...item, title } : item))} />
                <ColorMark color={labelColor(node.labelColor)} label={name} onLocate={() => locateNode(node, true)} />
                {node.locked && <span className="canvas-node-lock-indicator" title="节点已锁定" aria-label="节点已锁定"><Icon name="lock" size={13} /></span>}
              </div>
              {browserCard ? <BrowserNode node={node} readOnly={productionReadOnly} onPatch={patchNode} />
              : clipCard ? <ClipNodeCard node={node} items={inputsForNode(node.id)} assets={mentionAssets} publicFiles={publicMediaFiles}
                {...previewPageProps(node)} mediaRef={mediaRef}
                onSelect={() => setSelectedNodeIds([node.id])} onAddMedia={() => openClipPicker(node)} onOpenStudio={() => {
                  // An empty clip node has nothing to edit yet, so ask for videos first.
                  const hasMedia = Boolean(node.clipTimeline?.items?.length || node.media || node.generatedPreview?.items?.length ||
                    (node.references || []).length || inputsForNode(node.id).some(item => item.available));
                  if (!hasMedia && !node.locked) { openClipPicker(node); return; }
                  setViewingNodeId(null);
                  setSelectedNodeIds([node.id]);
                  setClipStudioNodeId(node.id);
                }} />
              : screenplay ? <ScreenplayCard inactive={Boolean(clipPicker) || temporaryHand} onOpen={() => {
                setSelectedNodeIds([node.id]);
                setScreenplayStudioId(node.id);
              }} />
              : storyboard ? <StoryboardCard node={node} />
              : mediaNode || (node.kind === '数字人' && node.media) ? <div className="canvas-editor-node-body canvas-node-media-content" inert={clipPicker ? '' : undefined}
                onPointerDownCapture={event => {
                  draggedPlayButton.current = null;
                  if (!event.target.closest('audio') || temporaryHand || camera.gestureActive()) return;
                  if (event.shiftKey) handleNodePointerDown(event, node);
                  else setSelectedNodeIds([node.id]);
                }} onClickCapture={event => {
                  // Pointer capture can deliver a click to the play button after a drag.
                  const playButton = event.target.closest('[data-canvas-media-play]');
                  if ((event.detail && playButton && draggedPlayButton.current === playButton) ||
                      (event.shiftKey && event.target.closest('video, audio, [data-canvas-media-play]'))) {
                    event.stopPropagation();
                    event.preventDefault();
                  }
                }}>
                <MediaNodeBody showInfo={options.info} canvasPreview node={node.kind === '数字人' ? { ...node, kind: '图片' } : node} publicFiles={publicMediaFiles}
                  {...previewPageProps(node)} mediaRef={mediaRef} audioTrim={audioTrim?.id === node.id ? { trim: audioTrim, onCancelTrim: cancelAudioTrim,
                    onTrimChange: range => setAudioTrimDraft(draft => draft && { ...draft, ...range }) } : undefined}
                  onVideoDimensions={videoCard ? (width, height) => updateVideoDimensions(node.id, width, height) : undefined} />
              </div> : inlineTextId === node.id && node.kind === '文本' ?
                <AssetMentionInput autoFocus aria-label="节点文字" className="canvas-editor-node-body canvas-node-text-content canvas-text-input"
                  style={{ fontSize: `${node.textFontSize || defaultTextFontSize}px` }}
                  placeholder="输入文本，或 @ 引用素材…" value={node.content || ''} mentions={node.contentMentions} assets={mentionAssets} onChange={(content, contentMentions) => {
                    setNodes(items => items.map(item => item.id === node.id
                      ? { ...item, content, contentMentions, generatedPreview: undefined, pendingGeneration: undefined } : item), textEditGroup.current);
                  }} onBlur={() => setInlineTextId(null)} onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
                  onKeyDown={event => {
                    event.stopPropagation();
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
                      event.preventDefault();
                      canvasViewportRef.current.focus({ preventScroll: true });
                    }
                  }} /> :
                <div className={'canvas-editor-node-body' + (card ? ' canvas-node-text-content' : '')}
                  style={node.kind === '文本' && node.textFontSize ? { fontSize: `${node.textFontSize}px` } : undefined}>
                  {node.kind === '文本' && node.generatedPreview?.text && node.generatedPreview.text !== node.content &&
                    <div className="canvas-text-generated-preview"><strong>模拟生成预览</strong>{node.generatedPreview.text}</div>}
                  {node.content ? <AssetMentionText value={node.content} mentions={card ? node.contentMentions : node.promptMentions} assets={node.id === selectedNode?.id ? promptAssets : mentionAssets} /> :
                    (card && <span className="canvas-node-text-placeholder">{node.kind === '文本' ? '双击输入文本...' : '双击输入文本…'}</span>)}
                </div>}
              {clipCandidate && <button type="button" className="canvas-clip-source-toggle" aria-label={'选择视频：' + name}
                aria-pressed={Boolean(pickedOrder)} onClick={() => selectClipSources([node.id], true)}>
                {pickedOrder > 0 && <span className="canvas-clip-source-index" aria-hidden="true">{pickedOrder}</span>}
                <span className="canvas-clip-source-play"><img src="assets/clip-node/video-play.svg" alt="" /></span>
              </button>}
              {(node.pendingGeneration || agentTaskActive(node)) && <span className="canvas-node-generating" role="status">
                <Icon name="hourglass" size={13} />{node.agentTask?.status === 'queued' ? '等待上游任务' : '生成中'}
              </span>}
              {((node.kind === '文本' && !screenplay && !isProductionControlNode(node)) || (storyboard || browserCard) && isSelected) && !node.locked &&
                <button className="canvas-text-resize" type="button" aria-label={browserCard ? '调整浏览器节点大小' : storyboard ? '调整分镜节点大小' : '调整文本节点大小'}
                title="拖动调整大小，方向键微调" onPointerDown={event => startResize(event, node)}
                onDoubleClick={event => event.stopPropagation()} onKeyDown={event => {
                  const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
                  if (!delta) return;
                  event.preventDefault(); event.stopPropagation();
                  const size = nodeSize(node), step = event.shiftKey ? 20 : 4;
                  resizeNode(node.id, size.width + delta[0] * step, size.height + delta[1] * step);
                }}>
                <img src="assets/text-node/resize.svg" alt="" draggable="false" />
              </button>}
            </div>;
          })}
          </div>
          {selectedEdge && !connectionDraft && ['from', 'to'].map(end => {
            const other = end === 'from' ? 'to' : 'from';
            const node = nodesById.get(selectedEdge[end]);
            if (!node || !nodesById.has(selectedEdge[other])) return null;
            const side = selectedEdge[end + 'Side'] || (end === 'from' ? 'right' : 'left');
            const fixedSide = selectedEdge[other + 'Side'] || (other === 'from' ? 'right' : 'left');
            const port = connectionPort(node, side);
            const position = worldToScreen(port.x, port.y);
            return <span key={end} className="canvas-edge-endpoint" data-edge-end={end}
              title={end === 'from' ? '拖动调整起点' : '拖动调整终点'} style={{ left: position.x, top: position.y }}
              onPointerDown={event => startConnectionDrag(event, selectedEdge[other], fixedSide, end, selectedEdge.id)} />;
          })}
          {!clipPicker && selectedNode && !selectedControlNode && <CanvasToolbar key={selectedNode.id} className={'canvas-node-config' + (selectedScreenplay ? ' canvas-screenplay-node-config' : selectedNode.kind === '文本' ? ' canvas-text-node-config' : selectedImage ? ' canvas-image-node-config' : selectedVideo ? ' canvas-video-node-config' : selectedAudio ? ' canvas-audio-node-config' : selectedStoryboard ? ' canvas-storyboard-node-config' : selectedClip ? ' canvas-clip-node-config' : '')} label={nodeListType(selectedNode) + '节点操作'}
            anchorGap={selectedScreenplay ? 0 : selectedNode.kind === '文本' ? -2 : selectedImage || selectedVideo || selectedAudio || selectedStoryboard || selectedClip ? 0 : undefined}
            anchor={worldToScreen(selectedNode.x + (compactSizes.get(selectedNode.id) || nodeSize(selectedNode)).width / 2, nodeBounds(selectedNode).y)}>
            {selectedNode.kind === '浏览器' ? <>
              <ColorLabelPicker label="设置节点颜色" value={selectedNode.labelColor}
                onChange={color => setNodeColor(selectedNode.id, color)} />
              <button type="button" aria-label="删除浏览器节点" title={selectedNode.locked ? '节点已锁定' : '删除节点'}
                disabled={selectedNode.locked || productionReadOnly} onClick={deleteSelection}><Trash2 size={16} aria-hidden="true" /></button>
            </> : selectedScreenplay ? <>
              <ColorLabelPicker palette paletteIcon={screenplayAssets + 'palette.svg'} label="设置节点颜色" value={selectedNode.labelColor}
                onChange={color => setNodeColor(selectedNode.id, color)} />
              <button type="button" aria-label="剧本制作台节点信息" title="节点信息" aria-haspopup="dialog"
                onClick={() => setTextInfoNodeId(selectedNode.id)}><img src={screenplayAssets + 'info.svg'} alt="" /></button>
              <button type="button" aria-label="删除剧本制作台节点" title={selectedNode.locked ? '节点已锁定' : '删除节点'}
                disabled={selectedNode.locked} onClick={deleteSelection}><img src={screenplayAssets + 'delete.svg'} alt="" /></button>
            </> : selectedNode.kind === '文本' ? <>
              <ColorLabelPicker palette label="设置节点颜色" value={selectedNode.labelColor}
                onChange={color => setNodeColor(selectedNode.id, color)} />
              <button type="button" aria-label="文本节点信息" title="文本节点信息" aria-haspopup="dialog"
                aria-expanded={textInfoNodeId === selectedNode.id} onClick={() => setTextInfoNodeId(selectedNode.id)}>
                <img src={`assets/text-node/${textInfoNodeId === selectedNode.id ? 'info-active' : 'info'}.svg`} width="15" height="15" alt="" />
              </button>
              <button type="button" aria-label="缩小文字" title="缩小文字" disabled={(selectedNode.textFontSize || defaultTextFontSize) <= 10}
                onClick={() => patchNode(selectedNode.id, { textFontSize: Math.max(10, (selectedNode.textFontSize || defaultTextFontSize) - 1) })}>
                <img src="assets/text-node/decrease-font.svg" width="15" height="15" alt="" />
              </button>
              <button type="button" aria-label="放大文字" title="放大文字" disabled={(selectedNode.textFontSize || defaultTextFontSize) >= 36}
                onClick={() => patchNode(selectedNode.id, { textFontSize: Math.min(36, (selectedNode.textFontSize || defaultTextFontSize) + 1) })}>
                <img src="assets/text-node/increase-font.svg" width="15" height="15" alt="" />
              </button>
              <button type="button" aria-haspopup="dialog" title="放大预览" aria-label={'放大预览：' + nodeTitle(selectedNode)} onClick={event => {
                event.currentTarget.focus({ preventScroll: true });
                setViewingNodeId(selectedNode.id);
              }}><img src="assets/text-node/expand.svg" width="15" height="15" alt="" /></button>
              <button type="button" aria-label="删除文本节点" title={selectedNode.locked ? '节点已锁定' : '删除节点'} disabled={selectedNode.locked}
                onClick={deleteSelection}><img src="assets/text-node/delete.svg" width="15" height="15" alt="" /></button>
            </> : selectedImage ? <>
              <ColorLabelPicker palette label="设置节点颜色" value={selectedNode.labelColor}
                onChange={color => setNodeColor(selectedNode.id, color)} />
              <button type="button" aria-label="图片节点信息" title="图片节点信息"
                aria-haspopup={selectedMediaElement?.naturalWidth ? undefined : 'dialog'} onClick={() => {
                  const { naturalWidth, naturalHeight } = selectedMediaElement || {};
                  if (naturalWidth && naturalHeight) setToast(`${nodeTitle(selectedNode)} · ${naturalWidth} × ${naturalHeight}`);
                  else setViewingNodeId(selectedNode.id);
                }}><img src="assets/image-node/info.svg" alt="" /></button>
              <NodeMediaUpload kind="图片" iconOnly onFile={file => attachNodeMedia(selectedNode.id, file)} />
              {selectedImageHasMedia && <>
                <button type="button" title="框选局部重绘" aria-label="框选局部重绘" aria-haspopup="dialog"
                  disabled={selectedNode.locked || productionReadOnly || !selectedMediaElement?.naturalWidth}
                  onClick={() => {
                    const output = canvasNodeOutput(selectedNode, { catalog: mentionAssets, previewPage: previewPages[selectedNode.id] });
                    setRepaintNode({ nodeId: selectedNode.id, source: { src: selectedMediaElement.src, assetRef: output.media,
                      versionId: imageNodeVersion(selectedNode, previewPages[selectedNode.id]), name: nodeTitle(selectedNode) } });
                  }}><Pencil size={15} aria-hidden="true" /></button>
                <button type="button" aria-haspopup="dialog" title="放大预览" aria-label={'放大预览：' + nodeTitle(selectedNode)}
                  onClick={() => setViewingNodeId(selectedNode.id)}><img src="assets/text-node/expand.svg" alt="" /></button>
                <NodeDownload node={selectedNode} mediaElement={selectedMediaElement} onNotify={setToast} iconOnly />
              </>}
              <button type="button" aria-label="删除图片节点" title={selectedNode.locked ? '节点已锁定' : '删除节点'} disabled={selectedNode.locked}
                onClick={deleteSelection}><img src="assets/text-node/delete.svg" alt="" /></button>
            </> : selectedStoryboard ? <>
              <ColorLabelPicker palette paletteIcon="assets/video-node/palette.svg" label="设置节点颜色" value={selectedNode.labelColor}
                onChange={color => setNodeColor(selectedNode.id, color)} />
              <button type="button" aria-label="分镜节点信息" title="分镜节点信息" onClick={() => {
                const plan = resolveStoryboardPlan(selectedNode);
                setToast(plan?.shots?.length ? plan.shots.length + ' 镜 · ' + plan.segmentCount + ' 段 · ' + plan.assets.length + ' 项资产' : '分镜故事板 · 等待解析');
              }}><img src="assets/video-node/info.svg" alt="" /></button>
              {Boolean(selectedNode.storyboardPlan?.shots?.length) && <button type="button" aria-label="查看分镜方案与资产配置"
                title="查看分镜方案与资产配置" aria-haspopup="dialog" onClick={() => {
                  setDismissedPromptNodeId(null);
                  setStoryDetailsId(selectedNode.id);
                }}><img src="assets/video-node/expand.svg" alt="" /></button>}
              <button type="button" aria-label="删除分镜节点" title={selectedNode.locked ? '节点已锁定' : '删除节点'}
                disabled={selectedNode.locked} onClick={deleteSelection}><img src="assets/video-node/delete.svg" alt="" /></button>
            </> : selectedVideo ? <>
              <ColorLabelPicker palette paletteIcon="assets/video-node/palette.svg" label="设置节点颜色" value={selectedNode.labelColor}
                onChange={color => setNodeColor(selectedNode.id, color)} />
              <button type="button" aria-label="视频节点信息" title="视频节点信息" onClick={() => {
                const { videoWidth, videoHeight, duration } = selectedMediaElement || {};
                const size = nodeSize(selectedNode);
                const details = [nodeTitle(selectedNode), (videoWidth || size.width) + ' × ' + (videoHeight || size.height)];
                if (Number.isFinite(duration)) details.push(Number(duration.toFixed(1)) + ' 秒');
                setToast(details.join(' · '));
              }}><img src="assets/video-node/info.svg" alt="" /></button>
              <NodeMediaUpload kind="视频" iconOnly iconSrc="assets/video-node/upload.svg" onFile={file => attachNodeMedia(selectedNode.id, file)} />
              {selectedVideoHasMedia && <>
                <button type="button" aria-haspopup="dialog" title="放大预览" aria-label={'放大预览：' + nodeTitle(selectedNode)} onClick={() => {
                  selectedMediaElement?.pause?.();
                  setViewingNodeId(selectedNode.id);
                }}><img src="assets/video-node/expand.svg" alt="" /></button>
                <NodeDownload node={selectedNode} mediaElement={selectedMediaElement} onNotify={setToast} iconOnly iconSrc="assets/video-node/download.svg" />
              </>}
              <button type="button" aria-label="删除视频节点" title={selectedNode.locked ? '节点已锁定' : '删除节点'} disabled={selectedNode.locked}
                onClick={deleteSelection}><img src="assets/video-node/delete.svg" alt="" /></button>
            </> : selectedAudio ? <>
              <ColorLabelPicker palette paletteIcon={'assets/audio-node/' + (audioTrim ? 'trim-palette' : 'palette') + '.svg'}
                label="设置节点颜色" value={selectedNode.labelColor} onChange={color => setNodeColor(selectedNode.id, color)} />
              <button type="button" aria-label="音频节点信息" title="音频节点信息" aria-haspopup="dialog" onClick={() => {
                selectedAudioElement?.pause();
                setViewingNodeId(selectedNode.id);
              }}><AudioNodeIcon name={audioTrim ? 'trim-info' : 'info'} /></button>
              <NodeMediaUpload kind="音频" iconOnly iconSrc={'assets/audio-node/' + (audioTrim ? 'trim-upload' : 'upload') + '.svg'}
                disabled={audioTrim?.busy} onFile={file => { cancelAudioTrim(); attachNodeMedia(selectedNode.id, file); }} />
              {(selectedNode.media || selectedNode.generatedPreview?.items?.length > 0) && <>
                <button type="button" aria-label="裁切音频" title="裁切音频" aria-pressed={Boolean(audioTrim)}
                  disabled={!selectedAudioElement || selectedNode.locked} onClick={toggleAudioTrim}>
                  <AudioNodeIcon name={audioTrim ? 'trim-active' : 'trim'} />
                </button>
                <NodeDownload node={selectedNode} mediaElement={selectedAudioElement} onNotify={setToast} iconOnly iconSrc="assets/audio-node/download.svg" />
              </>}
              <button type="button" aria-label="删除音频节点" title={selectedNode.locked ? '节点已锁定' : '删除节点'} disabled={selectedNode.locked}
                onClick={deleteSelection}><AudioNodeIcon name={audioTrim ? 'trim-delete' : 'delete'} /></button>
            </> : selectedClip ? <>
              <ColorLabelPicker palette paletteIcon="assets/clip-node/palette.svg" label="设置节点颜色" value={selectedNode.labelColor}
                onChange={color => setNodeColor(selectedNode.id, color)} />
              <button type="button" aria-label="剪辑台节点信息" title="剪辑台节点信息"
                aria-expanded={clipPromptNodeId === selectedNode.id && dismissedPromptNodeId !== selectedNode.id}
                onClick={() => {
                  const open = clipPromptNodeId === selectedNode.id && dismissedPromptNodeId !== selectedNode.id;
                  setClipPromptNodeId(open ? null : selectedNode.id);
                  setDismissedPromptNodeId(null);
                }}><img src="assets/clip-node/info.svg" alt="" /></button>
              <ClipNodeUpload onUpload={files => uploadClipSources(selectedNode, files)} disabled={selectedNode.locked} />
              <button type="button" aria-label="删除剪辑台节点" title={selectedNode.locked ? '节点已锁定' : '删除节点'}
                disabled={selectedNode.locked} onClick={deleteSelection}><img src="assets/clip-node/delete.svg" alt="" /></button>
            </> : <>
              <ColorLabelPicker label="设置节点颜色" value={selectedNode.labelColor}
                onChange={color => setNodeColor(selectedNode.id, color)} />
              {mediaKinds.includes(selectedNode.kind) && <NodeMediaUpload kind={selectedNode.kind} onFile={file => attachNodeMedia(selectedNode.id, file)} />}
              <button type="button" className="canvas-node-action" aria-haspopup="dialog" title="放大预览"
                aria-label={'放大预览：' + nodeTitle(selectedNode)} onClick={event => {
                  event.currentTarget.focus({ preventScroll: true });
                  selectedMediaElement?.pause?.();
                  setViewingNodeId(selectedNode.id);
                }}><Maximize2 size={16} aria-hidden="true" /><span>预览</span></button>
              <NodeDownload node={selectedNode} mediaElement={selectedMediaElement} onNotify={setToast} />
            </>}
            <button type="button" aria-label="反选" title="反选" onClick={invertSelection}><ArrowLeftRight size={15} aria-hidden="true" /></button>
          </CanvasToolbar>}
          {!clipPicker && selectedNode && selectedNode.kind !== '浏览器' && !selectedNode.production && !selectedScreenplay && (!selectedClip || clipPromptNodeId === selectedNode.id) &&
            (cardKinds.includes(selectedNode.kind) || inputItems.length > 0) && (() => {
            const isStoryboard = selectedNode.kind === '分镜';
            const PromptEditor = isStoryboard ? StoryboardEditor : selectedNode.kind === '剪辑' ? ClipNodePrompt : selectedNode.kind === '文本' ? TextPromptEditor
              : mediaKinds.includes(selectedNode.kind) ? NodePromptEditor : ConnectedNodePrompt;
            const { width, height } = compactSizes.get(selectedNode.id) || nodeSize(selectedNode);
            const pos = worldToScreen(selectedNode.x + width / 2, selectedNode.y);
            const below = pos.y + height * scale + (selectedImage || selectedVideo || selectedAudio || isStoryboard || selectedNode.kind === '文本' ? 12 : 16);
            const panelWidth = audioTrim ? 300 : accountPreferences.nodePanelWidth;
            const promptWidth = Math.min(panelWidth, canvasViewportRef.current.clientWidth);
            return (audioTrim || dismissedPromptNodeId !== selectedNode.id) && inlineTextId !== selectedNode.id &&
              <div ref={setPromptPanel} className="canvas-node-prompt-anchor" style={{ width: promptWidth, left: pos.x - promptWidth / 2, top: below,
                '--canvas-prompt-height': `${accountPreferences.promptHeight}px` }} data-camera-ignore=""
                onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
                {audioTrim ? <AudioTrimControls trim={audioTrim} onCancel={cancelAudioTrim} onSave={saveAudioTrim} /> : <PromptEditor key={selectedNode.id} node={selectedNode} assets={promptAssets} projectId={project.id}
                  connections={{ items: inputItems, onDisconnect: disconnectInput, onPreview: mentionContext.onPreviewReference }}
                  projects={assetProjects} publicFiles={publicMediaFiles} onUpload={saveUploads} onAttachMedia={attachNodeMedia}
                  generating={Boolean(selectedNode.pendingGeneration) || agentTaskActive(selectedNode)} onGenerate={requestGenerateNode}
                  activeLibrary={referenceTarget ? openPanel : null}
                  onOpenLibrary={(panel, trigger) => referenceTarget && openPanel === panel ? closeToolPanel() : showToolPanel(panel, selectedNode.id, trigger)}
                  onMatchAssets={() => startAssetMatch(selectedNode.id)} matchingAssets={assetMatchRequests.has(selectedNode.id)}
                  onPatch={patchNode}
                  {...(selectedNode.kind === '文本' && { onNotify: setToast })}
                  {...(isStoryboard && { modelCodes, expanded: storyboardIsExpanded(selectedNode, nodeIds),
                    hasPreviousExpansion: Boolean(selectedNode.storyboardLastExpansion),
                    showDetails: storyDetailsId === selectedNode.id, onCloseDetails: () => setStoryDetailsId(null),
                    onStartStoryboard: startStoryboard, onExpand: () => expandStoryboard(selectedNode), onClose: () => {
                      setSelectedNodeIds([]);
                      canvasViewportRef.current?.focus({ preventScroll: true });
                    } })} />}
              </div>;
          })()}
          {clipPickTarget && <ClipImportPanel node={clipPickTarget} count={clipSelection.length} frame={clipPicker.frame}
            focusRef={clipImportFocus} onFrameChange={frame => setClipPicker(current => current && { ...current, frame })}
            onCancel={finishClipPicker} onConfirm={confirmClipImport} />}
          {!clipPicker && !projectEditOpen && nodes.length === 0 && <div className="canvas-editor-center canvas-daily-center">
            <div className="canvas-editor-hint">
              <span className="canvas-editor-hint-badge">双击画布</span>
              <span className="canvas-editor-hint-cursor" aria-hidden="true"><Icon name="mouse-pointer-2" size={24} /></span>
              <span className="canvas-editor-hint-badge">创建节点</span>
            </div>
            <DailyCreationList variant="canvas" rows={dailyCalendar.rows} date={dailyCalendar.date} nodes={dailyCreation.nodes}
              loading={dailyCalendar.loading} error={dailyCalendar.error} onRefresh={refreshDailyCalendar} onOpen={openDailyCreation} />
          </div>}
        </div>
        </section>
          {nodeTypePicker && <div className="canvas-picker-layer"><div id="canvas-node-type-picker" ref={nodeTypePickerRef} className="canvas-node-type-picker"
            data-from-tool={nodeTypePicker.openSource ? 'true' : undefined}
            style={nodeTypePicker.openSource
              ? { '--picker-left': nodeTypePicker.screen.x + 'px' }
              : { left: nodeTypePicker.left ?? nodeTypePicker.screen.x, top: nodeTypePicker.top ?? nodeTypePicker.screen.y }}
            role="menu" aria-label="选择节点类型" onPointerEnter={clearNodePickerHoverTimer} onPointerLeave={scheduleNodePickerHoverClose} onPointerDown={event => event.stopPropagation()} onDoubleClick={cancelPickerActionOnDoubleClick}>
            <div className="canvas-node-picker-section-title">添加节点</div>
            {nodePickerTools.map(tool => <button key={tool.id} role="menuitem" onDoubleClick={cancelPickerActionOnDoubleClick} onClick={() => runPickerAction(() => {
              let position = nodeTypePicker;
              if (tool.id === 'screenplay' && position.openSource) {
                const rect = canvasViewportRef.current.getBoundingClientRect();
                const size = nodeSize({ kind: tool.kind, screenplay: true });
                const { x, y, width } = camera.getWorldViewport();
                const center = camera.clientToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2 + 30);
                const autoCenter = accountPreferences.autoCenterNewNodes;
                const left = autoCenter ? Math.max(x, center.x - size.width / 2) : x + 94 / scale;
                const top = autoCenter ? center.y - size.height / 2 : y + 108 / scale;
                const slot = freeCardPosition(left, top, x + width - 16 / scale, size.width, size.height, nodes.map(nodeBounds));
                position = { x: slot.x + size.width / 2, y: slot.y };
                if (autoCenter && (slot.x !== left || slot.y !== top)) camera.centerOn(position.x, slot.y + size.height / 2 - 30 / scale);
              } else if (tool.id === 'edit' && position.openSource) {
                const rect = canvasViewportRef.current.getBoundingClientRect();
                position = camera.clientToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2 - 54);
              }
              addNode(newNodeContent(tool.kind), tool.kind, position, null, false,
                tool.id === 'screenplay' ? { title: tool.label, screenplay: true } : undefined);
              setActiveTool(nodeTools.find(item => item.label === tool.kind)?.id || null);
              setNodeTypePicker(null);
            })}><NodePickerIcon name={tool.id} />
              <span className="canvas-node-type-copy"><span className="canvas-node-type-title">{tool.label}</span><span className="canvas-node-type-subtitle">{tool.subtitle}</span></span></button>)}
            <div className="canvas-node-picker-divider" />
            <div className="canvas-node-picker-section-title">添加资源</div>
            <button className="canvas-node-type-upload" role="menuitem" aria-label="上传素材（图片、视频、音频）" title="上传素材（图片、视频、音频）"
              onDoubleClick={cancelPickerActionOnDoubleClick} onClick={() => runPickerAction(() => {
              resourceAnchorRef.current = nodeTypePicker;
              assetUploadRef.current?.click();
            })}><NodePickerIcon name="upload" />
              <span className="canvas-node-type-copy"><span className="canvas-node-type-title">上传素材</span></span></button>
            <button role="menuitem" aria-label="从画布素材添加" onDoubleClick={cancelPickerActionOnDoubleClick} onClick={() => runPickerAction(() => {
              setAssetProjectId(project.id);
              showToolPanel('project-assets');
              setNodeTypePicker(null);
            })}><NodePickerIcon name="project-assets" />
              <span className="canvas-node-type-copy"><span className="canvas-node-type-title">从画布素材添加</span></span></button>
            <button role="menuitem" onDoubleClick={cancelPickerActionOnDoubleClick} onClick={() => runPickerAction(() => {
              showToolPanel('public-assets');
              setNodeTypePicker(null);
            })}><NodePickerIcon name="public-assets" />
              <span className="canvas-node-type-copy"><span className="canvas-node-type-title">从公共素材添加</span></span></button>
            <input ref={assetUploadRef} type="file" accept="image/*,video/*,audio/*" multiple style={{ display: 'none' }} onChange={event => {
              const files = Array.from(event.target.files || []).filter(file => /^(image|video|audio)\//u.test(file.type));
              const position = resourceAnchorRef.current || nodeTypePicker;
              if (files.length) saveUploads(files).then(saved => {
                if (!saved) return;
                files.forEach((file, index) => {
                  const kind = mediaNodeKind(file);
                  addNode(`已上传：${file.name}`, kind,
                    { x: position.x + (index - (files.length - 1) / 2) * 28, y: position.y },
                    { source: 'project', projectId: project.id, id: saved[index], name: file.name }, files.length > 1);
                });
                if (files.length > 1) centerOnNewItems(files.map((file, index) => {
                  const kind = mediaNodeKind(file), size = nodeSize(kind);
                  return { kind, x: position.x + (index - (files.length - 1) / 2) * 28 - size.width / 2, y: position.y };
                }));
              });
              resourceAnchorRef.current = null;
              setNodeTypePicker(null);
              event.target.value = '';
            }} />
          </div></div>}
        <ViewControls options={options} change={changeOptions} camera={camera} mode={clipPicker ? 'select' : viewMode} onModeChange={setViewMode} temporaryHand={temporaryHand} onTemporaryHandChange={setTemporaryHand}
          zoom={scale} minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM} onZoomStep={direction => camera.zoomBy(direction > 0 ? 1.25 : 0.8)}
          onResetZoom={() => camera.zoomAt(1)} onFit={fitCanvas} onArrange={arrangeCanvas} canArrange={nodes.length > 1}
          shortcutsEnabled={!fullWorkspaceOpen && !previewAsset && !viewingNode}>
          <CanvasMinimap nodes={nodes} compactSizes={compactSizes} onCenter={camera.centerOn}
            viewport={{ x: -viewX / scale, y: -viewY / scale, width: panelLayout.width / scale, height: panelLayout.height / scale }} />
        </ViewControls>
      </div>
      {accountPanel === 'preferences' && <AccountPreferencesDialog value={accountPreferences}
        onSave={saveAccountPreferences} shortcuts={accountShortcuts} onSaveShortcuts={saveAccountShortcuts} onClose={() => setAccountPanel(null)} />}
      {projectEditOpen && <CanvasProjectEditDialog project={currentProject} onClose={() => setProjectEditOpen(false)}
        onSave={saveProjectSettings} onClear={clearCanvas} onDelete={deleteCanvas} allowDelete={!shareId || shareRole === 'owner'} />}
      {accountPanel === 'feedback' && <AccountFeedbackDialog projects={assetProjects} projectId={project.id} projectTitle={project.title}
        diagnostics={{ theme: accountTheme, nodes: nodes.length, edges: nodeEdges.length, undoSteps: history.past?.length || 0,
          operationRecords: operationLog.current }} onClose={() => setAccountPanel(null)} />}
      {pendingGeneration && <AccountGenerationConfirmDialog node={nodes.find(item => item.id === pendingGeneration.nodeId)}
        onCancel={() => setPendingGeneration(null)} onConfirm={() => {
          const request = pendingGeneration;
          setPendingGeneration(null);
          generateNode(request.nodeId, request.draft);
        }} />}
      {toast && !viewingNode && <div className="av-toast" role="status">{toast}</div>}
      {textInfoNode && <TextNodeInfo key={textInfoNode.id} node={textInfoNode} onClose={() => setTextInfoNodeId(null)} />}
      {previewAsset && <AssetLightbox file={previewAsset} onClose={() => setPreviewAsset(null)} onAdd={file => { (file.detailSource === 'public' ? addPublicAsset : addProjectAsset)(file); setPreviewAsset(null); }} />}
      {viewingNode && <NodeViewer key={viewingNode.id} node={viewingNode} publicFiles={publicMediaFiles}
        {...previewPageProps(viewingNode)} toast={toast} onNotify={setToast} onClose={() => setViewingNodeId(null)} />}
      {repaintNode && <ImageRepaintDialog source={repaintNode.source} onSave={graphicActions.saveImage}
        initialCandidates={nodes.find(node => node.id === repaintNode.nodeId)?.repaintDraft}
        onCandidatesChange={snapshot => dispatch({ type: 'settle', update: current => productionReadOnly ? {} : ({
          nodes: current.nodes.map(node => node.id === repaintNode.nodeId && !node.locked &&
            imageNodeVersion(node, previewPages[node.id]) === snapshot.baseVersionId ? { ...node, repaintDraft: snapshot } : node) }) })}
        onClose={() => setRepaintNode(null)} onAdopt={payload => {
          if (productionReadOnly) throw Error('当前画布只读。');
          const latest = nodes.find(node => node.id === repaintNode.nodeId);
          if (!latest) throw Error('图片节点已移除。');
          adoptNodeRepaint(latest, payload, previewPages[latest.id]);
          editCanvas(current => ({ nodes: current.nodes.map(node => node.id === latest.id && !node.locked &&
            imageNodeVersion(node, previewPages[node.id]) === payload.baseVersionId ? adoptNodeRepaint(node, payload, previewPages[node.id]) : node) }));
          setToast(payload.candidates?.length > 1 ? `已采纳 ${payload.candidates.length} 个图片版本，原版已保留，可撤销。` : '已采纳候选图片，原版已保留，可撤销。');
        }} />}
      {isScreenplayNode(screenplayStudioNode) && <ScreenplayStudio key={screenplayStudioNode.id} node={screenplayStudioNode}
        onPatch={patchNode} onClose={() => setScreenplayStudioId(null)} />}
      {clipStudioNodeId && nodes.find(node => node.id === clipStudioNodeId)?.kind === '剪辑' && (() => {
        const studioNode = nodes.find(node => node.id === clipStudioNodeId);
        return <ClipStudio key={studioNode.id} node={studioNode} projectId={project.id}
          assets={mentionAssets} connections={{ items:inputsForNode(studioNode.id) }} onUpload={saveUploads}
          onPatch={patchNode} onGenerate={requestGenerateNode} onNotify={setToast} onClose={() => setClipStudioNodeId(null)} />;
      })()}
    </main>
    {dailyCreationOpen && <DailyCreationPage project={currentProject} entry={dailyEntry} rows={dailyCalendar.rows}
      date={dailyCalendar.date} nodes={dailyCreation.nodes} loading={dailyCalendar.loading} error={dailyCalendar.error}
      oral={dailyCreation.oral} onOralChange={changeOralRun} oralActions={oralActions}
      graphic={dailyCreation.graphic} graphicActions={graphicActions} graphicCatalog={mentionAssets}
      mixcut={dailyCreation.mixcut} onMixcutChange={changeMixcutRun} mixcutActions={mixcutActions}
      resolveMixcutScript={resolveDailyMixcutScript}
      readOnly={productionReadOnly} onBack={returnFromDailyCreation}
      onConfirm={confirmDailyTask} onBriefChange={editDailyTaskBrief} onEditScript={editDailyScript} onGenerate={dailyExecution.generate}
      onCheck={dailyExecution.check} onOptimize={dailyExecution.optimize} onApprove={approveDailyScripts} onCommitScripts={commitDailyScripts} />}
    </CanvasOverlayCamera.Provider>
    </AssetMentionCatalogStatus.Provider>
  );
}

class CanvasEditorErrorBoundary extends React.Component {
  state = { error: null, componentStack: '' };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    this.setState({ componentStack: info.componentStack || '' });
    console.error('IM 画布渲染失败', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <main className="canvas-editor-error" role="alert">
      <p>画布加载失败：{this.state.error.message || '发生未知错误'}</p>
      <pre>{this.state.componentStack}</pre>
      <button type="button" onClick={() => location.reload()}>重新加载</button>
    </main>;
  }
}

function EditorEntry({ projectListKey }) {
  const query = new URLSearchParams(location.search);
  const id = query.get('project');
  if (query.has('share')) return <OpenCanvasDocument Editor={CanvasEditorPage} projectListKey={projectListKey} shareId={query.get('share') || 'invalid'} />;
  try {
    const projects = JSON.parse(localStorage.getItem(projectListKey) || '[]');
    const listed = projects.find(project => project.id === id);
    // Local demo links can be opened directly from a fresh browser session. The
    // home page normally seeds the project list, but the editor URL also carries
    // the title and character type so the link remains usable on HTTP deployments.
    // Feishu sessions still require a project already present in that account.
    const localDemo = window.IMAccess?.session.mode === 'local';
    const title = listed?.title || (localDemo && query.get('title'));
    if (id && title) {
      const listedType = ['real', 'non-real'].includes(listed?.characterType) ? listed.characterType : null;
      const urlType = localDemo && ['real', 'non-real'].includes(query.get('characterType'))
        ? query.get('characterType') : null;
      return <OpenCanvasDocument Editor={CanvasEditorPage} personalProject={{id,title,characterType:listedType || urlType}} projectListKey={projectListKey} />;
    }
  } catch {
    return <main className="canvas-editor-error"><p>无法读取此画布的本地数据</p><a href="index.html">返回 IM 画布</a></main>;
  }
  return <main className="canvas-editor-error"><p>画布项目不存在或已删除</p><a href="index.html">返回 IM 画布</a></main>;
}

const app = createRoot(document.getElementById('root'));
function renderSession() {
  const session = window.IMAccess.session;
  if (!session.authenticated) {
    app.render(<CanvasEditorErrorBoundary><main className="canvas-editor-error"><p>{session.error || '请先登录后打开个人画布'}</p><a href="index.html">返回 IM 画布</a></main></CanvasEditorErrorBoundary>);
    return;
  }
  const storageKey = window.IMCanvasProjectFiles.projectListKey();
  app.render(<CanvasEditorErrorBoundary><EditorEntry key={storageKey} projectListKey={storageKey} /></CanvasEditorErrorBoundary>);
}
function initializeEditor(options) {
  Promise.resolve().then(() => window.IMAccess.initialize(options)).then(renderSession).catch(error => {
    console.error('IM 画布启动失败', error);
    app.render(<main className="canvas-editor-error" role="alert">
      <p>画布加载失败，请重新加载后重试。</p>
      <button type="button" onClick={() => location.reload()}>重新加载</button>
      <a href="index.html">返回 IM 画布</a>
    </main>);
  });
}
initializeEditor();
function recheckSession() {
  if (!document.hidden && window.IMAccess?.session.mode !== 'local') initializeEditor({force:true});
}
document.addEventListener('visibilitychange', recheckSession);
window.addEventListener('pageshow', event => { if (event.persisted) recheckSession(); });
