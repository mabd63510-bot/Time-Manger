import { Navigate, Route, Routes } from "react-router";
import { FirstRunGate } from "./components/FirstRunGate";
import { Shell } from "./components/Shell";
import { CalendarPage } from "./pages/CalendarPage";
import { DashboardPage } from "./pages/DashboardPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { NotesPage } from "./pages/NotesPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TasksPage } from "./pages/TasksPage";

export function App() {
  return (
    <FirstRunGate>
      <Routes>
        <Route path="onboarding" element={<OnboardingPage />} />
        <Route element={<Shell />}>
          <Route index element={<DashboardPage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="inbox" element={<Navigate to="/" replace />} />
          <Route path="notes" element={<NotesPage />} />
          <Route path="documents" element={<Navigate to="/settings?section=documents" replace />} />
          <Route path="integrations" element={<Navigate to="/settings?section=connections" replace />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="memory" element={<Navigate to="/settings?section=ai" replace />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<DashboardPage />} />
        </Route>
      </Routes>
    </FirstRunGate>
  );
}
