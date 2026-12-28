import { useEffect, useRef } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./auth";
import { roleLabel } from "./constants";
import { BrandMark } from "./ui";

type IconName = "grid" | "review" | "list" | "plus" | "book" | "users" | "logout";

type LocationKey = { pathname: string; search: string };

interface NavItemDef {
  to: string;
  label: string;
  icon: IconName;
  active: (location: LocationKey) => boolean;
}

const exactPath = (path: string) => (location: LocationKey) => location.pathname === path;
const pathOrChild = (path: string) => (location: LocationKey) =>
  location.pathname === path || location.pathname.startsWith(`${path}/`);
const reviewQueueActive = (location: LocationKey) =>
  location.pathname === "/inspections" && location.search.includes("status=submitted");
const inspectionLogActive = (location: LocationKey) =>
  location.pathname === "/inspections"
    ? !location.search.includes("status=submitted")
    : location.pathname.startsWith("/inspections/") && !location.pathname.endsWith("/new");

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
    case "grid":
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1" />
        </svg>
      );
    case "review":
      return (
        <svg {...common}>
          <rect x="5" y="4" width="14" height="17" rx="2" />
          <path d="M9 4V2.8h6V4" />
          <path d="m8.5 12.5 2.4 2.4 4.6-5" />
        </svg>
      );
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

function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function NavLinkItem({ item }: { item: NavItemDef }) {
  const location = useLocation();
  const active = item.active(location);
  return (
    <Link to={item.to} className={`nav-link${active ? " active" : ""}`} aria-current={active ? "page" : undefined}>
      <Icon name={item.icon} />
      <span>{item.label}</span>
    </Link>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  const location = useLocation();
  const navRef = useRef<HTMLElement | null>(null);
  const isAdmin = user?.role === "admin";
  const canReview = user?.role === "verifier" || user?.role === "admin";

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || nav.scrollWidth <= nav.clientWidth) return;
    const active = nav.querySelector<HTMLElement>(".nav-link.active");
    if (!active) return;
    const left = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
    nav.scrollTo({ left: Math.max(0, left) });
  }, [location.pathname, location.search, isAdmin, user?.role]);

  const overview: NavItemDef[] = isAdmin
    ? [{ to: "/admin", label: "Admin Overview", icon: "grid", active: exactPath("/admin") }]
    : [{ to: "/", label: "My Dashboard", icon: "grid", active: exactPath("/") }];

  const operations: NavItemDef[] = [
    ...(canReview
      ? [
          {
            to: "/inspections?status=submitted",
            label: "Review Queue",
            icon: "review" as IconName,
            active: reviewQueueActive,
          },
        ]
      : []),
    {
      to: "/inspections",
      label: isAdmin ? "All Inspections" : "Inspection Log",
      icon: "list",
      active: inspectionLogActive,
    },
    {
      to: "/inspections/new",
      label: "New Inspection",
      icon: "plus",
      active: exactPath("/inspections/new"),
    },
  ];

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <aside className="sidebar no-print">
        <div className="sidebar-glow" aria-hidden="true" />
        <Link to={isAdmin ? "/admin" : "/"} className="brand">
          <BrandMark />
          <div>
            <div className="brand-name">DCPowerLog</div>
            <div className="brand-sub">Main Data Center · REV. 05</div>
          </div>
        </Link>

        <nav className="nav" aria-label="Main" ref={navRef}>
          <div className="nav-label">{isAdmin ? "Control" : "Personal workspace"}</div>
          {overview.map((item) => (
            <NavLinkItem key={item.to} item={item} />
          ))}

          <div className="nav-label nav-label-spaced">Operations</div>
          {operations.map((item) => (
            <NavLinkItem key={item.to} item={item} />
          ))}

          {isAdmin && (
            <>
              <div className="nav-label nav-label-spaced">Access</div>
              <NavLinkItem
                item={{
                  to: "/admin/users",
                  label: "Users & Accounts",
                  icon: "users",
                  active: pathOrChild("/admin/users"),
                }}
              />
            </>
          )}

          <div className="nav-label nav-label-spaced">Guidance</div>
          <NavLinkItem
            item={{
              to: "/reference",
              label: "Safety & Reference",
              icon: "book",
              active: pathOrChild("/reference"),
            }}
          />
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="avatar" aria-hidden="true">
              {initials(user?.name ?? "")}
            </div>
            <div className="user-meta">
              <div className="user-name">{user?.name}</div>
              <div className={`user-role role-${user?.role ?? "staff"}`}>
                {roleLabel(user?.role ?? "staff")}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="logout-btn"
            aria-label="Sign out"
            onClick={() => void handleLogout()}
          >
            <Icon name="logout" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <main className="main" id="main-content" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
