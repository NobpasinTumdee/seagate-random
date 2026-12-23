import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LanguageProvider, useT } from './i18n';
import { AppDataProvider } from './state/AppData';
import { ToastProvider } from './components/Toast';
import { PrintProvider } from './components/Print';
import { Shell } from './pages/Shell';
import { SetupPage } from './pages/SetupPage';
import { RosterPage } from './pages/RosterPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { SimulatePage } from './pages/SimulatePage';
import { StagePage } from './stage/StagePage';
import { DebugOverlay } from './debug/DebugOverlay';
import { readFlag } from './debug/flags';

/** Read once: the overlay stays on while navigating, until the page is reloaded without the flag. */
const DEBUG = readFlag('debug') === '1';

function Loading() {
  const { t } = useT();
  return <div style={{ padding: 40, color: 'var(--muted)' }}>{t('app.loading')}</div>;
}

function DbError({ detail }: { detail: string }) {
  const { t } = useT();
  return <div style={{ padding: 40, color: 'var(--danger)' }}>{t('app.dbError', { detail })}</div>;
}

export function App() {
  return (
    <LanguageProvider>
      <ToastProvider>
        <AppDataProvider fallback={<Loading />} errorView={(d) => <DbError detail={d} />}>
          <PrintProvider>
            <HashRouter>
              <Routes>
                <Route path="/" element={<StagePage />} />
                <Route element={<Shell />}>
                  <Route path="/setup" element={<SetupPage />} />
                  <Route path="/roster" element={<RosterPage />} />
                  <Route path="/history" element={<HistoryPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/simulate" element={<SimulatePage />} />
                </Route>
                <Route path="/dev/simulate" element={<Navigate to="/simulate" replace />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </HashRouter>
          </PrintProvider>
        </AppDataProvider>
        {DEBUG ? <DebugOverlay /> : null}
      </ToastProvider>
    </LanguageProvider>
  );
}
