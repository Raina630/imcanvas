// A visual style alone can still describe many different characters.
const characterDetails = [
  /(?:\d{1,3}|[一二两三四五六七八九十百]{1,4})\s*(?:周?岁|来岁|多岁|出头)|少年|少女|青年|年轻|中年|老年|老人|小孩|小朋友|男孩|女孩|男性|女性|男士|女士|男生|女生/u,
  /(?:长|短|卷|直|黑|金|银|白|灰|红|棕|蓝)发|马尾|寸头|光头|刘海|络腮胡|雀斑|酒窝|眼镜|翅膀|机械臂|尖耳|微笑|冷峻|健壮|瘦削|高挑|魁梧|白皙|(?:身高|体重)\s*\d|(?:大|圆|浓|细|弯|深邃)(?:眼|眉)/u,
  /西装|衬[衣衫]|针织衫|风衣|夹克|连衣裙|毛衣|卫衣|工装|旗袍|汉服|制服|斗篷|铠甲|(?:身穿|身着|身披|穿着|头戴|戴着|手持|背着)[\p{L}]|[穿戴披][\p{L}]{0,8}(?:靴|衫|帽|袍|裙|衣|裤|耳环|耳钉|手套)/u,
  /(?:名叫|名为|担任|扮演)[\p{L}]|工程师|设计师|讲解员|主持人|店长|顾问|医生|教师|老师|记者|运动员|厨师|宇航员|机器人|精灵/u,
  /(?:声音|嗓音|音色|语速|语调|口音)(?:偏|略|很|稍|为|是|要|比较|带着?)?(?:低|高|快|慢|沉|稳|清|柔|沙哑|温|轻|明亮)|低沉|沙哑|磁性|[\p{Script=Han}]{1,4}口音/u,
  /(?:发型|身形|外貌|服装|衣着|瞳色|肤色|性格|表情|职业|身份|声音|音色)\s*(?:设定为|设为|为|是|[:：])\s*(?!(?:待定|未定|未知|不限|什么|随便|自定|随意))[\p{L}\d]/u,
];

export function hasHumanDescription(text) {
  if (!text?.trim()) return false;
  // Advice and requests for ideas can mention character traits as examples.
  if (/怎么|如何|需要(?:提供|描述|填写)什么|有哪[些种]|哪种.{0,8}合适|(?:几个|[两三四五多]个|几种|[两三四五多]种|几组|[两三四五多]组)(?:不同的?)?(?:备选|方案|风格|选项)/u.test(text)) return false;
  return characterDetails.some(pattern => pattern.test(text));
}

export function isStandaloneHumanDescription(text) {
  if (!hasHumanDescription(text)) return false;
  // A person may be the subject or audience of an entirely different deliverable.
  if (/[？?]|请问|想了解|帮我|(?:什么|哪[个些种]|能否)|[吗呢][。！!]?\s*$|海报|视频|短片|影片|剧本|脚本|分镜|广告|文案|故事|配音|口播|字幕|首帧|照片(?!级|感|风格)|图片|插图|绘制|画一|拍一|制作|撰写|改写|翻译|分析|推荐|写(?:一|段|个|首|给)/u.test(text)) return false;
  const firstClause = text.trim().split(/[，,。；;！!\n]/u)[0];
  return characterDetails.some(pattern => pattern.test(firstClause)) &&
    characterDetails.filter(pattern => pattern.test(text)).length >= 2;
}

export function createHumanNodePrompts(subject, style) {
  const description = subject.trim().replace(/[。.!！]+$/u, '');
  const character = `人物设定为${description}。`;
  const visualStyle = style?.name ? `画面采用「${style.name}」风格。` : '';
  return {
    portrait: `${character}${visualStyle}制作一张正面半身照。人物正对镜头，完整呈现头部、双肩和上身，清楚表现设定中的五官、发型、服饰和神态。`,
    views: `${character}${visualStyle}以正面照为人物参考，一次生成一张完整的角色三视图设定图。画面从左到右并排展示同一人物的全身正面、侧面和背面，三个人物等高、自然站立，头顶和脚底完整入画。严格保持三种视角中的五官、发型、体态比例、服装和配饰一致，清楚展示服装正面、侧面和背面细节。采用干净纯色背景和均匀光线，视角之间留有间隔，不重叠、不裁切、不添加文字或额外人物。`,
    voice: `${character}为这个角色设计说话音色，按设定中的年龄、身份和情绪把握发声位置、语调与节奏。用一句问候接一段自我介绍，保持音色、口音和说话习惯连贯。`,
  };
}
