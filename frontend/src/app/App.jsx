import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../features/auth/AuthContext';
import { ThemeProvider } from '../features/theme/ThemeContext';
import ProtectedRoute from '../components/ProtectedRoute';
import AppLayout from '../layouts/AppLayout';
import LoginPage from '../pages/LoginPage';
import RegisterPage from '../pages/RegisterPage';
import DashboardPage from '../pages/DashboardPage';
import CurriculumPage from '../pages/CurriculumPage';
import TutorPage from '../pages/TutorPage';
import RoleWorkspacePage from '../pages/RoleWorkspacePage';
import ParentWorkspacePage from '../pages/ParentWorkspacePage';
import SecurityPage from '../pages/SecurityPage';
import TasksPage from '../pages/TasksPage';
function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route element={<ProtectedRoute roles={['student', 'admin']} />}>
            <Route path="/tasks" element={<TasksPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={['student']} />}>
            <Route path="/curriculum" element={<CurriculumPage />} />
            <Route path="/tutor" element={<TutorPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={['parent']} />}>
            <Route path="/family" element={<ParentWorkspacePage />} />
          </Route>

          <Route element={<ProtectedRoute roles={['admin']} />}>
            <Route path="/admin" element={<RoleWorkspacePage />} />
          </Route>
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter basename="/app">
      <ThemeProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
