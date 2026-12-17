import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, X } from 'lucide-react';

function release(session) {
  if (!session) return;
  const recorder = session.recorder;
  session.recorder = null;
  if (recorder) {
    recorder.ondataavailable = recorder.onerror = recorder.onstop = null;
    if (recorder.state !== 'inactive') recorder.stop();
  }
  session.stream?.getTracks().forEach(track => track.stop());
  session.stream = null;
}

function recordingFile(chunks, mimeType, startedAt) {
  const type = (mimeType || chunks[0].type || 'audio/webm').replace(/^video\//, 'audio/');
  const extension = { 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/wav': 'wav' }[type.split(';')[0]] || 'webm';
  const date = new Date(startedAt);
  const stamp = date.toLocaleDateString('sv-SE') + '_' +
    [date.getHours(), date.getMinutes(), date.getSeconds()].map(value => String(value).padStart(2, '0')).join('-');
  return new File(chunks, '录音_' + stamp + '.' + extension, { type });
}

function microphoneError(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return '请允许访问麦克风后重试。';
  if (error?.name === 'NotFoundError') return '未找到麦克风，请连接后重试。';
  if (error?.name === 'NotReadableError') return '麦克风暂不可用，请检查设备后重试。';
  return '无法开始录音，请检查麦克风后重试。';
}

export function AudioRecorder({ onSave }) {
  const session = useRef(null);
  const [phase, setPhase] = useState('idle');
  const [notice, setNotice] = useState('');
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => () => {
    // A submitted recording still needs the recorder's final data and stop events.
    // Its microphone tracks were already released by stop().
    if (!session.current?.submitted) release(session.current);
    session.current = null;
  }, []);

  useEffect(() => {
    if (phase !== 'recording') return;
    const start = session.current.startedAt;
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  function reset(message = '') {
    release(session.current);
    session.current = null;
    setPhase('idle');
    setNotice(message);
  }

  async function save(take) {
    if (!take.file || take.saving) return;
    take.saving = true;
    if (session.current === take) {
      setPhase('saving');
      setNotice('');
    }
    try {
      if (!(await onSave(take.file))) throw new Error('save failed');
      if (session.current === take) reset();
    } catch {
      if (session.current !== take) return;
      take.saving = false;
      setNotice('录音保存失败，可重试。');
      setPhase('retry');
    }
  }

  async function start() {
    if (session.current) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setNotice('当前浏览器无法录音，可使用节点上的上传按钮添加音频。');
      return;
    }
    const take = {};
    session.current = take;
    setPhase('requesting');
    setNotice('');
    try {
      take.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (session.current !== take) { release(take); return; }
      const formats = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];
      const mimeType = formats.find(type => MediaRecorder.isTypeSupported?.(type));
      const recorder = new MediaRecorder(take.stream, mimeType ? { mimeType } : {});
      take.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        if (session.current === take) reset('录音中断，请检查麦克风后重试。');
        else release(take);
      };
      recorder.onstop = () => {
        release(take);
        if (!chunks.length) {
          if (session.current === take) reset('没有录到声音，请重新录制。');
          return;
        }
        take.file = recordingFile(chunks, recorder.mimeType, take.startedAt);
        save(take);
      };
      recorder.start();
      take.startedAt = Date.now();
      setElapsed(0);
      setPhase('recording');
    } catch (error) {
      if (session.current === take) reset(microphoneError(error));
    }
  }

  function stop() {
    const take = session.current;
    const recorder = take?.recorder;
    if (recorder?.state !== 'recording') return;
    take.submitted = true;
    setPhase('saving');
    recorder.stop();
    take.stream.getTracks().forEach(track => track.stop());
    take.stream = null;
  }

  const elapsedLabel = [Math.floor(elapsed / 60), elapsed % 60].map(value => String(value).padStart(2, '0')).join(':');
  return <div className="canvas-audio-recorder">
    {phase === 'idle' && <button type="button" onClick={start}><Mic size={15} aria-hidden="true" />录制声音</button>}
    {phase === 'requesting' && <span role="status">等待麦克风权限…</span>}
    {phase === 'recording' && <button type="button" className="is-recording" aria-label="停止录音" title="停止并保存录音" onClick={stop}>
      <Square size={11} fill="currentColor" aria-hidden="true" />停止录音 <time>{elapsedLabel}</time>
    </button>}
    {phase === 'saving' && <span role="status">正在保存录音…</span>}
    {phase === 'retry' && <button type="button" onClick={() => save(session.current)}>重试保存</button>}
    {['requesting', 'recording', 'retry'].includes(phase) &&
      <button type="button" className="canvas-recorder-cancel" aria-label="取消录音" title="取消录音" onClick={() => reset()}>
        <X size={14} aria-hidden="true" />
      </button>}
    {notice && <span className="canvas-recorder-notice" role="status">{notice}</span>}
  </div>;
}
