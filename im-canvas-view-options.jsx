import React, {useEffect, useRef, useState} from 'react';

export function useViewOptions(key) {
  const [options, set] = useState(() => {
    const defaults = {lines:'smart', grid:'dots', info:true, marks:[]};
    try { return {...defaults, ...JSON.parse(localStorage.getItem(key))}; } catch { return defaults; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(options)); } catch {} }, [key, options]);
  return [options, changes => set(previous => ({...previous, ...changes}))];
}

const lineOptions = [
  ['smart', '智能显示', '显示视野内节点的连线，并保留当前关注节点的关联线。'],
  ['all', '全部连线', '显示当前视野中的全部连线。'],
  ['related', '仅关联线', '显示选中节点的直接连线，未选中时跟随鼠标悬停。'],
];

const gridOptions = [
  ['dots', '网格：点'],
  ['lines', '网格：线'],
  ['blank', '空白'],
];

const arrangeOptions = [
  ['grid', '网格整理', '收拾整齐'],
  ['type', '按类型分区', '图/视频/音频分块'],
  ['lineage', '按连线族谱', '源→生成 分层'],
  ['name', '按名称编号', '按类型+序号'],
];

function OptionRow({label, description, icon, selected, disabled, onClick}) {
  return <button type="button" className="im-canvas-option" aria-pressed={selected}
    aria-description={description} disabled={disabled} onClick={onClick}>
    {icon && <span className={`im-view-icon im-view-icon-grid-${icon}`} aria-hidden="true" />}
    <span>{label}</span>
    {selected && <span className="im-view-icon im-view-icon-check" aria-hidden="true" />}
  </button>;
}

function navigateArrangeOptions(event) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll('button:enabled'));
  const index = buttons.indexOf(event.target);
  if (index < 0) return;
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
    : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
  event.preventDefault();
  buttons[next].focus();
}

function CanvasSettings({options, change, onArrange, canArrange, close}) {
  return <>
    <section className="im-canvas-settings-group" aria-label="整理画布" onKeyDown={navigateArrangeOptions}>
      <h4>整理画布</h4>
      {arrangeOptions.map(([layout, label, description]) =>
        <OptionRow key={layout} label={label} description={description} disabled={!canArrange} onClick={() => {
          onArrange(layout);
          close();
        }} />)}
    </section>
    <section className="im-canvas-settings-group" aria-label="连线显示">
      <h4>连线显示</h4>
      {lineOptions.map(([value, label, description]) =>
        <OptionRow key={value} label={label} description={description}
          selected={options.lines === value} onClick={() => change({lines:value})} />)}
    </section>
    <section className="im-canvas-settings-group" aria-label="画布网格">
      <h4>画布网格</h4>
      {gridOptions.map(([value, label]) =>
        <OptionRow key={value} label={label} icon={value}
          selected={options.grid === value} onClick={() => change({grid:value})} />)}
    </section>
    <div className="im-canvas-settings-group">
      <button type="button" className="im-canvas-info-setting" role="switch" aria-checked={options.info}
        onClick={() => change({info:!options.info})}>
        显示图片信息
        {options.info && <span className="im-view-icon im-view-icon-check" aria-hidden="true" />}
      </button>
    </div>
  </>;
}

function Bookmarks({marks, change, camera, close}) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null);
  const renameInput = useRef(null);
  let nextNumber = marks.length + 1;
  while (marks.some(mark => mark.name === `视角 ${nextNumber}`)) nextNumber++;
  const defaultName = `视角 ${nextNumber}`;
  const editingId = editing?.id;

  useEffect(() => {
    if (!editingId) return;
    renameInput.current?.focus();
    renameInput.current?.select();
  }, [editingId]);

  function save(event) {
    event.preventDefault();
    change({marks:[...marks, {id:crypto.randomUUID(), name:name.trim() || defaultName, view:{...camera.view}}]});
    setName('');
  }
  function finishRenaming(row) {
    setEditing(null);
    requestAnimationFrame(() => row.querySelector('.im-canvas-bookmark-rename')?.focus({preventScroll:true}));
  }
  function submitRename(event) {
    event.preventDefault();
    change({marks:marks.map(mark => mark.id === editingId ? {...mark, name:editing.name.trim() || mark.name} : mark)});
    finishRenaming(event.currentTarget.parentElement);
  }

  return <>
    <section className="im-canvas-bookmark-list">
      <h4>视角书签</h4>
      {!marks.length && <p>保存当前画布位置和缩放，便于切换视角</p>}
      {marks.map(mark => <div key={mark.id} className="im-canvas-bookmark">
        {editingId === mark.id
          ? <form onSubmit={submitRename} onKeyDown={event => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              finishRenaming(event.currentTarget.parentElement);
            }}>
              <input ref={renameInput} aria-label="编辑书签名称" value={editing.name}
                onChange={event => setEditing({...editing, name:event.target.value})} />
              <button type="submit" className="im-canvas-bookmark-icon" aria-label="确认重命名">
                <span className="im-view-icon im-view-icon-rename-confirm" aria-hidden="true" />
              </button>
            </form>
          : <>
              <button type="button" className="im-canvas-bookmark-name" title={mark.name}
                onClick={() => {camera.restoreView(mark.view); close();}}>{mark.name}</button>
              <button type="button" className="im-canvas-bookmark-icon im-canvas-bookmark-rename" aria-label={`重命名 ${mark.name}`}
                onClick={() => setEditing({id:mark.id, name:mark.name})}>
                <span className="im-view-icon im-view-icon-rename" aria-hidden="true" />
              </button>
              <button type="button" className="im-canvas-bookmark-icon im-canvas-bookmark-delete" aria-label={`删除 ${mark.name}`}
                onClick={() => change({marks:marks.filter(item => item.id !== mark.id)})}>
                <span className="im-view-icon im-view-icon-delete" aria-hidden="true" />
              </button>
            </>}
      </div>)}
    </section>
    <form onSubmit={save} className="im-canvas-bookmark-form">
      <label>书签名称
        <input placeholder={defaultName} value={name} onChange={event => setName(event.target.value)} />
      </label>
      <button type="submit">保存当前视角</button>
    </form>
  </>;
}

export function ViewOptions({id, panel, options, change, camera, close, onArrange, canArrange = true}) {
  const isSettings = panel === '画布设置';
  return <section id={id} className={`im-canvas-view-popover ${isSettings ? 'im-canvas-settings-popover' : 'im-canvas-bookmarks-popover'}`}
    role="dialog" aria-label={panel}>
    {isSettings
      ? <CanvasSettings options={options} change={change} onArrange={onArrange} canArrange={canArrange} close={close} />
      : <Bookmarks marks={options.marks} change={change} camera={camera} close={close} />}
  </section>;
}
