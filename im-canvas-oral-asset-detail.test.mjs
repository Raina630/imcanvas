import test from 'node:test';
import assert from 'node:assert/strict';
import { oralAssetDetailConfig } from './im-canvas-oral-asset-detail.js';

const detail = { date: value => value || '—', format: file => file.src?.split('.').at(-1).toUpperCase(), size: value => value || '—' };

test('human details resolve public identity aliases, three views and voice while retaining the selected portrait', () => {
  const config = oralAssetDetailConfig({ kind: 'human',
    asset: { id: 'person-moto', name: '摩登机车', src: 'assets/bound-portrait.png', ref: { source: 'public', id: 'person-moto' } },
    people: [{ id: 'dh-modern-moto', name: '摩登机车', gender: '女', age: '青年', voiceSrc: 'assets/voice.mp3',
      photos: { half: 'assets/old-portrait.png', views: 'assets/three-views.png' } }],
  }, detail);
  assert.equal(config.type, 'person');
  assert.equal(config.header, '公共素材 / 数字人');
  assert.equal(config.file.preview, 'assets/bound-portrait.png');
  assert.equal(config.file.photos.views, 'assets/three-views.png');
  assert.equal(config.file.voiceSrc, 'assets/voice.mp3');
  assert.equal(config.rows[0][1], '女');
});

test('image details restore matching library metadata without substituting current library media', () => {
  const config = oralAssetDetailConfig({ kind: 'scene',
    asset: { id: 'scene', name: '镜头 2 场景', src: 'assets/bound.jpg', ref: { source: 'public', id: 'scene' } },
    catalog: [{ id: 'scene', source: 'project', width: 1, height: 2 },
      { id: 'scene', source: 'public', name: '目录名称', src: 'assets/new.jpg', width: 1920, height: 1080,
        folderLabel: '车型素材 / LS8', size: 1200, createdAt: '2026-12-10' }],
  }, detail);
  assert.equal(config.type, 'image');
  assert.equal(config.header, '公共素材 / 车型');
  assert.equal(config.file.src, 'assets/bound.jpg');
  assert.equal(config.title, '镜头 2 场景');
  assert.deepEqual(config.rows[1], ['素材尺寸', '1920×1080']);
  assert.deepEqual(config.rows[2], ['文件大小', 1200]);
});

test('persisted video uses its original library identity for metadata and retains its durable playback source', () => {
  const config = oralAssetDetailConfig({ kind: 'broll',
    asset: { id: 'upload-1', name: '示例_LS8城市道路.mp4', src: '/IM_Canvas/api/production-jobs/assets/saved.mp4',
      poster: 'assets/poster.jpg', libraryRef: { source: 'project', projectId: 'canvas-b', id: 'original' } },
    catalog: [{ source: 'project', projectId: 'canvas-a', id: 'original', size: 999 },
      { source: 'project', projectId: 'canvas-b', id: 'original', size: 4096 }],
  }, detail);
  assert.equal(config.type, 'video');
  assert.equal(config.header, '画布素材');
  assert.equal(config.title, '示例_LS8城市道路');
  assert.equal(config.file.src, '/IM_Canvas/api/production-jobs/assets/saved.mp4');
  assert.equal(config.file.poster, 'assets/poster.jpg');
  assert.deepEqual(config.rows[2], ['文件大小', 4096]);
});
