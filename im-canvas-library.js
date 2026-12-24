// Shared public catalog for the IM Canvas workspace and editor.
(() => {
  'use strict';
  const catalogModels = ['L6', 'LS6', 'LS8', 'LS9'];
  const seedCatalog = [
    { name: '通用素材', children: [
      { name: '智己品牌视觉基底', children: [{ name: '品牌视觉语言', samples: [
        { id: 'public-general-ls8-hero', name: '智己LS8_品牌视觉.jpg', type: 'image', src: 'assets/covers-real/ls8-hero.jpg', description: '暖色背景中，人物与香槟色 LS8 同框，适合参考品牌海报的人车比例。' },
        { id: 'public-general-ls9-hero', name: '智己LS9_品牌视觉.jpg', type: 'image', src: 'assets/covers-real/ls9-hero.jpg', description: '逆光下的 LS9 穿过山间碎石路，扬尘勾出车身轮廓。' },
      ] }, { name: '品牌色&车漆色卡&CG图' }, { name: '品牌LOGO&车机UI规范&封装规范' }] },
      { name: '演员&人物参考库', children: [{ name: '演员形象气质库', note: '男、女、小孩组、家庭群像组、老年组' }, { name: '造型场景参考' }, { name: '人物姿态表演参考' }] },
      { name: '通用场景与环境基底库', note: '都市、户外自然、天气氛围光影', samples: [
        { id: 'public-general-city-video', name: '城市道路_运镜参考.mp4', type: 'video', src: 'assets/videos/ref-zero.mp4', poster: 'assets/covers-real/ls8-side.jpg' },
      ] },
      { name: '品牌标准镜头语言', note: '地面机位、航拍机位、车载POV与特殊机位' },
      { name: '通用平面与后期调性规范', note: '海报构图模板、版式字体、光影质感' },
    ] },
    ...catalogModels.map(model => ({ name: `智己${model}`, children: [
      { name: '车辆标准Beauty Shot实拍素材库', note: '外观、内饰、细节、静态氛围', ...(model === 'LS8' ? { samples: [
        { id: 'public-ls8-exterior', name: 'LS8_外观主视觉.jpg', type: 'image', src: 'assets/covers-real/ls8-hero.jpg', description: '人物站在画面右侧，左侧以斜俯视角展示 LS8 的车顶和前脸。' },
        { id: 'public-ls8-interior', name: 'LS8_内饰细节.jpg', type: 'image', src: 'assets/covers-real/ls8-interior.jpg', description: '深色背景中的车头正面特写，展示贯穿式灯带与两侧灯组。' },
      ] } : {}) },
      { name: model === 'LS9' ? '动态车拍｜运镜&路跑参考【旷野航拍重点】' : '动态车拍｜运镜&路跑参考', ...(model === 'LS8' ? { samples: [
        { id: 'public-ls8-motion-video', name: 'LS8_门店介绍视频.mp4', type: 'video', src: 'assets/videos/film-ls8-store.mp4', poster: 'assets/covers-real/portrait/ls8-review-cover.jpg' },
      ] } : model === 'L6' ? { samples: [
        { id: 'public-l6-motion-video', name: 'L6_城市试驾视频.mp4', type: 'video', src: 'assets/videos/film-ls6-male.mp4', poster: 'assets/covers-real/portrait/xhs-l6-analysis.jpg' },
      ] } : {}) },
      { name: `场景适配参考【${({ L6: '都市/艺术街区', LS6: '城市+轻户外', LS8: '湖畔露营/近郊', LS9: '雅丹/山海旷野' })[model]}】` },
      { name: '平面海报物料参考' },
      { name: '外网对标灵感【B类】' },
    ] })),
    { name: '创意对标', children: [{ name: '高端汽车TVC对标&运镜拆解' }, { name: 'CG机械解构参考库' }, { name: '海外汽车商业摄影参考' }, { name: '特殊光影&质感专项参考' }] },
  ];

  const vehicleCategoryId = 'catalog-vehicles';
  const modelRoots = seedCatalog.splice(1, catalogModels.length);
  modelRoots.forEach((model, index) => { model.id = 'catalog-' + (index + 2); });
  seedCatalog.splice(1, 0, { id:vehicleCategoryId, name:'车型素材', children:modelRoots });
  seedCatalog[0].id = 'catalog-1';
  seedCatalog[2].id = 'catalog-6';
  seedCatalog.push({ id:'catalog-7', name:'数字人素材' });

  const folderSeed = [];
  const assetSeed = [];
  function flattenSeed(nodes, parent = '') {
    nodes.forEach((node, index) => {
      const key = node.id || (parent || 'catalog') + '-' + (index + 1);
      folderSeed.push({ id:key, name: node.name, note: node.note || '', parent, order: index });
      (node.samples || []).forEach((sample, order) => assetSeed.push({ ...sample, folder: key, order, added: 0 }));
      flattenSeed(node.children || [], key);
    });
  }
  flattenSeed(seedCatalog);
  const exampleParentId = 'public-ls8-exterior';
  const exampleGroupId = 'public-ls8-exterior-group';
  const exampleChildren = [
    { id: 'public-ls8-exterior-profile', name: 'LS8_车身侧面.jpg', src: 'assets/covers-real/ls8-exterior.jpg', description: '暖光沿车侧铺开，可参考侧窗线条、轮毂与车身在画面中的比例。' },
    { id: 'public-ls8-exterior-overview', name: 'LS8_斜俯视角.jpg', src: 'assets/covers-real/ls8-side.jpg', description: '从右前方俯看整车，车身下方留有尺寸标注空间。' },
  ];
  const mockAssetSeed = [
    { id:'demo-people-portrait-pending', name:'示例_人物形象参考.png', type:'image', src:'assets/digital-humans/previews/知性优雅.png', description:'示例数据：自然光下的人物形象与妆发参考。', folder:'catalog-1-2-1', order:10, added:0, reviewStatus:'pending', submittedAt:1764547200000, aiTags:['人物参考','形象气质','自然光'] },
    { id:'demo-people-outfit-pending', name:'示例_日常穿搭参考.png', type:'image', src:'assets/digital-humans/previews/学院运动.png', description:'示例数据：简洁运动造型，供服装搭配审核使用。', folder:'catalog-1-2-2', order:10, added:0, reviewStatus:'pending', submittedAt:1764547200000, aiTags:['造型场景','运动风','人物参考'] },
    { id:'demo-people-motion-pending', name:'示例_人物动作参考.mp4', type:'video', src:'assets/videos/film-ls6-male.mp4', poster:'assets/covers-real/portrait/xhs-l6-analysis.jpg', description:'示例数据：人物走位与镜头节奏参考。', folder:'catalog-1-2-3', order:10, added:0, reviewStatus:'pending', submittedAt:1764547200000, aiTags:['人物动作','镜头节奏','视频参考'] },
    { id:'demo-people-portrait-rejected', name:'示例_妆发气质参考.png', type:'image', src:'assets/digital-humans/previews/摩登机车.png', description:'示例数据：妆发方向参考。', folder:'catalog-1-2-1', order:11, added:0, reviewStatus:'rejected', submittedAt:1764460800000, reviewedAt:1764547200000, reviewReason:'示例驳回：请补充人物妆发与服装的说明。', aiTags:['人物参考','妆发','摩登'] },
    { id:'demo-city-ambience-audio', name:'示例_城市夜景氛围.mp3', type:'audio', src:'assets/digital-humans/日系松弛-音色.mp3', description:'示例数据：城市夜景短片的声音氛围参考。', folder:'catalog-1-3', order:10, added:0, reviewStatus:'published', aiTags:['城市夜景','氛围音频','示例'] },
    { id:'demo-ls8-interior-pending', name:'示例_LS8内饰光影.jpg', type:'image', src:'assets/covers-real/ls8-interior.jpg', description:'示例数据：内饰材质与灯光层次参考。', folder:'catalog-2-1', order:10, added:0, reviewStatus:'pending', submittedAt:1764547200000, aiTags:['LS8','内饰','光影'] },
    { id:'demo-ls8-drive-video', name:'示例_LS8城市道路.mp4', type:'video', src:'assets/videos/ref-zero.mp4', poster:'assets/covers-real/ls8-side.jpg', description:'示例数据：车辆通过城市道路的运镜参考。', folder:'catalog-2-2', order:10, added:0, reviewStatus:'published', aiTags:['LS8','城市道路','运镜'] },
    { id:'demo-creative-reference-pending', name:'示例_汽车广告构图.jpg', type:'image', src:'assets/covers-real/ls9-hero.jpg', description:'示例数据：逆光环境中的车辆构图方向。', folder:'catalog-6-1', order:10, added:0, reviewStatus:'pending', submittedAt:1764547200000, aiTags:['汽车广告','构图','逆光'] }
  ];

  // Use the surviving parent and its current folder when upgrading a customized catalog.
  function exampleFor(parent) {
    return {
      group: { id: exampleGroupId, name: 'LS8 外观拍摄参考', folder: parent.folder, order: parent.order },
      children: exampleChildren.map((image, order) => ({
        ...image, folder: parent.folder, type: 'image', order, added: 0, groupId: exampleGroupId, parentId: parent.id,
      })),
    };
  }
  const example = exampleFor(assetSeed.find(item => item.id === exampleParentId));
  // Additive design examples use separate IDs so existing uploads and edits survive upgrades.
  const designGroupId = 'design-public-exterior-group';
  const designFolder = 'catalog-4-1';
  const previousDesignFolder = 'catalog-1-1-1';
  const designImage = name => 'assets/public-design/' + name + '.png';
  const designText = '以参考图中的车型为主角，拍一张山地公路品牌海报。低机位捕捉车头斜前方，远山压低在地平线……';
  const designAssets = [
    {id:'group-main',name:'LS8 外观主视觉.jpg',type:'image',src:designImage('group-main'),groupId:designGroupId,designOrder:0,keywords:['智己LS8','人物','汽车']},
    {id:'group-profile',name:'LS8 车身侧面.jpg',type:'image',src:designImage('group-profile'),groupId:designGroupId,parentId:'design-public-group-main',designOrder:0},
    {id:'group-overview',name:'LS8 斜俯视角.jpg',type:'image',src:designImage('road'),groupId:designGroupId,parentId:'design-public-group-main',designOrder:0},
    {id:'road',name:'城市道路_运镜参考.mp4',type:'video',src:'assets/videos/ref-zero.mp4',poster:designImage('road'),designOrder:1,keywords:['汽车','动态拍摄']},
    {id:'ls8-brand',name:'品牌视觉.jpg',type:'image',src:designImage('group-main'),designOrder:2,keywords:['智己LS8','品牌视觉','人物','氛围光影']},
    {id:'road-prompt',name:'公路海报提示词.md',type:'text',src:'assets/public-design/road-prompt.md',text:designText,designOrder:3,keywords:['摄影']},
    {id:'store',name:'门店介绍视频.mp4',type:'video',src:'assets/videos/film-ls8-store.mp4',poster:designImage('store'),designOrder:4,keywords:['智己LS8','汽车','动态拍摄']},
    {id:'ls9-brand',name:'品牌视觉.jpg',type:'image',src:designImage('ls9'),designOrder:5,keywords:['智己LS9','品牌视觉','氛围光影','户外场景']},
    {id:'interior',name:'内饰细节.jpg',type:'image',src:designImage('interior'),designOrder:6,keywords:['智己LS8','汽车内饰','汽车']},
    {id:'night-audio',name:'城市夜景氛围.mp3',type:'audio',src:'assets/digital-humans/日系松弛-音色.mp3',designOrder:7,keywords:['城市夜景','氛围音频','示例']},
    {id:'road-example',name:'示例_城市道路.mp4',type:'video',src:'assets/videos/ref-zero.mp4',poster:designImage('road'),designOrder:8,hideTags:true},
    ...[['casual','日系松弛'],['sport','学院运动'],['moto','摩登机车']].map(([key,name],index)=>({id:'person-'+key,name,type:'person',src:designImage('person-'+key),preview:designImage('person-'+key),photos:{half:'assets/digital-humans/previews/'+name+'.png',views:'assets/digital-humans/three-views/'+name+'.png'},voiceSrc:'assets/digital-humans/'+name+'-音色.mp3',designOrder:9+index,hideTags:true}))
  ].map((item,index)=>({...item,id:'design-public-'+item.id,folder:designFolder,order:index,added:Date.UTC(2026,7,1),createdAt:Date.UTC(2026,7,1),reviewStatus:'published'}));
  const designGroups = [{id:designGroupId,name:'LS8 外观拍摄参考',folder:designFolder,order:0,designOrder:0}];
  const galleryDemoGroup = {
    id: 'design-public-ls8-gallery-demo', name: 'LS8 多图预览示例', folder: designFolder, order: 1, designOrder: 0.5
  };
  const galleryDemoAssets = [
    designImage('group-main'),
    designImage('group-profile'),
    designImage('road'),
    'assets/covers-real/ls8-hero.jpg',
    'assets/covers-real/ls8-side.jpg',
    'assets/covers-real/ls8-exterior.jpg',
    'assets/night-batch-examples/ls8-front.jpg',
    'assets/night-batch-examples/ls8-cockpit.jpg',
    designImage('interior'),
    'assets/covers-real/ls8-interior.jpg',
    designImage('store'),
    'assets/covers-real/portrait/ls8-review-cover.jpg',
    'assets/covers-real/portrait/real-ls8-family.jpg',
    'assets/asset-picker/public-ls8.png',
    'assets/graphic-mock-cars/ls8-mock-v1.png',
  ].map((src, order, images) => ({
    id: `${galleryDemoGroup.id}-${order + 1}`,
    name: `LS8 多图参考 ${String(order + 1).padStart(2, '0')}.${src.split('.').at(-1)}`,
    description: order === 0 ? `${images.length} 张 LS8 参考图，用于体验缩略图分组切换。` : '',
    type: 'image', src, folder: galleryDemoGroup.folder, order,
    groupId: galleryDemoGroup.id, parentId: order ? `${galleryDemoGroup.id}-1` : '',
    added: Date.UTC(2026, 7, 1), reviewStatus: 'published', keywords: ['智己LS8', '示例'],
  }));
  const ls9ShotAssets = [
  {
    "id": "public-ls9-shot-01",
    "name": "LS9_前排座舱与仪表台.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-01.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-01.jpg",
    "description": "智己LS9产品实拍：前排座舱与仪表台",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "前排座舱",
      "仪表台"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 5.367,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 0,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-02",
    "name": "LS9_前灯组_灯带与灯腔细节.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-02.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-02.jpg",
    "description": "智己LS9产品实拍：前灯组_灯带与灯腔细节",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "前灯组",
      "灯带",
      "灯腔细节"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 3.733,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 1,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-03",
    "name": "LS9_方向盘操作与车轮转向.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-03.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-03.jpg",
    "description": "智己LS9产品实拍：方向盘操作与车轮转向",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "方向盘操作",
      "车轮转向"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 5.983,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 2,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-04",
    "name": "LS9_车头与整车前侧.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-04.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-04.jpg",
    "description": "智己LS9产品实拍：车头与整车前侧",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "车头",
      "整车前侧"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 5.0,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 3,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-05",
    "name": "LS9_中控屏_双杯架与实体按键.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-05.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-05.jpg",
    "description": "智己LS9产品实拍：中控屏_双杯架与实体按键",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "中控屏",
      "双杯架",
      "实体按键"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 4.567,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 4,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-06",
    "name": "LS9_贯穿尾灯与车标.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-06.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-06.jpg",
    "description": "智己LS9产品实拍：贯穿尾灯与车标",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "贯穿尾灯",
      "车标"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 3.333,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 5,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-07",
    "name": "LS9_车机控制_菜单与内容切换.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-07.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-07.jpg",
    "description": "智己LS9产品实拍：车机控制_菜单与内容切换",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "车机控制",
      "菜单",
      "内容切换"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 6.083,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 6,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-08",
    "name": "LS9_车身侧面与轮毂.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-08.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-08.jpg",
    "description": "智己LS9产品实拍：车身侧面与轮毂",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "车身侧面",
      "轮毂"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 4.0,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 7,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-09",
    "name": "LS9_三维地图_拖动与缩放.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-09.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-09.jpg",
    "description": "智己LS9产品实拍：三维地图_拖动与缩放",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "三维地图",
      "拖动",
      "缩放"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 5.95,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 8,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-10",
    "name": "LS9_二排座舱空间.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-10.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-10.jpg",
    "description": "智己LS9产品实拍：二排座舱空间",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "二排座舱空间"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 3.083,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 9,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-11",
    "name": "LS9_车尾后侧全景.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-11.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-11.jpg",
    "description": "智己LS9产品实拍：车尾后侧全景",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "车尾后侧全景"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 3.583,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 10,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-12",
    "name": "LS9_车顶与车侧感知硬件.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-12.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-12.jpg",
    "description": "智己LS9产品实拍：车顶与车侧感知硬件",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "车顶",
      "车侧感知硬件"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 5.433,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 11,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-13",
    "name": "LS9_二排座椅_扶手与皮面纹理.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-13.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-13.jpg",
    "description": "智己LS9产品实拍：二排座椅_扶手与皮面纹理",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "二排座椅",
      "扶手",
      "皮面纹理"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 5.417,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 12,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-14",
    "name": "LS9_后排娱乐屏_外观与点击播放.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-14.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-14.jpg",
    "description": "智己LS9产品实拍：后排娱乐屏_外观与点击播放",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "后排娱乐屏",
      "外观",
      "点击播放"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 4.55,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 13,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-15",
    "name": "LS9_座舱音响_门板与顶棚扬声器.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-15.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-15.jpg",
    "description": "智己LS9产品实拍：座舱音响_门板与顶棚扬声器",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "座舱音响",
      "门板",
      "顶棚扬声器"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 3.5,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 14,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-16",
    "name": "LS9_车载冰箱_打开状态.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-16.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-16.jpg",
    "description": "智己LS9产品实拍：车载冰箱_打开状态",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "车载冰箱",
      "打开状态"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 3.067,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 15,
    "added": 1797033600000,
    "reviewStatus": "published"
  },
  {
    "id": "public-ls9-shot-17",
    "name": "LS9_门板绗缝与立柱拉手.mp4",
    "type": "video",
    "src": "assets/videos/ls9-shots/ls9-shot-17.mp4",
    "poster": "assets/videos/ls9-shots/ls9-shot-17.jpg",
    "description": "智己LS9产品实拍：门板绗缝与立柱拉手",
    "keywords": [
      "LS9",
      "智己LS9",
      "产品实拍",
      "门板绗缝",
      "立柱拉手"
    ],
    "modelYear": [
      "LS9"
    ],
    "duration": 3.2,
    "width": 1080,
    "height": 1920,
    "folder": "catalog-5-1",
    "order": 16,
    "added": 1797033600000,
    "reviewStatus": "published"
  }
];
  const mockDescription = item => {
    const name = String(item.name || '未命名素材').replace(/\.[^.]+$/u, '');
    const copy = {
      image: `图片素材「${name}」，用于参考画面构图、主体表现和视觉氛围。`,
      video: `视频素材「${name}」，用于参考画面内容、镜头运动和节奏表现。`,
      audio: `音频素材「${name}」，用于参考声音氛围和表达节奏。`,
      text: `文本素材「${name}」，用于参考文案结构和表达方式。`,
      person: `数字人素材「${name}」，用于参考人物形象和表达风格。`,
    };
    return copy[item.type] || `公共素材「${name}」的内容参考。`;
  };
  const withMockDescription = item => (typeof item.description === 'string' && item.description.trim()) ||
    (typeof item.content === 'string' && item.content.trim()) ? item : { ...item, description: mockDescription(item) };
  const defaultCatalog = {
    folders: folderSeed,
    groups: [example.group, ...designGroups, galleryDemoGroup],
    assets: [...assetSeed.map(item => item.id === exampleParentId ? { ...item, groupId: exampleGroupId } : item), ...example.children,...designAssets,...ls9ShotAssets,...galleryDemoAssets].map(withMockDescription),
  };
  let database;
  const objectURLs = new Map();
  const views = new WeakMap();
  const listeners = new Set();
  const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel('im-canvas-public-library-v1') : null;
  const id = () => globalThis.crypto?.randomUUID?.() || 'im-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const request = operation => new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });

  function openLibrary() {
    if (!database) database = new Promise((resolve, reject) => {
      const opening = indexedDB.open('im-canvas-public-library', 8);
      opening.onupgradeneeded = event => {
        const db = opening.result;
        const tx = opening.transaction;
        if (event.oldVersion < 2) {
          const groups = db.createObjectStore('groups', { keyPath: 'id' });
          if (!event.oldVersion) {
            const folders = db.createObjectStore('folders', { keyPath: 'id' });
            const assets = db.createObjectStore('assets', { keyPath: 'id' });
            db.createObjectStore('blobs');
            defaultCatalog.folders.forEach(item => folders.add(item));
            defaultCatalog.assets.forEach(item => assets.add(item));
            defaultCatalog.groups.forEach(item => groups.add(item));
          } else {
            const assets = tx.objectStore('assets');
            for (const seed of assetSeed.filter(item => item.type === 'image')) {
              const lookup = assets.get(seed.id);
              lookup.onsuccess = () => {
                const asset = lookup.result;
                if (!asset || asset.type !== 'image') return;
                asset.description ??= seed.description;
                if (asset.id === exampleParentId) {
                  const { group, children } = exampleFor(asset);
                  asset.groupId = group.id;
                  groups.add(group);
                  children.forEach(child => assets.add(child));
                }
                assets.put(asset);
              };
            }
          };
        }
        if (event.oldVersion < 3) {
          const folders = tx.objectStore('folders');
          const folderRead = folders.getAll();
          folderRead.onsuccess = () => {
            const existing = folderRead.result;
            let vehicleRoot = existing.find(item => item.id === vehicleCategoryId) ||
              existing.find(item => item.parent === '' && item.name === '车型素材');
            if (!vehicleRoot) vehicleRoot = { id:vehicleCategoryId, name:'车型素材', note:'', parent:'', order:1 };
            vehicleRoot.parent = '';
            vehicleRoot.order = 1;
            folders.put(vehicleRoot);

            const models = existing.filter(item => item.id !== vehicleRoot.id && item.parent === '' &&
              (/^catalog-[2-5]$/.test(item.id) || /^(?:智己\s*)?LS?\d{1,2}$/i.test(item.name.normalize('NFKC').trim())));
            models.forEach((model, index) => {
              model.parent = vehicleRoot.id;
              model.order = index;
              folders.put(model);
            });

            let peopleRoot = existing.find(item => item.id === 'catalog-7') ||
              existing.find(item => item.parent === '' && item.name === '数字人素材');
            if (!peopleRoot) peopleRoot = { id:'catalog-7', name:'数字人素材', note:'', parent:'', order:6 };
            peopleRoot.parent = '';
            peopleRoot.order = 6;
            folders.put(peopleRoot);

            const assets = tx.objectStore('assets');
            const assetRead = assets.getAll();
            assetRead.onsuccess = () => {
              const groups = new Map();
              for (const asset of assetRead.result) {
                if (!asset.groupId) continue;
                if (!groups.has(asset.groupId)) groups.set(asset.groupId, []);
                groups.get(asset.groupId).push(asset);
              }
              for (const members of groups.values()) {
                const mains = members.filter(item => !item.parentId).sort((a,b) =>
                  a.order - b.order || a.name.localeCompare(b.name, 'zh-CN'));
                const main = mains[0];
                if (!main || mains.length < 2) continue;
                const secondaryIds = new Set(mains.slice(1).map(item => item.id));
                for (const member of members) {
                  if (!secondaryIds.has(member.id) && !secondaryIds.has(member.parentId)) continue;
                  member.parentId = main.id;
                  assets.put(member);
                }
              }
            };
          };
        }
        if (event.oldVersion < 4) {
          const assets = tx.objectStore('assets');
          const keys = assets.getAllKeys();
          keys.onsuccess = () => {
            const existing = new Set(keys.result);
            mockAssetSeed.forEach(item => { if (!existing.has(item.id)) assets.add(item); });
          };
        }
        if (event.oldVersion < 5) {
          const folders = tx.objectStore('folders').get(designFolder);
          folders.onsuccess = () => {
            if (!folders.result) return;
            for (const [name,seeds] of [['assets',designAssets],['groups',designGroups]]) {
              const store = tx.objectStore(name), keys = store.getAllKeys();
              keys.onsuccess = () => {
                const existing = new Set(keys.result);
                seeds.forEach(seed => { if (!existing.has(seed.id)) store.add(seed); });
              };
            }
          };
        }
        if (event.oldVersion > 0 && event.oldVersion < 6) {
          const folder = tx.objectStore('folders').get(designFolder);
          folder.onsuccess = () => {
            if (!folder.result) return;
            for (const [name, seeds] of [['assets', designAssets], ['groups', designGroups]]) {
              const store = tx.objectStore(name);
              for (const { id } of seeds) {
                const lookup = store.get(id);
                lookup.onsuccess = () => {
                  const record = lookup.result;
                  if (record?.folder === previousDesignFolder) store.put({ ...record, folder:designFolder });
                };
              }
            }
          };
        }
        if (event.oldVersion > 0 && event.oldVersion < 7) {
          const store = tx.objectStore('assets');
          for (const item of ls9ShotAssets) {
            const lookup = store.get(item.id);
            lookup.onsuccess = () => { if (!lookup.result) store.add(item); };
          }
        }
        if (event.oldVersion > 0 && event.oldVersion < 8) {
          const folder = tx.objectStore('folders').get(galleryDemoGroup.folder);
          folder.onsuccess = () => {
            if (!folder.result) return;
            for (const [name, records] of [['groups', [galleryDemoGroup]], ['assets', galleryDemoAssets]]) {
              const store = tx.objectStore(name);
              for (const record of records) {
                const lookup = store.get(record.id);
                lookup.onsuccess = () => { if (!lookup.result) store.add(record); };
              }
            }
          };
        }
      };
      opening.onsuccess = () => {
        opening.result.onversionchange = () => { opening.result.close(); database = null; };
        resolve(opening.result);
      };
      opening.onerror = () => { database = null; reject(opening.error); };
    });
    return database;
  }

  function notify() {
    window.dispatchEvent(new Event('im-library-change'));
    for (const refresh of listeners) refresh();
  }
  if (changes) changes.onmessage = notify;

  async function readRecords() {
    try {
      const db = await openLibrary();
      const stores = ['folders', 'assets', 'groups'];
      const tx = db.transaction([...stores, 'blobs']);
      const [folders, assets, groups] = await Promise.all(stores.map(store => request(tx.objectStore(store).getAll())));
      const present = new Set(assets.map(item => item.id));
      objectURLs.forEach((url, key) => {
        if (!present.has(key)) { URL.revokeObjectURL(url); objectURLs.delete(key); }
      });
      if (assets.some(item => !item.src && !objectURLs.has(item.id))) {
        const files = tx.objectStore('blobs');
        await Promise.all(assets.filter(item => !item.src && !objectURLs.has(item.id)).map(async item => {
          const blob = await request(files.get(item.id));
          if (blob && !objectURLs.has(item.id)) objectURLs.set(item.id, URL.createObjectURL(blob));
        }));
      }
      return { folders, groups, assets: assets.map(item => ({ ...withMockDescription(item), src: item.src || objectURLs.get(item.id) || '' })) };
    } catch {
      return { ...defaultCatalog, readOnly: true };
    }
  }

  // Read and validate against the current records inside the same write transaction.
  async function commit(edit) {
    const db = await openLibrary();
    const invalidatedBlobs = new Set();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['folders', 'assets', 'groups', 'blobs'], 'readwrite');
      const folders = tx.objectStore('folders');
      const assets = tx.objectStore('assets');
      const groups = tx.objectStore('groups');
      let failure;
      tx.oncomplete = resolve;
      tx.onabort = () => reject(failure || tx.error || new Error('保存失败，请重试'));
      Promise.all([folders, assets, groups].map(store => request(store.getAll()))).then(([dirs, files, groupRecords]) => {
        edit({ dirs, files, groupRecords, folders, assets, groups, blobs: tx.objectStore('blobs'), invalidateBlob:key => invalidatedBlobs.add(key) });
      }).catch(error => { failure = error; tx.abort(); });
    });
    invalidatedBlobs.forEach(key => {
      const url = objectURLs.get(key);
      if (url) URL.revokeObjectURL(url);
      objectURLs.delete(key);
    });
    notify();
    changes?.postMessage(true);
  }

  const ordered = (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'zh-CN');
  // Records created before review was introduced remain published.
  const isPublished = item => !item.reviewStatus || item.reviewStatus === 'published';
  const pendingReview = () => ({ reviewStatus:'pending', submittedAt:Date.now(), reviewedAt:null, reviewReason:'' });
  const childrenOf = (dirs, parent) => dirs.filter(folder => folder.parent === parent).sort(ordered);
  const hasSubfolders = (dirs, key) => dirs.some(folder => folder.parent === key);
  const categories = [
    { key:'all', name:'全部', glyph:'grid' },
    { key:'general', name:'通用素材', glyph:'folder' },
    { key:'vehicle', name:'车型素材', glyph:'vehicle' },
    { key:'creative', name:'创意对标', glyph:'image' },
    { key:'people', name:'数字人', glyph:'people' }
  ];
  const categoryViewActions = {
    general:'library.view.general', vehicle:'library.view.vehicle',
    creative:'library.view.creative', people:'library.view.people'
  };
  function canViewCategory(key) {
    const action = categoryViewActions[key];
    return !action || typeof window.IMAccess?.can !== 'function' || window.IMAccess.can(action);
  }
  const vehicleSessionKey = 'im.canvas.publicLibrary.vehicle';
  let rememberedModelId = '';
  try { rememberedModelId = sessionStorage.getItem(vehicleSessionKey) || ''; } catch { /* Keep the choice in memory when browser storage is unavailable. */ }
  function rememberModel(modelId) {
    rememberedModelId = modelId;
    try {
      if (modelId) sessionStorage.setItem(vehicleSessionKey, modelId);
      else sessionStorage.removeItem(vehicleSessionKey);
    } catch { /* The current page can still reuse the choice. */ }
  }
  function rootCategory(folder) {
    if (folder.id === 'catalog-1') return 'general';
    if (folder.id === vehicleCategoryId || folder.name === '车型素材' || folder.parent === vehicleCategoryId) return 'vehicle';
    if (folder.id === 'catalog-6') return 'creative';
    if (folder.id === 'catalog-7') return 'people';
    if (/^catalog-[2-5]$/.test(folder.id) || /^(?:智己\s*)?LS?\d{1,2}$/i.test(folder.name.normalize('NFKC').trim())) return 'vehicle';
    if (folder.name === '创意对标') return 'creative';
    if (folder.name === '数字人素材') return 'people';
    return 'general';
  }
  const descendants = (dirs, parent) => {
    const result = [], seen = new Set(), pending = [parent];
    while (pending.length) {
      const id = pending.pop();
      if (seen.has(id)) continue;
      seen.add(id); result.push(id);
      const children = childrenOf(dirs, id);
      for (let index = children.length - 1; index >= 0; index--) pending.push(children[index].id);
    }
    return result;
  };
  function folderPath(dirs, key) {
    const byId = new Map(dirs.map(folder => [folder.id, folder]));
    const path = [], seen = new Set();
    let folder = byId.get(key);
    while (folder && !seen.has(folder.id)) {
      seen.add(folder.id); path.push(folder);
      folder = byId.get(folder.parent);
    }
    return path.reverse();
  }
  function treeRows(dirs, parent = '', depth = 0) {
    return childrenOf(dirs, parent).flatMap(folder => [{ ...folder, depth }, ...treeRows(dirs, folder.id, depth + 1)]);
  }

  const calendarValue = date => date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
  const filterLabels = [
    ['date', '创建年月'], ['series', '车系'], ['model', '车型分类'], ['year', '年款'], ['color', '车系颜色'],
    ['point', '产品点'], ['scene', '用车场景'], ['stage', '营销阶段'], ['materialType', '素材类型'],
    ['format', '素材格式'], ['partner', '合作联名'], ['department', '产出部门'], ['dimensions', '素材尺寸']
  ];
  const pillFacets = new Set(['series', 'model', 'year', 'color', 'stage', 'partner', 'department', 'dimensions']);
  const singlePillFacets = new Set(['series', 'model', 'year']);
  const facetOptions = {
    series:['LS9','LS8','LS6','LS7','L6','L7'],
    model:['增程','纯电','剧院版','改制激光雷达','未改制激光雷达'],
    year:['2027','2026','2025'],
    department:['ATL','Studio','抖音','小红书','矩阵内容','三垂'],
    color:['红','黑','茶','金','白'],
    point:['四轮/后轮转向','防晒天幕','智驾','续航','外观','大厂','线控','好开','内饰','音响/B&O','机械按摩','静谧','豪华','IMclaw','空间','座舱'],
    format:['图片','视频','音频','数字人','数字人音色','提示词+成品','JPG','JPEG','TIFF','HEIC','PSB','MP4','MOV','MKV','AVI','PNG','RAW','MP3'],
    dimensions:['横版','竖版'],
    stage:['静态','动态','上市预热','上市','平销','权益促销'],
    materialType:['CG','实拍','TVC','KV','官方海报','达人','矩阵实拍','媒体','垂媒','导购','竞品','发布会','权益海报','竞品案例','AIGC','直播切片','社群热点','门店火爆','交付','Teaser'],
    partner:['JimmyChoo','明星','Doe','Rains','Outopia','其他'],
    scene:['长途','短途','城市','家庭','春季','夏季','秋季','冬季','户外','赛道','一把掉头','魔鬼停车场','单车','双车','多车','地标']
  };
  const extensibleFacets = new Set(['year', 'point', 'partner']);
  // The general library only contains images and videos. Reference pickers also support other media.
  const generalFacetOptions = {
    ...facetOptions,
    series:[...facetOptions.series, '多车型'],
    department:[...facetOptions.department, '海外'],
    format:['图片','视频','JPG','JPEG','PNG','WEBP','GIF','BMP','AVIF','TIF','TIFF','HEIC','HEIF','MP4','MOV','WEBM','MKV','AVI']
  };
  function filterFields(category, records, facets) {
    const options = category === 'vehicle' ? generalFacetOptions : facetOptions;
    const compact = ['general','creative'].includes(category);
    const multiSeries = facets.get('series')?.includes('多车型');
    return filterLabels.filter(([key]) => {
      if (compact) return !['model','year','color','point'].includes(key);
      return !multiSeries || !['model','year'].includes(key);
    }).map(([key, label]) => {
      const extend = extensibleFacets.has(key) || (key === 'format' && ['vehicle','reference'].includes(category));
      const extra = extend ? records.flatMap(record => record[key] || []).sort((a,b) => a.localeCompare(b,'zh-CN')) : [];
      const choices = new Set([...(options[key] || []), ...extra, ...(facets.get(key) || [])]);
      if (category === 'reference' && key === 'series') choices.add('多车型');
      return { key, label, choices:[...choices] };
    });
  }
  function facetValues(item, path, generalAttributes) {
    const attributes = generalAttributes || productAttributes(item, path);
    const extension = (item.name || '').match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toUpperCase();
    const date = creationTime(item) ? new Date(creationTime(item)) : null;
    const energyTags = [
      ...parseKeywords(item.vehicleEnergy), ...parseKeywords(item.energyType),
      ...parseKeywords(item.vehicleModel), ...parseKeywords(item.modelType),
      ...parseKeywords(item.productAttributes?.energyType), ...parseKeywords(item.productAttributes?.modelType),
      ...assetTags(item, path)
    ];
    const modelCode = attributes.series === '多车型' ? '多车型' : attributes.series.match(/LS?\d{1,2}/i)?.[0]?.toUpperCase();
    const modelType = [...facetOptions.model].sort((a, b) => b.length - a.length).find(option => energyTags.some(value =>
      value.replace(/\s+/g, '').includes(option.replace(/\s+/g, ''))));
    return {
      series:modelCode ? [modelCode] : [],
      model:generalAttributes && item.vehicleEnergy != null ? parseKeywords(item.vehicleEnergy) : modelType ? [modelType] : [],
      year:parseKeywords(String(item.modelYear || '').match(/\b20\d{2}\b/g) || []), point:parseKeywords(attributes.productPoint),
      stage:parseKeywords(item.marketingStage),
      format:generalAttributes ? parseKeywords([labelByType[item.type], ...parseKeywords(item.assetFormat || extension)])
        : parseKeywords([extension, labelByType[item.type], ...parseKeywords(item.assetFormat)].filter(Boolean)),
      materialType:parseKeywords(item.materialType),
      partner:parseKeywords(item.partner), scene:parseKeywords(assetScene(item)), department:parseKeywords(item.department),
      dimensions:generalAttributes && item.dimensions ? parseKeywords(item.dimensions)
        : parseKeywords([item.dimensions || (item.width && item.height ? item.width + ' × ' + item.height : ''), item.width && item.height ? (item.width >= item.height ? '横版' : '竖版') : ''].filter(Boolean)),
      color:parseKeywords([attributes.exteriorColor, attributes.interiorColor].join('、')),
      date:date && Number.isFinite(date.getTime()) ? [calendarValue(date)] : []
    };
  }

  // AI-Mixcut web material-center/public-catalog.json, keyed by the original IDs.
  // Only overlay sample metadata. The files and existing canvas references stay local.
  const generalAssets = [
    {"id":"public-l6-motion-video","duration":82.64,"width":720,"height":1280,"usageCount":2,"description":"","series":"L6","modelYear":"2025","vehicleEnergy":"纯电","department":"三垂","marketingStage":"动态","materialType":"实拍","createdAt":1783481100000},
    {"id":"public-ls8-exterior","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍","createdAt":1784705400000,"width":2880,"height":1600,"usageCount":0},
    {"id":"public-ls8-interior","width":2592,"height":1332,"usageCount":1,"series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"静态","materialType":"实拍","createdAt":1784439600000},
    {"id":"public-ls8-motion-video","duration":89.472,"width":720,"height":1280,"usageCount":5,"description":"","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"抖音","marketingStage":"平销","materialType":"门店火爆","createdAt":1784080800000},
    {"id":"public-ls8-exterior-profile","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍","createdAt":1784705400000,"order":1,"width":1200,"height":964,"usageCount":0},
    {"id":"public-ls8-exterior-overview","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍","createdAt":1784705400000,"order":2,"width":2880,"height":1600,"usageCount":0},
    {"id":"design-public-group-main","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍","width":2880,"height":1600,"usageCount":0,"createdAt":1785542400000,"order":0},
    {"id":"design-public-group-profile","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍","width":1200,"height":964,"usageCount":0,"createdAt":1785542400000,"order":1},
    {"id":"design-public-group-overview","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍","width":2880,"height":1600,"usageCount":0,"createdAt":1785542400000,"order":2},
    {"id":"design-public-road","duration":89.458,"width":834,"height":1112,"usageCount":6,"description":"","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"矩阵内容","marketingStage":"动态","materialType":"矩阵实拍","createdAt":1785542400000,"order":3},
    {"id":"design-public-ls8-brand","width":2880,"height":1600,"usageCount":4,"description":"","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"ATL","marketingStage":"上市预热","materialType":"KV","createdAt":1785542400000,"order":4},
    {"id":"design-public-store","duration":89.472,"width":720,"height":1280,"usageCount":0,"description":"","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"抖音","marketingStage":"平销","materialType":"门店火爆","createdAt":1785542400000,"order":5},
    {"id":"design-public-ls9-brand","width":2880,"height":1600,"usageCount":0,"description":"","series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"ATL","marketingStage":"上市预热","materialType":"KV","createdAt":1785542400000,"order":6},
    {"id":"design-public-interior","width":2592,"height":1332,"usageCount":3,"description":"","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"静态","materialType":"实拍","createdAt":1785542400000,"order":7},
    {"id":"design-public-road-example","duration":89.458,"width":834,"height":1112,"usageCount":0,"description":"","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"矩阵内容","marketingStage":"动态","materialType":"矩阵实拍","createdAt":1785542400000,"order":8},
    {"id":"public-ls9-shot-01","usageCount":6,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-02","usageCount":1,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-03","usageCount":2,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-04","usageCount":0,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-05","usageCount":3,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-06","usageCount":2,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-07","usageCount":8,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-08","usageCount":1,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-09","usageCount":5,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-10","usageCount":0,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-11","usageCount":4,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-12","usageCount":2,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-13","usageCount":7,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-14","usageCount":2,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-15","usageCount":0,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-16","usageCount":1,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"public-ls9-shot-17","usageCount":3,"series":"LS9","modelYear":"2027","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍"},
    {"id":"design-public-ls8-gallery-demo-1","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"人物站在车身右侧，左侧展示车顶和前脸。","width":2880,"height":1600,"usageCount":0,"order":0},
    {"id":"design-public-ls8-gallery-demo-2","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":1200,"height":964,"usageCount":0,"order":1},
    {"id":"design-public-ls8-gallery-demo-3","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":2880,"height":1600,"usageCount":0,"order":2},
    {"id":"design-public-ls8-gallery-demo-4","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":2880,"height":1600,"usageCount":0,"order":3},
    {"id":"design-public-ls8-gallery-demo-5","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":2880,"height":1600,"usageCount":0,"order":4},
    {"id":"design-public-ls8-gallery-demo-6","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":1200,"height":964,"usageCount":0,"order":5},
    {"id":"design-public-ls8-gallery-demo-7","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":800,"height":1067,"usageCount":0,"order":6},
    {"id":"design-public-ls8-gallery-demo-8","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":800,"height":1067,"usageCount":0,"order":7},
    {"id":"design-public-ls8-gallery-demo-9","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":2592,"height":1332,"usageCount":0,"order":8},
    {"id":"design-public-ls8-gallery-demo-10","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":2592,"height":1332,"usageCount":0,"order":9},
    {"id":"design-public-ls8-gallery-demo-11","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":405,"height":720,"usageCount":0,"order":10},
    {"id":"design-public-ls8-gallery-demo-12","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":405,"height":720,"usageCount":0,"order":11},
    {"id":"design-public-ls8-gallery-demo-13","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":607,"height":1080,"usageCount":0,"order":12},
    {"id":"design-public-ls8-gallery-demo-14","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":96,"height":72,"usageCount":0,"order":13},
    {"id":"design-public-ls8-gallery-demo-15","series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"小红书","marketingStage":"上市预热","materialType":"官方海报","description":"","width":1536,"height":1024,"usageCount":0,"order":14},
    {"series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍","id":"public-ls8-exterior-details-1","groupId":"public-ls8-exterior-details","name":"LS8_前脸与引擎盖.jpg","type":"image","src":"assets/night-batch-examples/ls8-front.jpg","description":"从斜前方看车头，展厅灯光勾勒出引擎盖的曲面。","order":0,"folder":"catalog-4-1","added":1797935400000,"reviewStatus":"published","productPoint":"外饰","keywords":["智己LS8","外观细节","前脸与引擎盖"],"width":800,"height":1067,"usageCount":0},
    {"series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍","id":"public-ls8-exterior-details-2","groupId":"public-ls8-exterior-details","name":"LS8_贯穿式前灯.jpg","type":"image","src":"assets/covers-real/ls8-interior.jpg","description":"正面近景展示贯穿式灯带与两侧竖向灯组点亮时的效果。","order":1,"folder":"catalog-4-1","added":1797935400000,"reviewStatus":"published","productPoint":"外饰","keywords":["智己LS8","外观细节","贯穿式前灯"],"width":2592,"height":1332,"usageCount":0},
    {"series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍","id":"public-ls8-exterior-details-3","groupId":"public-ls8-exterior-details","name":"LS8_车侧与轮毂.jpg","type":"image","src":"assets/covers-real/ls8-exterior.jpg","description":"侧面视角展示车窗下沿、车身腰线和前后轮毂的比例。","order":2,"folder":"catalog-4-1","added":1797935400000,"reviewStatus":"published","productPoint":"外饰","keywords":["智己LS8","外观细节","车侧与轮毂"],"width":1200,"height":964,"usageCount":0},
    {"series":"LS8","modelYear":"2026","vehicleEnergy":"增程","department":"Studio","marketingStage":"上市","materialType":"实拍","id":"public-ls8-exterior-details-4","groupId":"public-ls8-exterior-details","name":"LS8_车顶轮廓.jpg","type":"image","src":"assets/covers-real/ls8-side.jpg","description":"从斜上方观察车顶与前挡风玻璃的衔接，以及车身两侧的轮廓。","order":3,"folder":"catalog-4-1","added":1797935400000,"reviewStatus":"published","productPoint":"外饰","keywords":["智己LS8","外观细节","车顶轮廓"],"width":2880,"height":1600,"usageCount":0}
  ];
  const generalGroups = [
    {"id":"public-ls8-exterior-group","description":"从主视觉、车身侧面和斜俯视角展示 LS8 的外观。","usageCount":2},
    {"id":"design-public-exterior-group","description":"从主视觉、车身侧面和斜俯视角展示 LS8 的外观。","usageCount":0},
    {"id":"design-public-ls8-gallery-demo","description":"LS8 外观、座舱与用车场景参考，包含横版和竖版图片。","usageCount":1},
    {"id":"public-ls8-exterior-details","name":"LS8外观细节","folder":"catalog-4-1","order":2,"description":"从前脸灯组到车侧轮廓，展示 LS8 的灯光设计、轮毂和车顶线条。","usageCount":0}
  ];

  // Project the front-end catalog without reseeding IndexedDB, resurrecting
  // deleted originals, or changing what the moderation tools see.
  function publicRecords(records) {
    const { folders } = records;
    const folderIds = new Set(folders.map(folder => folder.id));
    function overlay(key, updates) {
      const defaults = new Map(defaultCatalog[key].map(item => [item.id, item]));
      const items = new Map(records[key].map(item => [item.id, item]));
      for (const patch of updates) {
        const item = items.get(patch.id);
        const initial = defaults.get(patch.id);
        if (!item) {
          if (!initial && folderIds.has(patch.folder)) items.set(patch.id, patch);
          continue;
        }
        // Preserve user changes to metadata, including an explicitly edited description.
        const updated = { ...item };
        for (const [field, value] of Object.entries(patch)) {
          // IndexedDB clones arrays such as the old modelYear: ['LS9'].
          const stored = item[field], original = initial?.[field];
          const unchanged = stored === original || (Array.isArray(stored) && Array.isArray(original)
            && stored.length === original.length && stored.every((entry, i) => entry === original[i]));
          if (stored == null || unchanged) updated[field] = value;
        }
        items.set(item.id, updated);
      }
      return [...items.values()];
    }
    const groups = overlay('groups', generalGroups);
    const byGroup = new Map(groups.map(group => [group.id, group]));
    const modelPattern = catalogModelPattern(folders);
    const assets = overlay('assets', generalAssets).map(item => {
      if (!['image','video'].includes(item.type) || item.id === 'demo-ls8-drive-video') return item;
      const path = folderPath(folders, item.folder);
      if (!path.length || rootCategory(path[0]) !== 'vehicle') return item;
      const group = byGroup.get(item.groupId);
      const { title, tags } = assetCaption(item, path, modelPattern);
      const attrs = productAttributes(item, path);
      const keywords = assetTags(item, path);
      const description = [item.content, item.description, item.attributes?.['内容描述']].find(text => text?.trim()) || '';
      const referenceFacets = facetValues(item, path, attrs);
      const fields = [item.name, title, description, assetScene(item), group?.name, ...Object.values(attrs), ...Object.values(referenceFacets).flat(),
        ...tags, ...keywords, ...path.map(folder => folder.name)];
      const generalInfo = { title, description, group, attrs, fields };
      return { ...item, generalInfo, referenceFacets };
    });
    return { ...records, assets, groups };
  }

  const generalSorts = { recent:'最近创建', oldest:'最早创建', most:'使用最多', least:'使用最少' };
  const creationTime = item => new Date(item.createdAt || item.added || 0).getTime() || 0;
  function localTime(ms) {
    if (!ms) return '';
    const date = new Date(ms);
    return new Date(ms - date.getTimezoneOffset() * 60000).toISOString().slice(0,16).replace('T',' ');
  }
  const listTitle = title => title.replace(/\.[a-z0-9]{2,5}$/i, '');

  // Both surfaces pass their accessible files, after directory and permission checks.
  function generalCards(files, { query = '', type = '', facets = {}, sort = 'recent' } = {}) {
    const search = query.trim().toLocaleLowerCase();
    const matches = item => !search || item.generalInfo.fields.some(value => String(value || '').toLocaleLowerCase().includes(search));
    const { date, ...filters } = facets;
    const entries = Object.entries(filters).filter(([, choices]) => choices.length);
    const monthMatches = ms => !date?.length || date.includes(localTime(ms).slice(0,7));
    const usageSort = sort === 'most' || sort === 'least';
    const cards = [], series = new Map();
    function add(file, images, time) {
      const source = images ? file.generalInfo.group : file;
      const usage = source.usageCount ?? 0;
      const subtitle = usageSort ? '已使用 ' + usage + ' 次' : time ? localTime(time) + ' 创建' : '--';
      cards.push({ file, images, id:source.id, title:images ? source.name : listTitle(file.generalInfo.title),
        usage, time, subtitle, usageSort, designOrder:source.designOrder, order:source.order });
    }
    for (const file of files) {
      if (!file.generalInfo || !isPublished(file) || (type && file.type !== type)) continue;
      const group = file.generalInfo.group;
      const eligible = entries.every(([key, choices]) => choices.some(value => file.referenceFacets[key]?.includes(value)));
      if (group) {
        if (!series.has(group.id)) series.set(group.id, { images:[], matched:false });
        const bucket = series.get(group.id);
        bucket.images.push(file);
        bucket.matched ||= eligible;
        if (!search) continue;
      }
      const time = creationTime(file);
      if (eligible && monthMatches(time) && matches(file)) add(file, undefined, time);
    }
    for (const { images, matched } of series.values()) {
      if (!matched) continue;
      images.sort(ordered);
      const time = Math.max(...images.map(creationTime));
      if (monthMatches(time) && matches(images[0])) add(images[0], images, time);
    }
    return cards.sort((a,b) => {
      if (usageSort && a.usage !== b.usage) return sort === 'most' ? b.usage - a.usage : a.usage - b.usage;
      if (a.time !== b.time) {
        if (!a.time || !b.time) return Number(!!b.time) - Number(!!a.time);
        return sort === 'oldest' ? a.time - b.time : b.time - a.time;
      }
      return (a.designOrder ?? Infinity) - (b.designOrder ?? Infinity) ||
        Number(!!b.images) - Number(!!a.images) || a.order - b.order || a.id.localeCompare(b.id);
    });
  }

  // Match the web material center's inclusive date range for month-only records.
  function validityRows(file) {
    const fields = file.attributes || {};
    function day(value, end = false) {
      const match = /^(\d{4})[-年](\d{1,2})(?:[-月](\d{1,2}))?/.exec(value || '');
      if (!match) return '不限';
      const [, year, month, date] = match;
      const number = date || (end ? new Date(+year, +month, 0).getDate() : 1);
      return [year, month, number].map(n => String(n).padStart(2,'0')).join('-');
    }
    return [
      ['生效日期', day(file.effectiveAt ?? (file.effectTime || fields['生效日期'] || fields['有效期起'] || fields['生效时间']))],
      ['到期日期', day(file.expiresAt ?? (file.expireTime || fields['到期日期'] || fields['有效期止'] || fields['过期时间']), true)]
    ];
  }

  function generalDetail(file, images) {
    const { attrs, title, description, group } = file.generalInfo;
    const vehicle = [
      ['车系',attrs.series], ['车型年款',file.referenceFacets.year],
      ['车型分类',file.vehicleEnergy ?? file.referenceFacets.model]
    ];
    const content = item => {
      const { exteriorColor, interiorColor, productPoint } = item.generalInfo.attrs;
      return [['车系颜色',[exteriorColor, interiorColor].filter(Boolean).join('、')],
        ['产品点',productPoint], ['用车场景',assetScene(item)]];
    };
    const size = item => ['素材尺寸', item.dimensions || (item.width && item.height ? item.width >= item.height ? '横版' : '竖版' : '')];
    const format = item => ['素材格式', item.assetFormat || window.IMAssetDetail.format(item)];
    const department = ['产出部门',file.department];
    const stage = ['营销阶段',file.marketingStage || file.stage];
    const type = file.materialType || labelByType[file.type];
    const config = { header:'公共素材 / 通用', type:file.type, file, images, title:listTitle(title), description, general:true };
    if (images && group) {
      return { ...config, title:group.name, description:group.description ?? group.metadata?.description,
        rows:[...vehicle, department, stage, ['素材分类',type], ...validityRows(file)],
        imageInfo(image) {
          const info = image.generalInfo;
          return { title:listTitle(info.title), description:info.description, rows:[
            ...content(image), ['合作联名',image.partner], size(image), format(image),
            ['创建时间',localTime(creationTime(image))]] };
        }
      };
    }
    return { ...config, rows:[
      ...vehicle, ...content(file), stage, ['素材类型',type], format(file), ['合作联名',file.partner],
      department, size(file), ...validityRows(file), ['创建日期',localTime(creationTime(file)).slice(0,10)]
    ] };
  }

  function videoDuration(value) {
    if (!Number.isFinite(value)) return '';
    return [Math.floor(value / 60), Math.floor(value % 60)].map(part => String(part).padStart(2, '0')).join(':');
  }

  // The existing editor has three directory selectors. Represent deeper folders by their path.
  async function getCatalog({ forSavedReferences = false } = {}) {
    const { folders, assets, groups } = publicRecords(await readRecords());
    const publishedAssets = assets.filter(isPublished).map(item => {
      const path = folderPath(folders, item.folder);
      return { ...item, aiTags:assetTags(item, path), referenceFacets:item.referenceFacets || facetValues(item, path) };
    });
    const membersByGroup = new Map();
    for (const asset of publishedAssets) {
      if (!asset.groupId) continue;
      if (!membersByGroup.has(asset.groupId)) membersByGroup.set(asset.groupId, []);
      membersByGroup.get(asset.groupId).push(asset);
    }
    const groupsByFolder = new Map();
    for (const group of groups) {
      const members = (membersByGroup.get(group.id) || []).sort(ordered);
      if (!members.length) continue;
      const main = members.find(item => !item.parentId) || members[0];
      const mentionGroup = {
        id: 'group:' + group.id, source: 'public-group', sourceGroup: 'public', type: 'group',
        groupId: group.id, name: group.name, src: main.src, poster: main.poster, coverSrc: members[0].src,
        mainAssetId: main.id, mainAssetName: main.name, memberCount: members.length, order: group.order, aiTags: main.aiTags, referenceFacets: main.referenceFacets,
        description: '图片组 · ' + members.length + ' 项 · 主素材：' + main.name,
      };
      if (!groupsByFolder.has(group.folder)) groupsByFolder.set(group.folder, []);
      groupsByFolder.get(group.folder).push(mentionGroup);
    }
    const toNode = (folder, depth) => {
      const samples = publishedAssets.filter(item => item.folder === folder.id).sort(ordered);
      samples.push(...(groupsByFolder.get(folder.id) || []));
      const childFolders = childrenOf(folders, folder.id);
      let children = [];
      if (depth === 2) {
        children = treeRows(folders, folder.id).map(item => ({
          id: item.id, name: folderPath(folders, item.id).slice(2).map(f => f.name).join(' / '),
          folderName: item.name, note: item.note,
          samples: [
            ...publishedAssets.filter(asset => asset.folder === item.id).sort(ordered),
            ...(groupsByFolder.get(item.id) || [])
          ]
        }));
      } else if (depth < 2) children = childFolders.map(item => toNode(item, depth + 1));
      if (samples.length && children.length) children.unshift({ id: folder.id + '-direct', name: '本级素材', samples });
      return { id: folder.id, name: folder.name, note: folder.note, children, samples };
    };
    return childrenOf(folders, '').filter(folder => canViewCategory(rootCategory(folder)))
      .map(folder => {
        const category = rootCategory(folder);
        if (category === 'people' && !forSavedReferences) return { id:folder.id, name:folder.name, category, children:[], samples:[] };
        return { ...toNode(folder, 1), category };
      });
  }

  const icons = {
    vehicle:'<path d="m4 12 2-6h12l2 6M3 12h18v6H3zM6 18v2m12-2v2m-12-5h2m8 0h2"/>',
    people:'<circle cx="10" cy="8" r="3.5"/><path d="M3 20v-2a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v2m1-15a3.5 3.5 0 0 1 0 6m1 3a5 5 0 0 1 3 4v2"/>',
    folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    upload:'<path d="M12 15V3m-4.5 4.5L12 3l4.5 4.5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    more:'<circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/>',
    image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.3"/><path d="m4 18 5-5 3 3 4-5 5 6"/>',
    video:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    audio:'<path d="M9 17V5l11-2v12M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
    play:'<path fill="currentColor" stroke="none" d="M7 4.5 20 12 7 19.5z"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>', plus:'<path d="M12 5v14M5 12h14"/>',
    edit:'<path d="m15 4 5 5L9 20l-6 1 1-6zM13 6l5 5"/>',
    move:'<path d="M3 8V6h7l2 2h8v11H3v-3m0-4h10m-4-4 4 4-4 4"/>',
    trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
    chevron:'<path d="m9 5 7 7-7 7"/>'
  };
  const icon = (name, size = 18) => '<svg aria-hidden="true" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + (icons[name] || '') + '</svg>';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);
  const labelByType = { image: '图片', video: '视频', audio: '音频', text:'文本', person:'数字人' };
  const descriptionLabelByType = { image: '图片内容', video: '视频内容' };
  const metadataTypes = new Set(['image', 'video']);
  const assetContent = item => typeof item?.content === 'string' ? item.content : item?.description || '';
  const assetScene = item => typeof item?.scene === 'string' ? item.scene : '';
  function productAttributes(item, path = []) {
    const value = item?.productAttributes || {};
    const text = [item?.name, ...path.map(folder => folder.name)].join(' ').normalize('NFKC');
    const model = text.match(/(?<![a-z0-9])(?:智己\s*)?(LS?\d{1,2})(?![a-z0-9])/i)?.[1]?.toUpperCase();
    const productPoint = /外观|外饰|轮毂|轮圈|后轮转向|转向功能|车身|车灯|前脸|尾部|轮胎/u.test(text) ? '外饰' :
      /内饰|车内|座舱|中控|方向盘|车机/u.test(text) ? '内饰' : '';
    return {
      series: value.series || item?.vehicleSeries || item?.series || (model ? '智己' + model : ''),
      productPoint: value.productPoint || item?.productPoint || productPoint,
      interiorColor: value.interiorColor || item?.interiorColor || '',
      exteriorColor: value.exteriorColor || item?.exteriorColor || '',
    };
  }
  function parseKeywords(value) {
    const words = Array.isArray(value) ? value : String(value || '').split(/[、，,\n]/u);
    return [...new Set(words.map(word => String(word).trim()).filter(Boolean))];
  }
  function getVehicleModelCodes(folders = []) {
    const codes = new Set(catalogModels);
    function visit(items) {
      for (const folder of items) {
        const name = (folder.folderName ?? folder.name).normalize('NFKC').trim();
        const match = /^智己\s*(LS?\d{1,2})$/i.exec(name);
        if (match) codes.add(match[1].toUpperCase());
        if (folder.children) visit(folder.children);
      }
    }
    visit(folders);
    return [...codes];
  }
  function catalogModelPattern(folders) {
    return new RegExp('(?<![a-z0-9])(?:智己\\s*)?(' + getVehicleModelCodes(folders).join('|') + ')(?![a-z0-9])', 'gi');
  }
  function assetCaption(item, path, modelToken) {
    const extension = item.name.match(/\.[a-z0-9]+$/i)?.[0] || '';
    const stem = item.name.slice(0, item.name.length - extension.length);
    const models = new Set();
    let title = item.name;
    const stripped = stem.replace(modelToken, (_, code) => {
      models.add('智己' + code.toUpperCase());
      return '';
    });
    if (models.size) {
      const clean = stripped.replace(/\(\s*\)|（\s*）|\[\s*\]|【\s*】/g, '')
        .replace(/([\s_·—-])[\s_·—-]+/g, '$1').replace(/^[\s_.·—-]+|[\s_.·—-]+$/g, '');
      title = (clean || labelByType[item.type]) + extension;
    } else {
      for (const folder of path) {
        for (const match of folder.name.matchAll(modelToken)) models.add('智己' + match[1].toUpperCase());
      }
    }
    const tags = models.size ? [...models] : [path.some(folder => /^(通用素材|通用)$/.test(folder.name)) ? '通用' : '创意'];
    return { title, tags };
  }
  function generateAiTags(item, path = []) {
    const text = [item.name, assetContent(item), item.scene, ...path.map(folder => folder.name)].join(' ').normalize('NFKC').toLocaleLowerCase();
    const tags = [];
    const add = value => { if (value && !tags.includes(value)) tags.push(value); };
    for (const match of text.matchAll(/(?:智己\s*)?((?:ls|l)\s*\d{1,2})/gi)) {
      add('智己' + match[1].replace(/\s+/g, '').toUpperCase());
    }
    const rules = [
      [/品牌|视觉基底|海报|广告|logo|标志/, '品牌视觉'],
      [/人物|人像|肖像|演员|模特/, '人物'],
      [/逆光|暖光|暖色|香槟色|日落|夕阳|光影/, '氛围光影'],
      [/山间|山路|越野|扬尘|沙漠|旷野|户外/, '户外场景'],
      [/内饰|座舱|车机|中控|方向盘/, '汽车内饰'],
      [/车型|汽车|车辆|车身|试驾|运镜|路跑|门店|suv|车漆|轮毂|前脸/, '汽车'],
      [/动态拍摄|运镜|路跑|试驾|行驶|视频/, '动态拍摄'],
      [/色卡|色彩|配色|颜色/, '色彩参考'],
      [/数字人|数码人|虚拟人|音色/, '数字人']
    ];
    for (const [pattern, label] of rules) if (pattern.test(text)) add(label);
    if (!tags.length) add(item.type === 'video' ? '视频素材' : item.type === 'audio' ? '音频素材' : '视觉素材');
    return tags.slice(0, 5);
  }
  function assetTags(item, path = []) {
    if (item?.hideTags) return [];
    const keywords = parseKeywords(item?.keywords);
    if (keywords.length) return keywords;
    return Array.isArray(item?.aiTags) && item.aiTags.length ? item.aiTags : generateAiTags(item, path);
  }
  const shortSize = bytes => bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.ceil(bytes / 1024) + ' KB';
  const accept = 'image/*,video/*,audio/*';
  function fileType(file) {
    const prefix = file.type?.split('/')[0]?.toLowerCase();
    if (labelByType[prefix]) return prefix;
    const extension = file.name?.split('.').pop()?.toLowerCase() || '';
    if (/^(png|jpe?g|webp|avif|bmp|gif|svg)$/.test(extension)) return 'image';
    if (/^(mp4|mov|m4v|webm|ogv)$/.test(extension)) return 'video';
    if (/^(mp3|wav|aac|ogg|m4a|flac)$/.test(extension)) return 'audio';
    return '';
  }

  function mediaPreview(item) {
    const src = esc(item.src);
    if (item.type === 'image') return '<img src="' + src + '" alt="' + esc(item.name) + '">';
    if (item.type === 'audio') return '<audio controls preload="metadata" src="' + src + '"></audio>';
    const poster = item.poster ? ' poster="' + esc(item.poster) + '"' : '';
    return '<video controls playsinline preload="metadata" src="' + src + '"' + poster + '></video>';
  }

  function attachTypeMenu(host, beforeOpen, onChoose) {
    const labels = {'':'全部类型', ...labelByType};
    const menuId = 'im-lib-types-' + id();
    host.innerHTML = '<button type="button" class="im-lib-type-trigger" aria-haspopup="menu" aria-expanded="false" aria-controls="' + menuId + '">' +
      '<span></span>' + icon('chevron', 13) + '</button><div class="im-lib-type-menu" id="' + menuId + '" role="menu" aria-label="素材类型" hidden>' +
      Object.entries(labels).map(([value,label]) => '<button type="button" role="menuitemradio" tabindex="-1" value="' + value + '">' +
        icon(value || 'grid', 16) + '<span>' + label + '</span><span class="im-lib-type-check" aria-hidden="true">✓</span></button>').join('') + '</div>';
    const trigger = host.querySelector('.im-lib-type-trigger');
    const menu = host.querySelector('[role="menu"]');
    const items = Array.from(menu.querySelectorAll('button'));
    function reflectSelection(value) {
      trigger.querySelector('span').textContent = labels[value];
      trigger.setAttribute('aria-label', '筛选素材类型，' + labels[value]);
      items.forEach(item => item.setAttribute('aria-checked', String(item.value === value)));
    }
    function place() {
      const anchor = trigger.getBoundingClientRect();
      const viewport = window.visualViewport;
      const viewportTop = viewport?.offsetTop || 0;
      const below = viewportTop + (viewport?.height || window.innerHeight) - anchor.bottom - 12;
      const above = anchor.top - viewportTop - 12;
      const upwards = below < menu.scrollHeight + 2 && above > below;
      menu.classList.toggle('above', upwards);
      menu.style.maxHeight = Math.max(0, upwards ? above : below) + 'px';
    }
    function close(returnFocus = false) {
      if (menu.hidden) return;
      menu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      if (returnFocus) trigger.focus();
    }
    function open() {
      beforeOpen();
      menu.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      place();
      window.addEventListener('resize', place);
      window.visualViewport?.addEventListener('resize', place);
      menu.querySelector('[aria-checked=true]').focus({preventScroll:true});
    }
    trigger.onclick = () => menu.hidden ? open() : close();
    trigger.onkeydown = event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); open(); }
    };
    menu.onclick = event => {
      const choice = event.target.closest('[role="menuitemradio"]');
      if (!choice) return;
      reflectSelection(choice.value);
      onChoose(choice.value);
      close(true);
    };
    menu.onkeydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); close(true); return; }
      if (event.key === 'Tab') { close(true); return; }
      const current = items.indexOf(document.activeElement);
      const next = {ArrowDown:current + 1, ArrowUp:current - 1, Home:0, End:items.length - 1}[event.key];
      if (next === undefined) return;
      event.preventDefault();
      items[(next + items.length) % items.length].focus();
    };
    host.onfocusout = event => { if (!host.contains(event.relatedTarget)) close(); };
    reflectSelection('');
    return {host, close};
  }

  function attachTypeTabs(host, beforeOpen, onChoose) {
    const labels = { ...labelByType, person: '数字人' };
    let selected = '';
    host.classList.add('impl-types');
    host.setAttribute('role', 'group');
    host.setAttribute('aria-label', '筛选素材类型');
    host.innerHTML = Object.entries(labels).map(([value, label]) => '<button type="button" class="im-lib-type-tag" data-type-filter="' + value + '" aria-pressed="false">' + label + '</button>').join('');
    function select(value) {
      selected = value || '';
      host.querySelectorAll('[data-type-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.typeFilter === selected)));
    }
    host.onclick = event => {
      const button = event.target.closest('[data-type-filter]');
      if (!button) return;
      const value = button.dataset.typeFilter === selected ? '' : button.dataset.typeFilter;
      select(value); beforeOpen(); onChoose(value);
    };
    select('');
    return { host, close() {}, select };
  }

  // Home library, canvas library and node references share these filter controls.
  function mountFilterControls(panel, config) {
    const root = panel;
    const facets = config.facets || new Map();
    const updateResults = () => config.onChange?.(Object.fromEntries(facets));
    const layoutFilterPanel = () => placeFacetMenu();
    const facetPrefix = 'im-public-filter-' + id();
    let openFacet = null;
    const facetQueries = new Map();
    let calendarMonth, calendarFocus, calendarMode = 'month', calendarYearFocus;
    const calendarDate = value => {
      const [year, month] = value.split('-').map(Number);
      return new Date(year, month - 1, 1, 12);
    };
    const facetGlyph = (name, className = '') => '<span class="im-facet-icon ' + className + '" aria-hidden="true"><img src="assets/workspace/public-filter-' + name + '.svg" alt=""></span>';
    function filterFacetOptions(menu, term = '') {
      if (!menu) return;
      let matches = 0;
      menu.querySelectorAll('[data-select-facet], .im-facet-multi-option').forEach(option => {
        const value = option.matches('label') ? option.querySelector('input').value : option.value;
        option.hidden = !value.toLocaleLowerCase().replace(/\s+/g, '').includes(term);
        if (!option.hidden) matches++;
      });
      const empty = menu.querySelector('.im-facet-no-match');
      if (empty) { empty.textContent = term ? '未找到匹配项' : '暂无选项'; empty.hidden = matches > 0; }
    }
    function setFacetOpen(key) {
      if (openFacet && openFacet !== key) {
        facetQueries.delete(openFacet);
        const field = root.querySelector('[data-facet-query="' + openFacet + '"]');
        if (field) {
          field.value = (facets.get(openFacet) || []).join('、');
          const model = field.closest('.im-facet-model');
          if (model) model.dataset.queryActive = String(!!field.value);
        }
        const menu = root.querySelector('[data-facet-menu="' + openFacet + '"]');
        filterFacetOptions(menu);
      }
      if (key === 'date' && openFacet !== key) {
        calendarFocus = facets.get('date')?.[0] || calendarValue(new Date());
        calendarMonth = calendarDate(calendarFocus);
        calendarMode = 'month'; calendarYearFocus = calendarMonth.getFullYear();
      }
      openFacet = key;
      root.querySelectorAll('[data-facet-menu]').forEach(menu => { menu.hidden = menu.dataset.facetMenu !== key; });
      root.querySelectorAll('[data-open-facet], [data-facet-query]').forEach(control => {
        control.setAttribute('aria-expanded', String((control.dataset.openFacet || control.dataset.facetQuery) === key));
      });
      if (key === 'date') renderCalendar();
      else placeFacetMenu();
    }
    function placeFacetMenu() {
      if (!openFacet) return;
      const menu = root.querySelector('[data-facet-menu="' + openFacet + '"]');
      const body = menu?.closest('.im-facet-body');
      if (!body || menu.hidden) return;
      const trigger = menu.previousElementSibling;
      const rect = trigger.getBoundingClientRect();
      const viewport = body.getBoundingClientRect();
      const gap = openFacet === 'date' ? 8 : 4;
      if (rect.bottom <= viewport.top || rect.top >= viewport.bottom) {
        setFacetOpen(null);
        return;
      }
      const below = viewport.bottom - rect.bottom - gap;
      const above = rect.top - viewport.top - gap;
      const defaultHeight = openFacet === 'date' ? Infinity : 302;
      const showAbove = below < Math.min(menu.scrollHeight, defaultHeight) && above > below;
      menu.classList.toggle('is-above', showAbove);
      menu.style.maxHeight = Math.max(0, Math.min(defaultHeight, showAbove ? above : below)) + 'px';
    }
    function renderCalendar(focus = false) {
      const menu = root.querySelector('.im-facet-calendar');
      if (!menu || !calendarMonth) return;
      const year = calendarMonth.getFullYear();
      const today = calendarValue(new Date()), selected = facets.get('date')?.[0] || '';
      const years = calendarMode === 'year', startYear = Math.floor(year / 12) * 12;
      const cells = Array.from({ length:12 }, (_, index) => {
        const value = years ? String(startYear + index) : year + '-' + String(index + 1).padStart(2,'0');
        const active = years ? selected.startsWith(value + '-') : selected === value;
        const current = years ? value === today.slice(0,4) : value === today;
        const tabStop = years ? Number(value) === calendarYearFocus : value === calendarFocus;
        return '<button type="button" class="im-calendar-cell' + (active ? ' is-selected' : '') + '" data-calendar-' + (years ? 'year-value' : 'value') + '="' + value + '" tabindex="' + (tabStop ? '0' : '-1') + '" aria-label="' + (years ? value + '年' : year + '年' + (index + 1) + '月') + '" aria-pressed="' + active + '"' + (current ? ' aria-current="true"' : '') + '>' + (years ? value + '年' : (index + 1) + '月') + '</button>';
      });
      menu.innerHTML = '<header class="im-calendar-header"><button type="button" data-calendar-year-step="-1" aria-label="' + (years ? '上一组年份' : '上一年') + '">' + icon('chevron',16) + '</button><button type="button" class="im-calendar-year-title" data-calendar-mode aria-label="' + (years ? '返回月份选择' : '选择年份') + '" aria-live="polite">' + (years ? startYear + '–' + (startYear + 11) + '年' : year + '年') + '</button><button type="button" data-calendar-year-step="1" aria-label="' + (years ? '下一组年份' : '下一年') + '">' + icon('chevron',16) + '</button></header>' +
        '<div class="im-calendar-months" role="group" aria-label="' + (years ? '年份' : '月份') + '">' + cells.join('') + '</div>' +
        '<footer class="im-calendar-footer"><button type="button" data-select-facet="date" value="">清除</button><button type="button" data-select-facet="date" value="' + today + '">本月</button></footer>';
      placeFacetMenu();
      if (focus) menu.querySelector(years ? '[data-calendar-year-value="' + calendarYearFocus + '"]' : '[data-calendar-value="' + calendarFocus + '"]')?.focus({ preventScroll:true });
    }
    function setFacetValue(key, value, { toggle = false, keepOpen = false } = {}) {
      const current = facets.get(key) || [];
      const values = !value ? [] : toggle
        ? current.includes(value) ? current.filter(item => item !== value) : [...current, value]
        : [value];
      const query = facetQueries.get(key) || '';
      if (!keepOpen) facetQueries.delete(key);
      const menuScroll = panel.querySelector('[data-facet-menu="' + key + '"]')?.scrollTop || 0;
      if (values.length) facets.set(key, values); else facets.delete(key);
      if (key === 'series' && values.includes('多车型')) {
        facets.delete('model'); facets.delete('year');
      }
      openFacet = keepOpen ? key : null;
      renderFacets(); updateResults();
      if (keepOpen) {
        const input = panel.querySelector('[data-facet-query="' + key + '"]');
        if (input) {
          input.value = query || values.join('、');
          input.closest('.im-facet-model').dataset.queryActive = String(!!input.value);
        }
        const menu = panel.querySelector('[data-facet-menu="' + key + '"]');
        filterFacetOptions(menu, (query || '').trim().toLocaleLowerCase().replace(/\s+/g, ''));
        menu.scrollTop = menuScroll;
        placeFacetMenu();
      }
      root.querySelector('[data-facet-query="' + key + '"], [data-open-facet="' + key + '"]')?.focus({ preventScroll:true });
    }
    // A label click must activate its checkbox before focus leaves the combobox.
    panel.addEventListener('mousedown', event => {
      if (event.button === 0 && event.target.closest('.im-facet-multi-option') && !event.target.matches('input')) {
        event.preventDefault();
      }
    });
    panel.addEventListener('change', event => {
      const key = event.target.dataset.facet;
      if (!key) return;
      setFacetValue(key, event.target.value, { toggle:true, keepOpen:true });
      panel.querySelector('[data-facet="' + key + '"][value="' + CSS.escape(event.target.value) + '"]')?.focus({ preventScroll:true });
    });
      panel.addEventListener('input', event => {
        const key = event.target.dataset.facetQuery;
        if (!key) return;
        facetQueries.set(key, event.target.value);
        const modelControl = event.target.closest('.im-facet-model');
        if (modelControl) modelControl.dataset.queryActive = String(!!event.target.value);
        setFacetOpen(key);
        const term = event.target.value.trim().toLocaleLowerCase().replace(/\s+/g, '');
        const menu = panel.querySelector('[data-facet-menu="' + key + '"]');
        filterFacetOptions(menu, term);
      });
      panel.addEventListener('keydown', event => {
        const field = event.target.closest('.im-facet-field');
        if (!field) return;
        const dateTrigger = field.querySelector('[data-open-facet="date"]');
        if (dateTrigger) {
          if (event.key === 'Escape' && openFacet === 'date') {
            event.preventDefault(); event.stopPropagation(); setFacetOpen(null); dateTrigger.focus();
          } else if (event.target === dateTrigger && ['ArrowDown','ArrowUp'].includes(event.key)) {
            event.preventDefault(); setFacetOpen('date'); renderCalendar(true);
          } else if ((event.target.dataset.calendarValue || event.target.dataset.calendarYearValue) && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key)) {
            event.preventDefault();
            const offset = ({ ArrowLeft:-1, ArrowRight:1, ArrowUp:-3, ArrowDown:3, PageUp:-12, PageDown:12 })[event.key];
            if (calendarMode === 'year') {
              const year = Number(event.target.dataset.calendarYearValue), start = Math.floor(year / 12) * 12;
              calendarYearFocus = event.key === 'Home' ? start : event.key === 'End' ? start + 11 : year + offset;
              calendarMonth = new Date(calendarYearFocus, 0, 1, 12);
            } else {
              const date = calendarDate(event.target.dataset.calendarValue);
              date.setMonth(event.key === 'Home' ? 0 : event.key === 'End' ? 11 : date.getMonth() + offset);
              calendarFocus = calendarValue(date); calendarMonth = date;
            }
            renderCalendar(true);
          }
          return;
        }
        const trigger = field.querySelector('[aria-haspopup="listbox"]');
        if (!trigger) return;
        if (event.key === 'Escape' && openFacet) {
          event.preventDefault(); event.stopPropagation(); setFacetOpen(null); trigger.focus(); return;
        }
        if (event.isComposing) return;
        if (event.key === 'Enter' && event.target.dataset.facetQuery) {
          event.preventDefault();
          const choices = [...field.querySelectorAll('[data-select-facet]:not([hidden]), .im-facet-multi-option:not([hidden]) input')];
          const exact = choices.find(option => option.value === event.target.value);
          if (exact || choices.length === 1) {
            const choice = exact || choices[0];
            choice.click();
          }
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        if (event.target.dataset.facetQuery && ['Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        setFacetOpen(trigger.dataset.openFacet || trigger.dataset.facetQuery);
        const choices = [...field.querySelectorAll('[data-select-facet]:not([hidden]), .im-facet-multi-option:not([hidden]) input')];
        const current = choices.indexOf(event.target);
        let next = event.key === 'ArrowUp' ? (current < 0 ? -1 : current - 1) : current + 1;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = choices.length - 1;
        choices[(next + choices.length) % choices.length]?.focus();
      });
      panel.addEventListener('click', event => {
        const queryKey = event.target.dataset.facetQuery;
        if (queryKey) { setFacetOpen(openFacet === queryKey ? null : queryKey); return; }
        const control = event.target.closest('button');
        if (!control) return;
        if (control.dataset.clearFacet) { setFacetValue(control.dataset.clearFacet, ''); return; }
        if (control.dataset.calendarValue) {
          setFacetValue('date', control.dataset.calendarValue);
          return;
        }
        if (control.dataset.calendarYearValue) {
          calendarMonth = new Date(Number(control.dataset.calendarYearValue), 0, 1, 12);
          calendarFocus = calendarValue(calendarMonth); calendarMode = 'month'; renderCalendar(true); return;
        }
        if (control.hasAttribute('data-calendar-mode')) {
          calendarMode = calendarMode === 'month' ? 'year' : 'month';
          calendarYearFocus = calendarMonth.getFullYear(); calendarFocus = calendarValue(calendarMonth); renderCalendar(true); return;
        }
        if (control.dataset.calendarYearStep) {
          calendarMonth = new Date(calendarMonth.getFullYear() + Number(control.dataset.calendarYearStep) * (calendarMode === 'year' ? 12 : 1), calendarMonth.getMonth(), 1, 12);
          calendarYearFocus = calendarMonth.getFullYear(); calendarFocus = calendarValue(calendarMonth); renderCalendar();
          panel.querySelector('[data-calendar-year-step="' + control.dataset.calendarYearStep + '"]')?.focus({ preventScroll:true });
          return;
        }
        const key = control.dataset.openFacet;
        if (key) { setFacetOpen(openFacet === key ? null : key); if (key === 'date' && openFacet) renderCalendar(true); return; }
        if (control.dataset.selectFacet) {
          const value = control.dataset.selectFacet === 'date' && control.value ? calendarValue(new Date()) : control.value;
          setFacetValue(control.dataset.selectFacet, value);
          return;
        }
        if (control.dataset.toggleFacet) {
          const key = control.dataset.toggleFacet;
          const single = singlePillFacets.has(key);
          const value = single && facets.get(key)?.includes(control.value) ? '' : control.value;
          setFacetValue(key, value, { toggle:!single });
          panel.querySelector('[data-toggle-facet="' + key + '"][value="' + CSS.escape(control.value) + '"]')?.focus();
          return;
        }
        if (!control.hasAttribute('data-reset-filters')) return;
        facets.clear();
        facetQueries.clear();
        openFacet = null;
        renderFacets(); updateResults();
        control.focus({ preventScroll:true });
      });
    // Only the active input and its popup count as inside. The label and field padding do not.
    function outside(event) {
      if (!openFacet) return;
      const menu = panel.querySelector('[data-facet-menu="' + openFacet + '"]');
      if (!menu?.contains(event.target) && !menu?.previousElementSibling?.contains(event.target)) setFacetOpen(null);
    }
    function renderFacets() {
      const category = config.getCategory?.() || 'vehicle';
      const records = config.getRecords?.() || [];
      panel.classList.toggle('im-general-facets', category === 'vehicle');
      const fields = filterFields(category, records, facets).map(({ key, label, choices }) => {
        const values = facets.get(key) || [];
        const menuId = facetPrefix + '-' + key;
        const name = '<span class="im-facet-label">' + label + '</span>';
        const clear = '<button type="button" class="im-facet-clear-action" data-clear-facet="' + key + '" aria-label="清空' + label + '">' + facetGlyph('remove') + '</button>';
        if (key === 'date') return '<div class="im-facet-field">' + name + '<div class="im-facet-date-control"><button type="button" class="im-facet-trigger im-facet-date" aria-label="' + label + '" aria-haspopup="dialog" aria-controls="' + menuId + '" aria-expanded="' + (openFacet === key) + '" data-open-facet="date" data-selected="' + !!values.length + '"><span>' + esc(values[0] || '选择年月') + '</span>' + facetGlyph('calendar') + '</button>' + (values.length ? clear : '') + '</div><div id="' + menuId + '" class="im-facet-calendar" role="dialog" aria-label="选择创建年月" data-facet-menu="date"' + (openFacet === key ? '' : ' hidden') + '></div></div>';
        if (pillFacets.has(key)) {
          const pills = choices.map(value => '<button type="button" data-toggle-facet="' + key + '" value="' + esc(value) +
            '" title="' + esc(value) + '" aria-pressed="' + values.includes(value) + '">' + esc(value) + '</button>').join('');
          return '<div class="im-facet-field">' + name + '<div class="im-facet-pills" data-pill-group="' + key + '" role="group" aria-label="' + label + '">' + pills + '</div></div>';
        }
        const placeholder = category === 'vehicle' ? '全部' : '全部' + label;
        const trigger = '<div class="im-facet-model" data-selected="' + !!values.length + '" data-query-active="' + !!values.length + '"><input type="text" role="combobox" aria-label="' + label + '" aria-haspopup="listbox" aria-controls="' + menuId + '" aria-expanded="' + (openFacet === key) + '" autocomplete="off" placeholder="' + placeholder + '" value="' + esc(values.join('、')) + '" data-facet-query="' + key + '">' +
          '<button type="button" data-open-facet="' + key + '" aria-label="展开' + label + '" aria-expanded="' + (openFacet === key) + '">' + facetGlyph('search', 'im-facet-model-search') + facetGlyph('chevron', 'im-facet-chevron') + '</button>' + clear + '</div>';
        const single = key === 'model';
        const rows = choices.map(value => single
          ? '<button type="button" role="option" data-select-facet="' + key + '" value="' + esc(value) + '" aria-selected="' + values.includes(value) + '"><span>' + esc(value) + '</span></button>'
          : '<label class="im-facet-multi-option"><input data-facet="' + key + '" type="checkbox" value="' + esc(value) + '"' + (values.includes(value) ? ' checked' : '') + '><span>' + esc(value) + '</span></label>').join('');
        return '<div class="im-facet-field">' + name + trigger + '<div id="' + menuId + '" class="im-facet-options" role="listbox" aria-label="' + label + '选项" data-facet-menu="' + key + '"' + (openFacet === key ? '' : ' hidden') + ' aria-multiselectable="' + !single + '">' + rows + '<p class="im-facet-no-match"' + (choices.length ? ' hidden' : '') + '>暂无选项</p></div></div>';
      });
      const body = panel.querySelector('.im-facet-body');
      const scrollTop = body.scrollTop;
      body.innerHTML = '<div class="im-facet-grid">' + fields.join('') + '</div>';
      body.querySelectorAll('.im-facet-multi-option, .im-facet-date').forEach(option => { option.title = option.textContent; });
      body.querySelectorAll('[data-facet-query]').forEach(input => { input.title = input.value; });
      panel.querySelectorAll('[data-reset-filters]').forEach(button => { button.disabled = !facets.size; });
      body.scrollTop = scrollTop;
      layoutFilterPanel();
      if (openFacet === 'date') renderCalendar();
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    window.addEventListener('resize', placeFacetMenu);
    panel.addEventListener('scroll', placeFacetMenu, true);
    return {
      render:renderFacets, close:() => setFacetOpen(null), place:placeFacetMenu,
      update(values) {
        const next = JSON.stringify(values), current = JSON.stringify(Object.fromEntries(facets));
        if (next === current) return;
        setFacetOpen(null);
        facets.clear(); Object.entries(values).forEach(([key, value]) => { if (value.length) facets.set(key, value); });
        renderFacets();
      },
      destroy() {
        document.removeEventListener('pointerdown', outside, true);
        document.removeEventListener('focusin', outside, true);
        window.removeEventListener('resize', placeFacetMenu);
        panel.removeEventListener('scroll', placeFacetMenu, true);
      }
    };
  }

  function isUpcomingCategory(category) {
    return category === 'creative' || category === 'people';
  }

  function upcomingPlaceholder(category) {
    const symbol = category === 'creative'
      ? '<circle cx="68" cy="47" r="5.5" fill="#b9a9fc"/><path d="M57 74l12-14q3-3 6 0l6 6 11-14q3-4 6 0l10 14v6q0 4-4 4H61q-4 0-4-2Z" fill="url(#im-lib-violet)"/>'
      : '<circle cx="82" cy="49" r="10" fill="url(#im-lib-violet)"/><path d="M62 74c0-7 9-12 20-12s20 5 20 12q0 3-3 3H65q-3 0-3-3Z" fill="url(#im-lib-violet)"/>';
    return `<div class="im-lib-upcoming" role="status">
      <svg aria-hidden="true" viewBox="0 0 164 116" fill="none">
        <defs>
          <linearGradient id="im-lib-violet" x2=".85" y2="1">
            <stop stop-color="#beaaff"/><stop offset="1" stop-color="#7156e5"/>
          </linearGradient>
          <linearGradient id="im-lib-paper" x2=".5" y2="1">
            <stop stop-color="white"/><stop offset="1" stop-color="#edeaff"/>
          </linearGradient>
        </defs>
        <ellipse cx="82" cy="101" rx="42" ry="3" fill="#9a85ed" opacity=".14"/>
        <rect x="36" y="20" width="76" height="60" rx="12" transform="rotate(-14 74 50)" fill="url(#im-lib-violet)" opacity=".75"/>
        <g class="im-lib-art-card" transform="rotate(7 82 58)">
          <rect x="44" y="28" width="76" height="60" rx="12" fill="url(#im-lib-paper)" stroke="white" stroke-width="2"/>
          ${symbol}
        </g>
        <path d="M125 9q1 11 12 12-11 1-12 12-1-11-12-12 11-1 12-12Z" fill="url(#im-lib-violet)"/>
        <path d="M27 65q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8Z" fill="#b3a2f6"/>
        <circle cx="139" cy="64" r="3" fill="#c8bafa"/><circle cx="22" cy="37" r="2" fill="#a48df5"/>
      </svg>
      <span>功能即将上线，敬请期待～</span>
    </div>`;
  }

  function render(container, options = {}) {
    views.get(container)?.();
    const root = document.createElement('div');
    root.className = 'im-library' + (options.admin ? ' im-lib-admin' : '');
    container.replaceChildren(root);
    let data = { folders: [], assets: [], groups: [] };
    const pendingReviewView = options.admin && options.initialStatus === 'pending';
    let category = options.initialPeople ? 'people' : options.admin ? (pendingReviewView ? 'all' : 'general') : (canViewCategory('vehicle') ? 'vehicle' : categories.find(item => ['creative','people'].includes(item.key) && canViewCategory(item.key))?.key || ''), selected = '', directoryPicker, assetStatus = pendingReviewView ? 'pending' : 'all';
    const expandedDirectories = new Set(options.admin ? ['category:general'] : []);
    let sort = 'recent';
    const isGeneral = () => !options.admin && category === 'vehicle';
    let query = '', type = '', ticket = 0, alive = true, dialog, popup, timer, activeFolderPicker;
    const isWritable = () => !data.readOnly && (typeof options.canManage === 'function' ? options.canManage() : (options.canManage ?? (window.IMManagement?.can('library.manage') ?? true)));
    const canReview = () => !data.readOnly && (typeof options.canReview === 'function' ? options.canReview() : (options.canReview ?? (window.IMManagement?.can('library.review') ?? false)));
    const visibleCategoryTabs = () => options.admin ? categories : categories.filter(item => !['all','general'].includes(item.key) && canViewCategory(item.key));
    root.innerHTML = (!options.admin ? '<header class="im-lib-heading"><h1>公共素材</h1></header>' : '') +
      (options.admin ? '<div class="im-lib-admin-layout"><aside class="im-lib-admin-sidebar"><div class="im-lib-admin-sidebar-head"><h2>素材目录</h2><button class="im-lib-btn im-lib-admin-manage" type="button" data-action="folders" hidden>目录管理</button></div><div class="im-lib-folders" aria-label="筛选目录"></div></aside>' +
        '<section class="im-lib-admin-main"><section class="im-lib-panel"><div class="im-lib-tools"><label class="im-lib-search">' + icon('search') + '<input type="search" placeholder="搜索名称、关键词" aria-label="搜索名称、关键词"></label>' +
        '<div class="im-lib-actions"></div></div></section><div class="im-lib-status-tabs" role="group" aria-label="素材状态"></div><div class="im-lib-results-head"><div class="im-lib-location"></div><div class="im-lib-type-filter"></div></div>' +
        '<div class="im-lib-list-scroll"><div class="im-lib-list-header" hidden aria-label="素材列表表头"><span>预览图</span><span>名称</span><span>内容</span><span>目录</span><span>状态</span><span>操作</span></div>' +
        '<div class="im-lib-grid" aria-label="素材列表"></div></div></section></div>' :
        '<section class="im-lib-panel"><div class="im-lib-tools"><label class="im-lib-search"><img src="assets/workspace/public-filter-search.svg" alt=""><input type="search" placeholder="素材名称、关键词" aria-label="素材名称、关键词"></label>' +
        '<div class="im-lib-actions"></div></div><div class="im-lib-folders" aria-label="筛选目录"></div></section>' +
        '<div class="im-lib-results-head"><div class="im-lib-results-label"><h2 class="im-lib-location" aria-live="polite" aria-atomic="true"></h2>' +
        '<button type="button" class="im-public-filter-toggle" aria-controls="im-public-library-filters" aria-expanded="false" aria-label="展开筛选"><img src="assets/workspace/public-filter-closed.svg" alt=""><span hidden>筛选</span></button></div><div class="im-lib-type-filter" hidden></div></div>' +
        '<div class="im-lib-results-layout"><div class="im-lib-grid" aria-label="素材列表"></div></div>') + '<div class="im-lib-toast" role="status" hidden></div>';
    const $ = selector => root.querySelector(selector);
    function toast(message) {
      clearTimeout(timer);
      const t = $('.im-lib-toast');
      t.textContent = message; t.hidden = false;
      timer = setTimeout(() => { t.hidden = true; }, 2800);
    }
    const closePopup = () => { popup?.remove(); popup = null; };
    const facets = new Map();
    let filtersOpen = false, filterControls, filterHeaderObserver;
    function layoutFilterPanel() {
      const panel = $('.im-lib-facets');
      if (!panel || panel.hidden) return;
      panel.style.setProperty('--im-facet-height', Math.max(120, window.innerHeight - panel.getBoundingClientRect().top - 12) + 'px');
      filterControls?.place();
    }
    if (!options.admin) {
      root.classList.add('im-public-library');
      const tabs = $('.im-lib-panel'), header = $('.im-lib-results-head');
      filterHeaderObserver = new ResizeObserver(() => {
        root.style.setProperty('--im-category-height', tabs.offsetHeight + 'px');
        root.style.setProperty('--im-pinned-height', (tabs.offsetHeight + header.offsetHeight) + 'px');
        layoutFilterPanel();
      });
      filterHeaderObserver.observe(tabs);
      filterHeaderObserver.observe(header);
      const sorter = document.createElement('select');
      sorter.className = 'im-general-sort';
      sorter.setAttribute('aria-label','排序方式');
      for (const [key,label] of Object.entries(generalSorts)) sorter.add(new Option(label,key));
      sorter.onchange = () => { sort = sorter.value; updateResults(); };
      const sortField = document.createElement('span');
      sortField.className = 'im-general-sort-field';
      sortField.append(sorter);
      $('.im-lib-results-head').append(sortField);
      $('.im-lib-heading').append($('.im-lib-tools'));
      const panel = document.createElement('section');
      panel.className = 'im-lib-facets im-public-filter-controls';
      panel.setAttribute('aria-label', '素材筛选');
      panel.id = 'im-public-library-filters';
      panel.innerHTML = '<div class="im-facet-header"><h3>筛选</h3><div class="im-filter-header-actions"><button type="button" data-reset-filters disabled>重置</button><button type="button" class="im-facet-close" aria-label="关闭筛选"><img src="assets/workspace/public-filter-panel-close.svg" alt=""></button></div></div><div class="im-facet-body"></div>';
      $('.im-lib-results-layout').prepend(panel);
      filterControls = mountFilterControls(panel, { facets, getCategory:() => category, getRecords:() => {
        const within = selected ? new Set(descendants(data.folders, selected)) : categoryFolderIds(category);
        return data.assets.filter(item => isPublished(item) && (!isGeneral() || item.generalInfo) && within.has(item.folder))
          .map(item => item.referenceFacets || facetValues(item, folderPath(data.folders, item.folder)));
      }, onChange() {
        updateFilterToggle();
        if (isGeneral() && getComputedStyle(panel).position === 'sticky') window.scrollTo(0,0);
        updateResults();
      } });
      const toggle = $('.im-public-filter-toggle');
      toggle.addEventListener('click', () => setFiltersOpen(!filtersOpen));
      const closeFilters = () => { setFiltersOpen(false); toggle.focus({ preventScroll:true }); };
      panel.querySelector('.im-facet-close').addEventListener('click', closeFilters);
      panel.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); closeFilters(); } });
    }
    function matchesFacets(item) {
      if (!facets.size) return true;
      const values = facetValues(item, folderPath(data.folders, item.folder));
      return [...facets].every(([key, choices]) => choices.some(choice => values[key].includes(choice)));
    }
    function setFiltersOpen(open) {
      filtersOpen = open;
      if (!open) filterControls?.close();
      renderFacets();
      const panel = $('.im-lib-facets');
      if (open && getComputedStyle(panel).position === 'relative') panel.scrollIntoView({block:'start'});
    }
    function isUpcoming() {
      return !options.admin && isUpcomingCategory(category);
    }
    function updateFilterToggle() {
      const toggle = $('.im-public-filter-toggle');
      const expanded = filtersOpen && !isUpcoming();
      toggle.hidden = isUpcoming();
      toggle.querySelector('span').hidden = !isGeneral();
      toggle.classList.toggle('is-filtered', !!facets.size);
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.setAttribute('aria-label', (expanded ? '收起筛选' : '展开筛选') + (facets.size ? '，已应用 ' + facets.size + ' 项筛选' : ''));
      toggle.querySelector('img').src = 'assets/workspace/public-filter-' + (expanded || facets.size ? 'open' : 'closed') + '.svg';
      return expanded;
    }
    function renderFacets() {
      if (options.admin) return;
      const panel = $('.im-lib-facets');
      const expanded = updateFilterToggle();
      panel.hidden = !expanded;
      panel.parentElement.classList.toggle('has-filters', expanded);
      if (panel.hidden) return;
      filterControls?.render();
      layoutFilterPanel();
    }

    const typeMenu = attachTypeTabs($('.im-lib-type-filter'), closePopup, value => { type = value; update(); });
    const peopleHost = document.createElement('div');
    peopleHost.className = 'im-embedded-people';
    const peopleView = !options.admin ? window.IMManagement.renderEmbeddedPeople(peopleHost, false) : null;
    const adminPeopleHost = document.createElement('div');
    adminPeopleHost.className = 'im-admin-people';
    adminPeopleHost.hidden = true;
    (options.admin ? $('.im-lib-admin-main') : root).append(adminPeopleHost);
    const adminPeople = options.admin ? window.IMManagement.renderPeople(adminPeopleHost, '数字人管理', { embedded: true }) : null;
    function categoryRoots(key = category) {
      if (key !== 'all' && !options.admin && !canViewCategory(key)) return [];
      const roots = childrenOf(data.folders, '');
      if (key === 'vehicle') {
        const parent = data.folders.find(folder => folder.id === vehicleCategoryId) ||
          roots.find(folder => folder.name === '车型素材');
        const nested = parent ? childrenOf(data.folders, parent.id) : [];
        const custom = roots.filter(folder => folder.id !== parent?.id && rootCategory(folder) === 'vehicle');
        return [...nested, ...custom].sort(ordered);
      }
      return roots.filter(folder => rootCategory(folder) === key);
    }
    function categoryFolder(roots, key = category) {
      if (key === 'vehicle') return data.folders.find(folder => folder.id === vehicleCategoryId || (folder.parent === '' && folder.name === '车型素材'));
      const builtInId = key === 'general' ? 'catalog-1' :
        key === 'creative' ? 'catalog-6' : key === 'people' ? 'catalog-7' : '';
      return roots.find(folder => folder.id === builtInId);
    }
    function categoryChildren(key) {
      if (key === 'vehicle') return categoryRoots('vehicle');
      const builtInId = key === 'general' ? 'catalog-1' : key === 'creative' ? 'catalog-6' : key === 'people' ? 'catalog-7' : '';
      const base = data.folders.find(folder => folder.id === builtInId);
      const roots = categoryRoots(key);
      const nested = base ? childrenOf(data.folders, base.id) : [];
      const extras = roots.filter(folder => folder.id !== base?.id && !nested.some(item => item.id === folder.id));
      return [...nested, ...extras].sort(ordered);
    }
    function categoryFolderIds(key) {
      const folders = new Map(data.folders.map(folder => [folder.id, folder]));
      const roots = new Set(categoryRoots(key).map(folder => folder.id));
      const base = categoryFolder(categoryRoots(key), key);
      if (base) roots.add(base.id);
      return new Set(data.folders.filter(folder => {
        const visited = new Set();
        let current = folder;
        while (current && !visited.has(current.id)) {
          if (roots.has(current.id)) return true;
          visited.add(current.id);
          current = folders.get(current.parent);
        }
        return false;
      }).map(folder => folder.id));
    }
    function destinationFolder() {
      if (selected) return selected;
      if (category === 'all') return childrenOf(data.folders, '')[0]?.id || '';
      if (category === 'vehicle') return categoryRoots('vehicle')[0]?.id || categoryFolder(categoryRoots())?.id || '';
      return categoryFolder(categoryRoots())?.id || '';
    }
    function groupCounts(members) {
      const children = members.filter(item => item.parentId).length;
      return (members.length - children) + ' 张主图 · ' + children + ' 张子图';
    }
    function groupCard(group, members, path) {
      const directoryPath = path.map(folder => folder.name).join(' / ');
      const cover = members.find(item => !item.parentId) || members[0];
      const samples = cover ? [cover, ...members.filter(item => item.id !== cover.id)].slice(0, 3) : [];
      const photos = samples.map(item => '<img src="' + esc(item.src) + '" loading="lazy" alt="">').join('');
      if (!options.admin) {
        const coverPath = cover ? folderPath(data.folders, cover.folder) : path;
        const coverTitle = group.name;
        const coverDescription = assetContent(cover) || '暂无内容';
        const coverTags = cover ? assetTags(cover, coverPath) : [];
        const tagsMarkup = '<span class="im-lib-tags" title="' + esc(coverTags.join('、')) + '">' + coverTags.map(tag => '<span class="im-lib-tag">' + esc(tag) + '</span>').join('') + '</span>';
        return '<article class="im-lib-card im-lib-group-card"><button type="button" class="im-lib-card-open" data-group-open="' + esc(group.id) + '" aria-label="查看图片组 ' + esc(group.name) + '">' +
        '<span class="im-lib-thumb im-lib-group-cover" data-count="' + samples.length + '">' + (photos || icon('folder', 34)) + '</span>' +
        '<span class="im-lib-caption"><strong title="' + esc(coverTitle) + '">' + esc(coverTitle) + '</strong><small class="im-lib-card-description" title="' + esc(coverDescription) + '">' + esc(coverDescription) + '</small>' + tagsMarkup + '</span></button>' +
        (isWritable() ? '<button type="button" class="im-lib-more" data-more="' + esc(group.id) + '" data-group-menu aria-label="管理图片组 ' + esc(group.name) + '">' + icon('more') + '</button>' : '') + '</article>';
      }
      const coverDescription = assetContent(cover) || '—';
      const actions = isWritable() ? '<div class="im-lib-card-actions"><button type="button" class="im-lib-row-action" data-group-action="edit" data-group-id="' + esc(group.id) + '">编辑</button>' +
        '<button type="button" class="im-lib-row-action" data-group-action="move" data-group-id="' + esc(group.id) + '">移动</button>' +
        '<button type="button" class="im-lib-row-action is-danger" data-group-action="trash" data-group-id="' + esc(group.id) + '">解散图片组</button></div>' : '<div class="im-lib-card-actions"><span class="im-lib-table-muted">—</span></div>';
      return '<article class="im-lib-card im-lib-group-card"><button type="button" class="im-lib-card-open" data-group-open="' + esc(group.id) + '" aria-label="查看图片组 ' + esc(group.name) + '">' +
        '<span class="im-lib-thumb im-lib-group-cover" data-count="' + samples.length + '">' + (photos || icon('folder', 34)) +
        '<span class="im-lib-kind">' + icon('grid',13) + '图片组</span></span></button><span class="im-lib-caption"><strong title="' + esc(group.name) + '">' + esc(group.name) +
        '</strong><small>' + groupCounts(members) + '</small></span>' +
        '<small class="im-lib-card-description" title="' + esc(coverDescription) + '">' + esc(coverDescription) + '</small>' +
        '<span class="im-lib-card-directory" title="' + esc(directoryPath) + '">' + esc(directoryPath || '—') + '</span>' +
        '<span class="im-lib-card-status"><span class="im-lib-status-pill is-group">图片组 · ' + members.length + ' 项</span></span>' + actions + '</article>';
    }
    function assetCard(item, title, group, path) {
      const media = item.type === 'text' ? '<span class="im-lib-text-excerpt">' + esc(item.text || assetContent(item)) + '</span>' : item.type === 'audio' ? '<span class="im-lib-audio">' + (options.admin ? icon('audio',38) : '<img src="assets/workspace/public-library-audio.svg" alt="">') + '</span>' : item.type === 'video' && !item.poster
        ? '<video src="' + esc(item.src) + '" muted preload="metadata" playsinline></video>' : '<img src="' + esc(item.poster || item.src) + '" loading="lazy" alt="">';
      const kind = group ? (item.parentId ? '子图' : '主图') : (item.type === 'text' ? '文本' : labelByType[item.type]);
      const accessibleName = esc([title, group?.name, ...assetTags(item, path)].filter(Boolean).join('，'));
      const status = item.reviewStatus === 'pending' ? '<span class="im-lib-status-pill is-pending">待审核</span>' :
        item.reviewStatus === 'rejected' ? '<span class="im-lib-status-pill is-rejected">已驳回</span>' :
          isPublished(item) ? '<span class="im-lib-status-pill is-published">已发布</span>' : '<span class="im-lib-status-pill is-unpublished">未发布</span>';
      const actions = options.admin && !group && (isWritable() || canReview())
        ? '<div class="im-lib-card-actions">' + (isWritable() ? '<button type="button" class="im-lib-row-action" data-asset-action="edit" data-asset-id="' + esc(item.id) + '">编辑</button>' : '') +
          (item.reviewStatus === 'pending' && canReview() ? '<button type="button" class="im-lib-row-action" data-asset-status="review" data-asset-id="' + esc(item.id) + '" aria-haspopup="dialog">审核</button>' :
            isWritable() && isPublished(item) ? '<button type="button" class="im-lib-row-action is-danger" data-asset-status="unpublish" data-asset-id="' + esc(item.id) + '">下架</button>' :
            isWritable() && item.reviewStatus !== 'pending' && item.reviewStatus !== 'rejected' ? '<button type="button" class="im-lib-row-action" data-asset-status="publish" data-asset-id="' + esc(item.id) + '">发布</button>' : '') +
          (isWritable() ? '<button type="button" class="im-lib-row-action" data-asset-action="move" data-asset-id="' + esc(item.id) + '">移动</button><button type="button" class="im-lib-row-action is-danger" data-asset-action="trash" data-asset-id="' + esc(item.id) + '">删除</button>' : '') + '</div>'
        : '<div class="im-lib-card-actions"><span class="im-lib-table-muted">—</span></div>';
      if (!options.admin) {
        const typeBadge = item.type === 'image' || item.type === 'video' ? '' : '<span class="im-lib-kind">' + kind + '</span>';
        const publicTags = assetTags(item, path);
        const publicMetadata = '<span class="im-lib-tags" title="' + esc(publicTags.join('、')) + '">' + publicTags.map(tag => '<span class="im-lib-tag">' + esc(tag) + '</span>').join('') + '</span>';
        const publicReview = item.reviewStatus === 'pending' ? '<span class="im-lib-review-status is-pending">待审核</span>' : item.reviewStatus === 'rejected' ? '<span class="im-lib-review-status is-rejected">已驳回</span>' : '';
        return '<article class="im-lib-card"><button type="button" data-preview="' + esc(item.id) + '" class="im-lib-card-open" aria-label="预览 ' + accessibleName + '"><span class="im-lib-thumb">' + media + typeBadge + (item.type === 'video' ? '<span class="im-lib-play"><img src="assets/workspace/public-library-play.svg" alt=""></span>' : '') + '</span>' +
          '<span class="im-lib-caption"><strong title="' + esc(title) + '">' + esc(title) + '</strong>' + publicReview + '<small class="im-lib-card-description" title="' + esc(assetContent(item) || '暂无内容') + '">' + esc(assetContent(item) || '暂无内容') + '</small>' + publicMetadata + '</span></button>' +
          (isWritable() && !group ? '<button type="button" class="im-lib-more" data-more="' + esc(item.id) + '" aria-label="管理 ' + accessibleName + '">' + icon('more') + '</button>' : '') + '</article>';
      }
      const directoryPath = path.map(folder => folder.name).join(' / ');
      return '<article class="im-lib-card"><button type="button" data-preview="' + esc(item.id) + '" class="im-lib-card-open im-lib-card-preview" aria-label="预览 ' + accessibleName + '"><span class="im-lib-thumb">' +
        media + '<span class="im-lib-kind">' + icon(item.type, 13) + kind + '</span>' +
        (item.type === 'video' ? '<span class="im-lib-play">' + icon('play', 17) + '</span>' : '') + '</span>' +
        '</button><span class="im-lib-caption"><strong title="' + esc(title) + '">' + esc(title) + '</strong></span>' +
        '<small class="im-lib-card-description" title="' + esc(assetContent(item) || '—') + '">' + esc(assetContent(item) || '—') + '</small>' +
        '<span class="im-lib-card-directory" title="' + esc(directoryPath) + '">' + esc(directoryPath || '—') + '</span>' +
        '<span class="im-lib-card-status">' + status + '</span>' + actions + '</article>';
    }
    function generalCard({ file, images, title, subtitle, usageSort, id }) {
      const video = file.type === 'video';
      const media = images ? images.slice(0,3).map(image => '<img src="' + esc(image.src) + '" loading="lazy" alt="">').join('')
        : video ? '<video src="' + esc(file.src) + '" poster="' + esc(file.poster || '') + '" preload="metadata" muted loop playsinline></video>'
        : '<img src="' + esc(file.src) + '" loading="lazy" alt="">';
      const badge = images ? images.length + ' 张' : video ? videoDuration(file.duration) : '';
      return '<article class="im-lib-card' + (images ? ' im-lib-group-card' : '') + '"><button type="button" class="im-lib-card-open" ' +
        (images ? 'data-group-open' : 'data-preview') + '="' + esc(id) + '" aria-label="' + (images ? '查看系列图 ' : '预览 ') + esc(title) +
        (images ? '，共 ' + images.length + ' 张' : '') + '">' +
        '<span class="im-lib-thumb' + (images ? ' im-lib-group-cover" data-count="' + Math.min(3,images.length) : '') + '">' + media +
        (images || video ? '<span class="im-general-badge">' + badge + '</span>' : '') + '</span>' +
        '<span class="im-lib-caption"><strong title="' + esc(title) + '">' + esc(title) + '</strong>' +
        '<small class="' + (usageSort ? 'im-general-usage' : 'im-lib-upload-time') + '">' + esc(subtitle) + '</small></span></button></article>';
    }
    function renderGeneral(within) {
      const files = data.assets.filter(item => within.has(item.folder));
      const cards = generalCards(files, { query, type, sort, facets:Object.fromEntries(facets) });
      $('.im-lib-location').innerHTML = '素材列表<span class="im-lib-count im-general-count">' + cards.length + '</span>';
      const grid = $('.im-lib-grid');
      grid.innerHTML = cards.map(generalCard).join('') ||
        '<div class="im-lib-empty" role="status"><strong>没有匹配的素材</strong><button type="button" class="im-lib-btn" data-clear-general>重置搜索和筛选</button></div>';
      grid.querySelector('[data-clear-general]')?.addEventListener('click', () => {
        query = type = $('.im-lib-search input').value = '';
        facets.clear(); typeMenu.select(''); filterControls.close(); update();
      });
      for (const video of grid.querySelectorAll('video')) {
        const thumb = video.parentElement;
        video.onloadedmetadata = () => { thumb.querySelector('.im-general-badge').textContent = videoDuration(video.duration); };
        thumb.onmouseenter = () => video.play().catch(() => {});
        thumb.onmouseleave = () => { video.pause(); video.currentTime = 0; };
      }
    }
    function updateResults() {
      if (isUpcoming()) {
        peopleHost.remove();
        $('.im-lib-grid').innerHTML = upcomingPlaceholder(category);
        return;
      }
      $('.im-lib-grid').classList.toggle('is-list', !!options.admin);
      const dirs = data.folders;
      const modelPattern = catalogModelPattern(dirs);
      const within = selected ? new Set(descendants(dirs, selected)) : category === 'all' ? null : categoryFolderIds(category);
      const folderVisible = folderId => {
        if (options.admin) return true;
        const root = folderPath(dirs, folderId)[0];
        return !root || canViewCategory(rootCategory(root));
      };
      const peopleAllowed = !facets.size && !options.admin && canViewCategory('people') && !selected && (category === 'all' || category === 'people') && (!type || type === 'person');
      const search = query.trim().toLocaleLowerCase();
      const people = peopleAllowed ? window.IMManagement.readPeople({ activeOnly: true }).filter(person => (person.name + ' ' + (person.voice || '')).toLocaleLowerCase().includes(search)) : [];
      peopleView?.setQuery(search, peopleAllowed);
      adminPeople?.setQuery(search);
      if (isGeneral()) return renderGeneral(within);
      const matches = values => values.some(value => String(value || '').toLocaleLowerCase().includes(search));
      const cards = [];
      const groups = new Map((data.groups || []).map(group => [group.id, { group, members: [] }]));
      const visible = data.assets.filter(item => (options.admin || isPublished(item)) &&
        (!options.admin || assetStatus === 'all' || (item.reviewStatus || 'published') === assetStatus) && folderVisible(item.folder) &&
        (!within || within.has(item.folder)) && matchesFacets(item) && (!type || type === item.type))
        .sort((a,b) => b.added - a.added || a.order - b.order || a.id.localeCompare(b.id));
      for (const item of visible) {
        const entry = groups.get(item.groupId);
        const published = isPublished(item);
        if (entry && published) entry.members.push(item);
        if (entry && published && !search) continue;
        const path = folderPath(dirs, item.folder);
        const { title, tags } = assetCaption(item, path, modelPattern);
        const displayTags = assetTags(item, path);
        const fields = [item.name, assetContent(item), assetScene(item), title, entry?.group.name, ...Object.values(productAttributes(item, path)), ...tags, ...displayTags, ...path.map(folder => folder.name)];
        if (!search || matches(fields)) cards.push({html:assetCard(item, title, entry?.group, path),designOrder:item.designOrder});
      }
      const groupCards = [];
      // 图片组以图片作为主素材，只归入“全部”和“图片”筛选。
      if ((category !== 'people' || selected) && (!type || type === 'image')) {
        const available = [...groups.values()].filter(({group, members}) => members.length && folderVisible(group.folder) && (!within || within.has(group.folder)))
          .sort((a,b) => ordered(a.group,b.group));
        for (const { group, members } of available) {
          const path = folderPath(dirs, group.folder);
          const cover = members.find(item => !item.parentId) || members[0];
          const coverPath = cover ? folderPath(dirs, cover.folder) : path;
          const coverTitle = cover ? assetCaption(cover, coverPath, modelPattern).title : group.name;
          const coverTags = cover ? assetTags(cover, coverPath) : [];
          if (search && !matches([group.name, coverTitle, cover && assetContent(cover), cover && assetScene(cover), ...(cover ? Object.values(productAttributes(cover, coverPath)) : []), ...coverTags, ...path.map(folder => folder.name)])) continue;
          groupCards.push({html:groupCard(group, members.sort(ordered), path),designOrder:group.designOrder});
        }
      }
      $('.im-lib-location').textContent = options.admin ? '' : '素材结果';
      peopleHost.remove();
      const orderedCards = groupCards.concat(cards);
      if (!options.admin) orderedCards.sort((a,b) => (a.designOrder ?? Infinity) - (b.designOrder ?? Infinity));
      $('.im-lib-grid').innerHTML = orderedCards.map(card=>card.html).join('') || (people.length ? '' : '<div class="im-lib-empty">' + icon(search || type ? 'search' : 'folder', 34) + '<strong>' + (search || type || facets.size ? '没有匹配的素材' : '暂无内容') + '</strong></div>');
      if (people.length) $('.im-lib-grid').append(peopleHost);
      refreshPreview();
    }
    function selectCategory(key, folderId = '') {
      directoryPicker?.close();
      if (key !== category) {
        facets.clear(); filterControls?.close();
        if (!options.admin) { type = ''; typeMenu.select(''); }
      }
      category = key;
      selected = folderId;
      if (key === 'people' || type === 'person') { type = ''; typeMenu.select(''); }
      if (key === 'vehicle') {
        const path = folderPath(data.folders, selected);
        const model = categoryRoots(key).find(item => path.some(folder => folder.id === item.id));
        rememberModel(model?.id || '');
      }
      update();
    }
    function openDirectoryPicker(trigger) {
      const key = trigger.dataset.category;
      const roots = categoryChildren(key);
      const name = categories.find(item => item.key === key).name;
      const initial = category === key ? selected : key === 'vehicle' ? rememberedModelId : '';
      const path = folderPath(data.folders, initial);
      const first = path.findIndex(folder => roots.some(item => item.id === folder.id));
      directoryPicker = window.IMLibraryDirectoryPicker.open({
        trigger, name, roots, children: id => childrenOf(data.folders, id),
        selectedId: category === key ? selected : null,
        path: first < 0 ? [] : path.slice(first),
        onSelect(id) {
          selectCategory(key, id);
          $('[data-category="' + key + '"]').focus({ preventScroll: true });
        },
        onClose() { directoryPicker = null; }
      });
    }
    function selectAndOpenDirectory(key) {
      if (directoryPicker?.trigger?.dataset.category === key) {
        directoryPicker.close(true);
        return;
      }
      directoryPicker?.close();
      if (category !== key) selectCategory(key);
      const trigger = $('[data-category="' + CSS.escape(key) + '"][aria-haspopup]');
      if (trigger) openDirectoryPicker(trigger);
    }
    function renderDirectories() {
      const directory = $('.im-lib-folders');
      const focused = directory.contains(document.activeElement) ? {...document.activeElement.dataset} : {};
      if (options.admin) {
        const branchId = key => 'im-lib-admin-branch-' + String(key).replace(/[^a-zA-Z0-9_-]/g, '-');
        function renderFolder(folder) {
          const children = childrenOf(data.folders, folder.id);
          const expanded = expandedDirectories.has(folder.id);
          const id = branchId(folder.id);
          const toggle = children.length
            ? '<button class="im-lib-admin-tree-toggle" type="button" data-tree-toggle="' + esc(folder.id) + '" aria-expanded="' + expanded + '" aria-controls="' + id + '" aria-label="' + (expanded ? '收起' : '展开') + esc(folder.name) + '的子目录"></button>'
            : '<span class="im-lib-admin-tree-spacer" aria-hidden="true"></span>';
          return '<li class="im-lib-admin-tree-item"><div class="im-lib-admin-tree-row' + (selected === folder.id ? ' is-selected' : '') + '">' +
            toggle + '<button class="im-lib-admin-tree-select" type="button" data-tree-select="' + esc(folder.id) + '" aria-pressed="' + (selected === folder.id) + '">' + esc(folder.name) + '</button></div>' +
            (children.length ? '<ul class="im-lib-admin-tree-children" id="' + id + '"' + (expanded ? '' : ' hidden') + '>' + children.map(renderFolder).join('') + '</ul>' : '') + '</li>';
        }
        const categoriesMarkup = visibleCategoryTabs().filter(item => item.key !== 'all').map(item => {
          const branchKey = 'category:' + item.key;
          const children = categoryChildren(item.key);
          const expanded = expandedDirectories.has(branchKey);
          const id = branchId(branchKey);
          const toggle = children.length
            ? '<button class="im-lib-admin-tree-toggle" type="button" data-tree-toggle="' + esc(branchKey) + '" aria-expanded="' + expanded + '" aria-controls="' + id + '" aria-label="' + (expanded ? '收起' : '展开') + esc(item.name) + '目录"></button>'
            : '<span class="im-lib-admin-tree-spacer" aria-hidden="true"></span>';
          const isSelected = category === item.key && !selected;
          return '<li class="im-lib-admin-tree-item"><div class="im-lib-admin-tree-row' + (isSelected ? ' is-selected' : '') + '">' +
            toggle + '<button class="im-lib-admin-tree-select" type="button" data-tree-category="' + esc(item.key) + '" aria-pressed="' + isSelected + '">' + esc(item.name) + '</button></div>' +
            (children.length ? '<ul class="im-lib-admin-tree-children" id="' + id + '"' + (expanded ? '' : ' hidden') + '>' + children.map(renderFolder).join('') + '</ul>' : '') + '</li>';
        }).join('');
        directory.innerHTML = '<nav class="im-lib-admin-tree" aria-label="按目录筛选素材"><ul class="im-lib-admin-tree-list">' + categoriesMarkup + '</ul></nav>';
        if (focused.treeCategory) directory.querySelector('[data-tree-category="' + CSS.escape(focused.treeCategory) + '"]')?.focus({preventScroll:true});
        else if (focused.treeSelect) directory.querySelector('[data-tree-select="' + CSS.escape(focused.treeSelect) + '"]')?.focus({preventScroll:true});
        else if (focused.treeToggle) directory.querySelector('[data-tree-toggle="' + CSS.escape(focused.treeToggle) + '"]')?.focus({preventScroll:true});
        return;
      }
      const path = folderPath(data.folders, selected);
      const leaf = path.at(-1);
      directory.innerHTML = '<div class="im-lib-folder-level" role="group" aria-label="一级目录">' +
        visibleCategoryTabs().filter(item => item.key !== 'all').map(({key, name, glyph}) => {
          const hasChildren = options.admin && key !== 'all' && categoryChildren(key).length > 0;
          const active = key === category;
          const folderName = options.admin && active && leaf ? leaf.name : ({vehicle:'通用', creative:'创意', people:'数字人'}[key] || name);
          const title = active && leaf ? ' title="' + esc(path.map(item => item.name).join(' / ')) + '"' : '';
          const attrs = hasChildren ? ' aria-haspopup="dialog" aria-expanded="false"' : '';
          return '<button type="button" class="im-lib-folder" data-category="' + key + '" aria-pressed="' +
            active + '"' + attrs + title + '>' + icon(glyph,15) + '<span>' + esc(folderName) + '</span>' +
            (hasChildren ? icon('chevron',12) : '') + '</button>';
        }).join('') + '</div>';
      if (focused.category) directory.querySelector('[data-category="' + CSS.escape(focused.category) + '"]')?.focus({preventScroll:true});
    }
    function update() {
      closePopup();
      const openCategory = directoryPicker?.trigger.dataset.category;
      directoryPicker?.close();
      if (!options.admin) {
        if (!visibleCategoryTabs().some(item => item.key === category)) {
          category = visibleCategoryTabs()[0]?.key || '';
          selected = type = ''; facets.clear(); typeMenu.select('');
        }
        root.classList.toggle('im-general-library', isGeneral());
        $('.im-general-sort-field').hidden = !isGeneral();
        $('.im-public-filter-toggle').classList.toggle('im-general-filter', isGeneral());
      }
      if (!options.admin && !canViewCategory('people') && type === 'person') { type = ''; typeMenu.select(''); }
      const path = folderPath(data.folders, selected);
      if (selected && (!path.length || rootCategory(path[0]) !== category)) selected = '';
      const managing = isWritable();
      const peopleContext = (category === 'people' && (options.admin || !selected)) || (category === 'all' && type === 'person' && options.admin);
      const managingPeople = options.admin && peopleContext && (window.IMManagement.can('people.manage') || window.IMManagement.can('people.review'));
      typeMenu.host.querySelector('[data-type-filter="person"]').hidden = category !== 'all' || (!options.admin && !canViewCategory('people'));
      root.classList.toggle('im-lib-people', !options.admin && peopleContext);
      $('.im-lib-results-head').hidden = options.admin ? peopleContext : isUpcoming();
      const statusTabs = $('.im-lib-status-tabs');
      if (statusTabs) {
        statusTabs.hidden = peopleContext;
        statusTabs.innerHTML = [['all','全部'],['pending','待审核'],['published','已发布'],['rejected','已驳回']].map(([value,label]) =>
          '<button type="button" class="im-lib-status-tab" data-status-filter="' + value + '" aria-pressed="' + (assetStatus === value) + '">' + label + '</button>').join('');
      }
      const listHeader = $('.im-lib-list-header');
      if (listHeader) listHeader.hidden = peopleContext;
      adminPeopleHost.hidden = !managingPeople;
      $('.im-lib-grid').hidden = managingPeople;
      const searchInput = $('.im-lib-search input');
      searchInput.placeholder = options.admin ? (peopleContext ? '搜索数字人名称' : '搜索名称、关键词') : '素材名称、关键词';
      searchInput.setAttribute('aria-label', searchInput.placeholder);
      const directoryButton = !options.admin && managing && !peopleContext ? '<button type="button" class="im-lib-btn" data-action="folders">' + icon('folder',16) + '目录管理</button>' : '';
      const adminDirectoryButton = $('.im-lib-admin-manage');
      if (adminDirectoryButton) adminDirectoryButton.hidden = !managing || peopleContext;
      const addButton = peopleContext ? (options.admin && window.IMManagement.can('people.manage') ? '<button type="button" class="im-lib-btn primary" data-action="add-person">' + icon('plus',16) + '添加数字人</button>' : '') :
        (managing ? '<button type="button" class="im-lib-btn primary" data-action="upload" aria-label="上传素材" title="上传素材">' + icon('upload',16) + '<span class="im-lib-action-label">上传素材</span></button>' : '');
      const groupButton = managing && !peopleContext ? '<button type="button" class="im-lib-btn" data-action="new-group" aria-label="新建图片组" title="新建图片组">' + icon('plus',16) + '<span class="im-lib-action-label">新建图片组</span></button>' : '';
      $('.im-lib-actions').innerHTML = directoryButton + groupButton + addButton + (data.readOnly && !peopleContext ? '<span class="im-lib-muted">本地存储不可用，仅可浏览</span>' : '');
      renderDirectories();
      renderFacets();
      updateResults();
      const trigger = openCategory && $('[data-category="' + openCategory + '"][aria-haspopup]');
      if (trigger) openDirectoryPicker(trigger);
    }
    async function refresh() {
      const now = ++ticket;
      const next = await readRecords();
      if (!alive || now !== ticket) return;
      data = options.admin ? next : publicRecords(next);
      if (rememberedModelId && !categoryRoots('vehicle').some(folder => folder.id === rememberedModelId)) rememberModel('');
      update();
      activeFolderPicker?.refresh();
    }
    function destroy() {
      alive = false; ++ticket;
      listeners.delete(refresh);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escapeMenu);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('im-permissions-changed', update);
      window.removeEventListener('resize', layoutFilterPanel);
      document.removeEventListener('scroll', layoutFilterPanel, true);
      filterHeaderObserver?.disconnect();
      filterControls?.destroy();
      typeMenu.close(); directoryPicker?.close();
      peopleView?.dispose(); adminPeople?.dispose(); clearTimeout(timer); activeFolderPicker?.dispose(); dialog?.remove(); closePopup(); root.remove();
      views.delete(container);
    }
    function outside(event) {
      if (!root.isConnected) { destroy(); return; }
      if (!typeMenu.host.contains(event.target)) typeMenu.close();
      if (popup && !popup.contains(event.target) && !event.target.closest('[data-more]')) closePopup();
    }
    function escapeMenu(event) { if (event.key === 'Escape' && popup) { const parent = popup.parentElement; closePopup(); parent?.querySelector('[data-more]')?.focus(); } }
    function visible() { if (!document.hidden) refresh(); }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escapeMenu);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('im-permissions-changed', update);
    if (!options.admin) {
      window.addEventListener('resize', layoutFilterPanel);
      document.addEventListener('scroll', layoutFilterPanel, true);
    }
    $('.im-lib-search input').addEventListener('input', e => { query = e.target.value; closePopup(); updateResults(); });

    function closeDialog() { dialog?.close(); }
    function modal(title, content, cls = '') {
      activeFolderPicker?.dispose(); activeFolderPicker = null;
      closePopup(); dialog?.remove();
      const el = document.createElement('dialog');
      el.className = 'im-lib-dialog ' + cls;
      el.setAttribute('aria-label', title);
      el.innerHTML = '<div class="im-lib-dhead"><h2>' + esc(title) + '</h2><button type="button" data-close aria-label="关闭">' + icon('close') + '</button></div>' + content;
      root.append(el); dialog = el;
      el.addEventListener('close', () => { el.remove(); if (dialog === el) dialog = null; });
      el.addEventListener('click', e => {
        if (e.target.closest('[data-close]')) closeDialog();
        if (e.target === el) {
          const r = el.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog();
        }
      });
      el.addEventListener('cancel', event => {
        if (!el.classList.contains('is-image-fullscreen')) return;
        event.preventDefault();
        const image = el.querySelector('[data-image-fullscreen]');
        setPreviewFullscreen(image, false);
        image?.focus({ preventScroll:true });
      });
      el.showModal();
      return el;
    }
    const footer = (text, danger = false) => '<p class="im-lib-error" role="alert"></p><div class="im-lib-footer"><button type="button" class="im-lib-btn" data-close>取消</button><button class="im-lib-btn ' + (danger ? 'danger' : 'primary') + '" type="submit">' + esc(text) + '</button></div>';
    function onSave(el, action, success, returnFolders = false, canSubmit = () => true) {
      const form = el.querySelector('form');
      form.onsubmit = async e => {
        e.preventDefault();
        const submit = form.querySelector('[type=submit]');
        if (submit.disabled || !canSubmit()) return;
        submit.disabled = true;
        form.setAttribute('aria-busy', 'true');
        try {
          if (!isWritable()) throw new Error('当前角色没有素材管理权限');
          await action(form);
          if (!alive) return;
          await refresh();
          if (!alive) return;
          if (dialog === el) {
            closeDialog();
            if (returnFolders) manageFolders();
          }
          toast(success);
        } catch(error) {
          el.querySelector('.im-lib-error').textContent = error.name === 'QuotaExceededError' ? '本地空间不足，请减少上传文件后重试。' : error.message || '保存失败，请重试';
        } finally {
          form.removeAttribute('aria-busy');
          submit.disabled = !canSubmit();
        }
      };
    }
    const must = (condition, message) => { if (!condition) throw new Error(message); };
    const named = value => { const name = value.trim(); must(name && name.length <= 100, '请输入 1–100 个字符的名称'); return name; };
    const requireFolder = (dirs, key) => must(dirs.some(f => f.id === key), '目标目录已不存在，请重新选择');
    function requireLeafFolder(dirs, key) {
      requireFolder(dirs, key);
      must(!hasSubfolders(dirs, key), '该目录下有子目录，请选择末级目录');
    }

    function manageFolders(startAtRoot = false) {
      const el = modal('目录管理', '<div class="im-lib-dir-tools"><span data-folder-count></span></div><ul class="im-lib-dir-list" aria-label="目录列表"></ul>', 'im-lib-wide');
      const list = el.querySelector('.im-lib-dir-list');
      let draftRow;
      function renderList(dirs) {
        const rows = treeRows(dirs);
        el.querySelector('[data-folder-count]').textContent = rows.length + ' 个目录';
        list.innerHTML = rows.map(f => {
          const name = esc(f.name), key = esc(f.id);
          const addLabel = '在「' + name + '」下添加子目录';
          const add = '<button type="button" data-add-child="' + key + '" title="' + addLabel + '" aria-label="' + addLabel + '">' + icon('plus',16) + '</button>';
          const actions = [['edit','重命名'], ['move','移动'], ['trash','删除']].map(([action,label]) =>
            '<button type="button" data-dir="' + key + '" data-dir-action="' + action + '" title="' + label + '" aria-label="' + label + name + '">' + icon(action,15) + '</button>');
          return '<li style="--depth:' + Math.min(f.depth,5) + '"><span class="im-lib-dir-name">' + icon('folder',16) + '<span title="' + name + '">' + name +
            '</span></span><div>' + add + actions.join('') + '</div></li>';
        }).join('') + '<li><button type="button" class="im-lib-add-root" data-add-child="">' + icon('plus',16) + '添加一级目录</button></li>';
      }
      function addAt(trigger) {
        if (draftRow?.dataset.parent === trigger.dataset.addChild) {
          draftRow.querySelector('input').focus();
          return;
        }
        draftRow?.remove();
        const parent = trigger.dataset.addChild;
        const row = trigger.closest('li');
        draftRow = document.createElement('li');
        draftRow.dataset.parent = parent;
        draftRow.style.setProperty('--depth', String(parent ? Math.min(5, Number(row.style.getPropertyValue('--depth')) + 1) : 0));
        const label = parent ? '子目录名称' : '一级目录名称';
        draftRow.innerHTML = '<form class="im-lib-dir-create">' + icon('folder',16) +
          '<input name="title" aria-label="' + label + '" placeholder="' + label + '" maxlength="100" required>' +
          '<button type="submit">保存</button><button type="button" data-cancel>取消</button><p class="im-lib-error" role="alert"></p></form>';
        if (parent) row.after(draftRow); else row.before(draftRow);
        const form = draftRow.querySelector('form');
        const input = form.elements.title;
        function cancel() {
          draftRow.remove();
          draftRow = null;
          trigger.focus();
        }
        form.querySelector('[data-cancel]').onclick = cancel;
        form.onkeydown = e => {
          if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); cancel(); }
        };
        form.onsubmit = async e => {
          e.preventDefault();
          if (list.inert) return;
          list.inert = true;
          try {
            must(isWritable(), '当前角色没有素材管理权限');
            const folder = { id:id(), name:named(input.value), parent, order:Date.now(), note:'' };
            let savedDirs;
            await commit(({ dirs, folders }) => {
              if (parent) requireFolder(dirs, parent);
              must(!dirs.some(f => f.parent === parent && f.name === folder.name), '该目录下已有同名目录');
              folders.add(folder);
              savedDirs = [...dirs, folder];
            });
            if (!el.open || !el.isConnected) return;
            data = { ...data, folders:savedDirs };
            renderList(savedDirs);
            draftRow = null;
            list.inert = false;
            list.querySelector('[data-add-child="' + CSS.escape(folder.id) + '"]').focus();
            toast('目录已创建');
          } catch (error) {
            list.inert = false;
            form.querySelector('.im-lib-error').textContent = error.message || '创建失败，请重试';
            input.focus();
          }
        };
        input.focus();
      }
      list.onclick = e => {
        const b = e.target.closest('button');
        if (!b || list.inert) return;
        if (b.hasAttribute('data-add-child')) addAt(b);
        else if (b.dataset.dir) folderForm(b.dataset.dirAction, b.dataset.dir);
      };
      renderList(data.folders);
      if (startAtRoot) addAt(list.querySelector('[data-add-child=""]'));
    }
    function folderForm(action, key) {
      const dir = data.folders.find(f => f.id === key);
      if (!dir) { manageFolders(); toast('该目录已被删除'); return; }
      const moving = action === 'move', deleting = action === 'trash';
      const excluded = new Set(descendants(data.folders, key));
      const confirmedFiles = deleting ? new Set(data.assets.filter(item => excluded.has(item.folder)).map(item => item.id)) : null;
      const confirmedGroups = deleting ? new Set(data.groups.filter(group => excluded.has(group.folder)).map(group => group.id)) : null;
      const contents = deleting ? '<p class="im-lib-confirm">删除「' + esc(dir.name) + '」？其中包含 ' + (excluded.size - 1) + ' 个子目录、' + confirmedGroups.size + ' 个图片组和 ' + confirmedFiles.size + ' 个素材，删除后无法恢复。</p>' :
        (!moving ? '<label>目录名称<input name="title" value="' + esc(dir.name) + '" required maxlength="100" placeholder="输入目录名称"></label>' : '') +
        (moving ? folderField('上级目录', 'parent', true, true) : '');
      const el = modal(({ edit:'重命名目录', move:'移动目录', trash:'删除目录' })[action], '<form>' + contents + footer(deleting ? '删除目录' : '保存', deleting) + '</form>');
      el.querySelector('[name="title"]')?.select();
      if (moving) attachFolderPicker(el, dir.parent, { allowRoot:true, allowBranches:true, exclude:excluded });
      onSave(el, form => commit(({ dirs, files, groupRecords, folders, assets, groups, blobs }) => {
        const current = dirs.find(f => f.id === key);
        must(current, '该目录已被删除');
        if (deleting) {
          const ids = new Set(descendants(dirs, key));
          const removed = files.filter(item => ids.has(item.folder));
          const removedGroups = groupRecords.filter(group => ids.has(group.folder));
          must(ids.size === excluded.size && [...ids].every(fid => excluded.has(fid)) &&
            removedGroups.length === confirmedGroups.size && removedGroups.every(group => confirmedGroups.has(group.id)) &&
            removed.length === confirmedFiles.size && removed.every(item => confirmedFiles.has(item.id)), '目录内容已变更，请重新确认删除');
          removed.forEach(item => { assets.delete(item.id); blobs.delete(item.id); });
          removedGroups.forEach(group => groups.delete(group.id));
          ids.forEach(fid => folders.delete(fid)); return;
        }
        const parent = form.elements.parent?.value ?? current.parent;
        if (parent) requireFolder(dirs, parent);
        must(!descendants(dirs, key).includes(parent), '无法移动到自身或子目录');
        const name = moving ? current.name : named(form.elements.title.value);
        must(!dirs.some(f => f.id !== key && f.parent === parent && f.name === name), '该目录下已有同名目录');
        folders.put({ ...current, parent, name });
      }), deleting ? '目录已删除' : '目录已保存', true);
    }

    function assetForm(action, key) {
      const item = data.assets.find(f => f.id === key);
      if (!item) return;
      if (item.groupId) { openGroupEditor(item.groupId); return; }
      const deleting = action === 'trash', moving = action === 'move', editing = action === 'edit';
      const resubmitting = editing && item.reviewStatus === 'rejected';
      if (!deleting && !moving && !editing) return;
      const descriptionLabel = descriptionLabelByType[item.type] || '内容';
      const richMetadata = metadataTypes.has(item.type);
      const attributes = productAttributes(item, folderPath(data.folders, item.folder));
      const initialKeywords = assetTags(item, folderPath(data.folders, item.folder)).join('、');
      const preview = mediaPreview(item);
      const extraMetadata = richMetadata ?
        '<fieldset class="im-lib-product-fields"><legend>产品属性</legend><div>' +
          '<label>车系<input name="series" value="' + esc(attributes.series) + '"></label>' +
          '<label>产品点<input name="productPoint" value="' + esc(attributes.productPoint) + '"></label>' +
          '<label>车内色<input name="interiorColor" value="' + esc(attributes.interiorColor) + '"></label>' +
          '<label>车外色<input name="exteriorColor" value="' + esc(attributes.exteriorColor) + '"></label></div></fieldset>' +
        '<label>场景<input name="scene" value="' + esc(assetScene(item)) + '"></label>' +
        '<label>关键词<input name="keywords" value="' + esc(initialKeywords) + '" placeholder="用顿号或逗号分隔"></label>' : '';
      const content = deleting ? '<p class="im-lib-confirm">删除「' + esc(item.name) + '」？此操作无法撤销。</p>' : moving
        ? folderField('目标目录', 'folder', false, true)
        : '<section class="im-lib-edit-file-area"><div class="im-lib-edit-file-head"><strong>素材文件</strong><button type="button" class="im-lib-btn danger" data-remove-file>' + icon('trash',14) + '删除当前文件</button></div>' +
          '<div class="im-lib-edit-preview" data-asset-preview aria-label="素材预览">' + preview + '</div>' +
          '<label class="im-lib-edit-upload" data-upload-prompt hidden><span>上传同类型素材文件</span><input type="file" name="replacement" accept="' + accept + '"><small data-replacement-name>删除文件后，请选择要上传的文件</small></label></section>' +
          '<label>素材名称<input name="title" value="' + esc(item.name) + '" maxlength="100" required></label>' +
          '<label>' + descriptionLabel + '<textarea class="im-lib-description-field" name="content" aria-label="' + descriptionLabel + '" rows="3"' + (item.type === 'image' ? ' required' : '') + '>' + esc(assetContent(item)) + '</textarea></label>' + extraMetadata +
          folderField('所在目录', 'folder', false, true);
      const submitLabel = deleting ? '删除素材' : moving ? '移动' : resubmitting ? '保存并提交' : '保存修改';
      const el = modal(deleting ? '删除素材' : moving ? '移动素材' : '编辑素材', '<form>' + content + footer(submitLabel, deleting) + '</form>', editing ? 'im-lib-asset-editor' : '');
      el.querySelector('[name="title"]')?.select();
      let replacementFile = null, replacementUrl = '', fileRemoved = false;
      if (editing) {
        const input = el.querySelector('[name="replacement"]');
        const previewHost = el.querySelector('[data-asset-preview]');
        const replacementName = el.querySelector('[data-replacement-name]');
        const uploadPrompt = el.querySelector('[data-upload-prompt]');
        const removeFile = el.querySelector('[data-remove-file]');
        const titleInput = el.querySelector('[name="title"]');
        const showPreview = (src, name) => {
          let media;
          if (item.type === 'image') {
            media = document.createElement('img'); media.alt = name;
          } else if (item.type === 'video') {
            media = document.createElement('video'); media.controls = true; media.playsInline = true; media.preload = 'metadata';
          } else {
            media = document.createElement('audio'); media.controls = true; media.preload = 'metadata';
          }
          media.src = src;
          previewHost.replaceChildren(media);
        };
        removeFile.onclick = () => {
          fileRemoved = true;
          const media = previewHost.querySelector('video,audio');
          media?.pause();
          previewHost.replaceChildren();
          previewHost.classList.add('is-empty');
          previewHost.textContent = '当前文件已删除';
          uploadPrompt.hidden = false;
          removeFile.hidden = true;
          replacementName.textContent = '请选择与当前素材类型相同的文件';
          input.focus();
        };
        input.onchange = () => {
          const file = input.files?.[0];
          if (!file) return;
          if (fileType(file) !== item.type) {
            input.value = '';
            replacementFile = null;
            if (replacementUrl) URL.revokeObjectURL(replacementUrl);
            replacementUrl = '';
            replacementName.textContent = '请选择与当前素材类型相同的文件';
            previewHost.replaceChildren();
            previewHost.classList.add('is-empty');
            previewHost.textContent = '当前文件已删除';
            el.querySelector('.im-lib-error').textContent = '请选择与当前素材类型相同的文件（' + labelByType[item.type] + '）。';
            return;
          }
          if (replacementUrl) URL.revokeObjectURL(replacementUrl);
          replacementFile = file;
          replacementUrl = URL.createObjectURL(file);
          replacementName.textContent = file.name + ' · ' + shortSize(file.size);
          titleInput.value = file.name;
          previewHost.classList.remove('is-empty');
          showPreview(replacementUrl, file.name);
          el.querySelector('.im-lib-error').textContent = '';
        };
        el.addEventListener('close', () => { if (replacementUrl) URL.revokeObjectURL(replacementUrl); }, { once:true });
      }
      if (!deleting) attachFolderPicker(el, item.folder, { allowBranches:true });
      onSave(el, form => commit(({ dirs, files, assets, blobs, invalidateBlob }) => {
        const current = files.find(f => f.id === key);
        must(current, '该素材已被删除');
        must(!current.groupId, '该图片已加入图片组，请在组内管理');
        if (deleting) { assets.delete(key); blobs.delete(key); return; }
        if (moving) {
          must(current.folder === item.folder, '素材目录已变更，请重新选择');
          requireFolder(dirs, form.elements.folder.value);
          current.folder = form.elements.folder.value;
          current.aiTags = generateAiTags(current, folderPath(dirs, current.folder));
        } else if (editing) {
          must(!fileRemoved || replacementFile, '请上传素材文件后再保存');
          must(current.reviewStatus === item.reviewStatus && current.reviewedAt === item.reviewedAt, '素材状态已更新，请重新打开编辑');
          must(current.name === item.name && current.folder === item.folder && assetContent(current) === assetContent(item) && assetScene(current) === assetScene(item) &&
            JSON.stringify(productAttributes(current, folderPath(data.folders, current.folder))) === JSON.stringify(productAttributes(item, folderPath(data.folders, item.folder))) &&
            JSON.stringify(assetTags(current)) === JSON.stringify(assetTags(item)) &&
            current.size === item.size && current.src === item.src,
            '素材已更新，请重新打开编辑');
          const folder = form.elements.folder.value;
          requireFolder(dirs, folder);
          const content = form.elements.content.value.trim();
          must(current.type !== 'image' || content, '请填写图片内容');
          current.name = named(form.elements.title.value);
          current.folder = folder;
          current.content = content;
          current.description = content;
          if (richMetadata) {
            current.scene = form.elements.scene.value.trim();
            current.productAttributes = {
              series:form.elements.series.value.trim(),
              productPoint:form.elements.productPoint.value.trim(),
              interiorColor:form.elements.interiorColor.value.trim(),
              exteriorColor:form.elements.exteriorColor.value.trim(),
            };
            current.keywords = parseKeywords(form.elements.keywords.value);
          }
          if (replacementFile) {
            must(fileType(replacementFile) === current.type, '素材文件类型与当前素材不一致，请重新选择');
            current.size = replacementFile.size;
            current.src = '';
            if (current.type === 'video') current.poster = '';
            blobs.put(replacementFile, key);
            invalidateBlob(key);
          }
          current.aiTags = generateAiTags(current, folderPath(dirs, current.folder));
          if (resubmitting) Object.assign(current, pendingReview());
        }
        assets.put(current);
      }).then(() => { if (resubmitting) assetStatus = 'pending'; }), deleting ? '素材已删除' : moving ? '素材已移动' : resubmitting ? '修改已保存，素材已提交审核' : '素材已更新');
    }

    function reviewAsset(item) {
      const path = folderPath(data.folders, item.folder).map(folder => folder.name).join(' / ') || '未分配目录';
      const title = assetCaption(item, folderPath(data.folders, item.folder), catalogModelPattern(data.folders)).title;
      const src = esc(item.src || '');
      const preview = item.type === 'image' ? (src ? '<img src="' + src + '" alt="' + esc(title) + '">' : '<div class="im-lib-review-empty">预览图暂不可用</div>') :
        item.type === 'video' ? (src ? '<video controls playsinline preload="metadata" src="' + src + '"' + (item.poster ? ' poster="' + esc(item.poster) + '"' : '') + '></video>' : '<div class="im-lib-review-empty">视频暂不可用</div>') :
          (src ? '<audio controls preload="metadata" src="' + src + '"></audio>' : '<div class="im-lib-review-empty">音频暂不可用</div>');
      const tags = assetTags(item, folderPath(data.folders, item.folder))
        .map(tag => '<span class="im-lib-tag">' + esc(tag) + '</span>').join('');
      const attributes = productAttributes(item, folderPath(data.folders, item.folder));
      const details = '<dl class="im-lib-review-details"><div><dt>素材类型</dt><dd>' + esc(labelByType[item.type]) + '</dd></div>' +
        '<div><dt>所属目录</dt><dd>' + esc(path) + '</dd></div>' +
        (metadataTypes.has(item.type) ? '<div><dt>车系</dt><dd>' + esc(attributes.series || '—') + '</dd></div><div><dt>产品点</dt><dd>' + esc(attributes.productPoint || '—') + '</dd></div>' +
          '<div><dt>车内色</dt><dd>' + esc(attributes.interiorColor || '—') + '</dd></div><div><dt>车外色</dt><dd>' + esc(attributes.exteriorColor || '—') + '</dd></div>' +
          '<div><dt>场景</dt><dd>' + esc(assetScene(item) || '—') + '</dd></div>' : '') +
        '<div><dt>内容</dt><dd>' + esc(assetContent(item) || '—') + '</dd></div>' +
        '<div><dt>关键词</dt><dd><span class="im-lib-tags">' + tags + '</span></dd></div></dl>';
      const el = modal('审核素材', '<div class="im-lib-review-summary"><div><strong>' + esc(title) + '</strong><span class="im-lib-status-pill is-pending">待审核</span></div></div>' +
        '<div class="im-lib-review-layout"><section class="im-lib-edit-preview-wrap"><strong>' + esc(labelByType[item.type] || '素材') + '预览</strong><div class="im-lib-edit-preview">' + preview + '</div></section>' + details + '</div>' +
        '<p class="im-lib-error" role="alert"></p>' +
        '<div class="im-lib-review-actions" data-review-actions><button type="button" class="im-lib-btn danger" data-review-reject-open>驳回</button><button type="button" class="im-lib-btn primary" data-review-approve>审核通过并发布</button></div>' +
        '<div class="im-lib-review-reject-panel" data-review-reject-panel hidden><label>驳回原因<textarea class="im-lib-description-field" data-review-reason rows="3" maxlength="200" required placeholder="填写具体原因，方便提交人修改"></textarea></label>' +
        '<div class="im-lib-review-actions"><button type="button" class="im-lib-btn" data-review-back>返回审核</button><button type="button" class="im-lib-btn danger" data-review-confirm-reject>确认驳回</button></div></div>', 'im-lib-preview im-lib-review-dialog');
      const actions = el.querySelector('[data-review-actions]');
      const rejectPanel = el.querySelector('[data-review-reject-panel]');
      const reason = el.querySelector('[data-review-reason]');
      const error = el.querySelector('[role="alert"]');
      const applyReview = async (action, reviewReason = '') => {
        const buttons = [...el.querySelectorAll('button')];
        buttons.forEach(button => { button.disabled = true; });
        error.textContent = '';
        try {
          if (!canReview()) throw new Error('当前角色没有素材审核权限');
          await commit(({ files, assets }) => {
            const current = files.find(asset => asset.id === item.id);
            must(current, '该素材已被删除');
            must(current.reviewStatus === 'pending' && current.submittedAt === item.submittedAt, '素材状态已更新，请重新审核');
            assets.put({ ...current, reviewStatus:action === 'approve' ? 'published' : 'rejected', reviewedAt:Date.now(), ...(action === 'reject' && { reviewReason }) });
            assetStatus = action === 'approve' ? 'published' : 'rejected';
          });
          if (!alive) return;
          await refresh();
          if (!alive) return;
          if (dialog === el) closeDialog();
          toast(action === 'approve' ? '素材已审核并发布' : '素材已驳回');
        } catch (failure) {
          error.textContent = failure.name === 'QuotaExceededError' ? '本地空间不足，请稍后重试。' : failure.message || '审核失败，请重试';
        } finally { buttons.forEach(button => { button.disabled = false; }); }
      };
      el.querySelector('[data-review-approve]').onclick = () => applyReview('approve');
      el.querySelector('[data-review-reject-open]').onclick = () => { actions.hidden = true; rejectPanel.hidden = false; reason.focus(); };
      el.querySelector('[data-review-back]').onclick = () => { rejectPanel.hidden = true; actions.hidden = false; error.textContent = ''; el.querySelector('[data-review-reject-open]').focus(); };
      el.querySelector('[data-review-confirm-reject]').onclick = () => {
        const value = reason.value.trim();
        if (!value) { error.textContent = '请填写驳回原因。'; reason.focus(); return; }
        applyReview('reject', value);
      };
    }

    function assetStatusAction(action, key) {
      if (action === 'review' ? !canReview() : !isWritable()) return;
      const item = data.assets.find(asset => asset.id === key);
      if (!item) { toast('该素材已不存在，请刷新列表'); return; }
      if (action === 'review') { reviewAsset(item); return; }
      const config = {
        publish: { title:'提交发布审核', copy:'提交后素材会进入“待审核”列表，审核通过后才会发布。', submit:'提交审核', success:'已提交审核，审核通过后才会发布', danger:false },
        unpublish: { title:'下架素材', copy:'下架后，素材会从公共素材中隐藏。确认继续吗？', submit:'确认下架', success:'素材已下架', danger:true }
      }[action];
      if (!config) return;
      const expectedStatus = item.reviewStatus || 'published';
      const el = modal(config.title, '<form><p class="im-lib-confirm">' + config.copy + '</p>' + footer(config.submit, config.danger) + '</form>');
      onSave(el, () => commit(({ files, assets }) => {
        const current = files.find(asset => asset.id === key);
        must(current, '该素材已被删除');
        const currentStatus = current.reviewStatus || 'published';
        must(currentStatus === expectedStatus, '素材状态已更新，请重新确认');
        if (action === 'unpublish') must(isPublished(current), '该素材已下架');
        if (action === 'publish') must(currentStatus !== 'pending' && !isPublished(current), '该素材已发布或正在审核');
        const changes = {
          publish: pendingReview(),
          unpublish: { reviewStatus:'unpublished', unpublishedAt:Date.now() }
        }[action];
        assets.put({ ...current, ...changes });
        assetStatus = ({publish:'pending', unpublish:'all'})[action];
      }), config.success);
    }

    function openGroupEditor(key, initialAssetId) {
      if (!isWritable()) return;
      if (!data.folders.length) { manageFolders(true); toast('请先创建素材目录'); return; }
      const group = data.groups.find(item => item.id === key);
      if (key && !group) { toast('该图片组已不存在'); return; }
      const source = data.assets.find(item => item.id === initialAssetId);
      window.IMLibraryGroupEditor.open({
        group, folderId: group?.folder || source?.folder || destinationFolder(),
        initialAssetId, data, modal, footer, onSave, commit, id, esc, icon, folderField, attachFolderPicker, attachImageFilter, requireLeafFolder, fileType
      });
    }

    function groupAction(action, key) {
      if (!isWritable()) return;
      const group = data.groups.find(item => item.id === key);
      if (!group) return;
      const dissolve = action === 'trash';
      const members = new Set(data.assets.filter(item => item.groupId === key).map(item => item.id));
      const title = dissolve ? '解散图片组' : '移动图片组';
      const content = dissolve
        ? '<p class="im-lib-confirm">解散「' + esc(group.name) + '」？组内 ' + members.size + ' 张图片将保留在原目录，主图和子图将各自成为独立素材，图片内容也会保留。</p>'
        : folderField('目标目录', 'folder', false, true);
      const el = modal(title, '<form>' + content + footer(dissolve ? title : '移动', dissolve) + '</form>');
      if (!dissolve) attachFolderPicker(el, group.folder, { allowBranches:true });
      onSave(el, form => commit(({ dirs, files, groupRecords, assets, groups }) => {
        const current = groupRecords.find(item => item.id === key);
        must(current, '图片组已不存在，请返回素材库');
        const images = files.filter(item => item.groupId === key);
        must(current.folder === group.folder && current.name === group.name &&
          images.length === members.size && images.every(item => members.has(item.id)), '图片组已变更，请重新确认');
        if (dissolve) {
          groups.delete(key);
          for (const image of images) {
            delete image.parentId;
            delete image.groupId;
            assets.put(image);
          }
        } else {
          const folder = form.elements.folder.value;
          requireFolder(dirs, folder);
          must(!groupRecords.some(item => item.id !== key && item.name === current.name && item.folder === folder), '目标目录下已有同名图片组');
          groups.put({ ...current, folder });
          images.forEach(image => assets.put({ ...image, folder }));
        }
      }), dissolve ? '图片组已解散，图片和说明已保留' : '图片组已移动');
    }

    function folderField(label, name, allowRoot = false, allowBranches = false) {
      const title = esc(label);
      return '<div class="im-target-field" data-target-picker data-allow-root="' + allowRoot + '" data-allow-branches="' + allowBranches + '"><span data-target-label>' + title + '</span><input type="hidden" name="' + esc(name) + '">' +
        '<div class="im-clearable-selection"><button type="button" class="im-target-trigger" role="combobox" aria-haspopup="dialog" aria-required="' + (!allowRoot) + '" aria-expanded="false">' + icon('folder',16) +
        '<span class="im-target-value"><span class="im-target-leaf"></span></span><span class="im-target-caret" aria-hidden="true">' + icon('chevron',15) + '</span></button>' +
        '<button type="button" class="im-selection-clear" aria-label="清除' + title + '" title="清除' + title + '" hidden>' + icon('close',15) + '</button></div><div class="im-target-panel" role="dialog" aria-label="选择' + title + '" hidden>' +
        '<div class="im-target-search">' + icon('search',16) + '<input type="search" aria-label="搜索目录名称" placeholder="搜索目录名称"></div>' +
        '<div class="im-target-cascade" role="group" aria-label="' + title + '级联目录"></div></div></div>';
    }

    function attachImageFilter(el, onFilter) {
      el.querySelector('[data-folder-filter]').innerHTML = folderField('所在目录', 'imageSourceFolder', false, true);
      const picker = attachFolderPicker(el, '', { allowBranches:true, optional:true });
      const field = el.querySelector('[name=imageSourceFolder]');
      field.addEventListener('change', () => onFilter(field.value ? new Set(descendants(data.folders, field.value)) : null));
      return picker;
    }

    function attachFolderPicker(el, initial, { allowRoot = false, allowBranches = false, optional = false, exclude = new Set() } = {}) {
      const host = el.querySelector('[data-target-picker]');
      const field = host.querySelector('input[type=hidden]');
      const label = host.querySelector('[data-target-label]').textContent;
      const missing = '请选择' + label;
      const error = el.querySelector('.im-lib-error');
      const trigger = host.querySelector('[role=combobox]');
      const clear = host.querySelector('.im-selection-clear');
      const panel = host.querySelector('.im-target-panel');
      const search = panel.querySelector('input'), cascade = panel.querySelector('.im-target-cascade');
      const cascadeId = 'im-target-' + id();
      const panelId = cascadeId + '-panel';
      panel.id = panelId;
      cascade.id = cascadeId;
      trigger.setAttribute('aria-controls', panelId);
      let active = '', open = false;
      let cascadePath = [];
      let hoverTimer, hoverOption;
      function cancelHover() {
        clearTimeout(hoverTimer);
        hoverOption = null;
      }
      const availableChildren = parent => childrenOf(data.folders, parent).filter(folder => !exclude.has(folder.id));
      const hasAvailableChildren = parent => availableChildren(parent).length > 0;
      field.value = initial || '';
      let lastSelection = field.value;
      if (error) error.id ||= 'im-target-error-' + id();
      if (optional) trigger.setAttribute('aria-required', 'false');

      function draw(focusActive = false) {
        const dirs = data.folders;
        const path = field.value && dirs.some(folder => folder.id === field.value && !exclude.has(folder.id)) &&
          (allowBranches || !hasAvailableChildren(field.value)) ? folderPath(dirs, field.value) : [];
        if (field.value && !path.length) field.value = '';
        clear.hidden = !field.value;
        const fullPath = path.map(f => f.name).join(' / ');
        const selectedPath = trigger.querySelector('.im-target-leaf');
        selectedPath.textContent = fullPath || (allowRoot ? '根目录' : '请选择目录');
        selectedPath.classList.toggle('is-placeholder', !fullPath && !allowRoot);
        if (lastSelection !== field.value) {
          lastSelection = field.value;
          field.dispatchEvent(new Event('change', { bubbles:true }));
        }
        selectedPath.title = fullPath;
        trigger.title = fullPath;
        trigger.setAttribute('aria-label', label + (fullPath ? '，' + fullPath : ''));
        if (!open) return;
        const normalize = value => value.normalize('NFKC').toLocaleLowerCase().replace(/\s*\/\s*/g, '/');
        const words = normalize(search.value).trim().split(/\s+/).filter(Boolean);
        const filtering = words.length > 0;
        function option(folder, path, showAncestors = false) {
          const branch = hasAvailableChildren(folder.id);
          const state = branch ? 'aria-expanded="' + cascadePath.includes(folder.id) + '"' : 'aria-pressed="' + (field.value === folder.id) + '"';
          const ancestors = showAncestors && path.slice(0,-1).map(part => part.name).join(' / ');
          return '<button type="button" class="im-target-row" data-option="' + esc(folder.id) + '" ' + state + ' title="' + esc(path.map(part => part.name).join(' / ')) + '">' +
            '<span class="im-target-name"><span>' + esc(folder.name) + '</span>' + (ancestors ? '<small>' + esc(ancestors) + '</small>' : '') + '</span>' +
            (branch ? icon('chevron',14) : '') + '</button>';
        }
        if (filtering) {
          const matches = treeRows(dirs).filter(folder => !exclude.has(folder.id) && (allowBranches || !hasAvailableChildren(folder.id))).map(folder => {
            const path = folderPath(dirs, folder.id);
            const fullName = normalize(path.map(part => part.name).join('/'));
            return words.every(word => fullName.includes(word)) ? option(folder, path, true) : '';
          }).join('');
          cascade.innerHTML = '<div class="im-target-column im-target-matches">' +
            (matches || '<div class="im-target-empty">没有匹配的目录</div>') + '</div>';
        } else {
          const parents = ['', ...cascadePath];
          cascade.innerHTML = parents.map((parent, depth) => {
            const entries = availableChildren(parent);
            if (!entries.length && !(depth === 0 && allowRoot) && !(depth > 0 && allowBranches)) return '';
            const heading = depth ? (dirs.find(folder => folder.id === parent)?.name || '') : '一级目录';
            return '<div class="im-target-column" data-parent="' + esc(parent) + '" data-depth="' + depth + '" role="group" aria-label="' + esc(heading) + '">' +
              (depth === 0 && allowRoot ? '<button type="button" class="im-target-row im-target-select-current" data-select-folder="" aria-pressed="' + !field.value + '">根目录</button>' : '') +
              (depth > 0 && allowBranches ? '<button type="button" class="im-target-row im-target-select-current" data-select-folder="' + esc(parent) + '" aria-pressed="' + (field.value === parent) + '">选择此目录</button>' : '') +
              entries.map(folder => option(folder, folderPath(dirs, folder.id))).join('') + '</div>';
          }).join('') || '<div class="im-target-empty">暂无子目录</div>';
        }
        const options = [...cascade.querySelectorAll('[data-option]')];
        if (!options.some(option => option.dataset.option === active)) {
          active = options.find(option => option.dataset.option === field.value)?.dataset.option || options[0]?.dataset.option || '';
        }
        options.forEach(option => option.classList.toggle('active', option.dataset.option === active));
        const current = cascade.querySelector('[data-option="' + CSS.escape(active) + '"]');
        if (current) {
          const bounds = cascade.getBoundingClientRect(), item = current.getBoundingClientRect();
          if (item.right > bounds.right) cascade.scrollLeft += item.right - bounds.right;
          else if (item.left < bounds.left) cascade.scrollLeft -= bounds.left - item.left;
        }
        if (current && focusActive) current.focus({preventScroll:true});
      }
      function selectFolder(key) {
        if (!key && !allowRoot) return;
        if (key && (!data.folders.some(folder => folder.id === key) || exclude.has(key))) return;
        field.value = key;
        trigger.removeAttribute('aria-invalid');
        trigger.removeAttribute('aria-errormessage');
        if (error?.textContent === missing) error.textContent = '';
        close(true); draw();
      }

      function place(event) {
        if (!open || (event?.target instanceof Node && panel.contains(event.target))) return;
        const r = trigger.getBoundingClientRect(), vp = window.visualViewport;
        // A form may scroll inside the dialog. Dismiss only once its anchor is fully clipped.
        for (let ancestor = host.parentElement; ancestor; ancestor = ancestor.parentElement) {
          if (/auto|scroll|hidden|clip/.test(getComputedStyle(ancestor).overflowY)) {
            const bounds = ancestor.getBoundingClientRect();
            if (r.bottom <= bounds.top || r.top >= bounds.bottom) { close(); return; }
          }
          if (ancestor === el) break;
        }
        const leftEdge = (vp?.offsetLeft || 0) + 8, topEdge = (vp?.offsetTop || 0) + 8;
        const width = (vp?.width || window.innerWidth) - 16, bottom = topEdge + (vp?.height || window.innerHeight) - 16;
        const below = bottom - r.bottom - 6, above = r.top - topEdge - 6;
        const up = below < 220 && above > below;
        const columns = search.value.trim() ? 1 : Math.max(1, cascadePath.length + 1);
        const idealWidth = Math.max(r.width, columns * 220 + 16);
        const w = Math.min(idealWidth, width);
        panel.style.width = w + 'px';
        panel.style.left = Math.max(leftEdge, Math.min(r.left, leftEdge + width - w)) + 'px';
        panel.style.maxHeight = Math.min(340, Math.max(85, up ? above : below), bottom - topEdge) + 'px';
        panel.style.top = Math.max(topEdge, Math.min(up ? r.top - panel.offsetHeight - 6 : r.bottom + 6, bottom - panel.offsetHeight)) + 'px';
      }
      function close(returnFocus = false) {
        cancelHover();
        open = false; panel.hidden = true; trigger.setAttribute('aria-expanded','false');
        window.removeEventListener('resize', place);
        window.visualViewport?.removeEventListener('resize', place);
        window.visualViewport?.removeEventListener('scroll', place);
        el.removeEventListener('scroll', place, true);
        if (returnFocus && trigger.isConnected) trigger.focus({preventScroll:true});
      }
      function show() {
        if (open) return;
        open = true; panel.hidden = false; trigger.setAttribute('aria-expanded','true');
        search.value = ''; cascadePath = folderPath(data.folders, field.value).slice(0,-1).map(folder => folder.id); active = field.value;
        draw(); place(); search.focus({preventScroll:true});
        window.addEventListener('resize', place);
        window.visualViewport?.addEventListener('resize', place);
        window.visualViewport?.addEventListener('scroll', place);
        el.addEventListener('scroll', place, true);
      }
      function activateFolder(key, expandOnly = false, forceSelect = false) {
        if (!key) return;
        const children = availableChildren(key);
        if (children.length && !(allowBranches && forceSelect)) {
          const collapse = !expandOnly && cascadePath.includes(key);
          cascadePath = folderPath(data.folders, key).map(folder => folder.id);
          if (collapse) cascadePath.pop();
          active = collapse ? key : children[0].id;
          draw(true); place();
          return;
        }
        if (expandOnly) return;
        selectFolder(key);
      }
      function requireSelection() {
        if ((allowRoot || optional) && !field.value) return '';
        if (field.value && data.folders.some(folder => folder.id === field.value) && (allowBranches || !hasAvailableChildren(field.value))) return field.value;
        trigger.setAttribute('aria-invalid', 'true');
        if (error) trigger.setAttribute('aria-errormessage', error.id);
        trigger.focus();
        throw new Error(missing);
      }
      trigger.onclick = () => open ? close(true) : show();
      clear.onclick = () => {
        field.value = '';
        close(true);
        draw();
      };
      trigger.onkeydown = e => {
        if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
        e.preventDefault(); show(); cascade.querySelector('[data-option]')?.focus({preventScroll:true});
      };
      search.oninput = () => { active = ''; cascade.scrollLeft = 0; draw(); place(); };
      cascade.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse' || event.buttons || search.value.trim()) return;
        const option = event.target.closest('[data-option]');
        if (option === hoverOption) return;
        cancelHover();
        if (!option || option.getAttribute('aria-expanded') !== 'false') return;
        hoverOption = option;
        hoverTimer = setTimeout(() => {
          if (!open || !option.isConnected || search.value.trim()) return;
          const scroll = new Map([...cascade.children].map(column => [column.dataset.parent, column.scrollTop]));
          active = option.dataset.option;
          cascadePath = folderPath(data.folders, active).map(folder => folder.id);
          draw();
          for (const column of cascade.children) column.scrollTop = scroll.get(column.dataset.parent) || 0;
          place();
        }, 140);
      });
      cascade.addEventListener('pointerleave', cancelHover);
      cascade.onclick = e => {
        cancelHover();
        const current = e.target.closest('[data-select-folder]');
        if (current) { selectFolder(current.dataset.selectFolder); return; }
        const option = e.target.closest('[data-option]');
        if (option) activateFolder(option.dataset.option, e.pointerType === 'mouse' && !search.value.trim() && option.hasAttribute('aria-expanded'), !!search.value.trim() && allowBranches);
      };
      cascade.addEventListener('focusin', event => {
        const option = event.target.closest('[data-option]');
        if (!option) return;
        active = option.dataset.option;
        cascade.querySelectorAll('[data-option]').forEach(item => item.classList.toggle('active', item === option));
      });
      panel.onkeydown = e => {
        cancelHover();
        if (e.isComposing) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
        if (e.target === search) {
          if (['ArrowDown','ArrowUp'].includes(e.key)) { e.preventDefault(); cascade.querySelector('[data-option]')?.focus({preventScroll:true}); }
          if (e.key === 'Enter' && active) { e.preventDefault(); allowBranches ? selectFolder(active) : activateFolder(active); }
          return;
        }
        const option = e.target.closest('[data-option]');
        if (!option) return;
        active = option.dataset.option;
        const column = option.closest('.im-target-column') || cascade;
        if (['ArrowUp','ArrowDown','Home','End'].includes(e.key)) {
          const siblings = [...column.querySelectorAll('[data-option]')], index = siblings.indexOf(option);
          const next = e.key === 'Home' ? siblings[0] : e.key === 'End' ? siblings.at(-1) : siblings[Math.max(0, Math.min(siblings.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1)))];
          if (next) {
            e.preventDefault(); active = next.dataset.option;
            const nextId = next.dataset.option;
            draw(); cascade.querySelector('[data-option="' + CSS.escape(nextId) + '"]')?.focus({preventScroll:true});
          }
        } else if (e.key === 'ArrowRight' && option.hasAttribute('aria-expanded')) {
          e.preventDefault(); activateFolder(active, true);
        } else if (e.key === 'ArrowLeft' && !search.value.trim()) {
          const depth = Number(column.dataset.depth || 0);
          if (depth > 0) {
            e.preventDefault();
            const parentId = cascadePath[depth - 1];
            cascadePath = cascadePath.slice(0, depth - 1); active = parentId;
            draw(); cascade.querySelector('[data-option="' + CSS.escape(parentId) + '"]')?.focus({preventScroll:true}); place();
          }
        }
      };
      let dismissingFromBackdrop = false;
      el.addEventListener('pointerdown', e => {
        dismissingFromBackdrop = false;
        if (!open || e.target !== el) return;
        const rect = el.getBoundingClientRect();
        dismissingFromBackdrop = e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
      }, true);
      el.addEventListener('click', e => {
        if (dismissingFromBackdrop && e.target === el) {
          dismissingFromBackdrop = false; e.preventDefault(); e.stopImmediatePropagation(); close(true);
          return;
        }
        if (!open || host.contains(e.target)) return;
        if (e.target === el) { e.preventDefault(); e.stopImmediatePropagation(); }
        close(e.target === el);
      }, true);
      el.addEventListener('cancel', e => { if (open) { e.preventDefault(); close(true); } });
      host.addEventListener('focusout', e => { if (open && e.relatedTarget && !host.contains(e.relatedTarget)) close(); });
      el.addEventListener('close', () => { close(); if (activeFolderPicker?.element === el) activeFolderPicker = null; });
      draw();
      const picker = { element:el, requireSelection, refresh:() => {draw(); place();}, dispose:close };
      if (el.matches('dialog')) activeFolderPicker = picker;
      return picker;
    }

    function upload() {
      if (!data.folders.length) { manageFolders(true); toast('请先创建素材目录'); return; }
      const picked = [];
      let active;
      const el = modal('上传素材', '<form><div class="im-group-edit-body im-lib-upload-body">' + folderField('目标目录', 'folder') +
        '<label class="im-lib-drop">' + icon('upload',28) + '<strong>拖入文件或点击上传</strong><small>支持图片、视频、音频，可多选</small><input aria-label="选择上传文件" name="files" type="file" accept="' + accept + '" multiple></label>' +
        '<section class="im-lib-upload-selection" hidden><h3>待上传文件 <small data-count></small></h3>' +
        '<div class="im-group-workspace"><ul class="im-lib-upload-list" aria-label="待上传文件"></ul>' +
        '<div class="im-lib-upload-detail"></div></div></section></div><div class="im-group-edit-bottom">' + footer('上传') + '</div></form>', 'im-lib-upload-dialog');
      const picker = attachFolderPicker(el, destinationFolder());
      const area = el.querySelector('.im-lib-drop'), input = area.querySelector('input');
      const section = el.querySelector('.im-lib-upload-selection');
      const list = section.querySelector('ul'), detail = section.querySelector('.im-lib-upload-detail');
      const error = el.querySelector('.im-lib-error');

      function renderPicked(focusActive = false) {
        section.hidden = !active;
        el.classList.toggle('has-files', !!active);
        section.querySelector('[data-count]').textContent = picked.length + ' 个';
        list.innerHTML = picked.map((item, index) => {
          const name = esc(item.file.name);
          const thumb = item.type === 'image' ? '<img src="' + esc(item.src) + '" alt="">' : icon(item.type,20);
          return '<li class="im-group-nav-entry"><button type="button" class="im-group-nav-item" data-select="' + index + '" aria-current="' + (item === active) + '" title="' + name + '">' +
            '<span class="im-lib-upload-thumb">' + thumb + '</span><strong>' + name + '</strong></button>' +
            '<button type="button" class="im-group-nav-remove" data-remove="' + index + '" aria-label="移除 ' + name + '">' + icon('close',14) + '</button></li>';
        }).join('');
        if (!active) {
          detail.replaceChildren();
          if (focusActive) input.focus();
          return;
        }
        const required = active.type === 'image' ? ' required' : '';
        const richMetadata = metadataTypes.has(active.type);
        const attributes = productAttributes(active);
        const metadataFields = richMetadata ?
          '<fieldset class="im-lib-product-fields"><legend>产品属性</legend><div>' +
            '<label>车系<input data-product-attribute="series" value="' + esc(attributes.series) + '"></label>' +
            '<label>产品点<input data-product-attribute="productPoint" value="' + esc(attributes.productPoint) + '"></label>' +
            '<label>车内色<input data-product-attribute="interiorColor" value="' + esc(attributes.interiorColor) + '"></label>' +
            '<label>车外色<input data-product-attribute="exteriorColor" value="' + esc(attributes.exteriorColor) + '"></label></div></fieldset>' +
          '<label>场景<input data-scene value="' + esc(assetScene(active)) + '"></label>' +
          '<label>关键词<input data-keywords value="' + esc(active.keywordsText || '') + '" placeholder="用顿号或逗号分隔"></label>' : '';
        const contentLabel = descriptionLabelByType[active.type] || '内容';
        detail.innerHTML = '<div class="im-lib-edit-preview" aria-label="素材预览">' + mediaPreview(active) + '</div><div class="im-group-edit-fields">' +
          '<label><span class="im-group-required">素材名称</span><input data-name required value="' + esc(active.name) + '"></label>' +
          '<label><span' + (required ? ' class="im-group-required"' : '') + '>' + contentLabel + '</span><textarea class="im-lib-description-field" rows="3" data-content' + required + '>' + esc(assetContent(active)) + '</textarea></label>' + metadataFields +
          '<small>' + labelByType[active.type] + ' · ' + shortSize(active.file.size) + '</small></div>';
        const media = detail.querySelector('img,video,audio');
        media.onerror = () => {
          if (media.isConnected) media.replaceWith(document.createTextNode('此文件暂不支持预览'));
        };
        if (focusActive) list.querySelector('[aria-current=true]').focus();
      }
      detail.oninput = e => {
        if (e.target.hasAttribute('data-name')) active.name = e.target.value;
        if (e.target.hasAttribute('data-content')) { active.content = e.target.value; active.description = e.target.value; }
        if (e.target.hasAttribute('data-scene')) active.scene = e.target.value;
        if (e.target.hasAttribute('data-keywords')) active.keywordsText = e.target.value;
        if (e.target.hasAttribute('data-product-attribute')) active.productAttributes[e.target.dataset.productAttribute] = e.target.value;
      };
      function pick(files) {
        const unsupported = [];
        const previousCount = picked.length;
        for (const file of files) {
          const type = fileType(file);
          if (!type) { unsupported.push(file.name); continue; }
          if (picked.some(({ file:f }) => f.name === file.name && f.size === file.size && f.lastModified === file.lastModified)) continue;
          picked.push({ file, type, src:URL.createObjectURL(file), name:file.name, content:'', description:'', scene:'', productAttributes:{} });
        }
        error.textContent = unsupported.length ? '仅支持图片、视频和音频。已跳过 ' + unsupported.join('、') : '';
        if (picked.length > previousCount) {
          active = picked[previousCount];
          renderPicked(true);
        }
      }
      input.onchange = () => { pick(input.files); input.value = ''; };
      area.ondragover = e => { e.preventDefault(); area.classList.add('over'); };
      area.ondragleave = () => area.classList.remove('over');
      area.ondrop = e => { e.preventDefault(); area.classList.remove('over'); pick(e.dataTransfer.files); };
      list.onclick = e => {
        const button = e.target.closest('button');
        if (!button) return;
        if (button.hasAttribute('data-remove')) {
          const index = Number(button.dataset.remove);
          const [removed] = picked.splice(index, 1);
          if (active === removed) active = picked[index] || picked.at(-1);
          URL.revokeObjectURL(removed.src);
        } else {
          const next = picked[Number(button.dataset.select)];
          if (active === next) return;
          active = next;
        }
        renderPicked(true);
      };
      function dispose() {
        observer.disconnect();
        picked.forEach(item => URL.revokeObjectURL(item.src));
        picked.length = 0;
      }
      const observer = new MutationObserver(() => { if (!el.isConnected) dispose(); });
      observer.observe(el.parentElement, { childList:true });
      el.addEventListener('close', dispose, { once:true });
      onSave(el, async () => {
        must(picked.length, '请选择需要上传的文件');
        const folder = picker.requireSelection();
        const missing = picked.find(item => !item.name.trim() || (item.type === 'image' && !assetContent(item).trim()));
        if (missing) {
          active = missing;
          renderPicked();
          const needsName = !missing.name.trim();
          detail.querySelector(needsName ? '[data-name]' : '[data-content]').focus();
          throw new Error('请填写「' + missing.file.name + '」的' + (needsName ? '素材名称' : '内容'));
        }
        const batch = picked.map(item => ({
          file:item.file, type:item.type, name:item.name.trim(), content:assetContent(item).trim(), scene:assetScene(item).trim(),
          productAttributes:productAttributes(item), keywords:parseKeywords(item.keywordsText),
        }));
        const body = el.querySelector('.im-lib-upload-body');
        body.inert = true;
        try {
          await commit(({ dirs, assets, blobs }) => {
            requireLeafFolder(dirs, folder);
            batch.forEach(({ file, type, name, content, scene, productAttributes, keywords }, order) => {
              const key = id();
              const asset = { id:key, name, folder, type, content, description:content, scene, productAttributes, keywords, added:Date.now(), size:file.size, order, reviewStatus:'pending', submittedAt:Date.now() };
              asset.aiTags = generateAiTags(asset, folderPath(dirs, folder));
              assets.put(asset);
              blobs.put(file, key);
            });
          });
        } finally { body.inert = false; }
      }, '素材已提交，等待审核；关键词已生成');
    }
    let previewState;
    function showDetail(view, key, title, content, className) {
      const existing = dialog?.open && dialog.dataset.libraryDetail;
      if (existing) {
        dialog.className = 'im-lib-dialog ' + className;
        dialog.setAttribute('aria-label', title);
        dialog.querySelector('.im-lib-dhead h2').textContent = title;
        if (previewState.content !== content) dialog.querySelector('.im-lib-detail-body').innerHTML = content;
        if (previewState.key !== key || previewState.view !== view) {
          dialog.scrollTop = 0;
          dialog.querySelector('[data-close]').focus({preventScroll:true});
        }
      } else {
        const opener = document.activeElement;
        const el = modal(title, '<div class="im-lib-detail-body">' + content + '</div>', className);
        el.dataset.libraryDetail = 'true';
        if (opener?.dataset.groupOpen || opener?.dataset.preview) {
          const attribute = opener.dataset.groupOpen ? 'data-group-open' : 'data-preview';
          const selector = 'button[' + attribute + '="' + CSS.escape(opener.getAttribute(attribute)) + '"]';
          el.addEventListener('close', () => root.querySelector(selector)?.focus({preventScroll:true}), { once:true });
        }
      }
      previewState = { view, key, data, writable:isWritable(), content };
    }
    function setPreviewFullscreen(target, fullscreen) {
      const previewDialog = target?.closest('.im-lib-preview');
      if (!previewDialog) return;
      previewDialog.classList.toggle('is-image-fullscreen', fullscreen);
      const action = fullscreen ? '退出全屏查看' : '全屏查看';
      target.setAttribute('aria-label', action + ' ' + target.dataset.fullscreenLabel);
      target.title = fullscreen ? '点击退出全屏' : '点击全屏查看';
    }
    function togglePreviewFullscreen(target) {
      setPreviewFullscreen(target, !target.closest('.im-lib-preview')?.classList.contains('is-image-fullscreen'));
    }
    function groupDetail(key, focusImage) {
      const group = data.groups?.find(item => item.id === key);
      if (!group) { if (dialog?.dataset.libraryDetail) closeDialog(); return; }
      let members = data.assets.filter(item => item.groupId === key && (options.admin || isPublished(item))).sort(ordered);
      if (!options.admin) {
        const availableParents = new Set(members.filter(item => !item.parentId).map(item => item.id));
        members = members.map(item => item.parentId && !availableParents.has(item.parentId) ? { ...item, parentId:'' } : item);
      }
      if (!options.admin && window.IMAssetDetail && members.length) return designedPreview(members.find(item => !item.parentId) || members[0], members);
      const parents = members.filter(item => !item.parentId);
      const children = new Map();
      for (const item of members) {
        if (!item.parentId) continue;
        if (!children.has(item.parentId)) children.set(item.parentId, []);
        children.get(item.parentId).push(item);
      }
      const path = folderPath(data.folders, group.folder);
      const photoButton = item => {
        const keywords = assetTags(item, folderPath(data.folders, item.folder));
        const keywordMarkup = keywords.map(tag => '<span class="im-lib-ai-tag">' + esc(tag) + '</span>').join('');
        const content = assetContent(item) || '—';
        const scene = assetScene(item) || '—';
        return '<button type="button" class="im-lib-group-photo" data-preview="' + esc(item.id) + '" aria-label="预览素材 ' + esc(item.name) + '">' +
          '<img src="' + esc(item.src) + '" loading="lazy" alt=""><span class="im-lib-group-photo-text"><strong>' + esc(item.name) + '</strong>' +
          '<span class="im-lib-group-photo-meta"><span><small>场景</small><span>' + esc(scene) + '</span></span>' +
          '<span><small>内容</small><span class="im-lib-photo-copy" id="im-lib-photo-copy-' + esc(item.id) + '">' + esc(content) + '</span></span>' +
          '<span><small>关键词</small><span class="im-lib-ai-tag-list">' + (keywordMarkup || '<span class="im-lib-meta-empty">—</span>') + '</span></span></span></span></button>';
      };
      const sections = parents.map(parent => {
        const sub = children.get(parent.id) || [];
        return '<section class="im-lib-group-section" aria-label="' + esc(parent.name) + '">' + photoButton(parent) +
          (sub.length ? '<div class="im-lib-group-related"><h3>关联素材</h3><div class="im-lib-group-children">' +
            sub.map(photoButton).join('') + '</div></div>' : '') + '</section>';
      }).join('');
      const summary = isWritable() ? '<div class="im-lib-group-info"><button type="button" class="im-lib-btn" data-group-action="edit" data-group-id="' + esc(key) + '">' + icon('edit',14) + '编辑图片组</button></div>' : '';
      showDetail('group', key, group.name, summary + '<p class="im-lib-group-path">' + esc(path.map(item => item.name).join(' / ')) + '</p>' +
        (sections || '<div class="im-lib-empty">' + icon('image',30) + '<strong>组内暂无图片</strong></div>'), 'im-lib-group-dialog');
      if (focusImage) dialog.querySelector('[data-preview="' + CSS.escape(focusImage) + '"]')?.focus();
    }
    function designedPreview(item, members) {
      closeDialog();
      if (isGeneral() && item.generalInfo) {
        const images = members?.filter(member => member.generalInfo);
        dialog = window.IMAssetDetail.open(root, generalDetail(images?.[0] || item, images));
        return;
      }
      const path = folderPath(data.folders, item.folder);
      const attrs = productAttributes(item, path), detail = window.IMAssetDetail;
      const rows = [
        ...(rootCategory(path[0]) === 'vehicle' ? [['车型年款', item.modelYear || attrs.series], ['车型颜色', [attrs.exteriorColor, attrs.interiorColor].filter(Boolean).join(' / ')], ['产品点', attrs.productPoint]] : []),
        ['内容描述', assetContent(item)], ['用车场景', assetScene(item)], ['营销阶段', item.marketingStage || item.stage],
        ['产出部门', item.department], ['素材类型', item.materialType || labelByType[item.type]],
        ['关键词', assetTags(item, path).join('、')],
        ['素材尺寸', item.dimensions || item.orientation], ['素材格式', detail.format(item)],
        ['合作联名', item.partner], ['创建时间', detail.date(item.added)]
      ];
      dialog = detail.open(root, {
        header:'公共素材 / ' + (path[0]?.name || '通用').replace(/素材$/, ''), title:assetCaption(item, path, catalogModelPattern(data.folders)).title,
        type:item.type, description:assetContent(item), file:item, images:members ? [item, ...members.filter(member => member.id !== item.id)] : undefined, rows
      });
    }
    function preview(key) {
      const item = data.assets.find(f => f.id === key);
      if (!item) { if (dialog?.dataset.libraryDetail) closeDialog(); return; }
      if (!options.admin && window.IMAssetDetail) return designedPreview(item);
      const path = folderPath(data.folders, item.folder);
      const { title, tags } = assetCaption(item, path, catalogModelPattern(data.folders));
      const src = esc(item.src);
      const content = item.type === 'image' ? '<button type="button" class="im-lib-preview-image" data-image-fullscreen data-fullscreen-label="' + esc(title) + '" aria-label="全屏查看 ' + esc(title) + '" title="点击全屏查看"><img src="' + src + '" alt="' + esc(title) + '"></button><button type="button" class="im-lib-preview-fullscreen-exit" data-exit-image-fullscreen aria-label="退出全屏查看" title="退出全屏查看">' + icon('close',18) + '</button>' : item.type === 'video'
        ? '<video controls playsinline preload="metadata" src="' + src + '" poster="' + esc(item.poster || '') + '"></video>' : '<audio controls preload="metadata" src="' + src + '"></audio>';
      const group = item.groupId && data.groups?.find(group => group.id === item.groupId);
      const parent = item.parentId && data.assets.find(candidate => candidate.id === item.parentId && (options.admin || isPublished(candidate)));
      const aiTags = assetTags(item, path);
      const back = group ? '<button type="button" class="im-lib-group-back" data-group-open="' + esc(group.id) + '" data-focus-image="' + esc(key) + '" aria-label="返回图片组 ' + esc(group.name) + '">' +
        icon('chevron',14) + '返回图片组<span>' + esc(group.name) + '</span></button>' : '';
      const attributes = productAttributes(item, path);
      const productSection = metadataTypes.has(item.type) ? '<section class="im-lib-product-attributes"><h3>产品属性</h3><dl>' +
        [['车系', attributes.series], ['产品点', attributes.productPoint], ['车内色', attributes.interiorColor], ['车外色', attributes.exteriorColor]]
          .map(([label, value]) => '<div><dt>' + label + '</dt><dd>' + esc(value || '—') + '</dd></div>').join('') + '</dl></section>' : '';
      const sceneField = metadataTypes.has(item.type) ? '<div><dt>场景</dt><dd>' + esc(assetScene(item) || '—') + '</dd></div>' : '';
      const contentSection = '<section class="im-lib-asset-content"><h3>' + (descriptionLabelByType[item.type] || '内容') + '</h3><dl>' + sceneField +
        '<div><dt>内容</dt><dd class="is-long-text">' + esc(assetContent(item) || '—') + '</dd></div></dl></section>';
      const aiTagSection = '<section class="im-lib-ai-tags" aria-label="关键词"><strong>关键词</strong><div class="im-lib-ai-tag-list">' +
        (aiTags.map(tag => '<span class="im-lib-ai-tag">' + esc(tag) + '</span>').join('') || '<span class="im-lib-meta-empty">—</span>') + '</div></section>';
      const kind = labelByType[item.type] || '素材';
      const metadata = options.admin ? '' : '<div class="im-lib-preview-info">' + icon(item.type, 16) + kind +
        (parent ? '<span>·</span>' + esc(parent.name) : '') + '<span>·</span>' + esc(tags.join('、')) + '<span>·</span>' + esc(path.map(folder => folder.name).join(' / ')) +
        (item.size ? '<span>·</span>' + shortSize(item.size) : '') + '</div>';
      const details = '<div class="im-lib-preview-details">' + productSection + contentSection + aiTagSection + metadata + '</div>';
      const mediaClass = 'im-lib-preview-media' + (item.type === 'image' ? ' is-image' : '');
      const previewBody = metadataTypes.has(item.type) ? '<div class="im-lib-preview-layout"><div class="' + mediaClass + '">' + content + '</div>' + details + '</div>' :
        '<div class="' + mediaClass + '">' + content + '</div>' + details;
      showDetail('asset', key, group ? item.name : title, back + previewBody, 'im-lib-preview');
      const image = dialog.querySelector('[data-image-fullscreen]');
      if (image) image.onclick = () => togglePreviewFullscreen(image);
      const exitFullscreen = dialog.querySelector('[data-exit-image-fullscreen]');
      if (exitFullscreen) exitFullscreen.onclick = () => { setPreviewFullscreen(image, false); image?.focus({ preventScroll:true }); };
    }
    function refreshPreview() {
      if (!dialog?.open || !dialog.dataset.libraryDetail || !previewState) return;
      if (previewState.data === data && previewState.writable === isWritable()) return;
      if (previewState.view === 'group') groupDetail(previewState.key);
      else preview(previewState.key);
    }

    root.addEventListener('keydown', event => {
      const trigger = event.target.closest('[data-category][aria-haspopup]');
      if (trigger && ['ArrowDown','ArrowUp'].includes(event.key)) {
        event.preventDefault();
        selectAndOpenDirectory(trigger.dataset.category);
      }
    });
    root.addEventListener('click', event => {
      const b = event.target.closest('button');
      if (!b || !root.contains(b)) return;
      if (b.hasAttribute('data-tree-toggle')) {
        const key = b.dataset.treeToggle;
        if (expandedDirectories.has(key)) expandedDirectories.delete(key); else expandedDirectories.add(key);
        update(); return;
      }
      if (b.hasAttribute('data-tree-category')) {
        const key = b.dataset.treeCategory;
        directoryPicker?.close(); category = key;
        selected = '';
        if (key === 'people' || type === 'person') { type = ''; typeMenu.select(''); }
        if (key !== 'all' && categoryChildren(key).length) expandedDirectories.add('category:' + key);
        update(); return;
      }
      if (b.hasAttribute('data-tree-select')) {
        directoryPicker?.close(); selected = b.dataset.treeSelect;
        const path = folderPath(data.folders, selected);
        category = rootCategory(path[0]);
        expandedDirectories.add('category:' + category);
        path.slice(1).forEach(folder => expandedDirectories.add(folder.id));
        if (type === 'person') { type = ''; typeMenu.select(''); }
        update(); return;
      }
      if (b.dataset.category) {
        if (b.hasAttribute('aria-haspopup') && b.dataset.category === category) selectAndOpenDirectory(b.dataset.category);
        else selectCategory(b.dataset.category);
        return;
      }
      if (b.hasAttribute('data-status-filter')) { assetStatus = b.dataset.statusFilter; update(); return; }
      if (b.dataset.assetStatus) {
        assetStatusAction(b.dataset.assetStatus, b.dataset.assetId);
        return;
      }
      if (b.hasAttribute('data-group-open')) { groupDetail(b.dataset.groupOpen, b.dataset.focusImage); return; }
      if (b.hasAttribute('data-group-menu')) {
        if (!isWritable()) return;
        const key = b.dataset.more;
        const same = popup?.dataset.owner === key;
        closePopup();
        if (same) return;
        popup = document.createElement('div');
        popup.className = 'im-lib-menu'; popup.dataset.owner = key;
        popup.setAttribute('aria-label', '图片组管理');
        popup.innerHTML = [['edit','编辑图片组'],['move','移动到目录'],['trash','解散图片组']].map(([action,label]) =>
          '<button type="button" data-group-action="' + action + '" data-group-id="' + esc(key) + '">' + icon(action,15) + label + '</button>').join('');
        b.parentElement.append(popup); popup.querySelector('button').focus();
        return;
      }
      if (b.dataset.groupAction) {
        if (isWritable()) {
          if (b.dataset.groupAction === 'edit') openGroupEditor(b.dataset.groupId);
          else groupAction(b.dataset.groupAction, b.dataset.groupId);
        }
        return;
      }
      if (b.dataset.assetAction) {
        const key = b.dataset.assetId || popup?.dataset.owner;
        if (b.dataset.assetAction === 'group') openGroupEditor(null, key);
        else assetForm(b.dataset.assetAction, key);
        return;
      }
      if (b.hasAttribute('data-preview')) { preview(b.dataset.preview); return; }
      if (b.dataset.action === 'add-person') { adminPeople?.openCreate(); return; }
      if (!isWritable()) return;
      if (b.dataset.action === 'folders') manageFolders();
      if (b.dataset.action === 'upload') upload();
      if (b.dataset.action === 'new-group') openGroupEditor();
      if (b.dataset.more) {
        const same = popup?.dataset.owner === b.dataset.more;
        closePopup();
        if (same) return;
        popup = document.createElement('div'); popup.className = 'im-lib-menu'; popup.dataset.owner = b.dataset.more;
        popup.setAttribute('aria-label','素材管理');
        const image = data.assets.find(item => item.id === b.dataset.more)?.type === 'image';
        const actions = [['edit',image ? '编辑图片' : '重命名','edit'], ...(image ? [['group','以此图新建图片组','plus']] : []), ['move','移动到目录','move'], ['trash','删除素材','trash']];
        popup.innerHTML = actions.map(([action,label,glyph]) => '<button type="button" data-asset-action="' + action + '">' + icon(glyph,15) + label + '</button>').join('');
        b.parentElement.append(popup); popup.querySelector('button').focus();
      }
    });
    listeners.add(refresh);
    views.set(container, destroy);
    refresh();
    return destroy;
  }

  async function pendingReviews() {
    const db = await openLibrary();
    const assets = await request(db.transaction('assets').objectStore('assets').getAll());
    return assets.filter(item => item.reviewStatus === 'pending').length;
  }
  window.IMLibrary = { isUpcomingCategory, upcomingPlaceholder, generalCards, generalDetail, generalSorts, videoDuration, mountFilterControls, referenceFilterFields: filterLabels.map(([name, label]) => ({ name, label, pills: pillFacets.has(name), options: facetOptions[name] || [], extensible: extensibleFacets.has(name) })), getCatalog, getVehicleModelCodes, pendingReviews, render, fileType };
})();
