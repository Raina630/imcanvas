import React, { useRef, useState } from 'react';
import { Check, LoaderCircle, X } from 'lucide-react';
import { OralChoiceDialog } from './im-canvas-oral-choice-dialog.jsx';

export function ProductionReviewActions({ label, decision, reason = '', disabled = false, busy = false, statusClassName = '', onReview }) {
  const [rejecting, setRejecting] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const locked = disabled || busy || saving || !onReview;
  const close = () => { if (!inFlight.current) { setRejecting(false); setError(''); } };
  const submit = async nextDecision => {
    if (locked || inFlight.current) return;
    const nextReason = nextDecision === 'rejected' ? draft.trim() : '';
    if (nextDecision === 'rejected' && !nextReason) { setError('请填写未通过的原因。'); return; }
    inFlight.current = true; setSaving(true); setError('');
    try {
      await onReview(nextDecision, nextReason);
      setRejecting(false); setDraft('');
    } catch (failure) {
      setError(failure?.message || '审核结果保存失败，请重试。');
    } finally { inFlight.current = false; setSaving(false); }
  };

  if (decision === 'approved') return <span className={statusClassName} data-tone="success" role="status" aria-live="polite"><Check size={14} aria-hidden="true" />审核通过</span>;
  if (decision === 'rejected') return <span className={statusClassName} data-tone="error" role="status" aria-live="polite" title={reason || undefined}><X size={14} aria-hidden="true" />审核未通过</span>;
  return <div className="production-review-actions" role="group" aria-label={label + '审核操作'} aria-busy={busy || saving || undefined}>
    <button type="button" className="dc-primary" disabled={locked} aria-label={'通过：' + label} onClick={() => submit('approved')}>
      {(busy || saving) && !rejecting ? <LoaderCircle size={14} className="dc-spinner" aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}通过</button>
    <button type="button" className="dc-secondary" disabled={locked} aria-label={'未通过：' + label} aria-haspopup="dialog"
      onClick={() => { if (locked || inFlight.current) return; setDraft(reason || ''); setError(''); setRejecting(true); }}><X size={14} aria-hidden="true" />未通过</button>
    {error && !rejecting && <p className="dc-error production-review-error" role="alert">{error}</p>}
    {rejecting && <OralChoiceDialog title="意见反馈" className="production-review-dialog" onClose={close}
      footer={<><button type="button" className="dc-secondary" disabled={busy || saving} onClick={close}>取消</button>
        <button type="button" className="dc-primary" disabled={locked || !draft.trim()} aria-busy={busy || saving || undefined} onClick={() => submit('rejected')}>
          {(busy || saving) && <LoaderCircle size={14} className="dc-spinner" aria-hidden="true" />}{busy || saving ? '提交中…' : '确认未通过并提交'}</button></>}>
      <textarea className="dc-brief-input" rows={4} autoFocus required aria-label="未通过原因" value={draft} disabled={busy || saving}
        placeholder="请填写未通过的原因，以帮助后续优化" onChange={event => { setDraft(event.target.value); setError(''); }} />
      {error && <p className="dc-error" role="alert">{error}</p>}
    </OralChoiceDialog>}
  </div>;
}
