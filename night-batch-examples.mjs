import { createHash } from 'node:crypto';

const hour = 3600000;
const angles = {
  exterior: ['车头细节', '从前方缓慢推近 LS8，展示车灯与前脸轮廓。', '近景', '缓慢推进', 'assets/night-batch-examples/ls8-front.jpg'],
  side: ['车侧全景', '镜头从侧面横移，展示 LS8 的整车线条。', '全景', '向右平移', 'assets/covers-real/ls8-exterior.jpg'],
  interior: ['座舱空间', '从驾驶位望向中控台，展示座舱布局。', '中景', '固定镜头', 'assets/night-batch-examples/ls8-cockpit.jpg'],
};

function exampleId(owner, project, key) {
  const hex = createHash('sha256').update(JSON.stringify([owner, project, 'night-batch-example', key])).digest('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), '4' + hex.slice(13, 16), 'a' + hex.slice(17, 20), hex.slice(20, 32)].join('-');
}

function script(name, views, boardsReady = false, videoReady = false) {
  const assets = views.map(key => ({
    id: key, name: angles[key][0], kind: 'prop', description: angles[key][1],
    source: 'public', src: angles[key][4]
  }));
  const shots = views.map((key, index) => {
    const [, description, framing, camera] = angles[key];
    return { id: 'shot-' + (index + 1), number: index + 1, duration: 3, start: index * 3, end: (index + 1) * 3,
      description, framing, camera, prompt: description + framing + '，柔和自然光。', lighting: '柔和自然光',
      dialogue: '', sound: '', assetIds: [key] };
  });
  return { id: views.join('-'), name, text: shots.map(s => '镜头' + s.number + '：' + s.description).join('\n'),
    style: '写实汽车摄影', assets, shots, boardsReady, videoReady };
}

export function batchExamples(owner, project, now) {
  const tonight = new Date(now);
  tonight.setHours(22, 0, 0, 0);
  if (+tonight <= now) tonight.setDate(tonight.getDate() + 1);
  const examples = [
    { key: 'reserved', status: 'boards', createdAt: now, runAt: +tonight,
      scripts: [script('LS8 新车外观预告', ['exterior', 'side'])] },
    { key: 'rendering', status: 'videos', createdAt: now - hour, runAt: now - hour / 2, progressSnapshot: true,
      scripts: [script('LS8 动静之间 · 车身篇', ['side'], true, true), script('LS8 动静之间 · 座舱篇', ['interior'], true)] },
    { key: 'interrupted', status: 'failed', createdAt: now - 5 * hour, runAt: now - 3 * hour,
      failedStage: 'boards', error: '生成镜头画面时服务中断，可调整任务或从中断处重试。',
      scripts: [script('LS8 座舱细节', ['interior'])] },
    { key: 'board-timeout', status: 'failed', createdAt: now - 6 * hour, runAt: now - 4 * hour,
      failedStage: 'boards', error: '分镜图生成超时，服务未能返回结果。可稍后重试。',
      scripts: [script('LS8 夜色车灯氛围', ['exterior', 'side'])] },
    { key: 'video-export', status: 'failed', createdAt: now - 8 * hour, runAt: now - 6 * hour,
      failedStage: 'videos', error: '视频合成失败：导出服务连接中断。可从视频合成阶段重试。',
      scripts: [script('LS8 座舱材质展示', ['interior'], true)] },
    { key: 'completed', status: 'done', createdAt: now - 10 * hour, runAt: now - 8 * hour,
      scripts: [script('LS8 从外观到座舱', ['exterior', 'interior'], true, true)] },
  ];
  return examples.map(({ key, ...job }) => ({ ...job, id: exampleId(owner, project, key), project, owner,
    workflowVersion: 2, sample: true, boardMode: 'reference', approvedAt: job.createdAt }));
}
