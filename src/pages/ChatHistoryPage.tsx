import { getOpenTask, listOpenChats } from '@/api/openHcp';
import { MobileTopBar } from '@/components/MobileTopBar';
import { useSim } from '@/context/SimContext';
import type { HcpOpenRecordVo, HcpOpenTaskVo } from '@/types/hcp';
import {
  DIALOGUE_STATUS_META,
  TAB_STATUSES,
  toDialogueStatus,
  type DialogueTab,
} from '@/utils/dialogueStatus';
import { formatRecordTime } from '@/utils/format';
import { ChevronRight } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

const TABS: Array<{ key: DialogueTab; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'todo', label: '待处理' },
  { key: 'auditing', label: '审核中' },
  { key: 'done', label: '已完成' },
];

const SCREEN_POLL_MS = 3000;

export const ChatHistoryPage: React.FC = () => {
  const { inviteId = '' } = useParams();
  const navigate = useNavigate();
  const { config, showToast, refreshLogs } = useSim();
  const [tab, setTab] = useState<DialogueTab>('all');
  const [task, setTask] = useState<HcpOpenTaskVo | null>(null);
  const [records, setRecords] = useState<HcpOpenRecordVo[]>([]);
  const [loading, setLoading] = useState(true);
  const pollTimerRef = useRef<number | undefined>(undefined);

  const phone = config?.doctorPhone || '';
  const externalDoctorId = config?.externalDoctorId || '';

  const loadList = useCallback(async () => {
    if (!inviteId || !phone) return;
    try {
      const [taskData, recordData] = await Promise.all([
        getOpenTask(inviteId, phone, externalDoctorId),
        listOpenChats(inviteId, phone, externalDoctorId),
      ]);
      setTask(taskData);
      setRecords(recordData || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载对话记录失败');
    } finally {
      setLoading(false);
      void refreshLogs();
    }
  }, [inviteId, phone, externalDoctorId, showToast, refreshLogs]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = undefined;
    }
    const hasScreening = records.some((r) => toDialogueStatus(r.status) === 'screening');
    if (hasScreening) {
      pollTimerRef.current = window.setTimeout(() => {
        void loadList();
      }, SCREEN_POLL_MS);
    }
    return () => {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, [records, loadList]);

  const filtered = useMemo(() => {
    if (tab === 'all') return records;
    const allowed = TAB_STATUSES[tab];
    return records.filter((r) => allowed.includes(toDialogueStatus(r.status)));
  }, [records, tab]);

  const title = task?.collectEmanName || task?.projectName || task?.channelName || '采集人';
  const avatar = task?.collectEmanAvatar || '';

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

  return (
    <div className="h5-page">
      <MobileTopBar
        title="对话记录"
        onBack={() => navigate(`/task/${encodeURIComponent(inviteId)}`)}
      />

      <div className="h5-tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`h5-tab ${tab === t.key ? 'h5-tab-active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="h5-scroll" style={{ padding: '4px 12px 24px' }}>
        {loading ? <div className="h5-hint">加载中…</div> : null}
        {!loading && filtered.length === 0 ? <div className="h5-hint">暂无对话记录</div> : null}
        {!loading &&
          filtered.map((item) => {
            const st = toDialogueStatus(item.status);
            const meta = DIALOGUE_STATUS_META[st];
            return (
              <div
                key={item.recordId || item.chatId}
                className="h5-card"
                onClick={() =>
                  navigate(
                    `/task/${encodeURIComponent(inviteId)}/dialogue/${encodeURIComponent(item.chatId)}`,
                  )
                }
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  cursor: 'pointer',
                  padding: '14px 12px',
                }}
              >
                {avatar ? (
                  <img
                    src={avatar}
                    alt={title}
                    style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover' }}
                  />
                ) : (
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 10,
                      background: '#dbeafe',
                      color: '#174cfa',
                      fontSize: 17,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {title.slice(0, 1)}
                  </div>
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 600,
                      color: '#111827',
                      lineHeight: 1.35,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {title}
                  </div>
                  {item.createTime ? (
                    <div style={{ marginTop: 4, fontSize: 12, color: '#9ca3af', lineHeight: 1.4 }}>
                      {formatRecordTime(item.createTime)}
                    </div>
                  ) : null}
                  <div className={`h5-tag ${toneClass(meta.tone)}`} style={{ marginTop: 6 }}>
                    {meta.label}
                  </div>
                </div>

                <ChevronRight size={18} color="#d1d5db" style={{ flexShrink: 0 }} />
              </div>
            );
          })}
      </div>
    </div>
  );
};

