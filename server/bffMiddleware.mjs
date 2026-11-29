import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { signOpenRequest } from './signer.mjs';

const MAX_LOGS = 80;

function loadEnvFiles(rootDir) {
  const merged = {};
  for (const fileName of ['.env', '.env.local']) {
    const filePath = path.join(rootDir, fileName);
    if (!fs.existsSync(filePath)) continue;
    const text = fs.readFileSync(filePath, 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      merged[key] = val;
    }
  }
  return merged;
}

function maskSecret(secret) {
  if (!secret) return '';
  if (secret.length <= 8) return `${secret.slice(0, 2)}****`;
  return `${secret.slice(0, 4)}****${secret.slice(-4)}`;
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export function createHcpBffState(rootDir) {
  const fileEnv = loadEnvFiles(rootDir);
  const envVal = (key, fallback = '') => process.env[key] || fileEnv[key] || fallback;

  const state = {
    config: {
      baseUrl: envVal('HCP_OPEN_BASE_URL', 'https://ybcms.ecaiabc.com/prod-api').replace(/\/+$/, ''),
      appId: envVal('HCP_OPEN_APP_ID', ''),
      appSecret: envVal('HCP_OPEN_APP_SECRET', ''),
      doctorPhone: envVal('HCP_DOCTOR_PHONE', ''),
      externalDoctorId: envVal('HCP_EXTERNAL_DOCTOR_ID', ''),
      defaultChannelId: envVal('HCP_CHANNEL_ID', ''),
      defaultInviteId: envVal('HCP_INVITE_ID', ''),
    },
    logs: [],
  };

  function getPublicConfig() {
    const { config } = state;
    return {
      baseUrl: config.baseUrl,
      appId: config.appId,
      secretConfigured: Boolean(config.appSecret),
      appSecretMask: maskSecret(config.appSecret),
      doctorPhone: config.doctorPhone,
      externalDoctorId: config.externalDoctorId,
      defaultChannelId: config.defaultChannelId,
      defaultInviteId: config.defaultInviteId,
    };
  }

  function pushLog(entry) {
    state.logs.unshift(entry);
    if (state.logs.length > MAX_LOGS) {
      state.logs.length = MAX_LOGS;
    }
  }

  async function handleRequest(req, res, next) {
    const fullUrl = req.url || '/';
    const parsedUrl = new URL(fullUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;

    // 1. 模拟器配置接口
    if (pathname === '/api/sim/config') {
      if (req.method === 'GET') {
        sendJson(res, 200, { code: 200, data: getPublicConfig() });
        return;
      }
      if (req.method === 'POST') {
        const raw = await readRawBody(req);
        try {
          const body = raw.length ? JSON.parse(raw.toString('utf8')) : {};
          if (typeof body.baseUrl === 'string' && body.baseUrl.trim()) {
            state.config.baseUrl = body.baseUrl.trim().replace(/\/+$/, '');
          }
          if (typeof body.appId === 'string') {
            state.config.appId = body.appId.trim();
          }
          if (typeof body.appSecret === 'string' && body.appSecret.trim()) {
            state.config.appSecret = body.appSecret.trim();
          }
          if (typeof body.doctorPhone === 'string') {
            state.config.doctorPhone = body.doctorPhone.trim();
          }
          if (typeof body.externalDoctorId === 'string') {
            state.config.externalDoctorId = body.externalDoctorId.trim();
          }
          if (typeof body.defaultChannelId === 'string') {
            state.config.defaultChannelId = body.defaultChannelId.trim();
          }
          if (typeof body.defaultInviteId === 'string') {
            state.config.defaultInviteId = body.defaultInviteId.trim();
          }
          sendJson(res, 200, { code: 200, data: getPublicConfig() });
        } catch (err) {
          sendJson(res, 400, { code: 400, msg: err?.message || '配置格式错误' });
        }
        return;
      }
    }

    // 2. Wire Trace 日志查询 / 清空
    if (pathname === '/api/sim/logs') {
      if (req.method === 'GET') {
        sendJson(res, 200, { code: 200, data: state.logs });
        return;
      }
      if (req.method === 'DELETE') {
        state.logs = [];
        sendJson(res, 200, { code: 200, data: [] });
        return;
      }
    }

    // 3. COS 预签名直传代理（避免浏览器本地调试 CORS 拦截预签名 PUT）
    if (pathname === '/api/sim/cos-proxy' && req.method === 'PUT') {
      const targetUrlRaw = parsedUrl.searchParams.get('url') || '';
      const contentType = parsedUrl.searchParams.get('contentType') || req.headers['content-type'] || 'audio/wav';
      if (!targetUrlRaw.startsWith('https://') && !targetUrlRaw.startsWith('http://')) {
        sendJson(res, 400, { code: 400, msg: '无效的 COS 上传地址' });
        return;
      }
      const startAt = Date.now();
      const bodyBuf = await readRawBody(req);
      try {
        const targetObj = new URL(targetUrlRaw);
        const upstream = await fetch(targetObj.toString(), {
          method: 'PUT',
          headers: { 'Content-Type': contentType },
          body: bodyBuf,
        });
        const latencyMs = Date.now() - startAt;
        pushLog({
          id: crypto.randomUUID(),
          time: new Date().toISOString(),
          authMode: 'COS-Presigned',
          method: 'PUT',
          upstreamPath: `${targetObj.origin}${targetObj.pathname}`,
          canonicalUri: targetObj.pathname,
          signaturePreview: 'Q-Sign-Algorithm',
          status: upstream.status,
          latencyMs,
          code: upstream.ok ? 200 : upstream.status,
          msg: upstream.ok ? 'COS 录音上传成功' : `COS 上传失败 (${upstream.status})`,
          isSse: false,
        });
        const respText = await upstream.text();
        res.writeHead(upstream.status, {
          'Content-Type': upstream.headers.get('content-type') || 'text/plain; charset=utf-8',
        });
        res.end(respText);
      } catch (err) {
        sendJson(res, 502, { code: 502, msg: err?.message || 'COS 代理上传失败' });
      }
      return;
    }

    // 4. S2S BFF 代签代理: /api/tp/open/hcp/v1/**
    // 5. ChatToken 客户端透传代理: /open-gw/open/hcp/v1/**
    const isS2S = pathname.startsWith('/api/tp/open/hcp/v1');
    const isChatGw = pathname.startsWith('/open-gw/open/hcp/v1');
    if (!isS2S && !isChatGw) {
      return next();
    }

    if (!state.config.baseUrl) {
      sendJson(res, 500, { code: 500, msg: '网关地址 HCP_OPEN_BASE_URL 未配置' });
      return;
    }

    const upstreamPath = isS2S
      ? pathname.slice('/api/tp'.length)
      : pathname.slice('/open-gw'.length);
    const rawQuery = parsedUrl.search ? parsedUrl.search.slice(1) : '';
    const upstreamUrl = `${state.config.baseUrl}${upstreamPath}${parsedUrl.search || ''}`;
    const rawBody = req.method === 'GET' || req.method === 'HEAD' ? Buffer.alloc(0) : await readRawBody(req);

    const outHeaders = {};
    if (req.headers['content-type']) {
      outHeaders['Content-Type'] = String(req.headers['content-type']);
    } else if (rawBody.length > 0) {
      outHeaders['Content-Type'] = 'application/json';
    }
    if (req.headers['accept']) {
      outHeaders['Accept'] = String(req.headers['accept']);
    }

    let authMode = 'ChatToken-Bearer';
    let canonicalUri = upstreamPath + (parsedUrl.search || '');
    let signaturePreview = '';

    if (isS2S) {
      if (!state.config.appId || !state.config.appSecret) {
        sendJson(res, 400, {
          code: 40001,
          msg: '请先在右上角「对接控制台」配置 AppId 与 AppSecret',
        });
        return;
      }
      authMode = 'S2S-HMAC';
      const timestamp = String(Math.floor(Date.now() / 1000));
      const nonce = crypto.randomBytes(8).toString('hex');
      const signed = signOpenRequest({
        appSecret: state.config.appSecret,
        method: req.method,
        requestPath: upstreamPath,
        rawQueryString: rawQuery,
        timestamp,
        nonce,
        rawBody,
      });
      canonicalUri = signed.canonicalUri;
      signaturePreview = `${signed.signature.slice(0, 14)}...`;

      outHeaders['X-Hcp-App-Id'] = state.config.appId;
      outHeaders['X-Hcp-Timestamp'] = timestamp;
      outHeaders['X-Hcp-Nonce'] = nonce;
      outHeaders['X-Hcp-Signature'] = signed.signature;
      const phoneHeader = req.headers['x-hcp-doctor-phone'] || state.config.doctorPhone;
      if (phoneHeader && req.headers['x-sim-omit-phone-header'] !== '1') {
        outHeaders['X-Hcp-Doctor-Phone'] = String(phoneHeader);
      }
    } else {
      const authHeader = req.headers['authorization'];
      if (!authHeader) {
        sendJson(res, 401, { code: 40101, msg: '缺少 chatToken Authorization 请求头' });
        return;
      }
      outHeaders['Authorization'] = String(authHeader);
      signaturePreview = `${String(authHeader).slice(0, 18)}...`;
    }

    const startAt = Date.now();
    const ac = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        ac.abort();
      }
    });

    try {
      const upstream = await fetch(upstreamUrl, {
        method: req.method,
        headers: outHeaders,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : rawBody,
        signal: ac.signal,
      });

      const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
      const isSse = contentType.toLowerCase().includes('text/event-stream');
      const historyId = upstream.headers.get('x-chat-history-id');

      if (isSse) {
        const respHeaders = {
          'Content-Type': contentType,
          'Cache-Control': 'no-cache',
          'X-Accel-Buffering': 'no',
          'X-Sim-Auth-Mode': authMode,
        };
        if (historyId) {
          respHeaders['X-Chat-History-Id'] = historyId;
        }
        res.writeHead(upstream.status, respHeaders);

        if (!upstream.body) {
          res.end();
        } else {
          const reader = upstream.body.getReader();
          let byteCount = 0;
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                byteCount += value.byteLength;
                res.write(Buffer.from(value));
              }
            }
          } finally {
            res.end();
          }
          pushLog({
            id: crypto.randomUUID(),
            time: new Date().toISOString(),
            authMode,
            method: req.method,
            upstreamPath,
            canonicalUri,
            signaturePreview,
            status: upstream.status,
            latencyMs: Date.now() - startAt,
            code: upstream.ok ? 200 : upstream.status,
            msg: `SSE 流式完成 (${byteCount} bytes${historyId ? `, historyId=${historyId}` : ''})`,
            isSse: true,
          });
        }
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      let parsedCode = upstream.status;
      let parsedMsg = '';
      try {
        const json = JSON.parse(buf.toString('utf8'));
        if (typeof json?.code === 'number') parsedCode = json.code;
        if (typeof json?.msg === 'string') parsedMsg = json.msg;
      } catch {
        // non-JSON
      }

      pushLog({
        id: crypto.randomUUID(),
        time: new Date().toISOString(),
        authMode,
        method: req.method,
        upstreamPath,
        canonicalUri,
        signaturePreview,
        status: upstream.status,
        latencyMs: Date.now() - startAt,
        code: parsedCode,
        msg: parsedMsg,
        isSse: false,
      });

      const respHeaders = {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        'X-Sim-Auth-Mode': authMode,
      };
      if (historyId) {
        respHeaders['X-Chat-History-Id'] = historyId;
      }
      res.writeHead(upstream.status, respHeaders);
      res.end(buf);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      const msg = err?.message || '请求网关失败';
      pushLog({
        id: crypto.randomUUID(),
        time: new Date().toISOString(),
        authMode,
        method: req.method,
        upstreamPath,
        canonicalUri,
        signaturePreview,
        status: 502,
        latencyMs: Date.now() - startAt,
        code: 502,
        msg,
        isSse: false,
      });
      if (!res.headersSent) {
        sendJson(res, 502, { code: 502, msg });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  }

  return { state, getPublicConfig, handleRequest };
}

export function hcpBffVitePlugin(rootDir) {
  const bff = createHcpBffState(rootDir);
  return {
    name: 'hcp-open-bff-middleware',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void bff.handleRequest(req, res, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void bff.handleRequest(req, res, next);
      });
    },
  };
}

