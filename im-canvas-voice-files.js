// Digital human records keep the file ID. Audio stays in IndexedDB across page reloads.
(() => {
  'use strict';
  let connection;

  function openDatabase() {
    if (!connection) {
      connection = new Promise((resolve, reject) => {
        const request = indexedDB.open('im-canvas-voice-files', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('audio');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => { db.close(); connection = null; };
          resolve(db);
        };
      }).catch(error => { connection = null; throw error; });
    }
    return connection;
  }

  async function access(mode, operation) {
    try {
      const db = await openDatabase();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('audio', mode);
        const request = operation(tx.objectStore('audio'));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error || new Error('音频存储操作中断'));
      });
    } catch (error) {
      if (error.name === 'QuotaExceededError') throw new Error('音频保存失败，浏览器存储空间不足。');
      throw new Error('无法访问音频，请检查浏览器存储设置后重试。', {cause:error});
    }
  }

  window.IMVoiceFiles = Object.freeze({
    async put(blob) {
      if (!(blob instanceof Blob) || !blob.size) throw new Error('请选择有内容的音频文件。');
      const key = globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
      return access('readwrite', store => store.add(blob, key));
    },
    async get(key) {
      return key ? (await access('readonly', store => store.get(key))) ?? null : null;
    },
    async remove(key) {
      if (key) await access('readwrite', store => store.delete(key));
    }
  });
})();
