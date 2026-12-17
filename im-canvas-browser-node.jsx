import React, { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, Globe, LoaderCircle, RefreshCw, SquareArrowOutUpRight } from 'lucide-react';
import { validateBrowserUrl } from './im-canvas-browser-node.js';

const stop = event => event.stopPropagation();

export function BrowserNode({ node, readOnly = false, onPatch }) {
  const savedUrl = node.browser?.url || '';
  const [draft, setDraft] = useState(savedUrl);
  const [frameUrl, setFrameUrl] = useState('');
  const [frameVersion, setFrameVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  const inputId = useId();
  const statusId = useId();
  const timer = useRef(null);
  const locked = readOnly || node.locked;
  const destination = validateBrowserUrl(draft, globalThis.location?.protocol);
  // A same-origin document must not receive scripts + same-origin together.
  const frameSameOrigin = frameUrl && new URL(frameUrl).origin === globalThis.location?.origin;
  const frameSandbox = 'allow-scripts allow-forms allow-downloads allow-popups' + (frameSameOrigin ? '' : ' allow-same-origin');

  useEffect(() => {
    setDraft(savedUrl);
    setFrameUrl(current => current === savedUrl ? current : '');
    setError('');
  }, [node.id, savedUrl]);
  useEffect(() => {
    if (!frameUrl) return;
    setLoading(true);
    setSlow(false);
    timer.current = setTimeout(() => { setSlow(true); setLoading(false); }, 10000);
    return () => clearTimeout(timer.current);
  }, [frameUrl, frameVersion]);

  function open(event) {
    event.preventDefault();
    if (destination.error) { setError(destination.error); return; }
    setError('');
    if (!locked) onPatch?.(node.id, { browser: { ...node.browser, url: destination.url } });
    setDraft(destination.url);
    if (!destination.canEmbed) { setFrameUrl(''); return; }
    setFrameUrl(destination.url);
    setFrameVersion(version => version + 1);
  }

  return <section className="canvas-browser-body" aria-label="内嵌网页" data-camera-ignore=""
    onPointerDown={stop} onDoubleClick={stop} onWheel={stop} onKeyDown={stop}>
    <form className="canvas-browser-address" onSubmit={open}>
      <Globe size={18} aria-hidden="true" />
      <label className="canvas-browser-sr" htmlFor={inputId}>网页地址</label>
      <input id={inputId} type="url" inputMode="url" value={draft} readOnly={locked}
        placeholder="https://example.com" aria-describedby={statusId} aria-invalid={Boolean(error)}
        onChange={event => { setDraft(event.target.value); setError(''); }} />
      <button type="submit" disabled={locked && !savedUrl.trim()}>{frameUrl ? '重新打开' : '打开网页'}</button>
      {frameUrl && <button type="button" className="canvas-browser-icon" title="刷新网页" aria-label="刷新网页"
        onClick={() => setFrameVersion(version => version + 1)}><RefreshCw size={17} aria-hidden="true" /></button>}
      {destination.url ? <a className="canvas-browser-external" href={destination.url} target="_blank" rel="noopener noreferrer">
        <ExternalLink size={16} aria-hidden="true" />新窗口打开</a>
        : <button type="button" className="canvas-browser-external" disabled title="填写有效网页地址后可打开">
          <ExternalLink size={16} aria-hidden="true" />新窗口打开</button>}
    </form>
    <div className="canvas-browser-status" id={statusId} aria-live="polite">
      {error ? <span role="alert">{error}</span> : destination.notice || (slow
        ? '网页加载较慢，或站点限制内嵌。可在新窗口继续。'
        : frameUrl ? '若页面空白、登录失败或站点限制内嵌，请使用“新窗口打开”。'
          : '输入工具网址后点击打开；网页的登录和编辑由对应站点提供。')}
      {locked && <span className="canvas-browser-readonly">画布配置只读</span>}
    </div>
    <div className="canvas-browser-viewport" aria-busy={loading}>
      {frameUrl ? <iframe key={frameUrl + ':' + frameVersion} title={node.title || '浏览器节点网页'} src={frameUrl}
        sandbox={frameSandbox}
        referrerPolicy="no-referrer" onLoad={() => { clearTimeout(timer.current); setLoading(false); }}
        onError={() => { clearTimeout(timer.current); setLoading(false); setSlow(true); }} />
        : <div className="canvas-browser-placeholder"><SquareArrowOutUpRight size={32} aria-hidden="true" />
          <strong>{destination.notice ? '此网页需在新窗口打开' : '在画布中打开网页工具'}</strong>
          <p>可填入图改改等工具的完整网址。能否内嵌取决于该站点设置。</p></div>}
      {loading && <div className="canvas-browser-loading" role="status"><LoaderCircle size={18} aria-hidden="true" />正在打开网页…</div>}
    </div>
  </section>;
}
