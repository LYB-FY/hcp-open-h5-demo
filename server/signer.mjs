import crypto from 'node:crypto';

/**
 * RFC3986 URL 编码，与服务端 HcpOpenSignatureVerifier#encodeRfc3986 完全对齐。
 */
export function encodeRfc3986(value) {
  return encodeURIComponent(String(value ?? ''))
    .replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * 规范化 CanonicalUri：REQUEST_PATH + 排序编码后的 QUERY_STRING。
 */
export function buildCanonicalUri(requestPath, rawQueryString) {
  const path = requestPath && requestPath.trim() ? requestPath : '/';
  if (!rawQueryString || !rawQueryString.trim()) {
    return path;
  }
  const params = [];
  for (const pair of rawQueryString.split('&')) {
    if (!pair) continue;
    const eqIdx = pair.indexOf('=');
    const rawKey = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
    const rawVal = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
    const decodedKey = decodeURIComponent(rawKey.replace(/\+/g, ' '));
    const decodedVal = decodeURIComponent(rawVal.replace(/\+/g, ' '));
    params.push([encodeRfc3986(decodedKey), encodeRfc3986(decodedVal)]);
  }
  if (params.length === 0) {
    return path;
  }
  params.sort((a, b) => {
    if (a[0] < b[0]) return -1;
    if (a[0] > b[0]) return 1;
    if (a[1] < b[1]) return -1;
    if (a[1] > b[1]) return 1;
    return 0;
  });
  return `${path}?${params.map(([k, v]) => `${k}=${v}`).join('&')}`;
}

export function sha256Hex(rawBody) {
  const buf = rawBody ? (Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody)) : Buffer.alloc(0);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function hmacSha256Base64Url(secret, content) {
  return crypto.createHmac('sha256', secret).update(content, 'utf8').digest('base64url');
}

export function signOpenRequest({
  appSecret,
  method = 'GET',
  requestPath = '/',
  rawQueryString = '',
  timestamp,
  nonce,
  rawBody,
}) {
  const upperMethod = String(method || 'GET').toUpperCase();
  const canonicalUri = buildCanonicalUri(requestPath, rawQueryString);
  const bodySha256 = sha256Hex(rawBody);
  const stringToSign = [
    upperMethod,
    canonicalUri,
    String(timestamp ?? ''),
    String(nonce ?? ''),
    bodySha256,
  ].join('\n');
  const signature = hmacSha256Base64Url(appSecret, stringToSign);
  return {
    canonicalUri,
    bodySha256,
    stringToSign,
    signature,
  };
}

