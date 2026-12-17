export const promptExamples = {
  文本: '写一段 15 秒的 SUV 周末出游口播。用“周五下班，去哪儿？”开场，写进装下露营装备、驶出城市、湖边看日落三个瞬间。语气像朋友聊天。',
  图片: '一辆银灰色 SUV 停在湖畔，后备厢敞开，露出折叠椅和橙色帐篷。夕阳映在车身和湖面上，低机位从左后方拍摄，写实汽车广告摄影，画面上方留白。',
  视频: '镜头贴近旋转的车轮，缓缓拉远，跟拍银灰色 SUV 沿湖岸公路转弯。树影掠过车窗，最后升高镜头，露出夕阳下的湖面，运镜平稳流畅。',
  音频: '周五下班，去哪儿？带上帐篷，捎上朋友，沿着湖边开一段。今天，我们去追最后一抹晚霞。',
  剪辑: '剪成 15 秒竖屏短片。前 3 秒用关上后备厢的声音切到车轮特写，中段跟着鼓点交替剪入公路和车内笑脸，最后留 3 秒湖边日落，音乐渐弱。',
  idea: '两个朋友临时决定下班后去看日落。他们把露营装备装进 SUV，穿过城市，终于在太阳落山前赶到湖边。',
  script: '0–3 秒｜后备厢合上，朋友问：“赶得上吗？”\n3–12 秒｜车驶出城市，车窗映出橙色晚霞。\n12–15 秒｜两人在湖边展开折叠椅，笑着说：“刚刚好。”',
  genre: '都市公路短片',
  tone: '轻松自然，暖色逆光，带一点胶片颗粒',
  characters: '两位年轻朋友，一辆银灰色 SUV，一顶橙色帐篷',
  requirements: '保持车辆和人物服装一致，结尾留出两秒环境声。',
  voiceInstruction: '自然温暖，开场问句轻快，最后一句放慢语速，带一点笑意。',
  continuity: '小林负责开车，穿浅色衬衫。小夏坐在副驾，始终带着一台银色相机。',
  production: '从城市停车场转到湖岸公路，保留关门声和湖边风声，用轻快的吉他串联场景。',
};

// Clearing a field should leave it empty for the rest of this editing session.
const visited = new WeakMap();
export function fillExample(event, value, example, commit) {
  const field = event.currentTarget;
  if (!example || field.readOnly || field.disabled || visited.get(field)?.has(example)) return;
  if (!visited.has(field)) visited.set(field, new Set());
  visited.get(field).add(example);
  if (!value) commit(example);
}
