import { ChevronLeft, Terminal } from 'lucide-react';
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useSim } from '@/context/SimContext';

type MobileTopBarProps = {
  title: string;
  showBack?: boolean;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
};

export const MobileTopBar: React.FC<MobileTopBarProps> = ({
  title,
  showBack = true,
  onBack,
  rightSlot,
}) => {
  const navigate = useNavigate();
  const { setConsoleOpen, logs } = useSim();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/tasks', { replace: true });
    }
  };

  return (
    <header className="h5-topbar">
      <div className="h5-topbar-left">
        {showBack ? (
          <button
            type="button"
            className="h5-icon-btn"
            onClick={handleBack}
            aria-label="返回"
          >
            <ChevronLeft size={22} color="#111827" />
          </button>
        ) : (
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: '#174cfa',
              background: '#eff6ff',
              padding: '3px 8px',
              borderRadius: 6,
              whiteSpace: 'nowrap',
            }}
          >
            元医 OpenAPI
          </span>
        )}
      </div>

      <div className="h5-topbar-title">{title}</div>

      <div className="h5-topbar-right">
        {rightSlot}
        <button
          type="button"
          className="sim-pill-btn"
          onClick={() => setConsoleOpen(true)}
          title="打开第三方对接控制台与 API 流水"
        >
          <Terminal size={12} />
          <span>控制台{logs.length ? `(${logs.length})` : ''}</span>
        </button>
      </div>
    </header>
  );
};

