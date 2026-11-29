import {
  fetchSimConfig,
  fetchSimLogs,
  getSnapshotStatus,
  syncDoctorProfile,
  updateSimConfig,
} from '@/api/openHcp';
import type { SimApiLog, SimPublicConfig } from '@/types/hcp';
import { buildIsoLocalNow } from '@/utils/format';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export const DEFAULT_DOCTOR_AVATAR =
  'https://assets.ecaisys.com/2026/11/13/FYVPDYSWG0/7/78c18865b36e13452100d3d8e30ea67e.png';

export const DEFAULT_CONSENT_HTML = `<h3>专项采集知情同意协议（第三方对接示例）</h3>
<p>尊敬的医生：您正在参与由第三方平台对接元医（语贝）HCP 专项采集开放网关发起的病例与诊疗经验访谈采集。</p>
<ul>
  <li>1. 对话过程与语音内容将经脱敏与质量初筛后，用于医学沟通与临床经验研究分析。</li>
  <li>2. 您的身份信息仅通过脱敏档案快照用于匹配采集任务，不会向无关方展示原始敏感信息。</li>
  <li>3. 点击「同意并开始」即代表您已阅读、理解并签署本知情同意协议。</li>
</ul>`;

export type DoctorDraftProfile = {
  name: string;
  careerTypeName: string;
  hospitalName: string;
  hospitalLevel: string;
  region: string;
  departmentName: string;
  titleName: string;
  authStatus: string;
  consentHtml: string;
  consentFileName: string;
  externalVersion: string;
};

type SimContextValue = {
  config: SimPublicConfig | null;
  configLoading: boolean;
  logs: SimApiLog[];
  snapshotId: string;
  mediaStatus: string;
  doctorDraft: DoctorDraftProfile;
  setDoctorDraft: React.Dispatch<React.SetStateAction<DoctorDraftProfile>>;
  consoleOpen: boolean;
  setConsoleOpen: (open: boolean) => void;
  consoleTab: 'logs' | 'sync' | 'config';
  setConsoleTab: (tab: 'logs' | 'sync' | 'config') => void;
  toastMessage: string | null;
  showToast: (msg: string, durationMs?: number) => void;
  refreshConfig: () => Promise<SimPublicConfig | null>;
  saveConfig: (patch: {
    baseUrl?: string;
    appId?: string;
    appSecret?: string;
    doctorPhone?: string;
    externalDoctorId?: string;
    defaultChannelId?: string;
    defaultInviteId?: string;
  }) => Promise<SimPublicConfig>;
  refreshLogs: () => Promise<void>;
  ensureDoctorSynced: (opts?: { channelId?: string; inviteId?: string; includeConsent?: boolean }) => Promise<string>;
};

const DRAFT_STORAGE_KEY = 'hcp_open_h5_doctor_draft_v1';
const SNAPSHOT_STORAGE_KEY = 'hcp_open_h5_snapshot_id_v1';

const INITIAL_DRAFT: DoctorDraftProfile = {
  name: '张华',
  careerTypeName: '执业医师',
  hospitalName: '华西示范医院',
  hospitalLevel: '三甲',
  region: '四川省成都市',
  departmentName: '肿瘤内科',
  titleName: '主任医师',
  authStatus: 'APPROVED',
  consentHtml: DEFAULT_CONSENT_HTML,
  consentFileName: '三方对接知情同意书_v1.html',
  externalVersion: 'ext-v1.0',
};

function readInitialDraft(): DoctorDraftProfile {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    return raw ? { ...INITIAL_DRAFT, ...(JSON.parse(raw) as Partial<DoctorDraftProfile>) } : INITIAL_DRAFT;
  } catch {
    return INITIAL_DRAFT;
  }
}

const SimContext = createContext<SimContextValue | null>(null);

export const SimProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<SimPublicConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [logs, setLogs] = useState<SimApiLog[]>([]);
  const [snapshotId, setSnapshotId] = useState<string>(() => {
    try {
      return localStorage.getItem(SNAPSHOT_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [mediaStatus, setMediaStatus] = useState('NONE');
  const [doctorDraft, setDoctorDraft] = useState<DoctorDraftProfile>(readInitialDraft);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleTab, setConsoleTab] = useState<'logs' | 'sync' | 'config'>('logs');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(doctorDraft));
    } catch {
      // ignore
    }
  }, [doctorDraft]);

  const showToast = useCallback((msg: string, durationMs = 2400) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, durationMs);
  }, []);

  const refreshLogs = useCallback(async () => {
    try {
      const nextLogs = await fetchSimLogs();
      setLogs(nextLogs || []);
    } catch {
      // ignore
    }
  }, []);

  const refreshConfig = useCallback(async () => {
    setConfigLoading(true);
    try {
      const data = await fetchSimConfig();
      setConfig(data);
      return data;
    } catch (e) {
      showToast(e instanceof Error ? e.message : '读取 BFF 配置失败');
      return null;
    } finally {
      setConfigLoading(false);
    }
  }, [showToast]);

  const saveConfig = useCallback(
    async (patch: {
      baseUrl?: string;
      appId?: string;
      appSecret?: string;
      doctorPhone?: string;
      externalDoctorId?: string;
      defaultChannelId?: string;
      defaultInviteId?: string;
    }) => {
      const data = await updateSimConfig(patch);
      setConfig(data);
      void refreshLogs();
      return data;
    },
    [refreshLogs],
  );

  useEffect(() => {
    void refreshConfig();
    void refreshLogs();
    const id = window.setInterval(() => {
      void refreshLogs();
    }, 2500);
    return () => window.clearInterval(id);
  }, [refreshConfig, refreshLogs]);

  const ensureDoctorSynced = useCallback(
    async (opts?: { channelId?: string; inviteId?: string; includeConsent?: boolean }) => {
      const cfg = config || (await refreshConfig());
      if (!cfg?.doctorPhone || !cfg?.externalDoctorId) {
        throw new Error('请先在对接控制台配置医生手机号与 externalDoctorId');
      }
      const res = await syncDoctorProfile({
        externalDoctorId: cfg.externalDoctorId,
        phone: cfg.doctorPhone,
        channelId: opts?.channelId || undefined,
        inviteId: opts?.inviteId || undefined,
        doctorProfile: {
          name: doctorDraft.name || '示例医生',
          careerTypeName: doctorDraft.careerTypeName || undefined,
          hospitalName: doctorDraft.hospitalName || undefined,
          hospitalLevel: doctorDraft.hospitalLevel || undefined,
          region: doctorDraft.region || undefined,
          departmentName: doctorDraft.departmentName || undefined,
          titleName: doctorDraft.titleName || undefined,
          authStatus: doctorDraft.authStatus || 'APPROVED',
        },
        consent:
          opts?.includeConsent && (opts.channelId || opts.inviteId)
            ? {
                consentHtml: doctorDraft.consentHtml || DEFAULT_CONSENT_HTML,
                consentTime: buildIsoLocalNow(),
                consentFileName: doctorDraft.consentFileName || '三方对接知情同意书.html',
                externalVersion: doctorDraft.externalVersion || 'ext-v1',
              }
            : undefined,
      });
      setSnapshotId(res.snapshotId);
      setMediaStatus(res.mediaStatus);
      try {
        localStorage.setItem(SNAPSHOT_STORAGE_KEY, res.snapshotId);
      } catch {
        // ignore
      }
      if (res.pendingCount > 0) {
        void getSnapshotStatus(res.snapshotId, cfg.doctorPhone, cfg.externalDoctorId).then((st) =>
          setMediaStatus(st.mediaStatus),
        );
      }
      void refreshLogs();
      return res.snapshotId;
    },
    [config, doctorDraft, refreshConfig, refreshLogs],
  );

  return (
    <SimContext.Provider
      value={{
        config,
        configLoading,
        logs,
        snapshotId,
        mediaStatus,
        doctorDraft,
        setDoctorDraft,
        consoleOpen,
        setConsoleOpen,
        consoleTab,
        setConsoleTab,
        toastMessage,
        showToast,
        refreshConfig,
        saveConfig,
        refreshLogs,
        ensureDoctorSynced,
      }}
    >
      {children}
    </SimContext.Provider>
  );
};

export function useSim() {
  const ctx = useContext(SimContext);
  if (!ctx) throw new Error('useSim must be used within SimProvider');
  return ctx;
}

