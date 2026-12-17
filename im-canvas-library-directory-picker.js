(() => {
  'use strict';
  let nextId = 0;

  function open({ trigger, name, roots, children, selectedId, path, onSelect, onClose, container = document.body, layout }) {
    const panel = document.createElement('div');
    panel.className = 'im-lib-directory-picker';
    if (layout?.className) panel.classList.add(layout.className);
    panel.id = 'im-lib-directory-picker-' + ++nextId;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', name + '目录');

    function addColumn(parent, folders) {
      const column = document.createElement('div');
      column.className = 'im-lib-picker-column';
      column.setAttribute('role', 'group');
      column.setAttribute('aria-label', parent.name + '的子目录');
      function addButton(id, label, branch) {
        const button = document.createElement('button');
        button.type = 'button';
        button.value = id;
        button.textContent = label;
        if (branch) button.setAttribute('aria-expanded', 'false');
        else if (id === selectedId) button.setAttribute('aria-current', 'true');
        column.append(button);
      }
      addButton(parent.id, '全部', false);
      folders.forEach(folder => addButton(folder.id, folder.name, children(folder.id).length > 0));
      panel.append(column);
      return column;
    }

    let column = addColumn({ id: '', name }, roots);
    for (const folder of path) {
      const branch = [...column.children].find(item => item.value === folder.id && item.hasAttribute('aria-expanded'));
      if (!branch) break;
      branch.setAttribute('aria-expanded', 'true');
      column = addColumn(folder, children(folder.id));
    }

    trigger.setAttribute('aria-expanded', 'true');
    trigger.setAttribute('aria-controls', panel.id);
    container.append(panel);
    const listeners = new AbortController();
    const {signal} = listeners;

    function close(returnFocus = false) {
      if (signal.aborted) return;
      listeners.abort();
      panel.remove();
      trigger.setAttribute('aria-expanded', 'false');
      trigger.removeAttribute('aria-controls');
      if (returnFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
      onClose?.();
    }
    function place() {
      if (!trigger.isConnected) { close(); return; }
      const rect = trigger.getBoundingClientRect();
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const height = viewport?.height ?? document.documentElement.clientHeight;
      if (rect.bottom <= top || rect.top >= top + height || rect.right <= left || rect.left >= left + width) {
        close(); return;
      }
      const margin = 8, gap = layout?.gap ?? 6;
      const contentWidth = Array.from(panel.children).reduce((sum, _, index) => sum + (layout?.columns?.[index] ?? 220), 2);
      const panelWidth = Math.min(contentWidth, width - 2 * margin);
      panel.style.width = panelWidth + 'px';
      const below = top + height - margin - rect.bottom - gap;
      const above = rect.top - gap - top - margin;
      const maxHeight = layout?.maxHeight ?? 312;
      const upward = below < Math.min(maxHeight, Math.max(...[...panel.children].map(col => col.scrollHeight)) + 2) && above > below;
      panel.style.maxHeight = Math.max(0, Math.min(maxHeight, upward ? above : below)) + 'px';
      panel.style.left = Math.max(left + margin, Math.min(rect.left, left + width - margin - panelWidth)) + 'px';
      panel.style.top = (upward ? rect.top - gap - panel.offsetHeight : rect.bottom + gap) + 'px';
    }
    function dismissOutside(event) {
      if (!panel.contains(event.target) && !trigger.contains(event.target)) close();
    }

    function enterBranch(button, focus = true) {
      const current = button.parentElement;
      if (button.getAttribute('aria-expanded') === 'true') {
        if (focus) current.nextElementSibling?.firstElementChild?.focus();
        return;
      }
      while (current.nextElementSibling) current.nextElementSibling.remove();
      current.querySelector('[aria-expanded="true"]')?.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-expanded', 'true');
      const next = addColumn({ id: button.value, name: button.textContent }, children(button.value));
      place();
      if (focus) next.firstElementChild.focus();
    }
    panel.addEventListener('pointerover', event => {
      if (event.pointerType !== 'mouse') return;
      const button = event.target.closest('button[aria-expanded]');
      if (!button || !panel.contains(button) || button.getAttribute('aria-expanded') === 'true') return;
      enterBranch(button, false);
    }, {signal});
    panel.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('aria-expanded')) enterBranch(button);
      else { close(); onSelect(button.value); }
    }, {signal});
    panel.addEventListener('keydown', event => {
      const button = event.target.closest('button');
      if (!button || event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation(); close(true); return;
      }
      if (event.key === 'Tab') { close(true); return; }
      const current = button.parentElement;
      if (event.key === 'ArrowRight' && button.hasAttribute('aria-expanded')) {
        event.preventDefault(); enterBranch(button); return;
      }
      if (event.key === 'ArrowLeft' && current.previousElementSibling) {
        event.preventDefault();
        const branch = current.previousElementSibling.querySelector('[aria-expanded="true"]');
        branch.setAttribute('aria-expanded', 'false');
        branch.focus();
        while (branch.parentElement.nextElementSibling) branch.parentElement.nextElementSibling.remove();
        place();
        return;
      }
      const buttons = [...current.children];
      const index = buttons.indexOf(button);
      const next = {
        ArrowDown: (index + 1) % buttons.length, ArrowUp: (index - 1 + buttons.length) % buttons.length,
        Home: 0, End: buttons.length - 1
      }[event.key];
      if (next !== undefined) { event.preventDefault(); buttons[next].focus(); }
    }, {signal});
    document.addEventListener('pointerdown', dismissOutside, {capture: true, signal});
    document.addEventListener('focusin', dismissOutside, {signal});
    document.addEventListener('scroll', event => { if (!panel.contains(event.target)) place(); }, {capture: true, passive: true, signal});
    window.addEventListener('resize', place, {passive: true, signal});
    window.visualViewport?.addEventListener('scroll', place, {passive: true, signal});
    window.visualViewport?.addEventListener('resize', place, {passive: true, signal});
    place();
    if (!signal.aborted) (panel.querySelector('[aria-current="true"]') || column.firstElementChild).focus();
    return {trigger, close};
  }

  window.IMLibraryDirectoryPicker = {open};
})();
