import { failure } from './feishu-client.mjs';

const officialEndpoint = 'https://api.openai.com/v1/images/generations';
const imageBriefs = {
  character: '生成同一人物的清晰角色设定照，外貌、服饰和比例明确。',
  scene: '生成空间关系清晰的场景设定图，呈现环境材质、时间和光照。',
  prop: '生成便于分镜复用的道具设定图，突出物件外形、材质与细节。'
};

export function imageConfig(env = process.env) {
  const endpoint = env.IM_CANVAS_IMAGE_API_URL || officialEndpoint;
  const key = env.IM_CANVAS_IMAGE_API_KEY || (endpoint === officialEndpoint ? env.OPENAI_API_KEY : '');
  return { endpoint, key, model: env.IM_CANVAS_IMAGE_MODEL || 'gpt-image-2' };
}

export function batchImageConfigured(env = process.env) {
  return Boolean(imageConfig(env).key);
}

export function validImage(encoded) {
  if (typeof encoded !== 'string' || !encoded.length || encoded.length > 16 * 1024 * 1024 || !/^[a-z\d+/]+={0,2}$/iu.test(encoded)) return '';
  const header = Buffer.from(encoded.slice(0, 20), 'base64');
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) return 'jpeg';
  if (header.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'png';
  if (header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return '';
}

export async function generateBatchReferenceImage(input, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  if (!input || !Object.hasOwn(imageBriefs, input.kind) || typeof input.name !== 'string' || !input.name.trim()) throw failure(400, '请填写素材名称并选择类型。');
  if ([input.name, input.description, input.style].some(value => value != null && (typeof value !== 'string' || value.length > 12000))) {
    throw failure(400, '素材名称、描述或全局风格过长，请精简后重试。');
  }
  const { endpoint, key, model } = imageConfig(env);
  if (!key) throw failure(503, 'AI 生图服务尚未配置，可先从素材库选择或上传图片。');
  const prompt = [imageBriefs[input.kind], input.name.trim(), input.description?.trim(), input.style?.trim()].filter(Boolean).join('\n');
  return requestBatchImage({ endpoint, key, fetchImpl,
    body: JSON.stringify({ model, prompt, n: 1, size: '1024x1024', output_format: 'jpeg' }) });
}

export async function requestBatchImage({ endpoint, key, body, headers = {}, fetchImpl = globalThis.fetch }) {
  let provider;
  try {
    provider = await fetchImpl(endpoint, {
      method: 'POST', headers: { Authorization: 'Bearer ' + key, ...(typeof body === 'string' && { 'Content-Type': 'application/json' }), ...headers },
      redirect: 'error', signal: AbortSignal.timeout(180000), body
    });
  } catch (error) {
    throw failure(502, error.name === 'TimeoutError' ? 'AI 生成超时，请重试。' : '暂时无法连接 AI 生图服务，请稍后重试。');
  }
  if (!provider.ok) {
    if ([401, 403].includes(provider.status)) throw failure(503, 'AI 生图服务鉴权失败，请检查服务密钥和模型权限。');
    if (provider.status === 429) throw failure(429, 'AI 生图服务额度不足或请求过多，请稍后重试。');
    throw failure(502, 'AI 生图服务未能完成生成，请检查模型设置或修改素材描述后重试。');
  }
  const data = await provider.json().catch(() => null);
  const encoded = data?.data?.[0]?.b64_json;
  const type = validImage(encoded);
  if (!type) throw failure(502, 'AI 生图服务没有返回有效的图片数据，请检查模型的图片输出设置。');
  return { src: 'data:image/' + type + ';base64,' + encoded };
}
