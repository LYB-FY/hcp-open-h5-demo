export type SimPublicConfig = {
  baseUrl: string;
  appId: string;
  secretConfigured: boolean;
  appSecretMask: string;
  doctorPhone: string;
  externalDoctorId: string;
  defaultChannelId: string;
  defaultInviteId: string;
};

export type SimApiLog = {
  id: string;
  time: string;
  authMode: 'S2S-HMAC' | 'ChatToken-Bearer' | 'COS-Presigned';
  method: string;
  upstreamPath: string;
  canonicalUri: string;
  signaturePreview: string;
  status: number;
  latencyMs: number;
  code: number;
  msg: string;
  isSse: boolean;
};

export type ApiResponse<T = unknown> = {
  code: number;
  msg?: string;
  data: T;
};

export type HcpDoctorProfilePayload = {
  name: string;
  careerTypeName?: string;
  hospitalName?: string;
  hospitalLevel?: string;
  region?: string;
  departmentName?: string;
  titleName?: string;
  authStatus?: string;
  authImageUrls?: string[];
  idCardFrontUrl?: string;
  idCardBackUrl?: string;
};

export type HcpConsentPayload = {
  consentHtml: string;
  consentTime: string;
  consentFileName: string;
  externalVersion?: string;
};

export type HcpOpenSyncProfileBo = {
  externalDoctorId: string;
  phone: string;
  channelId?: number | string;
  inviteId?: number | string;
  doctorProfile: HcpDoctorProfilePayload;
  consent?: HcpConsentPayload;
};

export type HcpOpenSyncProfileVo = {
  snapshotId: string;
  mediaStatus: string;
  reuseCount: number;
  pendingCount: number;
};

export type HcpOpenSnapshotStatusVo = {
  snapshotId: string;
  mediaStatus: string;
  items: Array<{
    imageType: string;
    originUrl: string;
    downloadStatus: string;
    errorMsg?: string | null;
  }>;
};

export type HcpOpenTaskVo = {
  inviteId?: string;
  channelId?: string;
  channelName?: string;
  projectId?: string;
  projectName?: string;
  orgName?: string;
  projectStatus?: string;
  channelStatus?: string;
  inviteStatus?: string;
  collectEmanName?: string;
  collectEmanAvatar?: string;
  collectEmanOccupation?: string;
  boostGoal?: string;
  collectRequire?: string;
  deadline?: string;
  validDataLimit?: number;
  peakReached?: boolean;
  chatCount?: number;
  activeChatId?: string;
  inviteTime?: string;
  consentAgreed?: boolean;
  consentTime?: string;
  eligible?: boolean;
  blockReason?: string;
};

export type HcpOpenRecordVo = {
  recordId: string;
  chatId: string;
  status: string;
  reason?: string;
  submitTime?: string;
  createTime?: string;
  updateTime?: string;
};

export type HcpOpenCreateChatBo = {
  phone: string;
  externalDoctorId: string;
  externalBizId: string;
  snapshotId?: number | string;
  existingChatId?: number | string;
  forceNew?: boolean;
  clientInfo?: string;
  consent?: HcpConsentPayload;
};

export type HcpOpenCreateChatVo = {
  recordId: string;
  inviteId: string;
  chatId: string;
  chatToken: string;
  chatTokenExpireAt?: string;
  chat?: {
    id?: string | number;
    eman?: {
      name?: string;
      avatar?: string;
      background?: string;
      gender?: 1 | 2;
      tone?: unknown;
      setting?: {
        sceneHidden?: boolean;
      };
    };
    scene?: {
      scene?: string;
    };
    createTime?: string;
  };
};

export type HcpChatDetail = {
  id?: string | number;
  createTime?: string;
  eman?: {
    name?: string;
    avatar?: string;
    background?: string;
    gender?: 1 | 2;
    tone?: unknown;
    setting?: {
      sceneHidden?: boolean;
    };
  };
  scene?: {
    scene?: string;
  };
};

export type HcpHistoryItem = {
  id?: string | number;
  role?: string;
  content?: string;
  text?: string;
  createTime?: string;
};

export type HcpOpenVoiceSessionVo = {
  wsUrl: string;
  expiresAt?: number;
  appId?: number;
  hotwordId?: string;
  customizationId?: string;
};

export type HcpOpenAudioUploadUrlVo = {
  uploadUrl: string;
  key: string;
  mimeType: string;
  expireAt?: number;
};

export type HcpOpenDoneResult = {
  done: boolean;
  recordId: string;
  status: string;
  endTime?: string;
  screenDueTime?: string;
};

export type ChatTokenSession = {
  inviteId: string;
  chatId: string;
  chatToken: string;
  expireAt?: string;
};

