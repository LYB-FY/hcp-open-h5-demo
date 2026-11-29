import {
  completeOpenAudioUpload,
  createOpenAsrSession,
  doneOpenChat,
  getCachedChatToken,
  getOpenAudioUploadUrl,
  getOpenChatDetail,
  getOpenChatHistory,
  getOpenTask,
  rewriteOpenChat,
  streamOpenCompletions,
  streamOpenRewriteConfirm,
  synthesizeOpenTts,
  uploadAudioToCosViaProxy,
} from '@/api/openHcp';
import { ConfirmSheet } from '@/components/ConfirmSheet';
import { RequireSheet } from '@/components/RequireSheet';
import { RewriteConfirm } from '@/components/RewriteConfirm';
import { DEFAULT_DOCTOR_AVATAR, useSim } from '@/context/SimContext';
import type { HcpOpenTaskVo } from '@/types/hcp';
import { formatChatTime, pad2, parseDateLike } from '@/utils/format';
import { splitSentences } from '@/utils/sentenceUtils';
import {
  createSyntheticTestWavBlob,
  playBase64Audio,
  startBrowserVoiceCapture,
  type AudioPlaybackHandle,
  type VoiceCaptureSession,
} from '@/utils/wavRecorder';
import {
  ArrowLeft,
  AudioLines,
  FileText,
  MessageSquareText,
  Mic,
  Phone,
  PhoneOff,
  Send,
  Terminal,
  Volume2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

type SurfaceMode = 'voice' | 'text';
type VoicePhase = 'idle' | 'listening' | 'recognizing' | 'waitingReply' | 'speaking';
type GestureMode = 'none' | 'cancel' | 'toText';

type ChatMsg = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
};

const CHAT_LIMIT_MINUTES = 10;

export const ChatPage: React.FC = () => {
  const { inviteId = '', chatId = '' } = useParams();
  const navigate = useNavigate();
  const { config, showToast, setConsoleOpen, logs, refreshLogs } = useSim();

  const [surface, setSurface] = useState<SurfaceMode>('voice');
  const [initializing, setInitializing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState<HcpOpenTaskVo | null>(null);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [emanName, setEmanName] = useState('');
  const [emanAvatar, setEmanAvatar] = useState('');
  const [emanBg, setEmanBg] = useState('');
  const [scene, setScene] = useState('');
  const [createTime, setCreateTime] = useState<string>();
  const [countdownLabel, setCountdownLabel] = useState('10:00');
  const [locked, setLocked] = useState(false);

  const [voicePhase, setVoicePhase] = useState<VoicePhase>('waitingReply');
  const [activeSubtitle, setActiveSubtitle] = useState('');
  const [latestAiText, setLatestAiText] = useState('');
  const [asrPartial, setAsrPartial] = useState('');
  const [gesture, setGesture] = useState<GestureMode>('none');
  const [slideVisible, setSlideVisible] = useState(false);

  const [requireVisible, setRequireVisible] = useState(false);
  const [endVisible, setEndVisible] = useState(false);
  const [ending, setEnding] = useState(false);
  const [rewriteVisible, setRewriteVisible] = useState(false);
  const [rewriteText, setRewriteText] = useState('');
  const [rewriteAudioKey, setRewriteAudioKey] = useState<string | undefined>();
  const [rewriteBusy, setRewriteBusy] = useState(false);
  const [textInput, setTextInput] = useState('');

  const phone = config?.doctorPhone || '';
  const externalDoctorId = config?.externalDoctorId || '';
  const hasChatToken = Boolean(getCachedChatToken(inviteId, chatId)?.chatToken);

  const abortCtrlRef = useRef<AbortController | null>(null);
  const voiceCaptureRef = useRef<VoiceCaptureSession | null>(null);
  const gestureStartRef = useRef<{ x: number; y: number } | null>(null);
  const gestureModeRef = useRef<GestureMode>('none');
  const ttsSeqRef = useRef(0);
  const activePlaybackRef = useRef<AudioPlaybackHandle | null>(null);
  const openingSentRef = useRef(false);
  const textEndRef = useRef<HTMLDivElement | null>(null);
  const voiceSurfaceMountedRef = useRef(surface === 'voice');
  voiceSurfaceMountedRef.current = surface === 'voice';

  const stopAllTts = useCallback(() => {
    ttsSeqRef.current += 1;
    activePlaybackRef.current?.stop();
    activePlaybackRef.current = null;
    setActiveSubtitle('');
  }, []);

  const playAiTtsSequence = useCallback(
    async (fullText: string) => {
      const trimmed = fullText.trim();
      if (!trimmed) {
        setVoicePhase('idle');
        return;
      }
      const sentences = splitSentences(trimmed);
      if (sentences.length === 0) {
        setVoicePhase('idle');
        return;
      }
      const seq = ++ttsSeqRef.current;
      setVoicePhase('waitingReply');

      try {
        const audioPromises = sentences.map((s) =>
          synthesizeOpenTts(inviteId, chatId, {
            phone,
            externalDoctorId,
            text: s,
            encoding: 'mp3',
          }).catch(() => ''),
        );

        for (let i = 0; i < sentences.length; i += 1) {
          if (seq !== ttsSeqRef.current) return;
          const b64 = await audioPromises[i];
          if (seq !== ttsSeqRef.current) return;
          if (!b64) {
            // 若单句 TTS 失败，仍展示短暂字幕
            setActiveSubtitle(sentences[i]);
            setVoicePhase('speaking');
            await new Promise((r) => setTimeout(r, 1100));
            continue;
          }
          setActiveSubtitle(sentences[i]);
          setVoicePhase('speaking');
          const handle = playBase64Audio(b64, 'mp3', () => {
            if (seq === ttsSeqRef.current) {
              setActiveSubtitle(sentences[i]);
              setVoicePhase('speaking');
            }
          });
          activePlaybackRef.current = handle;
          await handle.finished;
          if (activePlaybackRef.current === handle) {
            activePlaybackRef.current = null;
          }
        }
      } finally {
        if (seq === ttsSeqRef.current) {
          setActiveSubtitle('');
          setVoicePhase('idle');
          void refreshLogs();
        }
      }
    },
    [inviteId, chatId, phone, externalDoctorId, refreshLogs],
  );

  // 10 分钟倒计时（对齐 useChatCountdown）
  useEffect(() => {
    if (!createTime) return;
    const base = parseDateLike(createTime);
    if (!base) return;
    const endMs = base.getTime() + CHAT_LIMIT_MINUTES * 60 * 1000;

    const tick = () => {
      const remain = Math.max(0, endMs - Date.now());
      const totalSec = Math.ceil(remain / 1000);
      const mm = Math.floor(totalSec / 60);
      const ss = totalSec % 60;
      setCountdownLabel(`${pad2(mm)}:${pad2(ss)}`);
      if (remain <= 0) {
        setLocked(true);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [createTime]);

  useEffect(() => {
    if (surface === 'text') {
      textEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [msgs, surface]);

  const runStreamTurn = useCallback(
    async (
      mode: 'completions' | 'rewriteConfirm',
      body: {
        input?: string;
        content?: string;
        opening?: boolean;
        audioKey?: string;
      },
    ) => {
      abortCtrlRef.current?.abort();
      const ctrl = new AbortController();
      abortCtrlRef.current = ctrl;
      stopAllTts();
      setBusy(true);
      setVoicePhase('waitingReply');

      const aiMsgId = `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let streamedText = '';

      const handleChunk = (delta: string) => {
        streamedText += delta;
        setLatestAiText(streamedText);
        setMsgs((prev) => {
          const idx = prev.findIndex((m) => m.id === aiMsgId);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { ...next[idx], content: streamedText };
            return next;
          }
          return [...prev, { id: aiMsgId, role: 'assistant', content: streamedText }];
        });
      };

      try {
        if (mode === 'rewriteConfirm') {
          await streamOpenRewriteConfirm(
            inviteId,
            chatId,
            {
              phone,
              externalDoctorId,
              content: body.content || '',
              audioKey: body.audioKey,
              type: 1,
            },
            {
              onChunk: handleChunk,
              onError: (msg) => showToast(msg),
            },
            { signal: ctrl.signal },
          );
        } else {
          await streamOpenCompletions(
            inviteId,
            chatId,
            {
              phone,
              externalDoctorId,
              input: body.input,
              opening: body.opening,
              audioKey: body.audioKey,
              type: 1,
            },
            {
              onChunk: handleChunk,
              onError: (msg) => showToast(msg),
            },
            { signal: ctrl.signal },
          );
        }
        setBusy(false);
        void refreshLogs();
        if (voiceSurfaceMountedRef.current && streamedText.trim()) {
          void playAiTtsSequence(streamedText);
        } else {
          setVoicePhase('idle');
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setBusy(false);
        setVoicePhase('idle');
        showToast(err instanceof Error ? err.message : '发送失败');
        void refreshLogs();
      }
    },
    [
      inviteId,
      chatId,
      phone,
      externalDoctorId,
      playAiTtsSequence,
      refreshLogs,
      showToast,
      stopAllTts,
    ],
  );

  // 初始化对话：拉取 task + chatDetail + history，空历史触发开场白
  useEffect(() => {
    if (!inviteId || !chatId || !phone) return;
    let cancelled = false;
    openingSentRef.current = false;

    const bootstrap = async () => {
      setInitializing(true);
      try {
        const [taskData, detailData, historyData] = await Promise.all([
          getOpenTask(inviteId, phone, externalDoctorId),
          getOpenChatDetail(inviteId, chatId, phone, externalDoctorId).catch(() => null),
          getOpenChatHistory(inviteId, chatId, phone, externalDoctorId).catch(() => []),
        ]);
        if (cancelled) return;
        setTask(taskData);
        setEmanName(detailData?.eman?.name || taskData?.collectEmanName || '采集助手');
        setEmanAvatar(detailData?.eman?.avatar || taskData?.collectEmanAvatar || '');
        setEmanBg(detailData?.eman?.background || '');
        if (detailData?.createTime) setCreateTime(String(detailData.createTime));
        if (!detailData?.eman?.setting?.sceneHidden) {
          setScene(detailData?.scene?.scene || '');
        }

        const formatted: ChatMsg[] = (historyData || [])
          .map((item, index) => ({
            id: String(item.id || `hist_${index}`),
            role: (item.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
            content: item.content || item.text || '',
          }))
          .filter((m) => Boolean(m.content));

        setMsgs(formatted);
        const lastAi = [...formatted].reverse().find((m) => m.role === 'assistant');
        if (lastAi) {
          setLatestAiText(lastAi.content);
        }
        setInitializing(false);

        if (formatted.length === 0 && !openingSentRef.current) {
          openingSentRef.current = true;
          void runStreamTurn('completions', { opening: true });
        } else {
          setVoicePhase('idle');
        }
      } catch (err) {
        if (!cancelled) {
          setInitializing(false);
          setVoicePhase('idle');
          showToast(err instanceof Error ? err.message : '加载对话失败');
        }
      } finally {
        void refreshLogs();
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
      abortCtrlRef.current?.abort();
      stopAllTts();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteId, chatId, phone, externalDoctorId]);

  const sendUserTurn = async (text: string, opts?: { toText?: boolean; audioKey?: string }) => {
    const clean = text.trim();
    if (!clean || busy || locked) return;
    setMsgs((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', content: clean }]);
    await runStreamTurn(opts?.toText ? 'rewriteConfirm' : 'completions', {
      input: opts?.toText ? undefined : clean,
      content: opts?.toText ? clean : undefined,
      audioKey: opts?.audioKey,
    });
  };

  // 上传本地 WAV 到 COS，并返回校验通过的 audioKey
  const uploadWavAndGetKey = async (wavBlob: Blob): Promise<string | undefined> => {
    const ticket = await getOpenAudioUploadUrl(inviteId, chatId, {
      phone,
      externalDoctorId,
      fileExt: 'wav',
    });
    await uploadAudioToCosViaProxy(ticket.uploadUrl, ticket.mimeType || 'audio/wav', wavBlob);
    const doneRes = await completeOpenAudioUpload(inviteId, chatId, {
      phone,
      externalDoctorId,
      key: ticket.key,
    });
    if (!doneRes?.uploaded) {
      throw new Error('COS 录音文件校验未通过');
    }
    return ticket.key;
  };

  // 按住说话交互（WebAudio + 腾讯云 ASR WebSocket + WAV COS 上传）
  const beginHold = async (clientX: number, clientY: number) => {
    if (locked || busy || initializing || voicePhase === 'speaking' || voicePhase === 'waitingReply') {
      return;
    }
    stopAllTts();
    gestureStartRef.current = { x: clientX, y: clientY };
    gestureModeRef.current = 'none';
    setGesture('none');
    setSlideVisible(false);
    setAsrPartial('');

    try {
      setVoicePhase('listening');
      let wsUrl: string | undefined;
      try {
        const asrSession = await createOpenAsrSession(inviteId, chatId, {
          phone,
          externalDoctorId,
        });
        wsUrl = asrSession.wsUrl;
      } catch {
        // ASR 票据申请失败时降级仅录 WAV，再弹出确认输入
      }
      const session = await startBrowserVoiceCapture({
        wsUrl,
        onPartialText: (txt) => setAsrPartial(txt),
      });
      voiceCaptureRef.current = session;
    } catch (err) {
      voiceCaptureRef.current = null;
      setVoicePhase('idle');
      showToast(err instanceof Error ? err.message : '无法开启麦克风');
    }
  };

  const moveHold = (clientX: number, clientY: number) => {
    if (voicePhase !== 'listening' || !gestureStartRef.current) return;
    const dx = clientX - gestureStartRef.current.x;
    const dy = clientY - gestureStartRef.current.y;
    if (dy > -34) {
      setSlideVisible(false);
      gestureModeRef.current = 'none';
      setGesture('none');
      return;
    }
    setSlideVisible(true);
    const nextMode: GestureMode = dx < -24 ? 'cancel' : dx > 24 ? 'toText' : 'none';
    gestureModeRef.current = nextMode;
    setGesture(nextMode);
  };

  const endHold = async () => {
    if (voicePhase !== 'listening') return;
    const mode = gestureModeRef.current;
    setSlideVisible(false);
    gestureModeRef.current = 'none';
    setGesture('none');

    const cap = voiceCaptureRef.current;
    voiceCaptureRef.current = null;
    if (!cap) {
      setVoicePhase('idle');
      return;
    }

    if (mode === 'cancel') {
      await cap.stop(true);
      setAsrPartial('');
      setVoicePhase('idle');
      return;
    }

    setVoicePhase(mode === 'toText' ? 'recognizing' : 'waitingReply');
    const { wavBlob, text } = await cap.stop(false);
    const spokenText = (text || asrPartial).trim();
    setAsrPartial('');

    let uploadedKey: string | undefined;
    if (wavBlob) {
      try {
        uploadedKey = await uploadWavAndGetKey(wavBlob);
      } catch (err) {
        showToast(err instanceof Error ? err.message : '录音上传 COS 失败');
      }
    }

    if (!spokenText) {
      setRewriteAudioKey(uploadedKey);
      setRewriteText('');
      setRewriteVisible(true);
      setVoicePhase('idle');
      showToast('未识别到语音文字，可直接编辑或补全内容后发送');
      return;
    }

    if (mode === 'toText') {
      setRewriteBusy(true);
      try {
        const rewritten = await rewriteOpenChat(inviteId, chatId, {
          phone,
          externalDoctorId,
          content: spokenText,
        });
        setRewriteAudioKey(uploadedKey);
        setRewriteText((rewritten || spokenText).trim());
        setRewriteVisible(true);
        setVoicePhase('idle');
      } catch (err) {
        showToast(err instanceof Error ? err.message : '智能转写改写失败，已填充原文');
        setRewriteAudioKey(uploadedKey);
        setRewriteText(spokenText);
        setRewriteVisible(true);
        setVoicePhase('idle');
      } finally {
        setRewriteBusy(false);
      }
      return;
    }

    await sendUserTurn(spokenText, { audioKey: uploadedKey });
  };

  // 桌面/无麦克风联调：一键合成测试 WAV -> 获取预签名直传 COS -> rewrite 校对
  const simulateVoiceUploadTurn = async () => {
    if (busy || locked) return;
    setRewriteBusy(true);
    setVoicePhase('recognizing');
    try {
      const sampleText =
        '我们科室对于晚期肿瘤患者通常会先评估 PD-L1 表达和基因突变状态，然后再制定联合免疫治疗方案。';
      const wavBlob = createSyntheticTestWavBlob(900);
      const key = await uploadWavAndGetKey(wavBlob);
      const rewritten = await rewriteOpenChat(inviteId, chatId, {
        phone,
        externalDoctorId,
        content: sampleText,
      });
      setRewriteAudioKey(key);
      setRewriteText((rewritten || sampleText).trim());
      setRewriteVisible(true);
      setVoicePhase('idle');
      showToast('已生成测试 WAV 并完成 COS 直传 + 改写校对');
    } catch (err) {
      setVoicePhase('idle');
      showToast(err instanceof Error ? err.message : '模拟语音上传失败');
    } finally {
      setRewriteBusy(false);
      void refreshLogs();
    }
  };

  const handleConfirmEnd = async () => {
    setEnding(true);
    try {
      await doneOpenChat(inviteId, chatId, {
        phone,
        externalDoctorId,
        clientInfo: 'hcp-open-h5-demo',
      });
      setEndVisible(false);
      navigate(`/task/${encodeURIComponent(inviteId)}/dialogue/${encodeURIComponent(chatId)}`, {
        replace: true,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : '结束对话失败');
    } finally {
      setEnding(false);
      void refreshLogs();
    }
  };

  const goBackToTask = () => {
    abortCtrlRef.current?.abort();
    stopAllTts();
    navigate(`/task/${encodeURIComponent(inviteId)}`);
  };

  const phaseLabel =
    voicePhase === 'listening'
      ? asrPartial || '我在听，你说'
      : voicePhase === 'recognizing'
        ? '正在转文字…'
        : voicePhase === 'waitingReply'
          ? '稍等，让我想想'
          : voicePhase === 'speaking'
            ? '点击可打断'
            : latestAiText
              ? '按住下方按钮继续说话，或切换文字查看全文'
              : '准备就绪';

  const bgAvatar = emanBg || emanAvatar || DEFAULT_DOCTOR_AVATAR;

  return (
    <div className="h5-page" style={{ background: surface === 'voice' ? '#0f172a' : '#fff' }}>
      {surface === 'voice' ? (
        <div className="voice-root">
          <div className="voice-bg">
            <img src={bgAvatar} alt="" className="voice-bg-img" />
            <div className="voice-bg-mask" />
          </div>

          {/* 顶部导航条 */}
          <div className="voice-navbar">
            <button type="button" className="h5-icon-btn" onClick={goBackToTask} aria-label="退出">
              <X size={20} color="#fff" />
            </button>
            <div style={{ textAlign: 'center', flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 16, fontWeight: 600, color: '#fff' }}>
                {emanName || '采集助手'}
              </div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.68)' }}>
                {hasChatToken ? 'Bearer chatToken 直连' : 'S2S 签名通道'}
              </div>
            </div>
            <button
              type="button"
              className="sim-pill-btn sim-pill-btn-dark"
              onClick={() => setConsoleOpen(true)}
            >
              <Terminal size={11} />
              <span>({logs.length})</span>
            </button>
          </div>

          {/* 头像 + 场景 + 状态/字幕 */}
          <div className="voice-content">
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div className="voice-avatar-box">
                {voicePhase === 'speaking' ? (
                  <>
                    <div className="speaking-ring" />
                    <div className="speaking-ring speaking-ring-b" />
                  </>
                ) : null}

                <div
                  className={`voice-halo ${
                    voicePhase === 'waitingReply'
                      ? 'voice-halo-thinking'
                      : voicePhase === 'speaking'
                        ? 'voice-halo-speaking'
                        : ''
                  }`}
                >
                  {emanAvatar ? (
                    <img
                      src={emanAvatar}
                      alt={emanName}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        background: 'rgba(255,255,255,0.14)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 44,
                        fontWeight: 600,
                        color: '#fff',
                      }}
                    >
                      {(emanName || 'E').slice(0, 1)}
                    </div>
                  )}
                </div>

                {voicePhase === 'waitingReply' ? (
                  <div className="thinking-bubble">
                    <div
                      style={{
                        position: 'absolute',
                        top: 0,
                        right: 0,
                        width: 68,
                        height: 58,
                        borderRadius: '48% 52% 46% 54%',
                        background: '#fff',
                        transform: 'rotate(5deg)',
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 8,
                        left: 20,
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: '#fff',
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 0,
                        left: 8,
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: '#fff',
                      }}
                    />
                  </div>
                ) : null}
              </div>

              {scene ? (
                <div
                  style={{
                    marginTop: 18,
                    padding: '0 24px',
                    color: 'rgba(255,255,255,0.52)',
                    fontSize: 13,
                    textAlign: 'center',
                    lineHeight: 1.45,
                  }}
                >
                  {scene}
                </div>
              ) : null}
            </div>

            <div
              className="voice-status-box"
              onClick={() => {
                if (voicePhase === 'speaking') {
                  stopAllTts();
                  setVoicePhase('idle');
                }
              }}
            >
              {voicePhase === 'speaking' && activeSubtitle ? (
                <div className="voice-subtitle-box">
                  <div>{activeSubtitle}</div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', marginTop: 6 }}>
                    点击此处可打断语音播报
                  </div>
                </div>
              ) : (
                <>
                  {voicePhase === 'listening' ? (
                    <div className="wave-bars">
                      {Array.from({ length: 12 }).map((_, i) => (
                        <div
                          key={i}
                          className="wave-bar"
                          style={{ animationDelay: `${(i * 0.08).toFixed(2)}s` }}
                        />
                      ))}
                    </div>
                  ) : voicePhase === 'waitingReply' || voicePhase === 'recognizing' ? (
                    <div className="thinking-dots">
                      {[0, 1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="thinking-dot"
                          style={{ animationDelay: `${i * 0.28}s` }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="idle-bars">
                      {Array.from({ length: 16 }).map((_, i) => (
                        <div key={i} className="idle-bar" />
                      ))}
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: voicePhase === 'idle' ? 13 : 16,
                      fontWeight: voicePhase === 'idle' ? 400 : 600,
                      color:
                        voicePhase === 'idle' ? 'rgba(255,255,255,0.68)' : '#ffffff',
                      textAlign: 'center',
                      padding: '0 16px',
                      lineHeight: 1.45,
                    }}
                  >
                    {phaseLabel}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* 底部控制区 */}
          <div className="voice-footer">
            {slideVisible ? (
              <div
                style={{
                  position: 'absolute',
                  left: 16,
                  right: 16,
                  bottom: 136,
                  display: 'flex',
                  justifyContent: 'space-between',
                  pointerEvents: 'none',
                }}
              >
                <div
                  style={{
                    padding: '10px 24px',
                    borderRadius: 999,
                    background: gesture === 'cancel' ? '#ef4444' : 'rgba(0,0,0,0.48)',
                    color: '#fff',
                    fontSize: 13,
                  }}
                >
                  {gesture === 'cancel' ? '松手取消' : '取消'}
                </div>
                <div
                  style={{
                    padding: '10px 24px',
                    borderRadius: 999,
                    background: gesture === 'toText' ? '#fff' : 'rgba(0,0,0,0.48)',
                    color: gesture === 'toText' ? '#111827' : '#fff',
                    fontSize: 13,
                  }}
                >
                  {gesture === 'toText' ? '松手转文字' : '转文字'}
                </div>
              </div>
            ) : null}

            <div style={{ color: '#fff', fontSize: 13, marginBottom: 10 }}>
              {countdownLabel} · {msgs.length} 条消息
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <button
                type="button"
                onClick={() => {
                  stopAllTts();
                  setSurface('text');
                }}
                title="切换文字对话"
                style={roundDarkActionStyle}
              >
                <MessageSquareText size={20} color="#fff" />
              </button>
              <button
                type="button"
                onClick={() => setRequireVisible(true)}
                title="查看采集要求"
                style={roundDarkActionStyle}
              >
                <FileText size={20} color="#fff" />
              </button>
              <button
                type="button"
                disabled={busy || locked}
                onClick={() => void simulateVoiceUploadTurn()}
                title="无麦克风桌面联调：生成 16kHz 测试 WAV 并执行预签名直传 + 转写改写"
                style={{
                  ...roundDarkActionStyle,
                  width: 'auto',
                  padding: '0 14px',
                  fontSize: 12,
                  color: '#fff',
                  gap: 5,
                }}
              >
                <AudioLines size={15} color="#93c5fd" />
                <span>模拟语音WAV</span>
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
              <button
                type="button"
                disabled={busy || voicePhase === 'waitingReply'}
                onClick={() => setEndVisible(true)}
                title="挂断并保存草稿"
                style={{
                  width: 60,
                  height: 46,
                  borderRadius: 999,
                  border: 'none',
                  background: '#ef4444',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: busy || voicePhase === 'waitingReply' ? 'not-allowed' : 'pointer',
                  opacity: busy || voicePhase === 'waitingReply' ? 0.5 : 1,
                }}
              >
                <PhoneOff size={18} />
              </button>

              <button
                type="button"
                disabled={
                  locked ||
                  busy ||
                  initializing ||
                  rewriteBusy ||
                  voicePhase === 'recognizing' ||
                  voicePhase === 'waitingReply' ||
                  voicePhase === 'speaking'
                }
                className={`voice-hold-btn ${
                  voicePhase === 'listening' ? 'voice-hold-btn-pressed' : ''
                }`}
                onMouseDown={(e) => void beginHold(e.clientX, e.clientY)}
                onMouseMove={(e) => moveHold(e.clientX, e.clientY)}
                onMouseUp={() => void endHold()}
                onMouseLeave={() => {
                  if (voicePhase === 'listening') void endHold();
                }}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  if (t) void beginHold(t.clientX, t.clientY);
                }}
                onTouchMove={(e) => {
                  const t = e.touches[0];
                  if (t) moveHold(t.clientX, t.clientY);
                }}
                onTouchEnd={() => void endHold()}
              >
                <Mic size={17} />
                <span>{voicePhase === 'listening' ? '松手发送（上滑取消/转文字）' : '按住说话'}</span>
              </button>
            </div>

            <div style={{ marginTop: 12, fontSize: 11, color: 'rgba(255,255,255,0.48)' }}>
              对话由AI生成，仅供参考
            </div>
          </div>
        </div>
      ) : (
        /* 文字对话面（对齐 TextSurface） */
        <>
          <div className="h5-topbar" style={{ borderBottom: '1px solid #ebebeb' }}>
            <div className="h5-topbar-left">
              <button type="button" className="h5-icon-btn" onClick={goBackToTask} aria-label="返回">
                <ArrowLeft size={20} color="#222" />
              </button>
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: '#ededed',
                  fontSize: 11,
                  color: '#333',
                }}
              >
                {countdownLabel}
              </span>
            </div>
            <div className="h5-topbar-title">
              {busy ? '对方正在输入...' : emanName || '采集助手'}
            </div>
            <div className="h5-topbar-right">
              <button
                type="button"
                disabled={busy}
                onClick={() => setEndVisible(true)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#174cfa',
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: busy ? 'not-allowed' : 'pointer',
                }}
              >
                结束
              </button>
              <button
                type="button"
                className="sim-pill-btn"
                onClick={() => setConsoleOpen(true)}
              >
                <Terminal size={11} />
                <span>({logs.length})</span>
              </button>
            </div>
          </div>

          <div
            style={{
              height: 34,
              background: '#fafcff',
              color: '#67686f',
              fontSize: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            对话为AI情景模拟，非真实场景
          </div>

          <div className="h5-scroll" style={{ background: '#fff', padding: '12px 16px 16px' }}>
            {createTime ? (
              <div
                style={{
                  marginBottom: 12,
                  color: '#9597a0',
                  fontSize: 12,
                  textAlign: 'center',
                }}
              >
                {formatChatTime(createTime)}
              </div>
            ) : null}

            {scene ? (
              <div
                style={{
                  marginBottom: 16,
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: '#f5f6f8',
                  color: '#9597a0',
                  fontSize: 12,
                  textAlign: 'center',
                  lineHeight: 1.45,
                }}
              >
                {scene}
              </div>
            ) : null}

            {msgs.map((m) =>
              m.role === 'assistant' ? (
                <div
                  key={m.id}
                  style={{ display: 'flex', alignItems: 'flex-start', marginBottom: 16, gap: 8 }}
                >
                  {emanAvatar ? (
                    <img
                      src={emanAvatar}
                      alt={emanName}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 7,
                        objectFit: 'cover',
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 7,
                        background: '#dbeafe',
                        color: '#174cfa',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      {(emanName || 'E').slice(0, 1)}
                    </div>
                  )}
                  <div
                    style={{
                      maxWidth: 'calc(100% - 48px)',
                      padding: '11px 14px',
                      background: '#f5f6f8',
                      borderRadius: '6px 12px 12px 12px',
                      fontSize: 15,
                      lineHeight: 1.5,
                      color: '#272c47',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    <div>{m.content}</div>
                    <button
                      type="button"
                      onClick={() => void playAiTtsSequence(m.content)}
                      style={{
                        marginTop: 6,
                        border: 'none',
                        background: 'transparent',
                        color: '#174cfa',
                        fontSize: 11,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: 0,
                        cursor: 'pointer',
                      }}
                    >
                      <Volume2 size={12} /> 语音播报 (TTS)
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  key={m.id}
                  style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}
                >
                  <div
                    style={{
                      maxWidth: '78%',
                      padding: '11px 14px',
                      background: '#174cfa',
                      borderRadius: '12px 6px 12px 12px',
                      fontSize: 15,
                      lineHeight: 1.5,
                      color: '#fff',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {m.content}
                  </div>
                </div>
              ),
            )}
            <div ref={textEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!textInput.trim() || busy || locked) return;
              const val = textInput;
              setTextInput('');
              void sendUserTurn(val);
            }}
            style={{
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 14px calc(12px + env(safe-area-inset-bottom))',
              background: '#fff',
              boxShadow: '0 -1px 6px rgba(0, 0, 0, 0.05)',
            }}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => setSurface('voice')}
              title="切回语音通话面"
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                border: '1px solid #e5e7eb',
                background: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: busy ? 'not-allowed' : 'pointer',
                flexShrink: 0,
              }}
            >
              <Phone size={18} color="#374151" />
            </button>

            <input
              value={textInput}
              disabled={busy || locked}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={locked ? '对话时长已到' : busy ? '对方正在回复…' : '输入回答内容'}
              style={{
                flex: 1,
                height: 40,
                padding: '0 14px',
                borderRadius: 999,
                border: 'none',
                background: busy ? '#ececec' : '#f6f6f6',
                fontSize: 14,
                color: '#272c47',
                outline: 'none',
              }}
            />

            <button
              type="submit"
              disabled={busy || locked || !textInput.trim()}
              aria-label="发送"
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                border: 'none',
                background: !busy && !locked && textInput.trim() ? '#174cfa' : '#d1d5db',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: !busy && !locked && textInput.trim() ? 'pointer' : 'not-allowed',
                flexShrink: 0,
              }}
            >
              <Send size={15} />
            </button>
          </form>
        </>
      )}

      <RequireSheet visible={requireVisible} onClose={() => setRequireVisible(false)} task={task} />

      <RewriteConfirm
        visible={rewriteVisible}
        initialText={rewriteText}
        busy={rewriteBusy || busy}
        onConfirm={(nextText) => {
          setRewriteVisible(false);
          void sendUserTurn(nextText, { toText: true, audioKey: rewriteAudioKey });
        }}
        onCancel={() => {
          if (!rewriteBusy) setRewriteVisible(false);
        }}
      />

      <ConfirmSheet
        visible={endVisible}
        title="结束本次对话？"
        desc="结束后，本次对话将保存为草稿记录。"
        confirmText="确认结束"
        loadingText="正在结束…"
        cancelText="继续对话"
        loading={ending}
        onConfirm={() => void handleConfirmEnd()}
        onCancel={() => setEndVisible(false)}
      />
    </div>
  );
};

const roundDarkActionStyle: React.CSSProperties = {
  width: 50,
  height: 50,
  borderRadius: 999,
  border: 'none',
  background: 'rgba(0, 0, 0, 0.5)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

