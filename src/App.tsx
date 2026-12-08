import React, {
  Suspense, lazy, useEffect, useState,
} from 'react';
import { BudgetProvider, useBudget } from './store/BudgetContext';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { MobileTabBar } from './components/MobileTabBar';
import { BudgetView } from './components/budget/BudgetView';
import { TransactionModal } from './components/accounts/TransactionModal';
import { ReconcileModal } from './components/accounts/ReconcileModal';
import { AddAccountModal } from './components/accounts/AddAccountModal';
import { EditAccountModal } from './components/accounts/EditAccountModal';
import { CsvImportDialog } from './components/accounts/CsvImportDialog';
import { SettingsModal } from './components/SettingsModal';
import { ToastContainer } from './components/ToastContainer';
import { ConfirmDialogHost } from './components/ConfirmDialog';
import { GuidedSetupDialog } from './components/onboarding/GuidedSetupDialog';
import { QuickAddDialog } from './components/QuickAddDialog';

const AccountRegisterView = lazy(() => import('./components/accounts/AccountRegisterView').then((m) => ({
  default: m.AccountRegisterView,
})));
const ReportsView = lazy(() => import('./components/reports/ReportsView').then((m) => ({
  default: m.ReportsView,
})));
const PaycheckPlanView = lazy(() => import('./components/paycheck/PaycheckPlanView').then((m) => ({
  default: m.PaycheckPlanView,
})));
const BotModeView = lazy(() => import('./components/bot/BotModeView').then((m) => ({
  default: m.BotModeView,
})));

const AppShell: React.FC = () => {
  const { activeView, setIsQuickAddOpen } = useBudget();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsQuickAddOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setIsQuickAddOpen]);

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
        <Suspense fallback={null}>
          {activeView === 'account' && <AccountRegisterView />}
          {activeView === 'reports' && <ReportsView />}
          {activeView === 'cash' && <PaycheckPlanView />}
          {activeView === 'bot' && <BotModeView />}
        </Suspense>
      </div>

      {/* Native iOS Bottom Tab Bar */}
      <MobileTabBar />

      {/* Global Interactive Sheets & Modals */}
      <TransactionModal />
      <ReconcileModal />
      <AddAccountModal />
      <EditAccountModal />
      <SettingsModal />
      <GuidedSetupDialog />
      <QuickAddDialog />
      <CsvImportDialog />
      <ConfirmDialogHost />
      <ToastContainer />
    </div>
  );
};

export const App: React.FC = () => (
  <BudgetProvider>
    <AppShell />
  </BudgetProvider>
);

export default App;
