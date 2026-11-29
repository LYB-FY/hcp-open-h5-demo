import React, { useEffect, useState } from 'react';

type RewriteConfirmProps = {
  visible: boolean;
  initialText: string;
  busy?: boolean;
  onConfirm: (text: string) => void;
  onCancel: () => void;
};

/** 对齐 hygeia-dpcm-mini RewriteConfirm：转文字改写确认弹层 */
export const RewriteConfirm: React.FC<RewriteConfirmProps> = ({
  visible,
  initialText,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const [text, setText] = useState(initialText);

  useEffect(() => {
    if (visible) {
      setText(initialText);
    }
  }, [visible, initialText]);

  if (!visible) return null;

  const confirm = () => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    onConfirm(trimmed);
  };

  return (
    <div
      className="h5-sheet-mask"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="h5-sheet-panel"
        style={{ padding: '16px 16px 18px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 16, fontWeight: 600, color: '#222', marginBottom: 4 }}>
          确认发送内容
        </div>
        <div style={{ fontSize: 12, color: '#999', marginBottom: 10 }}>
          可编辑后再发送（对应 Open API /rewrite → /rewrite-confirm）
        </div>
        <textarea
          value={text}
          maxLength={2000}
          disabled={busy}
          rows={5}
          onChange={(e) => setText(e.target.value)}
          style={{
            width: '100%',
            minHeight: 96,
            padding: 12,
            background: '#f5f6f8',
            borderRadius: 8,
            border: '1px solid #e5e7eb',
            fontSize: 14,
            lineHeight: 1.5,
            color: '#222',
            resize: 'vertical',
            outline: 'none',
          }}
        />
        <div style={{ display: 'flex', gap: 12, marginTop: 14 }}>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            style={{
              flex: 1,
              height: 44,
              borderRadius: 8,
              border: 'none',
              background: '#f0f2f5',
              color: '#666',
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy || !text.trim()}
            onClick={confirm}
            style={{
              flex: 1,
              height: 44,
              borderRadius: 8,
              border: 'none',
              background: '#174cfa',
              color: '#fff',
              fontSize: 14,
              fontWeight: 500,
              opacity: busy || !text.trim() ? 0.5 : 1,
              cursor: busy || !text.trim() ? 'not-allowed' : 'pointer',
            }}
          >
            {busy ? '发送中…' : '确认发送'}
          </button>
        </div>
      </div>
    </div>
  );
};

