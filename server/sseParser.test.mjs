import assert from 'node:assert/strict';
import test from 'node:test';
import { signOpenRequest } from './signer.mjs';
import { createSseStreamParser } from '../src/utils/sseParser.ts';

test('HMAC-SHA256 CanonicalUri 与签名计算对齐服务端规范', () => {
  const res = signOpenRequest({
    appSecret: 'test-secret',
    method: 'get',
    requestPath: '/open/hcp/v1/tasks',
    rawQueryString: 'phone=17738177407&eligibleOnly=true&externalDoctorId=ext+doc',
    timestamp: '1700000000',
    nonce: 'nonce123',
    rawBody: '',
  });
  assert.equal(
    res.canonicalUri,
    '/open/hcp/v1/tasks?eligibleOnly=true&externalDoctorId=ext%20doc&phone=17738177407',
  );
  assert.equal(
    res.bodySha256,
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
  assert.equal(res.signature.includes('='), false);
});

test('SSE 双层 Spring SseEmitter 嵌套分块解码不残留 data: 与 event_complete', () => {
  const parser = createSseStreamParser();
  const chunks = [
    'data:data:张\n\n\n\n',
    'data:data:医',
    '生\n\ndata:data:您好，请问\n\n',
    'data:data:您平时\n\ndata:data:如何评估\n\ndata:疗效？\n\n',
    'data:event:event_complete\ndata:data:{"chatHistoryId":"2125823037287505920"}\n\n\n\n',
  ];
  let out = '';
  for (const c of chunks) {
    out += parser.push(c, false).content;
  }
  out += parser.push('', true).content;
  assert.equal(out, '张医生您好，请问您平时如何评估疗效？');
});

test('SSE 行内拼接 event:event_complete 与 error 事件处理', () => {
  const parser = createSseStreamParser();
  const r1 = parser.push('data:这个问题很关键。event:event_complete\n', false);
  const r2 = parser.push('data:{"chatHistoryId":"999"}\n\n', true);
  assert.equal(r1.content + r2.content, '这个问题很关键。');
  assert.equal(r1.ended, true);

  const errParser = createSseStreamParser();
  const e1 = errParser.push('data:event:event_error\n', false);
  const e2 = errParser.push('data:会话已结束\n\n', true);
  assert.equal(e1.error || e2.error, '会话已结束');
});

