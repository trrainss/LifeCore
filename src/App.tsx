import { Navigate, Route, Routes } from "react-router-dom";
import { AppStateProvider } from "./hooks/useAppState";
import Dashboard from "./pages/Dashboard";
import Habits from "./pages/Habits";
import AntiHabits from "./pages/AntiHabits";
import Tasks from "./pages/Tasks";
import Finance from "./pages/Finance";
import Health from "./pages/Health";
import Analytics from "./pages/Analytics";
import Settings from "./pages/Settings";

export default function App() {
  return (
    <AppStateProvider>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/habits" element={<Habits />} />
        <Route path="/anti-habits" element={<AntiHabits />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/finance" element={<Finance />} />
        <Route path="/health" element={<Health />} />
        <Route path="/analytics" element={<Analytics />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppStateProvider>
  );
}
