import type {
  ApiResponse,
  ChatTokenSession,
  HcpChatDetail,
  HcpHistoryItem,
  HcpOpenAudioUploadUrlVo,
  HcpOpenCreateChatBo,
  HcpOpenCreateChatVo,
  HcpOpenDoneResult,
  HcpOpenRecordVo,
  HcpOpenSnapshotStatusVo,
  HcpOpenSyncProfileBo,
  HcpOpenSyncProfileVo,
  HcpOpenTaskVo,
  HcpOpenVoiceSessionVo,
  SimApiLog,
  SimPublicConfig,
} from '@/types/hcp';
import { consumePlainTextSse } from '@/utils/sseParser';

const CHAT_TOKENS_STORAGE_KEY = 'hcp_open_h5_chat_tokens_v1';

function readChatTokenMap(): Record<string, ChatTokenSession> {
  try {
    const raw = localStorage.getItem(CHAT_TOKENS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, ChatTokenSession>) : {};
  } catch {
    return {};
  }
}

function saveChatTokenSession(session: ChatTokenSession) {
  try {
    const map = readChatTokenMap();
    map[`${session.inviteId}:${session.chatId}`] = session;
    localStorage.setItem(CHAT_TOKENS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getCachedChatToken(inviteId: string, chatId: string): ChatTokenSession | null {
  const map = readChatTokenMap();
  return map[`${inviteId}:${chatId}`] || null;
}

export function clearAllCachedChatTokens() {
  try {
    localStorage.removeItem(CHAT_TOKENS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function buildQuery(params: Record<string, string | boolean | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      qs.set(k, String(v));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, init);
  const rawText = await resp.text();
  let json: ApiResponse<T> | null = null;
  try {
    json = JSON.parse(rawText) as ApiResponse<T>;
  } catch {
    throw new Error(rawText || `HTTP ${resp.status}`);
  }
  if (!resp.ok || (json.code !== 200 && json.code !== 0)) {
    const codeTag = json?.code ? `[${json.code}] ` : '';
    throw new Error(`${codeTag}${json?.msg || `请求失败 (${resp.status})`}`);
  }
  return json.data;
}

/** 根据 chatToken 是否可用自动在 Bearer ChatToken 通道 (/open-gw) 与 S2S 通道 (/api/tp) 间切换 */
function resolveChatTransport(inviteId: string, chatId: string, preferS2S = false): {
  prefix: string;
  headers: Record<string, string>;
  mode: 'S2S-HMAC' | 'ChatToken-Bearer';
} {
  if (!preferS2S) {
    const cached = getCachedChatToken(inviteId, chatId);
    if (cached?.chatToken) {
      return {
        prefix: '/open-gw/open/hcp/v1',
        headers: {
          Authorization: `Bearer ${cached.chatToken}`,
        },
        mode: 'ChatToken-Bearer',
      };
    }
  }
  return {
    prefix: '/api/tp/open/hcp/v1',
    headers: {},
    mode: 'S2S-HMAC',
  };
}

// ---------- BFF 模拟器控制接口 ----------

export function fetchSimConfig() {
  return requestJson<SimPublicConfig>('/api/sim/config');
}

export function updateSimConfig(
  patch: Partial<{
    baseUrl: string;
    appId: string;
    appSecret: string;
    doctorPhone: string;
    externalDoctorId: string;
    defaultChannelId: string;
    defaultInviteId: string;
  }>,
) {
  return requestJson<SimPublicConfig>('/api/sim/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
}

export function fetchSimLogs() {
  return requestJson<SimApiLog[]>('/api/sim/logs');
}

export function clearSimLogs() {
  return requestJson<SimApiLog[]>('/api/sim/logs', { method: 'DELETE' });
}

// ---------- Open API 1~8（S2S 签名通道） ----------

export function syncDoctorProfile(bo: HcpOpenSyncProfileBo) {
  return requestJson<HcpOpenSyncProfileVo>('/api/tp/open/hcp/v1/doctors/sync-profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bo),
  });
}

export function getSnapshotStatus(snapshotId: string, phone?: string, externalDoctorId?: string) {
  const qs = buildQuery({ phone, externalDoctorId });
  return requestJson<HcpOpenSnapshotStatusVo>(
    `/api/tp/open/hcp/v1/doctors/snapshots/${snapshotId}${qs}`,
  );
}

export function listOpenTasks(phone?: string, externalDoctorId?: string, eligibleOnly?: boolean) {
  const qs = buildQuery({ phone, externalDoctorId, eligibleOnly });
  return requestJson<HcpOpenTaskVo[]>(`/api/tp/open/hcp/v1/tasks${qs}`);
}

export function getOpenChannel(channelId: string, phone?: string, externalDoctorId?: string) {
  const qs = buildQuery({ phone, externalDoctorId });
  return requestJson<HcpOpenTaskVo>(`/api/tp/open/hcp/v1/channels/${channelId}${qs}`);
}

export function claimOpenChannel(
  channelId: string,
  payload: { phone: string; externalDoctorId: string; name?: string },
) {
  return requestJson<{ inviteId: string; existed?: string }>(
    `/api/tp/open/hcp/v1/channels/${channelId}/claim`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
}

export function getOpenTask(inviteId: string, phone?: string, externalDoctorId?: string) {
  const qs = buildQuery({ phone, externalDoctorId });
  return requestJson<HcpOpenTaskVo>(`/api/tp/open/hcp/v1/tasks/${inviteId}${qs}`);
}

export function listOpenChats(inviteId: string, phone?: string, externalDoctorId?: string) {
  const qs = buildQuery({ phone, externalDoctorId });
  return requestJson<HcpOpenRecordVo[]>(`/api/tp/open/hcp/v1/tasks/${inviteId}/chats${qs}`);
}

export async function createOrResumeOpenChat(
  inviteId: string,
  bo: HcpOpenCreateChatBo,
): Promise<HcpOpenCreateChatVo> {
  const vo = await requestJson<HcpOpenCreateChatVo>(
    `/api/tp/open/hcp/v1/tasks/${inviteId}/chats`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bo),
    },
  );
  if (vo?.chatId && vo?.chatToken) {
    saveChatTokenSession({
      inviteId,
      chatId: String(vo.chatId),
      chatToken: vo.chatToken,
      expireAt: vo.chatTokenExpireAt,
    });
  }
  return vo;
}

// ---------- Open API 9~18（支持 ChatToken 或 S2S 通道） ----------

export function getOpenChatDetail(
  inviteId: string,
  chatId: string,
  phone?: string,
  externalDoctorId?: string,
  preferS2S = false,
) {
  const tx = resolveChatTransport(inviteId, chatId, preferS2S);
  const qs = buildQuery({ phone, externalDoctorId });
  return requestJson<HcpChatDetail>(`${tx.prefix}/tasks/${inviteId}/chats/${chatId}${qs}`, {
    headers: tx.headers,
  });
}

export function getOpenChatHistory(
  inviteId: string,
  chatId: string,
  phone?: string,
  externalDoctorId?: string,
  preferS2S = false,
) {
  const tx = resolveChatTransport(inviteId, chatId, preferS2S);
  const qs = buildQuery({ phone, externalDoctorId });
  return requestJson<HcpHistoryItem[]>(
    `${tx.prefix}/tasks/${inviteId}/chats/${chatId}/history${qs}`,
    { headers: tx.headers },
  );
}

export async function streamOpenCompletions(
  inviteId: string,
  chatId: string,
  payload: {
    phone?: string;
    externalDoctorId?: string;
    input?: string;
    audioFileName?: string;
    audioKey?: string;
    type?: number;
    opening?: boolean;
    webSearchFlag?: boolean;
    thinkFlag?: boolean;
    voiceToTextFlag?: boolean;
  },
  callbacks: {
    onChunk: (delta: string) => void;
    onComplete?: (fullText: string, historyId?: string | null) => void;
    onError?: (msg: string) => void;
  },
  opts?: { signal?: AbortSignal; preferS2S?: boolean },
) {
  const tx = resolveChatTransport(inviteId, chatId, opts?.preferS2S);
  const resp = await fetch(`${tx.prefix}/tasks/${inviteId}/chats/${chatId}/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...tx.headers,
    },
    body: JSON.stringify({
      type: 1,
      webSearchFlag: true,
      ...payload,
    }),
    signal: opts?.signal,
  });
  return consumePlainTextSse(resp, callbacks);
}

export function synthesizeOpenTts(
  inviteId: string,
  chatId: string,
  payload: {
    phone?: string;
    externalDoctorId?: string;
    text: string;
    encoding?: 'mp3' | 'wav' | 'pcm';
    voiceSpeed?: number;
  },
  preferS2S = false,
) {
  const tx = resolveChatTransport(inviteId, chatId, preferS2S);
  return requestJson<string>(`${tx.prefix}/voice/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...tx.headers,
    },
    body: JSON.stringify({
      inviteId,
      chatId,
      encoding: 'mp3',
      ...payload,
    }),
  });
}

export function createOpenAsrSession(
  inviteId: string,
  chatId: string,
  payload: {
    phone?: string;
    externalDoctorId?: string;
    engineModelType?: string;
    voiceFormat?: number;
    needVad?: number;
    vadSilenceTime?: number;
  },
  preferS2S = false,
) {
  const tx = resolveChatTransport(inviteId, chatId, preferS2S);
  return requestJson<HcpOpenVoiceSessionVo>(`${tx.prefix}/voice/asr-session`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...tx.headers,
    },
    body: JSON.stringify({
      inviteId,
      chatId,
      engineModelType: '16k_zh_medical',
      voiceFormat: 1,
      needVad: 1,
      vadSilenceTime: 1000,
      ...payload,
    }),
  });
}

export function getOpenAudioUploadUrl(
  inviteId: string,
  chatId: string,
  payload: { phone?: string; externalDoctorId?: string; fileExt: 'wav' | 'mp3' | 'pcm' },
  preferS2S = false,
) {
  const tx = resolveChatTransport(inviteId, chatId, preferS2S);
  return requestJson<HcpOpenAudioUploadUrlVo>(
    `${tx.prefix}/tasks/${inviteId}/chats/${chatId}/audio-upload-url`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...tx.headers,
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function uploadAudioToCosViaProxy(
  uploadUrl: string,
  mimeType: string,
  blob: Blob,
): Promise<void> {
  const proxyUrl = `/api/sim/cos-proxy?url=${encodeURIComponent(uploadUrl)}&contentType=${encodeURIComponent(mimeType || 'audio/wav')}`;
  const resp = await fetch(proxyUrl, {
    method: 'PUT',
    headers: { 'Content-Type': mimeType || 'audio/wav' },
    body: blob,
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`COS 录音上传失败 (${resp.status}): ${errText}`);
  }
}

export function completeOpenAudioUpload(
  inviteId: string,
  chatId: string,
  payload: { phone?: string; externalDoctorId?: string; key: string },
  preferS2S = false,
) {
  const tx = resolveChatTransport(inviteId, chatId, preferS2S);
  return requestJson<{ uploaded: boolean }>(
    `${tx.prefix}/tasks/${inviteId}/chats/${chatId}/audio-upload-complete`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...tx.headers,
      },
      body: JSON.stringify(payload),
    },
  );
}

export function rewriteOpenChat(
  inviteId: string,
  chatId: string,
  payload: { phone?: string; externalDoctorId?: string; content: string },
  preferS2S = false,
) {
  const tx = resolveChatTransport(inviteId, chatId, preferS2S);
  return requestJson<string>(`${tx.prefix}/tasks/${inviteId}/chats/${chatId}/rewrite`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...tx.headers,
    },
    body: JSON.stringify(payload),
  });
}

export async function streamOpenRewriteConfirm(
  inviteId: string,
  chatId: string,
  payload: {
    phone?: string;
    externalDoctorId?: string;
    content: string;
    type?: number;
    audioKey?: string;
  },
  callbacks: {
    onChunk: (delta: string) => void;
    onComplete?: (fullText: string, historyId?: string | null) => void;
    onError?: (msg: string) => void;
  },
  opts?: { signal?: AbortSignal; preferS2S?: boolean },
) {
  const tx = resolveChatTransport(inviteId, chatId, opts?.preferS2S);
  const resp = await fetch(
    `${tx.prefix}/tasks/${inviteId}/chats/${chatId}/rewrite-confirm`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...tx.headers,
      },
      body: JSON.stringify({ type: 1, ...payload }),
      signal: opts?.signal,
    },
  );
  return consumePlainTextSse(resp, callbacks);
}

export function doneOpenChat(
  inviteId: string,
  chatId: string,
  payload: { phone?: string; externalDoctorId?: string; clientInfo?: string },
  preferS2S = false,
) {
  const tx = resolveChatTransport(inviteId, chatId, preferS2S);
  return requestJson<HcpOpenDoneResult>(`${tx.prefix}/tasks/${inviteId}/chats/${chatId}/done`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...tx.headers,
    },
    body: JSON.stringify(payload),
  });
}

// ---------- Open API 19~21（记录查询 / 提交 / 重试初筛） ----------

export function getOpenRecord(
  inviteId: string,
  chatId: string,
  phone?: string,
  externalDoctorId?: string,
) {
  const qs = buildQuery({ phone, externalDoctorId });
  return requestJson<HcpOpenRecordVo>(
    `/api/tp/open/hcp/v1/tasks/${inviteId}/chats/${chatId}/record${qs}`,
  );
}

export function submitOpenChat(
  inviteId: string,
  chatId: string,
  payload: { phone?: string; externalDoctorId?: string },
  preferS2S = false,
) {
  const tx = resolveChatTransport(inviteId, chatId, preferS2S);
  return requestJson<HcpOpenRecordVo>(`${tx.prefix}/tasks/${inviteId}/chats/${chatId}/submit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...tx.headers,
    },
    body: JSON.stringify(payload),
  });
}

export function retryOpenScreening(
  inviteId: string,
  chatId: string,
  payload: { phone?: string; externalDoctorId?: string },
) {
  return requestJson<HcpOpenRecordVo>(
    `/api/tp/open/hcp/v1/tasks/${inviteId}/chats/${chatId}/retry-screening`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
}

