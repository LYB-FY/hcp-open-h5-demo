/**
 * 浏览器端录音（16kHz 单声道 PCM + WAV 编码）、腾讯云实时 ASR WebSocket 接入、以及 Base64 TTS 播放器。
 */

export function encodeWavFromInt16(samples: Int16Array, sampleRate = 16000): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    view.setInt16(offset, samples[i], true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export function createSyntheticTestWavBlob(durationMs = 800, sampleRate = 16000): Blob {
  const count = Math.floor((sampleRate * durationMs) / 1000);
  const samples = new Int16Array(count);
  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    const envelope = Math.min(1, i / 400) * Math.min(1, (count - i) / 400);
    samples[i] = Math.round(Math.sin(2 * Math.PI * 440 * t) * 4000 * envelope);
  }
  return encodeWavFromInt16(samples, sampleRate);
}

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Int16Array {
  if (inputSampleRate === 16000) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }
  const ratio = inputSampleRate / 16000;
  const newLen = Math.max(1, Math.round(input.length / ratio));
  const out = new Int16Array(newLen);
  for (let i = 0; i < newLen; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const nextIdx = Math.min(idx + 1, input.length - 1);
    const frac = pos - idx;
    const sample = input[idx] * (1 - frac) + input[nextIdx] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

export type VoiceCaptureSession = {
  stop: (discard?: boolean) => Promise<{ wavBlob: Blob | null; text: string }>;
};

export async function startBrowserVoiceCapture(options: {
  wsUrl?: string;
  onPartialText?: (text: string) => void;
}): Promise<VoiceCaptureSession> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('当前浏览器不支持麦克风采集，可点击「语音转文字/模拟语音」或切换文字对话');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      sampleRate: 16000,
      echoCancellation: true,
      noiseSuppression: true,
    },
  });

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const source = audioCtx.createMediaStreamSource(stream);
  const processor = audioCtx.createScriptProcessor(2048, 1, 1);

  const pcmChunks: Int16Array[] = [];
  let asrText = '';
  let asrFinalReceived = false;
  let resolveFinal: (() => void) | null = null;
  let ws: WebSocket | null = null;
  let wsReady = false;
  const pendingWsFrames: ArrayBuffer[] = [];

  if (options.wsUrl) {
    try {
      ws = new WebSocket(options.wsUrl);
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        wsReady = true;
        while (pendingWsFrames.length > 0 && ws?.readyState === WebSocket.OPEN) {
          const frame = pendingWsFrames.shift();
          if (frame) ws.send(frame);
        }
      };
      ws.onmessage = (evt) => {
        try {
          const payload = typeof evt.data === 'string' ? JSON.parse(evt.data) : null;
          const piece = payload?.result?.voice_text_str;
          if (typeof piece === 'string' && piece.trim()) {
            asrText = piece.trim();
            options.onPartialText?.(asrText);
          }
          if (payload?.final === 1) {
            asrFinalReceived = true;
            resolveFinal?.();
          }
        } catch {
          // ignore parse
        }
      };
    } catch {
      ws = null;
    }
  }

  processor.onaudioprocess = (event) => {
    const floatData = event.inputBuffer.getChannelData(0);
    const int16 = downsampleTo16k(floatData, audioCtx.sampleRate);
    pcmChunks.push(int16);
    if (ws) {
      const copy = new ArrayBuffer(int16.byteLength);
      new Int16Array(copy).set(int16);
      if (wsReady && ws.readyState === WebSocket.OPEN) {
        ws.send(copy);
      } else if (ws.readyState === WebSocket.CONNECTING) {
        pendingWsFrames.push(copy);
      }
    }
  };

  source.connect(processor);
  processor.connect(audioCtx.destination);

  let stopped = false;

  return {
    async stop(discard = false) {
      if (stopped) return { wavBlob: null, text: asrText };
      stopped = true;

      try {
        processor.disconnect();
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        if (audioCtx.state !== 'closed') {
          await audioCtx.close();
        }
      } catch {
        // ignore cleanup error
      }

      if (discard) {
        try {
          ws?.close();
        } catch {
          // ignore
        }
        return { wavBlob: null, text: '' };
      }

      if (ws && ws.readyState === WebSocket.OPEN && !asrFinalReceived) {
        try {
          ws.send(JSON.stringify({ type: 'end' }));
          await Promise.race([
            new Promise<void>((res) => {
              resolveFinal = res;
            }),
            new Promise<void>((res) => setTimeout(res, 1400)),
          ]);
        } catch {
          // ignore
        }
      }
      try {
        ws?.close();
      } catch {
        // ignore
      }

      const totalLen = pcmChunks.reduce((acc, c) => acc + c.length, 0);
      const merged = new Int16Array(totalLen);
      let offset = 0;
      for (const c of pcmChunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      const wavBlob = totalLen > 0 ? encodeWavFromInt16(merged, 16000) : null;
      return { wavBlob, text: asrText };
    },
  };
}

export type AudioPlaybackHandle = {
  finished: Promise<boolean>;
  stop: () => void;
};

export function playBase64Audio(
  base64Data: string,
  encoding: 'mp3' | 'wav' | 'pcm' = 'mp3',
  onPlay?: () => void,
): AudioPlaybackHandle {
  const cleanB64 = base64Data.replace(/^data:audio\/[^;]+;base64,/, '').trim();
  const binaryStr = atob(cleanB64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i += 1) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  const mime = encoding === 'wav' ? 'audio/wav' : 'audio/mpeg';
  const blob = new Blob([bytes], { type: mime });
  const objectUrl = URL.createObjectURL(blob);
  const audio = new Audio(objectUrl);

  let settled = false;
  let audioStopped = false;
  let resolveDone!: (ok: boolean) => void;
  const finished = new Promise<boolean>((resolve) => {
    resolveDone = resolve;
  });

  const cleanup = () => {
    audio.onplaying = null;
    audio.onended = null;
    audio.onerror = null;
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      // ignore
    }
  };

  const settle = (ok: boolean) => {
    if (settled) return;
    settled = true;
    cleanup();
    resolveDone(ok);
  };

  audio.onplaying = () => {
    if (!audioStopped) onPlay?.();
  };
  audio.onended = () => settle(true);
  audio.onerror = () => settle(false);

  audio.play().catch(() => {
    // 桌面浏览器未触发用户手势交互前可能阻止自动播放：保持短句字幕可见一小段时间，避免队列报错或瞬间闪过
    onPlay?.();
    setTimeout(() => settle(false), 1200);
  });

  return {
    finished,
    stop: () => {
      audioStopped = true;
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // ignore
      }
      settle(false);
    },
  };
}

