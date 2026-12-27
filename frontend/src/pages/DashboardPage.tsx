import { Navigate } from "react-router-dom";
import { useAuth } from "../auth";
import UserDashboard from "./UserDashboard";

export default function DashboardPage() {
  const { user } = useAuth();
  if (user?.role === "admin") {
    return <Navigate to="/admin" replace />;
  }
  return <UserDashboard />;
}
