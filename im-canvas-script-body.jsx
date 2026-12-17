import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { scriptReviewSegments } from './im-canvas-script-review.js';

export function ScriptBody({ node, issues, readOnly, active, onEdit, onCheck, onOptimize }) {
  const input = useRef(null), preview = useRef(null), popup = useRef(null), hideTimer = useRef(null);
  const edited = useRef(false);
  const [focused, setFocused] = useState(false), [tooltip, setTooltip] = useState(null);
  const [position, setPosition] = useState({ left: 12, top: 12 });
  const tooltipId = useId();
  const body = node.content || '';
  const review = scriptReviewSegments(body, issues);
  const annotated = review.hasAnnotations && !focused;
  const label = '脚本正文 ' + node.production.task.sequence;

  const hide = () => {
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (!popup.current?.contains(document.activeElement)) setTooltip(null);
    }, 120);
  };
  const show = (event, details) => {
    clearTimeout(hideTimer.current);
    setTooltip({ anchor: event.currentTarget, start: event.currentTarget.dataset.start, issues: details });
  };
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  useEffect(() => { setTooltip(null); }, [body, issues]);
  useLayoutEffect(() => {
    if (!tooltip || !popup.current) return;
    const place = () => {
      const anchor = tooltip.anchor.getBoundingClientRect(), box = popup.current.getBoundingClientRect();
      setPosition({ left: Math.max(12, Math.min(anchor.left, window.innerWidth - box.width - 12)),
        top: Math.max(12, anchor.bottom + box.height + 8 < window.innerHeight ? anchor.bottom + 8 : anchor.top - box.height - 8) });
    };
    const scroll = event => {
      if (popup.current?.contains(event.target)) return;
      if (document.activeElement === tooltip.anchor || popup.current?.contains(document.activeElement)) place();
      else setTooltip(null);
    };
    place();
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', place); };
  }, [tooltip]);
  useLayoutEffect(() => {
    if (annotated && preview.current && input.current) preview.current.scrollTop = input.current.scrollTop;
  }, [annotated]);

  const editAt = event => {
    if (readOnly || active) return;
    let offset = body.length;
    // Preserve the clicked caret position when moving from marked text into the native editor.
    const caret = Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
      ? document.caretRangeFromPoint?.(event.clientX, event.clientY) : null;
    if (event.type === 'keydown') offset = Number(event.currentTarget.dataset.start) || 0;
    if (caret && preview.current?.contains(caret.startContainer)) {
      const before = document.createRange();
      before.selectNodeContents(preview.current);
      before.setEnd(caret.startContainer, caret.startOffset);
      offset = before.toString().length;
    }
    const scrollTop = preview.current?.scrollTop || 0;
    input.current.focus({ preventScroll: true });
    input.current.setSelectionRange(offset, offset);
    input.current.scrollTop = scrollTop;
    setTooltip(null);
  };

  return <div className="dc-script-editor">
    <textarea ref={input} id={'dc-body-' + node.id} className="dc-script-body" aria-label={label} value={body}
      readOnly={readOnly || active} placeholder={active ? '正在生成脚本…' : '在这里编辑脚本正文'} spellCheck={false}
      onFocus={() => { edited.current = false; setFocused(true); setTooltip(null); }}
      onChange={event => { edited.current = true; onEdit?.(node.id, event.target.value); }}
      onBlur={event => {
        setFocused(false);
        const regenerating = event.relatedTarget?.closest('[data-dc-regenerate]')?.closest('article') === event.currentTarget.closest('article');
        if (!readOnly && !active && edited.current && !regenerating) onCheck?.(node.id);
        edited.current = false;
      }} />
    {annotated && <div ref={preview} className="dc-script-body dc-script-annotations" aria-label={label + '，包含自检问题'}
      onClick={editAt} onScroll={event => { input.current.scrollTop = event.currentTarget.scrollTop; }}
      onKeyDown={event => { if (event.key === 'Escape') setTooltip(null); }}>
      {review.segments.map(segment => segment.issues.length ? <span key={segment.start} className="dc-script-issue" tabIndex={0} data-start={segment.start}
        aria-label={segment.text + '：' + segment.issues.map(issue => issue.type + '，' + issue.message).join('；')}
        aria-haspopup="dialog" aria-expanded={tooltip?.start === String(segment.start)}
        aria-describedby={tooltip?.start === String(segment.start) ? tooltipId : undefined}
        onMouseEnter={event => show(event, segment.issues)} onMouseLeave={hide}
        onFocus={event => show(event, segment.issues)} onBlur={hide}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); editAt(event); } }}>
        {segment.text}</span> : <React.Fragment key={segment.start}>{segment.text}</React.Fragment>)}
    </div>}
    {tooltip && createPortal(<div ref={popup} id={tooltipId} role="dialog" aria-label="自检异常原因" className="dc-script-tooltip" style={position}
      onMouseEnter={() => clearTimeout(hideTimer.current)} onMouseLeave={hide}
      onFocusCapture={() => clearTimeout(hideTimer.current)}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) hide(); }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault(); event.stopPropagation();
          tooltip.anchor.focus({ preventScroll: true });
          setTooltip(null);
        }
      }}>
      <div className="dc-script-tooltip-heading"><strong>{tooltip.issues.length === 1 ? tooltip.issues[0].type : '自检问题'}</strong>
        <button type="button" className="dc-script-optimize" disabled={readOnly || active || !onOptimize}
          onClick={event => { event.stopPropagation(); onOptimize?.(node.id, tooltip.issues.map(issue => issue.id)); }}>
          <img src="assets/text-node/match-assets.svg" width="14" height="14" alt="" />一键优化</button></div>
      <div className="dc-script-tooltip-reasons">{tooltip.issues.map(issue => <div key={issue.id}>
        {tooltip.issues.length > 1 && <strong>{issue.type}</strong>}<p>{issue.message}</p></div>)}</div>
    </div>, document.body)}
  </div>;
}
