import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, FileText, FolderOpen, Layers, Library, Search, X } from 'lucide-react';
import { MAX_ZOOM, MIN_ZOOM, useCanvasCamera } from './im-canvas-camera.jsx';
import { nodeSize, nodeBounds, humanGroupFrames, groupFrameBounds } from './im-canvas-human-nodes.js';
import { CanvasMinimap } from './im-canvas-minimap.jsx';
import { MediaNodeBody } from './im-canvas-media-node.jsx';
import { nodePreviewText } from './im-canvas-media-preview.js';
import { NodeViewer } from './im-canvas-node-viewer.jsx';
import { BrowserNode } from './im-canvas-browser-node.jsx';
import { collectDirectorySamples } from './im-canvas-directory-filter.jsx';
import { CanvasPromptLibrary } from './im-canvas-prompt-library-panel.jsx';
import { CanvasShare } from './im-canvas-share.jsx';
import { ViewControls } from './im-canvas-view-controls.jsx';
import { useViewOptions } from './im-canvas-view-options.jsx';
import { AccountMenu, useAccountTheme } from './im-canvas-account-menu.jsx';

const readerTools = [
  { id: 'node-list', label: '节点列表', icon: Layers },
  { id: 'project-assets', label: '画布素材', icon: FolderOpen },
  { id: 'public-assets', label: '公共素材', icon: Library },
  { id: 'prompt-library', label: '提示词库', icon: FileText },
];

function ReaderPanelHeader({ title, onClose }) {
  return <div className="canvas-node-list-header">
    <div className="canvas-node-list-title">{title}</div>
    <div className="canvas-node-list-tools">
      <button type="button" aria-label={'关闭' + title} onClick={onClose}><X size={17} aria-hidden="true" /></button>
    </div>
  </div>;
}

function ReaderNodeList({ nodes, selected, query, onQueryChange, onLocate }) {
  const needle = query.trim().toLocaleLowerCase();
  const matches = nodes.filter(node => {
    if (!needle) return true;
    return [node.title, node.humanPromptTitle, node.kind, nodePreviewText(node)].filter(Boolean)
      .join(' ').toLocaleLowerCase().includes(needle);
  });
  return <>
    <div className="canvas-node-list-search-row">
      <label className="canvas-assets-search canvas-node-list-search">
        <Search size={15} aria-hidden="true" />
        <input type="search" aria-label="搜索节点名称" placeholder="节点名称" value={query} onChange={event => onQueryChange(event.target.value)} />
      </label>
    </div>
    <div className="canvas-node-list-results" role="region" aria-label="节点列表结果" tabIndex={0}>
      {!matches.length ? <div className="canvas-node-list-empty">没有匹配的节点</div> : <div className="canvas-node-list-items">
        {matches.map(node => {
          const title = node.title || node.humanPromptTitle || node.kind + '节点';
          return <div className={'canvas-node-list-row' + (selected === node.id ? ' selected' : '')} key={node.id}>
            <button type="button" className="canvas-node-list-item" aria-label={title} aria-pressed={selected === node.id} onClick={() => onLocate(node)}>
              <span className="canvas-node-list-icon"><span className="canvas-reader-node-kind" aria-hidden="true">{node.kind === '文本' ? 'T' : node.kind.slice(0, 1)}</span></span>
              <span className="canvas-node-list-name">{title}</span>
            </button>
          </div>;
        })}
      </div>}
    </div>
  </>;
}

function ReaderAssetList({ title, assets, onLocate, onActivate }) {
  return <div className="canvas-reader-asset-list" role="list" aria-label={title}>
    {!assets.length ? <div className="canvas-node-list-empty">暂无素材</div> : assets.map(item => <button type="button" className="canvas-reader-asset-row" role="listitem" key={item.id} onClick={() => item.node ? onLocate(item.node) : onActivate?.(item)}>
      <span className="canvas-reader-asset-icon" aria-hidden="true">{item.kind === '文本' ? 'T' : item.kind.slice(0, 1)}</span>
      <span className="canvas-reader-asset-copy"><strong>{item.name}</strong><small>{item.kind}</small></span>
    </button>)}
  </div>;
}

export function SharedCanvasReader({ project, doc, prepareShare, onAccessChange }) {
  const viewport = useRef(null);
  const readerDocumentKey = useMemo(() => {
    try { return window.IMCanvasProjectFiles?.documentKey?.(project.id) || 'im-canvas.' + project.id; }
    catch { return 'im-canvas.' + project.id; }
  }, [project.id]);
  const camera = useCanvasCamera(viewport, { storageKey: readerDocumentKey + '.viewport' });
  const [options, changeOptions] = useViewOptions(readerDocumentKey + '.view-options');
  const [selected, select] = useState(null);
  const [viewMode, setViewMode] = useState('select');
  const [temporaryHand, setTemporaryHand] = useState(false);
  const [toast, notify] = useState('');
  const [catalog, setCatalog] = useState(new Map());
  const [openPanel, setOpenPanel] = useState(null);
  const [accountTheme, setAccountTheme] = useAccountTheme();
  const [query, setQuery] = useState('');
  const drag = useRef(null);
  const nodes = doc.nodes || [];
  const byId = useMemo(() => new Map(nodes.map(node => [node.id, node])), [nodes]);
  const compactSizes = useMemo(() => new Map(nodes.map(node => [node.id, nodeSize(node)])), [nodes]);
  const gridPitch = 20 / Math.max(camera.view.scale, MIN_ZOOM);

  function fit() {
    if (!nodes.length) return;
    const boxes = nodes.map(nodeBounds);
    const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
    camera.fitBounds({ x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x,
      height: Math.max(...boxes.map(box => box.y + box.height)) - y }, { left: 92, top: 100, right: 48, bottom: 75 });
  }
  function locate(node) {
    select(node.id);
    const box = nodeBounds(node);
    camera.centerOn(box.x + box.width / 2, box.y + box.height / 2);
  }
  useLayoutEffect(fit, [project.id]);
  useEffect(() => {
    document.title = project.title + ' · IM 画布';
    let live = true;
    window.IMLibrary.getCatalog().then(children => {
      if (live) setCatalog(new Map(collectDirectorySamples({ children }).map(file => [file.id, file])));
    }).catch(() => {});
    const projectAssetRequest = window.IMCanvasProjectFiles?.listAssets?.(project.id);
    projectAssetRequest?.then(files => {
      if (live && Array.isArray(files)) setCatalog(previous => new Map([...previous, ...files.map(file => [file.id, file])]));
    }).catch(() => {});
    return () => { live = false; };
  }, [project.id, project.title]);
  useEffect(() => {
    if (toast) { const timer = setTimeout(() => notify(''), 3200); return () => clearTimeout(timer); }
  }, [toast]);
  useEffect(() => { setQuery(''); }, [openPanel]);

  const chosen = byId.get(selected);
  const nodeAssets = nodes.filter(node => node.media || node.generatedPreview || node.references?.length).map(node => ({
    id: node.id, name: node.title || node.kind + '节点', kind: node.kind, node,
  }));
  const publicAssets = [...catalog.values()].filter(file => file.source === 'public' || file.sample).slice(0, 60).map(file => ({
    id: file.id, name: file.name, kind: file.type?.startsWith('video') ? '视频' : file.type?.startsWith('audio') ? '音频' : '图片',
  }));

  return <main className="canvas-editor canvas-editor-reader">
    <header className="canvas-editor-topbar">
      <div className="canvas-editor-project-pill">
        <a className="canvas-editor-back" href="index.html" aria-label="返回画布项目"><ArrowLeft size={17} /></a>
        <span className="canvas-editor-project-name" title={project.title}>{project.title}</span>
      </div>
      {window.IMAccess?.session?.profile && <AccountMenu profile={window.IMAccess.session.profile}
        onPanel={() => {}}
        shareControl={<CanvasShare {...{ project, prepareShare, onAccessChange }} onNotify={notify} />}
        theme={accountTheme} onTheme={setAccountTheme} hidePreferences
        adminHref={window.IMAccess.firstAdminRoute?.() ? 'index.html#' + window.IMAccess.firstAdminRoute() : null} />}
    </header>
    <div className="canvas-editor-body">
      <div className="canvas-editor-tool-dock">
        <nav className="canvas-editor-rail" aria-label="画布工具">
          {readerTools.map(tool => {
            const Icon = tool.icon;
            return <button type="button" key={tool.id} id={'canvas-tool-' + tool.id}
              className={'canvas-editor-tool' + (openPanel === tool.id ? ' active' : '')}
              data-canvas-panel-trigger={tool.id} aria-expanded={openPanel === tool.id}
              aria-controls={openPanel === tool.id ? 'canvas-panel-' + tool.id : undefined}
              onClick={() => setOpenPanel(openPanel === tool.id ? null : tool.id)}>
              <Icon size={20} strokeWidth={1.8} aria-hidden="true" /><span>{tool.label}</span>
            </button>;
          })}
        </nav>
        {openPanel === 'node-list' && <aside id="canvas-panel-node-list" className="canvas-node-list-panel" data-canvas-side-panel="true" aria-label="节点列表">
          <ReaderPanelHeader title="节点列表" onClose={() => setOpenPanel(null)} />
          <ReaderNodeList nodes={nodes} selected={selected} query={query} onQueryChange={setQuery} onLocate={locate} />
        </aside>}
        {openPanel === 'project-assets' && <aside id="canvas-panel-project-assets" className="canvas-assets-panel canvas-project-assets-panel" data-canvas-side-panel="true" aria-label="画布素材">
          <ReaderPanelHeader title="画布素材" onClose={() => setOpenPanel(null)} />
          <ReaderAssetList title="画布素材" assets={nodeAssets} onLocate={locate} />
        </aside>}
        {openPanel === 'public-assets' && <aside id="canvas-panel-public-assets" className="canvas-assets-panel" data-canvas-side-panel="true" aria-label="公共素材">
          <ReaderPanelHeader title="公共素材" onClose={() => setOpenPanel(null)} />
          <ReaderAssetList title="公共素材" assets={publicAssets} onActivate={() => notify('公共素材仅供查看')} />
        </aside>}
        {openPanel === 'prompt-library' && <aside id="canvas-panel-prompt-library" className="canvas-assets-panel canvas-prompt-library-panel" data-canvas-side-panel="true" aria-label="提示词库">
          <ReaderPanelHeader title="提示词库" onClose={() => setOpenPanel(null)} />
          <CanvasPromptLibrary projects={[]} />
        </aside>}
      </div>
      <section className={'canvas-viewport' + (temporaryHand || viewMode === 'hand' ? ' is-hand' : '') + (temporaryHand ? ' is-space-hand' : '')} ref={viewport} aria-label="只读画布" onPointerDown={event => {
        if (event.button || event.target.closest('a,button,audio,video,[data-canvas-node]')) return;
        drag.current = { x: event.clientX, y: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId);
      }} onPointerMove={event => {
        if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        camera.panBy(event.clientX - drag.current.x, event.clientY - drag.current.y);
        drag.current = { x: event.clientX, y: event.clientY };
      }} onLostPointerCapture={() => { drag.current = null; }}>
        <div className="canvas-editor-workspace" data-grid={options.grid} style={{ backgroundPosition: `${camera.view.x}px ${camera.view.y}px`, '--canvas-grid-pitch': `${gridPitch}px` }}><div className="canvas-world" style={camera.worldStyle}>
          {humanGroupFrames(nodes).map(frame => {
            const box = groupFrameBounds(frame);
            return <div key={frame.id} className="im-human-group-frame" style={{ left: box.x, top: box.y, width: box.width, height: box.height }}>
              <div className="canvas-group-name">{doc.groupNames?.byId?.[frame.id] || '编组'}</div>
            </div>;
          })}
          <svg className="canvas-editor-connections" aria-hidden="true">{(doc.edges || []).map(edge => {
            if (options.lines === 'related' && (!selected || (edge.from !== selected && edge.to !== selected))) return null;
            const a = byId.get(edge.from), b = byId.get(edge.to);
            if (!a || !b) return null;
            const start = nodeSize(a), end = nodeSize(b);
            return <line key={edge.id} className="canvas-edge-line" strokeWidth="2"
              x1={a.x + (edge.fromSide === 'left' ? 0 : start.width)} y1={a.y + start.height / 2}
              x2={b.x + (edge.toSide === 'right' ? end.width : 0)} y2={b.y + end.height / 2} />;
          })}</svg>
          {nodes.map(node => {
            const name = node.title || node.humanPromptTitle || node.kind;
            const kind = ({ 数字人: '图片', 剪辑: '视频' })[node.kind] || node.kind;
            return <article key={node.id} data-canvas-node={node.id} data-browser-node={node.kind === '浏览器' || undefined}
              className={'canvas-editor-node canvas-content-node' + (selected === node.id ? ' selected' : '')}
              tabIndex={0} aria-label={'查看' + name} onClick={() => select(node.id)} onDoubleClick={() => { if (node.kind !== '浏览器') select(node.id); }}
              onKeyDown={event => { if (event.target === event.currentTarget && event.key === 'Enter' && node.kind !== '浏览器') select(node.id); }}
              style={{ left: node.x, top: node.y, ...nodeSize(node) }}>
              <div className="canvas-editor-node-title">{name}</div>
              {node.kind === '浏览器' ? <BrowserNode node={node} readOnly />
                : ['图片', '视频', '音频'].includes(kind) ? <div className="canvas-node-media-content"><MediaNodeBody node={{ ...node, kind }} publicFiles={catalog} showInfo={options.info} canvasPreview /></div>
                : <div className="canvas-node-text-content">{nodePreviewText(node)}</div>}
            </article>;
          })}
        </div></div>
      </section>
      <ViewControls options={options} change={changeOptions} camera={camera} mode={viewMode} onModeChange={setViewMode}
        temporaryHand={temporaryHand} onTemporaryHandChange={setTemporaryHand} zoom={camera.view.scale} minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM}
        onZoomStep={direction => camera.zoomBy(direction > 0 ? 1.25 : 0.8)} onResetZoom={() => camera.zoomAt(1)} onFit={fit}
        onArrange={() => notify('只读画布不可整理')} canArrange={false}>
        <CanvasMinimap nodes={nodes} compactSizes={compactSizes} onCenter={camera.centerOn} viewport={camera.getWorldViewport()} />
      </ViewControls>
    </div>
    {chosen && <NodeViewer node={chosen} publicFiles={catalog} onClose={() => select(null)} onNotify={notify} toast={toast} />}
    {toast && !chosen && <div className="av-toast" role="status">{toast}</div>}
  </main>;
}
