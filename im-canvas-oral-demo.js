// User-provided finished digital-human video example.
export const ORAL_DEMO = Object.freeze({
  src: 'assets/oral-demo/finished-example.mp4',
  duration: 50.943991,
  label: '数字人口播 mock · 用户提供成片示例',
});

export function oralResultSource(result) {
  const src = result?.src || result?.videoUrl || result?.url;
  // Previously completed jobs can remain in browser storage across upgrades.
  return src && result.mode === 'mock' ? ORAL_DEMO.src : src;
}
