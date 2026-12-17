import { useEffect, useRef, useState } from 'react';

function mediaKey(file, type) {
  if (type === 'group') return null; // The public browser builds groups from their available members.
  if (type === 'text') return file.text != null || file.blob?.size > 0 ? null : '';
  const kind = type === 'person' ? 'image' : type;
  return file.src && ['image', 'video', 'audio'].includes(kind) ? JSON.stringify([kind, file.src]) : '';
}

function checkMedia(key, signal) {
  const [kind, src] = JSON.parse(key);
  return new Promise(resolve => {
    const image = kind === 'image';
    const element = image ? new Image() : document.createElement(kind);
    const ready = image ? 'load' : 'loadedmetadata';
    const success = () => finish(image ? element.naturalWidth > 0 : true);
    const failure = () => finish(false);
    const timeout = setTimeout(failure, 8000);
    function finish(available) {
      clearTimeout(timeout);
      signal.removeEventListener('abort', failure);
      element.removeEventListener(ready, success);
      element.removeEventListener('error', failure);
      element.removeAttribute('src');
      if (!image) element.load();
      resolve(available);
    }
    if (!image) element.preload = 'metadata';
    signal.addEventListener('abort', failure, { once: true });
    element.addEventListener(ready, success, { once: true });
    element.addEventListener('error', failure, { once: true });
    element.src = src;
  });
}

export function useAssetAvailability(files, typeOf, enabled = true) {
  const keys = enabled ? [...new Set(files.map(file => mediaKey(file, typeOf(file))).filter(Boolean))] : [];
  const request = JSON.stringify(keys);
  const cache = useRef(new Map());
  const [results, setResults] = useState(() => new Map());

  useEffect(() => {
    if (!enabled) {
      cache.current.clear();
      setResults(new Map());
      return;
    }
    const controller = new AbortController();
    const pending = JSON.parse(request).filter(key => !cache.current.has(key));
    let next = 0;
    async function checkNext() {
      while (!controller.signal.aborted && next < pending.length) {
        const key = pending[next++];
        const available = await checkMedia(key, controller.signal);
        if (!controller.signal.aborted) {
          cache.current.set(key, available);
          setResults(new Map(cache.current));
        }
      }
    }
    for (let i = 0; i < Math.min(4, pending.length); i++) checkNext();
    return () => controller.abort();
  }, [enabled, request]);

  return {
    loading: keys.some(key => !results.has(key)),
    available(file) {
      const key = mediaKey(file, typeOf(file));
      return key === null || results.get(key) === true;
    },
    markUnavailable(file) {
      const key = mediaKey(file, typeOf(file));
      if (key && cache.current.get(key) !== false) {
        cache.current.set(key, false);
        setResults(new Map(cache.current));
      }
    }
  };
}
