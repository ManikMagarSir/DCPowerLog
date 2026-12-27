import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./Layout";
import LoginPage from "./LoginPage";
import { AuthProvider, useAuth } from "./auth";
import AdminDashboard from "./pages/AdminDashboard";
import AdminUsersPage from "./pages/AdminUsersPage";
import DashboardPage from "./pages/DashboardPage";
import InspectionFormPage from "./pages/InspectionFormPage";
import InspectionListPage from "./pages/InspectionListPage";
import InspectionViewPage from "./pages/InspectionViewPage";
import NewInspectionPage from "./pages/NewInspectionPage";
import NotFoundPage from "./pages/NotFoundPage";
import ReferencePage from "./pages/ReferencePage";
import { FullPageLoader } from "./ui";

function ProtectedShell() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="login-loading">
        <FullPageLoader label="Loading DCPowerLog…" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <Layout />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/inspections" element={<InspectionListPage />} />
            <Route path="/inspections/new" element={<NewInspectionPage />} />
            <Route path="/inspections/:id" element={<InspectionViewPage />} />
            <Route path="/inspections/:id/edit" element={<InspectionFormPage />} />
            <Route path="/reference" element={<ReferencePage />} />
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
