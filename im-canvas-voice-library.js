(() => {
  const voices = [
    ['清澈少年', '少年男声 · 中高音清透干净，表达自然亲切'],
    ['阳光运动系', '少年男声 · 明亮有力，节奏轻快'],
    ['羞涩学弟', '少年男声 · 柔和中高音，语气温和'],
    ['倔强少年', '青年男声 · 清亮有颗粒感，坚定有张力'],
    ['清冷学长', '青年男声 · 中音清冷，表达克制沉稳'],
    ['温润公子', '青年男声 · 圆润中音，温和书卷气'],
    ['知性女声', '成年女声 · 清晰自然，适合品牌讲述'],
    ['温柔主播', '成年女声 · 温柔有力量，适合产品介绍'],
    ['活力少女', '年轻女声 · 明快轻盈，适合生活方式内容']
  ];
  const audioUrl = new URL('assets/audio/dh-sample-voice.mp3', document.baseURI).href;
  let dialog, onConfirm, activeTab = 'library', query = '', selected = new Set(), page = 0;

  function createDialog() {
    dialog = document.createElement('dialog');
    dialog.className = 'im-voice-dialog';
    dialog.setAttribute('aria-label', '音色库');
    dialog.innerHTML = `<header><h2>音色</h2><button type="button" class="im-voice-close" aria-label="关闭音色库">×</button></header>
      <div class="im-voice-tools"><div class="im-voice-tabs"><button type="button" data-tab="library" aria-pressed="true">音色库</button><button type="button" data-tab="mine" aria-pressed="false">我的音色</button></div>
      <input type="search" aria-label="搜索音色" placeholder="搜索"></div>
      <div class="im-voice-list" role="listbox" aria-label="选择音色" aria-multiselectable="true"></div>
      <footer><span class="im-voice-hint">最多可选择 3 个音色</span><div><span class="im-voice-count">已选 0 个</span><button type="button" class="im-voice-confirm">确认</button></div></footer>`;
    document.body.append(dialog);
    dialog.onclose = () => { onConfirm = null; };
    dialog.querySelector('.im-voice-close').onclick = () => dialog.close();
    dialog.querySelector('input').oninput = event => { query = event.target.value.trim().toLowerCase(); page = 0; render(); };
    dialog.querySelectorAll('[data-tab]').forEach(button => button.onclick = () => {
      activeTab = button.dataset.tab;
      dialog.querySelectorAll('[data-tab]').forEach(tab => tab.setAttribute('aria-pressed', String(tab === button)));
      render();
    });
    dialog.querySelector('.im-voice-confirm').onclick = () => {
      if (selected.size && onConfirm) {
        const additions = [...selected].map(name => `音色：${name}（${voices.find(([label]) => label === name)?.[1] || '自定义音色'}）`).join('；');
        onConfirm(additions);
      }
      dialog.close();
    };
    render();
  }

  function render() {
    if (!dialog) return;
    const list = dialog.querySelector('.im-voice-list');
    const items = activeTab === 'library' ? voices.filter(([name, detail]) => `${name} ${detail}`.toLowerCase().includes(query)) : [];
    const pageSize = 6;
    const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
    page = Math.min(page, pageCount - 1);
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'im-voice-empty';
      empty.textContent = activeTab === 'mine' ? '还没有音色，快去音色生成入口生成自己的音色吧' : '没有找到匹配的音色';
      list.append(empty);
    } else {
      items.slice(page * pageSize, (page + 1) * pageSize).forEach(([name, detail], index) => {
        const card = document.createElement('article');
        card.className = 'im-voice-card' + (selected.has(name) ? ' selected' : '');
        card.setAttribute('role', 'option');
        card.setAttribute('aria-selected', String(selected.has(name)));
        card.tabIndex = 0;
        const avatar = document.createElement('span');
        avatar.className = 'im-voice-avatar';
        avatar.textContent = name.slice(0, 1);
        const copy = document.createElement('div');
        copy.className = 'im-voice-copy';
        const title = document.createElement('strong'); title.textContent = name;
        const description = document.createElement('small'); description.textContent = detail;
        copy.append(title, description);
        const preview = document.createElement('div'); preview.className = 'im-voice-preview';
        const play = document.createElement('button'); play.type = 'button'; play.setAttribute('aria-label', `试听${name}`); play.textContent = '▶';
        const wave = document.createElement('span'); wave.className = 'im-voice-wave';
        for (let barIndex = 0; barIndex < 48; barIndex++) {
          const bar = document.createElement('i');
          const level = (Math.sin((barIndex + 1) * (index + 2) * .31) + 1) * 25 + ((barIndex * 11 + index * 7) % 28) + 10;
          bar.style.height = `${Math.min(100, level)}%`;
          wave.append(bar);
        }
        const player = new Audio(audioUrl);
        play.onclick = event => {
          event.stopPropagation();
          document.querySelectorAll('.im-voice-preview audio').forEach(audio => { if (audio !== player) audio.pause(); });
          if (player.paused) { player.currentTime = 0; player.play().catch(() => {}); play.textContent = 'Ⅱ'; }
          else { player.pause(); play.textContent = '▶'; }
        };
        player.onended = () => { play.textContent = '▶'; };
        preview.append(play, wave, player);
        card.append(avatar, copy, preview);
        const toggleSelection = () => {
          if (selected.has(name)) selected.delete(name);
          else if (selected.size < 3) selected.add(name);
          render();
        };
        card.onclick = toggleSelection;
        card.onkeydown = event => {
          if ((event.key === 'Enter' || event.key === ' ') && event.target === card) {
            event.preventDefault();
            toggleSelection();
          }
        };
        list.append(card);
      });
    }
    dialog.querySelector('.im-voice-count').textContent = `已选 ${selected.size} 个`;
    let pager = dialog.querySelector('.im-voice-pager');
    if (!pager) { pager = document.createElement('nav'); pager.className = 'im-voice-pager'; dialog.querySelector('footer').before(pager); }
    pager.replaceChildren();
    if (pageCount > 1) {
      for (let index = 0; index < pageCount; index++) {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = String(index + 1); button.setAttribute('aria-current', String(index === page));
        button.onclick = () => { page = index; render(); };
        pager.append(button);
      }
    }
  }

  window.IMCanvasVoiceLibrary = {
    open(confirm) {
      if (!dialog) createDialog();
      onConfirm = confirm;
      activeTab = 'library';
      query = '';
      selected = new Set();
      page = 0;
      dialog.querySelector('input').value = '';
      dialog.querySelectorAll('[data-tab]').forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.tab === activeTab)));
      render();
      dialog.showModal();
    }
  };
})();
