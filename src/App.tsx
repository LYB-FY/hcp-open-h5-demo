import { ApiConsolePanel } from '@/components/ApiConsolePanel';
import { SimProvider, useSim } from '@/context/SimContext';
import { ChatHistoryPage } from '@/pages/ChatHistoryPage';
import { ChatPage } from '@/pages/ChatPage';
import { DialogueDetailPage } from '@/pages/DialogueDetailPage';
import { TaskDetailPage } from '@/pages/TaskDetailPage';
import { TaskListPage } from '@/pages/TaskListPage';
import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';

const PhoneShell: React.FC = () => {
  const { consoleOpen, setConsoleOpen, toastMessage } = useSim();

  return (
    <div className="app-stage">
      <div className="phone-frame">
        <Routes>
          <Route path="/tasks" element={<TaskListPage />} />
          <Route path="/channel/:channelId" element={<TaskDetailPage />} />
          <Route path="/task/:inviteId" element={<TaskDetailPage />} />
          <Route path="/task/:inviteId/history" element={<ChatHistoryPage />} />
          <Route path="/task/:inviteId/chat/:chatId" element={<ChatPage />} />
          <Route path="/task/:inviteId/dialogue/:chatId" element={<DialogueDetailPage />} />
          <Route path="*" element={<Navigate to="/tasks" replace />} />
        </Routes>

        {consoleOpen ? (
          <div
            className="h5-sheet-mask"
            style={{ zIndex: 120 }}
            onClick={() => setConsoleOpen(false)}
          >
            <div
              className="h5-sheet-panel"
              style={{ height: '86%', maxHeight: '86%', overflow: 'hidden' }}
              onClick={(e) => e.stopPropagation()}
            >
              <ApiConsolePanel mode="drawer" onClose={() => setConsoleOpen(false)} />
            </div>
          </div>
        ) : null}

        {toastMessage ? <div className="h5-toast">{toastMessage}</div> : null}
      </div>

      {/* 桌面端同步展示第三方 Open API 实时流水与建档控制台 */}
      <aside className="desktop-side-panel">
        <ApiConsolePanel mode="sidebar" />
      </aside>
    </div>
  );
};

export const App: React.FC = () => (
  <HashRouter>
    <SimProvider>
      <PhoneShell />
    </SimProvider>
  </HashRouter>
);

export default App;

