import {
  createOrResumeOpenChat,
  getOpenChatHistory,
  getOpenRecord,
  getOpenTask,
  retryOpenScreening,
  submitOpenChat,
} from '@/api/openHcp';
import { ConfirmSheet } from '@/components/ConfirmSheet';
import { MobileTopBar } from '@/components/MobileTopBar';
import { DEFAULT_CONSENT_HTML, useSim } from '@/context/SimContext';
import type { HcpOpenRecordVo, HcpOpenTaskVo } from '@/types/hcp';
import { resolveHcpCardStatus } from '@/utils/cardStatus';
import {
  DIALOGUE_STATUS_META,
  REASON_TITLE,
  toDialogueStatus,
  type DialogueStatus,
} from '@/utils/dialogueStatus';
import { buildIsoLocalNow } from '@/utils/format';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

type ViewMsg = {
  id: string;
  role: 'self' | 'peer';
  name: string;
  content: string;
};

const SCREEN_POLL_MS = 2000;

export const DialogueDetailPage: React.FC = () => {
  const { inviteId = '', chatId = '' } = useParams();
  const navigate = useNavigate();
  const { config, snapshotId, doctorDraft, showToast, ensureDoctorSynced, refreshLogs } = useSim();

  const [task, setTask] = useState<HcpOpenTaskVo | null>(null);
  const [record, setRecord] = useState<HcpOpenRecordVo | null>(null);
  const [msgs, setMsgs] = useState<ViewMsg[]>([]);
  const [loading, setLoading] = useState(true);
  const [againBusy, setAgainBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [submitVisible, setSubmitVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitDone, setSubmitDone] = useState(false);
  const pollTimerRef = useRef<number | undefined>(undefined);

  const phone = config?.doctorPhone || '';
  const externalDoctorId = config?.externalDoctorId || '';

  const doctorName = useMemo(() => {
    const n = doctorDraft.name.trim();
    return n ? `${n} · 医生` : '医生';
  }, [doctorDraft.name]);

  const loadRecordOnly = useCallback(async () => {
    if (!inviteId || !chatId || !phone) return;
    try {
      const rec = await getOpenRecord(inviteId, chatId, phone, externalDoctorId);
      setRecord(rec);
    } catch {
      // keep existing view
    } finally {
      void refreshLogs();
    }
  }, [inviteId, chatId, phone, externalDoctorId, refreshLogs]);

  const loadAll = useCallback(async () => {
    if (!inviteId || !chatId || !phone) return;
    setLoading(true);
    try {
      const [taskData, historyData, recData] = await Promise.all([
        getOpenTask(inviteId, phone, externalDoctorId),
        getOpenChatHistory(inviteId, chatId, phone, externalDoctorId).catch(() => []),
        getOpenRecord(inviteId, chatId, phone, externalDoctorId).catch(() => null),
      ]);
      setTask(taskData);
      setRecord(recData);
      const emanLabel =
        [taskData?.collectEmanName, taskData?.collectEmanOccupation].filter(Boolean).join(' · ') ||
        '采集人';
      const list: ViewMsg[] = (historyData || [])
        .map((item, idx) => {
          const isDoctor = item.role === 'user';
          return {
            id: String(item.id || `m_${idx}`),
            role: (isDoctor ? 'self' : 'peer') as ViewMsg['role'],
            name: isDoctor ? doctorName : emanLabel,
            content: item.content || item.text || '',
          };
        })
        .filter((m) => Boolean(m.content));
      setMsgs(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载对话详情失败');
    } finally {
      setLoading(false);
      void refreshLogs();
    }
  }, [inviteId, chatId, phone, externalDoctorId, doctorName, showToast, refreshLogs]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const status: DialogueStatus | null = record ? toDialogueStatus(record.status) : null;
  const meta = status ? DIALOGUE_STATUS_META[status] : null;
  const canTalk = !task || resolveHcpCardStatus(task) === 'doing';

  useEffect(() => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = undefined;
    }
    if (status === 'screening') {
      pollTimerRef.current = window.setTimeout(() => {
        void loadRecordOnly();
      }, SCREEN_POLL_MS);
    }
    return () => {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, [record, status, loadRecordOnly]);

  const handleContinue = async () => {
    if (againBusy) return;
    setAgainBusy(true);
    try {
      const snap =
        snapshotId ||
        (await ensureDoctorSynced({
          channelId: task?.channelId,
          inviteId,
          includeConsent: true,
        }));
      await createOrResumeOpenChat(inviteId, {
        phone,
        externalDoctorId,
        externalBizId: `resume_${chatId}_${Date.now()}`,
        snapshotId: snap || undefined,
        existingChatId: chatId,
        forceNew: false,
        clientInfo: 'hcp-open-h5-demo',
        consent: {
          consentHtml: doctorDraft.consentHtml || DEFAULT_CONSENT_HTML,
          consentTime: buildIsoLocalNow(),
          consentFileName: doctorDraft.consentFileName || '三方对接知情同意书_v1.html',
          externalVersion: doctorDraft.externalVersion || 'ext-v1.0',
        },
      });
      navigate(`/task/${encodeURIComponent(inviteId)}/chat/${encodeURIComponent(chatId)}`, {
        replace: true,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : '恢复对话失败');
    } finally {
      setAgainBusy(false);
      void refreshLogs();
    }
  };

  const handleAgain = async () => {
    if (againBusy) return;
    setAgainBusy(true);
    try {
      const snap =
        snapshotId ||
        (await ensureDoctorSynced({
          channelId: task?.channelId,
          inviteId,
          includeConsent: true,
        }));
      const res = await createOrResumeOpenChat(inviteId, {
        phone,
        externalDoctorId,
        externalBizId: `again_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        snapshotId: snap || undefined,
        forceNew: true,
        clientInfo: 'hcp-open-h5-demo',
        consent: {
          consentHtml: doctorDraft.consentHtml || DEFAULT_CONSENT_HTML,
          consentTime: buildIsoLocalNow(),
          consentFileName: doctorDraft.consentFileName || '三方对接知情同意书_v1.html',
          externalVersion: doctorDraft.externalVersion || 'ext-v1.0',
        },
      });
      if (!res?.chatId) throw new Error('未返回对话 ID');
      navigate(`/task/${encodeURIComponent(inviteId)}/chat/${encodeURIComponent(res.chatId)}`, {
        replace: true,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : '开启新对话失败');
    } finally {
      setAgainBusy(false);
      void refreshLogs();
    }
  };

  const handleRetryScreening = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      const nextRec = await retryOpenScreening(inviteId, chatId, { phone, externalDoctorId });
      setRecord(nextRec);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '重试初筛失败');
    } finally {
      setRetrying(false);
      void refreshLogs();
    }
  };

  const handleConfirmSubmit = async () => {
    setSubmitting(true);
    try {
      const nextRec = await submitOpenChat(inviteId, chatId, { phone, externalDoctorId });
      setRecord(nextRec);
      setSubmitDone(true);
    } catch (err) {
      setSubmitVisible(false);
      showToast(err instanceof Error ? err.message : '提交失败');
      void loadRecordOnly();
    } finally {
      setSubmitting(false);
      void refreshLogs();
    }
  };

  const goHistory = () => {
    navigate(`/task/${encodeURIComponent(inviteId)}/history`, { replace: true });
  };

  const toneClass = (tone: string) =>
    tone === 'blue'
      ? 'tone-blue'
      : tone === 'red'
        ? 'tone-red'
        : tone === 'orange'
          ? 'tone-orange'
          : tone === 'green'
            ? 'tone-green'
            : 'tone-gray';

  const taskName = task?.projectName || task?.channelName || '采集任务';
  const reasonTitle = status ? REASON_TITLE[status] : undefined;

  const renderActions = () => {
    if (!status) return null;
    if (status === 'doing') {
      if (!canTalk) {
        return (
          <button type="button" className="confirm-btn confirm-btn-secondary" onClick={goHistory}>
            返回历史对话
          </button>
        );
      }
      return (
        <button
          type="button"
          disabled={againBusy}
          className="confirm-btn confirm-btn-primary"
          onClick={() => void handleContinue()}
        >
          {againBusy ? '进入中…' : '继续对话'}
        </button>
      );
    }

    if (status === 'ai_screening_failed') {
      return (
        <button
          type="button"
          disabled={retrying}
          className="confirm-btn confirm-btn-primary"
          onClick={() => void handleRetryScreening()}
        >
          {retrying ? '请稍候…' : '重试初筛'}
        </button>
      );
    }

    if (status === 'pending_submit' && canTalk) {
      return (
        <div style={{ display: 'flex', gap: 10, width: '100%' }}>
          <button
            type="button"
            disabled={againBusy}
            className="confirm-btn confirm-btn-secondary"
            style={{ marginTop: 0, flex: 1 }}
            onClick={() => void handleAgain()}
          >
            {againBusy ? '开启中…' : '再练一次'}
          </button>
          <button
            type="button"
            className="confirm-btn confirm-btn-primary"
            style={{ flex: 1 }}
            onClick={() => {
              setSubmitDone(false);
              setSubmitVisible(true);
            }}
          >
            提交对话
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        className="confirm-btn confirm-btn-secondary"
        style={{ marginTop: 0 }}
        onClick={goHistory}
      >
        返回历史对话
      </button>
    );
  };

  return (
    <div className="h5-page">
      <MobileTopBar title="对话详情" onBack={goHistory} />

      <div
        style={{
          flexShrink: 0,
          padding: '10px 14px 6px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div style={{ fontSize: 14, color: '#64748b', lineHeight: 1.4 }}>{taskName}</div>
        {meta ? <div className={`h5-tag ${toneClass(meta.tone)}`}>{meta.label}</div> : null}
      </div>

      {status === 'screening' ? (
        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            margin: '4px 12px 0',
            padding: 12,
            background: '#eff6ff',
            borderRadius: 8,
          }}
        >
          <div
            className="spin"
            style={{
              width: 14,
              height: 14,
              border: '2px solid #bfdbfe',
              borderTopColor: '#174cfa',
              borderRadius: '50%',
              flexShrink: 0,
            }}
          />
          <span style={{ color: '#174cfa', fontSize: 13 }}>AI 正在初筛本次对话，请稍候…</span>
        </div>
      ) : null}

      {reasonTitle && record?.reason ? (
        <div
          style={{
            flexShrink: 0,
            margin: '4px 12px 0',
            padding: 12,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, color: '#ef4444', marginBottom: 4 }}>
            {reasonTitle}
          </div>
          <div style={{ fontSize: 13, color: '#7f1d1d', lineHeight: 1.6 }}>{record.reason}</div>
        </div>
      ) : null}

      <div className="h5-scroll" style={{ padding: '10px 12px 16px' }}>
        {loading ? <div className="h5-hint">加载中…</div> : null}
        {!loading && msgs.length === 0 ? <div className="h5-hint">暂无对话记录</div> : null}
        {!loading &&
          msgs.map((msg) => {
            const isSelf = msg.role === 'self';
            return (
              <div
                key={msg.id}
                style={{
                  marginBottom: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: isSelf ? 'flex-end' : 'flex-start',
                }}
              >
                <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 5 }}>{msg.name}</div>
                <div
                  style={{
                    maxWidth: '78%',
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: isSelf ? '#dbeafe' : '#ffffff',
                    border: isSelf ? 'none' : '1px solid #e5e7eb',
                    fontSize: 14,
                    color: '#111827',
                    lineHeight: 1.55,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {msg.content}
                </div>
              </div>
            );
          })}
      </div>

      {status ? <div className="h5-footer-dock">{renderActions()}</div> : null}

      <ConfirmSheet
        visible={submitVisible}
        title={submitDone ? '提交成功' : '确认提交对话？'}
        desc={
          submitDone
            ? '本次对话已成功提交，将进入后续清洗与质控审核。'
            : '提交后将进入采集记录，暂不可继续编辑。'
        }
        confirmText={submitDone ? '完成' : '确认提交'}
        loadingText="提交中…"
        cancelText={submitDone ? undefined : '取消'}
        loading={submitting}
        onConfirm={
          submitDone
            ? () => {
                setSubmitVisible(false);
                goHistory();
              }
            : () => void handleConfirmSubmit()
        }
        onCancel={() => setSubmitVisible(false)}
      />
    </div>
  );
};

