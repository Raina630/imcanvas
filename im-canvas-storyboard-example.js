const girlPrompt = `10岁短发小女孩，深棕色齐耳碎发，圆溜溜的杏眼带着怯意，暖白皮肤带两颊晒红，浅鹅黄色棉质连帽卫衣、藏青色灯芯绒背带短裤、白色帆布鞋，斜挎印着橘子图案的帆布小挎包，手里攥着半块橘子糖，腼腆胆小，站立展示状态，包含正面、侧面、背面角色设定参考，不要出现成人化服饰、尖锐物品。风格：日系治愈写实风，柔和侧逆光，暖橙米白调。关键词：shy girl, kid, bob hair, canvas bag, orange candy, warm tone, soft light, cute`;

const grandmaPrompt = `68岁老奶奶，银白色齐耳卷发，笑起来弯成月牙的眼睛，皮肤带眼角皱纹和手背老年斑，藏青色斜襟布衫、黑色宽松棉裤、黑布面布鞋，手腕戴银镯子，手里攥着糖纸，慈祥温和，站立展示状态，包含正面、侧面、背面角色设定参考，不要出现夸张首饰、现代潮服。风格：日系治愈写实风，柔和漫射光，暖棕灰调。关键词：kind grandma, silver hair, cheongsam top, silver bracelet, gentle, warm light, soft texture, elderly`;

const alleyPrompt = `南方老城窄巷口，青石板路面长着细碎青苔，两侧是米白色掉皮的老砖墙，墙根摆着几盆太阳花，傍晚金色夕阳光斜照，巷口摆着个掉漆的木质糖摊，怀旧治愈，无人物，环境概念图，日系写实摄影风，暖橙米黄调，高细节，写实摄影质感`;

const storyIdea = '迷路的小阿柚在老巷口得到陈婆递来的橘子糖，卸下心防展露笑容';
const storyTone = '暖调治愈系日系写实风，柔和自然光，低对比度暖橙色调';
const boardPrompt = `生成一张专业电影预制作分镜故事板，16:9横版，网格布局，2列4行共8格，排版清晰专业。

整体风格：${storyTone}。${storyIdea}
主角：阿柚、陈婆（外观以参考图中的人物定妆图为准，强调跨镜头外貌一致性）
场景：老巷口（以参考图中的场景图为准）

包含以下区域：
【顶部创意总览栏】整体风格限定、色调方向、镜头数量、统一环境背景说明。
【角色参考区】主角多角度设定（正面/侧面/背面/特写），标注服装与标志性道具，强调跨镜头外貌一致性。
【场景环境区】核心场景概念图，附俯视机位调度示意图，标注摄影机位置、移动路径、拍摄方向。
【分镜格区（8个镜头）】每格包含：
- 镜头编号与景别类型
- 摄影机运动方式（固定/跟拍/推进/拉远/手持等）
- 人物动作与情绪描述
- 对白文字（如有）
【灯光与氛围区】光线类型、色调、时间段、情绪关键词。
【音频方向区】环境音、音乐风格、整体声音氛围。
【摄影风格备注区】镜头焦段偏好、景深风格、后期调色方向。

8镜分镜如下：
镜头1：大远景，固定，夕阳下老巷口全景，阿柚小小身影站在巷口
镜头2：中景，推进，老巷口里阿柚攥着挎包带，眼眶泛红四处张望
镜头3：近景，横移，糖摊后的陈婆抬眼，看见怯生生的阿柚
镜头4：特写，固定，陈婆皱巴巴的手拿起一颗裹橘色糖纸的橘子糖
镜头5：中景，跟拍，陈婆从糖摊后走出来，笑着朝阿柚伸手递糖，说："小朋友，吃糖吗？"
镜头6：近景，固定，阿柚愣了愣，盯着陈婆手里的糖咽了下口水
镜头7：特写，推进，阿柚的小手慢慢伸过去，接过那颗橘子糖，说："谢谢奶奶..."
镜头8：全景，拉远，夕阳下阿柚剥开糖塞进嘴里，对着陈婆笑出梨涡

各镜头标注摄影机运动方式与景别类型，关键情绪镜头适当放大展示。
整体效果：专业导演预制作指南风格，电影感强，信息密度高，一眼传达视觉叙事逻辑。
避免不同镜头格之间画面过于相似。

图上文字要求：所有标注文字使用规范简体中文，保留中文标签，不要英文化；文字必须准确、清晰、可读，不要错别字、乱码、缺笔少画或重复字；文字精简、字号适中、排版整齐、不与画面重叠；宁可少写文字也不要写糊、写错。`;

const titledBoardPrompt = '片名：《巷口糖香》\n' + boardPrompt;
export const storyboardExampleScript = [
  '#小女孩#\n' + girlPrompt,
  '#老奶奶#\n' + grandmaPrompt,
  '#场景#\n' + alleyPrompt,
  '#故事版#\n' + titledBoardPrompt
].join('\n\n');

export const storyboardExampleFields = {
  idea: storyIdea,
  genre: '治愈系剧情短片',
  tone: storyTone,
  characters: '阿柚：' + girlPrompt + '\n陈婆：' + grandmaPrompt,
  requirements: '各镜头标注摄影机运动方式与景别类型，关键情绪镜头适当放大展示。避免不同镜头格之间画面过于相似。所有标注文字使用规范简体中文。',
  script: storyboardExampleScript
};

const linkedReferences = [
  '本段参考图：',
  '人物「阿柚」参考 @阿柚',
  '人物「陈婆」参考 @陈婆',
  '场景「老巷口」参考 @老巷口'
].join('\n');

// Accept the original pasted sheet and the titled example with their actual linked inputs.
const previewIdsByPrompt = new Map([
  [girlPrompt, 'story-orange-girl'],
  [grandmaPrompt, 'story-orange-grandma'],
  [alleyPrompt, 'story-orange-alley'],
  [boardPrompt + '\n\n' + linkedReferences, 'story-orange-board'],
  [titledBoardPrompt + '\n\n' + linkedReferences, 'story-orange-board']
]);

export function storyboardExamplePreviewIdForPrompt(prompt) {
  return previewIdsByPrompt.get(prompt?.trim().replace(/\r\n?/gu, '\n'));
}

export function matchesStoryboardExamplePreview(id, prompt) {
  return Boolean(id) && id === storyboardExamplePreviewIdForPrompt(prompt);
}
