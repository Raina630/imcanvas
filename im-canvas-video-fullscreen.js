// Match the native fullscreen player used by public asset video details.
export async function toggleVideoFullscreen(video) {
  if (!video) throw Error('视频尚未就绪');
  if (document.fullscreenElement === video) {
    await document.exitFullscreen();
    return;
  }
  const controls = video.controls;
  const restore = () => {
    if (document.fullscreenElement === video || video.webkitDisplayingFullscreen) return;
    video.controls = controls;
    document.removeEventListener('fullscreenchange', restore);
    video.removeEventListener('webkitendfullscreen', restore);
  };
  video.controls = true;
  document.addEventListener('fullscreenchange', restore);
  video.addEventListener('webkitendfullscreen', restore);
  try {
    if (video.requestFullscreen) await video.requestFullscreen();
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    else throw Error('当前浏览器暂不支持全屏播放');
  } catch (error) {
    restore();
    throw error;
  }
}
