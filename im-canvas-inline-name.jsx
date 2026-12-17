import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export default function InlineName({ value, label, onCommit }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const input = useRef(null);
  const trigger = useRef(null);
  const returnFocus = useRef(false);

  useLayoutEffect(() => {
    if (editing) {
      input.current.focus({ preventScroll: true });
      input.current.select();
    } else if (returnFocus.current) {
      returnFocus.current = false;
      trigger.current.focus({ preventScroll: true });
    }
  }, [editing]);

  useEffect(() => {
    if (!editing) return;
    // Canvas dragging suppresses the browser's normal blur on pointerdown.
    const blurOutside = event => {
      if (event.target !== input.current) input.current?.blur();
    };
    document.addEventListener('pointerdown', blurOutside, true);
    return () => document.removeEventListener('pointerdown', blurOutside, true);
  }, [editing]);

  function begin(event) {
    event.stopPropagation();
    setDraft(value);
    setEditing(true);
  }
  function finish(save, focusLabel) {
    const name = draft.trim();
    if (save && name && name !== value) onCommit(name);
    returnFocus.current = focusLabel;
    setEditing(false);
  }
  if (editing) return <input className="canvas-inline-name-input" ref={input} aria-label={label}
    value={draft} onChange={event => setDraft(event.target.value)} onBlur={() => finish(true, false)}
    onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        finish(event.key === 'Enter', true);
      }
    }} />;
  return <button type="button" className="canvas-inline-name" ref={trigger}
    title={value + '（双击编辑' + label + '）'} aria-label={'编辑' + label + '：' + value}
    onDoubleClick={begin}
    onClick={event => { if (event.detail === 0) begin(event); }}
    onKeyDown={event => { if (event.key === 'F2') { event.preventDefault(); begin(event); } }}>
    {value}
  </button>;
}
