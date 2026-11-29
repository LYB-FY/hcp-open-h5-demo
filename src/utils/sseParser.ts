export type SseCallbacks = {
  onChunk: (delta: string) => void;
  onComplete?: (fullText: string, historyId?: string | null) => void;
  onError?: (msg: string) => void;
};

function extractFrameText(data: string): string {
  const trimmed = data.trim();
  if (!trimmed || trimmed === '[DONE]') return '';
  if (trimmed.startsWith('{') || trimmed.startsWith('"')) {
    try {
      const json = JSON.parse(trimmed);
      if (typeof json === 'string') return json;
      if (typeof json?.content === 'string') return json.content;
      if (typeof json?.delta === 'string') return json.delta;
      if (typeof json?.text === 'string') return json.text;
      // {"chatHistoryId":"..."} 等元信息帧不拼接为对话正文
      return '';
    } catch {
      return data;
    }
  }
  return data;
}

function unwrapSseDataPrefixes(rawLine: string): string {
  let s = rawLine;
  // 最多剥离两层（Quantum 内层 SseEmitter + OpenGateway HcpOpenStreamProxy 外层 SseEmitter）
  for (let i = 0; i < 2; i += 1) {
    if (s.startsWith('data:')) {
      s = s.slice(5);
      if (/^[ \t]+(?:event:|data:|[\{\["]|\[DONE\])/.test(s)) {
        s = s.replace(/^[ \t]+/, '');
      }
    }
  }
  return s;
}

/**
 * 有状态的流式 SSE/纯文本行解码器：
 * - 兼容单层与双层 Spring SseEmitter 嵌套输出（如 `data:data:你好` + `\n\n`）
 * - 兼容行内或独立控制的 `event:event_complete` / `event:event_error` / `[DONE]` / `{"chatHistoryId":...}`
 */
export function createSseStreamParser() {
  let lineCarry = '';
  let pendingEvent = '';
  let ended = false;
  let error: string | undefined;

  function processCompleteLine(rawLine: string): string {
    if (ended || error) return '';
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;

    if (line === '') {
      if (pendingEvent === 'event_complete') {
        ended = true;
      }
      pendingEvent = '';
      return '';
    }

    // SSE 注释心跳行
    if (line.startsWith(':')) {
      return '';
    }

    const s = unwrapSseDataPrefixes(line);

    if (s.startsWith('event:')) {
      const evName = s.slice(6).trim();
      pendingEvent = evName;
      if (evName === 'event_complete') {
        ended = true;
      }
      return '';
    }

    if (s.startsWith('id:') || s.startsWith('retry:')) {
      return '';
    }

    if (pendingEvent === 'event_error') {
      error = s.trim() || '内部错误';
      return '';
    }

    if (pendingEvent === 'event_complete' || s.trim() === '[DONE]') {
      ended = true;
      return '';
    }

    const ctrlIdx = s.search(/event:(?:event_complete|event_error)\b/);
    if (ctrlIdx >= 0) {
      const before = s.slice(0, ctrlIdx);
      const ctrlTail = s.slice(ctrlIdx);
      if (ctrlTail.startsWith('event:event_error')) {
        const afterLabel = ctrlTail.slice('event:event_error'.length).trim();
        error = afterLabel || '内部错误';
      } else {
        ended = true;
      }
      return before ? extractFrameText(before) : '';
    }

    if (!s) return '';
    return extractFrameText(s);
  }

  return {
    push(chunkText: string, flush = false): { content: string; ended: boolean; error?: string } {
      if (ended || error) {
        return { content: '', ended, error };
      }
      const combined = lineCarry + chunkText;
      const lines = combined.split('\n');
      lineCarry = flush ? '' : lines.pop() ?? '';

      let out = '';
      for (const l of lines) {
        out += processCompleteLine(l);
        if (ended || error) break;
      }
      if (flush && lineCarry && !ended && !error) {
        out += processCompleteLine(lineCarry);
        lineCarry = '';
      }
      return { content: out, ended, error };
    },
  };
}

export async function consumePlainTextSse(
  response: Response,
  callbacks: SseCallbacks,
): Promise<{ text: string; historyId: string | null }> {
  const historyId = response.headers.get('x-chat-history-id');
  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  if (!response.ok || contentType.includes('application/json')) {
    const textBody = await response.text();
    let msg = `请求失败 (${response.status})`;
    try {
      const json = JSON.parse(textBody);
      if (json?.msg) msg = json.msg;
    } catch {
      if (textBody.trim()) msg = textBody.trim();
    }
    callbacks.onError?.(msg);
    throw new Error(msg);
  }

  if (!response.body) {
    callbacks.onComplete?.('', historyId);
    return { text: '', historyId };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  const parser = createSseStreamParser();
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunkText = decoder.decode(value, { stream: true });
    if (!chunkText) continue;
    const parsed = parser.push(chunkText, false);
    if (parsed.content) {
      fullText += parsed.content;
      callbacks.onChunk(parsed.content);
    }
    if (parsed.error) {
      callbacks.onError?.(parsed.error);
      throw new Error(parsed.error);
    }
    if (parsed.ended) break;
  }

  const tail = decoder.decode();
  const flushed = parser.push(tail, true);
  if (flushed.content) {
    fullText += flushed.content;
    callbacks.onChunk(flushed.content);
  }
  if (flushed.error) {
    callbacks.onError?.(flushed.error);
    throw new Error(flushed.error);
  }

  callbacks.onComplete?.(fullText, historyId);
  return { text: fullText, historyId };
}

