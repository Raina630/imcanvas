(() => {
  'use strict';

  const visibleTagCount = 7;
  const visibleCategoryCount = 5;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(className, label) {
    const node = element('button', className, label);
    node.type = 'button';
    return node;
  }

  function icon(name) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    node.setAttribute('class', 'im-icon');
    node.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(node.namespaceURI, 'use');
    use.setAttribute('href', '#ic-' + name);
    node.append(use);
    return node;
  }

  function designIcon(name) {
    const image = element('img');
    image.alt = '';
    image.src = 'assets/workspace/' + name + '.svg';
    return image;
  }

  function cardFor(item, open, toast) {
    const card = element('article', 'im-prompt-card');
    const openButton = button('im-prompt-card-open');
    openButton.setAttribute('aria-label', '查看提示词 · ' + item.title);
    openButton.setAttribute('aria-haspopup', 'dialog');
    openButton.onclick = () => open(item);
    const cover = element('span', 'im-prompt-cover');
    cover.append(icon('image'));
    const image = element('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    if (item.position) image.style.objectPosition = item.position;
    image.onerror = () => image.remove();
    if (item.image) {
      image.src = item.image;
      cover.append(image);
    }

    const info = element('span', 'im-prompt-card-info');
    const title = element('strong', 'im-prompt-card-title', item.title);
    const excerpt = element('span', 'im-prompt-excerpt', item.excerpt || item.text);
    const tags = element('span', 'im-prompt-card-tags');
    for (const tag of item.tags.slice(0, 2)) tags.append(element('span', '', tag));
    info.append(title, excerpt, tags);
    openButton.append(cover, info);

    const copy = button('im-prompt-quick-copy');
    copy.append(designIcon('prompt-copy'));
    copy.title = '复制提示词';
    copy.setAttribute('aria-label', '复制提示词 · ' + item.title);
    copy.onclick = async () => {
      try {
        await IMPromptDetail.copy(item.text);
        toast('提示词已复制');
      } catch {
        open(item);
        toast('请选择提示词正文后复制');
      }
    };
    card.append(openButton, copy);
    return card;
  }

  function render(container, options) {
    const items = globalThis.IMPromptCatalog.filter(item => item.libraryVisible !== false);
    const categories = globalThis.IMPromptFilters.collections;
    const filterTags = globalThis.IMPromptFilters.tags;
    let category = '';
    let categoryExpanded = false;
    let tagsExpanded = false;
    const selectedTags = new Set();
    const page = element('section', 'im-library im-prompt-library');
    page.setAttribute('aria-labelledby', 'im-prompt-library-heading');
    page.innerHTML = `
      <header class="im-lib-heading im-prompt-heading">
        <h1 id="im-prompt-library-heading">提示词库</h1>
        <label class="im-lib-search im-prompt-search"><img src="assets/workspace/c8274.svg" alt=""><input type="search" aria-label="搜索提示词" placeholder="标题、正文或标签"></label>
      </header>
      <section class="im-prompt-filters" aria-label="筛选提示词">
        <div class="im-prompt-toolbar">
          <span class="im-prompt-field-label">合集</span>
          <div class="im-prompt-categories" role="group" aria-label="合集"></div>
        </div>
        <div class="im-prompt-tag-row"><span class="im-prompt-field-label">标签</span><div id="im-prompt-tags" role="group" aria-label="标签，可多选"></div></div>
      </section>
      <div class="im-prompt-results"><span role="status" aria-live="polite"></span><button type="button" class="im-prompt-reset" hidden>清除筛选</button></div>
      <div class="im-prompt-grid"></div>
      <div class="im-prompt-empty" hidden><strong>没有匹配的提示词</strong><p>试试其他关键词，或清除当前筛选。</p></div>`;
    const categoryRow = page.querySelector('.im-prompt-categories');
    const tagRow = page.querySelector('#im-prompt-tags');
    const search = page.querySelector('input');
    const grid = page.querySelector('.im-prompt-grid');
    const result = page.querySelector('[role=status]');
    const reset = page.querySelector('.im-prompt-reset');


    function open(item) {
      globalThis.IMPromptDetail.open(page, item, options);
    }

    function inCategory(item) {
      return !category || item.collections.includes(category);
    }

    function updateResults() {
      const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const filtered = items.filter(item => {
        if (!inCategory(item) || ![...selectedTags].every(tag => item.filterTags.includes(tag))) return false;
        const labels = filterTags.filter(tag => item.filterTags.includes(tag.id)).map(tag => tag.label);
        const content = [item.title, item.text, item.category, ...item.tags, ...labels].join(' ').toLowerCase();
        return terms.every(term => content.includes(term));
      });
      const active = Boolean(category || terms.length || selectedTags.size);
      reset.hidden = !active;
      result.textContent = active ? '找到 ' + filtered.length + ' 条提示词' : '提示词列表';
      grid.replaceChildren(...filtered.map(item => cardFor(item, open, options.toast)));
      grid.hidden = filtered.length === 0;
      page.querySelector('.im-prompt-empty').hidden = filtered.length > 0;
    }

    // Keep the active control in keyboard focus when its set of options changes.
    function replaceControls(row, controls) {
      const focused = row.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
      row.replaceChildren(...controls);
      if (focused !== undefined) controls.find(node => node.dataset.key === focused)?.focus({ preventScroll: true });
    }

    function choice(label, value, selected, choose) {
      const control = button('im-prompt-choice', label);
      control.dataset.key = value;
      control.setAttribute('aria-pressed', String(selected));
      control.onclick = choose;
      return control;
    }

    function disclosure(label, expanded, toggle) {
      const control = button('im-prompt-expand', label);
      control.dataset.key = 'expand';
      control.setAttribute('aria-expanded', String(expanded));
      const glyph = element('span','im-prompt-chevron');
      glyph.append(designIcon('prompt-filter-chevron'));
      control.append(glyph);
      control.onclick = toggle;
      return control;
    }

    function updateCategories() {
      const values = categories.filter((value, index) => categoryExpanded || index < visibleCategoryCount || value.id === category);
      const controls = [{id:'',label:'全部'}, ...values].map(({id:value,label}) => choice(label, value, value === category, () => {
        if (category === value) return;
        category = value;
        selectedTags.clear();
        tagsExpanded = false;
        updateCategories();
        updateTags();
        updateResults();
      }));
      if (categories.length > visibleCategoryCount) controls.push(disclosure(categoryExpanded ? '折叠收起' : '更多合集', categoryExpanded, () => {
        categoryExpanded = !categoryExpanded;
        updateCategories();
      }));
      replaceControls(categoryRow, controls);
    }

    function updateTags() {
      const allTags = filterTags;
      const shown = allTags.filter((tag, index) => tagsExpanded || index < visibleTagCount || selectedTags.has(tag.id));
      const controls = [{id:'',label:'全部'}, ...shown].map(({id:value,label}) => choice(label, value, value ? selectedTags.has(value) : !selectedTags.size, () => {
        if (!value) selectedTags.clear();
        else if (selectedTags.has(value)) selectedTags.delete(value);
        else selectedTags.add(value);
        updateTags();
        updateResults();
      }));
      if (allTags.length > visibleTagCount && (tagsExpanded || shown.length < allTags.length)) {
        controls.push(disclosure(tagsExpanded ? '折叠收起' : '更多标签', tagsExpanded, () => {
          tagsExpanded = !tagsExpanded;
          updateTags();
        }));
      }
      replaceControls(tagRow, controls);
    }

    reset.onclick = () => {
      category = '';
      selectedTags.clear();
      tagsExpanded = false;
      categoryExpanded = false;
      search.value = '';
      updateCategories();
      updateTags();
      updateResults();
      search.focus();
    };
    search.addEventListener('input', updateResults);
    updateCategories();
    updateTags();
    updateResults();
    container.append(page);
  }

  window.IMPromptLibrary = Object.freeze({ render });
})();
