import { clearSimLogs, getSnapshotStatus } from '@/api/openHcp';
import { useSim } from '@/context/SimContext';
import {
  Activity,
  CheckCircle2,
  QrCode,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

type ApiConsolePanelProps = {
  mode: 'sidebar' | 'drawer';
  onClose?: () => void;
};

export const ApiConsolePanel: React.FC<ApiConsolePanelProps> = ({ mode, onClose }) => {
  const navigate = useNavigate();
  const {
    config,
    logs,
    snapshotId,
    mediaStatus,
    doctorDraft,
    setDoctorDraft,
    consoleTab,
    setConsoleTab,
    showToast,
    saveConfig,
    refreshLogs,
    ensureDoctorSynced,
  } = useSim();

  const [baseUrl, setBaseUrl] = useState('');
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [doctorPhone, setDoctorPhone] = useState('');
  const [externalDoctorId, setExternalDoctorId] = useState('');
  const [defaultChannelId, setDefaultChannelId] = useState('');
  const [defaultInviteId, setDefaultInviteId] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const [syncBusy, setSyncBusy] = useState(false);
  const [snapshotDetail, setSnapshotDetail] = useState<string>('');
  const [jumpChannelId, setJumpChannelId] = useState('');

  useEffect(() => {
    if (!config) return;
    setBaseUrl(config.baseUrl || '');
    setAppId(config.appId || '');
    setDoctorPhone(config.doctorPhone || '');
    setExternalDoctorId(config.externalDoctorId || '');
    setDefaultChannelId(config.defaultChannelId || '');
    setDefaultInviteId(config.defaultInviteId || '');
    setJumpChannelId((prev) => prev || config.defaultChannelId || '');
  }, [config]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await saveConfig({
        baseUrl,
        appId,
        appSecret: appSecret.trim() || undefined,
        doctorPhone,
        externalDoctorId,
        defaultChannelId,
        defaultInviteId,
      });
      setAppSecret('');
      showToast('配置已更新（AppSecret 仅保存在 BFF 内存）');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSyncProfile = async (includeConsent: boolean) => {
    setSyncBusy(true);
    try {
      const nextSnapshotId = await ensureDoctorSynced({
        channelId: defaultChannelId || undefined,
        inviteId: defaultInviteId || undefined,
        includeConsent,
      });
      if (nextSnapshotId && config?.doctorPhone) {
        const statusVo = await getSnapshotStatus(
          nextSnapshotId,
          doctorPhone || config.doctorPhone,
          externalDoctorId || config.externalDoctorId,
        );
        setSnapshotDetail(JSON.stringify(statusVo, null, 2));
      }
      showToast(`医生资料已同步，snapshotId=${nextSnapshotId}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '同步医生资料失败');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleOpenChannel = () => {
    const cid = jumpChannelId.trim();
    if (!cid) {
      showToast('请输入 channelId');
      return;
    }
    onClose?.();
    navigate(`/channel/${encodeURIComponent(cid)}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      {/* Header */}
      <div
        style={{
          padding: '12px 14px',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#f8fafc',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={17} color="#174cfa" />
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>
              第三方 Open API 对接控制台
            </div>
            <div style={{ fontSize: 11, color: '#64748b' }}>
              AppId: {config?.appId || '未配置'} · 医生: {config?.doctorPhone || '未配置'}
            </div>
          </div>
        </div>
        {mode === 'drawer' && onClose ? (
          <button
            type="button"
            className="h5-icon-btn"
            onClick={onClose}
            aria-label="关闭控制台"
          >
            <X size={18} />
          </button>
        ) : null}
      </div>

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 6,
          padding: '8px 12px',
          borderBottom: '1px solid #e2e8f0',
          background: '#fff',
        }}
      >
        {[
          { key: 'logs' as const, label: `API 流水 (${logs.length})`, icon: Activity },
          { key: 'sync' as const, label: '建档与协议', icon: UserCheck },
          { key: 'config' as const, label: '凭证与通道', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = consoleTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setConsoleTab(item.key)}
              style={{
                flex: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                padding: '7px 8px',
                borderRadius: 8,
                border: 'none',
                fontSize: 12,
                fontWeight: active ? 600 : 500,
                background: active ? '#dbeafe' : '#f1f5f9',
                color: active ? '#174cfa' : '#475569',
                cursor: 'pointer',
              }}
            >
              <Icon size={13} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="h5-scroll" style={{ padding: 12, fontSize: 12 }}>
        {consoleTab === 'logs' ? (
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 8,
              }}
            >
              <span style={{ color: '#64748b', fontSize: 11 }}>
                展示 BFF S2S HMAC-SHA256 签名与 H5 Bearer chatToken 真实请求流水
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => void refreshLogs()}
                  className="sim-pill-btn"
                >
                  <RefreshCw size={11} /> 刷新
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void clearSimLogs().then(() => refreshLogs());
                  }}
                  className="sim-pill-btn"
                  style={{ color: '#64748b', borderColor: '#e2e8f0', background: '#f8fafc' }}
                >
                  <Trash2 size={11} /> 清空
                </button>
              </div>
            </div>

            {logs.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#94a3b8', padding: '32px 12px' }}>
                暂无接口请求流水，操作左侧 H5 页面即可实时观测 Open API 签名与响应。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {logs.map((item) => {
                  const ok = item.status >= 200 && item.status < 300 && (item.code === 200 || item.code === 0);
                  const modeBg =
                    item.authMode === 'S2S-HMAC'
                      ? '#eef2ff'
                      : item.authMode === 'ChatToken-Bearer'
                        ? '#ecfdf5'
                        : '#fff7ed';
                  const modeColor =
                    item.authMode === 'S2S-HMAC'
                      ? '#4338ca'
                      : item.authMode === 'ChatToken-Bearer'
                        ? '#047857'
                        : '#c2410c';
                  return (
                    <div
                      key={item.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: 10,
                        padding: '8px 10px',
                        background: '#f8fafc',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                          <span
                            style={{
                              padding: '1px 6px',
                              borderRadius: 4,
                              fontSize: 10,
                              fontWeight: 600,
                              background: modeBg,
                              color: modeColor,
                              flexShrink: 0,
                            }}
                          >
                            {item.authMode}
                          </span>
                          <span style={{ fontWeight: 700, color: '#0f172a', fontSize: 11 }}>
                            {item.method}
                          </span>
                          <span
                            style={{
                              color: '#334155',
                              fontFamily: 'ui-monospace, monospace',
                              fontSize: 11,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={item.canonicalUri}
                          >
                            {item.upstreamPath}
                          </span>
                        </div>
                        <span
                          style={{
                            flexShrink: 0,
                            fontSize: 11,
                            fontWeight: 600,
                            color: ok ? '#16a34a' : '#dc2626',
                          }}
                        >
                          {item.code || item.status} · {item.latencyMs}ms
                        </span>
                      </div>
                      <div
                        style={{
                          marginTop: 4,
                          fontSize: 10,
                          color: '#64748b',
                          fontFamily: 'ui-monospace, monospace',
                          wordBreak: 'break-all',
                        }}
                      >
                        URI: {item.canonicalUri} | Sig: {item.signaturePreview}
                      </div>
                      {item.msg ? (
                        <div
                          style={{
                            marginTop: 4,
                            fontSize: 11,
                            color: ok ? '#475569' : '#dc2626',
                            wordBreak: 'break-word',
                          }}
                        >
                          {item.msg}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {consoleTab === 'sync' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                padding: 10,
                borderRadius: 10,
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                color: '#1e40af',
                fontSize: 11,
                lineHeight: 1.5,
              }}
            >
              <div>
                <strong>Stage 0 · 医生身份与知情协议同步</strong>
              </div>
              <div>
                当前快照：{snapshotId || '尚未手动触发'}（媒体状态：{mediaStatus}）
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label style={labelStyle}>
                <span>医生姓名 *</span>
                <input
                  style={inputStyle}
                  value={doctorDraft.name}
                  onChange={(e) => setDoctorDraft((p) => ({ ...p, name: e.target.value }))}
                />
              </label>
              <label style={labelStyle}>
                <span>职称</span>
                <input
                  style={inputStyle}
                  value={doctorDraft.titleName}
                  onChange={(e) => setDoctorDraft((p) => ({ ...p, titleName: e.target.value }))}
                />
              </label>
              <label style={labelStyle}>
                <span>执业医院</span>
                <input
                  style={inputStyle}
                  value={doctorDraft.hospitalName}
                  onChange={(e) => setDoctorDraft((p) => ({ ...p, hospitalName: e.target.value }))}
                />
              </label>
              <label style={labelStyle}>
                <span>科室</span>
                <input
                  style={inputStyle}
                  value={doctorDraft.departmentName}
                  onChange={(e) => setDoctorDraft((p) => ({ ...p, departmentName: e.target.value }))}
                />
              </label>
            </div>

            <label style={labelStyle}>
              <span>外部签署协议文件名</span>
              <input
                style={inputStyle}
                value={doctorDraft.consentFileName}
                onChange={(e) => setDoctorDraft((p) => ({ ...p, consentFileName: e.target.value }))}
              />
            </label>

            <label style={labelStyle}>
              <span>外部知情同意协议 HTML（由网关 Jsoup 安全清洗后归档）</span>
              <textarea
                rows={4}
                style={{ ...inputStyle, fontFamily: 'ui-monospace, monospace', resize: 'vertical' }}
                value={doctorDraft.consentHtml}
                onChange={(e) => setDoctorDraft((p) => ({ ...p, consentHtml: e.target.value }))}
              />
            </label>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                disabled={syncBusy}
                onClick={() => void handleSyncProfile(false)}
                style={{
                  flex: 1,
                  height: 38,
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  color: '#0f172a',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {syncBusy ? '同步中…' : '仅同步档案 (#1)'}
              </button>
              <button
                type="button"
                disabled={syncBusy}
                onClick={() => void handleSyncProfile(true)}
                style={{
                  flex: 1,
                  height: 38,
                  borderRadius: 8,
                  border: 'none',
                  background: '#174cfa',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {syncBusy ? '同步中…' : '同步档案 + 协议 (#1+#2)'}
              </button>
            </div>

            {snapshotDetail ? (
              <pre
                style={{
                  margin: 0,
                  padding: 10,
                  borderRadius: 8,
                  background: '#0f172a',
                  color: '#e2e8f0',
                  fontSize: 11,
                  overflowX: 'auto',
                }}
              >
                {snapshotDetail}
              </pre>
            ) : null}
          </div>
        ) : null}

        {consoleTab === 'config' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={labelStyle}>
                <span>Open API 网关地址（HCP_OPEN_BASE_URL）</span>
                <input
                  style={inputStyle}
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://ybcms.ecaiabc.com/prod-api"
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <label style={labelStyle}>
                  <span>AppId</span>
                  <input
                    style={inputStyle}
                    value={appId}
                    onChange={(e) => setAppId(e.target.value)}
                    placeholder="ext_..."
                  />
                </label>
                <label style={labelStyle}>
                  <span>
                    AppSecret {config?.secretConfigured ? `(${config.appSecretMask})` : '(未配置)'}
                  </span>
                  <input
                    type="password"
                    style={inputStyle}
                    value={appSecret}
                    onChange={(e) => setAppSecret(e.target.value)}
                    placeholder="留空则保持当前服务端密钥"
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <label style={labelStyle}>
                  <span>当前模拟医生手机号</span>
                  <input
                    style={inputStyle}
                    value={doctorPhone}
                    onChange={(e) => setDoctorPhone(e.target.value)}
                    placeholder="17738177407"
                  />
                </label>
                <label style={labelStyle}>
                  <span>externalDoctorId</span>
                  <input
                    style={inputStyle}
                    value={externalDoctorId}
                    onChange={(e) => setExternalDoctorId(e.target.value)}
                    placeholder="ext_doc_..."
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <label style={labelStyle}>
                  <span>默认采集通道 ID (channelId)</span>
                  <input
                    style={inputStyle}
                    value={defaultChannelId}
                    onChange={(e) => setDefaultChannelId(e.target.value)}
                  />
                </label>
                <label style={labelStyle}>
                  <span>默认任务 ID (inviteId)</span>
                  <input
                    style={inputStyle}
                    value={defaultInviteId}
                    onChange={(e) => setDefaultInviteId(e.target.value)}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={savingConfig}
                style={{
                  marginTop: 4,
                  height: 38,
                  borderRadius: 8,
                  border: 'none',
                  background: '#174cfa',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <CheckCircle2 size={14} />
                <span>{savingConfig ? '保存中…' : '更新 BFF 运行时配置'}</span>
              </button>
            </form>

            <div
              style={{
                borderTop: '1px solid #e2e8f0',
                paddingTop: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ fontWeight: 600, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                <QrCode size={14} color="#174cfa" />
                <span>模拟扫码进入渠道详情（/channels/{'{channelId}'}）</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  style={{ ...inputStyle, flex: 1 }}
                  value={jumpChannelId}
                  onChange={(e) => setJumpChannelId(e.target.value)}
                  placeholder="输入 channelId"
                />
                <button
                  type="button"
                  onClick={handleOpenChannel}
                  style={{
                    padding: '0 14px',
                    height: 34,
                    borderRadius: 8,
                    border: 'none',
                    background: '#0f172a',
                    color: '#fff',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  打开通道
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

const labelStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  fontSize: 11,
  color: '#475569',
  fontWeight: 500,
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 34,
  padding: '6px 9px',
  borderRadius: 8,
  border: '1px solid #cbd5e1',
  fontSize: 12,
  color: '#0f172a',
  background: '#fff',
  outline: 'none',
};

