import type { HcpOpenTaskVo } from '@/types/hcp';
import React from 'react';

type RequireSheetProps = {
  visible: boolean;
  onClose: () => void;
  task?: HcpOpenTaskVo | null;
};

const Row: React.FC<{ label: string; value?: string }> = ({ label, value }) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 4,
      padding: '10px 0',
      borderBottom: '1px solid #f0f0f0',
    }}
  >
    <div style={{ fontSize: 12, color: '#999' }}>{label}</div>
    <div
      style={{
        fontSize: 14,
        color: '#222',
        lineHeight: 1.5,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      }}
    >
      {value?.trim() || '—'}
    </div>
  </div>
);

/** 对齐 hygeia-dpcm-mini RequireSheet */
export const RequireSheet: React.FC<RequireSheetProps> = ({ visible, onClose, task }) => {
  if (!visible) return null;
  const eman =
    [task?.collectEmanName, task?.collectEmanOccupation].filter(Boolean).join(' · ') || '—';

  return (
    <div className="h5-sheet-mask" onClick={onClose}>
      <div
        className="h5-sheet-panel"
        style={{ padding: '16px 16px 0' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 16, fontWeight: 600, color: '#222', marginBottom: 10 }}>
          采集要求
        </div>
        <div className="h5-scroll" style={{ maxHeight: '50vh', paddingBottom: 8 }}>
          <Row label="项目" value={task?.projectName} />
          <Row label="渠道" value={task?.channelName} />
          <Row label="采集 E 人" value={eman} />
          <Row label="采集目标" value={task?.boostGoal} />
          <Row label="采集要求" value={task?.collectRequire} />
          <Row label="建议时长" value="约 10 分钟" />
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{
            width: '100%',
            height: 48,
            marginTop: 4,
            border: 'none',
            borderTop: '1px solid #f0f0f0',
            background: '#fff',
            fontSize: 15,
            color: '#174cfa',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          关闭
        </button>
      </div>
    </div>
  );
};

