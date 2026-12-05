import { Route, Routes } from "react-router";
import { FirstRunGate } from "./components/FirstRunGate";
import { Shell } from "./components/Shell";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { CalendarPage } from "./pages/CalendarPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DocumentsPage } from "./pages/DocumentsPage";
import { InboxPage } from "./pages/InboxPage";
import { IntegrationsPage } from "./pages/IntegrationsPage";
import { MemoryPage } from "./pages/MemoryPage";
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
          <Route path="inbox" element={<InboxPage />} />
          <Route path="notes" element={<NotesPage />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="integrations" element={<IntegrationsPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="memory" element={<MemoryPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<DashboardPage />} />
        </Route>
      </Routes>
    </FirstRunGate>
  );
}
