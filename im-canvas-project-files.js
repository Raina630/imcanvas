// Per-project media for the workspace library and the full-screen editor.
(() => {
  const roadPoster = '以参考图中的车型为主角，拍一张山地公路品牌海报。低机位捕捉车头斜前方，远山压低在地平线，夕阳穿过车身后的薄尘。保持车身比例、轮毂和灯组与参考一致。';
  const samples = Object.freeze([
    { id: 'sample-ls8-brand', name: '智己LS8品牌视觉.png', type: 'image/png', src: 'assets/public-design/group-main.png' },
    { id:'sample-road-poster', name:'公路海报提示词.md', type:'text/plain', text:roadPoster, src:'data:text/plain;charset=utf-8,' + encodeURIComponent(roadPoster) },
    { id: 'sample-city-camera', name: '城市道路 · 运镜参考.mp4', type: 'video/mp4', src: 'assets/videos/ref-zero.mp4', poster: 'assets/public-design/road.png' },
    { id: 'sample-canvas-voice', name: '示例人声.mp3', type: 'audio/mpeg', src: 'assets/audio/dh-sample-voice.mp3' },
    { id: 'sample-l6-city-video', name: 'L6 · 城市试驾视频.mp4', type: 'video/mp4', src: 'assets/videos/film-ls6-male.mp4', poster: 'assets/project-assets/l6.png' },
    { id: 'sample-ls8-road-image', name: 'LS8 城市道路参考图.png', type: 'image/png', src: 'assets/public-design/road.png' },
    { id: 'sample-ls8-profile', name: 'LS8 车身侧面.png', type: 'image/png', src: 'assets/public-design/group-profile.png' },
    { id: 'sample-ls8-hero', name: '智己LS8_外观主视觉.jpg', type: 'image/jpeg', src: 'assets/covers-real/ls8-hero.jpg' },
    { id: 'sample-ls8-interior', name: '智己LS8_座舱内饰.jpg', type: 'image/jpeg', src: 'assets/covers-real/ls8-interior.jpg' },
    { id: 'sample-ls8-store-video', name: 'LS8_门店介绍视频.mp4', type: 'video/mp4', src: 'assets/videos/film-ls8-store.mp4', poster: 'assets/covers-real/portrait/ls8-review-cover.jpg' },
    { id: 'sample-ls8-family-video', name: 'LS8_家庭出行短片.mp4', type: 'video/mp4', src: 'assets/videos/real-ls8-family.mp4', poster: 'assets/covers-real/portrait/real-ls8-family.jpg' },
  ].map(item => Object.freeze({ ...item, sample: true, demoCanvasId: 'cv1', updatedAt: '2026-11-26T12:00:00Z' })));

  // Pre-login prototypes only had a local demo workspace. Keep those exact keys
  // there; separate signed-in accounts by stable Feishu member ID.
  function accountNamespace() {
    const session = window.IMAccess?.session;
    if (!session?.authenticated || !session.profile?.id) throw new Error('请先登录后读取个人项目');
    if (session.mode === 'local') return '';
    if (session.mode === 'feishu') return 'feishu.' + encodeURIComponent(session.profile.id).replace(/\./g,'%2E') + '.';
    throw new Error('无法识别当前登录账号');
  }
  const projectListKey = () => 'im.canvas.' + accountNamespace() + 'projects.v1';
  const documentKey = projectId => 'im.canvas.' + accountNamespace() + 'document.' + projectId;
  const baseName = 'im-canvas-project-media';
  const databaseName = () => {
    const scope = accountNamespace();
    return scope ? baseName + '.' + scope.slice(0,-1) : baseName;
  };
  const noSamples = Object.freeze([]);
  const workspaceSamples = () => window.IMAccess?.session.mode === 'local' ? samples : noSamples;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(baseName) : null;
  const notify = projectId => window.dispatchEvent(new CustomEvent('im-project-files-change', { detail: { projectId } }));
  function notifyCurrent(name, projectId) {
    if (window.IMAccess?.session.authenticated && databaseName() === name) notify(projectId);
  }
  if (channel) channel.onmessage = event => {
    const message = event.data;
    if (typeof message === 'string') notifyCurrent(baseName, message);
    else if (message) notifyCurrent(message.database, message.projectId);
  };

  function notifyCommitted(name, projectId) {
    notifyCurrent(name, projectId);
    channel?.postMessage(name === baseName ? projectId : { database:name, projectId });
  }

  const connections = new Map();
  function openDatabase(name) {
    if (connections.has(name)) return connections.get(name);
    const connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const files = request.result.createObjectStore('files', { keyPath: ['projectId', 'id'] });
        files.createIndex('project', 'projectId');
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          connections.delete(name);
        };
        resolve(database);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      connections.delete(name);
      throw error;
    });
    connections.set(name, connection);
    return connection;
  }

  async function useStore(name, mode, operation) {
    const database = await openDatabase(name);
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('files', mode);
      const request = operation(transaction.objectStore('files'));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onabort = () => reject(transaction.error || new Error('项目素材操作已中断'));
      transaction.onerror = () => reject(transaction.error);
    });
  }

  function list(projectId) {
    return useStore(databaseName(), 'readonly', store => store.index('project').getAll(projectId));
  }

  window.IMCanvasProjectFiles = {
    get samples() { return workspaceSamples(); },
    isTextAsset(file) {
      return file.type?.split(';')[0]?.toLowerCase() === 'text/plain' || (!file.type && /\.txt$/i.test(file.name));
    },
    projectListKey,
    documentKey,
    list,
    get(projectId, id) {
      return useStore(databaseName(), 'readonly', store => store.get([projectId, id]));
    },
    async listAssets(projectId) {
      const defaults = workspaceSamples();
      const records = await list(projectId);
      const uploads = records.map(({ id, blob }) => ({
        id, projectId, name: blob.name, type: blob.type, size: blob.size, blob, sample: false,
      }));
      return [...defaults, ...uploads];
    },
    async addIfAbsent(projectId, id, blob, checkTarget) {
      const name = databaseName();
      const existingKey = await useStore(name, 'readwrite', store => {
        // Recheck after opening the database, before queueing a write for this account.
        checkTarget();
        const request = store.getKey([projectId, id]);
        request.onsuccess = () => {
          if (request.result === undefined) store.add({ projectId, id, blob });
        };
        return request;
      });
      if (existingKey === undefined) notifyCommitted(name, projectId);
      return { alreadySaved: existingKey !== undefined };
    },
    async add(projectId, files) {
      const name = databaseName();
      const createdAt = Date.now();
      const ids = [];
      await useStore(name, 'readwrite', store => {
        files.forEach((blob, index) => {
          const suffix = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
          const id = createdAt + '-' + String(index).padStart(4, '0') + '-' + suffix;
          store.add({ projectId, id, blob });
          ids.push(id);
        });
      });
      notifyCommitted(name, projectId);
      return ids;
    },
    async removeProject(projectId) {
      localStorage.removeItem(documentKey(projectId) + '.image-series');
      const name = databaseName();
      await useStore(name, 'readwrite', store => {
        const request = store.index('project').openKeyCursor(IDBKeyRange.only(projectId));
        request.onsuccess = () => {
          const cursor = request.result;
          if (cursor) {
            store.delete(cursor.primaryKey);
            cursor.continue();
          }
        };
      });
      notifyCommitted(name, projectId);
    },
  };
})();
