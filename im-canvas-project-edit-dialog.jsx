import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';

export function CanvasProjectEditDialog({project, onClose, onSave, onClear, onDelete, allowDelete = true, showMoreActions = true}) {
  const dialog = useRef(null);
  const nameField = useRef(null);
  const previousFocus = useRef(null);
  const [name, setName] = useState(project.title || '');
  const [characterType, setCharacterType] = useState(project.characterType || '');
  const [confirmation, setConfirmation] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const moreMenu = useRef(null);
  const moreTrigger = useRef(null);
  const confirmDialog = useRef(null);
  const cancelConfirmation = useRef(null);
  const [menuAbove, setMenuAbove] = useState(false);

  useLayoutEffect(() => {
    if (confirmation) {
      confirmDialog.current?.showModal();
      cancelConfirmation.current?.focus();
    }
  }, [confirmation]);

  function dismissConfirmation() {
    if (pending) return;
    confirmDialog.current?.close();
    setConfirmation('');
    setError('');
    moreTrigger.current?.focus();
  }

  function requestConfirmation(action) {
    setMoreOpen(false);
    setError('');
    setConfirmation(action);
  }

  useLayoutEffect(() => {
    previousFocus.current = document.activeElement;
    dialog.current?.showModal();
    return () => {
      if (dialog.current?.open) dialog.current.close();
      if (previousFocus.current?.isConnected) previousFocus.current.focus({preventScroll:true});
    };
  }, []);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const closeOutside = event => { if (!moreMenu.current?.contains(event.target)) setMoreOpen(false); };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [moreOpen]);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const title = name.trim();
    if (!title) { setError('请输入画布名称'); nameField.current?.focus(); return; }
    if (!characterType) { setError('请选择人物类型'); return; }
    setPending(true);
    setError('');
    try {
      await onSave({title, characterType});
      onClose();
    } catch (failure) {
      setError(failure.message || '保存失败，请重试。');
    } finally {
      setPending(false);
    }
  }

  async function confirmAction() {
    if (pending || !confirmation) return;
    setPending(true);
    setError('');
    try {
      if (confirmation === 'clear') {
        await onClear();
        onClose();
      } else await onDelete();
    } catch (failure) {
      setError(failure.message || '操作失败，请重试。');
    } finally {
      setPending(false);
    }
  }

  return <>
    <dialog ref={dialog} className="canvas-project-edit-dialog" aria-labelledby="canvas-project-edit-title"
      onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}
      onKeyDown={event => {
        if (event.key === 'Escape' && moreOpen) {
          event.preventDefault();
          event.stopPropagation();
          setMoreOpen(false);
          moreTrigger.current?.focus();
        }
      }}
      onClick={event => { if (event.target === dialog.current && !pending) onClose(); }}>
      <form onSubmit={submit}>
        <header className="canvas-project-edit-heading">
          <h2 id="canvas-project-edit-title">编辑画布</h2>
          <button type="button" className="canvas-project-edit-close" aria-label="关闭编辑画布" disabled={pending} onClick={onClose}><img src="assets/project-editor/close.svg" alt="" /></button>
        </header>
        <div className="canvas-project-edit-field">
          <label className="canvas-project-edit-label" htmlFor="canvas-project-edit-name">画布名称 <span aria-hidden="true">*</span></label>
          <input ref={nameField} id="canvas-project-edit-name" className="canvas-project-edit-name" type="text" maxLength={80} aria-required="true"
            autoComplete="off" value={name} onChange={event => { setName(event.target.value); setError(''); }} />
        </div>
        <fieldset className="canvas-project-edit-type" aria-describedby="canvas-project-edit-help" aria-required="true">
          <legend>人物类型 <span aria-hidden="true">*</span></legend>
          <div className="canvas-project-edit-options">
            <label><input type="radio" name="canvas-character-type" value="real" checked={characterType === 'real'}
              onChange={() => { setCharacterType('real'); setError(''); }} />真人（AI 写实人物）</label>
            <label><input type="radio" name="canvas-character-type" value="non-real" checked={characterType === 'non-real'}
              onChange={() => { setCharacterType('non-real'); setError(''); }} />非真人（动漫 / 插画等）</label>
          </div>
          <p id="canvas-project-edit-help">所选渠道要求参考图认证时，真人与非真人项目都会自动认证全部引用图片</p>
        </fieldset>
        {error && !confirmation && <p className="canvas-project-edit-error" role="alert">{error}</p>}
        <footer className="canvas-project-edit-footer">
          <button type="button" className="canvas-project-action" disabled={pending} onClick={onClose}>取消</button>
          <button type="submit" className="canvas-project-action primary" disabled={pending}>{pending ? '保存中…' : '保存'}</button>
          {showMoreActions && <div className="canvas-project-more" ref={moreMenu}>
            <button type="button" ref={moreTrigger} className="canvas-project-more-trigger" aria-label="更多画布操作"
              aria-haspopup="menu" aria-expanded={moreOpen} disabled={pending}
              onClick={() => {
                setMenuAbove(window.innerHeight - moreTrigger.current.getBoundingClientRect().bottom < 110);
                setMoreOpen(value => !value);
              }}><img src="assets/project-editor/more.svg" alt="" /></button>
            {moreOpen && <div className={'canvas-project-more-menu' + (menuAbove ? ' above' : '')} role="menu" aria-label="更多画布操作">
              <button type="button" role="menuitem" onClick={() => requestConfirmation('clear')}>清空画布</button>
              {allowDelete && <button type="button" role="menuitem" className="danger" onClick={() => requestConfirmation('delete')}>删除画布</button>}
            </div>}
          </div>}
        </footer>
      </form>
    </dialog>
    {confirmation && <dialog ref={confirmDialog} className="canvas-project-confirm" role="alertdialog"
      aria-labelledby="canvas-confirm-title" aria-describedby="canvas-confirm-description"
      onCancel={event => { event.preventDefault(); dismissConfirmation(); }}>
      <header className="canvas-project-edit-heading">
        <h2 id="canvas-confirm-title">{confirmation === 'clear' ? '确定清空画布？' : '确定删除画布？'}</h2>
        <button type="button" className="canvas-project-edit-close" aria-label="关闭确认框" disabled={pending} onClick={dismissConfirmation}><img src="assets/project-editor/confirm-close.svg" alt="" /></button>
      </header>
      <p id="canvas-confirm-description">{confirmation === 'clear' ? '清空后，将移除画布中的全部节点和连线，可通过撤销恢复' : '删除后，将删除整个画布及创作内容，且无法恢复'}</p>
      {error && <p className="canvas-project-edit-error" role="alert">{error}</p>}
      <footer>
        <button type="button" ref={cancelConfirmation} className="canvas-project-action" disabled={pending} onClick={dismissConfirmation}>{confirmation === 'clear' ? '暂不清空' : '暂不删除'}</button>
        <button type="button" className="canvas-project-action danger-filled" disabled={pending} onClick={confirmAction}>
          {pending ? '处理中…' : confirmation === 'clear' ? '确认清空' : '确认删除'}
        </button>
      </footer>
    </dialog>}
  </>;
}
