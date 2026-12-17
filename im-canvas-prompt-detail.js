(() => {
  'use strict';

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Some local previews only support copying a visible selection.
    }
    const trigger = document.activeElement;
    const field = document.createElement('textarea');
    field.className = 'im-prompt-copy-field';
    field.value = text;
    field.readOnly = true;
    (document.querySelector('dialog[open]') || document.body).append(field);
    try {
      field.select();
      if (!document.execCommand('copy')) throw new Error('请手动复制提示词');
    } finally {
      field.remove();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    }
  }

  function setupSave(page, detailDialog, item, { readProjects, onCreate, onApply }) {
    if (onApply) {
      const placeholder = document.createElement('dialog');
      detailDialog.querySelector('[data-open-save]').onclick = () => { onApply(item.text); detailDialog.close(); };
      return placeholder;
    }
    const toggle = detailDialog.querySelector('[data-open-save]');
    const saveDialog = document.createElement('dialog');
    saveDialog.className = 'im-prompt-save';
    saveDialog.id = 'im-prompt-save-dialog';
    saveDialog.setAttribute('aria-labelledby', 'im-prompt-save-title');
    saveDialog.innerHTML = `
      <header class="ips-header">
        <h2 id="im-prompt-save-title">添加到画布</h2>
        <button type="button" class="im-icon-btn" data-close-save aria-label="关闭添加到画布"><img src="assets/workspace/detail-close.svg" alt=""></button>
      </header>
      <form class="ips-form" data-save-form>
        <p class="ips-item-title" data-save-title></p>
        <div class="ips-destination" data-destination>
          <label for="im-prompt-save-destination">选择画布</label>
          <select id="im-prompt-save-destination" required><option value="">请选择画布</option></select>
        </div>
        <p class="ips-status" role="status"></p>
        <div class="ips-actions">
          <button type="button" class="im-neutral" data-new-canvas hidden>新建画布</button>
          <button class="im-primary" type="submit" disabled>添加到画布</button>
        </div>
      </form>`;
    const form = saveDialog.querySelector('[data-save-form]');
    const select = form.querySelector('select');
    const submit = form.querySelector('[type="submit"]');
    const create = form.querySelector('[data-new-canvas]');
    const actions = form.querySelector('.ips-actions');
    const status = form.querySelector('[role="status"]');
    form.querySelector('[data-save-title]').textContent = item.title;
    toggle.setAttribute('aria-controls', saveDialog.id);
    let workspace;
    let workspaceError;
    try {
      workspace = window.IMPromptSave.forWorkspace(readProjects);
    } catch (error) {
      workspaceError = error;
    }
    let checking = 0;
    let saving = false;

    async function updateDestination() {
      const request = ++checking;
      const id = select.value;
      status.textContent = '';
      submit.disabled = true;
      submit.textContent = '添加到画布';
      if (!id) return;
      try {
        const alreadySaved = await workspace.isSaved(id, item.id);
        if (request !== checking) return;
        submit.disabled = alreadySaved;
        if (alreadySaved) {
          submit.textContent = '已添加';
          status.textContent = '该画布的文本素材中已有这条提示词。';
        }
      } catch (error) {
        if (request === checking) {
          status.textContent = error.message || '读取保存状态失败，请重试。';
          submit.disabled = false;
        }
      }
    }

    function openSaveDialog() {
      if (saving || saveDialog.open) return;
      saveDialog.returnValue = '';
      form.querySelector('[data-destination]').hidden = false;
      actions.hidden = false;
      create.hidden = true;
      submit.hidden = false;
      select.disabled = false;
      submit.disabled = true;
      submit.textContent = '添加到画布';
      status.textContent = '';
      try {
        if (workspaceError) throw workspaceError;
        const projects = workspace.listProjects();
        const previous = select.value;
        select.replaceChildren(new Option('请选择画布', ''));
        for (const project of projects) {
          select.add(new Option(project.title, project.id));
        }
        select.value = projects.length === 1 ? projects[0].id : previous;
        if (!select.value) select.selectedIndex = 0;
        form.querySelector('[data-destination]').hidden = !projects.length;
        create.hidden = projects.length > 0 || !onCreate;
        if (!projects.length) {
          status.textContent = onCreate ? '先新建一个画布，即可保存提示词。' : '当前没有可保存提示词的画布。';
          submit.hidden = true;
          actions.hidden = !onCreate;
        } else {
          updateDestination();
        }
      } catch (error) {
        form.querySelector('[data-destination]').hidden = true;
        create.hidden = true;
        actions.hidden = true;
        submit.hidden = true;
        status.textContent = error.message || '无法读取画布，请重试。';
      }
      saveDialog.showModal();
      toggle.setAttribute('aria-expanded', 'true');
      if (!create.hidden) create.focus();
      else if (!form.querySelector('[data-destination]').hidden) select.focus();
      else saveDialog.querySelector('[data-close-save]').focus();
    }

    toggle.addEventListener('click', openSaveDialog);

    select.addEventListener('change', updateDestination);
    create.addEventListener('click', () => saveDialog.close('create'));
    saveDialog.querySelector('[data-close-save]').addEventListener('click', () => saveDialog.close());
    saveDialog.addEventListener('click', event => {
      if (event.target !== saveDialog || saving) return;
      const rect = saveDialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) saveDialog.close();
    });
    saveDialog.addEventListener('cancel', event => {
      if (saving) event.preventDefault();
    });
    saveDialog.addEventListener('close', () => {
      toggle.setAttribute('aria-expanded', 'false');
      if (saveDialog.returnValue === 'create') {
        if (detailDialog.open) detailDialog.close('create');
      } else if (detailDialog.open && toggle.isConnected) {
        toggle.focus({ preventScroll: true });
      }
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (saving || !select.value || submit.disabled) return;
      saving = true;
      select.disabled = submit.disabled = true;
      saveDialog.querySelector('[data-close-save]').disabled = create.disabled = true;
      submit.textContent = '添加中…';
      status.textContent = '';
      try {
        const { alreadySaved } = await workspace.save(select.value, item);
        const title = select.selectedOptions[0].text;
        status.textContent = alreadySaved ? '「' + title + '」中已有这条提示词。' : '已添加到「' + title + '」的文本素材。';
        submit.textContent = '已添加';
        submit.disabled = true;
      } catch (error) {
        status.textContent = error.message || '保存失败，请重试。';
        submit.textContent = '重试';
        submit.disabled = false;
      } finally {
        saving = false;
        select.disabled = false;
        saveDialog.querySelector('[data-close-save]').disabled = create.disabled = false;
      }
    });
    page.append(saveDialog);
    return saveDialog;
  }

  function open(page, item, options = {}) {
    if (page.querySelector('.im-prompt-detail[open]')) return;
    const trigger = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.className = 'im-prompt-detail';
    if (options.canvasPanel) dialog.classList.add('canvas-prompt-detail');
    dialog.setAttribute('aria-labelledby', 'im-prompt-detail-title');
    dialog.innerHTML = `
      <header class="ipd-header">
        <h2 id="im-prompt-detail-title"></h2>
        <button type="button" class="im-icon-btn" aria-label="关闭详情" autofocus><img src="assets/workspace/detail-close.svg" alt=""></button>
      </header>
      <div class="ipd-body">
        <div class="ipd-preview"><img alt=""></div>
        <div class="ipd-content">
          <div class="ipd-tags"></div>
          <h3>提示词正文</h3>
          <p class="ipd-text"></p>
          <div class="ipd-actions">
            <button type="button" class="im-primary" data-copy><svg class="im-icon" aria-hidden="true"><use href="#ic-covers"/></svg><span>复制提示词</span></button>
            <button type="button" class="im-neutral" data-open-save aria-haspopup="dialog" aria-expanded="false"><svg class="im-icon" aria-hidden="true"><use href="#ic-folder"/></svg>添加到画布</button>
          </div>
          <p class="ipd-status" role="status" data-copy-status></p>
        </div>
      </div>`;
    dialog.querySelector('h2').textContent = '提示词';
    if (options.canvasPanel) dialog.querySelector('.ipd-header img').src = 'assets/night-batch-tasks/close-empty.svg';
    dialog.querySelector('.ipd-content h3').textContent = item.title;
    const footer = document.createElement('footer'); footer.className = 'ipd-footer';
    const actions = dialog.querySelector('.ipd-actions');
    actions.prepend(actions.querySelector('[data-open-save]')); footer.append(actions); dialog.append(footer);
    dialog.querySelector('.ipd-content').append(dialog.querySelector('.ipd-tags'));
    const note = document.createElement('p'); note.className = 'ipd-source';
    note.textContent = item.author ? '作者：' + item.author : '使用说明：可根据车型、场景与画面需求调整提示词。';
    if (item.sourceUrl) note.append(document.createElement('br'), document.createTextNode('案例页：' + item.sourceUrl));
    dialog.querySelector('.ipd-preview').append(note);
    const image = dialog.querySelector('.ipd-preview > img');
    function hidePreview() {
      image.parentElement.hidden = true;
      dialog.classList.add('ipd-text-only');
    }
    image.addEventListener('error', hidePreview, { once: true });
    if (item.image) {
      image.alt = item.title + '参考图';
      image.src = item.image;
    } else {
      hidePreview();
    }
    const tags = dialog.querySelector('.ipd-tags');
    const labels = options.canvasPanel ? [item.panelTag || item.category, ...item.tags.slice(0, 1)] : [item.category, ...item.tags];
    for (const label of new Set(labels)) {
      const tag = document.createElement('span');
      tag.textContent = label;
      tags.append(tag);
    }
    const body = dialog.querySelector('.ipd-text');
    body.textContent = item.text;
    let toastNode;
    let toastTimer;
    function showToast(text) {
      if (!toastNode) {
        toastNode = document.createElement('div');
        toastNode.className = 'ipd-toast';
        toastNode.setAttribute('role', 'status');
        dialog.append(toastNode);
      }
      clearTimeout(toastTimer);
      toastNode.textContent = text;
      toastNode.hidden = false;
      toastTimer = setTimeout(() => { toastNode.hidden = true; }, 2000);
    }
    dialog.querySelector('[data-copy]').addEventListener('click', async () => {
      const message = dialog.querySelector('[data-copy-status]');
      try {
        await copy(item.text);
        message.textContent = '';
        showToast('提示词已复制');
      } catch {
        if (!dialog.open) return;
        const range = document.createRange();
        range.selectNodeContents(body);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        message.textContent = '已选中正文，请手动复制。';
      }
    });
    const saveDialog = setupSave(page, dialog, item, options);
    dialog.querySelector('.ipd-header button').addEventListener('click', () => dialog.close());
    dialog.addEventListener('keydown', event => { if (event.key === 'Escape') event.stopPropagation(); });
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (saveDialog.open) saveDialog.close();
      saveDialog.remove();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      if (dialog.returnValue === 'create') options.onCreate?.();
    }, { once: true });
    page.append(dialog);
    dialog.showModal();
  }

  window.IMPromptDetail = Object.freeze({ open, copy });
})();
