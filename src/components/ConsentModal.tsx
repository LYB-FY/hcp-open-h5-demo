import React, { useMemo } from 'react';

type ConsentModalProps = {
  visible: boolean;
  html: string;
  fileName?: string;
  onClose: () => void;
  onConfirm: () => void;
};

function sanitizePreviewHtml(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml || '', 'text/html');
  const blockedTags = doc.querySelectorAll('script, style, iframe, object, embed, link, meta');
  blockedTags.forEach((node) => node.remove());
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on') || val.startsWith('javascript:')) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

/** 对齐 hygeia-dpcm-mini detail 知情同意协议底部弹窗 */
export const ConsentModal: React.FC<ConsentModalProps> = ({
  visible,
  html,
  fileName,
  onClose,
  onConfirm,
}) => {
  const safeHtml = useMemo(() => sanitizePreviewHtml(html), [html]);

  if (!visible) return null;

  return (
    <div className="h5-sheet-mask" onClick={onClose}>
      <div
        className="h5-sheet-panel"
        style={{ padding: '16px 14px 16px', maxHeight: '78%' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
            paddingBottom: 8,
            borderBottom: '1px solid #f3f4f6',
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 600, color: '#111827' }}>
            知情同意协议预览
          </span>
          {fileName ? (
            <span style={{ fontSize: 11, color: '#6b7280' }}>{fileName}</span>
          ) : null}
        </div>
        <div
          className="h5-scroll"
          style={{
            maxHeight: '52vh',
            minHeight: 140,
            fontSize: 13,
            lineHeight: 1.65,
            color: '#374151',
          }}
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: 1,
              height: 42,
              borderRadius: 8,
              border: 'none',
              background: '#f3f4f6',
              color: '#4b5563',
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            关闭
          </button>
          <button
            type="button"
            onClick={onConfirm}
            style={{
              flex: 1,
              height: 42,
              borderRadius: 8,
              border: 'none',
              background: '#174cfa',
              color: '#fff',
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            已阅读并同意
          </button>
        </div>
      </div>
    </div>
  );
};

