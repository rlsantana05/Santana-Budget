import React, { useState } from 'react';
import { BudgetProvider, useBudget } from './store/BudgetContext';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { MobileTabBar } from './components/MobileTabBar';
import { BudgetView } from './components/budget/BudgetView';
import { AccountRegisterView } from './components/accounts/AccountRegisterView';
import { ReportsView } from './components/reports/ReportsView';
import { TransactionModal } from './components/accounts/TransactionModal';
import { ReconcileModal } from './components/accounts/ReconcileModal';
import { AddAccountModal } from './components/accounts/AddAccountModal';
import { SettingsModal } from './components/SettingsModal';
import { ToastContainer } from './components/ToastContainer';

const AppShell: React.FC = () => {
  const { activeView } = useBudget();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  return (
    <div className="flex h-[100dvh] w-screen overflow-hidden bg-[var(--canvas)] text-[var(--text-primary)]">
      <Sidebar
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopBar
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          inspectorOpen={inspectorOpen}
          onToggleInspector={() => setInspectorOpen((prev) => !prev)}
        />

        {activeView === 'budget' && (
          <BudgetView
            inspectorOpen={inspectorOpen}
            onCloseInspector={() => setInspectorOpen(false)}
          />
        )}
        {activeView === 'account' && <AccountRegisterView />}
        {activeView === 'reports' && <ReportsView />}
      </div>

      {/* Native iOS Bottom Tab Bar */}
      <MobileTabBar />

      {/* Global Interactive Sheets & Modals */}
      <TransactionModal />
      <ReconcileModal />
      <AddAccountModal />
      <SettingsModal />
      <ToastContainer />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <BudgetProvider>
      <AppShell />
    </BudgetProvider>
  );
};

export default App;
