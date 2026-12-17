import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, X } from 'lucide-react';

export function DailyResetDialog({ stage, affected, onCancel, onClose, onConfirm }) {
  const dialog = useRef(null), cancel = useRef(null), title = useId(), description = useId();
  const previousFocus = useRef(typeof document === 'undefined' ? null : document.activeElement);
  useEffect(() => {
    const element = dialog.current, previous = previousFocus.current;
    element.showModal();
    cancel.current?.focus();
    return () => { element.close(); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  return createPortal(<dialog ref={dialog} className="canvas-account-dialog dc-reset-dialog" role="alertdialog"
    aria-labelledby={title} aria-describedby={description} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="canvas-account-dialog-header"><h2 id={title}>确认修改{stage}？</h2>
      <button type="button" className="canvas-account-dialog-close" aria-label="关闭重置确认" onClick={onClose}><X size={19} /></button></header>
    <div className="canvas-account-dialog-body"><CircleAlert size={24} className="dc-reset-warning" aria-hidden="true" />
      <p id={description}>继续后，{affected}将被重置，需要重新完成。请确认是否继续。</p></div>
    <footer className="canvas-account-dialog-footer"><button ref={cancel} type="button" className="dc-secondary" onClick={onCancel}>恢复</button>
      <button type="button" className="dc-primary" onClick={onConfirm}>确认修改并继续</button></footer>
  </dialog>, document.body);
}

export function useDailyResetConfirmation(scope) {
  const [pending, setPending] = useState(null);
  useEffect(() => setPending(null), [scope]);
  return {
    request: (required, stage, affected, action, onCancel) => {
      if (required) setPending({ stage, affected, action, onCancel, scope }); else action();
    },
    dialog: pending?.scope === scope ? <DailyResetDialog stage={pending.stage} affected={pending.affected}
      onClose={() => setPending(null)} onCancel={() => { setPending(null); pending.onCancel?.(); }} onConfirm={() => { const action = pending.action; setPending(null); action(); }} /> : null,
  };
}
