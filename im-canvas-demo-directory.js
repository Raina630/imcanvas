// Shared by the local workspace and its collaboration service.
(() => {
  const demoProfile = {
    id:'hmy', name:'汤雨虹', department:'体验创新', departmentIds:['demo-experience'],
    account:'tang.yuhong', email:'tang.yuhong@example.com', mobile:'13900000001', avatar:''
  };
  const demoDirectory = {
    source:'local', syncedAt:null,
    departments:[
      {id:'demo-org', parentId:null, name:'IM'},
      {id:'demo-product', parentId:'demo-org', name:'产品体验组'},
      {id:'demo-experience', parentId:'demo-product', name:'体验创新'},
      {id:'demo-marketing', parentId:'demo-org', name:'市场营销部'},
      {id:'demo-brand', parentId:'demo-marketing', name:'品牌创意组'},
      {id:'demo-sales', parentId:'demo-org', name:'销售运营部'}
    ],
    members:[
      demoProfile,
      {id:'demo-member', name:'演示成员', account:'demo.creator', email:'demo.creator@example.com', mobile:'13900000002', departmentIds:['demo-experience'], avatar:''},
      {id:'demo-brand', name:'陈若安', account:'chen.ruoan', email:'chen.ruoan@example.com', mobile:'13900000003', departmentIds:['demo-brand'], avatar:''},
      {id:'demo-product', name:'林知夏', account:'lin.zhixia', email:'lin.zhixia@example.com', mobile:'13900000004', departmentIds:['demo-product'], avatar:''},
      {id:'demo-sales', name:'周子昂', account:'zhou.ziang', email:'zhou.ziang@example.com', mobile:'13900000005', departmentIds:['demo-sales'], avatar:''},
      {id:'demo-strategy', name:'王一诺', account:'wang.yinuo', email:'wang.yinuo@example.com', mobile:'13900000006', departmentIds:['demo-marketing'], avatar:''}
    ]
  };
  globalThis.IMCanvasDemoDirectory = { profile: demoProfile, directory: demoDirectory };
})();
