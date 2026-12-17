(() => {
  'use strict';

  const cover = name => 'assets/prompt-covers/' + name + '.jpg';
  const cases = [
    {
      id: 'mountain-campaign', title: '旷野日落 · 公路大片', category: '品牌视觉', panelTag: '海报',
      tags: ['汽车摄影', '自然光', '户外'], image: cover('mountain-road'), position: '65% 55%',
      text: '以参考图中的【车型】为主角，拍一张山地公路品牌海报。低机位捕捉车头斜前方，远山压低在地平线，夕阳穿过车身后的薄尘。\n\n保持车身比例、轮毂和灯组与参考一致。金色轮廓光与冷蓝色远山形成对比，顶部给活动标题留白，输出无字底图。'
    },
    {
      id: 'presenter-portrait', title: '镜头前的品牌主理人', category: '人物口播', panelTag: '电商', author: '小红书号4264014889', sourceUrl: 'https://github.com/freestylefly/awesome-gpt-image-2/blob/main/docs/gallery-part-1.md#case-2',
      tags: ['数字人', '人像', '竖屏'], image: 'assets/covers-real/portrait/anchor-wang-blue.jpg', position: '50% 30%',
      text: '根据提供的人物参考图生成一张 9:16 口播首帧。人物穿深蓝西装和白衬衫，平视镜头，神情亲切，取胸部以上近景。\n\n用窗边柔光照亮眼睛，背景中的车辆轮廓轻微虚化。保留人物面部特征，画面底部预留一行字幕空间。'
    },
    {
      id: 'architecture-exterior', title: '暖调建筑里的车身光影', category: '产品摄影', panelTag: '信息图',
      tags: ['汽车摄影', '建筑', '自然光'], image: cover('architectural-light'),
      text: '将参考图里的【车型】置于暖棕色建筑庭院，取车身侧前方视角。让午后斜阳掠过引擎盖和车肩，建筑投影落在地面，自然引导视线到前轮。\n\n保留漆面的真实反射，控制高光细节，画面里只留下车辆、建筑与一小片绿植。'
    },
    {
      id: 'social-review', title: '车型解析 · 图文笔记封面', category: '社媒封面', panelTag: '海报排版',
      tags: ['小红书', '封面排版', '竖屏'], image: cover('model-analysis'),
      text: '用上传的车型实拍图设计一张 3:4 购车笔记封面。车型主体放在画面中央，上方排两行短标题「【车型】」「【本篇看点】」，下方用两条细线把【已核实的配置】标到对应部位。\n\n标题用高对比粗体，限定一个强调色，保证在手机信息流的小尺寸下也能读清车型名称。'
    },
    {
      id: 'cabin-closeup', title: '座舱细节 · 声音的纹理', category: '产品摄影',
      tags: ['座舱细节', '材质', '特写'], image: cover('door-speaker'), position: '52% 60%',
      text: '以参考图中车门上的扬声器为主体，拍摄一张近距离材质照片。保留金属网孔的纹路、相邻皮革与缝线，用侧光描出扬声器边缘。\n\n构图避开杂乱倒影，焦点落在网罩，背景柔和虚化。不要添加参考图中没有的品牌标识。'
    },
    {
      id: 'showroom-storyboard', title: '展厅探车 · 三镜分镜', category: '视频分镜',
      tags: ['门店探车', '分镜', '竖屏'], image: cover('walkaround'),
      text: '根据上传的展厅和车型素材，写一份 15 秒竖屏探车分镜。0–4 秒，主持人站在车旁提出【选车问题】；4–10 秒，镜头跟随手势推进到能回答问题的真实部位；10–15 秒，回到人物中景，用一句话说明它适合的出行场景。\n\n每镜列出景别、机位、人物动作和一句口播，只引用资料中已确认的配置。'
    },
    {
      id: 'coastal-campaign', title: '海岸线上的蓝调侧影', category: '品牌视觉',
      tags: ['汽车摄影', '户外', '横屏'], image: cover('coastal-profile'), position: '58% 58%',
      text: '以蓝色【车型】的完整侧面为中心，构图成一张 16:9 海岸公路海报。远处海面衔接山脊，车身下方用深色岩石压稳画面，冷蓝色车漆映出天空的渐变。\n\n保留真实车窗分割与轮距，画面上方留白，供后期添加品牌标题。'
    },
    {
      id: 'seat-detail', title: '座椅材质的近景叙事', category: '产品摄影',
      tags: ['座舱细节', '材质', '自然光'], image: cover('seat-detail'),
      text: '从打开的副驾车门向内取景，展现【车型】座椅的靠背轮廓、坐垫和中央扶手。用车窗透入的漫射光勾出皮革纹理，保留参考素材的原始颜色和缝线位置。\n\n裁切时为头枕和坐垫保留完整边缘，让观众一眼读懂乘坐空间。'
    },
    {
      id: 'trunk-demonstration', title: '用一个动作讲清储物空间', category: '人物口播',
      tags: ['门店探车', '场景讲解', '竖屏'], image: cover('trunk-demo'),
      text: '围绕【车型】的储物空间，写一段能在展厅实拍的 20 秒口播。开头用「这件随身行李放哪儿？」引出问题，让讲解员打开储物舱，放入现场真实的道具，再展示取出的动作。\n\n把口播和动作逐句对应；涉及容积或尺寸时只使用提供的车型资料。'
    },
    {
      id: 'wheel-storyboard', title: '从轮毂细节切到整车', category: '视频分镜',
      tags: ['分镜', '特写', '运镜'], image: cover('wheel-detail'), position: '60% 66%',
      text: '设计一段由局部到全貌的 8 秒运镜。先靠近【车型】轮毂，捕捉辐条反射的光线，再沿轮眉匀速后移，最后停在能看清完整车身侧面的机位。\n\n为这三个画面分别写出镜头时长、构图与转场点，保证车辆方向和光线连续。'
    },
  ];

  const clipCovers = {
    '品牌质感': { image: cover('studio-profile'), tags: ['品牌短片', '节奏剪辑'], position: '53% 52%' },
    '轻快卡点': { image: cover('light-signature'), tags: ['音乐卡点', '节奏剪辑'] },
    '口播精剪': { image: 'assets/covers-real/portrait/ls8-review-cover.jpg', tags: ['场景讲解', '节奏剪辑'] },
  };
  const clips = globalThis.IMCanvasClipPresets.map(({ name, text }) => ({
    id: 'clip-' + name, title: name, category: '视频剪辑', text, libraryVisible:false,
    ...(clipCovers[name] || { image: cover('walkaround'), tags: ['节奏剪辑'] }),
  }));

  const collections = [
    {id:'gpt-image-2',label:'GPT Image 2 案例库'},
    {id:'templates',label:'填空模板'},
    {id:'chinese',label:'中文提示词精选'},
    {id:'gpt-4o',label:'GPT-4o 图像提示词'},
    ...Array.from({length:5}, (_,i)=>({id:'youmind-'+(i+1),label:'YouMind · GPT Image 2'}))
  ];
  const tags = [
    ...['poster','illustration','UI','Social media mockup','comparison','community examples'].map(label=>({id:label,label})),
    ...Array.from({length:7}, (_,i)=>({id:'portrait-'+(i+1),label:'portrait'}))
  ];
  const fields = [
    {collections:['gpt-image-2','chinese','youmind-1'],filterTags:['poster','community examples'],excerpt:'以参考图中的【车型】为主角，拍一张山地公路品牌…'},
    {collections:['gpt-image-2','gpt-4o','youmind-2'],filterTags:['portrait-1','portrait-2','portrait-3','portrait-4','portrait-5','portrait-6','portrait-7'],excerpt:'根据提供的人物参考图生成一张 9:16 口播首帧。人物穿深…'},
    {collections:['gpt-image-2','gpt-4o','youmind-3'],filterTags:['illustration','poster'],excerpt:'将参考图里的【车型】置于暖棕色建筑庭院，取车身侧前…'},
    {collections:['templates','chinese','youmind-4'],filterTags:['Social media mockup','UI'],excerpt:'用上传的车型实拍图设计一张3:4 购车笔记封面。车型主体…'},
    {collections:['gpt-image-2','gpt-4o','youmind-5'],filterTags:['comparison','community examples'],excerpt:'以参考图中车门上的扬声器为主体，拍摄一张近距离材质…'},
    {collections:['templates','chinese','youmind-1'],filterTags:['community examples','portrait-1'],excerpt:'根据上传的展厅和车型素材，写一份 15 秒竖屏探车分镜。0…'},
    {collections:['gpt-image-2','gpt-4o','youmind-2'],filterTags:['poster','illustration'],excerpt:'以蓝色【车型】的完整侧面为中心，构图成一张 16:9 海岸…'},
    {collections:['gpt-image-2','youmind-3'],filterTags:['comparison','UI'],excerpt:'从打开的副驾车门向内取景，展现【车型】座椅的靠背…'},
    {collections:['templates','chinese','youmind-4'],filterTags:['Social media mockup','community examples'],excerpt:'围绕【车型】的储物空间，写一段能在展厅实拍的 20 秒…'},
    {collections:['templates','chinese','youmind-5'],filterTags:['comparison','illustration'],excerpt:'设计一段由局部到全貌的 8 秒运镜。先靠近【车型】轮毂…'}
  ];
  globalThis.IMPromptFilters = Object.freeze({collections,tags});
  globalThis.IMPromptCatalog = Object.freeze([
    ...cases.map((item,index)=>({...item,...fields[index],image:'assets/prompt-covers/design-'+item.id+'.png',position:'50% 50%'})),
    ...clips
  ]);
})();
