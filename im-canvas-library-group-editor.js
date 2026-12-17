// Draft the complete image hierarchy before writing the group in one library transaction.
(() => {
  'use strict';

  function open({ group, folderId, initialAssetId, data, modal, footer, onSave, commit, id, esc, icon, folderField, attachFolderPicker, attachImageFilter, requireLeafFolder, fileType }) {
    const parseKeywords = value => [...new Set((Array.isArray(value) ? value : String(value || '').split(/[、，,\n]/u)).map(word => String(word).trim()).filter(Boolean))];
    const productAttributes = asset => {
      const value = asset?.productAttributes || {};
      const text = [asset?.name, asset?.folder ? folderPath(asset.folder) : ''].join(' ').normalize('NFKC');
      const model = text.match(/(?<![a-z0-9])(?:智己\s*)?(LS?\d{1,2})(?![a-z0-9])/i)?.[1]?.toUpperCase();
      const productPoint = /外观|外饰|轮毂|轮圈|后轮转向|转向功能|车身|车灯|前脸|尾部|轮胎/u.test(text) ? '外饰' :
        /内饰|车内|座舱|中控|方向盘|车机/u.test(text) ? '内饰' : '';
      return {
        series:value.series || asset?.vehicleSeries || asset?.series || (model ? '智己' + model : ''),
        productPoint:value.productPoint || asset?.productPoint || productPoint,
        interiorColor:value.interiorColor || asset?.interiorColor || '', exteriorColor:value.exteriorColor || asset?.exteriorColor || '',
      };
    };
    const key = group?.id || id();
    const library = new Map(data.assets.map(asset => [asset.id, asset]));
    const original = group ? data.assets.filter(asset => asset.groupId === key) : [];
    const draft = new Map();
    const detached = new Map();
    const urls = new Set();
    let picker = null;

    function addExisting(asset, parentId = '', order = 0) {
      const row = detached.get(asset.id) || {
        id:asset.id, name:asset.name, folder:asset.folder, description:asset.description || asset.content || '', content:asset.content || asset.description || '',
        scene:asset.scene || '', productAttributes:{ ...productAttributes(asset) },
        keywordsText:parseKeywords(asset.keywords?.length ? asset.keywords : asset.aiTags).join('、'), src:asset.src,
      };
      row.parentId = parentId;
      row.order = order;
      draft.set(row.id, row);
      detached.delete(row.id);
      return row;
    }
    const existingMains = original.filter(asset => !asset.parentId)
      .sort((a,b) => a.order - b.order || a.name.localeCompare(b.name, 'zh-CN'));
    const mainId = existingMains[0]?.id || '';
    const extraMainIds = new Set(existingMains.slice(1).map(asset => asset.id));
    original.forEach(asset => {
      let parentId = asset.parentId || '';
      if (!parentId && asset.id !== mainId) parentId = mainId;
      else if (extraMainIds.has(parentId)) parentId = mainId;
      addExisting(asset, parentId, asset.order || 0);
    });
    const initial = library.get(initialAssetId);
    if (!group && initial?.type === 'image' && !initial.groupId) addExisting(initial);

    const folder = group?.folder || initial?.folder || folderId;
    const title = group ? '编辑图片组' : '新建图片组';
    const el = modal(title, '<form><div class="im-group-edit-body">' +
      '<div class="im-group-edit-properties"><label><span class="im-group-required">图片组名称</span><input name="groupName" required maxlength="100" placeholder="输入图片组名称" value="' + esc(group?.name || '') + '"></label>' +
      folderField('所在目录', 'groupFolder') + '</div>' +
      '<div class="im-group-edit-heading"><h3 class="im-group-required">组内图片</h3><span data-count></span></div>' +
      '<div data-images></div><p class="im-group-edit-status" role="status"></p></div><div class="im-group-edit-bottom">' +
      footer('保存图片组') + '</div></form>', 'im-group-edit');
    const $ = selector => el.querySelector(selector);
    const form = $('form');
    const status = $('.im-group-edit-status');
    const body = $('.im-group-edit-body');
    const header = $('.im-lib-dhead');
    const folderPicker = attachFolderPicker(el, folder);
    const ordered = (a, b) => a.order - b.order || a.id.localeCompare(b.id);
    const rowsUnder = parentId => [...draft.values()].filter(row => row.parentId === parentId).sort(ordered);
    const selectId = (attr, value) => el.querySelector('[' + attr + '="' + CSS.escape(value) + '"]');
    const listId = 'im-group-image-list-' + id();
    let activeId = rowsUnder('')[0]?.id || draft.keys().next().value || '';

    function canSave() {
      const main = rowsUnder('')[0];
      const rows = [...draft.values()];
      return Boolean(form.elements.groupName.value.trim() && form.elements.groupFolder.value && main &&
        rows.length >= 2 && rows.every(row =>
          (row.id === main.id || row.parentId === main.id) && row.name.trim() && (row.content || row.description || '').trim()));
    }
    function updateSaveButton() {
      form.querySelector('[type=submit]').disabled = form.hasAttribute('aria-busy') || !canSave();
    }
    form.elements.groupFolder.addEventListener('change', updateSaveButton);

    function revealActiveImage() {
      const list = $('.im-group-image-tree');
      const button = selectId('data-image-id', activeId);
      if (!list?.clientHeight || !button) return;
      const item = button.getBoundingClientRect();
      const bounds = list.getBoundingClientRect();
      if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
      else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
    }
    function focusImageNavigation() {
      const toggle = $('[data-list-toggle]');
      const target = toggle?.offsetWidth ? toggle : selectId('data-image-id', activeId) || $('[data-upload-trigger]');
      target?.focus({preventScroll:true});
    }

    function navItem(row) {
      const role = row.parentId ? '子图' : '主图';
      const waitingForMain = row.parentId && !draft.has(row.parentId);
      return '<div class="im-group-nav-entry"><button type="button" data-image-id="' + esc(row.id) + '" class="im-group-nav-item' + (row.parentId ? ' is-child' : '') +
        '" aria-current="' + (activeId === row.id) + '" aria-label="' + (waitingForMain ? '待关联子图' : role) + ' ' + esc(row.name) + '">' +
        '<img src="' + esc(row.src) + '" alt=""><span><strong title="' + esc(row.name) + '">' + esc(row.name || '未命名图片') +
        '</strong></span></button><button type="button" class="im-group-nav-remove" data-remove="' + esc(row.id) + '" aria-label="移除' + role + ' ' + esc(row.name) + '" title="移除图片">' + icon('close',14) + '</button></div>';
    }
    function sourceActions(parentId = '') {
      return '<div class="im-group-source-actions" role="group" aria-label="' + (parentId ? '添加关联图片' : '添加组内图片') + '">' +
        (parentId ? '<button type="button" class="im-lib-btn" data-add-library="' + esc(parentId) + '">' + icon('plus',15) + '添加我的素材</button>' : '') +
        '<button type="button" class="im-lib-btn" data-upload-trigger>' + icon('upload',15) + '上传</button>' +
        '<input type="file" accept="image/*" multiple data-upload-images="' + esc(parentId) + '" hidden></div>';
    }

    function mainImagePrompt(waitingCount) {
      const hint = waitingCount
        ? '<p>' + waitingCount + ' 张子图将在添加主图后自动关联。</p>'
        : '';
      return '<section class="im-group-main-prompt' + (waitingCount ? ' has-children' : '') + '" aria-label="添加组内图片">' +
        '<div class="im-group-main-copy">' + icon('image',24) + '<div><h4>请上传主图及关联图片</h4>' + hint + '</div></div>' +
        sourceActions() + '</section>';
    }

    function renderImages() {
      updateSaveButton();
      status.classList.remove('is-error');
      const main = rowsUnder('')[0];
      const row = draft.get(activeId) || main || draft.values().next().value;
      activeId = row?.id || '';
      const attributes = productAttributes(row);
      const oldNavScroll = $('.im-group-image-tree')?.scrollTop || 0;
      const heading = $('.im-group-edit-heading');
      heading.querySelector('[data-count]').textContent = draft.size ? draft.size + ' 张' : '';
      heading.querySelector('.im-group-source-actions')?.remove();
      if (main) heading.insertAdjacentHTML('beforeend', sourceActions(main.id));

      const prompt = main ? '' : mainImagePrompt(draft.size);
      if (!row) {
        $('[data-images]').innerHTML = prompt;
        return;
      }
      const children = (main ? rowsUnder(main.id) : []).map(child => '<li>' + navItem(child) + '</li>').join('');
      const waiting = [...draft.values()].filter(child => child.parentId && !draft.has(child.parentId));
      const branches = (main ? '<li>' + navItem(main) + (children ? '<ul>' + children + '</ul>' : '') + '</li>' : '') +
        waiting.sort(ordered).map(child => '<li>' + navItem(child) + '</li>').join('');
      const mobileToggle = '<button type="button" class="im-group-nav-toggle" data-list-toggle aria-expanded="false" aria-controls="' + listId + '">' +
        icon('image',16) + '<span>切换图片</span><strong>' + esc(row.name || '未命名图片') + '</strong>' + icon('chevron',14) + '</button>';
      const detail = '<section class="im-group-inspector" data-row="' + esc(row.id) + '" aria-label="当前图片"><div class="im-group-image-detail">' +
        '<div class="im-group-preview-column"><div class="im-group-preview"><img src="' + esc(row.src) + '" alt="' + esc(row.name) + '"></div>' +
        (row.parentId ? '<button type="button" class="im-lib-btn" data-make-main>设为主图</button>' : '<span class="im-group-main-label">主图</span>') + '</div>' +
        '<div class="im-group-edit-fields"><label><span class="im-group-required">图片名称</span><input data-field="name" required value="' + esc(row.name) + '"></label>' +
        '<fieldset class="im-lib-product-fields"><legend>产品属性</legend><div>' +
          '<label>车系<input data-attribute="series" value="' + esc(attributes.series) + '"></label>' +
          '<label>产品点<input data-attribute="productPoint" value="' + esc(attributes.productPoint) + '"></label>' +
          '<label>车内色<input data-attribute="interiorColor" value="' + esc(attributes.interiorColor) + '"></label>' +
          '<label>车外色<input data-attribute="exteriorColor" value="' + esc(attributes.exteriorColor) + '"></label></div></fieldset>' +
        '<label>场景<input data-field="scene" value="' + esc(row.scene || '') + '"></label>' +
        '<label><span class="im-group-required">内容</span><textarea data-field="content" required rows="4" placeholder="填写图片内容">' + esc(row.content || row.description) + '</textarea></label>' +
        '<label>关键词<input data-field="keywordsText" value="' + esc(row.keywordsText || '') + '" placeholder="用顿号或逗号分隔"></label></div></div></section>';
      $('[data-images]').innerHTML = prompt + '<div class="im-group-workspace"><aside class="im-group-navigation">' + mobileToggle +
        '<ul id="' + listId + '" class="im-group-image-tree" aria-label="组内主图和子图">' + branches + '</ul></aside>' + detail + '</div>';
      $('.im-group-image-tree').scrollTop = oldNavScroll;
      revealActiveImage();
    }

    function folderPath(folderId) {
      const path = [];
      let folder = data.folders.find(entry => entry.id === folderId);
      while (folder) {
        path.unshift(folder.name);
        folder = data.folders.find(entry => entry.id === folder.parent);
      }
      return path.join(' / ');
    }
    function closePicker(restoreFocus = false) {
      if (!picker) return;
      const { host, instance, parentId, scrollTop } = picker;
      picker = null;
      instance.dispose();
      host.remove();
      header.hidden = false;
      form.hidden = false;
      el.setAttribute('aria-label', title);
      body.scrollTop = scrollTop;
      if (restoreFocus) {
        const target = selectId('data-add-library', parentId);
        target?.focus({preventScroll:true});
      }
    }
    function addImages(parentId, assetIds, files) {
      if (!parentId && rowsUnder('').length) {
        closePicker();
        status.textContent = '每个图片组只能添加一张主图';
        return;
      }
      const waiting = parentId ? [] : [...draft.values()].sort(ordered);
      const firstOrder = (rowsUnder(parentId).at(-1)?.order ?? -1) + 1;
      const added = [];
      for (const assetId of assetIds) {
        added.push(addExisting(library.get(assetId), parentId, firstOrder + added.length));
      }
      for (const file of files) {
        const url = URL.createObjectURL(file);
        urls.add(url);
        const row = { id:id(), parentId, order:firstOrder + added.length, name:file.name, folder, description:'', content:'', scene:'', productAttributes:{}, keywordsText:'', src:url, file };
        draft.set(row.id, row);
        added.push(row);
      }
      if (!parentId && added.length) {
        const [main, ...children] = added;
        main.order = 0;
        [...waiting, ...children].forEach((row, index) => {
          row.parentId = main.id;
          row.order = index;
        });
      }
      closePicker();
      if (!added.length) return;
      activeId = added[0].id;
      renderImages();
      $('[data-field="content"]').focus();
      status.textContent = parentId ? '已添加 ' + added.length + ' 张关联图片' :
        '已添加 1 张主图' + (added.length > 1 ? '和 ' + (added.length - 1) + ' 张关联图片' : '') +
        (waiting.length ? '，并重新关联 ' + waiting.length + ' 张子图' : '');
    }
    function openImagePicker(parentId) {
      const candidates = data.assets.filter(asset => asset.type === 'image' && !draft.has(asset.id) && (!asset.groupId || asset.groupId === key))
        .map(asset => ({ ...asset, ...detached.get(asset.id), path:folderPath(asset.folder) }));
      const host = document.createElement('div');
      const scrollTop = body.scrollTop;
      header.hidden = true;
      form.hidden = true;
      el.setAttribute('aria-label', '添加图片');
      el.append(host);
      const instance = window.IMLibraryImagePicker.open(host, {
        parent:draft.get(parentId) || null, groupName:form.elements.groupName.value.trim(),
        destinationPath:folderPath(form.elements.groupFolder.value), candidates, attachImageFilter, esc, icon,
        onCancel:() => closePicker(true), onApply:ids => addImages(parentId, ids, [])
      });
      picker = { parentId, host, instance, scrollTop };
    }
    function removeRow(rowId) {
      const row = draft.get(rowId);
      if (!row) return;
      draft.delete(row.id);
      if (row.file) { URL.revokeObjectURL(row.src); urls.delete(row.src); }
      else detached.set(row.id, row);
      if (activeId === rowId) activeId = row.parentId || '';
      renderImages();
      if (!row.parentId) $('[data-upload-trigger]').focus({preventScroll:true});
      else focusImageNavigation();
      status.textContent = row.parentId
        ? '已移出子图「' + row.name + '」'
        : '已移除主图「' + row.name + '」';
    }

    function promoteActiveImage() {
      const next = draft.get(activeId);
      if (!next?.parentId) return;
      const oldMain = rowsUnder('')[0];
      if (oldMain) oldMain.order = next.order;
      for (const image of draft.values()) image.parentId = image === next ? '' : next.id;
      next.order = 0;
      renderImages();
      focusImageNavigation();
      status.textContent = '已将「' + next.name + '」设为主图';
    }

    form.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-add-library')) openImagePicker(button.dataset.addLibrary);
      else if (button.hasAttribute('data-upload-trigger')) button.parentElement.querySelector('[data-upload-images]').click();
      else if (button.hasAttribute('data-make-main')) promoteActiveImage();
      else if (button.dataset.remove) removeRow(button.dataset.remove);
      else if (button.hasAttribute('data-list-toggle')) {
        const expanded = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(expanded));
        if (expanded) revealActiveImage();
      } else if (button.dataset.imageId) {
        activeId = button.dataset.imageId;
        renderImages();
        focusImageNavigation();
      }
    });
    form.addEventListener('change', event => {
      const input = event.target.closest('[data-upload-images]');
      if (!input) return;
      const files = [...input.files];
      input.value = '';
      if (!files.length) return;
      const images = files.filter(file => fileType(file) === 'image');
      if (images.length) addImages(input.dataset.uploadImages, [], images);
      if (images.length < files.length) {
        status.textContent = images.length ? status.textContent + '，已跳过非图片文件' : '请选择图片文件';
        status.classList.add('is-error');
      }
    });
    form.addEventListener('input', event => {
      const field = event.target;
      if (field.dataset.field) {
        const row = draft.get(activeId);
        row[field.dataset.field] = field.value;
        if (field.dataset.field === 'content') row.description = field.value;
        field.setCustomValidity('');
        if (field.dataset.field === 'name') {
          const name = field.value.trim() || '未命名图片';
          const nav = selectId('data-image-id', activeId);
          nav.setAttribute('aria-label', (row.parentId ? '子图 ' : '主图 ') + name);
          nav.querySelector('strong').textContent = name;
          nav.querySelector('strong').title = name;
          $('[data-list-toggle] strong').textContent = name;
        }
      } else if (field.dataset.attribute) {
        const row = draft.get(activeId);
        row.productAttributes ||= {};
        row.productAttributes[field.dataset.attribute] = field.value;
      } else if (field.name === 'groupName') field.setCustomValidity('');
      updateSaveButton();
    });
    el.addEventListener('cancel', event => { if (picker) { event.preventDefault(); picker.instance.back(); } });
    el.addEventListener('click', event => {
      if (!picker || event.target !== el) return;
      const bounds = el.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
        event.stopImmediatePropagation();
        picker.instance.back();
      }
    }, true);

    // The host can also discard its dialog directly during navigation.
    function dispose() { picker?.instance.dispose(); urls.forEach(url => URL.revokeObjectURL(url)); urls.clear(); observer.disconnect(); }
    const observer = new MutationObserver(() => { if (!el.isConnected) dispose(); });
    observer.observe(el.parentNode, { childList:true });
    el.addEventListener('close', dispose, {once:true});

    function requiredText(field, message) {
      const value = field.value.trim();
      if (!value) {
        field.setCustomValidity(message);
        field.reportValidity();
        throw new Error(message);
      }
      return value;
    }
    function ensure(condition, message) { if (!condition) throw new Error(message); }
    const changed = '图片组内容已变更，请重新打开后编辑';
    function checkOriginal(asset, stored) {
      const fields = ['type', 'folder', 'name', 'description', 'content', 'scene', 'productAttributes', 'keywords', 'aiTags', 'order', 'groupId', 'parentId'];
      ensure(stored && fields.every(field => {
        const left = asset[field] ?? '', right = stored[field] ?? '';
        return typeof left === 'object' || typeof right === 'object' ? JSON.stringify(left) === JSON.stringify(right) : left === right;
      }), changed);
    }
    onSave(el, async () => {
      const name = requiredText(form.elements.groupName, '请输入图片组名称');
      const targetFolder = folderPicker.requireSelection();
      const rows = [...draft.values()].map(row => {
        const name = row.name.trim(), content = (row.content || row.description || '').trim();
        if (!name || !content) {
          activeId = row.id;
          renderImages();
          requiredText($(name ? '[data-field="content"]' : '[data-field="name"]'), name ? '请填写图片内容' : '请输入图片名称');
        }
        return { ...row, name, content, description:content, scene:(row.scene || '').trim(),
          productAttributes:{ ...productAttributes(row) }, keywords:parseKeywords(row.keywordsText ?? row.keywords) };
      });
      ensure(rows.filter(row => !row.parentId).length === 1, '请添加一张主图');
      ensure(rows.some(row => row.parentId), '请至少添加一张关联图片');
      const mainIds = new Set(rows.filter(row => !row.parentId).map(row => row.id));
      ensure(rows.every(row => !row.parentId || mainIds.has(row.parentId)), '请先添加主图，再保存图片组');
      body.inert = true;
      try {
        await commit(({ dirs, files, groupRecords, groups, assets, blobs }) => {
          requireLeafFolder(dirs, targetFolder);
          const currentGroup = groupRecords.find(entry => entry.id === key);
          const current = new Map(files.map(asset => [asset.id, asset]));
          if (group) {
            ensure(currentGroup?.name === group.name && currentGroup.folder === group.folder, changed);
            ensure(files.filter(asset => asset.groupId === key).length === original.length, changed);
            original.forEach(asset => checkOriginal(asset, current.get(asset.id)));
          } else ensure(!currentGroup, changed);
          ensure(!groupRecords.some(entry => entry.id !== key && entry.name === name && entry.folder === targetFolder), '该目录下已有同名图片组');
          groups.put({ ...(currentGroup || { id:key, order:Date.now() }), name, folder:targetFolder });
          for (const row of detached.values()) {
            if (library.get(row.id).groupId !== key) continue;
            const content = (row.content || row.description || '').trim();
            const asset = { ...current.get(row.id), content, description:content, scene:(row.scene || '').trim(),
              productAttributes:{ ...productAttributes(row) }, keywords:parseKeywords(row.keywordsText ?? row.keywords) };
            delete asset.groupId;
            delete asset.parentId;
            assets.put(asset);
          }
          for (const row of rows) {
            let asset = current.get(row.id);
            if (row.file) {
              ensure(!asset, changed);
              asset = { id:row.id, type:'image', added:Date.now(), size:row.file.size };
              blobs.put(row.file, row.id);
            } else checkOriginal(library.get(row.id), asset);
            const record = { ...asset, groupId:key, folder:targetFolder, name:row.name, content:row.content, description:row.content,
              scene:row.scene, productAttributes:row.productAttributes, keywords:row.keywords, order:row.order };
            if (row.parentId) record.parentId = row.parentId;
            else delete record.parentId;
            assets.put(record);
          }
        });
      } finally { body.inert = false; }
    }, group ? '图片组已保存' : '图片组已创建', false, canSave);
    renderImages();
    form.elements.groupName.focus();
    return el;
  }

  window.IMLibraryGroupEditor = { open };
})();
