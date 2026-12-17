(() => {
  'use strict';

  const assetId = promptId => 'prompt-library:' + promptId;

  function forWorkspace(readProjects) {
    const files = window.IMCanvasProjectFiles;
    const account = files.projectListKey();

    function listProjects() {
      if (files.projectListKey() !== account) throw new Error('登录账号已切换，请重新打开提示词库。');
      return readProjects();
    }

    function checkProject(projectId) {
      if (!listProjects().some(project => project.id === projectId)) {
        throw new Error('目标画布已删除，请重新选择画布。');
      }
    }

    async function isSaved(projectId, promptId) {
      checkProject(projectId);
      const record = await files.get(projectId, assetId(promptId));
      checkProject(projectId);
      return Boolean(record);
    }

    async function save(projectId, prompt) {
      checkProject(projectId);
      const file = new File([prompt.text], prompt.title + '.txt', { type: 'text/plain' });
      try {
        const result = await files.addIfAbsent(projectId, assetId(prompt.id), file, () => checkProject(projectId));
        checkProject(projectId);
        return result;
      } catch (error) {
        if (error.name === 'QuotaExceededError') throw new Error('本地存储空间不足，请释放空间后重试。');
        throw error;
      }
    }

    return { listProjects, isSaved, save };
  }

  window.IMPromptSave = Object.freeze({ forWorkspace });
})();
