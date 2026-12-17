// Choose existing images for the group without committing changes until confirmation.
(() => {
  'use strict';

  function open(host, { parent, groupName, destinationPath, candidates, attachImageFilter, esc, icon, onCancel, onApply }) {
    const checked = new Set();
    let visible = candidates;
    const assets = new Map(candidates.map(item => [item.id, item]));
    const folderName = destinationPath.split(' / ').at(-1);
    const context = [groupName, folderName].filter(Boolean).join(' · ');
    const bulkButton = '<button type="button" class="im-pick-bulk" data-toggle-all>全选</button>';

    host.classList.add('im-lib-image-picker');
    host.innerHTML = '<header class="im-pick-header"><button type="button" class="im-pick-back" data-back aria-label="返回图片组编辑">' + icon('chevron',18) + '</button>' +
      '<div class="im-pick-title"><h2 tabindex="-1">添加图片</h2>' + (context ? '<p>' + esc(context) + '</p>' : '') + '</div></header>' +
      (parent ? '<div class="im-pick-parent"><img alt="" src="' + esc(parent.src) + '"><div><small>关联主图</small><strong>' + esc(parent.name) + '</strong></div></div>' : '') +
      '<div class="im-pick-tools"><div data-folder-filter></div></div>' +
      '<div class="im-pick-body"><div class="im-pick-list-tools">' + bulkButton + '</div><div class="im-pick-grid" data-grid></div></div>' +
      '<footer class="im-pick-footer"><p class="im-pick-destination" data-folder-note hidden>跨目录图片保存后将归入「' + esc(folderName) + '」</p>' +
      '<div class="im-pick-selection"><span data-summary aria-live="polite"></span>' + bulkButton + '</div><button type="button" class="im-lib-btn" data-back>取消</button>' +
      '<button type="button" class="im-lib-btn primary" data-apply>确认添加</button></footer>';

    const $ = selector => host.querySelector(selector);
    const grid = $('[data-grid]');
    function card(item) {
      const name = esc(item.name);
      return '<div class="im-pick-card"><label><span class="im-pick-photo"><img alt="" loading="lazy" src="' + esc(item.src) + '"></span>' +
        '<span class="im-pick-caption"><strong title="' + name + '">' + name + '</strong>' +
        (item.description ? '<span class="im-pick-copy">' + esc(item.description) + '</span>' : '') +
        (item.path ? '<small title="' + esc(item.path) + '">' + icon('folder',12) + '<span>' + esc(item.path.split(' / ').slice(-2).join(' / ')) + '</span></small>' : '') +
        '</span><input type="checkbox" data-pick="' + esc(item.id) + '" aria-label="' + name + '"' +
        (checked.has(item.id) ? ' checked' : '') + '></label></div>';
    }
    function allVisibleChecked() {
      return visible.length > 0 && visible.every(item => checked.has(item.id));
    }
    function updateSelection() {
      const all = allVisibleChecked();
      for (const button of host.querySelectorAll('[data-toggle-all]')) {
        button.textContent = all ? '取消全选' : '全选';
        button.disabled = !visible.length;
      }
      $('[data-summary]').textContent = '已选 ' + checked.size + ' 张';
      $('[data-apply]').disabled = !checked.size;
      $('[data-folder-note]').hidden = !destinationPath || ![...checked].some(id => assets.get(id).path !== destinationPath);
    }
    function renderGrid(folders) {
      visible = folders ? candidates.filter(item => folders.has(item.folder)) : candidates;
      const message = folders ? '此目录暂无可选图片' : '暂无可选图片';
      grid.innerHTML = visible.map(card).join('') || '<div class="im-pick-empty">' + icon('image',28) + '<strong>' + message + '</strong></div>';
      $('.im-pick-body').scrollTop = 0;
      updateSelection();
    }
    const filter = attachImageFilter(host, renderGrid);
    host.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-back')) onCancel();
      else if (button.hasAttribute('data-apply')) onApply([...checked]);
      else if (button.hasAttribute('data-toggle-all')) {
        const clear = allVisibleChecked();
        for (const item of visible) {
          if (clear) checked.delete(item.id);
          else checked.add(item.id);
        }
        for (const input of grid.querySelectorAll('[data-pick]')) input.checked = !clear;
        updateSelection();
      }
    });
    grid.addEventListener('change', event => {
      const input = event.target.closest('[data-pick]');
      if (!input) return;
      if (input.checked) checked.add(input.dataset.pick);
      else checked.delete(input.dataset.pick);
      updateSelection();
    });
    renderGrid(null);
    $('.im-pick-title h2').focus({preventScroll:true});
    return {
      back() {
        if ($('.im-target-trigger').getAttribute('aria-expanded') === 'true') filter.dispose(true);
        else onCancel();
      },
      dispose() { filter.dispose(); }
    };
  }
  window.IMLibraryImagePicker = {open};
})();
