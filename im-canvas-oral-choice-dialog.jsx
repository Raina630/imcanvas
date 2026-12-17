import React, { useEffect, useId, useRef } from 'react';

export function OralChoiceDialog({ title, onClose, children, footer, className = '' }) {
  const dialog = useRef(null), titleId = useId();
  useEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    return () => panel.close();
  }, []);
  return <dialog ref={dialog} className={'im-asset-detail oral-human-dialog ' + className} aria-labelledby={titleId} data-camera-ignore=""
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <header className="iad-header"><h2 id={titleId}>{title}</h2>
      <button type="button" aria-label={'关闭' + title} onClick={onClose}><img src="assets/workspace/detail-close.svg" width="16" height="16" alt="" /></button></header>
    <div className="oral-human-dialog-body">{children}</div>
    {footer && <footer className="oral-choice-footer">{footer}</footer>}
  </dialog>;
}
