export const browserNodeSize = Object.freeze({ width: 960, height: 640 });
export const browserNodeMinimum = Object.freeze({ width: 480, height: 320 });

// Keep navigation local to the frame or an explicit external link. Credentials
// and executable/document URLs are never valid browser-node destinations.
export function validateBrowserUrl(value, parentProtocol = 'https:') {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return { url: '', error: '请输入完整的 HTTP 或 HTTPS 网页地址。', canEmbed: false };
  let url;
  try { url = new URL(raw); }
  catch { return { url: '', error: '网页地址无效，请填写以 https:// 或 http:// 开头的完整地址。', canEmbed: false }; }
  if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
    return { url: '', error: '仅支持不含账号密码的 HTTP 或 HTTPS 网页地址。', canEmbed: false };
  }
  const mixedContent = parentProtocol === 'https:' && url.protocol === 'http:';
  return { url: url.href, error: '', canEmbed: !mixedContent,
    ...(mixedContent && { notice: '当前画布使用 HTTPS，此 HTTP 网页请在新窗口打开，或改用 HTTPS 地址。' }) };
}

export function browserNodeDimensions(node = {}) {
  const dimension = (value, fallback, minimum) => Number.isFinite(value) && value > 0 ? Math.max(minimum, Math.round(value)) : fallback;
  return { width: dimension(node.width, browserNodeSize.width, browserNodeMinimum.width),
    height: dimension(node.height, browserNodeSize.height, browserNodeMinimum.height) };
}
