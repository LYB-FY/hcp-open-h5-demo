import {
  claimOpenChannel,
  createOrResumeOpenChat,
  getOpenChannel,
  getOpenTask,
} from '@/api/openHcp';
import { ConsentModal } from '@/components/ConsentModal';
import { MobileTopBar } from '@/components/MobileTopBar';
import { DEFAULT_CONSENT_HTML, useSim } from '@/context/SimContext';
import type { HcpOpenTaskVo } from '@/types/hcp';
import { hcpCannotStartMessage, hcpCardMeta } from '@/utils/cardStatus';
import { buildIsoLocalNow, formatInviteDate } from '@/utils/format';
import { Check, ChevronRight } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

const SUGGEST_DURATION = '约15分钟';

export const TaskDetailPage: React.FC = () => {
  const { inviteId: routeInviteId, channelId: routeChannelId } = useParams();
  const navigate = useNavigate();
  const { config, snapshotId, doctorDraft, showToast, ensureDoctorSynced, refreshLogs } = useSim();

  const [inviteId, setInviteId] = useState(routeInviteId || '');
  const [task, setTask] = useState<HcpOpenTaskVo | null>(null);
  const [loading, setLoading] = useState(true);
  const [agreed, setAgreed] = useState(false);
  const [consentVisible, setConsentVisible] = useState(false);
  const [starting, setStarting] = useState(false);

  const phone = config?.doctorPhone || '';
  const externalDoctorId = config?.externalDoctorId || '';

  const loadDetail = useCallback(async () => {
    if (!phone) return;
    setLoading(true);
    try {
      if (routeInviteId) {
        const data = await getOpenTask(routeInviteId, phone, externalDoctorId);
        setInviteId(data.inviteId || routeInviteId);
        setTask(data);
        setAgreed(Boolean(data.consentAgreed));
      } else if (routeChannelId) {
        const ch = await getOpenChannel(routeChannelId, phone, externalDoctorId);
        if (ch.inviteId) {
          const data = await getOpenTask(ch.inviteId, phone, externalDoctorId);
          setInviteId(data.inviteId || ch.inviteId);
          setTask(data);
          setAgreed(Boolean(data.consentAgreed));
        } else {
          setInviteId('');
          setTask(ch);
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载任务详情失败');
    } finally {
      setLoading(false);
      void refreshLogs();
    }
  }, [phone, externalDoctorId, routeInviteId, routeChannelId, showToast, refreshLogs]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const isClaimMode = Boolean(routeChannelId && !inviteId);

  const handleClaim = async () => {
    if (!routeChannelId || !task || starting) return;
    if (hcpCardMeta(task).status !== 'doing') {
      showToast(hcpCannotStartMessage(task));
      return;
    }
    setStarting(true);
    try {
      const claimRes = await claimOpenChannel(routeChannelId, {
        phone,
        externalDoctorId,
        name: doctorDraft.name || '示例医生',
      });
      const nextInviteId = claimRes.inviteId;
      if (!nextInviteId) throw new Error('领取成功但未返回 inviteId');
      showToast('领取成功');
      setInviteId(nextInviteId);
      navigate(`/task/${encodeURIComponent(nextInviteId)}`, { replace: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : '领取失败');
    } finally {
      setStarting(false);
      void refreshLogs();
    }
  };

  const handleStart = async () => {
    if (!task || !inviteId || starting) return;
    if (hcpCardMeta(task).status !== 'doing') {
      showToast(hcpCannotStartMessage(task));
      return;
    }
    if (!agreed) {
      showToast('请先勾选知情同意协议');
      return;
    }
    setStarting(true);
    try {
      const latest = await getOpenTask(inviteId, phone, externalDoctorId);
      setTask(latest);
      if (hcpCardMeta(latest).status !== 'doing') {
        showToast(hcpCannotStartMessage(latest));
        return;
      }

      // 确保已建档快照存在
      const activeSnapshotId =
        snapshotId ||
        (await ensureDoctorSynced({
          channelId: latest.channelId,
          inviteId,
          includeConsent: true,
        }));

      const bizId = `h5_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const chatRes = await createOrResumeOpenChat(inviteId, {
        phone,
        externalDoctorId,
        externalBizId: bizId,
        snapshotId: activeSnapshotId || undefined,
        forceNew: true,
        clientInfo: 'hcp-open-h5-demo',
        consent: {
          consentHtml: doctorDraft.consentHtml || DEFAULT_CONSENT_HTML,
          consentTime: buildIsoLocalNow(),
          consentFileName: doctorDraft.consentFileName || '三方对接知情同意书_v1.html',
          externalVersion: doctorDraft.externalVersion || 'ext-v1.0',
        },
      });
      if (!chatRes?.chatId) throw new Error('未返回对话 ID');
      navigate(`/task/${encodeURIComponent(inviteId)}/chat/${encodeURIComponent(chatRes.chatId)}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '开始对话失败');
    } finally {
      setStarting(false);
      void refreshLogs();
    }
  };

  const title = task?.projectName || task?.channelName || '任务详情';
  const statusMeta = hcpCardMeta(task || {});
  const canStart = Boolean(task) && statusMeta.status === 'doing';
  const collectorName = task?.collectEmanName || '采集人';
  const collectorRole = task?.collectEmanOccupation || 'AI采集人';
  const tagClass =
    statusMeta.tone === 'doing'
      ? 'tag-doing'
      : statusMeta.tone === 'finished'
        ? 'tag-finished'
        : statusMeta.tone === 'invalid'
          ? 'tag-invalid'
          : 'tag-removed';

  return (
    <div className="h5-page">
      <MobileTopBar title="任务详情" onBack={() => navigate('/tasks')} />

      {loading ? <div className="h5-hint">加载中…</div> : null}

      {!loading && task ? (
        <>
          <div className="h5-scroll" style={{ padding: '4px 12px 18px' }}>
            <div style={{ padding: '10px 4px 4px' }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#0f172a', lineHeight: 1.35 }}>
                {title}
              </div>
              {!isClaimMode ? (
                <div className={`h5-tag ${tagClass}`} style={{ marginTop: 8 }}>
                  {statusMeta.label}
                </div>
              ) : null}
            </div>

            <div className="h5-card">
              <div style={{ fontSize: 15, fontWeight: 600, color: '#111827', lineHeight: 1.4 }}>
                采集要求
              </div>
              <div
                style={{
                  marginTop: 8,
                  fontSize: 14,
                  color: '#4b5563',
                  lineHeight: 1.65,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {task.collectRequire || task.boostGoal || '暂无采集要求'}
              </div>
              <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                {task.collectEmanAvatar ? (
                  <img
                    src={task.collectEmanAvatar}
                    alt={collectorName}
                    style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover' }}
                  />
                ) : (
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: '#dbeafe',
                      color: '#174cfa',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 15,
                      fontWeight: 600,
                      flexShrink: 0,
                    }}
                  >
                    {collectorName.slice(0, 1)}
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#111827', lineHeight: 1.3 }}>
                    {collectorName}
                  </div>
                  <div style={{ marginTop: 2, fontSize: 12, color: '#9ca3af', lineHeight: 1.3 }}>
                    {collectorRole}
                  </div>
                </div>
              </div>
            </div>

            {!isClaimMode ? (
              <div
                className="h5-card"
                onClick={() => navigate(`/task/${encodeURIComponent(inviteId)}/history`)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: 14, color: '#6b7280' }}>对话记录</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                  <span style={{ fontSize: 14, color: '#111827' }}>{task.chatCount ?? 0} 条</span>
                  <ChevronRight size={15} color="#111827" />
                </div>
              </div>
            ) : null}

            <div className="h5-card">
              <div style={infoRowStyle}>
                <span style={{ fontSize: 14, color: '#6b7280' }}>建议对话时长</span>
                <span style={{ fontSize: 14, color: '#111827' }}>{SUGGEST_DURATION}</span>
              </div>
              <div style={infoRowStyle}>
                <span style={{ fontSize: 14, color: '#6b7280' }}>发起方</span>
                <span style={{ fontSize: 14, color: '#111827' }}>{task.orgName || '—'}</span>
              </div>
              <div style={{ ...infoRowStyle, borderBottom: 'none', paddingBottom: 0 }}>
                <span style={{ fontSize: 14, color: '#6b7280' }}>发起时间</span>
                <span style={{ fontSize: 14, color: '#111827' }}>
                  {formatInviteDate(task.inviteTime)}
                </span>
              </div>
            </div>
          </div>

          <div className="h5-footer-dock">
            <button
              type="button"
              disabled={!canStart || starting}
              className={`h5-cta ${!canStart || starting ? 'h5-cta-disabled' : ''}`}
              onClick={() => {
                if (isClaimMode) void handleClaim();
                else void handleStart();
              }}
            >
              {!canStart
                ? statusMeta.label
                : isClaimMode
                  ? starting
                    ? '领取中…'
                    : '领取任务'
                  : starting
                    ? '创建中…'
                    : '开始对话'}
            </button>

            {!isClaimMode ? (
              <div
                style={{
                  marginTop: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <button
                  type="button"
                  onClick={() => setAgreed((v) => !v)}
                  aria-label="同意知情同意协议"
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    border: agreed ? '1.5px solid #174cfa' : '1.5px solid #d1d5db',
                    background: agreed ? '#174cfa' : '#fff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                    cursor: 'pointer',
                  }}
                >
                  {agreed ? <Check size={11} color="#fff" strokeWidth={3} /> : null}
                </button>
                <span
                  style={{ fontSize: 12, color: '#6b7280', cursor: 'pointer' }}
                  onClick={() => setAgreed((v) => !v)}
                >
                  我已阅读并同意
                </span>
                <span
                  style={{ fontSize: 12, color: '#174cfa', cursor: 'pointer' }}
                  onClick={() => setConsentVisible(true)}
                >
                  《知情同意协议》
                </span>
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      <ConsentModal
        visible={consentVisible}
        html={doctorDraft.consentHtml || DEFAULT_CONSENT_HTML}
        fileName={doctorDraft.consentFileName}
        onClose={() => setConsentVisible(false)}
        onConfirm={() => {
          setAgreed(true);
          setConsentVisible(false);
        }}
      />
    </div>
  );
};

const infoRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  padding: '10px 0',
  borderBottom: '1px solid #f3f4f6',
};

