import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "./auth";

type IconName = "list" | "plus" | "book" | "users" | "logout";

function Icon({ name }: { name: IconName }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "list":
      return (
        <svg {...common}>
          <rect x="5" y="3.5" width="14" height="17" rx="2" />
          <path d="M9 8h6M9 12h6M9 16h4" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 8v8M8 12h8" />
        </svg>
      );
    case "book":
      return (
        <svg {...common}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
          <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5" />
          <path d="M9 7.5h7M9 11h5" />
        </svg>
      );
    case "users":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3.5 20a5.5 5.5 0 0 1 11 0" />
          <path d="M16 5.5a3 3 0 0 1 0 5.8M17 14.5a5 5 0 0 1 3.5 5" />
        </svg>
      );
    case "logout":
      return (
        <svg {...common}>
          <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
          <path d="M14 8l4 4-4 4M18 12H9" />
        </svg>
      );
  }
}

function BrandMark() {
  return (
    <div className="brand-mark" aria-hidden="true">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path d="M13.2 2.5 4.8 13.4h5.4l-1.3 8.1 8.3-11h-5.3z" fill="currentColor" />
      </svg>
    </div>
  );
}

function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function roleLabel(role: string): string {
  if (role === "admin") return "Admin";
  if (role === "verifier") return "Verifier";
  return "Staff";
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <div className="brand">
          <BrandMark />
          <div>
            <div className="brand-name">DCPowerLog</div>
            <div className="brand-sub">Main Data Center</div>
          </div>
        </div>

        <nav className="nav" aria-label="Main">
          <div className="nav-label">Workspace</div>
          <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            <Icon name="list" />
            <span>Inspections</span>
          </NavLink>
          <NavLink
            to="/inspections/new"
            end
            className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
          >
            <Icon name="plus" />
            <span>New inspection</span>
          </NavLink>
          <NavLink
            to="/reference"
            className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
          >
            <Icon name="book" />
            <span>Safety &amp; reference</span>
          </NavLink>
          {user?.role === "admin" && (
            <NavLink
              to="/admin/users"
              className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
            >
              <Icon name="users" />
              <span>Users &amp; roles</span>
            </NavLink>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="avatar" aria-hidden="true">
              {initials(user?.name ?? "")}
            </div>
            <div className="user-meta">
              <div className="user-name">{user?.name}</div>
              <div className="user-role">{roleLabel(user?.role ?? "staff")}</div>
            </div>
          </div>
          <button type="button" className="logout-btn" onClick={() => void handleLogout()}>
            <Icon name="logout" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
