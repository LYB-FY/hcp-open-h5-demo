import { listOpenTasks } from '@/api/openHcp';
import { MobileTopBar } from '@/components/MobileTopBar';
import { DEFAULT_DOCTOR_AVATAR, useSim } from '@/context/SimContext';
import type { HcpOpenTaskVo } from '@/types/hcp';
import { hcpCardMeta, resolveHcpCardStatus } from '@/utils/cardStatus';
import { ChevronRight, QrCode, RefreshCw } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

type TaskTab = 'all' | 'doing' | 'ended';

const TABS: Array<{ key: TaskTab; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'doing', label: '进行中' },
  { key: 'ended', label: '已结束' },
];

export const TaskListPage: React.FC = () => {
  const navigate = useNavigate();
  const { config, showToast, setConsoleOpen, setConsoleTab, refreshLogs } = useSim();
  const [tab, setTab] = useState<TaskTab>('all');
  const [tasks, setTasks] = useState<HcpOpenTaskVo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadTasks = useCallback(async () => {
    if (!config?.doctorPhone) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await listOpenTasks(config.doctorPhone, config.externalDoctorId);
      setTasks(list || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '加载任务列表失败';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
      void refreshLogs();
    }
  }, [config?.doctorPhone, config?.externalDoctorId, refreshLogs]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const filtered = useMemo(() => {
    if (tab === 'all') return tasks;
    return tasks.filter((item) => {
      const st = resolveHcpCardStatus(item);
      return tab === 'doing' ? st === 'doing' : st !== 'doing';
    });
  }, [tasks, tab]);

  const openItemDetail = (item: HcpOpenTaskVo) => {
    if (item.inviteId) {
      navigate(`/task/${encodeURIComponent(item.inviteId)}`);
      return;
    }
    if (item.channelId) {
      navigate(`/channel/${encodeURIComponent(item.channelId)}`);
      return;
    }
    showToast('缺少任务或通道 ID');
  };

  return (
    <div className="h5-page">
      <MobileTopBar
        title="专项采集"
        showBack={false}
        rightSlot={
          <button
            type="button"
            className="h5-icon-btn"
            onClick={() => void loadTasks()}
            aria-label="刷新任务"
            title="刷新任务列表"
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} color="#4b5563" />
          </button>
        }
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
        {config?.defaultChannelId ? (
          <div
            className="h5-card"
            onClick={() => navigate(`/channel/${encodeURIComponent(config.defaultChannelId)}`)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              cursor: 'pointer',
              background: '#f8fafc',
              border: '1px dashed #bfdbfe',
              boxShadow: 'none',
              padding: '10px 12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <QrCode size={18} color="#174cfa" style={{ flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1e3a8a' }}>
                  模拟扫码/渠道落地页入口
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: '#64748b',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Channel ID: {config.defaultChannelId}（演示 #4 获取详情 + #5 领取任务）
                </div>
              </div>
            </div>
            <ChevronRight size={16} color="#174cfa" />
          </div>
        ) : null}

        {loading ? <div className="h5-hint">加载中…</div> : null}

        {!loading && errorMsg ? (
          <div style={{ padding: '32px 16px', textAlign: 'center' }}>
            <div style={{ color: '#c45c26', fontSize: 13, marginBottom: 12 }}>{errorMsg}</div>
            <button
              type="button"
              className="h5-cta"
              style={{ height: 38, fontSize: 14 }}
              onClick={() => {
                setConsoleTab('config');
                setConsoleOpen(true);
              }}
            >
              打开对接控制台检查配置
            </button>
          </div>
        ) : null}

        {!loading && !errorMsg && filtered.length === 0 ? (
          <div className="h5-hint">暂无专项采集任务</div>
        ) : null}

        {!loading &&
          !errorMsg &&
          filtered.map((item) => {
            const meta = hcpCardMeta(item);
            const title = item.projectName || item.channelName || '专项采集任务';
            const tagClass =
              meta.tone === 'doing'
                ? 'tag-doing'
                : meta.tone === 'finished'
                  ? 'tag-finished'
                  : meta.tone === 'invalid'
                    ? 'tag-invalid'
                    : 'tag-removed';
            return (
              <div key={item.inviteId || item.channelId} className="h5-card">
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 8,
                      overflow: 'hidden',
                      flexShrink: 0,
                      background: '#eff6ff',
                    }}
                  >
                    <img
                      src={item.collectEmanAvatar || DEFAULT_DOCTOR_AVATAR}
                      alt={item.collectEmanName || '采集人'}
                      referrerPolicy="no-referrer"
                      style={{ width: 44, height: 44, objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          flex: 1,
                          minWidth: 0,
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
                      <span className={`h5-tag ${tagClass}`}>{meta.label}</span>
                    </div>
                    <div style={{ marginTop: 4, fontSize: 12, color: '#9ca3af', lineHeight: 1.4 }}>
                      情景演练{item.orgName ? ` · ${item.orgName}` : ''}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    marginTop: 14,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 12, color: '#9ca3af' }}>约15分钟</span>
                  <button
                    type="button"
                    onClick={() => openItemDetail(item)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      padding: '7px 14px',
                      borderRadius: 999,
                      border: 'none',
                      background: '#174cfa',
                      color: '#fff',
                      fontSize: 13,
                      fontWeight: 500,
                      lineHeight: 1,
                      cursor: 'pointer',
                    }}
                  >
                    <span>查看详情</span>
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
};

