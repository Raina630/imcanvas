(() => {
  'use strict';

  const formats = {
    png: { label: 'PNG · 透明无损', mime: 'image/png', hint: 'PNG 无损，保留透明。' },
    jpg: { label: 'JPG · 高质量', mime: 'image/jpeg', hint: 'JPG 高质量，透明区域填充为白色。' },
    webp: { label: 'WebP · 轻量', mime: 'image/webp', hint: 'WebP 压缩，保留透明。' },
  };
  const fonts = {
    narrow: { label: '重黑窄体', family: 'Impact, Haettenschweiler, "Arial Narrow", sans-serif', weight: 900 },
    sans: { label: '现代黑体', family: '"PingFang SC", "Microsoft YaHei", sans-serif', weight: 700 },
    serif: { label: '经典衬线', family: 'Georgia, "Songti SC", "SimSun", serif', weight: 700 },
    mono: { label: '等宽字体', family: 'Menlo, Consolas, monospace', weight: 700 },
  };
  const effects = { gradient: false, stroke: false, shadow: false, glow: false, plate: false, doubleStroke: false };
  const styles = {
    '素白': { color: '#ffffff' },
    '金渐变': { color: '#ffdd79', gradient: true, shadow: true },
    '霓虹粉': { color: '#ff71c9', glow: true },
    '赛博青': { color: '#75ffeb', glow: true, stroke: true },
    '血色': { color: '#ff4354', stroke: true, shadow: true },
    '白字胶囊': { color: '#ffffff', plate: true },
    '电影双描边': { color: '#ffffff', stroke: true, doubleStroke: true },
  };
  let account;
  let draft;

  function newDraft() {
    return {
      images: [], page: 1, prefix: 'EP', start: 1, count: 1, pad: 2, numbering: true,
      title: '', titleSize: 5, titleColor: '#ffffff', titleX: 50, titleY: 88,
      font: 'narrow', size: 11, spacing: 0, preset: '素白', format: 'png',
      anchor: 0, margin: 6, offsetX: 0, offsetY: 0,
      ...effects, ...styles['素白'],
    };
  }

  function numberLabel(state, page) {
    return state.prefix + String(state.start + page - 1).padStart(state.pad, '0');
  }

  function placeNumber(ctx, state, runs, width, size, scale) {
    // Anchor the visible glyphs, including their spacing, outline and optional backing.
    const stroke = !state.stroke ? 0 : size * (state.doubleStroke ? .075 : .035);
    const blur = size * (state.glow ? .22 : state.shadow ? .09 : 0);
    const shadowY = state.shadow ? size * .06 : 0;
    const bleed = stroke + blur * 1.5;
    let left = Math.min(...runs.map(run => run.x - run.metrics.actualBoundingBoxLeft)) - bleed;
    let right = Math.max(...runs.map(run => run.x + run.metrics.actualBoundingBoxRight)) + bleed;
    let top = -Math.max(...runs.map(run => run.metrics.actualBoundingBoxAscent)) - bleed + shadowY;
    let bottom = Math.max(...runs.map(run => run.metrics.actualBoundingBoxDescent)) + bleed + shadowY;
    if (state.plate) {
      left = Math.min(left, -size * .34);
      right = Math.max(right, width + size * .34);
      top = Math.min(top, -size * .94);
      bottom = Math.max(bottom, size * .28);
    }
    const { width: w, height: h } = ctx.canvas;
    const margin = state.margin / 100;
    const fit = Math.min(1, w * (1 - margin * 2) / (right - left), h * (1 - margin * 2) / (bottom - top));
    function position(length, start, end, side, offset) {
      const available = length - (end - start) * fit;
      const inset = length * margin;
      const edge = side === 0 ? inset : side === 1 ? available / 2 : available - inset;
      return Math.max(0, Math.min(available, edge + offset * scale)) - start * fit;
    }
    ctx.translate(position(w, left, right, state.anchor % 3, state.offsetX),
      position(h, top, bottom, Math.floor(state.anchor / 3), state.offsetY));
    ctx.scale(fit, fit);
    // Canvas shadow dimensions are independent of the current transform.
    if (blur) {
      ctx.shadowColor = state.glow ? state.color : '#000b';
      ctx.shadowBlur = blur * fit;
      ctx.shadowOffsetY = shadowY * fit;
    }
  }

  function drawText(ctx, text, color, size, state, styled, scale) {
    if (!text || size <= 0) return;
    ctx.save();
    const font = fonts[state.font];
    ctx.font = font.weight + ' ' + size + 'px ' + font.family;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    const spacing = styled ? size * state.spacing / 100 : 0;
    let width = 0;
    const runs = (spacing ? Array.from(text) : [text]).map((part, index) => {
      const metrics = ctx.measureText(part);
      const x = width + (index ? spacing : 0);
      width = x + metrics.width;
      return { part, metrics, x };
    });
    if (styled) placeNumber(ctx, state, runs, width, size, scale);
    else ctx.translate(ctx.canvas.width * state.titleX / 100 - width / 2, ctx.canvas.height * state.titleY / 100);
    const paint = method => runs.forEach(run => ctx[method](run.part, run.x, 0));
    if (styled && state.plate) {
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#111111cc';
      ctx.beginPath();
      ctx.roundRect(-size * .34, -size * .94, width + size * .68, size * 1.22, size * .5);
      ctx.fill();
      ctx.restore();
    }
    if (styled && state.stroke) {
      if (state.doubleStroke) {
        ctx.strokeStyle = '#e6b963';
        ctx.lineWidth = size * .15;
        paint('strokeText');
      }
      ctx.strokeStyle = '#242128';
      ctx.lineWidth = size * .07;
      paint('strokeText');
    }
    if (styled && state.gradient) {
      const fill = ctx.createLinearGradient(0, -size, 0, 0);
      fill.addColorStop(0, '#fff9da');
      fill.addColorStop(.45, color);
      fill.addColorStop(1, '#a15f23');
      ctx.fillStyle = fill;
    } else ctx.fillStyle = color;
    paint('fillText');
    ctx.restore();
  }

  function paintCover(canvas, state, page, limit = Infinity) {
    const background = state.images[(page - 1) % state.images.length].image;
    const scale = Math.min(1, limit / Math.max(background.naturalWidth, background.naturalHeight));
    const w = Math.max(1, Math.round(background.naturalWidth * scale));
    const h = Math.max(1, Math.round(background.naturalHeight * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (state.format === 'jpg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(background, 0, 0, w, h);
    const unit = Math.min(w, h) / 100;
    if (state.numbering) drawText(ctx, numberLabel(state, page), state.color, state.size * unit, state, true, scale);
    drawText(ctx, state.title, state.titleColor, state.titleSize * unit, state, false, scale);
  }

  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    return value;
  });

  // Images are already compressed. Store the encoded blobs unchanged in a UTF-8 ZIP.
  async function addToZip(zip, name, blob) {
    const filename = new TextEncoder().encode(name);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    const local = new Uint8Array(30 + filename.length);
    const directory = new Uint8Array(46 + filename.length);
    const now = new Date();
    const stamp = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const [data, central] of [[local, false], [directory, true]]) {
      const header = new DataView(data.buffer);
      const base = central ? 6 : 4;
      header.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
      if (central) { header.setUint16(4, 20, true); header.setUint32(42, zip.offset, true); }
      header.setUint16(base, 20, true);
      header.setUint16(base + 2, 0x0800, true);
      header.setUint16(base + 6, stamp, true);
      header.setUint16(base + 8, day, true);
      header.setUint32(base + 10, (crc ^ 0xffffffff) >>> 0, true);
      header.setUint32(base + 14, blob.size, true);
      header.setUint32(base + 18, blob.size, true);
      header.setUint16(base + 22, filename.length, true);
      data.set(filename, central ? 46 : 30);
    }
    zip.offset += local.length + blob.size;
    zip.directorySize += directory.length;
    if (zip.offset + zip.directorySize > 0xffffffff) throw new Error('文件包超过 ZIP 大小限制，请减少导出数量。');
    zip.files.push(local, blob);
    zip.directory.push(directory);
  }

  function finishZip(zip) {
    const end = new Uint8Array(22);
    const header = new DataView(end.buffer);
    header.setUint32(0, 0x06054b50, true);
    header.setUint16(8, zip.directory.length, true);
    header.setUint16(10, zip.directory.length, true);
    header.setUint32(12, zip.directorySize, true);
    header.setUint32(16, zip.offset, true);
    return new Blob([...zip.files, ...zip.directory, end], { type: 'application/zip' });
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  const icon = name => '<svg class="im-icon" aria-hidden="true"><use href="#ic-' + name + '"/></svg>';
  function range(key, label, min, max, colorKey) {
    const color = colorKey ? '<input type="color" data-field="' + colorKey + '" aria-label="标题颜色">' : '';
    return '<div class="cover-range"><label for="cover-' + key + '">' + label + '</label><input type="range" class="icf-range" id="cover-' + key + '" data-field="' + key + '" min="' + min + '" max="' + max + '"><output for="cover-' + key + '" data-readout="' + key + '"></output>' + color + '</div>';
  }
  const option = ([key, item]) => '<option value="' + key + '">' + item.label + '</option>';
  const sliderUnit = { spacing: '%', size: '%', titleSize: '%', margin: '%', offsetX: '', offsetY: '', titleX: '%', titleY: '%' };
  const anchors = ['左上', '上中', '右上', '左中', '居中', '右中', '左下', '下中', '右下'];
  function markup() {
    return `
      <div class="im-creation-form-host cover-settings icf-panel">
        <section class="icf-section">
          <p class="icf-note cover-intro">上传背景 → 排版与编号 → 预览导出</p>
          <h2 class="icf-heading"><span aria-hidden="true">1</span>背景图</h2>
          <button type="button" class="icf-add cover-upload" data-action="upload">
            <strong>${icon('image')}<span>点击或拖入背景图</span></strong><small>可一次选多张 · 支持 JPG / PNG / WEBP</small>
          </button>
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-input="files" aria-label="选择背景图">
          <div class="cover-backgrounds" data-ui="backgrounds" hidden></div>
          <p class="icf-note" data-ui="image-note"></p>
          <p class="icf-note">切换工作台后保留本次素材，刷新或关闭页面会清空。</p>
        </section>
        <section class="icf-section">
          <div class="icf-heading"><h2><span aria-hidden="true">2</span>EP 编号</h2>
            <label class="canvas-pref-switch-row cover-switch">叠加集号<input type="checkbox" data-field="numbering" role="switch"></label>
          </div>
          <div class="cover-pair">
            <label>前缀<input data-field="prefix" type="text" maxlength="40"></label><label>起始<input data-field="start" type="number" min="0" max="99999999"></label>
            <label>数量<input data-field="count" type="number" min="1" max="65535"></label><label>补零<select class="canvas-select-trigger" data-field="pad">${[0,1,2,3,4].map(n => '<option>' + n + '</option>').join('')}</select></label>
          </div>
          <p class="icf-note cover-number-note" data-ui="number-note"></p>
          <p class="icf-note">仅转换图片格式时可关闭集号。透明 PNG / WebP 可作底图。</p>
        </section>
        <section class="icf-section">
          <h2 class="icf-heading">可选标题</h2>
          <input type="text" data-field="title" aria-label="可选标题" placeholder="输入剧名或封面标题（选填）">
          ${range('titleSize', '字号', 1, 20, 'titleColor')}${range('titleX', '中心 X', 0, 100)}${range('titleY', '基线 Y', 0, 100)}
          <p class="icf-note">标题居中，沿用所选字体。位置按图片宽高百分比计算。</p>
        </section>
        <section class="icf-section">
          <h2 class="icf-heading"><span aria-hidden="true">3</span>文字样式</h2>
          <div class="cover-presets" role="group" aria-label="集号文字样式">${Object.keys(styles).map(label => '<button class="icf-option" data-preset="' + label + '"><i aria-hidden="true" style="background:' + styles[label].color + '"></i>' + label + '</button>').join('')}</div>
          <label class="cover-field">字体<select class="canvas-select-trigger" data-field="font">${Object.entries(fonts).map(option).join('')}</select></label>
          ${range('size', '字号', 2, 38)}
          <div class="cover-ink"><label>字色<input type="color" data-field="color"></label>${range('spacing', '字距', -5, 30)}</div>
          <details class="cover-effects"><summary>文字效果 · 渐变 / 描边 / 阴影 / 辉光 / 底板</summary><div>
            ${Object.entries({gradient:'渐变',stroke:'描边',shadow:'阴影',glow:'辉光',plate:'底板'}).map(([key,label]) => '<label><input type="checkbox" data-field="' + key + '">' + label + '</label>').join('')}
          </div></details>
        </section>
        <section class="icf-section">
          <h2 class="icf-heading"><span aria-hidden="true">4</span>位置</h2>
          <div class="cover-position">
            <div class="cover-anchors" role="radiogroup" aria-label="集号位置">
              ${anchors.map((label, index) => '<input type="radio" name="cover-anchor" data-field="anchor" value="' + index + '" aria-label="' + label + '" title="' + label + '">').join('')}
            </div>
            <div>
              ${range('margin', '边距', 0, 25)}
              ${range('offsetX', '微调X', -100, 100)}
              ${range('offsetY', '微调Y', -100, 100)}
            </div>
          </div>
        </section>
      </div>
      <section class="creation-result cover-preview">
        <header class="creation-result-head cover-preview-head">
          <h2>预览与导出</h2>
          <label>格式<select class="canvas-select-trigger" data-field="format">${Object.entries(formats).map(option).join('')}</select></label>
        </header>
        <div class="creation-stage cover-stage">
          <div class="creation-blank cover-empty" data-ui="empty">
            <span class="creation-blank-mark">${icon('layers')}</span>
            <h3>上传背景图后这里显示封面预览</h3>
            <p>左侧上传 → 调样式与位置 → 导出</p>
          </div>
          <canvas hidden aria-label="当前封面预览" data-ui="canvas"></canvas>
          <div class="cover-pages">
            <label>第<input type="number" min="1" data-field="page" aria-label="预览页码">张</label>
            <button class="im-neutral" data-action="overview">${icon('grid')}批量总览</button>
          </div>
        </div>
        <footer class="icf-footer cover-export">
          <div class="cover-export-info">
            <p class="icf-note" data-ui="format-note"></p>
            <div data-ui="progress" class="cover-progress" role="status" hidden></div>
          </div>
          <button class="im-neutral" data-action="single"></button>
          <button class="im-primary" data-action="zip">${icon('layers')}全部打包 ZIP</button>
        </footer>
      </section>
      <dialog class="im-dialog cover-dialog" aria-labelledby="cover-overview-title">
        <header class="im-dialog-heading"><h2 id="cover-overview-title">批量总览</h2><button class="im-icon-btn" aria-label="关闭批量总览" data-action="close">${icon('x')}</button></header>
        <div class="cover-grid im-dialog-body"></div>
        <footer class="im-dialog-footer"><button class="im-neutral" data-action="prev">上一组</button><span data-ui="group"></span><button class="im-neutral" data-action="next">下一组</button></footer>
      </dialog>`;
  }

  function render(content, { toast }) {
    const scope = window.IMCanvasProjectFiles?.projectListKey();
    if (!draft || account !== scope) {
      draft?.images.forEach(item => URL.revokeObjectURL(item.url));
      account = scope;
      draft = newDraft();
    }
    const state = draft;
    const root = document.createElement('div');
    root.className = 'im-creation-studio cover-studio';
    root.innerHTML = markup();
    IMCreationStudio.studioHeader(root, '封面批量', 'layers', [
      ['form', '排版设置', root.querySelector('.cover-settings')],
      ['result', '预览与导出', root.querySelector('.cover-preview')]
    ]);
    content.classList.add('im-creation-content');
    content.append(root);
    const controls = [...root.querySelectorAll('[data-field]')];
    const fields = Object.fromEntries(controls.filter(node => node.type !== 'radio').map(node => [node.dataset.field, node]));
    const ui = Object.fromEntries([...root.querySelectorAll('[data-ui]')].map(node => [node.dataset.ui, node]));
    const action = name => root.querySelector('[data-action="' + name + '"]');
    const picker = root.querySelector('[data-input="files"]');
    const upload = action('upload');
    const dialog = root.querySelector('dialog');
    let group = 0;
    let active = true;
    let reading = false;
    let exporting = false;
    let frame;
    const maxGroup = () => Math.ceil(state.count / 12) - 1;

    function syncFields() {
      controls.forEach(field => {
        const key = field.dataset.field;
        if (field.type === 'radio') field.checked = Number(field.value) === state[key];
        else if (field.type === 'checkbox') field.checked = state[key];
        else field.value = state[key];
      });
    }
    function refresh() {
      const hasImages = state.images.length > 0;
      state.page = Math.max(1, Math.min(state.count, state.page));
      fields.page.max = state.count;
      if (document.activeElement !== fields.page) fields.page.value = state.page;
      ui.empty.hidden = hasImages;
      ui.canvas.hidden = !hasImages;
      ui['format-note'].textContent = formats[state.format].hint + '按背景原始尺寸导出，全部在本机处理。';
      ui['image-note'].textContent = (hasImages ? '已添加 ' + state.images.length + ' 张背景。' : '未上传背景。') + '单张背景供所有封面共用，多张按顺序循环使用。';
      const first = numberLabel(state, 1);
      const series = state.count === 1 ? first : first + ' – ' + numberLabel(state, state.count);
      ui['number-note'].textContent = '将生成 ' + state.count + ' 张' + (state.numbering ? '：' + series : '封面');
      action('single').textContent = '导出当前 ' + state.format.toUpperCase();
      action('single').disabled = action('zip').disabled = !hasImages || exporting || reading;
      action('overview').disabled = fields.page.disabled = !hasImages;
      fields.start.disabled = fields.prefix.disabled = fields.pad.disabled = !state.numbering;
      upload.disabled = reading;
      upload.querySelector('strong span').textContent = reading ? '正在读取背景图…' : '点击或拖入背景图';
      root.querySelectorAll('[data-readout]').forEach(node => {
        const key = node.dataset.readout;
        IMCreationForm.syncRange(fields[key], state[key]);
        node.value = state[key] + sliderUnit[key];
        fields[key].setAttribute('aria-valuetext', node.value + (sliderUnit[key] ? '' : ' 像素'));
      });
      root.querySelectorAll('[data-preset]').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.preset === state.preset)));
      cancelAnimationFrame(frame);
      if (hasImages) frame = requestAnimationFrame(() => paintCover(ui.canvas, state, state.page, 1440));
    }

    function thumbnails() {
      ui.backgrounds.replaceChildren();
      ui.backgrounds.hidden = !state.images.length;
      state.images.forEach((item, index) => {
        const thumb = document.createElement('div');
        const image = document.createElement('img');
        image.src = item.url;
        image.alt = item.name;
        image.title = item.name;
        const remove = document.createElement('button');
        remove.dataset.remove = index;
        remove.className = 'icf-remove';
        remove.innerHTML = icon('x');
        remove.setAttribute('aria-label', '移除背景图 ' + item.name);
        thumb.append(image, remove);
        ui.backgrounds.append(thumb);
      });
    }

    async function addFiles(files) {
      if (reading || !files.length) return;
      reading = true;
      refresh();
      const valid = [];
      let failed = 0;
      for (const file of files) {
        if (!active) break;
        if (!/^image\/(jpeg|png|webp)$/i.test(file.type) && (file.type || !/\.(jpe?g|png|webp)$/i.test(file.name))) { failed++; continue; }
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        try {
          await image.decode();
          valid.push({ url, image, name: file.name });
        } catch { URL.revokeObjectURL(url); failed++; }
      }
      if (!active) { valid.forEach(item => URL.revokeObjectURL(item.url)); return; }
      state.images.push(...valid);
      if (valid.length && state.images.length > 1) state.count = state.images.length;
      reading = false;
      fields.count.value = state.count;
      thumbnails();
      refresh();
      if (failed) toast(failed + ' 个文件无法读取，请选择 JPG、PNG 或 WebP 图片。');
    }

    function overview() {
      const grid = root.querySelector('.cover-grid');
      grid.replaceChildren();
      const first = group * 12 + 1;
      for (let page = first; page <= Math.min(state.count, first + 11); page++) {
        const button = document.createElement('button');
        button.dataset.page = page;
        button.setAttribute('aria-pressed', String(page === state.page));
        const canvas = document.createElement('canvas');
        paintCover(canvas, state, page, 256);
        const text = document.createElement('span');
        text.textContent = state.numbering ? numberLabel(state, page) : '第 ' + page + ' 张';
        button.append(canvas, text);
        grid.append(button);
      }
      action('prev').disabled = group === 0;
      action('next').disabled = group >= maxGroup();
      ui.group.textContent = (group + 1) + ' / ' + (maxGroup() + 1) + ' 组';
    }

    async function exportCovers(batch) {
      if (exporting || !state.images.length) return;
      const snapshot = { ...state, images: state.images.slice() };
      const { format } = snapshot;
      const mime = formats[format].mime;
      const canvas = document.createElement('canvas');
      const zip = { files: [], directory: [], directorySize: 0, offset: 0 };
      exporting = true;
      ui.progress.hidden = false;
      refresh();
      try {
        const end = batch ? snapshot.count : snapshot.page;
        for (let page = batch ? 1 : snapshot.page; page <= end; page++) {
          if (!active) return;
          ui.progress.textContent = batch ? '正在打包 ' + page + ' / ' + end : '正在导出…';
          paintCover(canvas, snapshot, page);
          const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, .93));
          if (!blob || blob.type !== mime) throw new Error('当前浏览器无法导出此格式或尺寸，请更换格式或背景图。');
          if (!active) return;
          const stem = snapshot.numbering ? numberLabel(snapshot, page) : '封面-' + page;
          const name = stem.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[. ]+/, '') + '.' + format;
          if (batch) await addToZip(zip, name, blob);
          else download(blob, name);
        }
        if (batch && active) download(finishZip(zip), '批量封面.zip');
      } catch (error) {
        if (active) toast(error.message || '导出失败，请重试。');
      } finally {
        canvas.width = canvas.height = 1;
        exporting = false;
        if (active) { ui.progress.hidden = true; refresh(); }
      }
    }

    function input(event) {
      const field = event.target;
      const key = field.dataset.field;
      if (!key) return;
      let value = field.type === 'checkbox' ? field.checked : field.value;
      if (field.type === 'radio') value = Number(value);
      if (field.type === 'number' || field.type === 'range' || key === 'pad') {
        if (field.value === '' && event.type === 'input') return;
        const min = field.min === '' || field.min == null ? 0 : Number(field.min);
        const max = field.max === '' || field.max == null ? Number.MAX_SAFE_INTEGER : Number(field.max);
        value = Math.min(max, Math.max(min, Math.trunc(Number(field.value)) || 0));
        if (event.type === 'change') field.value = value;
      }
      state[key] = value;
      if (key === 'color' || key in effects) state.preset = '';
      refresh();
    }

    root.addEventListener('input', input);
    root.addEventListener('change', event => {
      if (event.target === picker) { addFiles([...picker.files]); picker.value = ''; }
      else input(event);
    });
    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.preset) {
        const preset = button.dataset.preset;
        Object.assign(state, effects, styles[preset], { preset });
        syncFields();
        refresh();
      } else if (button.dataset.remove != null) {
        const [item] = state.images.splice(Number(button.dataset.remove), 1);
        URL.revokeObjectURL(item.url);
        thumbnails();
        refresh();
        upload.focus();
      } else if (button.dataset.page) {
        fields.page.value = state.page = Number(button.dataset.page);
        dialog.close();
        refresh();
      } else {
        switch (button.dataset.action) {
          case 'upload': picker.click(); break;
          case 'single': exportCovers(false); break;
          case 'zip': exportCovers(true); break;
          case 'overview': group = Math.floor((state.page - 1) / 12); overview(); dialog.showModal(); break;
          case 'close': dialog.close(); break;
          case 'prev': group = Math.max(0, group - 1); overview(); break;
          case 'next': group = Math.min(maxGroup(), group + 1); overview(); break;
        }
      }
    });
    for (const target of [upload, ui.empty]) {
      target.addEventListener('dragover', event => { event.preventDefault(); target.classList.add('dragging'); });
      target.addEventListener('dragleave', event => {
        if (!target.contains(event.relatedTarget)) target.classList.remove('dragging');
      });
      target.addEventListener('drop', event => {
        event.preventDefault();
        target.classList.remove('dragging');
        addFiles([...event.dataTransfer.files]);
      });
    }
    syncFields();
    thumbnails();
    refresh();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      content.classList.remove('im-creation-content');
    };
  }

  window.IMCoverStudio = { render };
})();
