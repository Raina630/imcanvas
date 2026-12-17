(() => {
  const formatTime = value => {
    const seconds = Number.isFinite(value) ? Math.floor(value) : 0;
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  };
  const hash = text => Array.from(text).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);

  const instances = new WeakMap();
  function enhance(container) {
    const audio = container.querySelector('audio');
    const source = audio?.getAttribute('src') || '';
    const previous = instances.get(container);
    if (previous && previous.audio === audio && previous.source === source && previous.player.isConnected) return;
    if (previous) { previous.abort.abort(); previous.player.remove(); instances.delete(container); }
    if (!audio || !source) return;
    const abort = new AbortController();
    const events = { signal: abort.signal };
    const bars = 112;
    const seed = hash(audio.currentSrc || audio.src);
    let state = seed;
    const levels = Array.from({ length: bars }, (_, index) => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return .12 + Math.pow(Math.sin(index * .27) * .5 + .5, 2) * (.28 + (state / 4294967296) * .6);
    });
    const player = document.createElement('div');
    player.className = 'canvas-audio-wave-player';
    player.setAttribute('data-camera-ignore', '');
    instances.set(container, { audio, source, player, abort });
    for (const name of ['pointerdown', 'click', 'dblclick', 'keydown']) {
      player.addEventListener(name, event => event.stopPropagation(), events);
    }
    player.innerHTML = '<div class="canvas-audio-wave-track" role="slider" tabindex="0" aria-label="音频播放进度" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><div class="canvas-audio-wave-bars"></div><i></i></div><time class="canvas-audio-wave-current">0:00</time><button type="button" class="canvas-audio-wave-play" aria-label="播放音频">▶</button><time class="canvas-audio-wave-duration">0:00</time>';
    const track = player.querySelector('.canvas-audio-wave-track');
    const play = player.querySelector('button');
    const currentTime = player.querySelector('.canvas-audio-wave-current');
    const durationTime = player.querySelector('.canvas-audio-wave-duration');
    const wave = player.querySelector('.canvas-audio-wave-bars');
    const barElements = levels.map(level => {
      const bar = document.createElement('i');
      bar.style.height = `${Math.round(level * 100)}%`;
      wave.append(bar);
      return bar;
    });
    fetch(audio.currentSrc || audio.src).then(response => response.arrayBuffer()).then(data => {
      const context = new AudioContext();
      return context.decodeAudioData(data).then(buffer => {
        if (abort.signal.aborted) return;
        const samples = buffer.getChannelData(0);
        const step = Math.max(1, Math.floor(samples.length / bars));
        barElements.forEach((bar, index) => {
          let peak = 0;
          for (let sample = index * step; sample < Math.min(samples.length, (index + 1) * step); sample++) peak = Math.max(peak, Math.abs(samples[sample]));
          bar.style.height = `${Math.max(6, Math.round(peak * 100))}%`;
        });
      }).finally(() => context.close());
    }).catch(() => {});
    audio.controls = false;
    audio.className = 'canvas-audio-wave-source';
    container.append(player);
    play.addEventListener('click', () => { if (audio.paused) audio.play().catch(() => {}); else audio.pause(); }, events);
    const seek = clientX => {
      const bounds = track.getBoundingClientRect();
      if (audio.duration) audio.currentTime = Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width)) * audio.duration;
    };
    track.addEventListener('pointerdown', event => { track.setPointerCapture(event.pointerId); seek(event.clientX); }, events);
    track.addEventListener('pointermove', event => { if (track.hasPointerCapture(event.pointerId)) seek(event.clientX); }, events);
    track.addEventListener('keydown', event => {
      if (['ArrowLeft', 'ArrowRight'].includes(event.key) && audio.duration) {
        event.preventDefault(); audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + (event.key === 'ArrowRight' ? 1 : -1)));
      }
    }, events);
    const update = () => {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      const progress = duration ? audio.currentTime / duration : 0;
      track.style.setProperty('--audio-progress', `${progress * 100}%`);
      track.setAttribute('aria-valuemax', String(Math.round(duration)));
      track.setAttribute('aria-valuenow', String(Math.round(audio.currentTime)));
      currentTime.textContent = formatTime(audio.currentTime);
      durationTime.textContent = formatTime(duration);
      play.textContent = audio.paused ? '▶' : 'Ⅱ';
      play.setAttribute('aria-label', audio.paused ? '播放音频' : '暂停音频');
    };
    ['timeupdate', 'loadedmetadata', 'durationchange', 'play', 'pause', 'ended'].forEach(name => audio.addEventListener(name, update, events));
    update();
  }
  const scan = root => root.querySelectorAll?.('.canvas-node-audio').forEach(enhance);
  new MutationObserver(records => records.forEach(record => {
    const container = record.target.nodeType === 1 && record.target.closest('.canvas-node-audio');
    if (container) enhance(container);
    record.addedNodes.forEach(node => {
      if (node.nodeType !== 1) return;
      if (node.matches('.canvas-node-audio')) enhance(node);
      else if (node.matches('audio')) { const parent = node.closest('.canvas-node-audio'); if (parent) enhance(parent); }
      scan(node);
    });
  })).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  scan(document);
})();
