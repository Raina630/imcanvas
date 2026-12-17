import React, { useCallback, useEffect, useRef, useState } from 'react';

const restingBars = [10,54,18,17,18,37,45,38,47,17,11,11,50,22,54,28,23,15,27,49,27,54,12,18,13,42,32,50,38,25,12,18,48,16,58,16,27,12,33,39,43,48,23,20,12,43,16,58,26,32,12,24,41,32,56,17,29];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const stopEvent = event => event.stopPropagation();

export function AudioNodeIcon({ name, className }) {
  return <img className={className} src={'assets/audio-node/' + name + '.svg'} alt="" draggable={false} />;
}

function formatTime(value, precise = false) {
  const seconds = Math.floor(value);
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return precise && value % 1 ? time + '.' + String(Math.floor(value * 100 + 1e-8) % 100).padStart(2, '0') : time;
}

async function decodeAudio(src, signal) {
  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error('音频读取失败');
  const data = await response.arrayBuffer();
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  const context = new AudioContext();
  try {
    return await context.decodeAudioData(data);
  } finally {
    await context.close();
  }
}

function waveform(buffer) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
  // Average energy preserves speech dynamics when isolated peaks are all near full scale.
  const levels = restingBars.map((_, index) => {
    const start = Math.floor(index * buffer.length / restingBars.length);
    const end = Math.ceil((index + 1) * buffer.length / restingBars.length);
    let energy = 0;
    for (const channel of channels) {
      for (let i = start; i < end; i++) energy += channel[i] * channel[i];
    }
    return Math.sqrt(energy / Math.max(1, (end - start) * channels.length));
  });
  const max = Math.max(...levels) || 1;
  return levels.map(level => Math.max(3, Math.round(58 * level / max)));
}

export async function createTrimmedAudio(src, start, end, filename, signal) {
  const audio = await decodeAudio(src, signal);
  if (signal?.aborted) throw signal.reason;
  const first = clamp(Math.round(start * audio.sampleRate), 0, audio.length);
  const last = clamp(Math.round(end * audio.sampleRate), 0, audio.length);
  const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index));
  const dataSize = (last - first) * channels.length * 2;
  if (dataSize <= 0 || dataSize > 0xffffffff - 36) throw new Error('无效的音频截取范围');

  const wav = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wav);
  const writeTag = (offset, tag) => new Uint8Array(wav, offset, 4).set(Array.from(tag, char => char.charCodeAt(0)));
  writeTag(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeTag(8, 'WAVE');
  writeTag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, audio.sampleRate * channels.length * 2, true);
  view.setUint16(32, channels.length * 2, true);
  view.setUint16(34, 16, true);
  writeTag(36, 'data');
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let frame = first; frame < last; frame++) {
    for (const channel of channels) {
      const sample = clamp(channel[frame], -1, 1);
      view.setInt16(offset, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
      offset += 2;
    }
  }
  return new File([wav], filename.replace(/\.[^.]+$/, '') + '-截取.wav', { type: 'audio/wav' });
}

export function AudioTrimControls({ trim, onCancel, onSave }) {
  return <div className="canvas-audio-trim-controls" role="group" aria-label="音频截取" onKeyDown={event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); onCancel(); }
  }}>
    <button className="canvas-audio-trim-cancel" type="button" aria-label="取消截取" onClick={onCancel}>
      <AudioNodeIcon name="cancel" />截取
    </button>
    <div className="canvas-audio-trim-actions">
      <output>{formatTime(trim.start, true)} – {formatTime(trim.end, true)}</output>
      <button className="canvas-audio-trim-save" type="button" aria-label="生成裁切音频" disabled={trim.busy} onClick={onSave}>
        {trim.busy ? '生成中' : '生成'}
      </button>
    </div>
  </div>;
}

export function CanvasAudioPreview({ src, name, downloadName, mediaRef, onError, trim, onTrimChange, onCancelTrim }) {
  const audio = useRef(null);
  const track = useRef(null);
  const drag = useRef(null);
  const [bars, setBars] = useState(restingBars);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playError, setPlayError] = useState(false);
  const setAudio = useCallback(element => {
    if (audio.current && audio.current !== element) audio.current.pause();
    audio.current = element;
    mediaRef?.(element);
  }, [mediaRef]);

  useEffect(() => {
    const element = audio.current;
    setPlaying(false); setTime(0); setDuration(0); setPlayError(false);
    return () => element?.pause();
  }, [src]);

  useEffect(() => {
    const controller = new AbortController();
    setBars(restingBars);
    decodeAudio(src, controller.signal).then(buffer => {
      if (!controller.signal.aborted) setBars(waveform(buffer));
    }).catch(() => {});
    return () => controller.abort();
  }, [src]);

  const trimming = Boolean(trim);
  const start = trim?.start ?? 0;
  const end = trim?.end ?? duration;
  const minimum = Math.min(.1, duration / 2);

  useEffect(() => {
    const element = audio.current;
    if (!trimming || !element) return;
    if (element.currentTime < start || element.currentTime >= end) element.currentTime = start;
  }, [trimming, start, end]);

  // Check the selection boundary each frame while auditioning a trim.
  useEffect(() => {
    if (!trimming || !playing) return;
    let frame;
    function tick() {
      const element = audio.current;
      if (!element || element.paused) return;
      if (element.currentTime >= end) {
        element.pause();
        element.currentTime = end;
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [trimming, playing, end]);

  function seek(next) {
    if (!duration) return;
    audio.current.currentTime = clamp(next, start, end);
    setTime(audio.current.currentTime);
  }
  function updateRange(edge, value) {
    if (trim.busy) return;
    const next = Math.round(value * 100) / 100;
    if (edge === 'start') onTrimChange({ start: clamp(next, 0, end - minimum), end });
    else onTrimChange({ start, end: clamp(next, start + minimum, duration) });
  }
  function timeAt(clientX) {
    const bounds = track.current.getBoundingClientRect();
    return (clientX - bounds.left) / bounds.width * duration;
  }
  function beginScrub(event, edge) {
    if (event.button !== 0 || !duration || trim?.busy || event.shiftKey || event.metaKey || event.ctrlKey) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, edge, offset: edge ? (edge === 'start' ? start : end) - timeAt(event.clientX) : 0 };
    if (!edge) seek(timeAt(event.clientX));
  }
  function moveScrub(event) {
    const action = drag.current;
    if (action?.id !== event.pointerId) return;
    const next = timeAt(event.clientX) + action.offset;
    if (action.edge) updateRange(action.edge, next);
    else seek(next);
  }
  function scrubKeys(event, edge) {
    const low = edge === 'end' ? start + minimum : edge === 'start' ? 0 : start;
    const high = edge === 'start' ? end - minimum : edge === 'end' ? duration : end;
    const current = edge === 'start' ? start : edge === 'end' ? end : time;
    const step = edge ? .1 : 1;
    const values = { ArrowLeft: current - step, ArrowRight: current + step, ArrowDown: current - step, ArrowUp: current + step, Home: low, End: high };
    if (!(event.key in values) || !duration) return;
    event.preventDefault();
    if (edge) updateRange(edge, values[event.key]);
    else seek(values[event.key]);
  }
  async function togglePlayback() {
    const element = audio.current;
    if (!element.paused) { element.pause(); return; }
    if (element.currentTime < start || element.currentTime >= end) seek(start);
    try { await element.play(); setPlayError(false); }
    catch (error) { if (error.name !== 'AbortError') setPlayError(true); }
  }

  const scrubEvents = { onPointerMove: moveScrub, onLostPointerCapture: () => { drag.current = null; } };
  const progress = duration ? time / duration : 0;
  return <div className="canvas-audio-node-player" data-camera-ignore=""
    onPointerDown={stopEvent} onClick={stopEvent} onDoubleClick={stopEvent} onKeyDown={event => {
      event.stopPropagation();
      if (trim && event.key === 'Escape') { event.preventDefault(); onCancelTrim(); }
    }}>
    <audio ref={setAudio} src={src} preload="metadata" aria-label={name} data-download-name={downloadName} hidden
      onDurationChange={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
      onTimeUpdate={event => setTime(event.currentTarget.currentTime)} onSeeked={event => setTime(event.currentTarget.currentTime)}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={onError} />
    <div className="canvas-audio-node-track" ref={track}>
      <div className="canvas-audio-node-bars" role="slider" tabIndex={duration ? 0 : -1} aria-label="音频播放进度"
        aria-disabled={!duration || undefined} aria-valuemin={start} aria-valuemax={end} aria-valuenow={Math.round(clamp(time, start, end) * 100) / 100}
        aria-valuetext={formatTime(time)} onPointerDown={beginScrub} {...scrubEvents} onKeyDown={event => scrubKeys(event)}>
        {bars.map((height, index) => <i key={index} aria-hidden="true" style={{ height: `${height / 58 * 100}%`, '--audio-bar-progress': `${clamp(progress * bars.length - index, 0, 1) * 100}%` }} />)}
      </div>
      {trimming && duration > 0 && <div className="canvas-audio-trim-range" style={{ left: `${100 * start / duration}%`, right: `${100 * (1 - end / duration)}%` }}>
        <span className="canvas-audio-trim-length">{(end - start).toFixed(2)}s</span>
        {['start', 'end'].map(edge => <div key={edge} className={'canvas-audio-trim-handle is-' + edge} role="slider" tabIndex={0}
          aria-disabled={trim.busy || undefined} aria-label={edge === 'start' ? '截取起点' : '截取终点'}
          aria-valuemin={edge === 'start' ? 0 : start + minimum} aria-valuemax={edge === 'start' ? end - minimum : duration}
          aria-valuenow={edge === 'start' ? start : end} aria-valuetext={formatTime(edge === 'start' ? start : end, true)}
          onPointerDown={event => beginScrub(event, edge)} {...scrubEvents} onKeyDown={event => scrubKeys(event, edge)} />)}
      </div>}
    </div>
    <div className="canvas-audio-node-times">
      <time>{formatTime(time)}</time>
      <button type="button" aria-label={playing ? '暂停音频' : '播放音频'} aria-pressed={playing} onClick={event => {
        if (!event.shiftKey && !event.metaKey && !event.ctrlKey) togglePlayback();
      }}>
        <AudioNodeIcon name={playing ? 'pause' : 'play'} />
      </button>
      <time>{formatTime(duration)}</time>
    </div>
    {playError && <span className="canvas-node-media-note" role="status">播放失败，请重试</span>}
  </div>;
}
