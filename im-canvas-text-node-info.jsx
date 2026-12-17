import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { isScreenplayNode, screenplayTitle } from './im-canvas-screenplay.js';
import { nodeSize } from './im-canvas-human-nodes.js';

const tabs = [{ id: 'info', label: '信息' }, { id: 'json', label: 'JSON' }];
export const defaultTextFontSize = 13;

export function TextNodeInfo({ node, onClose }) {
  const dialog = useRef(null);
  const id = useId();
  const [activeTab, setActiveTab] = useState('info');
  const [expanded, setExpanded] = useState(true);
  const { width, height } = nodeSize(node);
  const status = node.pendingGeneration ? 'running' : node.agentTask?.status || 'idle';
  const coordinates = [node.x, node.y].map(value => Math.round(value).toString().replace('-', '−')).join(', ');
  const properties = [
    ['ID', node.id],
    ['类型', isScreenplayNode(node) ? screenplayTitle : node.kind],
    ['尺寸', `${width} × ${height}`],
    ['位置', coordinates],
    ['状态', status],
  ];
  const nameSeq = node.title?.match(/^文本(\d+)$/u)?.[1];
  const json = {
    id: node.id,
    type: isScreenplayNode(node) ? 'screenplay' : 'text',
    position: { x: node.x, y: node.y },
    width,
    height,
    metadata: {
      prompt: node.textPrompt || '',
      status,
      fontSize: node.textFontSize || defaultTextFontSize,
    },
    ...(nameSeq && { nameSeq: Number(nameSeq) }),
  };

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function moveTab(event) {
    const otherTab = activeTab === 'info' ? 'json' : 'info';
    const target = { ArrowLeft: otherTab, ArrowRight: otherTab, Home: 'info', End: 'json' }[event.key];
    if (!target) return;
    event.preventDefault();
    setActiveTab(target);
    dialog.current.querySelector(`[data-tab="${target}"]`).focus();
  }

  return <dialog ref={dialog} className="canvas-text-node-info" aria-labelledby={id + '-title'} onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <header>
      <h2 id={id + '-title'}>节点信息</h2>
      <button type="button" className="canvas-text-node-info-toggle" aria-label={expanded ? '折叠节点信息' : '展开节点信息'}
        aria-expanded={expanded} aria-controls={id + '-body'} onClick={() => setExpanded(was => !was)}>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      <button type="button" className="canvas-text-node-info-close" aria-label="关闭节点信息" onClick={() => dialog.current.close()}>
        <img src="assets/text-node/close.svg" width="16" height="16" alt="" />
      </button>
    </header>
    <div className="canvas-text-node-info-body" id={id + '-body'} hidden={!expanded}>
      <div className="canvas-text-node-info-tabs" role="tablist" aria-label="节点信息格式" onKeyDown={moveTab}>
        {tabs.map(tab => <button type="button" key={tab.id} id={id + '-' + tab.id}
          data-tab={tab.id} role="tab" aria-selected={activeTab === tab.id}
          aria-controls={id + '-' + tab.id + '-panel'} tabIndex={activeTab === tab.id ? 0 : -1}
          onClick={() => setActiveTab(tab.id)}>{tab.label}</button>)}
      </div>
      <div className="canvas-text-node-info-panel" id={id + '-info-panel'} role="tabpanel" aria-labelledby={id + '-info'} hidden={activeTab !== 'info'}>
        <dl>{properties.map(([label, value]) => <React.Fragment key={label}><dt>{label}</dt><dd>{value}</dd></React.Fragment>)}</dl>
      </div>
      <div className="canvas-text-node-info-panel" id={id + '-json-panel'} role="tabpanel" aria-labelledby={id + '-json'} hidden={activeTab !== 'json'}>
        <pre tabIndex={0}>{JSON.stringify(json, null, 2)}</pre>
      </div>
    </div>
  </dialog>;
}
