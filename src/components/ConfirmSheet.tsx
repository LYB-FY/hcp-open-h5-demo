import React from 'react';

type ConfirmSheetProps = {
  visible: boolean;
  title: string;
  desc?: string;
  confirmText: string;
  loadingText?: string;
  cancelText?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
};

/** 对齐 hygeia-dpcm-mini ConfirmSheet：结束对话、提交对话底部确认弹层 */
export const ConfirmSheet: React.FC<ConfirmSheetProps> = ({
  visible,
  title,
  desc,
  confirmText,
  loadingText,
  cancelText,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  if (!visible) return null;
  const closable = Boolean(cancelText);

  return (
    <div
      className="h5-sheet-mask"
      onClick={() => {
        if (closable && !loading) onCancel?.();
      }}
    >
      <div className="h5-sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="confirm-sheet">
          <div className="confirm-title">{title}</div>
          {desc ? (
            <div className="confirm-desc">{desc}</div>
          ) : (
            <div style={{ height: 24 }} />
          )}
          <button
            type="button"
            disabled={loading}
            className={`confirm-btn confirm-btn-primary ${loading ? 'confirm-btn-loading' : ''}`}
            onClick={() => {
              if (!loading) onConfirm();
            }}
          >
            {loading ? loadingText || confirmText : confirmText}
          </button>
          {closable ? (
            <button
              type="button"
              disabled={loading}
              className="confirm-btn confirm-btn-secondary"
              onClick={() => {
                if (!loading) onCancel?.();
              }}
            >
              {cancelText}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

